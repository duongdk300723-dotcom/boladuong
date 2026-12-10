import {
  ClassScheduleRule,
  ClassSessionException,
  ClassSessionType,
  CreateClassScheduleRuleInput,
  CreateSemesterInput,
  CreateSubjectInput,
  DEFAULT_SUBJECT_DISPLAY_NAME,
  ProjectedClassSession,
  Semester,
  Subject,
  SubjectMaterial,
  UpdateClassScheduleRuleInput,
  UpdateSemesterInput,
  UpdateSubjectInput,
  WeekPattern,
} from '../types/academic';
import type { Task } from '../types/task';
import {
  AcademicScheduleValidationError,
  AcademicValidationIssue,
  addDaysToISODate,
  detectClassSessionConflicts,
  findConflictingClassSessions,
  getWeekdayFromISODate,
  isValidISODate,
  matchesWeekPattern,
  minutesToHHmm,
  parseTimeToMinutes,
  projectClassSessionsInRange,
  validateClassScheduleRule,
  validateClassSessionException,
  validateDateRange,
  validateSemester,
  validateSubject,
  type ClassSessionConflictReport,
} from '../utils/academicSchedule';
import { generateUniqueId } from '../utils/dateTime';
import {
  LocalDatabaseError,
  runMultiStoreTransaction,
  runTransaction,
  STORE_CLASS_EXCEPTIONS,
  STORE_CLASS_SCHEDULES,
  STORE_SEMESTERS,
  STORE_SUBJECTS,
  STORE_TASKS,
} from './db';

export type AcademicErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'RELATION_VIOLATION'
  | 'SCHEDULE_CONFLICT'
  | 'TRANSACTION_FAILED'
  | 'DATABASE_OPEN_FAILED';

export class AcademicServiceError extends LocalDatabaseError {
  public readonly code: AcademicErrorCode;
  public readonly issues?: AcademicValidationIssue[];

  constructor(
    code: AcademicErrorCode,
    message: string,
    options?: {
      issues?: AcademicValidationIssue[];
      causeError?: unknown;
    }
  ) {
    super(message, options?.causeError);
    this.name = 'AcademicServiceError';
    this.code = code;
    this.issues = options?.issues;
  }
}

export interface GetProjectedClassSessionsOptions {
  semesterId?: string;
  subjectId?: string;
  includeArchivedSemesters?: boolean;
  strict?: boolean;
}

export interface ClassScheduleRuleConflictDetail {
  date: string;
  candidateStartTime: string;
  candidateEndTime: string;
  conflictingSession: ProjectedClassSession;
  conflictingSubjectId: string;
  conflictingSubjectName: string;
  overlapStartTime: string;
  overlapEndTime: string;
  overlapMinutes: number;
}

export interface ClassScheduleRuleConflictCheckResult {
  hasConflicts: boolean;
  checkedRange: {
    startDate: string;
    endDate: string;
  };
  candidateSessionsCount: number;
  conflicts: ClassScheduleRuleConflictDetail[];
}

export interface RescheduleClassSessionInput {
  ruleId: string;
  originalDate: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  notes?: string;
}

export interface CancelClassSessionInput {
  ruleId: string;
  originalDate: string;
  cancelReason?: string;
  notes?: string;
}

export interface CreateMakeupClassSessionInput {
  makeupForExceptionId: string;
  date: string;
  startTime: string;
  endTime: string;
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  notes?: string;
}

export interface UpdateClassScheduleFromDateInput {
  ruleId: string;
  fromDate: string;
  weekday?: number;
  startTime?: string;
  endTime?: string;
  weekPattern?: WeekPattern;
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  notes?: string;
}

export interface UpdateClassScheduleFromDateResult {
  previousRule: ClassScheduleRule;
  newRule: ClassScheduleRule;
  migratedExceptionIds: string[];
}

export interface UpdateEntireClassScheduleInput {
  ruleId: string;
  weekday?: number;
  startTime?: string;
  endTime?: string;
  weekPattern?: WeekPattern;
  roomOverride?: string;
  buildingOverride?: string;
  sessionType?: ClassSessionType;
  notes?: string;
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeOptionalNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
}

function requireValidId(id: unknown, errorMessage: string): string {
  const normalized = normalizeOptionalString(id);
  if (!normalized) {
    throw new AcademicServiceError('VALIDATION_ERROR', errorMessage);
  }
  return normalized;
}

function assertPlainObject(
  value: unknown,
  errorMessage: string
): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AcademicServiceError('VALIDATION_ERROR', errorMessage);
  }
}

function normalizeSubjectMaterials(
  materials: unknown
): SubjectMaterial[] | undefined {
  if (!Array.isArray(materials)) return undefined;
  return materials
    .filter(
      (item): item is SubjectMaterial =>
        Boolean(item && typeof item === 'object')
    )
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

function normalizeSemesterRecord(raw: Semester): Semester {
  const now = new Date().toISOString();
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : '',
    startDate: typeof raw.startDate === 'string' ? raw.startDate : '',
    endDate: typeof raw.endDate === 'string' ? raw.endDate : '',
    status:
      raw.status === 'upcoming' ||
      raw.status === 'active' ||
      raw.status === 'archived'
        ? raw.status
        : 'active',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

function normalizeSubjectRecord(raw: Subject): Subject {
  const now = new Date().toISOString();
  const semesterId = normalizeOptionalString(raw.semesterId);
  const name = normalizeOptionalString(raw.name);
  const code = normalizeOptionalString(raw.code);
  const lecturer = normalizeOptionalString(raw.lecturer);
  const room = normalizeOptionalString(raw.room);
  const building = normalizeOptionalString(raw.building);
  const color = normalizeOptionalString(raw.color);
  const notes = normalizeOptionalString(raw.notes);
  const onlineUrl = normalizeOptionalString(raw.onlineUrl);
  const materials = normalizeSubjectMaterials(raw.materials);
  const credits = normalizeOptionalNumber(raw.credits);

  return {
    id: raw.id,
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
    ...(credits !== undefined ? { credits } : {}),
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

function normalizeClassScheduleRuleRecord(
  raw: ClassScheduleRule
): ClassScheduleRule {
  const now = new Date().toISOString();
  const roomOverride = normalizeOptionalString(raw.roomOverride);
  const buildingOverride = normalizeOptionalString(raw.buildingOverride);
  const notes = normalizeOptionalString(raw.notes);

  return {
    id: raw.id,
    semesterId: typeof raw.semesterId === 'string' ? raw.semesterId.trim() : '',
    subjectId: typeof raw.subjectId === 'string' ? raw.subjectId.trim() : '',
    weekday: raw.weekday,
    startTime: typeof raw.startTime === 'string' ? raw.startTime.trim() : '',
    endTime: typeof raw.endTime === 'string' ? raw.endTime.trim() : '',
    ...(roomOverride !== undefined ? { roomOverride } : {}),
    ...(buildingOverride !== undefined ? { buildingOverride } : {}),
    ...(raw.sessionType !== undefined ? { sessionType: raw.sessionType } : {}),
    effectiveFrom:
      typeof raw.effectiveFrom === 'string' ? raw.effectiveFrom.trim() : '',
    effectiveTo:
      typeof raw.effectiveTo === 'string' ? raw.effectiveTo.trim() : '',
    weekPattern:
      raw.weekPattern === 'odd' ||
      raw.weekPattern === 'even' ||
      raw.weekPattern === 'all'
        ? raw.weekPattern
        : 'all',
    seriesGroupId:
      normalizeOptionalString(raw.seriesGroupId) ?? raw.id,
    ...(notes !== undefined ? { notes } : {}),
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

function normalizeClassSessionExceptionRecord(
  raw: ClassSessionException
): ClassSessionException {
  const now = new Date().toISOString();
  const ruleId = normalizeOptionalString(raw.ruleId);
  const roomOverride = normalizeOptionalString(raw.roomOverride);
  const buildingOverride = normalizeOptionalString(raw.buildingOverride);
  const makeupForExceptionId = normalizeOptionalString(raw.makeupForExceptionId);
  const cancelReason = normalizeOptionalString(raw.cancelReason);
  const notes = normalizeOptionalString(raw.notes);

  return {
    id: raw.id,
    ...(ruleId !== undefined ? { ruleId } : {}),
    subjectId: typeof raw.subjectId === 'string' ? raw.subjectId.trim() : '',
    semesterId: typeof raw.semesterId === 'string' ? raw.semesterId.trim() : '',
    originalDate:
      typeof raw.originalDate === 'string' ? raw.originalDate.trim() : '',
    date: typeof raw.date === 'string' ? raw.date.trim() : '',
    startTime: typeof raw.startTime === 'string' ? raw.startTime.trim() : '',
    endTime: typeof raw.endTime === 'string' ? raw.endTime.trim() : '',
    ...(roomOverride !== undefined ? { roomOverride } : {}),
    ...(buildingOverride !== undefined ? { buildingOverride } : {}),
    ...(raw.sessionType !== undefined ? { sessionType: raw.sessionType } : {}),
    status: raw.status,
    exceptionType: raw.exceptionType,
    ...(makeupForExceptionId !== undefined ? { makeupForExceptionId } : {}),
    ...(cancelReason !== undefined ? { cancelReason } : {}),
    ...(notes !== undefined ? { notes } : {}),
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

function normalizeAcademicError(error: unknown): AcademicServiceError {
  if (error instanceof AcademicServiceError) {
    return error;
  }

  if (error instanceof AcademicScheduleValidationError) {
    return new AcademicServiceError('VALIDATION_ERROR', error.message, {
      issues: error.issues,
      causeError: error,
    });
  }

  if (error instanceof LocalDatabaseError) {
    const msg = error.message || 'Lỗi cơ sở dữ liệu cục bộ.';
    const isOpenError =
      msg.includes('Không thể mở cơ sở dữ liệu') ||
      msg.includes('không hỗ trợ IndexedDB') ||
      msg.includes('bị khóa bởi một thẻ trình duyệt') ||
      msg.includes('khởi tạo cơ sở dữ liệu');

    return new AcademicServiceError(
      isOpenError ? 'DATABASE_OPEN_FAILED' : 'TRANSACTION_FAILED',
      msg,
      { causeError: error.causeError ?? error }
    );
  }

  return new AcademicServiceError(
    'TRANSACTION_FAILED',
    error instanceof Error
      ? error.message
      : 'Đã xảy ra lỗi khi xử lý dữ liệu học vụ.',
    { causeError: error }
  );
}

/**
 * Executes multi-step read-validate-write workflows inside a single native IndexedDB
 * transaction without using `await` inside the transaction scope, preserving strict
 * transaction liveness and full automatic rollback on validation or DB failures.
 */
async function runAtomicAcademicTransaction<T>(
  storeNames: readonly string[],
  mode: IDBTransactionMode,
  executor: (
    stores: Record<string, IDBObjectStore>,
    tx: IDBTransaction,
    setResult: (value: T) => void,
    fail: (error: Error) => void
  ) => void
): Promise<T> {
  let capturedResult!: T;
  let capturedFailure: Error | null = null;

  try {
    await runMultiStoreTransaction<void>(storeNames, mode, (stores, tx) => {
      const setResult = (value: T) => {
        capturedResult = value;
      };
      const fail = (error: Error) => {
        if (!capturedFailure) {
          capturedFailure = error;
        }
        try {
          tx.abort();
        } catch {
          // Ignore if transaction already completed or aborted
        }
      };

      executor(stores, tx, setResult, fail);
    });

    if (capturedFailure) {
      throw normalizeAcademicError(capturedFailure);
    }

    return capturedResult;
  } catch (error) {
    if (capturedFailure) {
      throw normalizeAcademicError(capturedFailure);
    }
    throw normalizeAcademicError(error);
  }
}

function readByIndex<T>(
  store: IDBObjectStore,
  indexName: string,
  key: string,
  onSuccess: (items: T[]) => void,
  onError: (err: Error) => void
): void {
  try {
    const req = store.index(indexName).getAll(key);
    req.onsuccess = () => {
      onSuccess(((req.result as T[]) ?? []));
    };
    req.onerror = () => {
      onError(
        new AcademicServiceError(
          'TRANSACTION_FAILED',
          `Không thể truy vấn dữ liệu theo chỉ mục "${indexName}".`,
          { causeError: req.error }
        )
      );
    };
  } catch (err) {
    onError(normalizeAcademicError(err));
  }
}

function countByIndex(
  store: IDBObjectStore,
  indexName: string,
  key: string,
  onSuccess: (count: number) => void,
  onError: (err: Error) => void
): void {
  try {
    const req = store.index(indexName).count(key);
    req.onsuccess = () => {
      onSuccess(Number(req.result ?? 0));
    };
    req.onerror = () => {
      onError(
        new AcademicServiceError(
          'TRANSACTION_FAILED',
          `Không thể kiểm tra dữ liệu liên kết theo chỉ mục "${indexName}".`,
          { causeError: req.error }
        )
      );
    };
  } catch (err) {
    onError(normalizeAcademicError(err));
  }
}

function assertPositiveFiniteCredits(credits: unknown): void {
  if (credits === undefined) return;
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0) {
    throw new AcademicServiceError(
      'VALIDATION_ERROR',
      'Số tín chỉ của môn học phải là số không âm hợp lệ.'
    );
  }
}

function validateRuleWithinSemesterBounds(
  rule: ClassScheduleRule,
  semester: Semester
): AcademicValidationIssue | null {
  if (
    rule.effectiveFrom < semester.startDate ||
    rule.effectiveTo > semester.endDate
  ) {
    return {
      code: 'RULE_OUTSIDE_SEMESTER_DATES',
      entityType: 'rule',
      entityId: rule.id,
      field:
        rule.effectiveFrom < semester.startDate ? 'effectiveFrom' : 'effectiveTo',
      message: `Thời gian hiệu lực của quy tắc (${rule.effectiveFrom} – ${rule.effectiveTo}) phải nằm trong phạm vi học kỳ "${semester.name || semester.id}" (${semester.startDate} – ${semester.endDate}).`,
    };
  }
  return null;
}

function validateLinkedExceptionsForRuleUpdate(
  updatedRule: ClassScheduleRule,
  semester: Semester,
  linkedExceptions: ClassSessionException[]
): AcademicServiceError | null {
  for (const exc of linkedExceptions) {
    const requiresOriginalOccurrence =
      exc.exceptionType === 'rescheduled' ||
      exc.exceptionType === 'cancelled' ||
      Boolean(exc.originalDate);

    if (!requiresOriginalOccurrence) {
      continue;
    }

    if (!isValidISODate(exc.originalDate)) {
      return new AcademicServiceError(
        'RELATION_VIOLATION',
        `Không thể cập nhật quy tắc vì ngoại lệ liên kết "${exc.id}" có ngày gốc (originalDate) không hợp lệ ("${exc.originalDate}").`
      );
    }

    if (
      exc.originalDate < updatedRule.effectiveFrom ||
      exc.originalDate > updatedRule.effectiveTo ||
      exc.originalDate < semester.startDate ||
      exc.originalDate > semester.endDate
    ) {
      return new AcademicServiceError(
        'RELATION_VIOLATION',
        `Không thể cập nhật quy tắc vì ngoại lệ "${exc.id}" (ngày gốc ${exc.originalDate}) sẽ nằm ngoài khoảng hiệu lực mới (${updatedRule.effectiveFrom} – ${updatedRule.effectiveTo}).`
      );
    }

    const originalWeekday = getWeekdayFromISODate(exc.originalDate);
    if (originalWeekday !== updatedRule.weekday) {
      return new AcademicServiceError(
        'RELATION_VIOLATION',
        `Không thể đổi thứ trong tuần của quy tắc vì ngoại lệ "${exc.id}" (ngày gốc ${exc.originalDate}) không khớp thứ mới.`
      );
    }

    if (
      !matchesWeekPattern(
        semester.startDate,
        exc.originalDate,
        updatedRule.weekPattern
      )
    ) {
      return new AcademicServiceError(
        'RELATION_VIOLATION',
        `Không thể đổi chu kỳ tuần (${updatedRule.weekPattern}) của quy tắc vì ngoại lệ "${exc.id}" (ngày gốc ${exc.originalDate}) không thuộc chu kỳ tuần mới.`
      );
    }
  }

  return null;
}

function validateSubjectTasksAndExceptionsForSemester(
  targetSemesterId: string,
  subjectDisplayLabel: string,
  linkedTasks: Task[],
  linkedExceptions: ClassSessionException[],
  syncTimestamp: string
): { tasksToSync: Task[] } | { error: AcademicServiceError } {
  const tasksToSync: Task[] = [];

  for (const task of linkedTasks) {
    const taskSemId = normalizeOptionalString(task.semesterId);
    if (taskSemId === undefined) {
      tasksToSync.push({
        ...task,
        semesterId: targetSemesterId,
        updatedAt: syncTimestamp,
      });
    } else if (taskSemId !== targetSemesterId) {
      return {
        error: new AcademicServiceError(
          'RELATION_VIOLATION',
          `Không thể gắn môn học "${subjectDisplayLabel}" với học kỳ "${targetSemesterId}" vì công việc "${task.title || task.id}" đang thuộc học kỳ "${taskSemId}".`
        ),
      };
    }
  }

  for (const exc of linkedExceptions) {
    const excSemId = normalizeOptionalString(exc.semesterId);
    if (excSemId !== targetSemesterId) {
      return {
        error: new AcademicServiceError(
          'RELATION_VIOLATION',
          `Không thể gắn môn học "${subjectDisplayLabel}" với học kỳ "${targetSemesterId}" vì ngoại lệ lịch học "${exc.id}" đang thuộc học kỳ "${excSemId ?? 'trống'}".`
        ),
      };
    }
  }

  return { tasksToSync };
}

function executeAtomicRuleSyncWrites(
  stores: Record<string, IDBObjectStore>,
  options: {
    tasksToSync: Task[];
    subjectToSync: Subject | null;
    writeRule: () => IDBRequest<IDBValidKey>;
    ruleWriteErrorMessage: string;
    subjectWriteErrorMessage: string;
    onSuccess: () => void;
    fail: (error: Error) => void;
  }
): void {
  let failed = false;

  const abortWith = (err: Error) => {
    if (failed) return;
    failed = true;
    options.fail(err);
  };

  const performRuleWrite = () => {
    if (failed) return;
    try {
      const ruleReq = options.writeRule();
      ruleReq.onerror = () =>
        abortWith(
          new AcademicServiceError(
            'TRANSACTION_FAILED',
            options.ruleWriteErrorMessage,
            { causeError: ruleReq.error }
          )
        );
      ruleReq.onsuccess = () => {
        if (failed) return;
        options.onSuccess();
      };
    } catch (err) {
      abortWith(normalizeAcademicError(err));
    }
  };

  const performSubjectWrite = () => {
    if (failed) return;
    if (!options.subjectToSync) {
      performRuleWrite();
      return;
    }

    try {
      const putSubjReq = stores[STORE_SUBJECTS].put(options.subjectToSync);
      putSubjReq.onerror = () =>
        abortWith(
          new AcademicServiceError(
            'TRANSACTION_FAILED',
            options.subjectWriteErrorMessage,
            { causeError: putSubjReq.error }
          )
        );
      putSubjReq.onsuccess = () => {
        if (failed) return;
        performRuleWrite();
      };
    } catch (err) {
      abortWith(normalizeAcademicError(err));
    }
  };

  if (options.tasksToSync.length === 0) {
    performSubjectWrite();
    return;
  }

  let pendingTaskWrites = options.tasksToSync.length;
  let subjectStepTriggered = false;

  for (const syncedTask of options.tasksToSync) {
    if (failed) return;
    try {
      const taskPutReq = stores[STORE_TASKS].put(syncedTask);
      taskPutReq.onerror = () =>
        abortWith(
          new AcademicServiceError(
            'TRANSACTION_FAILED',
            'Không thể đồng bộ học kỳ cho công việc liên kết với môn học.',
            { causeError: taskPutReq.error }
          )
        );
      taskPutReq.onsuccess = () => {
        if (failed) return;
        pendingTaskWrites -= 1;
        if (pendingTaskWrites === 0 && !subjectStepTriggered) {
          subjectStepTriggered = true;
          performSubjectWrite();
        }
      };
    } catch (err) {
      abortWith(normalizeAcademicError(err));
      return;
    }
  }
}

export const academicService = {
  // ==========================================================================
  // A. Quản lý học kỳ (Semesters)
  // ==========================================================================

  async getAllSemesters(): Promise<Semester[]> {
    try {
      const records = await runTransaction<Semester[]>(
        STORE_SEMESTERS,
        'readonly',
        (store) => store.getAll()
      );
      return (records ?? [])
        .map(normalizeSemesterRecord)
        .sort((a, b) => b.startDate.localeCompare(a.startDate));
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getSemesterById(id: string): Promise<Semester | null> {
    const trimmedId = normalizeOptionalString(id);
    if (!trimmedId) return null;

    try {
      const record = await runTransaction<Semester | undefined>(
        STORE_SEMESTERS,
        'readonly',
        (store) => store.get(trimmedId)
      );
      return record ? normalizeSemesterRecord(record) : null;
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async createSemester(input: CreateSemesterInput): Promise<Semester> {
    assertPlainObject(input, 'Dữ liệu học kỳ cần tạo không hợp lệ.');

    const trimmedName =
      typeof input.name === 'string' ? input.name.trim() : '';
    if (!trimmedName) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        'Tên học kỳ không được để trống.'
      );
    }

    const now = new Date().toISOString();
    const newSemester: Semester = {
      id: generateUniqueId(),
      name: trimmedName,
      startDate:
        typeof input.startDate === 'string' ? input.startDate.trim() : '',
      endDate: typeof input.endDate === 'string' ? input.endDate.trim() : '',
      status: input.status ?? 'active',
      notes: typeof input.notes === 'string' ? input.notes.trim() : '',
      createdAt: now,
      updatedAt: now,
    };

    const validation = validateSemester(newSemester);
    if (!validation.valid) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        validation.issues[0].message,
        { issues: validation.issues }
      );
    }

    try {
      await runTransaction(STORE_SEMESTERS, 'readwrite', (store) =>
        store.add(newSemester)
      );
      return newSemester;
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async updateSemester(
    id: string,
    input: UpdateSemesterInput
  ): Promise<Semester> {
    const trimmedId = requireValidId(
      id,
      'Mã học kỳ cần cập nhật không hợp lệ.'
    );
    assertPlainObject(input, 'Dữ liệu cập nhật học kỳ không hợp lệ.');

    if (
      'name' in input &&
      input.name !== undefined &&
      (typeof input.name !== 'string' || !input.name.trim())
    ) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        'Tên học kỳ không được để trống.'
      );
    }

    return runAtomicAcademicTransaction<Semester>(
      [STORE_SEMESTERS, STORE_CLASS_SCHEDULES, STORE_CLASS_EXCEPTIONS],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const getSemReq = stores[STORE_SEMESTERS].get(trimmedId);
        getSemReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc thông tin học kỳ.',
              { causeError: getSemReq.error }
            )
          );

        getSemReq.onsuccess = () => {
          const existing = getSemReq.result as Semester | undefined;
          if (!existing) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                'Không tìm thấy học kỳ cần cập nhật.'
              )
            );
            return;
          }

          const prev = normalizeSemesterRecord(existing);
          const now = new Date().toISOString();
          const updated: Semester = {
            ...prev,
            ...input,
            id: prev.id,
            name:
              typeof input.name === 'string' ? input.name.trim() : prev.name,
            startDate:
              'startDate' in input && input.startDate !== undefined
                ? typeof input.startDate === 'string'
                  ? input.startDate.trim()
                  : ''
                : prev.startDate,
            endDate:
              'endDate' in input && input.endDate !== undefined
                ? typeof input.endDate === 'string'
                  ? input.endDate.trim()
                  : ''
                : prev.endDate,
            notes:
              'notes' in input && input.notes !== undefined
                ? typeof input.notes === 'string'
                  ? input.notes.trim()
                  : ''
                : prev.notes,
            createdAt: prev.createdAt,
            updatedAt: now,
          };

          const validation = validateSemester(updated);
          if (!validation.valid) {
            fail(
              new AcademicServiceError(
                'VALIDATION_ERROR',
                validation.issues[0].message,
                { issues: validation.issues }
              )
            );
            return;
          }

          const startDateChanged = updated.startDate !== prev.startDate;
          const endDateChanged = updated.endDate !== prev.endDate;
          const datesChanged = startDateChanged || endDateChanged;

          const persistUpdatedSemester = () => {
            const putReq = stores[STORE_SEMESTERS].put(updated);
            putReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể cập nhật học kỳ.',
                  { causeError: putReq.error }
                )
              );
            putReq.onsuccess = () => {
              setResult(updated);
            };
          };

          if (!datesChanged) {
            persistUpdatedSemester();
            return;
          }

          let loadedRules: ClassScheduleRule[] | null = null;
          let loadedExceptions: ClassSessionException[] | null = null;

          const validateDateChangesAndPersist = () => {
            if (loadedRules === null || loadedExceptions === null) {
              return;
            }

            if (startDateChanged) {
              const oddEvenRule = loadedRules.find(
                (r) => r.weekPattern === 'odd' || r.weekPattern === 'even'
              );
              if (oddEvenRule) {
                fail(
                  new AcademicServiceError(
                    'RELATION_VIOLATION',
                    'Không thể thay đổi ngày bắt đầu học kỳ vì đang tồn tại quy tắc lịch học theo tuần lẻ/chẵn. Tuần 1 được neo theo ngày bắt đầu học kỳ nên việc đổi mốc này sẽ làm đảo ngược tuần chẵn/lẻ của toàn bộ lịch.'
                  )
                );
                return;
              }
            }

            const outOfBoundsRule = loadedRules.find(
              (r) =>
                r.effectiveFrom < updated.startDate ||
                r.effectiveTo > updated.endDate
            );
            if (outOfBoundsRule) {
              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  `Không thể thay đổi thời gian học kỳ vì quy tắc lịch học (${outOfBoundsRule.effectiveFrom} – ${outOfBoundsRule.effectiveTo}) sẽ bị cắt hoặc nằm ngoài phạm vi mới (${updated.startDate} – ${updated.endDate}).`
                )
              );
              return;
            }

            const outOfBoundsExc = loadedExceptions.find(
              (exc) =>
                (exc.date &&
                  (exc.date < updated.startDate ||
                    exc.date > updated.endDate)) ||
                (exc.originalDate &&
                  (exc.originalDate < updated.startDate ||
                    exc.originalDate > updated.endDate))
            );
            if (outOfBoundsExc) {
              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  `Không thể thu hẹp thời gian học kỳ vì vẫn còn ngoại lệ lịch học (${outOfBoundsExc.date}) nằm ngoài khoảng ${updated.startDate} – ${updated.endDate}.`
                )
              );
              return;
            }

            persistUpdatedSemester();
          };

          readByIndex<ClassScheduleRule>(
            stores[STORE_CLASS_SCHEDULES],
            'semesterId',
            trimmedId,
            (items) => {
              loadedRules = items.map(normalizeClassScheduleRuleRecord);
              validateDateChangesAndPersist();
            },
            fail
          );

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'semesterId',
            trimmedId,
            (items) => {
              loadedExceptions = items.map(
                normalizeClassSessionExceptionRecord
              );
              validateDateChangesAndPersist();
            },
            fail
          );
        };
      }
    );
  },

  async archiveSemester(id: string): Promise<Semester> {
    const trimmedId = requireValidId(
      id,
      'Mã học kỳ cần lưu trữ không hợp lệ.'
    );
    return this.updateSemester(trimmedId, { status: 'archived' });
  },

  // ==========================================================================
  // B. Quản lý môn học (Subjects)
  // ==========================================================================

  async getAllSubjects(): Promise<Subject[]> {
    try {
      const records = await runTransaction<Subject[]>(
        STORE_SUBJECTS,
        'readonly',
        (store) => store.getAll()
      );
      return (records ?? [])
        .map(normalizeSubjectRecord)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getSubjectsBySemester(semesterId: string): Promise<Subject[]> {
    const trimmedSemesterId = normalizeOptionalString(semesterId);
    if (!trimmedSemesterId) return [];

    try {
      const records = await runTransaction<Subject[]>(
        STORE_SUBJECTS,
        'readonly',
        (store) => store.index('semesterId').getAll(trimmedSemesterId)
      );
      return (records ?? [])
        .map(normalizeSubjectRecord)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getSubjectById(id: string): Promise<Subject | null> {
    const trimmedId = normalizeOptionalString(id);
    if (!trimmedId) return null;

    try {
      const record = await runTransaction<Subject | undefined>(
        STORE_SUBJECTS,
        'readonly',
        (store) => store.get(trimmedId)
      );
      return record ? normalizeSubjectRecord(record) : null;
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async createSubject(input: CreateSubjectInput = {}): Promise<Subject> {
    assertPlainObject(input, 'Dữ liệu môn học cần tạo không hợp lệ.');
    assertPositiveFiniteCredits(input.credits);

    const now = new Date().toISOString();
    const semesterId = normalizeOptionalString(input.semesterId);
    const name = normalizeOptionalString(input.name);
    const code = normalizeOptionalString(input.code);
    const lecturer = normalizeOptionalString(input.lecturer);
    const room = normalizeOptionalString(input.room);
    const building = normalizeOptionalString(input.building);
    const color = normalizeOptionalString(input.color);
    const notes = normalizeOptionalString(input.notes);
    const onlineUrl = normalizeOptionalString(input.onlineUrl);
    const materials = normalizeSubjectMaterials(input.materials);
    const credits = normalizeOptionalNumber(input.credits);

    const newSubject: Subject = {
      id: generateUniqueId(),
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
      ...(credits !== undefined ? { credits } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const basicValidation = validateSubject(newSubject);
    if (!basicValidation.valid) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        basicValidation.issues[0].message,
        { issues: basicValidation.issues }
      );
    }

    return runAtomicAcademicTransaction<Subject>(
      [STORE_SEMESTERS, STORE_SUBJECTS],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const persistSubject = () => {
          const addReq = stores[STORE_SUBJECTS].add(newSubject);
          addReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể lưu môn học mới.',
                { causeError: addReq.error }
              )
            );
          addReq.onsuccess = () => setResult(newSubject);
        };

        if (!semesterId) {
          persistSubject();
          return;
        }

        const semReq = stores[STORE_SEMESTERS].get(semesterId);
        semReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể kiểm tra học kỳ của môn học.',
              { causeError: semReq.error }
            )
          );
        semReq.onsuccess = () => {
          const semester = semReq.result as Semester | undefined;
          if (!semester) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy học kỳ "${semesterId}" để gắn môn học.`
              )
            );
            return;
          }
          persistSubject();
        };
      }
    );
  },

  async updateSubject(
    id: string,
    input: UpdateSubjectInput
  ): Promise<Subject> {
    const trimmedId = requireValidId(
      id,
      'Mã môn học cần cập nhật không hợp lệ.'
    );
    assertPlainObject(input, 'Dữ liệu cập nhật môn học không hợp lệ.');

    if ('credits' in input && input.credits !== undefined) {
      assertPositiveFiniteCredits(input.credits);
    }

    if (
      'materials' in input &&
      input.materials !== undefined &&
      !Array.isArray(input.materials)
    ) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        'Danh sách tài liệu môn học (materials) phải là một mảng hợp lệ.'
      );
    }

    return runAtomicAcademicTransaction<Subject>(
      [
        STORE_SUBJECTS,
        STORE_SEMESTERS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
        STORE_TASKS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const getSubjReq = stores[STORE_SUBJECTS].get(trimmedId);
        getSubjReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc thông tin môn học.',
              { causeError: getSubjReq.error }
            )
          );

        getSubjReq.onsuccess = () => {
          const existing = getSubjReq.result as Subject | undefined;
          if (!existing) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                'Không tìm thấy môn học cần cập nhật.'
              )
            );
            return;
          }

          const prev = normalizeSubjectRecord(existing);
          const now = new Date().toISOString();

          const mergedRaw: Subject = {
            ...prev,
            ...input,
            id: prev.id,
            materials:
              'materials' in input
                ? normalizeSubjectMaterials(input.materials)
                : prev.materials,
            createdAt: prev.createdAt,
            updatedAt: now,
          };

          const updated = normalizeSubjectRecord(mergedRaw);
          updated.createdAt = prev.createdAt;
          updated.updatedAt = now;

          const nextSemesterId = updated.semesterId;
          const semesterChanged = nextSemesterId !== prev.semesterId;

          const persistUpdatedSubject = (
            loadedSemester: Semester | null,
            tasksToSync: Task[]
          ) => {
            const subjValidation = validateSubject(
              updated,
              loadedSemester
                ? {
                    semestersById: new Map([
                      [loadedSemester.id, loadedSemester],
                    ]),
                  }
                : undefined
            );
            if (!subjValidation.valid) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  subjValidation.issues[0].message,
                  { issues: subjValidation.issues }
                )
              );
              return;
            }

            if (tasksToSync.length === 0) {
              const putReq = stores[STORE_SUBJECTS].put(updated);
              putReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể cập nhật môn học.',
                    { causeError: putReq.error }
                  )
                );
              putReq.onsuccess = () => setResult(updated);
              return;
            }

            // Đồng bộ semesterId cho các Task chưa có semesterId trước khi ghi Subject trong cùng transaction
            let pendingTaskWrites = tasksToSync.length;
            let subjectPutTriggered = false;

            for (const syncedTask of tasksToSync) {
              const taskPutReq = stores[STORE_TASKS].put(syncedTask);
              taskPutReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể đồng bộ học kỳ cho công việc liên kết với môn học.',
                    { causeError: taskPutReq.error }
                  )
                );
              taskPutReq.onsuccess = () => {
                pendingTaskWrites -= 1;
                if (pendingTaskWrites === 0 && !subjectPutTriggered) {
                  subjectPutTriggered = true;
                  const putReq = stores[STORE_SUBJECTS].put(updated);
                  putReq.onerror = () =>
                    fail(
                      new AcademicServiceError(
                        'TRANSACTION_FAILED',
                        'Không thể cập nhật môn học.',
                        { causeError: putReq.error }
                      )
                    );
                  putReq.onsuccess = () => setResult(updated);
                }
              };
            }
          };

          const verifyLinkedAcademicItemsAndPersist = (
            loadedSemester: Semester | null
          ) => {
            if (!semesterChanged) {
              persistUpdatedSubject(loadedSemester, []);
              return;
            }

            let linkedRules: ClassScheduleRule[] | null = null;
            let linkedExceptions: ClassSessionException[] | null = null;
            let linkedTasks: Task[] | null = null;

            const tryProceed = () => {
              if (
                linkedRules === null ||
                linkedExceptions === null ||
                linkedTasks === null
              ) {
                return;
              }

              // Trường hợp xóa semesterId khỏi Subject
              if (!nextSemesterId) {
                if (
                  linkedRules.length > 0 ||
                  linkedExceptions.length > 0 ||
                  linkedTasks.length > 0
                ) {
                  fail(
                    new AcademicServiceError(
                      'RELATION_VIOLATION',
                      'Không thể xóa học kỳ khỏi môn học vì vẫn còn quy tắc thời khóa biểu, ngoại lệ hoặc công việc đang liên kết.'
                    )
                  );
                  return;
                }
                persistUpdatedSubject(null, []);
                return;
              }

              // Kiểm tra toàn bộ Rule phải thuộc đúng học kỳ đích
              const incompatibleRule = linkedRules.find(
                (r) => r.semesterId !== nextSemesterId
              );
              if (incompatibleRule) {
                fail(
                  new AcademicServiceError(
                    'RELATION_VIOLATION',
                    `Không thể chuyển môn học sang học kỳ "${nextSemesterId}" vì vẫn còn quy tắc lịch học thuộc học kỳ "${incompatibleRule.semesterId}".`
                  )
                );
                return;
              }

              // Kiểm tra toàn bộ Exception phải thuộc đúng học kỳ đích
              const incompatibleExc = linkedExceptions.find(
                (exc) => exc.semesterId !== nextSemesterId
              );
              if (incompatibleExc) {
                fail(
                  new AcademicServiceError(
                    'RELATION_VIOLATION',
                    `Không thể chuyển môn học sang học kỳ "${nextSemesterId}" vì vẫn còn ngoại lệ lịch học thuộc học kỳ "${incompatibleExc.semesterId}".`
                  )
                );
                return;
              }

              // Kiểm tra Task liên kết: trùng học kỳ đích -> giữ nguyên; chưa có -> đồng bộ; khác -> chặn
              const tasksToSync: Task[] = [];
              for (const task of linkedTasks) {
                const taskSemId = normalizeOptionalString(task.semesterId);
                if (taskSemId === undefined) {
                  tasksToSync.push({
                    ...task,
                    semesterId: nextSemesterId,
                    updatedAt: now,
                  });
                } else if (taskSemId !== nextSemesterId) {
                  fail(
                    new AcademicServiceError(
                      'RELATION_VIOLATION',
                      `Không thể chuyển môn học sang học kỳ "${nextSemesterId}" vì vẫn còn công việc "${task.title}" thuộc học kỳ "${taskSemId}".`
                    )
                  );
                  return;
                }
              }

              persistUpdatedSubject(loadedSemester, tasksToSync);
            };

            readByIndex<ClassScheduleRule>(
              stores[STORE_CLASS_SCHEDULES],
              'subjectId',
              trimmedId,
              (items) => {
                linkedRules = items.map(normalizeClassScheduleRuleRecord);
                tryProceed();
              },
              fail
            );

            readByIndex<ClassSessionException>(
              stores[STORE_CLASS_EXCEPTIONS],
              'subjectId',
              trimmedId,
              (items) => {
                linkedExceptions = items.map(
                  normalizeClassSessionExceptionRecord
                );
                tryProceed();
              },
              fail
            );

            readByIndex<Task>(
              stores[STORE_TASKS],
              'subjectId',
              trimmedId,
              (items) => {
                linkedTasks = items;
                tryProceed();
              },
              fail
            );
          };

          if (!nextSemesterId) {
            verifyLinkedAcademicItemsAndPersist(null);
            return;
          }

          const semReq = stores[STORE_SEMESTERS].get(nextSemesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể kiểm tra học kỳ của môn học.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            if (!semReq.result) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${nextSemesterId}".`
                )
              );
              return;
            }
            verifyLinkedAcademicItemsAndPersist(
              normalizeSemesterRecord(semReq.result as Semester)
            );
          };
        };
      }
    );
  },

  async deleteSubject(id: string): Promise<void> {
    const trimmedId = requireValidId(
      id,
      'Mã môn học cần xóa không hợp lệ.'
    );

    return runAtomicAcademicTransaction<void>(
      [
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
        STORE_TASKS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const getSubjReq = stores[STORE_SUBJECTS].get(trimmedId);
        getSubjReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể kiểm tra môn học cần xóa.',
              { causeError: getSubjReq.error }
            )
          );

        getSubjReq.onsuccess = () => {
          if (!getSubjReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                'Không tìm thấy môn học cần xóa.'
              )
            );
            return;
          }

          let rulesCount: number | null = null;
          let exceptionsCount: number | null = null;
          let tasksCount: number | null = null;

          const maybeDelete = () => {
            if (
              rulesCount === null ||
              exceptionsCount === null ||
              tasksCount === null
            ) {
              return;
            }

            if (rulesCount > 0 || exceptionsCount > 0 || tasksCount > 0) {
              const parts: string[] = [];
              if (rulesCount > 0) parts.push(`${rulesCount} quy tắc lịch học`);
              if (exceptionsCount > 0) {
                parts.push(`${exceptionsCount} ngoại lệ buổi học`);
              }
              if (tasksCount > 0) parts.push(`${tasksCount} công việc`);

              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  `Không thể xóa môn học vì vẫn còn ${parts.join(', ')} đang liên kết. Vui lòng xóa hoặc gỡ liên kết trước.`
                )
              );
              return;
            }

            const delReq = stores[STORE_SUBJECTS].delete(trimmedId);
            delReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể xóa môn học.',
                  { causeError: delReq.error }
                )
              );
            delReq.onsuccess = () => setResult(undefined);
          };

          countByIndex(
            stores[STORE_CLASS_SCHEDULES],
            'subjectId',
            trimmedId,
            (c) => {
              rulesCount = c;
              maybeDelete();
            },
            fail
          );
          countByIndex(
            stores[STORE_CLASS_EXCEPTIONS],
            'subjectId',
            trimmedId,
            (c) => {
              exceptionsCount = c;
              maybeDelete();
            },
            fail
          );
          countByIndex(
            stores[STORE_TASKS],
            'subjectId',
            trimmedId,
            (c) => {
              tasksCount = c;
              maybeDelete();
            },
            fail
          );
        };
      }
    );
  },

  // ==========================================================================
  // C. Quản lý quy tắc thời khóa biểu (ClassScheduleRule)
  // ==========================================================================

  async getAllClassScheduleRules(): Promise<ClassScheduleRule[]> {
    try {
      const records = await runTransaction<ClassScheduleRule[]>(
        STORE_CLASS_SCHEDULES,
        'readonly',
        (store) => store.getAll()
      );
      return (records ?? [])
        .map(normalizeClassScheduleRuleRecord)
        .sort(
          (a, b) =>
            a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)
        );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getClassScheduleRulesBySemester(
    semesterId: string
  ): Promise<ClassScheduleRule[]> {
    const trimmedSemesterId = normalizeOptionalString(semesterId);
    if (!trimmedSemesterId) return [];

    try {
      const records = await runTransaction<ClassScheduleRule[]>(
        STORE_CLASS_SCHEDULES,
        'readonly',
        (store) => store.index('semesterId').getAll(trimmedSemesterId)
      );
      return (records ?? [])
        .map(normalizeClassScheduleRuleRecord)
        .sort(
          (a, b) =>
            a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)
        );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getClassScheduleRulesBySubject(
    subjectId: string
  ): Promise<ClassScheduleRule[]> {
    const trimmedSubjectId = normalizeOptionalString(subjectId);
    if (!trimmedSubjectId) return [];

    try {
      const records = await runTransaction<ClassScheduleRule[]>(
        STORE_CLASS_SCHEDULES,
        'readonly',
        (store) => store.index('subjectId').getAll(trimmedSubjectId)
      );
      return (records ?? [])
        .map(normalizeClassScheduleRuleRecord)
        .sort(
          (a, b) =>
            a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)
        );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getClassScheduleRuleById(
    id: string
  ): Promise<ClassScheduleRule | null> {
    const trimmedId = normalizeOptionalString(id);
    if (!trimmedId) return null;

    try {
      const record = await runTransaction<ClassScheduleRule | undefined>(
        STORE_CLASS_SCHEDULES,
        'readonly',
        (store) => store.get(trimmedId)
      );
      return record ? normalizeClassScheduleRuleRecord(record) : null;
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async createClassScheduleRule(
    input: CreateClassScheduleRuleInput
  ): Promise<ClassScheduleRule> {
    assertPlainObject(input, 'Dữ liệu quy tắc thời khóa biểu không hợp lệ.');

    const now = new Date().toISOString();
    const id = generateUniqueId();
    const newRule = normalizeClassScheduleRuleRecord({
      id,
      semesterId: typeof input.semesterId === 'string' ? input.semesterId : '',
      subjectId: typeof input.subjectId === 'string' ? input.subjectId : '',
      weekday: input.weekday,
      startTime: typeof input.startTime === 'string' ? input.startTime : '',
      endTime: typeof input.endTime === 'string' ? input.endTime : '',
      roomOverride: input.roomOverride,
      buildingOverride: input.buildingOverride,
      sessionType: input.sessionType,
      effectiveFrom:
        typeof input.effectiveFrom === 'string' ? input.effectiveFrom : '',
      effectiveTo:
        typeof input.effectiveTo === 'string' ? input.effectiveTo : '',
      weekPattern: input.weekPattern ?? 'all',
      seriesGroupId: normalizeOptionalString(input.seriesGroupId) ?? id,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    });

    const staticCheck = validateClassScheduleRule(newRule);
    if (!staticCheck.valid) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        staticCheck.issues[0].message,
        { issues: staticCheck.issues }
      );
    }

    return runAtomicAcademicTransaction<ClassScheduleRule>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
        STORE_TASKS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        let loadedSemester: Semester | null | undefined = undefined;
        let loadedSubject: Subject | null | undefined = undefined;
        let linkedSubjectTasks: Task[] | null = null;
        let linkedSubjectExceptions: ClassSessionException[] | null = null;

        const maybePersist = () => {
          if (
            loadedSemester === undefined ||
            loadedSubject === undefined ||
            linkedSubjectTasks === null ||
            linkedSubjectExceptions === null
          ) {
            return;
          }

          if (!loadedSemester) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy học kỳ "${newRule.semesterId}" cho quy tắc lịch học.`,
                {
                  issues: [
                    {
                      code: 'RULE_SEMESTER_NOT_FOUND',
                      entityType: 'rule',
                      entityId: newRule.id,
                      field: 'semesterId',
                      message: `Học kỳ "${newRule.semesterId}" không tồn tại.`,
                    },
                  ],
                }
              )
            );
            return;
          }

          if (!loadedSubject) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy môn học "${newRule.subjectId}" cho quy tắc lịch học.`,
                {
                  issues: [
                    {
                      code: 'RULE_SUBJECT_NOT_FOUND',
                      entityType: 'rule',
                      entityId: newRule.id,
                      field: 'subjectId',
                      message: `Môn học "${newRule.subjectId}" không tồn tại.`,
                    },
                  ],
                }
              )
            );
            return;
          }

          const boundsIssue = validateRuleWithinSemesterBounds(
            newRule,
            loadedSemester
          );
          if (boundsIssue) {
            fail(
              new AcademicServiceError('VALIDATION_ERROR', boundsIssue.message, {
                issues: [boundsIssue],
              })
            );
            return;
          }

          const relValidation = validateClassScheduleRule(newRule, {
            semestersById: new Map([[loadedSemester.id, loadedSemester]]),
            subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
          });

          if (!relValidation.valid) {
            const isRelationMismatch = relValidation.issues.some(
              (i) => i.code === 'RULE_SUBJECT_SEMESTER_MISMATCH'
            );
            fail(
              new AcademicServiceError(
                isRelationMismatch ? 'RELATION_VIOLATION' : 'VALIDATION_ERROR',
                relValidation.issues[0].message,
                { issues: relValidation.issues }
              )
            );
            return;
          }

          const syncCheck = validateSubjectTasksAndExceptionsForSemester(
            newRule.semesterId,
            loadedSubject.name || loadedSubject.id,
            linkedSubjectTasks,
            linkedSubjectExceptions,
            now
          );
          if ('error' in syncCheck) {
            fail(syncCheck.error);
            return;
          }

          const subjectToSync: Subject | null = !loadedSubject.semesterId
            ? {
                ...loadedSubject,
                semesterId: newRule.semesterId,
                updatedAt: now,
              }
            : null;

          executeAtomicRuleSyncWrites(stores, {
            tasksToSync: syncCheck.tasksToSync,
            subjectToSync,
            writeRule: () => stores[STORE_CLASS_SCHEDULES].add(newRule),
            ruleWriteErrorMessage: 'Không thể lưu quy tắc thời khóa biểu.',
            subjectWriteErrorMessage:
              'Không thể gắn học kỳ cho môn học khi tạo quy tắc thời khóa biểu.',
            onSuccess: () => setResult(newRule),
            fail,
          });
        };

        const semReq = stores[STORE_SEMESTERS].get(newRule.semesterId);
        semReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể kiểm tra học kỳ.',
              { causeError: semReq.error }
            )
          );
        semReq.onsuccess = () => {
          loadedSemester = semReq.result
            ? normalizeSemesterRecord(semReq.result as Semester)
            : null;
          maybePersist();
        };

        const subjReq = stores[STORE_SUBJECTS].get(newRule.subjectId);
        subjReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể kiểm tra môn học.',
              { causeError: subjReq.error }
            )
          );
        subjReq.onsuccess = () => {
          loadedSubject = subjReq.result
            ? normalizeSubjectRecord(subjReq.result as Subject)
            : null;
          maybePersist();
        };

        readByIndex<Task>(
          stores[STORE_TASKS],
          'subjectId',
          newRule.subjectId,
          (items) => {
            linkedSubjectTasks = items;
            maybePersist();
          },
          fail
        );

        readByIndex<ClassSessionException>(
          stores[STORE_CLASS_EXCEPTIONS],
          'subjectId',
          newRule.subjectId,
          (items) => {
            linkedSubjectExceptions = items.map(
              normalizeClassSessionExceptionRecord
            );
            maybePersist();
          },
          fail
        );
      }
    );
  },

  async updateClassScheduleRule(
    id: string,
    input: UpdateClassScheduleRuleInput
  ): Promise<ClassScheduleRule> {
    const trimmedId = requireValidId(
      id,
      'Mã quy tắc lịch học cần cập nhật không hợp lệ.'
    );
    assertPlainObject(input, 'Dữ liệu cập nhật quy tắc lịch học không hợp lệ.');

    return runAtomicAcademicTransaction<ClassScheduleRule>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
        STORE_TASKS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const getRuleReq = stores[STORE_CLASS_SCHEDULES].get(trimmedId);
        getRuleReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc quy tắc lịch học.',
              { causeError: getRuleReq.error }
            )
          );

        getRuleReq.onsuccess = () => {
          const existing = getRuleReq.result as ClassScheduleRule | undefined;
          if (!existing) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                'Không tìm thấy quy tắc lịch học cần cập nhật.'
              )
            );
            return;
          }

          const prev = normalizeClassScheduleRuleRecord(existing);
          const now = new Date().toISOString();
          const updated = normalizeClassScheduleRuleRecord({
            ...prev,
            ...input,
            id: prev.id,
            createdAt: prev.createdAt,
            updatedAt: now,
          });
          updated.createdAt = prev.createdAt;
          updated.updatedAt = now;

          const staticCheck = validateClassScheduleRule(updated);
          if (!staticCheck.valid) {
            fail(
              new AcademicServiceError(
                'VALIDATION_ERROR',
                staticCheck.issues[0].message,
                { issues: staticCheck.issues }
              )
            );
            return;
          }

          let loadedSemester: Semester | null | undefined = undefined;
          let loadedSubject: Subject | null | undefined = undefined;
          let linkedExceptions: ClassSessionException[] | null = null;
          let linkedSubjectTasks: Task[] | null = null;
          let linkedSubjectExceptions: ClassSessionException[] | null = null;

          const maybePersist = () => {
            if (
              loadedSemester === undefined ||
              loadedSubject === undefined ||
              linkedExceptions === null ||
              linkedSubjectTasks === null ||
              linkedSubjectExceptions === null
            ) {
              return;
            }

            if (!loadedSemester) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${updated.semesterId}".`
                )
              );
              return;
            }

            if (!loadedSubject) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy môn học "${updated.subjectId}".`
                )
              );
              return;
            }

            if (
              linkedExceptions.length > 0 &&
              (updated.semesterId !== prev.semesterId ||
                updated.subjectId !== prev.subjectId)
            ) {
              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  `Không thể đổi học kỳ hoặc môn học của quy tắc vì vẫn còn ${linkedExceptions.length} ngoại lệ buổi học đang liên kết.`
                )
              );
              return;
            }

            const boundsIssue = validateRuleWithinSemesterBounds(
              updated,
              loadedSemester
            );
            if (boundsIssue) {
              fail(
                new AcademicServiceError('VALIDATION_ERROR', boundsIssue.message, {
                  issues: [boundsIssue],
                })
              );
              return;
            }

            const relValidation = validateClassScheduleRule(updated, {
              semestersById: new Map([[loadedSemester.id, loadedSemester]]),
              subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
            });
            if (!relValidation.valid) {
              const isRelationMismatch = relValidation.issues.some(
                (i) => i.code === 'RULE_SUBJECT_SEMESTER_MISMATCH'
              );
              fail(
                new AcademicServiceError(
                  isRelationMismatch ? 'RELATION_VIOLATION' : 'VALIDATION_ERROR',
                  relValidation.issues[0].message,
                  { issues: relValidation.issues }
                )
              );
              return;
            }

            if (linkedExceptions.length > 0) {
              const exceptionError = validateLinkedExceptionsForRuleUpdate(
                updated,
                loadedSemester,
                linkedExceptions
              );
              if (exceptionError) {
                fail(exceptionError);
                return;
              }
            }

            const syncCheck = validateSubjectTasksAndExceptionsForSemester(
              updated.semesterId,
              loadedSubject.name || loadedSubject.id,
              linkedSubjectTasks,
              linkedSubjectExceptions,
              now
            );
            if ('error' in syncCheck) {
              fail(syncCheck.error);
              return;
            }

            const subjectToSync: Subject | null = !loadedSubject.semesterId
              ? {
                  ...loadedSubject,
                  semesterId: updated.semesterId,
                  updatedAt: now,
                }
              : null;

            executeAtomicRuleSyncWrites(stores, {
              tasksToSync: syncCheck.tasksToSync,
              subjectToSync,
              writeRule: () => stores[STORE_CLASS_SCHEDULES].put(updated),
              ruleWriteErrorMessage: 'Không thể cập nhật quy tắc lịch học.',
              subjectWriteErrorMessage:
                'Không thể gắn học kỳ cho môn học khi cập nhật quy tắc lịch học.',
              onSuccess: () => setResult(updated),
              fail,
            });
          };

          const semReq = stores[STORE_SEMESTERS].get(updated.semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể kiểm tra học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            loadedSemester = semReq.result
              ? normalizeSemesterRecord(semReq.result as Semester)
              : null;
            maybePersist();
          };

          const subjReq = stores[STORE_SUBJECTS].get(updated.subjectId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể kiểm tra môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            loadedSubject = subjReq.result
              ? normalizeSubjectRecord(subjReq.result as Subject)
              : null;
            maybePersist();
          };

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'ruleId',
            trimmedId,
            (items) => {
              linkedExceptions = items.map(normalizeClassSessionExceptionRecord);
              maybePersist();
            },
            fail
          );

          readByIndex<Task>(
            stores[STORE_TASKS],
            'subjectId',
            updated.subjectId,
            (items) => {
              linkedSubjectTasks = items;
              maybePersist();
            },
            fail
          );

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'subjectId',
            updated.subjectId,
            (items) => {
              linkedSubjectExceptions = items.map(
                normalizeClassSessionExceptionRecord
              );
              maybePersist();
            },
            fail
          );
        };
      }
    );
  },

  async updateClassScheduleFromDate(
    input: UpdateClassScheduleFromDateInput
  ): Promise<UpdateClassScheduleFromDateResult> {
    assertPlainObject(
      input,
      'Dữ liệu cập nhật lịch học từ ngày X không hợp lệ.'
    );

    const trimmedRuleId = requireValidId(
      input.ruleId,
      'Mã quy tắc lịch học (ruleId) không hợp lệ.'
    );
    const fromDate = requireValidId(
      input.fromDate,
      'Ngày bắt đầu áp dụng lịch mới (fromDate) không hợp lệ.'
    );
    if (!isValidISODate(fromDate)) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        `Ngày áp dụng "${fromDate}" không đúng định dạng YYYY-MM-DD.`
      );
    }

    return runAtomicAcademicTransaction<UpdateClassScheduleFromDateResult>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const ruleReq = stores[STORE_CLASS_SCHEDULES].get(trimmedRuleId);
        ruleReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc quy tắc lịch học cần tách.',
              { causeError: ruleReq.error }
            )
          );

        ruleReq.onsuccess = () => {
          if (!ruleReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy quy tắc lịch học "${trimmedRuleId}".`
              )
            );
            return;
          }

          const prev = normalizeClassScheduleRuleRecord(
            ruleReq.result as ClassScheduleRule
          );

          let loadedSemester: Semester | null | undefined = undefined;
          let loadedSubject: Subject | null | undefined = undefined;
          let ruleExceptions: ClassSessionException[] | null = null;

          const maybePersist = () => {
            if (
              loadedSemester === undefined ||
              loadedSubject === undefined ||
              ruleExceptions === null
            ) {
              return;
            }

            if (!loadedSemester) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${prev.semesterId}".`
                )
              );
              return;
            }

            if (!loadedSubject) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy môn học "${prev.subjectId}".`
                )
              );
              return;
            }

            let targetOccurrences: ProjectedClassSession[];
            try {
              targetOccurrences = projectClassSessionsInRange(
                fromDate,
                fromDate,
                [prev],
                [],
                [loadedSubject],
                [loadedSemester],
                { strict: true }
              );
            } catch (err) {
              fail(normalizeAcademicError(err));
              return;
            }

            const isValidRuleOccurrence = targetOccurrences.some(
              (s) =>
                s.ruleId === prev.id &&
                s.originalDate === fromDate &&
                s.status === 'scheduled'
            );
            if (!isValidRuleOccurrence) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  `Ngày ${fromDate} không phải là một buổi học hợp lệ thuộc quy tắc "${prev.id}".`
                )
              );
              return;
            }

            const now = new Date().toISOString();
            const seriesGroupId = prev.seriesGroupId || prev.id;

            const nextWeekday =
              input.weekday !== undefined ? input.weekday : prev.weekday;
            const nextStartTime =
              input.startTime !== undefined
                ? typeof input.startTime === 'string'
                  ? input.startTime.trim()
                  : ''
                : prev.startTime;
            const nextEndTime =
              input.endTime !== undefined
                ? typeof input.endTime === 'string'
                  ? input.endTime.trim()
                  : ''
                : prev.endTime;
            const nextWeekPattern =
              input.weekPattern !== undefined
                ? input.weekPattern
                : prev.weekPattern;
            const nextRoomOverride =
              'roomOverride' in input
                ? normalizeOptionalString(input.roomOverride)
                : prev.roomOverride;
            const nextBuildingOverride =
              'buildingOverride' in input
                ? normalizeOptionalString(input.buildingOverride)
                : prev.buildingOverride;
            const nextSessionType =
              'sessionType' in input ? input.sessionType : prev.sessionType;
            const nextNotes =
              'notes' in input
                ? normalizeOptionalString(input.notes)
                : prev.notes;

            // Trường hợp ngày X trùng đúng buổi đầu tiên (effectiveFrom):
            // không tồn tại buổi nào trước X -> cập nhật trực tiếp rule để tránh rule cũ có effectiveTo < effectiveFrom
            if (fromDate === prev.effectiveFrom) {
              const updatedInPlace = normalizeClassScheduleRuleRecord({
                ...prev,
                weekday: nextWeekday,
                startTime: nextStartTime,
                endTime: nextEndTime,
                weekPattern: nextWeekPattern,
                roomOverride: nextRoomOverride,
                buildingOverride: nextBuildingOverride,
                sessionType: nextSessionType,
                notes: nextNotes,
                seriesGroupId,
                createdAt: prev.createdAt,
                updatedAt: now,
              });
              updatedInPlace.createdAt = prev.createdAt;
              updatedInPlace.updatedAt = now;

              const boundsIssue = validateRuleWithinSemesterBounds(
                updatedInPlace,
                loadedSemester
              );
              if (boundsIssue) {
                fail(
                  new AcademicServiceError(
                    'VALIDATION_ERROR',
                    boundsIssue.message,
                    { issues: [boundsIssue] }
                  )
                );
                return;
              }

              const inPlaceCheck = validateClassScheduleRule(updatedInPlace, {
                semestersById: new Map([[loadedSemester.id, loadedSemester]]),
                subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
              });
              if (!inPlaceCheck.valid) {
                fail(
                  new AcademicServiceError(
                    'VALIDATION_ERROR',
                    inPlaceCheck.issues[0].message,
                    { issues: inPlaceCheck.issues }
                  )
                );
                return;
              }

              if (ruleExceptions.length > 0) {
                const excErr = validateLinkedExceptionsForRuleUpdate(
                  updatedInPlace,
                  loadedSemester,
                  ruleExceptions
                );
                if (excErr) {
                  fail(excErr);
                  return;
                }
              }

              const putReq =
                stores[STORE_CLASS_SCHEDULES].put(updatedInPlace);
              putReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể cập nhật quy tắc lịch học.',
                    { causeError: putReq.error }
                  )
                );
              putReq.onsuccess = () =>
                setResult({
                  previousRule: updatedInPlace,
                  newRule: updatedInPlace,
                  migratedExceptionIds: [],
                });
              return;
            }

            const dayBeforeFromDate = addDaysToISODate(fromDate, -1);
            if (!dayBeforeFromDate || dayBeforeFromDate < prev.effectiveFrom) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  `Không thể cắt quy tắc cũ trước ngày ${fromDate}.`
                )
              );
              return;
            }

            const truncatedOldRule: ClassScheduleRule = {
              ...prev,
              effectiveTo: dayBeforeFromDate,
              seriesGroupId,
              updatedAt: now,
            };

            const newRule = normalizeClassScheduleRuleRecord({
              id: generateUniqueId(),
              semesterId: prev.semesterId,
              subjectId: prev.subjectId,
              weekday: nextWeekday,
              startTime: nextStartTime,
              endTime: nextEndTime,
              roomOverride: nextRoomOverride,
              buildingOverride: nextBuildingOverride,
              sessionType: nextSessionType,
              effectiveFrom: fromDate,
              effectiveTo: prev.effectiveTo,
              weekPattern: nextWeekPattern,
              seriesGroupId,
              notes: nextNotes,
              createdAt: now,
              updatedAt: now,
            });
            newRule.createdAt = now;
            newRule.updatedAt = now;

            const oldBoundsIssue = validateRuleWithinSemesterBounds(
              truncatedOldRule,
              loadedSemester
            );
            if (oldBoundsIssue) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  oldBoundsIssue.message,
                  { issues: [oldBoundsIssue] }
                )
              );
              return;
            }

            const newBoundsIssue = validateRuleWithinSemesterBounds(
              newRule,
              loadedSemester
            );
            if (newBoundsIssue) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  newBoundsIssue.message,
                  { issues: [newBoundsIssue] }
                )
              );
              return;
            }

            const relCtx = {
              semestersById: new Map([[loadedSemester.id, loadedSemester]]),
              subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
            };
            const oldRuleValidation = validateClassScheduleRule(
              truncatedOldRule,
              relCtx
            );
            if (!oldRuleValidation.valid) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  oldRuleValidation.issues[0].message,
                  { issues: oldRuleValidation.issues }
                )
              );
              return;
            }

            const newRuleValidation = validateClassScheduleRule(
              newRule,
              relCtx
            );
            if (!newRuleValidation.valid) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  newRuleValidation.issues[0].message,
                  { issues: newRuleValidation.issues }
                )
              );
              return;
            }

            const pastExceptions: ClassSessionException[] = [];
            const futureExceptions: ClassSessionException[] = [];

            for (const exc of ruleExceptions) {
              const hasOriginalDate =
                exc.exceptionType === 'rescheduled' ||
                exc.exceptionType === 'cancelled' ||
                Boolean(exc.originalDate);
              if (!hasOriginalDate) continue;

              if (exc.originalDate < fromDate) {
                pastExceptions.push(exc);
              } else {
                futureExceptions.push(exc);
              }
            }

            if (pastExceptions.length > 0) {
              const pastErr = validateLinkedExceptionsForRuleUpdate(
                truncatedOldRule,
                loadedSemester,
                pastExceptions
              );
              if (pastErr) {
                fail(pastErr);
                return;
              }
            }

            if (futureExceptions.length > 0) {
              const futureErr = validateLinkedExceptionsForRuleUpdate(
                newRule,
                loadedSemester,
                futureExceptions
              );
              if (futureErr) {
                fail(futureErr);
                return;
              }
            }

            const migratedCancelledIds = new Set<string>(
              futureExceptions
                .filter(
                  (exc) =>
                    exc.exceptionType === 'cancelled' ||
                    exc.status === 'cancelled'
                )
                .map((exc) => exc.id)
            );

            const exceptionsToMigrate: ClassSessionException[] = [];
            for (const exc of futureExceptions) {
              exceptionsToMigrate.push({
                ...exc,
                ruleId: newRule.id,
                updatedAt: now,
              });
            }
            for (const exc of ruleExceptions) {
              if (
                exc.exceptionType === 'makeup' &&
                exc.makeupForExceptionId &&
                migratedCancelledIds.has(exc.makeupForExceptionId)
              ) {
                exceptionsToMigrate.push({
                  ...exc,
                  ruleId: newRule.id,
                  updatedAt: now,
                });
              }
            }

            let failed = false;
            const abortWith = (err: Error) => {
              if (failed) return;
              failed = true;
              fail(err);
            };

            const finishSuccess = () => {
              if (failed) return;
              setResult({
                previousRule: truncatedOldRule,
                newRule,
                migratedExceptionIds: exceptionsToMigrate.map((e) => e.id),
              });
            };

            const migrateExceptionsStep = () => {
              if (failed) return;
              if (exceptionsToMigrate.length === 0) {
                finishSuccess();
                return;
              }

              let pendingMigrates = exceptionsToMigrate.length;
              let finished = false;
              for (const migratedExc of exceptionsToMigrate) {
                if (failed) return;
                try {
                  const putExcReq =
                    stores[STORE_CLASS_EXCEPTIONS].put(migratedExc);
                  putExcReq.onerror = () =>
                    abortWith(
                      new AcademicServiceError(
                        'TRANSACTION_FAILED',
                        'Không thể cập nhật liên kết ngoại lệ sang quy tắc lịch học mới.',
                        { causeError: putExcReq.error }
                      )
                    );
                  putExcReq.onsuccess = () => {
                    if (failed) return;
                    pendingMigrates -= 1;
                    if (pendingMigrates === 0 && !finished) {
                      finished = true;
                      finishSuccess();
                    }
                  };
                } catch (err) {
                  abortWith(normalizeAcademicError(err));
                  return;
                }
              }
            };

            const createNewRuleStep = () => {
              if (failed) return;
              try {
                const addNewReq = stores[STORE_CLASS_SCHEDULES].add(newRule);
                addNewReq.onerror = () =>
                  abortWith(
                    new AcademicServiceError(
                      'TRANSACTION_FAILED',
                      'Không thể tạo quy tắc lịch học mới từ ngày X.',
                      { causeError: addNewReq.error }
                    )
                  );
                addNewReq.onsuccess = () => {
                  if (failed) return;
                  migrateExceptionsStep();
                };
              } catch (err) {
                abortWith(normalizeAcademicError(err));
              }
            };

            try {
              const cutOldReq =
                stores[STORE_CLASS_SCHEDULES].put(truncatedOldRule);
              cutOldReq.onerror = () =>
                abortWith(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể cắt quy tắc lịch học cũ tại ngày X - 1.',
                    { causeError: cutOldReq.error }
                  )
                );
              cutOldReq.onsuccess = () => {
                if (failed) return;
                createNewRuleStep();
              };
            } catch (err) {
              abortWith(normalizeAcademicError(err));
            }
          };

          const semReq = stores[STORE_SEMESTERS].get(prev.semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            loadedSemester = semReq.result
              ? normalizeSemesterRecord(semReq.result as Semester)
              : null;
            maybePersist();
          };

          const subjReq = stores[STORE_SUBJECTS].get(prev.subjectId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            loadedSubject = subjReq.result
              ? normalizeSubjectRecord(subjReq.result as Subject)
              : null;
            maybePersist();
          };

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'ruleId',
            prev.id,
            (items) => {
              ruleExceptions = items.map(normalizeClassSessionExceptionRecord);
              maybePersist();
            },
            fail
          );
        };
      }
    );
  },

  async updateEntireClassSchedule(
    input: UpdateEntireClassScheduleInput
  ): Promise<ClassScheduleRule> {
    assertPlainObject(
      input,
      'Dữ liệu cập nhật toàn bộ quy tắc lịch học không hợp lệ.'
    );

    const trimmedRuleId = requireValidId(
      input.ruleId,
      'Mã quy tắc lịch học (ruleId) không hợp lệ.'
    );

    return runAtomicAcademicTransaction<ClassScheduleRule>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const getRuleReq = stores[STORE_CLASS_SCHEDULES].get(trimmedRuleId);
        getRuleReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc quy tắc lịch học.',
              { causeError: getRuleReq.error }
            )
          );

        getRuleReq.onsuccess = () => {
          if (!getRuleReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy quy tắc lịch học "${trimmedRuleId}".`
              )
            );
            return;
          }

          const prev = normalizeClassScheduleRuleRecord(
            getRuleReq.result as ClassScheduleRule
          );
          const now = new Date().toISOString();
          const seriesGroupId = prev.seriesGroupId || prev.id;

          const updated = normalizeClassScheduleRuleRecord({
            ...prev,
            weekday:
              input.weekday !== undefined ? input.weekday : prev.weekday,
            startTime:
              input.startTime !== undefined
                ? typeof input.startTime === 'string'
                  ? input.startTime.trim()
                  : ''
                : prev.startTime,
            endTime:
              input.endTime !== undefined
                ? typeof input.endTime === 'string'
                  ? input.endTime.trim()
                  : ''
                : prev.endTime,
            weekPattern:
              input.weekPattern !== undefined
                ? input.weekPattern
                : prev.weekPattern,
            roomOverride:
              'roomOverride' in input
                ? normalizeOptionalString(input.roomOverride)
                : prev.roomOverride,
            buildingOverride:
              'buildingOverride' in input
                ? normalizeOptionalString(input.buildingOverride)
                : prev.buildingOverride,
            sessionType:
              'sessionType' in input ? input.sessionType : prev.sessionType,
            notes:
              'notes' in input
                ? normalizeOptionalString(input.notes)
                : prev.notes,
            id: prev.id,
            semesterId: prev.semesterId,
            subjectId: prev.subjectId,
            effectiveFrom: prev.effectiveFrom,
            effectiveTo: prev.effectiveTo,
            seriesGroupId,
            createdAt: prev.createdAt,
            updatedAt: now,
          });
          updated.createdAt = prev.createdAt;
          updated.updatedAt = now;

          const staticCheck = validateClassScheduleRule(updated);
          if (!staticCheck.valid) {
            fail(
              new AcademicServiceError(
                'VALIDATION_ERROR',
                staticCheck.issues[0].message,
                { issues: staticCheck.issues }
              )
            );
            return;
          }

          let loadedSemester: Semester | null | undefined = undefined;
          let loadedSubject: Subject | null | undefined = undefined;
          let linkedExceptions: ClassSessionException[] | null = null;

          const maybePersist = () => {
            if (
              loadedSemester === undefined ||
              loadedSubject === undefined ||
              linkedExceptions === null
            ) {
              return;
            }

            if (!loadedSemester) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${updated.semesterId}".`
                )
              );
              return;
            }

            if (!loadedSubject) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy môn học "${updated.subjectId}".`
                )
              );
              return;
            }

            const boundsIssue = validateRuleWithinSemesterBounds(
              updated,
              loadedSemester
            );
            if (boundsIssue) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  boundsIssue.message,
                  { issues: [boundsIssue] }
                )
              );
              return;
            }

            const relValidation = validateClassScheduleRule(updated, {
              semestersById: new Map([[loadedSemester.id, loadedSemester]]),
              subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
            });
            if (!relValidation.valid) {
              const isRelationMismatch = relValidation.issues.some(
                (i) => i.code === 'RULE_SUBJECT_SEMESTER_MISMATCH'
              );
              fail(
                new AcademicServiceError(
                  isRelationMismatch ? 'RELATION_VIOLATION' : 'VALIDATION_ERROR',
                  relValidation.issues[0].message,
                  { issues: relValidation.issues }
                )
              );
              return;
            }

            if (linkedExceptions.length > 0) {
              const excErr = validateLinkedExceptionsForRuleUpdate(
                updated,
                loadedSemester,
                linkedExceptions
              );
              if (excErr) {
                fail(excErr);
                return;
              }
            }

            const putReq = stores[STORE_CLASS_SCHEDULES].put(updated);
            putReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể cập nhật toàn bộ quy tắc lịch học.',
                  { causeError: putReq.error }
                )
              );
            putReq.onsuccess = () => setResult(updated);
          };

          const semReq = stores[STORE_SEMESTERS].get(updated.semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            loadedSemester = semReq.result
              ? normalizeSemesterRecord(semReq.result as Semester)
              : null;
            maybePersist();
          };

          const subjReq = stores[STORE_SUBJECTS].get(updated.subjectId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            loadedSubject = subjReq.result
              ? normalizeSubjectRecord(subjReq.result as Subject)
              : null;
            maybePersist();
          };

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'ruleId',
            prev.id,
            (items) => {
              linkedExceptions = items.map(normalizeClassSessionExceptionRecord);
              maybePersist();
            },
            fail
          );
        };
      }
    );
  },

  async deleteClassScheduleRule(id: string): Promise<void> {
    const trimmedId = requireValidId(
      id,
      'Mã quy tắc lịch học cần xóa không hợp lệ.'
    );

    return runAtomicAcademicTransaction<void>(
      [STORE_CLASS_SCHEDULES, STORE_CLASS_EXCEPTIONS],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const getReq = stores[STORE_CLASS_SCHEDULES].get(trimmedId);
        getReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể kiểm tra quy tắc lịch học.',
              { causeError: getReq.error }
            )
          );

        getReq.onsuccess = () => {
          if (!getReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                'Không tìm thấy quy tắc lịch học cần xóa.'
              )
            );
            return;
          }

          countByIndex(
            stores[STORE_CLASS_EXCEPTIONS],
            'ruleId',
            trimmedId,
            (count) => {
              if (count > 0) {
                fail(
                  new AcademicServiceError(
                    'RELATION_VIOLATION',
                    `Không thể xóa quy tắc lịch học vì vẫn còn ${count} ngoại lệ buổi học liên kết. Vui lòng xử lý các ngoại lệ này trước.`
                  )
                );
                return;
              }

              const delReq = stores[STORE_CLASS_SCHEDULES].delete(trimmedId);
              delReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể xóa quy tắc lịch học.',
                    { causeError: delReq.error }
                  )
                );
              delReq.onsuccess = () => setResult(undefined);
            },
            fail
          );
        };
      }
    );
  },

  /**
   * API cảnh báo xung đột lịch học trước khi tạo/cập nhật quy tắc (không từ chối cứng).
   */
  async checkClassScheduleRuleConflicts(
    input: CreateClassScheduleRuleInput,
    excludeRuleId?: string
  ): Promise<ClassScheduleRuleConflictCheckResult> {
    assertPlainObject(input, 'Dữ liệu quy tắc cần kiểm tra xung đột không hợp lệ.');

    const normalizedExcludeId = normalizeOptionalString(excludeRuleId);
    const now = new Date().toISOString();
    const candidateRuleId = normalizedExcludeId ?? '__candidate_rule__';

    const candidateRule = normalizeClassScheduleRuleRecord({
      id: candidateRuleId,
      semesterId: typeof input.semesterId === 'string' ? input.semesterId : '',
      subjectId: typeof input.subjectId === 'string' ? input.subjectId : '',
      weekday: input.weekday,
      startTime: typeof input.startTime === 'string' ? input.startTime : '',
      endTime: typeof input.endTime === 'string' ? input.endTime : '',
      roomOverride: input.roomOverride,
      buildingOverride: input.buildingOverride,
      sessionType: input.sessionType,
      effectiveFrom:
        typeof input.effectiveFrom === 'string' ? input.effectiveFrom : '',
      effectiveTo:
        typeof input.effectiveTo === 'string' ? input.effectiveTo : '',
      weekPattern: input.weekPattern ?? 'all',
      seriesGroupId:
        normalizeOptionalString(input.seriesGroupId) ?? candidateRuleId,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    });

    const staticCheck = validateClassScheduleRule(candidateRule);
    if (!staticCheck.valid) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        staticCheck.issues[0].message,
        { issues: staticCheck.issues }
      );
    }

    interface LoadedConflictContext {
      candidateSemester: Semester;
      candidateSubject: Subject;
      otherSemesters: Semester[];
      subjectsById: Map<string, Subject>;
      rules: ClassScheduleRule[];
      exceptions: ClassSessionException[];
    }

    const loaded = await runAtomicAcademicTransaction<LoadedConflictContext>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readonly',
      (stores, _tx, setResult, fail) => {
        let candidateSemester: Semester | null | undefined = undefined;
        let candidateSubject: Subject | null | undefined = undefined;
        let allSemesters: Semester[] | null = null;

        const maybeLoadSchedules = () => {
          if (
            candidateSemester === undefined ||
            candidateSubject === undefined ||
            allSemesters === null
          ) {
            return;
          }

          if (!candidateSemester) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy học kỳ "${candidateRule.semesterId}".`
              )
            );
            return;
          }

          if (!candidateSubject) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy môn học "${candidateRule.subjectId}".`
              )
            );
            return;
          }

          const boundsIssue = validateRuleWithinSemesterBounds(
            candidateRule,
            candidateSemester
          );
          if (boundsIssue) {
            fail(
              new AcademicServiceError('VALIDATION_ERROR', boundsIssue.message, {
                issues: [boundsIssue],
              })
            );
            return;
          }

          const relValidation = validateClassScheduleRule(candidateRule, {
            semestersById: new Map([[candidateSemester.id, candidateSemester]]),
            subjectsById: new Map([[candidateSubject.id, candidateSubject]]),
          });
          if (!relValidation.valid) {
            const isMismatch = relValidation.issues.some(
              (i) => i.code === 'RULE_SUBJECT_SEMESTER_MISMATCH'
            );
            fail(
              new AcademicServiceError(
                isMismatch ? 'RELATION_VIOLATION' : 'VALIDATION_ERROR',
                relValidation.issues[0].message,
                { issues: relValidation.issues }
              )
            );
            return;
          }

          const relevantSemesters = allSemesters.filter(
            (sem) =>
              sem.id === candidateSemester!.id ||
              (sem.status !== 'archived' &&
                sem.startDate <= candidateRule.effectiveTo &&
                sem.endDate >= candidateRule.effectiveFrom)
          );

          let pendingSemesters = relevantSemesters.length;
          const collectedRules: ClassScheduleRule[] = [];
          const collectedExceptions: ClassSessionException[] = [];
          const subjectsById = new Map<string, Subject>([
            [candidateSubject.id, candidateSubject],
          ]);

          const maybeFinishSubjects = () => {
            const missingSubjectIds = new Set<string>();
            for (const r of collectedRules) {
              if (!subjectsById.has(r.subjectId)) {
                missingSubjectIds.add(r.subjectId);
              }
            }
            for (const e of collectedExceptions) {
              if (!subjectsById.has(e.subjectId)) {
                missingSubjectIds.add(e.subjectId);
              }
            }

            if (missingSubjectIds.size === 0) {
              setResult({
                candidateSemester: candidateSemester!,
                candidateSubject: candidateSubject!,
                otherSemesters: relevantSemesters,
                subjectsById,
                rules: collectedRules,
                exceptions: collectedExceptions,
              });
              return;
            }

            let pendingMissing = missingSubjectIds.size;
            for (const subjId of missingSubjectIds) {
              const sReq = stores[STORE_SUBJECTS].get(subjId);
              sReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể đọc thông tin môn học liên quan.',
                    { causeError: sReq.error }
                  )
                );
              sReq.onsuccess = () => {
                if (sReq.result) {
                  const normalized = normalizeSubjectRecord(
                    sReq.result as Subject
                  );
                  subjectsById.set(normalized.id, normalized);
                }
                pendingMissing -= 1;
                if (pendingMissing === 0) {
                  setResult({
                    candidateSemester: candidateSemester!,
                    candidateSubject: candidateSubject!,
                    otherSemesters: relevantSemesters,
                    subjectsById,
                    rules: collectedRules,
                    exceptions: collectedExceptions,
                  });
                }
              };
            }
          };

          for (const sem of relevantSemesters) {
            let semRules: ClassScheduleRule[] | null = null;
            let semExceptions: ClassSessionException[] | null = null;
            let semSubjectsLoaded = false;

            const onSemDone = () => {
              if (
                semRules === null ||
                semExceptions === null ||
                !semSubjectsLoaded
              ) {
                return;
              }
              collectedRules.push(...semRules);
              collectedExceptions.push(...semExceptions);
              pendingSemesters -= 1;
              if (pendingSemesters === 0) {
                maybeFinishSubjects();
              }
            };

            readByIndex<ClassScheduleRule>(
              stores[STORE_CLASS_SCHEDULES],
              'semesterId',
              sem.id,
              (items) => {
                semRules = items.map(normalizeClassScheduleRuleRecord);
                onSemDone();
              },
              fail
            );

            readByIndex<ClassSessionException>(
              stores[STORE_CLASS_EXCEPTIONS],
              'semesterId',
              sem.id,
              (items) => {
                semExceptions = items.map(normalizeClassSessionExceptionRecord);
                onSemDone();
              },
              fail
            );

            readByIndex<Subject>(
              stores[STORE_SUBJECTS],
              'semesterId',
              sem.id,
              (items) => {
                for (const item of items) {
                  const normalized = normalizeSubjectRecord(item);
                  subjectsById.set(normalized.id, normalized);
                }
                semSubjectsLoaded = true;
                onSemDone();
              },
              fail
            );
          }
        };

        const semReq = stores[STORE_SEMESTERS].get(candidateRule.semesterId);
        semReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc thông tin học kỳ.',
              { causeError: semReq.error }
            )
          );
        semReq.onsuccess = () => {
          candidateSemester = semReq.result
            ? normalizeSemesterRecord(semReq.result as Semester)
            : null;
          maybeLoadSchedules();
        };

        const subjReq = stores[STORE_SUBJECTS].get(candidateRule.subjectId);
        subjReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc thông tin môn học.',
              { causeError: subjReq.error }
            )
          );
        subjReq.onsuccess = () => {
          candidateSubject = subjReq.result
            ? normalizeSubjectRecord(subjReq.result as Subject)
            : null;
          maybeLoadSchedules();
        };

        const semAllReq = stores[STORE_SEMESTERS].getAll();
        semAllReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc danh sách học kỳ.',
              { causeError: semAllReq.error }
            )
          );
        semAllReq.onsuccess = () => {
          allSemesters = ((semAllReq.result as Semester[]) ?? []).map(
            normalizeSemesterRecord
          );
          maybeLoadSchedules();
        };
      }
    );

    const rangeStart = candidateRule.effectiveFrom;
    const rangeEnd = candidateRule.effectiveTo;

    const candidateSessions = projectClassSessionsInRange(
      rangeStart,
      rangeEnd,
      [candidateRule],
      [],
      [loaded.candidateSubject],
      [loaded.candidateSemester],
      { strict: true }
    );

    const allExistingProjected = projectClassSessionsInRange(
      rangeStart,
      rangeEnd,
      loaded.rules,
      loaded.exceptions,
      Array.from(loaded.subjectsById.values()),
      loaded.otherSemesters,
      { strict: false }
    );

    const existingSessions = normalizedExcludeId
      ? allExistingProjected.filter((s) => s.ruleId !== normalizedExcludeId)
      : allExistingProjected;

    const conflicts: ClassScheduleRuleConflictDetail[] = [];

    for (const cand of candidateSessions) {
      const candStart = parseTimeToMinutes(cand.startTime);
      const candEnd = parseTimeToMinutes(cand.endTime);
      if (candStart === null || candEnd === null) continue;

      const overlapping = findConflictingClassSessions(cand, existingSessions);
      for (const other of overlapping) {
        const otherStart = parseTimeToMinutes(other.startTime);
        const otherEnd = parseTimeToMinutes(other.endTime);
        if (otherStart === null || otherEnd === null) continue;

        const overlapStart = Math.max(candStart, otherStart);
        const overlapEnd = Math.min(candEnd, otherEnd);
        if (overlapStart >= overlapEnd) continue;

        const subj = loaded.subjectsById.get(other.subjectId);
        conflicts.push({
          date: cand.date,
          candidateStartTime: cand.startTime,
          candidateEndTime: cand.endTime,
          conflictingSession: other,
          conflictingSubjectId: other.subjectId,
          conflictingSubjectName: subj?.name || DEFAULT_SUBJECT_DISPLAY_NAME,
          overlapStartTime: minutesToHHmm(overlapStart),
          overlapEndTime: minutesToHHmm(overlapEnd),
          overlapMinutes: overlapEnd - overlapStart,
        });
      }
    }

    return {
      hasConflicts: conflicts.length > 0,
      checkedRange: {
        startDate: rangeStart,
        endDate: rangeEnd,
      },
      candidateSessionsCount: candidateSessions.length,
      conflicts,
    };
  },

  // ==========================================================================
  // D. Quản lý nền tảng ngoại lệ lịch học (ClassSessionException)
  // ==========================================================================

  async getAllClassSessionExceptions(): Promise<ClassSessionException[]> {
    try {
      const records = await runTransaction<ClassSessionException[]>(
        STORE_CLASS_EXCEPTIONS,
        'readonly',
        (store) => store.getAll()
      );
      return (records ?? [])
        .map(normalizeClassSessionExceptionRecord)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.startTime.localeCompare(b.startTime)
        );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getClassSessionExceptionsBySemester(
    semesterId: string
  ): Promise<ClassSessionException[]> {
    const trimmedSemesterId = normalizeOptionalString(semesterId);
    if (!trimmedSemesterId) return [];

    try {
      const records = await runTransaction<ClassSessionException[]>(
        STORE_CLASS_EXCEPTIONS,
        'readonly',
        (store) => store.index('semesterId').getAll(trimmedSemesterId)
      );
      return (records ?? [])
        .map(normalizeClassSessionExceptionRecord)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.startTime.localeCompare(b.startTime)
        );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getClassSessionExceptionsBySubject(
    subjectId: string
  ): Promise<ClassSessionException[]> {
    const trimmedSubjectId = normalizeOptionalString(subjectId);
    if (!trimmedSubjectId) return [];

    try {
      const records = await runTransaction<ClassSessionException[]>(
        STORE_CLASS_EXCEPTIONS,
        'readonly',
        (store) => store.index('subjectId').getAll(trimmedSubjectId)
      );
      return (records ?? [])
        .map(normalizeClassSessionExceptionRecord)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.startTime.localeCompare(b.startTime)
        );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async getClassSessionExceptionById(
    id: string
  ): Promise<ClassSessionException | null> {
    const trimmedId = normalizeOptionalString(id);
    if (!trimmedId) return null;

    try {
      const record = await runTransaction<ClassSessionException | undefined>(
        STORE_CLASS_EXCEPTIONS,
        'readonly',
        (store) => store.get(trimmedId)
      );
      return record ? normalizeClassSessionExceptionRecord(record) : null;
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  /**
   * Validation helper preparing for Stage 1B.2B exception mutations:
   * reads strictly the referenced semester, subject, semester rules/exceptions (plus
   * cross-semester makeup target if needed) without scanning entire tables.
   */
  async validateClassSessionExceptionWithRelations(
    exception: ClassSessionException
  ): Promise<AcademicValidationIssue[]> {
    if (!exception || typeof exception !== 'object') {
      return validateClassSessionException(exception).issues;
    }

    const semId = normalizeOptionalString(exception.semesterId);
    const subjId = normalizeOptionalString(exception.subjectId);
    const ruleId = normalizeOptionalString(exception.ruleId);
    const makeupTargetId = normalizeOptionalString(
      exception.makeupForExceptionId
    );

    return runAtomicAcademicTransaction<AcademicValidationIssue[]>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readonly',
      (stores, _tx, setResult, fail) => {
        const semestersById = new Map<string, Semester>();
        const subjectsById = new Map<string, Subject>();
        const rulesById = new Map<string, ClassScheduleRule>();
        const exceptionsById = new Map<string, ClassSessionException>();
        const allExceptions: ClassSessionException[] = [];

        let semesterDone = false;
        let subjectDone = false;
        let rulesDone = false;
        let exceptionsDone = false;

        const maybeValidate = () => {
          if (
            !semesterDone ||
            !subjectDone ||
            !rulesDone ||
            !exceptionsDone
          ) {
            return;
          }

          const result = validateClassSessionException(exception, {
            semestersById,
            subjectsById,
            rulesById,
            exceptionsById,
            allExceptionsById: exceptionsById,
            existingExceptions: allExceptions,
          });
          setResult(result.issues);
        };

        if (!semId) {
          semesterDone = true;
        } else {
          const semReq = stores[STORE_SEMESTERS].get(semId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            if (semReq.result) {
              const sem = normalizeSemesterRecord(semReq.result as Semester);
              semestersById.set(sem.id, sem);
            }
            semesterDone = true;
            maybeValidate();
          };
        }

        if (!subjId) {
          subjectDone = true;
        } else {
          const subjReq = stores[STORE_SUBJECTS].get(subjId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            if (subjReq.result) {
              const subj = normalizeSubjectRecord(subjReq.result as Subject);
              subjectsById.set(subj.id, subj);
            }
            subjectDone = true;
            maybeValidate();
          };
        }

        if (semId) {
          readByIndex<ClassScheduleRule>(
            stores[STORE_CLASS_SCHEDULES],
            'semesterId',
            semId,
            (items) => {
              for (const item of items) {
                const normalized = normalizeClassScheduleRuleRecord(item);
                rulesById.set(normalized.id, normalized);
              }
              if (ruleId && !rulesById.has(ruleId)) {
                const ruleReq = stores[STORE_CLASS_SCHEDULES].get(ruleId);
                ruleReq.onerror = () =>
                  fail(
                    new AcademicServiceError(
                      'TRANSACTION_FAILED',
                      'Không thể kiểm tra quy tắc lịch học liên kết.',
                      { causeError: ruleReq.error }
                    )
                  );
                ruleReq.onsuccess = () => {
                  if (ruleReq.result) {
                    const rule = normalizeClassScheduleRuleRecord(
                      ruleReq.result as ClassScheduleRule
                    );
                    rulesById.set(rule.id, rule);
                  }
                  rulesDone = true;
                  maybeValidate();
                };
                return;
              }
              rulesDone = true;
              maybeValidate();
            },
            fail
          );

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'semesterId',
            semId,
            (items) => {
              for (const item of items) {
                const normalized = normalizeClassSessionExceptionRecord(item);
                exceptionsById.set(normalized.id, normalized);
                allExceptions.push(normalized);
              }
              if (makeupTargetId && !exceptionsById.has(makeupTargetId)) {
                const targetReq =
                  stores[STORE_CLASS_EXCEPTIONS].get(makeupTargetId);
                targetReq.onerror = () =>
                  fail(
                    new AcademicServiceError(
                      'TRANSACTION_FAILED',
                      'Không thể kiểm tra buổi hủy liên kết.',
                      { causeError: targetReq.error }
                    )
                  );
                targetReq.onsuccess = () => {
                  if (targetReq.result) {
                    const targetExc = normalizeClassSessionExceptionRecord(
                      targetReq.result as ClassSessionException
                    );
                    exceptionsById.set(targetExc.id, targetExc);
                    allExceptions.push(targetExc);
                  }
                  exceptionsDone = true;
                  maybeValidate();
                };
                return;
              }
              exceptionsDone = true;
              maybeValidate();
            },
            fail
          );
        } else {
          if (!ruleId) {
            rulesDone = true;
          } else {
            const ruleReq = stores[STORE_CLASS_SCHEDULES].get(ruleId);
            ruleReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể kiểm tra quy tắc lịch học.',
                  { causeError: ruleReq.error }
                )
              );
            ruleReq.onsuccess = () => {
              if (ruleReq.result) {
                const rule = normalizeClassScheduleRuleRecord(
                  ruleReq.result as ClassScheduleRule
                );
                rulesById.set(rule.id, rule);
              }
              rulesDone = true;
              maybeValidate();
            };
          }

          if (!makeupTargetId) {
            exceptionsDone = true;
          } else {
            const targetReq = stores[STORE_CLASS_EXCEPTIONS].get(makeupTargetId);
            targetReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể kiểm tra buổi hủy liên kết.',
                  { causeError: targetReq.error }
                )
              );
            targetReq.onsuccess = () => {
              if (targetReq.result) {
                const targetExc = normalizeClassSessionExceptionRecord(
                  targetReq.result as ClassSessionException
                );
                exceptionsById.set(targetExc.id, targetExc);
                allExceptions.push(targetExc);
              }
              exceptionsDone = true;
              maybeValidate();
            };
          }
        }

        maybeValidate();
      }
    );
  },

  async rescheduleClassSession(
    input: RescheduleClassSessionInput
  ): Promise<ClassSessionException> {
    assertPlainObject(input, 'Dữ liệu sửa buổi học không hợp lệ.');

    const trimmedRuleId = requireValidId(
      input.ruleId,
      'Mã quy tắc lịch học (ruleId) không hợp lệ.'
    );
    const originalDate = requireValidId(
      input.originalDate,
      'Ngày buổi học gốc (originalDate) không hợp lệ.'
    );
    if (!isValidISODate(originalDate)) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        `Ngày buổi học gốc "${originalDate}" không đúng định dạng YYYY-MM-DD.`
      );
    }

    const hasCustomDate = 'date' in input && input.date !== undefined;
    const requestedDate = hasCustomDate
      ? typeof input.date === 'string'
        ? input.date.trim()
        : ''
      : originalDate;
    if (!isValidISODate(requestedDate)) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        `Ngày học mới "${requestedDate}" không đúng định dạng YYYY-MM-DD.`
      );
    }

    const hasCustomStart = 'startTime' in input && input.startTime !== undefined;
    const hasCustomEnd = 'endTime' in input && input.endTime !== undefined;
    if (hasCustomStart && typeof input.startTime !== 'string') {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        'Giờ bắt đầu mới không hợp lệ.'
      );
    }
    if (hasCustomEnd && typeof input.endTime !== 'string') {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        'Giờ kết thúc mới không hợp lệ.'
      );
    }

    const roomOverride = normalizeOptionalString(input.roomOverride);
    const buildingOverride = normalizeOptionalString(input.buildingOverride);
    const notes = normalizeOptionalString(input.notes);
    const now = new Date().toISOString();

    return runAtomicAcademicTransaction<ClassSessionException>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const ruleReq = stores[STORE_CLASS_SCHEDULES].get(trimmedRuleId);
        ruleReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc quy tắc lịch học.',
              { causeError: ruleReq.error }
            )
          );

        ruleReq.onsuccess = () => {
          if (!ruleReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy quy tắc lịch học "${trimmedRuleId}".`
              )
            );
            return;
          }

          const rule = normalizeClassScheduleRuleRecord(
            ruleReq.result as ClassScheduleRule
          );

          let loadedSemester: Semester | null | undefined = undefined;
          let loadedSubject: Subject | null | undefined = undefined;
          let ruleExceptions: ClassSessionException[] | null = null;

          const maybePersist = () => {
            if (
              loadedSemester === undefined ||
              loadedSubject === undefined ||
              ruleExceptions === null
            ) {
              return;
            }

            if (!loadedSemester) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${rule.semesterId}" của buổi học.`
                )
              );
              return;
            }

            if (!loadedSubject) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy môn học "${rule.subjectId}" của buổi học.`
                )
              );
              return;
            }

            const existingOverride = ruleExceptions.find(
              (exc) =>
                exc.originalDate === originalDate &&
                (exc.exceptionType === 'cancelled' ||
                  exc.exceptionType === 'rescheduled')
            );
            if (existingOverride) {
              const isCancelled =
                existingOverride.exceptionType === 'cancelled' ||
                existingOverride.status === 'cancelled';
              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  isCancelled
                    ? 'Không thể sửa buổi học đã bị hủy.'
                    : 'Buổi học gốc này đã có ngoại lệ điều chỉnh; không thể tạo hai ngoại lệ cho cùng một buổi gốc.'
                )
              );
              return;
            }

            let originalOccurrences: ProjectedClassSession[];
            try {
              originalOccurrences = projectClassSessionsInRange(
                originalDate,
                originalDate,
                [rule],
                [],
                [loadedSubject],
                [loadedSemester],
                { strict: true }
              );
            } catch (err) {
              fail(normalizeAcademicError(err));
              return;
            }

            const originalSessionExists = originalOccurrences.some(
              (s) =>
                s.ruleId === rule.id &&
                s.originalDate === originalDate &&
                s.status === 'scheduled'
            );
            if (!originalSessionExists) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy buổi học gốc vào ngày ${originalDate} cho quy tắc "${rule.id}".`
                )
              );
              return;
            }

            const nextStartTime = hasCustomStart
              ? (input.startTime as string).trim()
              : rule.startTime;
            const nextEndTime = hasCustomEnd
              ? (input.endTime as string).trim()
              : rule.endTime;

            const newException: ClassSessionException = {
              id: generateUniqueId(),
              ruleId: rule.id,
              subjectId: rule.subjectId,
              semesterId: rule.semesterId,
              originalDate,
              date: requestedDate,
              startTime: nextStartTime,
              endTime: nextEndTime,
              ...(roomOverride !== undefined ? { roomOverride } : {}),
              ...(buildingOverride !== undefined ? { buildingOverride } : {}),
              ...(input.sessionType !== undefined
                ? { sessionType: input.sessionType }
                : {}),
              status: 'modified',
              exceptionType: 'rescheduled',
              ...(notes !== undefined ? { notes } : {}),
              createdAt: now,
              updatedAt: now,
            };

            const validation = validateClassSessionException(newException, {
              semestersById: new Map([[loadedSemester.id, loadedSemester]]),
              subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
              rulesById: new Map([[rule.id, rule]]),
              existingExceptions: ruleExceptions,
            });
            if (!validation.valid) {
              const isRelation = validation.issues.some(
                (i) =>
                  i.code.includes('MISMATCH') || i.code.includes('DUPLICATE')
              );
              fail(
                new AcademicServiceError(
                  isRelation ? 'RELATION_VIOLATION' : 'VALIDATION_ERROR',
                  validation.issues[0].message,
                  { issues: validation.issues }
                )
              );
              return;
            }

            const addReq = stores[STORE_CLASS_EXCEPTIONS].add(newException);
            addReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể lưu ngoại lệ sửa buổi học.',
                  { causeError: addReq.error }
                )
              );
            addReq.onsuccess = () => setResult(newException);
          };

          const semReq = stores[STORE_SEMESTERS].get(rule.semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            loadedSemester = semReq.result
              ? normalizeSemesterRecord(semReq.result as Semester)
              : null;
            maybePersist();
          };

          const subjReq = stores[STORE_SUBJECTS].get(rule.subjectId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            loadedSubject = subjReq.result
              ? normalizeSubjectRecord(subjReq.result as Subject)
              : null;
            maybePersist();
          };

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'ruleId',
            rule.id,
            (items) => {
              ruleExceptions = items.map(normalizeClassSessionExceptionRecord);
              maybePersist();
            },
            fail
          );
        };
      }
    );
  },

  async cancelClassSession(
    input: CancelClassSessionInput
  ): Promise<ClassSessionException> {
    assertPlainObject(input, 'Dữ liệu hủy buổi học không hợp lệ.');

    const trimmedRuleId = requireValidId(
      input.ruleId,
      'Mã quy tắc lịch học (ruleId) không hợp lệ.'
    );
    const originalDate = requireValidId(
      input.originalDate,
      'Ngày buổi học cần hủy (originalDate) không hợp lệ.'
    );
    if (!isValidISODate(originalDate)) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        `Ngày buổi học cần hủy "${originalDate}" không đúng định dạng YYYY-MM-DD.`
      );
    }

    const cancelReason = normalizeOptionalString(input.cancelReason);
    const notes = normalizeOptionalString(input.notes);
    const now = new Date().toISOString();

    return runAtomicAcademicTransaction<ClassSessionException>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const ruleReq = stores[STORE_CLASS_SCHEDULES].get(trimmedRuleId);
        ruleReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc quy tắc lịch học.',
              { causeError: ruleReq.error }
            )
          );

        ruleReq.onsuccess = () => {
          if (!ruleReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy quy tắc lịch học "${trimmedRuleId}".`
              )
            );
            return;
          }

          const rule = normalizeClassScheduleRuleRecord(
            ruleReq.result as ClassScheduleRule
          );

          let loadedSemester: Semester | null | undefined = undefined;
          let loadedSubject: Subject | null | undefined = undefined;
          let ruleExceptions: ClassSessionException[] | null = null;

          const maybePersist = () => {
            if (
              loadedSemester === undefined ||
              loadedSubject === undefined ||
              ruleExceptions === null
            ) {
              return;
            }

            if (!loadedSemester) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${rule.semesterId}" của buổi học.`
                )
              );
              return;
            }

            if (!loadedSubject) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy môn học "${rule.subjectId}" của buổi học.`
                )
              );
              return;
            }

            const existingOverride = ruleExceptions.find(
              (exc) =>
                exc.originalDate === originalDate &&
                (exc.exceptionType === 'cancelled' ||
                  exc.exceptionType === 'rescheduled')
            );
            if (existingOverride) {
              const alreadyCancelled =
                existingOverride.exceptionType === 'cancelled' ||
                existingOverride.status === 'cancelled';
              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  alreadyCancelled
                    ? 'Buổi học này đã bị hủy trước đó; không thể hủy hai lần.'
                    : 'Buổi học gốc này đã có ngoại lệ điều chỉnh trước đó; không thể tạo hai ngoại lệ cho cùng một buổi gốc.'
                )
              );
              return;
            }

            let originalOccurrences: ProjectedClassSession[];
            try {
              originalOccurrences = projectClassSessionsInRange(
                originalDate,
                originalDate,
                [rule],
                [],
                [loadedSubject],
                [loadedSemester],
                { strict: true }
              );
            } catch (err) {
              fail(normalizeAcademicError(err));
              return;
            }

            const originalSessionExists = originalOccurrences.some(
              (s) =>
                s.ruleId === rule.id &&
                s.originalDate === originalDate &&
                s.status === 'scheduled'
            );
            if (!originalSessionExists) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy buổi học gốc vào ngày ${originalDate} cho quy tắc "${rule.id}".`
                )
              );
              return;
            }

            const newException: ClassSessionException = {
              id: generateUniqueId(),
              ruleId: rule.id,
              subjectId: rule.subjectId,
              semesterId: rule.semesterId,
              originalDate,
              date: originalDate,
              startTime: rule.startTime,
              endTime: rule.endTime,
              status: 'cancelled',
              exceptionType: 'cancelled',
              ...(cancelReason !== undefined ? { cancelReason } : {}),
              ...(notes !== undefined ? { notes } : {}),
              createdAt: now,
              updatedAt: now,
            };

            const validation = validateClassSessionException(newException, {
              semestersById: new Map([[loadedSemester.id, loadedSemester]]),
              subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
              rulesById: new Map([[rule.id, rule]]),
              existingExceptions: ruleExceptions,
            });
            if (!validation.valid) {
              fail(
                new AcademicServiceError(
                  'VALIDATION_ERROR',
                  validation.issues[0].message,
                  { issues: validation.issues }
                )
              );
              return;
            }

            const addReq = stores[STORE_CLASS_EXCEPTIONS].add(newException);
            addReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể lưu trạng thái hủy buổi học.',
                  { causeError: addReq.error }
                )
              );
            addReq.onsuccess = () => setResult(newException);
          };

          const semReq = stores[STORE_SEMESTERS].get(rule.semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            loadedSemester = semReq.result
              ? normalizeSemesterRecord(semReq.result as Semester)
              : null;
            maybePersist();
          };

          const subjReq = stores[STORE_SUBJECTS].get(rule.subjectId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            loadedSubject = subjReq.result
              ? normalizeSubjectRecord(subjReq.result as Subject)
              : null;
            maybePersist();
          };

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'ruleId',
            rule.id,
            (items) => {
              ruleExceptions = items.map(normalizeClassSessionExceptionRecord);
              maybePersist();
            },
            fail
          );
        };
      }
    );
  },

  async createMakeupClassSession(
    input: CreateMakeupClassSessionInput
  ): Promise<ClassSessionException> {
    assertPlainObject(input, 'Dữ liệu tạo buổi học bù không hợp lệ.');

    const targetExceptionId = requireValidId(
      input.makeupForExceptionId,
      'Mã buổi học đã hủy (makeupForExceptionId) không hợp lệ.'
    );
    const date = typeof input.date === 'string' ? input.date.trim() : '';
    if (!isValidISODate(date)) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        `Ngày học bù "${date}" không đúng định dạng YYYY-MM-DD.`
      );
    }

    const startTime =
      typeof input.startTime === 'string' ? input.startTime.trim() : '';
    const endTime =
      typeof input.endTime === 'string' ? input.endTime.trim() : '';
    const roomOverride = normalizeOptionalString(input.roomOverride);
    const buildingOverride = normalizeOptionalString(input.buildingOverride);
    const notes = normalizeOptionalString(input.notes);
    const now = new Date().toISOString();

    return runAtomicAcademicTransaction<ClassSessionException>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readwrite',
      (stores, _tx, setResult, fail) => {
        const targetReq = stores[STORE_CLASS_EXCEPTIONS].get(targetExceptionId);
        targetReq.onerror = () =>
          fail(
            new AcademicServiceError(
              'TRANSACTION_FAILED',
              'Không thể đọc thông tin buổi học đã hủy.',
              { causeError: targetReq.error }
            )
          );

        targetReq.onsuccess = () => {
          if (!targetReq.result) {
            fail(
              new AcademicServiceError(
                'NOT_FOUND',
                `Không tìm thấy buổi học đã hủy "${targetExceptionId}".`
              )
            );
            return;
          }

          const targetExc = normalizeClassSessionExceptionRecord(
            targetReq.result as ClassSessionException
          );

          if (
            targetExc.exceptionType !== 'cancelled' ||
            targetExc.status !== 'cancelled'
          ) {
            fail(
              new AcademicServiceError(
                'RELATION_VIOLATION',
                'Chỉ có thể tạo buổi học bù cho một buổi học đã bị hủy.'
              )
            );
            return;
          }

          let loadedSemester: Semester | null | undefined = undefined;
          let loadedSubject: Subject | null | undefined = undefined;
          let loadedRule: ClassScheduleRule | null | undefined = targetExc.ruleId
            ? undefined
            : null;
          let existingMakeups: ClassSessionException[] | null = null;

          const maybePersist = () => {
            if (
              loadedSemester === undefined ||
              loadedSubject === undefined ||
              loadedRule === undefined ||
              existingMakeups === null
            ) {
              return;
            }

            if (!loadedSemester) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy học kỳ "${targetExc.semesterId}" của buổi đã hủy.`
                )
              );
              return;
            }

            if (!loadedSubject) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy môn học "${targetExc.subjectId}" của buổi đã hủy.`
                )
              );
              return;
            }

            if (targetExc.ruleId && !loadedRule) {
              fail(
                new AcademicServiceError(
                  'NOT_FOUND',
                  `Không tìm thấy quy tắc lịch học "${targetExc.ruleId}" của buổi đã hủy.`
                )
              );
              return;
            }

            if (existingMakeups.length > 0) {
              fail(
                new AcademicServiceError(
                  'RELATION_VIOLATION',
                  'Buổi học bị hủy này đã có buổi học bù liên kết; mỗi buổi bị hủy chỉ được có tối đa một buổi học bù.'
                )
              );
              return;
            }

            const newMakeup: ClassSessionException = {
              id: generateUniqueId(),
              ...(targetExc.ruleId ? { ruleId: targetExc.ruleId } : {}),
              subjectId: targetExc.subjectId,
              semesterId: targetExc.semesterId,
              originalDate: '',
              date,
              startTime,
              endTime,
              ...(roomOverride !== undefined ? { roomOverride } : {}),
              ...(buildingOverride !== undefined ? { buildingOverride } : {}),
              ...(input.sessionType !== undefined
                ? { sessionType: input.sessionType }
                : {}),
              status: 'makeup',
              exceptionType: 'makeup',
              makeupForExceptionId: targetExc.id,
              ...(notes !== undefined ? { notes } : {}),
              createdAt: now,
              updatedAt: now,
            };

            const validation = validateClassSessionException(newMakeup, {
              semestersById: new Map([[loadedSemester.id, loadedSemester]]),
              subjectsById: new Map([[loadedSubject.id, loadedSubject]]),
              ...(loadedRule
                ? { rulesById: new Map([[loadedRule.id, loadedRule]]) }
                : {}),
              exceptionsById: new Map([[targetExc.id, targetExc]]),
              allExceptionsById: new Map([[targetExc.id, targetExc]]),
              existingExceptions: existingMakeups,
            });

            if (!validation.valid) {
              const isRelation = validation.issues.some(
                (i) =>
                  i.code.includes('MISMATCH') ||
                  i.code.includes('DUPLICATE') ||
                  i.code.includes('MAKEUP_TARGET')
              );
              fail(
                new AcademicServiceError(
                  isRelation ? 'RELATION_VIOLATION' : 'VALIDATION_ERROR',
                  validation.issues[0].message,
                  { issues: validation.issues }
                )
              );
              return;
            }

            const addReq = stores[STORE_CLASS_EXCEPTIONS].add(newMakeup);
            addReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể lưu buổi học bù.',
                  { causeError: addReq.error }
                )
              );
            addReq.onsuccess = () => setResult(newMakeup);
          };

          const semReq = stores[STORE_SEMESTERS].get(targetExc.semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            loadedSemester = semReq.result
              ? normalizeSemesterRecord(semReq.result as Semester)
              : null;
            maybePersist();
          };

          const subjReq = stores[STORE_SUBJECTS].get(targetExc.subjectId);
          subjReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin môn học.',
                { causeError: subjReq.error }
              )
            );
          subjReq.onsuccess = () => {
            loadedSubject = subjReq.result
              ? normalizeSubjectRecord(subjReq.result as Subject)
              : null;
            maybePersist();
          };

          if (targetExc.ruleId) {
            const ruleReq = stores[STORE_CLASS_SCHEDULES].get(targetExc.ruleId);
            ruleReq.onerror = () =>
              fail(
                new AcademicServiceError(
                  'TRANSACTION_FAILED',
                  'Không thể đọc quy tắc lịch học liên kết.',
                  { causeError: ruleReq.error }
                )
              );
            ruleReq.onsuccess = () => {
              loadedRule = ruleReq.result
                ? normalizeClassScheduleRuleRecord(
                    ruleReq.result as ClassScheduleRule
                  )
                : null;
              maybePersist();
            };
          }

          readByIndex<ClassSessionException>(
            stores[STORE_CLASS_EXCEPTIONS],
            'makeupForExceptionId',
            targetExc.id,
            (items) => {
              existingMakeups = items.map(normalizeClassSessionExceptionRecord);
              maybePersist();
            },
            fail
          );
        };
      }
    );
  },

  // ==========================================================================
  // E. Tổng hợp lịch học đã chiếu (Projected Timetable)
  // ==========================================================================

  async getProjectedClassSessions(
    startDate: string,
    endDate: string,
    options: GetProjectedClassSessionsOptions = {}
  ): Promise<ProjectedClassSession[]> {
    const rangeValidation = validateDateRange(startDate, endDate);
    if (!rangeValidation.valid) {
      throw new AcademicServiceError(
        'VALIDATION_ERROR',
        rangeValidation.issues[0].message,
        { issues: rangeValidation.issues }
      );
    }

    const {
      semesterId: rawSemesterId,
      subjectId: rawSubjectId,
      includeArchivedSemesters = true,
      strict = true,
    } = options;
    const semesterId = normalizeOptionalString(rawSemesterId);
    const subjectId = normalizeOptionalString(rawSubjectId);

    interface LoadedProjectionData {
      semesters: Semester[];
      subjects: Subject[];
      rules: ClassScheduleRule[];
      exceptions: ClassSessionException[];
    }

    const loaded = await runAtomicAcademicTransaction<LoadedProjectionData>(
      [
        STORE_SEMESTERS,
        STORE_SUBJECTS,
        STORE_CLASS_SCHEDULES,
        STORE_CLASS_EXCEPTIONS,
      ],
      'readonly',
      (stores, _tx, setResult, fail) => {
        const loadSchedulesAndNeededSubjects = (
          targetSemesters: Semester[]
        ) => {
          if (targetSemesters.length === 0) {
            setResult({
              semesters: [],
              subjects: [],
              rules: [],
              exceptions: [],
            });
            return;
          }

          let pendingSemesters = targetSemesters.length;
          const collectedRules: ClassScheduleRule[] = [];
          const collectedExceptions: ClassSessionException[] = [];
          const subjectsById = new Map<string, Subject>();
          let requestedTargetSubject = false;

          const finalizeSubjectsAndResult = () => {
            const filteredRules = subjectId
              ? collectedRules.filter((r) => r.subjectId === subjectId)
              : collectedRules;
            const filteredExceptions = subjectId
              ? collectedExceptions.filter((e) => e.subjectId === subjectId)
              : collectedExceptions;

            const referencedSubjectIds = new Set<string>();
            for (const r of filteredRules) {
              referencedSubjectIds.add(r.subjectId);
            }
            for (const e of filteredExceptions) {
              referencedSubjectIds.add(e.subjectId);
            }

            if (subjectId) {
              if (subjectsById.has(subjectId) || requestedTargetSubject) {
                setResult({
                  semesters: targetSemesters,
                  subjects: Array.from(subjectsById.values()),
                  rules: filteredRules,
                  exceptions: filteredExceptions,
                });
                return;
              }
              requestedTargetSubject = true;
              const singleSubjReq = stores[STORE_SUBJECTS].get(subjectId);
              singleSubjReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể đọc thông tin môn học.',
                    { causeError: singleSubjReq.error }
                  )
                );
              singleSubjReq.onsuccess = () => {
                if (singleSubjReq.result) {
                  const s = normalizeSubjectRecord(
                    singleSubjReq.result as Subject
                  );
                  subjectsById.set(s.id, s);
                }
                setResult({
                  semesters: targetSemesters,
                  subjects: Array.from(subjectsById.values()),
                  rules: filteredRules,
                  exceptions: filteredExceptions,
                });
              };
              return;
            }

            const missingSubjectIds = Array.from(referencedSubjectIds).filter(
              (id) => !subjectsById.has(id)
            );
            if (missingSubjectIds.length === 0) {
              setResult({
                semesters: targetSemesters,
                subjects: Array.from(subjectsById.values()),
                rules: filteredRules,
                exceptions: filteredExceptions,
              });
              return;
            }

            let pendingMissing = missingSubjectIds.length;
            for (const missingId of missingSubjectIds) {
              const sReq = stores[STORE_SUBJECTS].get(missingId);
              sReq.onerror = () =>
                fail(
                  new AcademicServiceError(
                    'TRANSACTION_FAILED',
                    'Không thể đọc môn học liên kết với lịch học.',
                    { causeError: sReq.error }
                  )
                );
              sReq.onsuccess = () => {
                if (sReq.result) {
                  const s = normalizeSubjectRecord(sReq.result as Subject);
                  subjectsById.set(s.id, s);
                }
                pendingMissing -= 1;
                if (pendingMissing === 0) {
                  setResult({
                    semesters: targetSemesters,
                    subjects: Array.from(subjectsById.values()),
                    rules: filteredRules,
                    exceptions: filteredExceptions,
                  });
                }
              };
            }
          };

          for (const sem of targetSemesters) {
            let semRules: ClassScheduleRule[] | null = null;
            let semExceptions: ClassSessionException[] | null = null;
            let semSubjectsDone = Boolean(subjectId);

            const onSemesterDone = () => {
              if (
                semRules === null ||
                semExceptions === null ||
                !semSubjectsDone
              ) {
                return;
              }

              const referencedRuleIds = new Set<string>();
              for (const exc of semExceptions) {
                if (exc.ruleId) {
                  referencedRuleIds.add(exc.ruleId);
                }
              }

              const relevantRules = semRules.filter(
                (r) =>
                  (r.effectiveFrom <= endDate && r.effectiveTo >= startDate) ||
                  referencedRuleIds.has(r.id)
              );

              collectedRules.push(...relevantRules);
              collectedExceptions.push(...semExceptions);
              pendingSemesters -= 1;

              if (pendingSemesters === 0) {
                finalizeSubjectsAndResult();
              }
            };

            readByIndex<ClassScheduleRule>(
              stores[STORE_CLASS_SCHEDULES],
              'semesterId',
              sem.id,
              (items) => {
                semRules = items.map(normalizeClassScheduleRuleRecord);
                onSemesterDone();
              },
              fail
            );

            readByIndex<ClassSessionException>(
              stores[STORE_CLASS_EXCEPTIONS],
              'semesterId',
              sem.id,
              (items) => {
                semExceptions = items.map(normalizeClassSessionExceptionRecord);
                onSemesterDone();
              },
              fail
            );

            if (!subjectId) {
              readByIndex<Subject>(
                stores[STORE_SUBJECTS],
                'semesterId',
                sem.id,
                (items) => {
                  for (const item of items) {
                    const s = normalizeSubjectRecord(item);
                    subjectsById.set(s.id, s);
                  }
                  semSubjectsDone = true;
                  onSemesterDone();
                },
                fail
              );
            }
          }
        };

        if (semesterId) {
          const semReq = stores[STORE_SEMESTERS].get(semesterId);
          semReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc thông tin học kỳ.',
                { causeError: semReq.error }
              )
            );
          semReq.onsuccess = () => {
            if (!semReq.result) {
              loadSchedulesAndNeededSubjects([]);
              return;
            }
            const sem = normalizeSemesterRecord(semReq.result as Semester);
            const overlaps =
              sem.startDate <= endDate && sem.endDate >= startDate;
            const statusAllowed =
              includeArchivedSemesters || sem.status !== 'archived';
            loadSchedulesAndNeededSubjects(
              overlaps && statusAllowed ? [sem] : []
            );
          };
        } else {
          const semAllReq = stores[STORE_SEMESTERS].getAll();
          semAllReq.onerror = () =>
            fail(
              new AcademicServiceError(
                'TRANSACTION_FAILED',
                'Không thể đọc danh sách học kỳ.',
                { causeError: semAllReq.error }
              )
            );
          semAllReq.onsuccess = () => {
            const all = ((semAllReq.result as Semester[]) ?? []).map(
              normalizeSemesterRecord
            );
            const targetSemesters = all.filter(
              (sem) =>
                sem.startDate <= endDate &&
                sem.endDate >= startDate &&
                (includeArchivedSemesters || sem.status !== 'archived')
            );
            loadSchedulesAndNeededSubjects(targetSemesters);
          };
        }
      }
    );

    if (loaded.semesters.length === 0) {
      return [];
    }

    try {
      return projectClassSessionsInRange(
        startDate,
        endDate,
        loaded.rules,
        loaded.exceptions,
        loaded.subjects,
        loaded.semesters,
        { strict }
      );
    } catch (error) {
      throw normalizeAcademicError(error);
    }
  },

  async detectProjectedConflictsInRange(
    startDate: string,
    endDate: string,
    options: GetProjectedClassSessionsOptions = {}
  ): Promise<ClassSessionConflictReport> {
    const sessions = await this.getProjectedClassSessions(
      startDate,
      endDate,
      options
    );
    return detectClassSessionConflicts(sessions);
  },
};
