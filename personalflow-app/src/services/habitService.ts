import { CreateHabitInput, Habit, UpdateHabitInput } from '../types/habit';
import { COLOR_SWATCHES } from '../types/task';
import { generateUniqueId, getTodayISO } from '../utils/dateTime';
import { LocalDatabaseError, runTransaction, STORE_HABITS } from './db';

function normalizeHabitRecord(raw: Habit): Habit {
  const cleanLogs: Record<string, number> = {};
  if (raw.logs && typeof raw.logs === 'object') {
    for (const [k, v] of Object.entries(raw.logs)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        cleanLogs[k] = Math.floor(v);
      }
    }
  }

  return {
    id: raw.id,
    name: raw.name ?? '',
    description: raw.description ?? '',
    startDate: raw.startDate ?? getTodayISO(),
    frequency: raw.frequency === 'weekdays' ? 'weekdays' : 'daily',
    weekdays: Array.isArray(raw.weekdays) ? Array.from(new Set(raw.weekdays)) : [],
    restWeekdays: Array.isArray(raw.restWeekdays)
      ? Array.from(new Set(raw.restWeekdays))
      : [],
    targetCount:
      typeof raw.targetCount === 'number' && raw.targetCount >= 1
        ? Math.floor(raw.targetCount)
        : 1,
    reminderTime: raw.reminderTime ?? '',
    color: raw.color || COLOR_SWATCHES[3],
    logs: cleanLogs,
    restDates: Array.isArray(raw.restDates)
      ? Array.from(new Set(raw.restDates))
      : [],
    createdAt: raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export const habitService = {
  async getAllHabits(): Promise<Habit[]> {
    const records = await runTransaction<Habit[]>(
      STORE_HABITS,
      'readonly',
      (store) => store.getAll()
    );
    return (records ?? []).map(normalizeHabitRecord);
  },

  async createHabit(input: CreateHabitInput): Promise<Habit> {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new LocalDatabaseError('Tên thói quen không được để trống.');
    }

    const now = new Date().toISOString();
    const frequency = input.frequency === 'weekdays' ? 'weekdays' : 'daily';
    const weekdays =
      frequency === 'weekdays'
        ? Array.from(
            new Set(
              input.weekdays && input.weekdays.length > 0
                ? input.weekdays
                : [1, 2, 3, 4, 5]
            )
          )
        : [];
    const restWeekdays =
      frequency === 'daily' ? Array.from(new Set(input.restWeekdays ?? [])) : [];

    const newHabit: Habit = {
      id: generateUniqueId(),
      name: trimmedName,
      description: input.description?.trim() ?? '',
      startDate: input.startDate || getTodayISO(),
      frequency,
      weekdays,
      restWeekdays,
      targetCount: Math.max(1, Math.floor(input.targetCount ?? 1)),
      reminderTime: input.reminderTime ?? '',
      color: input.color || COLOR_SWATCHES[3],
      logs: {},
      restDates: [],
      createdAt: now,
      updatedAt: now,
    };

    await runTransaction(STORE_HABITS, 'readwrite', (store) => store.add(newHabit));
    return newHabit;
  },

  async updateHabit(id: string, patch: UpdateHabitInput): Promise<Habit> {
    const existing = await runTransaction<Habit | undefined>(
      STORE_HABITS,
      'readonly',
      (store) => store.get(id)
    );

    if (!existing) {
      throw new LocalDatabaseError('Không tìm thấy thói quen cần cập nhật.');
    }

    const prev = normalizeHabitRecord(existing);
    const now = new Date().toISOString();

    const updated: Habit = {
      ...prev,
      ...patch,
      name:
        patch.name !== undefined
          ? patch.name.trim() || prev.name
          : prev.name,
      targetCount:
        patch.targetCount !== undefined
          ? Math.max(1, Math.floor(patch.targetCount))
          : prev.targetCount,
      weekdays:
        patch.weekdays !== undefined
          ? Array.from(new Set(patch.weekdays))
          : prev.weekdays,
      restWeekdays:
        patch.restWeekdays !== undefined
          ? Array.from(new Set(patch.restWeekdays))
          : prev.restWeekdays,
      restDates:
        patch.restDates !== undefined
          ? Array.from(new Set(patch.restDates))
          : prev.restDates,
      logs: patch.logs !== undefined ? { ...patch.logs } : prev.logs,
      updatedAt: now,
    };

    await runTransaction(STORE_HABITS, 'readwrite', (store) => store.put(updated));
    return updated;
  },

  async setHabitLogCount(
    habit: Habit,
    dateISO: string,
    nextCount: number
  ): Promise<Habit> {
    const nextLogs = { ...habit.logs };
    if (nextCount <= 0) {
      delete nextLogs[dateISO];
    } else {
      nextLogs[dateISO] = Math.floor(nextCount);
    }

    // If marking progress on a date previously tagged as rest day, clear the rest tag
    const nextRestDates =
      nextCount > 0
        ? habit.restDates.filter((d) => d !== dateISO)
        : habit.restDates;

    return this.updateHabit(habit.id, {
      logs: nextLogs,
      restDates: nextRestDates,
    });
  },

  async toggleHabitRestDate(habit: Habit, dateISO: string): Promise<Habit> {
    const isCurrentlyRest = habit.restDates.includes(dateISO);
    const nextRestDates = isCurrentlyRest
      ? habit.restDates.filter((d) => d !== dateISO)
      : [...habit.restDates, dateISO];

    const nextLogs = { ...habit.logs };
    if (!isCurrentlyRest) {
      delete nextLogs[dateISO];
    }

    return this.updateHabit(habit.id, {
      restDates: nextRestDates,
      logs: nextLogs,
    });
  },

  async deleteHabit(id: string): Promise<void> {
    await runTransaction(STORE_HABITS, 'readwrite', (store) => store.delete(id));
  },
};
