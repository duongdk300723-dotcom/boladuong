import { ACADEMIC_TASK_TYPE_LABELS, AcademicTaskType } from '../types/academic';
import {
  CreateTaskInput,
  DEFAULT_RECURRENCE,
  DEFAULT_REMINDER,
  Task,
  TaskReminder,
  UpdateTaskInput,
} from '../types/task';
import {
  generateUniqueId,
  getNextRecurrenceDate,
  getTodayISO,
} from '../utils/dateTime';
import { computeReminderDateTimeFromPreset } from '../utils/reminders';
import {
  LocalDatabaseError,
  runTransaction,
  runWriteBatch,
  STORE_TASKS,
} from './db';

function normalizeOptionalId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeAcademicTaskType(
  value: unknown
): AcademicTaskType | undefined {
  if (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ACADEMIC_TASK_TYPE_LABELS, value)
  ) {
    return value as AcademicTaskType;
  }
  return undefined;
}

function normalizeTaskRecord(raw: Task): Task {
  const recurrence = raw.recurrence
    ? {
        frequency: raw.recurrence.frequency ?? 'none',
        weekdays: Array.isArray(raw.recurrence.weekdays)
          ? raw.recurrence.weekdays
          : [],
        endDate: raw.recurrence.endDate ?? '',
      }
    : { ...DEFAULT_RECURRENCE };

  const reminder: TaskReminder = raw.reminder
    ? {
        enabled: Boolean(raw.reminder.enabled),
        preset: raw.reminder.preset ?? 'custom',
        date: raw.reminder.date ?? '',
        time: raw.reminder.time ?? '',
      }
    : { ...DEFAULT_REMINDER };

  const semesterId = normalizeOptionalId(raw.semesterId);
  const subjectId = normalizeOptionalId(raw.subjectId);
  const academicType = normalizeAcademicTaskType(raw.academicType);

  return {
    id: raw.id,
    title: raw.title ?? '',
    description: raw.description ?? '',
    dueDate: raw.dueDate ?? '',
    deadline: raw.deadline ?? '',
    startTime: raw.startTime ?? '',
    endTime: raw.endTime ?? '',
    category: raw.category ?? '',
    color: raw.color ?? '',
    priority: raw.priority ?? 'medium',
    status: raw.status ?? 'todo',
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    notes: raw.notes ?? '',
    reminder,
    recurrence,
    seriesId: raw.seriesId,
    goalId: raw.goalId,
    ...(semesterId !== undefined ? { semesterId } : {}),
    ...(subjectId !== undefined ? { subjectId } : {}),
    ...(academicType !== undefined ? { academicType } : {}),
    createdAt: raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
    completedAt: raw.completedAt ?? null,
  };
}

export const taskService = {
  async getAllTasks(): Promise<Task[]> {
    const records = await runTransaction<Task[]>(STORE_TASKS, 'readonly', (store) =>
      store.getAll()
    );
    return (records ?? []).map(normalizeTaskRecord);
  },

  async createTask(input: CreateTaskInput): Promise<Task> {
    const trimmedTitle = input.title.trim();
    if (!trimmedTitle) {
      throw new LocalDatabaseError('Tên công việc không được để trống.');
    }

    const now = new Date().toISOString();
    const status = input.status ?? 'todo';
    const id = generateUniqueId();
    const recurrence = input.recurrence
      ? {
          frequency: input.recurrence.frequency,
          weekdays: [...input.recurrence.weekdays],
          endDate: input.recurrence.endDate,
        }
      : { ...DEFAULT_RECURRENCE };

    const semesterId = normalizeOptionalId(input.semesterId);
    const subjectId = normalizeOptionalId(input.subjectId);
    const academicType = normalizeAcademicTaskType(input.academicType);

    const newTask: Task = {
      id,
      title: trimmedTitle,
      description: input.description?.trim() ?? '',
      dueDate: input.dueDate ?? '',
      deadline: input.deadline ?? '',
      startTime: input.startTime ?? '',
      endTime: input.endTime ?? '',
      category: input.category ?? 'work',
      color: input.color ?? '',
      priority: input.priority ?? 'medium',
      status,
      checklist: input.checklist ?? [],
      notes: input.notes?.trim() ?? '',
      reminder: input.reminder
        ? {
            ...input.reminder,
            preset: input.reminder.preset ?? 'custom',
          }
        : { ...DEFAULT_REMINDER },
      recurrence,
      seriesId:
        input.seriesId ??
        (recurrence.frequency !== 'none' ? id : undefined),
      goalId: input.goalId,
      ...(semesterId !== undefined ? { semesterId } : {}),
      ...(subjectId !== undefined ? { subjectId } : {}),
      ...(academicType !== undefined ? { academicType } : {}),
      createdAt: now,
      updatedAt: now,
      completedAt: status === 'completed' ? now : null,
    };

    await runTransaction(STORE_TASKS, 'readwrite', (store) => store.add(newTask));
    return newTask;
  },

  async updateTask(id: string, patch: UpdateTaskInput): Promise<Task> {
    const existing = await runTransaction<Task | undefined>(
      STORE_TASKS,
      'readonly',
      (store) => store.get(id)
    );

    if (!existing) {
      throw new LocalDatabaseError('Không tìm thấy công việc cần cập nhật.');
    }

    const normalizedExisting = normalizeTaskRecord(existing);
    const now = new Date().toISOString();
    const nextStatus = patch.status ?? normalizedExisting.status;

    let nextCompletedAt = normalizedExisting.completedAt;
    if (patch.status !== undefined) {
      if (patch.status === 'completed' && normalizedExisting.status !== 'completed') {
        nextCompletedAt = now;
      } else if (patch.status !== 'completed') {
        nextCompletedAt = null;
      }
    }

    const nextRecurrence = patch.recurrence ?? normalizedExisting.recurrence;
    const nextSeriesId =
      patch.seriesId !== undefined
        ? patch.seriesId
        : nextRecurrence.frequency !== 'none'
        ? normalizedExisting.seriesId ?? normalizedExisting.id
        : undefined;

    const nextSemesterId =
      'semesterId' in patch
        ? normalizeOptionalId(patch.semesterId)
        : normalizedExisting.semesterId;
    const nextSubjectId =
      'subjectId' in patch
        ? normalizeOptionalId(patch.subjectId)
        : normalizedExisting.subjectId;
    const nextAcademicType =
      'academicType' in patch
        ? normalizeAcademicTaskType(patch.academicType)
        : normalizedExisting.academicType;

    const updated: Task = {
      ...normalizedExisting,
      ...patch,
      title:
        patch.title !== undefined
          ? patch.title.trim() || normalizedExisting.title
          : normalizedExisting.title,
      recurrence: nextRecurrence,
      seriesId: nextSeriesId,
      status: nextStatus,
      completedAt:
        patch.completedAt !== undefined ? patch.completedAt : nextCompletedAt,
      updatedAt: now,
    };

    if (nextSemesterId !== undefined) {
      updated.semesterId = nextSemesterId;
    } else {
      delete updated.semesterId;
    }

    if (nextSubjectId !== undefined) {
      updated.subjectId = nextSubjectId;
    } else {
      delete updated.subjectId;
    }

    if (nextAcademicType !== undefined) {
      updated.academicType = nextAcademicType;
    } else {
      delete updated.academicType;
    }

    await runTransaction(STORE_TASKS, 'readwrite', (store) => store.put(updated));
    return updated;
  },

  async toggleTaskCompletion(
    task: Task
  ): Promise<{ updatedTask: Task; nextOccurrence: Task | null }> {
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
    const updatedTask = await this.updateTask(task.id, { status: nextStatus });

    if (
      nextStatus !== 'completed' ||
      !updatedTask.recurrence ||
      updatedTask.recurrence.frequency === 'none'
    ) {
      return { updatedTask, nextOccurrence: null };
    }

    const baseDate = updatedTask.dueDate || getTodayISO();
    const nextDate = getNextRecurrenceDate(baseDate, updatedTask.recurrence);
    if (!nextDate) {
      return { updatedTask, nextOccurrence: null };
    }

    const seriesKey = updatedTask.seriesId || updatedTask.id;
    const allTasks = await this.getAllTasks();
    const alreadyExists = allTasks.some(
      (item) =>
        item.id !== updatedTask.id &&
        (item.seriesId === seriesKey || item.id === seriesKey) &&
        item.dueDate === nextDate
    );

    if (alreadyExists) {
      return { updatedTask, nextOccurrence: null };
    }

    const reminderPreset = updatedTask.reminder.preset ?? 'custom';
    let nextReminder: TaskReminder;

    if (updatedTask.reminder.enabled) {
      let nextReminderDate = updatedTask.reminder.date ? nextDate : '';
      let nextReminderTime = updatedTask.reminder.time;

      if (reminderPreset !== 'custom') {
        const computed = computeReminderDateTimeFromPreset(
          reminderPreset,
          nextDate,
          updatedTask.startTime,
          ''
        );
        if (!computed.needsStartTime && computed.date && computed.time) {
          nextReminderDate = computed.date;
          nextReminderTime = computed.time;
        }
      }

      nextReminder = {
        enabled: true,
        preset: reminderPreset,
        date: nextReminderDate,
        time: nextReminderTime,
      };
    } else {
      nextReminder = {
        ...DEFAULT_REMINDER,
        preset: reminderPreset,
      };
    }

    const nextOccurrence = await this.createTask({
      title: updatedTask.title,
      description: updatedTask.description,
      dueDate: nextDate,
      deadline: '',
      startTime: updatedTask.startTime,
      endTime: updatedTask.endTime,
      category: updatedTask.category,
      color: updatedTask.color,
      priority: updatedTask.priority,
      status: 'todo',
      checklist: updatedTask.checklist.map((item) => ({
        ...item,
        id: generateUniqueId(),
        completed: false,
      })),
      notes: updatedTask.notes,
      reminder: nextReminder,
      recurrence: { ...updatedTask.recurrence },
      seriesId: seriesKey,
      goalId: updatedTask.goalId,
      semesterId: updatedTask.semesterId,
      subjectId: updatedTask.subjectId,
      academicType: updatedTask.academicType,
    });

    return { updatedTask, nextOccurrence };
  },

  async deleteTask(id: string): Promise<void> {
    await runTransaction(STORE_TASKS, 'readwrite', (store) => store.delete(id));
  },

  async restoreTask(task: Task): Promise<Task> {
    const restored = normalizeTaskRecord(task);
    await runTransaction(STORE_TASKS, 'readwrite', (store) => store.put(restored));
    return restored;
  },

  async clearAllTasks(): Promise<void> {
    await runTransaction(STORE_TASKS, 'readwrite', (store) => store.clear());
  },

  async importTasks(tasks: Task[]): Promise<number> {
    const sanitized = tasks
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .map((item) =>
        normalizeTaskRecord({
          ...item,
          id: item.id || generateUniqueId(),
        })
      );

    await runWriteBatch(STORE_TASKS, (store) => {
      for (const task of sanitized) {
        store.put(task);
      }
    });

    return sanitized.length;
  },
};
