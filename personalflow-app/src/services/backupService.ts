import {
  ACADEMIC_TASK_TYPE_LABELS,
  AcademicTaskType,
  ClassScheduleRule,
  ClassSessionException,
  DEFAULT_SUBJECT_DISPLAY_NAME,
  SEMESTER_STATUS_LABELS,
  Semester,
  Subject,
  SubjectMaterial,
} from '../types/academic';
import {
  APP_VERSION,
  BACKUP_SCHEMA_VERSION,
  BackupConflictItem,
  BackupCounts,
  BackupExecutionResult,
  BackupImportMode,
  BackupMergePlan,
  BackupRestoreSnapshot,
  BackupValidationResult,
  ConflictResolutionChoice,
  ParsedICSEvent,
  PersonalFlowBackupData,
  PersonalFlowBackupFile,
  SettingEntry,
} from '../types/backup';
import {
  DEFAULT_POMODORO_SETTINGS,
  FocusSession,
  PomodoroSettings,
  TaskTimeLog,
} from '../types/focus';
import { Goal } from '../types/goal';
import { Habit } from '../types/habit';
import { Note } from '../types/note';
import {
  Category,
  DEFAULT_RECURRENCE,
  DEFAULT_REMINDER,
  Task,
  ThemeMode,
} from '../types/task';
import { validateAcademicScheduleDataset } from '../utils/academicSchedule';
import { generateUniqueId, getTodayISO } from '../utils/dateTime';
import {
  ALL_V5_DATA_STORES,
  DB_VERSION,
  LocalDatabaseError,
  runMultiStoreTransaction,
  runTransaction,
  STORE_CATEGORIES,
  STORE_CLASS_EXCEPTIONS,
  STORE_CLASS_SCHEDULES,
  STORE_FOCUS_SESSIONS,
  STORE_GOALS,
  STORE_HABITS,
  STORE_NOTES,
  STORE_SEMESTERS,
  STORE_SETTINGS,
  STORE_SUBJECTS,
  STORE_TASK_TIME_LOGS,
  STORE_TASKS,
} from './db';

const LAST_BACKUP_AT_KEY = 'last_backup_at';
const PRE_IMPORT_SNAPSHOT_KEY = 'pre_import_snapshot';
const LOCAL_THEME_CACHE_KEY = 'personalflow_theme';

const INTERNAL_NON_EXPORTED_SETTING_KEYS = new Set<string>([
  PRE_IMPORT_SNAPSHOT_KEY,
  LAST_BACKUP_AT_KEY,
]);

const RUNTIME_SETTING_KEYS_PRESERVED_ON_MERGE = new Set<string>([
  'pomodoro_runtime',
  'time_tracker_runtime',
]);

const v1NormalizedDataObjects = new WeakSet<PersonalFlowBackupData>();

const VALID_REMINDER_PRESETS = new Set([
  '5m',
  '15m',
  '30m',
  '1h',
  '1d',
  'custom',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function isValidAcademicTaskType(value: unknown): value is AcademicTaskType {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ACADEMIC_TASK_TYPE_LABELS, value)
  );
}

function emptyCounts(): BackupCounts {
  return {
    tasks: 0,
    categories: 0,
    goals: 0,
    habits: 0,
    habitLogEntries: 0,
    focusSessions: 0,
    taskTimeLogs: 0,
    notes: 0,
    settings: 0,
    semesters: 0,
    subjects: 0,
    classSchedules: 0,
    classExceptions: 0,
  };
}

export function countBackupData(
  data: Partial<PersonalFlowBackupData>
): BackupCounts {
  const habits = Array.isArray(data.habits) ? data.habits : [];
  const habitLogEntries = habits.reduce(
    (sum, h) => sum + Object.keys(h.logs || {}).length,
    0
  );
  return {
    tasks: Array.isArray(data.tasks) ? data.tasks.length : 0,
    categories: Array.isArray(data.categories) ? data.categories.length : 0,
    goals: Array.isArray(data.goals) ? data.goals.length : 0,
    habits: habits.length,
    habitLogEntries,
    focusSessions: Array.isArray(data.focusSessions)
      ? data.focusSessions.length
      : 0,
    taskTimeLogs: Array.isArray(data.taskTimeLogs) ? data.taskTimeLogs.length : 0,
    notes: Array.isArray(data.notes) ? data.notes.length : 0,
    settings: Array.isArray(data.settings) ? data.settings.length : 0,
    semesters: Array.isArray(data.semesters) ? data.semesters.length : 0,
    subjects: Array.isArray(data.subjects) ? data.subjects.length : 0,
    classSchedules: Array.isArray(data.classSchedules)
      ? data.classSchedules.length
      : 0,
    classExceptions: Array.isArray(data.classExceptions)
      ? data.classExceptions.length
      : 0,
  };
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const val = obj[key];
      if (val !== undefined) {
        sorted[key] = canonicalizeValue(val);
      }
    }
    return sorted;
  }
  return value;
}

function hasV2AcademicShape(data: unknown): boolean {
  if (!isPlainObject(data)) return false;
  return (
    'semesters' in data ||
    'subjects' in data ||
    'classSchedules' in data ||
    'classExceptions' in data
  );
}

export function computeBackupChecksum(
  data: PersonalFlowBackupData | Record<string, unknown>
): string {
  const canonical = JSON.stringify(canonicalizeValue(data));
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const prefix = hasV2AcademicShape(data) ? 'pf2_' : 'pf1_';
  return `${prefix}${part1}${part2}`;
}

function normalizeTaskRecord(raw: unknown): Task | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<Task>;
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.title !== 'string') {
    return null;
  }
  const nowISO = new Date().toISOString();
  const seriesId = normalizeOptionalString(r.seriesId);
  const goalId = normalizeOptionalString(r.goalId);
  const semesterId = normalizeOptionalString(r.semesterId);
  const subjectId = normalizeOptionalString(r.subjectId);
  const academicType = isValidAcademicTaskType(r.academicType)
    ? r.academicType
    : undefined;

  const reminderPreset =
    r.reminder &&
    typeof r.reminder === 'object' &&
    typeof r.reminder.preset === 'string' &&
    VALID_REMINDER_PRESETS.has(r.reminder.preset)
      ? r.reminder.preset
      : undefined;

  return {
    id: r.id,
    title: r.title,
    description: typeof r.description === 'string' ? r.description : '',
    dueDate: typeof r.dueDate === 'string' ? r.dueDate : '',
    deadline: typeof r.deadline === 'string' ? r.deadline : '',
    startTime: typeof r.startTime === 'string' ? r.startTime : '',
    endTime: typeof r.endTime === 'string' ? r.endTime : '',
    category: typeof r.category === 'string' ? r.category : '',
    color: typeof r.color === 'string' ? r.color : '',
    priority:
      r.priority === 'low' ||
      r.priority === 'medium' ||
      r.priority === 'high' ||
      r.priority === 'urgent'
        ? r.priority
        : 'medium',
    status:
      r.status === 'todo' ||
      r.status === 'in_progress' ||
      r.status === 'completed' ||
      r.status === 'paused' ||
      r.status === 'overdue'
        ? r.status
        : 'todo',
    checklist: Array.isArray(r.checklist)
      ? r.checklist
          .filter(
            (c): c is { id: string; text: string; completed: boolean } =>
              Boolean(c && typeof c === 'object' && typeof c.text === 'string')
          )
          .map((c) => ({
            id: typeof c.id === 'string' && c.id ? c.id : generateUniqueId(),
            text: c.text,
            completed: Boolean(c.completed),
          }))
      : [],
    notes: typeof r.notes === 'string' ? r.notes : '',
    reminder:
      r.reminder && typeof r.reminder === 'object'
        ? {
            enabled: Boolean(r.reminder.enabled),
            ...(reminderPreset !== undefined ? { preset: reminderPreset } : {}),
            date: typeof r.reminder.date === 'string' ? r.reminder.date : '',
            time: typeof r.reminder.time === 'string' ? r.reminder.time : '',
          }
        : { ...DEFAULT_REMINDER },
    recurrence:
      r.recurrence && typeof r.recurrence === 'object'
        ? {
            frequency: r.recurrence.frequency ?? 'none',
            weekdays: Array.isArray(r.recurrence.weekdays)
              ? r.recurrence.weekdays.filter((d) => typeof d === 'number')
              : [],
            endDate:
              typeof r.recurrence.endDate === 'string' ? r.recurrence.endDate : '',
          }
        : { ...DEFAULT_RECURRENCE },
    ...(seriesId !== undefined ? { seriesId } : {}),
    ...(goalId !== undefined ? { goalId } : {}),
    ...(semesterId !== undefined ? { semesterId } : {}),
    ...(subjectId !== undefined ? { subjectId } : {}),
    ...(academicType !== undefined ? { academicType } : {}),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
    completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
  };
}

function normalizeCategoryRecord(raw: unknown): Category | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<Category>;
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.name !== 'string') {
    return null;
  }
  const nowISO = new Date().toISOString();
  return {
    id: r.id,
    name: r.name,
    color: typeof r.color === 'string' && r.color ? r.color : '#2563EB',
    isDefault: Boolean(r.isDefault),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeGoalRecord(raw: unknown): Goal | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<Goal>;
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.title !== 'string') {
    return null;
  }
  const nowISO = new Date().toISOString();
  return {
    id: r.id,
    title: r.title,
    description: typeof r.description === 'string' ? r.description : '',
    startDate:
      typeof r.startDate === 'string' && r.startDate ? r.startDate : getTodayISO(),
    deadline: typeof r.deadline === 'string' ? r.deadline : '',
    priority:
      r.priority === 'low' ||
      r.priority === 'medium' ||
      r.priority === 'high' ||
      r.priority === 'urgent'
        ? r.priority
        : 'medium',
    color: typeof r.color === 'string' && r.color ? r.color : '#2563EB',
    linkedTaskIds: Array.isArray(r.linkedTaskIds)
      ? r.linkedTaskIds.filter((x): x is string => typeof x === 'string')
      : [],
    milestones: Array.isArray(r.milestones)
      ? r.milestones
          .filter((m) => Boolean(m && typeof m === 'object' && typeof m.title === 'string'))
          .map((m) => ({
            id: typeof m.id === 'string' && m.id ? m.id : generateUniqueId(),
            title: m.title,
            targetDate: typeof m.targetDate === 'string' ? m.targetDate : '',
            completed: Boolean(m.completed),
          }))
      : [],
    isCompleted: Boolean(r.isCompleted),
    completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeHabitRecord(raw: unknown): Habit | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<Habit>;
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.name !== 'string') {
    return null;
  }
  const nowISO = new Date().toISOString();
  const safeLogs: Record<string, number> = {};
  if (r.logs && typeof r.logs === 'object' && !Array.isArray(r.logs)) {
    for (const [k, v] of Object.entries(r.logs)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && v >= 0) {
        safeLogs[k] = v;
      }
    }
  }
  return {
    id: r.id,
    name: r.name,
    description: typeof r.description === 'string' ? r.description : '',
    startDate:
      typeof r.startDate === 'string' && r.startDate ? r.startDate : getTodayISO(),
    frequency: r.frequency === 'weekdays' ? 'weekdays' : 'daily',
    weekdays: Array.isArray(r.weekdays)
      ? r.weekdays.filter((d): d is number => typeof d === 'number')
      : [],
    restWeekdays: Array.isArray(r.restWeekdays)
      ? r.restWeekdays.filter((d): d is number => typeof d === 'number')
      : [],
    targetCount:
      typeof r.targetCount === 'number' && r.targetCount > 0 ? r.targetCount : 1,
    reminderTime: typeof r.reminderTime === 'string' ? r.reminderTime : '',
    color: typeof r.color === 'string' && r.color ? r.color : '#16A34A',
    logs: safeLogs,
    restDates: Array.isArray(r.restDates)
      ? r.restDates.filter((d): d is string => typeof d === 'string')
      : [],
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeFocusSession(raw: unknown): FocusSession | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<FocusSession>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  return {
    id: r.id,
    phase:
      r.phase === 'short_break' || r.phase === 'long_break' ? r.phase : 'work',
    startedAt:
      typeof r.startedAt === 'string' ? r.startedAt : new Date().toISOString(),
    endedAt: typeof r.endedAt === 'string' ? r.endedAt : new Date().toISOString(),
    actualDurationSec:
      typeof r.actualDurationSec === 'number' && r.actualDurationSec >= 0
        ? r.actualDurationSec
        : 0,
    plannedDurationSec:
      typeof r.plannedDurationSec === 'number' && r.plannedDurationSec >= 0
        ? r.plannedDurationSec
        : 1500,
    taskId: typeof r.taskId === 'string' ? r.taskId : '',
    taskTitle: typeof r.taskTitle === 'string' ? r.taskTitle : '',
    completed: Boolean(r.completed),
  };
}

function normalizeTaskTimeLog(raw: unknown): TaskTimeLog | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<TaskTimeLog>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  return {
    id: r.id,
    taskId: typeof r.taskId === 'string' ? r.taskId : '',
    taskTitle: typeof r.taskTitle === 'string' ? r.taskTitle : '',
    startedAt:
      typeof r.startedAt === 'string' ? r.startedAt : new Date().toISOString(),
    endedAt: typeof r.endedAt === 'string' ? r.endedAt : new Date().toISOString(),
    durationSec:
      typeof r.durationSec === 'number' && r.durationSec >= 0 ? r.durationSec : 0,
  };
}

function normalizeNoteRecord(raw: unknown): Note | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<Note>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  const nowISO = new Date().toISOString();
  return {
    id: r.id,
    title: typeof r.title === 'string' ? r.title : '',
    content: typeof r.content === 'string' ? r.content : '',
    category: typeof r.category === 'string' ? r.category : 'Chung',
    isPinned: Boolean(r.isPinned),
    taskId: typeof r.taskId === 'string' ? r.taskId : '',
    goalId: typeof r.goalId === 'string' ? r.goalId : '',
    habitId: typeof r.habitId === 'string' ? r.habitId : '',
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeSettingsList(raw: unknown): SettingEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: SettingEntry[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as SettingEntry).key === 'string' &&
      !INTERNAL_NON_EXPORTED_SETTING_KEYS.has((item as SettingEntry).key)
    ) {
      entries.push({
        key: (item as SettingEntry).key,
        value: (item as SettingEntry).value,
      });
    }
  }
  return entries;
}

function normalizeSubjectMaterials(
  materials: unknown
): SubjectMaterial[] | undefined {
  if (!Array.isArray(materials)) return undefined;
  return materials
    .filter((item): item is SubjectMaterial => isPlainObject(item))
    .map((item) => {
      const title = normalizeOptionalString(item.title);
      const url = normalizeOptionalString(item.url);
      const note = normalizeOptionalString(item.note);
      return {
        id: normalizeOptionalString(item.id) ?? generateUniqueId(),
        ...(title !== undefined ? { title } : {}),
        ...(url !== undefined ? { url } : {}),
        ...(note !== undefined ? { note } : {}),
      };
    });
}

function normalizeSemesterRecord(raw: unknown): Semester {
  const nowISO = new Date().toISOString();
  if (!isPlainObject(raw)) {
    return raw as Semester;
  }
  const r = raw as Partial<Semester>;
  return {
    id: typeof r.id === 'string' ? r.id.trim() : ('' as string),
    name: typeof r.name === 'string' ? r.name : '',
    startDate: typeof r.startDate === 'string' ? r.startDate.trim() : '',
    endDate: typeof r.endDate === 'string' ? r.endDate.trim() : '',
    status: r.status as Semester['status'],
    notes: typeof r.notes === 'string' ? r.notes : '',
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeSubjectRecord(raw: unknown): Subject {
  const nowISO = new Date().toISOString();
  if (!isPlainObject(raw)) {
    return raw as Subject;
  }
  const r = raw as Partial<Subject>;
  const semesterId = normalizeOptionalString(r.semesterId);
  const name = normalizeOptionalString(r.name);
  const code = normalizeOptionalString(r.code);
  const lecturer = normalizeOptionalString(r.lecturer);
  const room = normalizeOptionalString(r.room);
  const building = normalizeOptionalString(r.building);
  const color = normalizeOptionalString(r.color);
  const notes = normalizeOptionalString(r.notes);
  const onlineUrl = normalizeOptionalString(r.onlineUrl);
  const materials = normalizeSubjectMaterials(r.materials);

  return {
    id: typeof r.id === 'string' ? r.id.trim() : ('' as string),
    ...(semesterId !== undefined ? { semesterId } : {}),
    ...(name !== undefined ? { name } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(lecturer !== undefined ? { lecturer } : {}),
    ...(room !== undefined ? { room } : {}),
    ...(building !== undefined ? { building } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(notes !== undefined ? { notes } : {}),
    ...(onlineUrl !== undefined ? { onlineUrl } : {}),
    ...(materials !== undefined ? { materials } : {}),
    ...(r.credits !== undefined ? { credits: r.credits as number } : {}),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeClassScheduleRuleRecord(raw: unknown): ClassScheduleRule {
  const nowISO = new Date().toISOString();
  if (!isPlainObject(raw)) {
    return raw as ClassScheduleRule;
  }
  const r = raw as Partial<ClassScheduleRule>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const roomOverride = normalizeOptionalString(r.roomOverride);
  const buildingOverride = normalizeOptionalString(r.buildingOverride);
  const notes = normalizeOptionalString(r.notes);
  const seriesGroupId = normalizeOptionalString(r.seriesGroupId) ?? id;

  return {
    id,
    semesterId: typeof r.semesterId === 'string' ? r.semesterId.trim() : '',
    subjectId: typeof r.subjectId === 'string' ? r.subjectId.trim() : '',
    weekday: r.weekday as number,
    startTime: typeof r.startTime === 'string' ? r.startTime.trim() : '',
    endTime: typeof r.endTime === 'string' ? r.endTime.trim() : '',
    ...(roomOverride !== undefined ? { roomOverride } : {}),
    ...(buildingOverride !== undefined ? { buildingOverride } : {}),
    ...(r.sessionType !== undefined ? { sessionType: r.sessionType } : {}),
    effectiveFrom:
      typeof r.effectiveFrom === 'string' ? r.effectiveFrom.trim() : '',
    effectiveTo: typeof r.effectiveTo === 'string' ? r.effectiveTo.trim() : '',
    weekPattern: r.weekPattern as ClassScheduleRule['weekPattern'],
    seriesGroupId,
    ...(notes !== undefined ? { notes } : {}),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeClassSessionExceptionRecord(
  raw: unknown
): ClassSessionException {
  const nowISO = new Date().toISOString();
  if (!isPlainObject(raw)) {
    return raw as ClassSessionException;
  }
  const r = raw as Partial<ClassSessionException>;
  const ruleId = normalizeOptionalString(r.ruleId);
  const roomOverride = normalizeOptionalString(r.roomOverride);
  const buildingOverride = normalizeOptionalString(r.buildingOverride);
  const makeupForExceptionId = normalizeOptionalString(r.makeupForExceptionId);
  const cancelReason = normalizeOptionalString(r.cancelReason);
  const notes = normalizeOptionalString(r.notes);

  return {
    id: typeof r.id === 'string' ? r.id.trim() : '',
    ...(ruleId !== undefined ? { ruleId } : {}),
    subjectId: typeof r.subjectId === 'string' ? r.subjectId.trim() : '',
    semesterId: typeof r.semesterId === 'string' ? r.semesterId.trim() : '',
    originalDate:
      typeof r.originalDate === 'string' ? r.originalDate.trim() : '',
    date: typeof r.date === 'string' ? r.date.trim() : '',
    startTime: typeof r.startTime === 'string' ? r.startTime.trim() : '',
    endTime: typeof r.endTime === 'string' ? r.endTime.trim() : '',
    ...(roomOverride !== undefined ? { roomOverride } : {}),
    ...(buildingOverride !== undefined ? { buildingOverride } : {}),
    ...(r.sessionType !== undefined ? { sessionType: r.sessionType } : {}),
    status: r.status as ClassSessionException['status'],
    exceptionType: r.exceptionType as ClassSessionException['exceptionType'],
    ...(makeupForExceptionId !== undefined ? { makeupForExceptionId } : {}),
    ...(cancelReason !== undefined ? { cancelReason } : {}),
    ...(notes !== undefined ? { notes } : {}),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : nowISO,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : nowISO,
  };
}

function normalizeBackupData(
  rawObj: Record<string, unknown>,
  options: { includeAcademicStores?: boolean } = {}
): PersonalFlowBackupData {
  const { includeAcademicStores = true } = options;

  const tasks = Array.isArray(rawObj.tasks)
    ? rawObj.tasks.map(normalizeTaskRecord).filter((x): x is Task => x !== null)
    : [];
  const categories = Array.isArray(rawObj.categories)
    ? rawObj.categories
        .map(normalizeCategoryRecord)
        .filter((x): x is Category => x !== null)
    : [];
  const goals = Array.isArray(rawObj.goals)
    ? rawObj.goals.map(normalizeGoalRecord).filter((x): x is Goal => x !== null)
    : [];
  const habits = Array.isArray(rawObj.habits)
    ? rawObj.habits.map(normalizeHabitRecord).filter((x): x is Habit => x !== null)
    : [];
  const focusSessions = Array.isArray(rawObj.focusSessions)
    ? rawObj.focusSessions
        .map(normalizeFocusSession)
        .filter((x): x is FocusSession => x !== null)
    : [];
  const taskTimeLogs = Array.isArray(rawObj.taskTimeLogs)
    ? rawObj.taskTimeLogs
        .map(normalizeTaskTimeLog)
        .filter((x): x is TaskTimeLog => x !== null)
    : [];
  const notes = Array.isArray(rawObj.notes)
    ? rawObj.notes.map(normalizeNoteRecord).filter((x): x is Note => x !== null)
    : [];
  const settings = normalizeSettingsList(rawObj.settings);

  const semesters =
    includeAcademicStores && Array.isArray(rawObj.semesters)
      ? rawObj.semesters.map(normalizeSemesterRecord)
      : [];
  const subjects =
    includeAcademicStores && Array.isArray(rawObj.subjects)
      ? rawObj.subjects.map(normalizeSubjectRecord)
      : [];
  const classSchedules =
    includeAcademicStores && Array.isArray(rawObj.classSchedules)
      ? rawObj.classSchedules.map(normalizeClassScheduleRuleRecord)
      : [];
  const classExceptions =
    includeAcademicStores && Array.isArray(rawObj.classExceptions)
      ? rawObj.classExceptions.map(normalizeClassSessionExceptionRecord)
      : [];

  return {
    tasks,
    categories,
    goals,
    habits,
    focusSessions,
    taskTimeLogs,
    notes,
    settings,
    semesters,
    subjects,
    classSchedules,
    classExceptions,
  };
}

function normalizeIncomingDataForImport(
  rawData: Partial<PersonalFlowBackupData>,
  treatAsV1: boolean
): PersonalFlowBackupData {
  return {
    tasks: Array.isArray(rawData.tasks)
      ? rawData.tasks
          .map(normalizeTaskRecord)
          .filter((x): x is Task => x !== null)
      : [],
    categories: Array.isArray(rawData.categories)
      ? rawData.categories
          .map(normalizeCategoryRecord)
          .filter((x): x is Category => x !== null)
      : [],
    goals: Array.isArray(rawData.goals)
      ? rawData.goals
          .map(normalizeGoalRecord)
          .filter((x): x is Goal => x !== null)
      : [],
    habits: Array.isArray(rawData.habits)
      ? rawData.habits
          .map(normalizeHabitRecord)
          .filter((x): x is Habit => x !== null)
      : [],
    focusSessions: Array.isArray(rawData.focusSessions)
      ? rawData.focusSessions
          .map(normalizeFocusSession)
          .filter((x): x is FocusSession => x !== null)
      : [],
    taskTimeLogs: Array.isArray(rawData.taskTimeLogs)
      ? rawData.taskTimeLogs
          .map(normalizeTaskTimeLog)
          .filter((x): x is TaskTimeLog => x !== null)
      : [],
    notes: Array.isArray(rawData.notes)
      ? rawData.notes
          .map(normalizeNoteRecord)
          .filter((x): x is Note => x !== null)
      : [],
    settings: normalizeSettingsList(rawData.settings),
    semesters:
      !treatAsV1 && Array.isArray(rawData.semesters)
        ? rawData.semesters.map(normalizeSemesterRecord)
        : [],
    subjects:
      !treatAsV1 && Array.isArray(rawData.subjects)
        ? rawData.subjects.map(normalizeSubjectRecord)
        : [],
    classSchedules:
      !treatAsV1 && Array.isArray(rawData.classSchedules)
        ? rawData.classSchedules.map(normalizeClassScheduleRuleRecord)
        : [],
    classExceptions:
      !treatAsV1 && Array.isArray(rawData.classExceptions)
        ? rawData.classExceptions.map(normalizeClassSessionExceptionRecord)
        : [],
  };
}

function collectDatasetRelationshipErrors(
  data: PersonalFlowBackupData,
  options: { requireV2BackupMessage?: boolean } = {}
): string[] {
  const errors: string[] = [];

  const academicValidation = validateAcademicScheduleDataset(
    data.semesters,
    data.subjects,
    data.classSchedules,
    data.classExceptions
  );
  if (!academicValidation.valid) {
    errors.push(...academicValidation.issues.map((issue) => issue.message));
  }

  const semestersById = new Map<string, Semester>();
  for (const sem of data.semesters) {
    if (sem && typeof sem.id === 'string' && sem.id.trim()) {
      semestersById.set(sem.id, sem);
    }
  }

  const subjectsById = new Map<string, Subject>();
  for (const subj of data.subjects) {
    if (!subj || typeof subj !== 'object') continue;
    if (subj.credits !== undefined) {
      if (
        typeof subj.credits !== 'number' ||
        !Number.isFinite(subj.credits) ||
        subj.credits < 0
      ) {
        errors.push(
          `Môn học "${subj.name || subj.id}" có số tín chỉ không hợp lệ.`
        );
      }
    }
    if (typeof subj.id === 'string' && subj.id.trim()) {
      subjectsById.set(subj.id, subj);
    }
  }

  for (const rule of data.classSchedules) {
    if (!rule || typeof rule !== 'object') continue;
    const sem = semestersById.get(rule.semesterId);
    if (
      sem &&
      rule.effectiveFrom &&
      rule.effectiveTo &&
      (rule.effectiveFrom < sem.startDate || rule.effectiveTo > sem.endDate)
    ) {
      errors.push(
        `Quy tắc lịch học "${rule.id}" có khoảng hiệu lực (${rule.effectiveFrom} – ${rule.effectiveTo}) nằm ngoài phạm vi học kỳ "${sem.name || sem.id}" (${sem.startDate} – ${sem.endDate}).`
      );
    }
  }

  const v2Hint = options.requireV2BackupMessage
    ? ' Bản sao lưu v1 không chứa dữ liệu học vụ — vui lòng dùng bản sao lưu v2 đầy đủ hoặc chọn chế độ Gộp nếu học kỳ/môn học đã có sẵn trên thiết bị.'
    : '';

  for (const task of data.tasks) {
    if (!task || typeof task !== 'object') continue;
    const taskSemId = normalizeOptionalString(task.semesterId);
    const taskSubjId = normalizeOptionalString(task.subjectId);

    if (taskSemId && !semestersById.has(taskSemId)) {
      errors.push(
        `Công việc "${task.title || task.id}" tham chiếu tới học kỳ không tồn tại ("${taskSemId}").${v2Hint}`
      );
    }

    if (taskSubjId) {
      const subj = subjectsById.get(taskSubjId);
      if (!subj) {
        errors.push(
          `Công việc "${task.title || task.id}" tham chiếu tới môn học không tồn tại ("${taskSubjId}").${v2Hint}`
        );
      } else if (
        taskSemId &&
        subj.semesterId &&
        taskSemId !== subj.semesterId
      ) {
        errors.push(
          `Công việc "${task.title || task.id}" gắn học kỳ "${taskSemId}", không khớp với học kỳ "${subj.semesterId}" của môn học "${subj.name || subj.id}".`
        );
      }
    }
  }

  return errors;
}

function assertValidDatasetRelationships(
  data: PersonalFlowBackupData,
  options: { requireV2BackupMessage?: boolean } = {}
): void {
  const errors = collectDatasetRelationshipErrors(data, options);
  if (errors.length > 0) {
    throw new LocalDatabaseError(errors[0]);
  }
}

async function readAllDataFromDb(): Promise<{
  data: PersonalFlowBackupData;
  allSettings: SettingEntry[];
}> {
  const holder: {
    tasks: Task[];
    categories: Category[];
    goals: Goal[];
    habits: Habit[];
    focusSessions: FocusSession[];
    taskTimeLogs: TaskTimeLog[];
    notes: Note[];
    allSettings: SettingEntry[];
    semesters: Semester[];
    subjects: Subject[];
    classSchedules: ClassScheduleRule[];
    classExceptions: ClassSessionException[];
  } = {
    tasks: [],
    categories: [],
    goals: [],
    habits: [],
    focusSessions: [],
    taskTimeLogs: [],
    notes: [],
    allSettings: [],
    semesters: [],
    subjects: [],
    classSchedules: [],
    classExceptions: [],
  };

  await runMultiStoreTransaction(ALL_V5_DATA_STORES, 'readonly', (stores) => {
    stores[STORE_TASKS].getAll().onsuccess = (e) => {
      holder.tasks = ((e.target as IDBRequest).result as Task[]) ?? [];
    };
    stores[STORE_CATEGORIES].getAll().onsuccess = (e) => {
      holder.categories = ((e.target as IDBRequest).result as Category[]) ?? [];
    };
    stores[STORE_GOALS].getAll().onsuccess = (e) => {
      holder.goals = ((e.target as IDBRequest).result as Goal[]) ?? [];
    };
    stores[STORE_HABITS].getAll().onsuccess = (e) => {
      holder.habits = ((e.target as IDBRequest).result as Habit[]) ?? [];
    };
    stores[STORE_FOCUS_SESSIONS].getAll().onsuccess = (e) => {
      holder.focusSessions =
        ((e.target as IDBRequest).result as FocusSession[]) ?? [];
    };
    stores[STORE_TASK_TIME_LOGS].getAll().onsuccess = (e) => {
      holder.taskTimeLogs =
        ((e.target as IDBRequest).result as TaskTimeLog[]) ?? [];
    };
    stores[STORE_NOTES].getAll().onsuccess = (e) => {
      holder.notes = ((e.target as IDBRequest).result as Note[]) ?? [];
    };
    stores[STORE_SETTINGS].getAll().onsuccess = (e) => {
      holder.allSettings =
        ((e.target as IDBRequest).result as SettingEntry[]) ?? [];
    };
    stores[STORE_SEMESTERS].getAll().onsuccess = (e) => {
      holder.semesters = ((e.target as IDBRequest).result as Semester[]) ?? [];
    };
    stores[STORE_SUBJECTS].getAll().onsuccess = (e) => {
      holder.subjects = ((e.target as IDBRequest).result as Subject[]) ?? [];
    };
    stores[STORE_CLASS_SCHEDULES].getAll().onsuccess = (e) => {
      holder.classSchedules =
        ((e.target as IDBRequest).result as ClassScheduleRule[]) ?? [];
    };
    stores[STORE_CLASS_EXCEPTIONS].getAll().onsuccess = (e) => {
      holder.classExceptions =
        ((e.target as IDBRequest).result as ClassSessionException[]) ?? [];
    };
    return holder;
  });

  const exportableSettings = holder.allSettings.filter(
    (entry) => !INTERNAL_NON_EXPORTED_SETTING_KEYS.has(entry.key)
  );

  return {
    data: {
      tasks: holder.tasks,
      categories: holder.categories,
      goals: holder.goals,
      habits: holder.habits,
      focusSessions: holder.focusSessions,
      taskTimeLogs: holder.taskTimeLogs,
      notes: holder.notes,
      settings: exportableSettings,
      semesters: holder.semesters,
      subjects: holder.subjects,
      classSchedules: holder.classSchedules,
      classExceptions: holder.classExceptions,
    },
    allSettings: holder.allSettings,
  };
}

function syncThemeCacheFromSettings(settings: SettingEntry[]): void {
  try {
    const themeEntry = settings.find((s) => s.key === 'theme');
    if (themeEntry?.value === 'dark' || themeEntry?.value === 'light') {
      localStorage.setItem(LOCAL_THEME_CACHE_KEY, themeEntry.value as ThemeMode);
    }
  } catch {
    // Ignore localStorage access restrictions
  }
}

function compareUpdatedAt(
  localUpdatedAt: string,
  incomingUpdatedAt: string
): 'local' | 'incoming' | 'equal' {
  const localMs = Date.parse(localUpdatedAt || '');
  const incomingMs = Date.parse(incomingUpdatedAt || '');
  if (!Number.isNaN(localMs) && !Number.isNaN(incomingMs)) {
    if (localMs > incomingMs) return 'local';
    if (incomingMs > localMs) return 'incoming';
    return 'equal';
  }
  if (localUpdatedAt > incomingUpdatedAt) return 'local';
  if (incomingUpdatedAt > localUpdatedAt) return 'incoming';
  return 'equal';
}

function getTaskContentSignature(task: Task): string {
  return JSON.stringify(
    canonicalizeValue({
      title: task.title,
      description: task.description,
      dueDate: task.dueDate,
      deadline: task.deadline,
      startTime: task.startTime,
      endTime: task.endTime,
      category: task.category,
      color: task.color,
      priority: task.priority,
      status: task.status,
      checklist: task.checklist,
      notes: task.notes,
      reminder: task.reminder,
      recurrence: task.recurrence,
      seriesId: task.seriesId ?? '',
      goalId: task.goalId ?? '',
      semesterId: task.semesterId ?? '',
      subjectId: task.subjectId ?? '',
      academicType: task.academicType ?? '',
      completedAt: task.completedAt,
    })
  );
}

function getCategoryContentSignature(cat: Category): string {
  return JSON.stringify(
    canonicalizeValue({
      name: cat.name,
      color: cat.color,
      isDefault: Boolean(cat.isDefault),
    })
  );
}

function getGoalContentSignature(goal: Goal): string {
  return JSON.stringify(
    canonicalizeValue({
      title: goal.title,
      description: goal.description,
      startDate: goal.startDate,
      deadline: goal.deadline,
      priority: goal.priority,
      color: goal.color,
      linkedTaskIds: goal.linkedTaskIds,
      milestones: goal.milestones,
      isCompleted: goal.isCompleted,
      completedAt: goal.completedAt,
    })
  );
}

function getHabitContentSignature(habit: Habit): string {
  return JSON.stringify(
    canonicalizeValue({
      name: habit.name,
      description: habit.description,
      startDate: habit.startDate,
      frequency: habit.frequency,
      weekdays: habit.weekdays,
      restWeekdays: habit.restWeekdays,
      targetCount: habit.targetCount,
      reminderTime: habit.reminderTime,
      color: habit.color,
      logs: habit.logs,
      restDates: habit.restDates,
    })
  );
}

function getNoteContentSignature(note: Note): string {
  return JSON.stringify(
    canonicalizeValue({
      title: note.title,
      content: note.content,
      category: note.category,
      isPinned: note.isPinned,
      taskId: note.taskId,
      goalId: note.goalId,
      habitId: note.habitId,
    })
  );
}

function getSemesterContentSignature(sem: Semester): string {
  return JSON.stringify(
    canonicalizeValue({
      name: sem.name,
      startDate: sem.startDate,
      endDate: sem.endDate,
      status: sem.status,
      notes: sem.notes,
    })
  );
}

function getSubjectContentSignature(subj: Subject): string {
  return JSON.stringify(
    canonicalizeValue({
      semesterId: subj.semesterId ?? '',
      name: subj.name ?? '',
      code: subj.code ?? '',
      lecturer: subj.lecturer ?? '',
      room: subj.room ?? '',
      building: subj.building ?? '',
      color: subj.color ?? '',
      notes: subj.notes ?? '',
      onlineUrl: subj.onlineUrl ?? '',
      materials: subj.materials ?? [],
      credits: subj.credits ?? null,
    })
  );
}

function getClassScheduleRuleContentSignature(rule: ClassScheduleRule): string {
  return JSON.stringify(
    canonicalizeValue({
      semesterId: rule.semesterId,
      subjectId: rule.subjectId,
      weekday: rule.weekday,
      startTime: rule.startTime,
      endTime: rule.endTime,
      roomOverride: rule.roomOverride ?? '',
      buildingOverride: rule.buildingOverride ?? '',
      sessionType: rule.sessionType ?? '',
      effectiveFrom: rule.effectiveFrom,
      effectiveTo: rule.effectiveTo,
      weekPattern: rule.weekPattern,
      seriesGroupId: rule.seriesGroupId,
      notes: rule.notes ?? '',
    })
  );
}

function getClassSessionExceptionContentSignature(
  exc: ClassSessionException
): string {
  return JSON.stringify(
    canonicalizeValue({
      ruleId: exc.ruleId ?? '',
      subjectId: exc.subjectId,
      semesterId: exc.semesterId,
      originalDate: exc.originalDate,
      date: exc.date,
      startTime: exc.startTime,
      endTime: exc.endTime,
      roomOverride: exc.roomOverride ?? '',
      buildingOverride: exc.buildingOverride ?? '',
      sessionType: exc.sessionType ?? '',
      status: exc.status,
      exceptionType: exc.exceptionType,
      makeupForExceptionId: exc.makeupForExceptionId ?? '',
      cancelReason: exc.cancelReason ?? '',
      notes: exc.notes ?? '',
    })
  );
}

function summarizeTask(task: Task): string {
  const parts: string[] = [task.title];
  if (task.dueDate) parts.push(`Ngày ${task.dueDate}`);
  if (task.startTime) {
    parts.push(
      task.endTime ? `${task.startTime}–${task.endTime}` : task.startTime
    );
  }
  const statusMap: Record<Task['status'], string> = {
    todo: 'Chưa làm',
    in_progress: 'Đang làm',
    completed: 'Hoàn thành',
    paused: 'Tạm hoãn',
    overdue: 'Quá hạn',
  };
  parts.push(`Trạng thái: ${statusMap[task.status]}`);
  return parts.join(' • ');
}

function summarizeGoal(goal: Goal): string {
  const doneMilestones = goal.milestones.filter((m) => m.completed).length;
  return `${goal.title} • ${
    goal.isCompleted ? 'Đã hoàn thành' : 'Đang thực hiện'
  } • ${doneMilestones}/${goal.milestones.length} cột mốc`;
}

function summarizeHabit(habit: Habit): string {
  const loggedDays = Object.keys(habit.logs || {}).length;
  return `${habit.name} • Mục tiêu ${habit.targetCount}/ngày • ${loggedDays} ngày đã ghi nhận`;
}

function summarizeNote(note: Note): string {
  const preview = note.content.replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${note.title || 'Không tiêu đề'} (${note.category})${
    preview ? ` • "${preview}${note.content.length > 60 ? '...' : ''}"` : ''
  }`;
}

function summarizeCategory(cat: Category): string {
  return `${cat.name} (Màu ${cat.color})`;
}

function summarizeSemester(sem: Semester): string {
  return `${sem.name || sem.id} • ${sem.startDate} → ${sem.endDate} • ${
    SEMESTER_STATUS_LABELS[sem.status] ?? sem.status
  }`;
}

function summarizeSubject(subj: Subject): string {
  const name = subj.name || DEFAULT_SUBJECT_DISPLAY_NAME;
  const code = subj.code ? ` (${subj.code})` : '';
  const lecturer = subj.lecturer ? ` • GV: ${subj.lecturer}` : '';
  return `${name}${code}${lecturer}`;
}

function summarizeClassScheduleRule(rule: ClassScheduleRule): string {
  const weekdayLabel =
    rule.weekday === 0 ? 'Chủ Nhật' : `Thứ ${rule.weekday + 1}`;
  return `${weekdayLabel} • ${rule.startTime}–${rule.endTime} • ${rule.effectiveFrom} → ${rule.effectiveTo}`;
}

function summarizeClassSessionException(exc: ClassSessionException): string {
  const timePart = exc.startTime
    ? ` (${exc.startTime}–${exc.endTime})`
    : '';
  return `${exc.exceptionType} • ${exc.date}${timePart}`;
}

function cloneWithNewIdForConflict(
  entityType: BackupConflictItem['entityType'],
  incomingRecord: BackupConflictItem['incomingRecord']
): BackupConflictItem['incomingRecord'] {
  const newId =
    entityType === 'category'
      ? `cat_${generateUniqueId()}`
      : generateUniqueId();
  const nowISO = new Date().toISOString();

  switch (entityType) {
    case 'task': {
      const t = incomingRecord as Task;
      return {
        ...t,
        id: newId,
        title: `${t.title} (Bản sao)`,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'category': {
      const c = incomingRecord as Category;
      return {
        ...c,
        id: newId,
        name: `${c.name} (Bản sao)`,
        isDefault: false,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'goal': {
      const g = incomingRecord as Goal;
      return {
        ...g,
        id: newId,
        title: `${g.title} (Bản sao)`,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'habit': {
      const h = incomingRecord as Habit;
      return {
        ...h,
        id: newId,
        name: `${h.name} (Bản sao)`,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'note': {
      const n = incomingRecord as Note;
      return {
        ...n,
        id: newId,
        title: `${n.title || 'Ghi chú'} (Bản sao)`,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'semester': {
      const s = incomingRecord as Semester;
      return {
        ...s,
        id: newId,
        name: `${s.name || 'Học kỳ'} (Bản sao)`,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'subject': {
      const s = incomingRecord as Subject;
      return {
        ...s,
        id: newId,
        name: `${s.name || DEFAULT_SUBJECT_DISPLAY_NAME} (Bản sao)`,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'classSchedule': {
      const r = incomingRecord as ClassScheduleRule;
      return {
        ...r,
        id: newId,
        seriesGroupId: newId,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
    case 'classException': {
      const e = incomingRecord as ClassSessionException;
      return {
        ...e,
        id: newId,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
    }
  }
}

function buildSnapshotFromCurrentData(
  reason: string,
  data: PersonalFlowBackupData
): BackupRestoreSnapshot {
  return {
    id: generateUniqueId(),
    createdAt: new Date().toISOString(),
    reason,
    counts: countBackupData(data),
    data,
  };
}

function mergeArrayById<T extends { id: string }>(
  existing: T[],
  updates: T[]
): T[] {
  if (updates.length === 0) return [...existing];
  const byId = new Map<string, T>();
  const order: string[] = [];
  for (const item of existing) {
    byId.set(item.id, item);
    order.push(item.id);
  }
  for (const item of updates) {
    if (!byId.has(item.id)) {
      order.push(item.id);
    }
    byId.set(item.id, item);
  }
  return order.map((id) => byId.get(id)!);
}

export const backupService = {
  async exportAllDataToBackup(): Promise<{
    backup: PersonalFlowBackupFile;
    jsonString: string;
  }> {
    const { data } = await readAllDataFromDb();
    const exportedAt = new Date().toISOString();
    const counts = countBackupData(data);
    const checksum = computeBackupChecksum(data);

    const backup: PersonalFlowBackupFile = {
      app: 'PersonalFlow',
      appVersion: APP_VERSION,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      dbVersion: DB_VERSION,
      exportedAt,
      checksum,
      counts,
      data,
    };

    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: LAST_BACKUP_AT_KEY, value: exportedAt })
    );

    const jsonString = JSON.stringify(backup, null, 2);
    return { backup, jsonString };
  },

  async getAcademicCounts(): Promise<{
    semesters: number;
    subjects: number;
    classSchedules: number;
    classExceptions: number;
  }> {
    const counts = {
      semesters: 0,
      subjects: 0,
      classSchedules: 0,
      classExceptions: 0,
    };
    await runMultiStoreTransaction(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readonly',
      (stores) => {
        stores[STORE_SEMESTERS].count().onsuccess = (e) => {
          counts.semesters = Number((e.target as IDBRequest).result ?? 0);
        };
        stores[STORE_SUBJECTS].count().onsuccess = (e) => {
          counts.subjects = Number((e.target as IDBRequest).result ?? 0);
        };
        stores[STORE_CLASS_SCHEDULES].count().onsuccess = (e) => {
          counts.classSchedules = Number((e.target as IDBRequest).result ?? 0);
        };
        stores[STORE_CLASS_EXCEPTIONS].count().onsuccess = (e) => {
          counts.classExceptions = Number((e.target as IDBRequest).result ?? 0);
        };
      }
    );
    return counts;
  },

  async getLastBackupAt(): Promise<string | null> {
    try {
      const record = await runTransaction<SettingEntry | undefined>(
        STORE_SETTINGS,
        'readonly',
        (store) => store.get(LAST_BACKUP_AT_KEY)
      );
      return typeof record?.value === 'string' ? record.value : null;
    } catch {
      return null;
    }
  },

  async getLatestRestoreSnapshot(): Promise<BackupRestoreSnapshot | null> {
    try {
      const record = await runTransaction<SettingEntry | undefined>(
        STORE_SETTINGS,
        'readonly',
        (store) => store.get(PRE_IMPORT_SNAPSHOT_KEY)
      );
      if (
        record?.value &&
        typeof record.value === 'object' &&
        (record.value as BackupRestoreSnapshot).data
      ) {
        const rawSnapshot = record.value as BackupRestoreSnapshot;
        const normalizedData = normalizeIncomingDataForImport(
          rawSnapshot.data,
          false
        );
        return {
          ...rawSnapshot,
          counts: countBackupData(normalizedData),
          data: normalizedData,
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  async saveRestoreSnapshot(reason: string): Promise<BackupRestoreSnapshot> {
    const { data } = await readAllDataFromDb();
    const snapshot = buildSnapshotFromCurrentData(reason, data);

    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: PRE_IMPORT_SNAPSHOT_KEY, value: snapshot })
    );

    return snapshot;
  },

  async rollbackToLatestSnapshot(): Promise<BackupRestoreSnapshot> {
    const snapshot = await this.getLatestRestoreSnapshot();
    if (!snapshot) {
      throw new LocalDatabaseError(
        'Không tìm thấy điểm khôi phục gần nhất để hoàn tác.'
      );
    }

    const lastBackupAt = await this.getLastBackupAt();
    const { data } = snapshot;

    assertValidDatasetRelationships(data);

    await runMultiStoreTransaction(ALL_V5_DATA_STORES, 'readwrite', (stores) => {
      for (const name of ALL_V5_DATA_STORES) {
        stores[name].clear();
      }
      for (const task of data.tasks) stores[STORE_TASKS].put(task);
      for (const cat of data.categories) stores[STORE_CATEGORIES].put(cat);
      for (const goal of data.goals) stores[STORE_GOALS].put(goal);
      for (const habit of data.habits) stores[STORE_HABITS].put(habit);
      for (const session of data.focusSessions) {
        stores[STORE_FOCUS_SESSIONS].put(session);
      }
      for (const log of data.taskTimeLogs) {
        stores[STORE_TASK_TIME_LOGS].put(log);
      }
      for (const note of data.notes) stores[STORE_NOTES].put(note);
      for (const semester of data.semesters) {
        stores[STORE_SEMESTERS].put(semester);
      }
      for (const subject of data.subjects) {
        stores[STORE_SUBJECTS].put(subject);
      }
      for (const rule of data.classSchedules) {
        stores[STORE_CLASS_SCHEDULES].put(rule);
      }
      for (const exc of data.classExceptions) {
        stores[STORE_CLASS_EXCEPTIONS].put(exc);
      }

      for (const setting of data.settings) {
        if (!INTERNAL_NON_EXPORTED_SETTING_KEYS.has(setting.key)) {
          stores[STORE_SETTINGS].put(setting);
        }
      }
      stores[STORE_SETTINGS].put({
        key: PRE_IMPORT_SNAPSHOT_KEY,
        value: snapshot,
      });
      if (lastBackupAt) {
        stores[STORE_SETTINGS].put({
          key: LAST_BACKUP_AT_KEY,
          value: lastBackupAt,
        });
      }
    });

    syncThemeCacheFromSettings(data.settings);
    return snapshot;
  },

  parseAndValidateBackupJson(rawText: string): BackupValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        valid: false,
        errors: ['Tệp không phải định dạng JSON hợp lệ.'],
        warnings: [],
        isLegacyFormat: false,
        hasAcademicData: false,
        checksumStatus: 'missing',
        exportedAt: '',
        appVersion: '',
        schemaVersion: 0,
        counts: emptyCounts(),
        data: null,
      };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        valid: false,
        errors: ['Cấu trúc JSON gốc không phải một đối tượng sao lưu hợp lệ.'],
        warnings: [],
        isLegacyFormat: false,
        hasAcademicData: false,
        checksumStatus: 'missing',
        exportedAt: '',
        appVersion: '',
        schemaVersion: 0,
        counts: emptyCounts(),
        data: null,
      };
    }

    const obj = parsed as Record<string, unknown>;

    // Detect legacy pre-v1 export (top-level tasks/categories without data wrapper)
    const isModernWrapper = Boolean(
      obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
    );

    if (!isModernWrapper) {
      const looksLikeLegacy =
        obj.app === 'PersonalFlow' &&
        (Array.isArray(obj.tasks) || Array.isArray(obj.categories));

      if (!looksLikeLegacy) {
        return {
          valid: false,
          errors: [
            'Tệp JSON không phải bản sao lưu của PersonalFlow hoặc thiếu trường dữ liệu (data).',
          ],
          warnings: [],
          isLegacyFormat: false,
          hasAcademicData: false,
          checksumStatus: 'missing',
          exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
          appVersion: '',
          schemaVersion: 0,
          counts: emptyCounts(),
          data: null,
        };
      }

      const normalizedLegacy = normalizeBackupData(obj, {
        includeAcademicStores: false,
      });
      v1NormalizedDataObjects.add(normalizedLegacy);
      warnings.push(
        'Tệp sao lưu thuộc định dạng phiên bản cũ (chưa có dữ liệu học vụ và mã checksum). Chế độ Gộp sẽ giữ nguyên dữ liệu học vụ hiện có; chế độ Thay thế sẽ xóa toàn bộ dữ liệu học vụ trên thiết bị.'
      );
      return {
        valid: true,
        errors: [],
        warnings,
        isLegacyFormat: true,
        hasAcademicData: false,
        checksumStatus: 'missing',
        exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
        appVersion: '1.0.0 (cũ)',
        schemaVersion: 0,
        counts: countBackupData(normalizedLegacy),
        data: normalizedLegacy,
      };
    }

    if (obj.app !== undefined && obj.app !== 'PersonalFlow') {
      errors.push('Tên ứng dụng trong tệp sao lưu không khớp với PersonalFlow.');
    }

    const schemaVersion =
      typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
    if (
      !Number.isInteger(schemaVersion) ||
      schemaVersion > BACKUP_SCHEMA_VERSION ||
      schemaVersion < 1
    ) {
      errors.push(
        `Phiên bản cấu trúc dữ liệu (v${String(schemaVersion)}) không tương thích với phiên bản hiện tại (v${BACKUP_SCHEMA_VERSION}).`
      );
    }

    const isV2 = schemaVersion >= 2;
    const rawData = obj.data as Record<string, unknown>;
    const v1ArrayKeys = [
      'tasks',
      'categories',
      'goals',
      'habits',
      'focusSessions',
      'taskTimeLogs',
      'notes',
      'settings',
    ];
    const academicArrayKeys = [
      'semesters',
      'subjects',
      'classSchedules',
      'classExceptions',
    ];
    const keysToCheck = isV2
      ? [...v1ArrayKeys, ...academicArrayKeys]
      : v1ArrayKeys;

    for (const key of keysToCheck) {
      if (rawData[key] !== undefined && !Array.isArray(rawData[key])) {
        errors.push(`Trường dữ liệu "${key}" bị sai định dạng danh sách.`);
      }
    }

    if (isV2) {
      if (!hasV2AcademicShape(rawData)) {
        errors.push(
          'Bản sao lưu đánh dấu phiên bản v2 nhưng thiếu toàn bộ các trường dữ liệu học vụ (semesters, subjects, classSchedules, classExceptions).'
        );
      }
      for (const academicKey of academicArrayKeys) {
        const list = rawData[academicKey];
        if (Array.isArray(list)) {
          for (let idx = 0; idx < list.length; idx++) {
            if (!isPlainObject(list[idx])) {
              errors.push(
                `Bản ghi thứ ${idx + 1} trong "${academicKey}" không phải đối tượng hợp lệ.`
              );
            }
          }
        }
      }

      if (Array.isArray(rawData.tasks)) {
        for (const rawTask of rawData.tasks) {
          if (isPlainObject(rawTask)) {
            const rawAcademicType = rawTask.academicType;
            if (
              rawAcademicType !== undefined &&
              rawAcademicType !== '' &&
              !isValidAcademicTaskType(rawAcademicType)
            ) {
              errors.push(
                `Công việc "${String(rawTask.title || rawTask.id || '')}" có academicType không hợp lệ ("${String(rawAcademicType)}").`
              );
            }
          }
        }
      }
    }

    const normalized = normalizeBackupData(rawData, {
      includeAcademicStores: isV2,
    });

    if (isV2 && errors.length === 0) {
      const relationErrors = collectDatasetRelationshipErrors(normalized);
      errors.push(...relationErrors);
    }

    if (!isV2) {
      warnings.push(
        'Tệp sao lưu thuộc phiên bản v1 (chỉ gồm 8 kho dữ liệu cơ bản, không bao gồm Học kỳ, Môn học, Thời khóa biểu và Ngoại lệ buổi học). Khi Gộp, dữ liệu học vụ hiện có trên máy được giữ nguyên; khi Thay thế, dữ liệu học vụ hiện có trên máy sẽ bị xóa.'
      );
      const hasTaskAcademicLinks = normalized.tasks.some(
        (t) => Boolean(t.semesterId || t.subjectId)
      );
      if (hasTaskAcademicLinks) {
        warnings.push(
          'Bản sao lưu v1 này có công việc mang liên kết học vụ (semesterId/subjectId). Chế độ Thay thế sẽ từ chối nếu không có bản sao lưu v2.'
        );
      }
    }

    let checksumStatus: BackupValidationResult['checksumStatus'] = 'missing';
    if (typeof obj.checksum === 'string' && obj.checksum.trim()) {
      const expectedOnRaw = computeBackupChecksum(rawData);
      const v1NormalizedSubset = {
        tasks: normalized.tasks,
        categories: normalized.categories,
        goals: normalized.goals,
        habits: normalized.habits,
        focusSessions: normalized.focusSessions,
        taskTimeLogs: normalized.taskTimeLogs,
        notes: normalized.notes,
        settings: normalized.settings,
      };
      const expectedOnNormalized = isV2
        ? computeBackupChecksum(normalized)
        : computeBackupChecksum(v1NormalizedSubset);

      if (
        obj.checksum === expectedOnRaw ||
        obj.checksum === expectedOnNormalized
      ) {
        checksumStatus = 'valid';
      } else {
        checksumStatus = 'mismatch';
        errors.push(
          'Mã kiểm tra tính hợp lệ (checksum) không khớp — tệp có thể đã bị hỏng hoặc chỉnh sửa thủ công.'
        );
      }
    } else {
      warnings.push('Tệp sao lưu không kèm mã kiểm tra checksum.');
    }

    if (errors.length === 0 && !isV2) {
      v1NormalizedDataObjects.add(normalized);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      isLegacyFormat: false,
      hasAcademicData: isV2,
      checksumStatus,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
      appVersion:
        typeof obj.appVersion === 'string' ? obj.appVersion : 'Không rõ',
      schemaVersion,
      counts: countBackupData(normalized),
      data: errors.length === 0 ? normalized : null,
    };
  },

  async analyzeMergePlan(
    incoming: PersonalFlowBackupData,
    options?: { schemaVersion?: number; hasAcademicData?: boolean }
  ): Promise<BackupMergePlan> {
    const { data: local } = await readAllDataFromDb();
    const newCounts = emptyCounts();
    const unchangedCounts = emptyCounts();
    const conflicts: BackupConflictItem[] = [];

    const includeAcademic =
      options?.hasAcademicData ??
      (options?.schemaVersion !== undefined
        ? options.schemaVersion >= 2
        : hasV2AcademicShape(incoming));

    // Tasks
    const localTaskMap = new Map(local.tasks.map((t) => [t.id, t]));
    for (const inc of incoming.tasks) {
      const cur = localTaskMap.get(inc.id);
      if (!cur) {
        newCounts.tasks += 1;
      } else if (getTaskContentSignature(cur) === getTaskContentSignature(inc)) {
        unchangedCounts.tasks += 1;
      } else {
        conflicts.push({
          conflictKey: `task:${inc.id}`,
          entityType: 'task',
          entityLabel: 'Công việc',
          id: inc.id,
          title: inc.title || cur.title,
          localUpdatedAt: cur.updatedAt,
          incomingUpdatedAt: inc.updatedAt,
          newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
          localSummary: summarizeTask(cur),
          incomingSummary: summarizeTask(inc),
          localRecord: cur,
          incomingRecord: inc,
        });
      }
    }

    // Categories
    const localCatMap = new Map(local.categories.map((c) => [c.id, c]));
    for (const inc of incoming.categories) {
      const cur = localCatMap.get(inc.id);
      if (!cur) {
        newCounts.categories += 1;
      } else if (
        getCategoryContentSignature(cur) === getCategoryContentSignature(inc)
      ) {
        unchangedCounts.categories += 1;
      } else {
        conflicts.push({
          conflictKey: `category:${inc.id}`,
          entityType: 'category',
          entityLabel: 'Danh mục',
          id: inc.id,
          title: inc.name || cur.name,
          localUpdatedAt: cur.updatedAt,
          incomingUpdatedAt: inc.updatedAt,
          newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
          localSummary: summarizeCategory(cur),
          incomingSummary: summarizeCategory(inc),
          localRecord: cur,
          incomingRecord: inc,
        });
      }
    }

    // Goals
    const localGoalMap = new Map(local.goals.map((g) => [g.id, g]));
    for (const inc of incoming.goals) {
      const cur = localGoalMap.get(inc.id);
      if (!cur) {
        newCounts.goals += 1;
      } else if (getGoalContentSignature(cur) === getGoalContentSignature(inc)) {
        unchangedCounts.goals += 1;
      } else {
        conflicts.push({
          conflictKey: `goal:${inc.id}`,
          entityType: 'goal',
          entityLabel: 'Mục tiêu',
          id: inc.id,
          title: inc.title || cur.title,
          localUpdatedAt: cur.updatedAt,
          incomingUpdatedAt: inc.updatedAt,
          newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
          localSummary: summarizeGoal(cur),
          incomingSummary: summarizeGoal(inc),
          localRecord: cur,
          incomingRecord: inc,
        });
      }
    }

    // Habits
    const localHabitMap = new Map(local.habits.map((h) => [h.id, h]));
    for (const inc of incoming.habits) {
      const cur = localHabitMap.get(inc.id);
      if (!cur) {
        newCounts.habits += 1;
        newCounts.habitLogEntries += Object.keys(inc.logs || {}).length;
      } else if (
        getHabitContentSignature(cur) === getHabitContentSignature(inc)
      ) {
        unchangedCounts.habits += 1;
        unchangedCounts.habitLogEntries += Object.keys(inc.logs || {}).length;
      } else {
        conflicts.push({
          conflictKey: `habit:${inc.id}`,
          entityType: 'habit',
          entityLabel: 'Thói quen',
          id: inc.id,
          title: inc.name || cur.name,
          localUpdatedAt: cur.updatedAt,
          incomingUpdatedAt: inc.updatedAt,
          newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
          localSummary: summarizeHabit(cur),
          incomingSummary: summarizeHabit(inc),
          localRecord: cur,
          incomingRecord: inc,
        });
      }
    }

    // Notes
    const localNoteMap = new Map(local.notes.map((n) => [n.id, n]));
    for (const inc of incoming.notes) {
      const cur = localNoteMap.get(inc.id);
      if (!cur) {
        newCounts.notes += 1;
      } else if (getNoteContentSignature(cur) === getNoteContentSignature(inc)) {
        unchangedCounts.notes += 1;
      } else {
        conflicts.push({
          conflictKey: `note:${inc.id}`,
          entityType: 'note',
          entityLabel: 'Ghi chú',
          id: inc.id,
          title: inc.title || cur.title || 'Không có tiêu đề',
          localUpdatedAt: cur.updatedAt,
          incomingUpdatedAt: inc.updatedAt,
          newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
          localSummary: summarizeNote(cur),
          incomingSummary: summarizeNote(inc),
          localRecord: cur,
          incomingRecord: inc,
        });
      }
    }

    // Focus sessions (immutable logs matched by id)
    const localFocusIds = new Set(local.focusSessions.map((f) => f.id));
    for (const inc of incoming.focusSessions) {
      if (localFocusIds.has(inc.id)) {
        unchangedCounts.focusSessions += 1;
      } else {
        newCounts.focusSessions += 1;
      }
    }

    // Task time logs (immutable logs matched by id)
    const localLogIds = new Set(local.taskTimeLogs.map((l) => l.id));
    for (const inc of incoming.taskTimeLogs) {
      if (localLogIds.has(inc.id)) {
        unchangedCounts.taskTimeLogs += 1;
      } else {
        newCounts.taskTimeLogs += 1;
      }
    }

    // Settings (only count new settings keys)
    const localSettingKeys = new Set(local.settings.map((s) => s.key));
    for (const inc of incoming.settings) {
      if (INTERNAL_NON_EXPORTED_SETTING_KEYS.has(inc.key)) continue;
      if (localSettingKeys.has(inc.key)) {
        unchangedCounts.settings += 1;
      } else {
        newCounts.settings += 1;
      }
    }

    if (includeAcademic) {
      // Semesters
      const localSemMap = new Map(local.semesters.map((s) => [s.id, s]));
      for (const inc of incoming.semesters ?? []) {
        const cur = localSemMap.get(inc.id);
        if (!cur) {
          newCounts.semesters += 1;
        } else if (
          getSemesterContentSignature(cur) === getSemesterContentSignature(inc)
        ) {
          unchangedCounts.semesters += 1;
        } else {
          conflicts.push({
            conflictKey: `semester:${inc.id}`,
            entityType: 'semester',
            entityLabel: 'Học kỳ',
            id: inc.id,
            title: inc.name || cur.name || inc.id,
            localUpdatedAt: cur.updatedAt,
            incomingUpdatedAt: inc.updatedAt,
            newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
            localSummary: summarizeSemester(cur),
            incomingSummary: summarizeSemester(inc),
            localRecord: cur,
            incomingRecord: inc,
          });
        }
      }

      // Subjects
      const localSubjMap = new Map(local.subjects.map((s) => [s.id, s]));
      for (const inc of incoming.subjects ?? []) {
        const cur = localSubjMap.get(inc.id);
        if (!cur) {
          newCounts.subjects += 1;
        } else if (
          getSubjectContentSignature(cur) === getSubjectContentSignature(inc)
        ) {
          unchangedCounts.subjects += 1;
        } else {
          conflicts.push({
            conflictKey: `subject:${inc.id}`,
            entityType: 'subject',
            entityLabel: 'Môn học',
            id: inc.id,
            title:
              inc.name || cur.name || DEFAULT_SUBJECT_DISPLAY_NAME,
            localUpdatedAt: cur.updatedAt,
            incomingUpdatedAt: inc.updatedAt,
            newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
            localSummary: summarizeSubject(cur),
            incomingSummary: summarizeSubject(inc),
            localRecord: cur,
            incomingRecord: inc,
          });
        }
      }

      // Class Schedules
      const localRuleMap = new Map(local.classSchedules.map((r) => [r.id, r]));
      for (const inc of incoming.classSchedules ?? []) {
        const cur = localRuleMap.get(inc.id);
        if (!cur) {
          newCounts.classSchedules += 1;
        } else if (
          getClassScheduleRuleContentSignature(cur) ===
          getClassScheduleRuleContentSignature(inc)
        ) {
          unchangedCounts.classSchedules += 1;
        } else {
          conflicts.push({
            conflictKey: `classSchedule:${inc.id}`,
            entityType: 'classSchedule',
            entityLabel: 'Lịch học tuần',
            id: inc.id,
            title: `Lịch ${summarizeClassScheduleRule(inc)}`,
            localUpdatedAt: cur.updatedAt,
            incomingUpdatedAt: inc.updatedAt,
            newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
            localSummary: summarizeClassScheduleRule(cur),
            incomingSummary: summarizeClassScheduleRule(inc),
            localRecord: cur,
            incomingRecord: inc,
          });
        }
      }

      // Class Exceptions
      const localExcMap = new Map(local.classExceptions.map((e) => [e.id, e]));
      for (const inc of incoming.classExceptions ?? []) {
        const cur = localExcMap.get(inc.id);
        if (!cur) {
          newCounts.classExceptions += 1;
        } else if (
          getClassSessionExceptionContentSignature(cur) ===
          getClassSessionExceptionContentSignature(inc)
        ) {
          unchangedCounts.classExceptions += 1;
        } else {
          conflicts.push({
            conflictKey: `classException:${inc.id}`,
            entityType: 'classException',
            entityLabel: 'Ngoại lệ lịch học',
            id: inc.id,
            title: summarizeClassSessionException(inc),
            localUpdatedAt: cur.updatedAt,
            incomingUpdatedAt: inc.updatedAt,
            newerSide: compareUpdatedAt(cur.updatedAt, inc.updatedAt),
            localSummary: summarizeClassSessionException(cur),
            incomingSummary: summarizeClassSessionException(inc),
            localRecord: cur,
            incomingRecord: inc,
          });
        }
      }
    }

    const totalNew =
      newCounts.tasks +
      newCounts.categories +
      newCounts.goals +
      newCounts.habits +
      newCounts.focusSessions +
      newCounts.taskTimeLogs +
      newCounts.notes +
      newCounts.semesters +
      newCounts.subjects +
      newCounts.classSchedules +
      newCounts.classExceptions;

    const totalUnchanged =
      unchangedCounts.tasks +
      unchangedCounts.categories +
      unchangedCounts.goals +
      unchangedCounts.habits +
      unchangedCounts.focusSessions +
      unchangedCounts.taskTimeLogs +
      unchangedCounts.notes +
      unchangedCounts.semesters +
      unchangedCounts.subjects +
      unchangedCounts.classSchedules +
      unchangedCounts.classExceptions;

    return {
      newCounts,
      unchangedCounts,
      conflicts,
      totalNew,
      totalUnchanged,
      totalConflicts: conflicts.length,
    };
  },

  async executeBackupImport(options: {
    incomingData: PersonalFlowBackupData;
    mode: BackupImportMode;
    conflictDecisions?: Record<string, ConflictResolutionChoice>;
    sourceSchemaVersion?: number;
    confirmV1ReplaceWipe?: boolean;
    simulateFailureAfterSnapshot?: boolean;
  }): Promise<BackupExecutionResult> {
    const {
      incomingData,
      mode,
      conflictDecisions = {},
      sourceSchemaVersion,
      confirmV1ReplaceWipe = false,
      simulateFailureAfterSnapshot = false,
    } = options;

    const hasAcademicArrays =
      Array.isArray(
        (incomingData as Partial<PersonalFlowBackupData>).semesters
      ) &&
      Array.isArray(
        (incomingData as Partial<PersonalFlowBackupData>).subjects
      ) &&
      Array.isArray(
        (incomingData as Partial<PersonalFlowBackupData>).classSchedules
      ) &&
      Array.isArray(
        (incomingData as Partial<PersonalFlowBackupData>).classExceptions
      );

    const isV1Source =
      sourceSchemaVersion !== undefined
        ? sourceSchemaVersion < 2
        : v1NormalizedDataObjects.has(incomingData) || !hasAcademicArrays;

    if (mode === 'replace' && isV1Source && confirmV1ReplaceWipe !== true) {
      throw new LocalDatabaseError(
        'Bản sao lưu phiên bản v1 không chứa dữ liệu học vụ (Học kỳ, Môn học, Thời khóa biểu, Ngoại lệ). Chế độ Thay thế sẽ xóa toàn bộ dữ liệu học vụ hiện có — vui lòng xác nhận rõ ràng trước khi thực hiện.'
      );
    }

    const normalizedIncoming = normalizeIncomingDataForImport(
      incomingData,
      isV1Source
    );

    const { data: currentData } = await readAllDataFromDb();
    const lastBackupAt = await this.getLastBackupAt();

    const reason =
      mode === 'replace'
        ? 'Trước khi thay thế toàn bộ dữ liệu từ bản sao lưu JSON'
        : 'Trước khi gộp dữ liệu từ bản sao lưu JSON';
    const snapshot = buildSnapshotFromCurrentData(reason, currentData);

    const result: BackupExecutionResult = {
      mode,
      added: 0,
      updated: 0,
      duplicated: 0,
      skipped: 0,
      conflictsResolved: 0,
      snapshotCreatedAt: snapshot.createdAt,
    };

    if (mode === 'replace') {
      assertValidDatasetRelationships(normalizedIncoming, {
        requireV2BackupMessage: isV1Source,
      });

      await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
        store.put({ key: PRE_IMPORT_SNAPSHOT_KEY, value: snapshot })
      );

      await runMultiStoreTransaction(ALL_V5_DATA_STORES, 'readwrite', (stores) => {
        for (const name of ALL_V5_DATA_STORES) {
          stores[name].clear();
        }
        for (const t of normalizedIncoming.tasks) {
          stores[STORE_TASKS].put(t);
          result.added += 1;
        }
        for (const c of normalizedIncoming.categories) {
          stores[STORE_CATEGORIES].put(c);
          result.added += 1;
        }
        for (const g of normalizedIncoming.goals) {
          stores[STORE_GOALS].put(g);
          result.added += 1;
        }
        for (const h of normalizedIncoming.habits) {
          stores[STORE_HABITS].put(h);
          result.added += 1;
        }
        for (const f of normalizedIncoming.focusSessions) {
          stores[STORE_FOCUS_SESSIONS].put(f);
          result.added += 1;
        }
        for (const l of normalizedIncoming.taskTimeLogs) {
          stores[STORE_TASK_TIME_LOGS].put(l);
          result.added += 1;
        }
        for (const n of normalizedIncoming.notes) {
          stores[STORE_NOTES].put(n);
          result.added += 1;
        }
        for (const s of normalizedIncoming.semesters) {
          stores[STORE_SEMESTERS].put(s);
          result.added += 1;
        }
        for (const subj of normalizedIncoming.subjects) {
          stores[STORE_SUBJECTS].put(subj);
          result.added += 1;
        }
        for (const rule of normalizedIncoming.classSchedules) {
          stores[STORE_CLASS_SCHEDULES].put(rule);
          result.added += 1;
        }
        for (const exc of normalizedIncoming.classExceptions) {
          stores[STORE_CLASS_EXCEPTIONS].put(exc);
          result.added += 1;
        }
        for (const s of normalizedIncoming.settings) {
          if (!INTERNAL_NON_EXPORTED_SETTING_KEYS.has(s.key)) {
            stores[STORE_SETTINGS].put(s);
          }
        }
        if (normalizedIncoming.categories.length > 0) {
          stores[STORE_SETTINGS].put({ key: 'categories_seeded', value: true });
        }
        stores[STORE_SETTINGS].put({
          key: PRE_IMPORT_SNAPSHOT_KEY,
          value: snapshot,
        });
        if (lastBackupAt) {
          stores[STORE_SETTINGS].put({
            key: LAST_BACKUP_AT_KEY,
            value: lastBackupAt,
          });
        }

        if (simulateFailureAfterSnapshot) {
          throw new LocalDatabaseError(
            'Lỗi mô phỏng trong quá trình ghi dữ liệu: giao dịch đã tự động hoàn tác.'
          );
        }
      });

      syncThemeCacheFromSettings(normalizedIncoming.settings);
      return result;
    }

    // Mode === 'merge': Never delete existing local records, never silently overwrite conflicts
    const localTaskMap = new Map(currentData.tasks.map((t) => [t.id, t]));
    const localCatMap = new Map(currentData.categories.map((c) => [c.id, c]));
    const localGoalMap = new Map(currentData.goals.map((g) => [g.id, g]));
    const localHabitMap = new Map(currentData.habits.map((h) => [h.id, h]));
    const localNoteMap = new Map(currentData.notes.map((n) => [n.id, n]));
    const localFocusIds = new Set(currentData.focusSessions.map((f) => f.id));
    const localLogIds = new Set(currentData.taskTimeLogs.map((l) => l.id));
    const localSettingKeys = new Set(currentData.settings.map((s) => s.key));

    const tasksToPut: Task[] = [];
    const catsToPut: Category[] = [];
    const goalsToPut: Goal[] = [];
    const habitsToPut: Habit[] = [];
    const notesToPut: Note[] = [];
    const sessionsToPut: FocusSession[] = [];
    const logsToPut: TaskTimeLog[] = [];
    const settingsToPut: SettingEntry[] = [];
    const semestersToPut: Semester[] = [];
    const subjectsToPut: Subject[] = [];
    const rulesToPut: ClassScheduleRule[] = [];
    const exceptionsToPut: ClassSessionException[] = [];

    for (const inc of normalizedIncoming.tasks) {
      const cur = localTaskMap.get(inc.id);
      if (!cur) {
        tasksToPut.push(inc);
        result.added += 1;
      } else if (getTaskContentSignature(cur) === getTaskContentSignature(inc)) {
        result.skipped += 1;
      } else {
        const choice = conflictDecisions[`task:${inc.id}`] ?? 'keep_local';
        result.conflictsResolved += 1;
        if (choice === 'use_incoming') {
          tasksToPut.push(inc);
          result.updated += 1;
        } else if (choice === 'keep_both') {
          tasksToPut.push(cloneWithNewIdForConflict('task', inc) as Task);
          result.duplicated += 1;
        } else {
          result.skipped += 1;
        }
      }
    }

    for (const inc of normalizedIncoming.categories) {
      const cur = localCatMap.get(inc.id);
      if (!cur) {
        catsToPut.push(inc);
        result.added += 1;
      } else if (
        getCategoryContentSignature(cur) === getCategoryContentSignature(inc)
      ) {
        result.skipped += 1;
      } else {
        const choice = conflictDecisions[`category:${inc.id}`] ?? 'keep_local';
        result.conflictsResolved += 1;
        if (choice === 'use_incoming') {
          catsToPut.push(inc);
          result.updated += 1;
        } else if (choice === 'keep_both') {
          catsToPut.push(
            cloneWithNewIdForConflict('category', inc) as Category
          );
          result.duplicated += 1;
        } else {
          result.skipped += 1;
        }
      }
    }

    for (const inc of normalizedIncoming.goals) {
      const cur = localGoalMap.get(inc.id);
      if (!cur) {
        goalsToPut.push(inc);
        result.added += 1;
      } else if (getGoalContentSignature(cur) === getGoalContentSignature(inc)) {
        result.skipped += 1;
      } else {
        const choice = conflictDecisions[`goal:${inc.id}`] ?? 'keep_local';
        result.conflictsResolved += 1;
        if (choice === 'use_incoming') {
          goalsToPut.push(inc);
          result.updated += 1;
        } else if (choice === 'keep_both') {
          goalsToPut.push(cloneWithNewIdForConflict('goal', inc) as Goal);
          result.duplicated += 1;
        } else {
          result.skipped += 1;
        }
      }
    }

    for (const inc of normalizedIncoming.habits) {
      const cur = localHabitMap.get(inc.id);
      if (!cur) {
        habitsToPut.push(inc);
        result.added += 1;
      } else if (
        getHabitContentSignature(cur) === getHabitContentSignature(inc)
      ) {
        result.skipped += 1;
      } else {
        const choice = conflictDecisions[`habit:${inc.id}`] ?? 'keep_local';
        result.conflictsResolved += 1;
        if (choice === 'use_incoming') {
          habitsToPut.push(inc);
          result.updated += 1;
        } else if (choice === 'keep_both') {
          habitsToPut.push(cloneWithNewIdForConflict('habit', inc) as Habit);
          result.duplicated += 1;
        } else {
          result.skipped += 1;
        }
      }
    }

    for (const inc of normalizedIncoming.notes) {
      const cur = localNoteMap.get(inc.id);
      if (!cur) {
        notesToPut.push(inc);
        result.added += 1;
      } else if (getNoteContentSignature(cur) === getNoteContentSignature(inc)) {
        result.skipped += 1;
      } else {
        const choice = conflictDecisions[`note:${inc.id}`] ?? 'keep_local';
        result.conflictsResolved += 1;
        if (choice === 'use_incoming') {
          notesToPut.push(inc);
          result.updated += 1;
        } else if (choice === 'keep_both') {
          notesToPut.push(cloneWithNewIdForConflict('note', inc) as Note);
          result.duplicated += 1;
        } else {
          result.skipped += 1;
        }
      }
    }

    for (const inc of normalizedIncoming.focusSessions) {
      if (!localFocusIds.has(inc.id)) {
        sessionsToPut.push(inc);
        result.added += 1;
      } else {
        result.skipped += 1;
      }
    }

    for (const inc of normalizedIncoming.taskTimeLogs) {
      if (!localLogIds.has(inc.id)) {
        logsToPut.push(inc);
        result.added += 1;
      } else {
        result.skipped += 1;
      }
    }

    for (const inc of normalizedIncoming.settings) {
      if (INTERNAL_NON_EXPORTED_SETTING_KEYS.has(inc.key)) continue;
      if (
        RUNTIME_SETTING_KEYS_PRESERVED_ON_MERGE.has(inc.key) &&
        localSettingKeys.has(inc.key)
      ) {
        continue;
      }
      if (!localSettingKeys.has(inc.key)) {
        settingsToPut.push(inc);
      }
    }

    if (!isV1Source) {
      const localSemMap = new Map(currentData.semesters.map((s) => [s.id, s]));
      for (const inc of normalizedIncoming.semesters) {
        const cur = localSemMap.get(inc.id);
        if (!cur) {
          semestersToPut.push(inc);
          result.added += 1;
        } else if (
          getSemesterContentSignature(cur) === getSemesterContentSignature(inc)
        ) {
          result.skipped += 1;
        } else {
          const choice =
            conflictDecisions[`semester:${inc.id}`] ?? 'keep_local';
          result.conflictsResolved += 1;
          if (choice === 'use_incoming') {
            semestersToPut.push(inc);
            result.updated += 1;
          } else if (choice === 'keep_both') {
            semestersToPut.push(
              cloneWithNewIdForConflict('semester', inc) as Semester
            );
            result.duplicated += 1;
          } else {
            result.skipped += 1;
          }
        }
      }

      const localSubjMap = new Map(currentData.subjects.map((s) => [s.id, s]));
      for (const inc of normalizedIncoming.subjects) {
        const cur = localSubjMap.get(inc.id);
        if (!cur) {
          subjectsToPut.push(inc);
          result.added += 1;
        } else if (
          getSubjectContentSignature(cur) === getSubjectContentSignature(inc)
        ) {
          result.skipped += 1;
        } else {
          const choice =
            conflictDecisions[`subject:${inc.id}`] ?? 'keep_local';
          result.conflictsResolved += 1;
          if (choice === 'use_incoming') {
            subjectsToPut.push(inc);
            result.updated += 1;
          } else if (choice === 'keep_both') {
            subjectsToPut.push(
              cloneWithNewIdForConflict('subject', inc) as Subject
            );
            result.duplicated += 1;
          } else {
            result.skipped += 1;
          }
        }
      }

      const localRuleMap = new Map(
        currentData.classSchedules.map((r) => [r.id, r])
      );
      for (const inc of normalizedIncoming.classSchedules) {
        const cur = localRuleMap.get(inc.id);
        if (!cur) {
          rulesToPut.push(inc);
          result.added += 1;
        } else if (
          getClassScheduleRuleContentSignature(cur) ===
          getClassScheduleRuleContentSignature(inc)
        ) {
          result.skipped += 1;
        } else {
          const choice =
            conflictDecisions[`classSchedule:${inc.id}`] ?? 'keep_local';
          result.conflictsResolved += 1;
          if (choice === 'use_incoming') {
            rulesToPut.push(inc);
            result.updated += 1;
          } else if (choice === 'keep_both') {
            rulesToPut.push(
              cloneWithNewIdForConflict('classSchedule', inc) as ClassScheduleRule
            );
            result.duplicated += 1;
          } else {
            result.skipped += 1;
          }
        }
      }

      const localExcMap = new Map(
        currentData.classExceptions.map((e) => [e.id, e])
      );
      for (const inc of normalizedIncoming.classExceptions) {
        const cur = localExcMap.get(inc.id);
        if (!cur) {
          exceptionsToPut.push(inc);
          result.added += 1;
        } else if (
          getClassSessionExceptionContentSignature(cur) ===
          getClassSessionExceptionContentSignature(inc)
        ) {
          result.skipped += 1;
        } else {
          const choice =
            conflictDecisions[`classException:${inc.id}`] ?? 'keep_local';
          result.conflictsResolved += 1;
          if (choice === 'use_incoming') {
            exceptionsToPut.push(inc);
            result.updated += 1;
          } else if (choice === 'keep_both') {
            exceptionsToPut.push(
              cloneWithNewIdForConflict(
                'classException',
                inc
              ) as ClassSessionException
            );
            result.duplicated += 1;
          } else {
            result.skipped += 1;
          }
        }
      }
    }

    // Validate full 12-store relationships on the computed final merged dataset before persisting
    const finalMergedDataset: PersonalFlowBackupData = {
      tasks: mergeArrayById(currentData.tasks, tasksToPut),
      categories: mergeArrayById(currentData.categories, catsToPut),
      goals: mergeArrayById(currentData.goals, goalsToPut),
      habits: mergeArrayById(currentData.habits, habitsToPut),
      focusSessions: mergeArrayById(currentData.focusSessions, sessionsToPut),
      taskTimeLogs: mergeArrayById(currentData.taskTimeLogs, logsToPut),
      notes: mergeArrayById(currentData.notes, notesToPut),
      settings: currentData.settings,
      semesters: mergeArrayById(currentData.semesters, semestersToPut),
      subjects: mergeArrayById(currentData.subjects, subjectsToPut),
      classSchedules: mergeArrayById(currentData.classSchedules, rulesToPut),
      classExceptions: mergeArrayById(
        currentData.classExceptions,
        exceptionsToPut
      ),
    };

    assertValidDatasetRelationships(finalMergedDataset, {
      requireV2BackupMessage: isV1Source,
    });

    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: PRE_IMPORT_SNAPSHOT_KEY, value: snapshot })
    );

    await runMultiStoreTransaction(ALL_V5_DATA_STORES, 'readwrite', (stores) => {
      for (const t of tasksToPut) stores[STORE_TASKS].put(t);
      for (const c of catsToPut) stores[STORE_CATEGORIES].put(c);
      for (const g of goalsToPut) stores[STORE_GOALS].put(g);
      for (const h of habitsToPut) stores[STORE_HABITS].put(h);
      for (const n of notesToPut) stores[STORE_NOTES].put(n);
      for (const f of sessionsToPut) stores[STORE_FOCUS_SESSIONS].put(f);
      for (const l of logsToPut) stores[STORE_TASK_TIME_LOGS].put(l);
      for (const s of settingsToPut) stores[STORE_SETTINGS].put(s);
      for (const sem of semestersToPut) stores[STORE_SEMESTERS].put(sem);
      for (const subj of subjectsToPut) stores[STORE_SUBJECTS].put(subj);
      for (const rule of rulesToPut) stores[STORE_CLASS_SCHEDULES].put(rule);
      for (const exc of exceptionsToPut) stores[STORE_CLASS_EXCEPTIONS].put(exc);

      if (simulateFailureAfterSnapshot) {
        throw new LocalDatabaseError(
          'Lỗi mô phỏng trong quá trình gộp dữ liệu: giao dịch đã tự động hoàn tác.'
        );
      }
    });

    if (settingsToPut.length > 0) {
      syncThemeCacheFromSettings(settingsToPut);
    }

    return result;
  },

  async importIcsEventsAtomic(
    events: ParsedICSEvent[],
    includeDuplicates: boolean
  ): Promise<{ imported: number; skippedDuplicates: number }> {
    const selected = includeDuplicates
      ? events
      : events.filter((e) => !e.isDuplicate);
    const skippedDuplicates = events.length - selected.length;

    if (selected.length === 0) {
      return { imported: 0, skippedDuplicates };
    }

    await this.saveRestoreSnapshot(
      `Trước khi nhập ${selected.length} sự kiện từ tệp lịch ICS`
    );

    const nowISO = new Date().toISOString();
    const tasksToInsert: Task[] = selected.map((ev) => ({
      id: generateUniqueId(),
      title: ev.title,
      description: ev.description,
      dueDate: ev.dueDate,
      deadline: ev.dueDate,
      startTime: ev.startTime,
      endTime: ev.endTime,
      category: 'personal',
      color: '',
      priority: 'medium',
      status: 'todo',
      checklist: [],
      notes: ev.uid ? `[ICS-UID:${ev.uid}]` : '',
      reminder: { ...DEFAULT_REMINDER },
      recurrence: { ...DEFAULT_RECURRENCE },
      createdAt: nowISO,
      updatedAt: nowISO,
      completedAt: null,
    }));

    await runMultiStoreTransaction([STORE_TASKS], 'readwrite', (stores) => {
      for (const task of tasksToInsert) {
        stores[STORE_TASKS].put(task);
      }
    });

    return { imported: tasksToInsert.length, skippedDuplicates };
  },

  async ensurePomodoroSettingsPresent(): Promise<PomodoroSettings> {
    const record = await runTransaction<SettingEntry | undefined>(
      STORE_SETTINGS,
      'readonly',
      (store) => store.get('pomodoro_settings')
    );
    if (record?.value && typeof record.value === 'object') {
      return record.value as PomodoroSettings;
    }
    return DEFAULT_POMODORO_SETTINGS;
  },
};
