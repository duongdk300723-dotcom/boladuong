import { CreateGoalInput, Goal, UpdateGoalInput } from '../types/goal';
import { COLOR_SWATCHES } from '../types/task';
import { generateUniqueId, getTodayISO } from '../utils/dateTime';
import { LocalDatabaseError, runTransaction, STORE_GOALS } from './db';

function normalizeGoalRecord(raw: Goal): Goal {
  return {
    id: raw.id,
    title: raw.title ?? '',
    description: raw.description ?? '',
    startDate: raw.startDate ?? getTodayISO(),
    deadline: raw.deadline ?? '',
    priority: raw.priority ?? 'medium',
    color: raw.color || COLOR_SWATCHES[4],
    linkedTaskIds: Array.isArray(raw.linkedTaskIds)
      ? Array.from(new Set(raw.linkedTaskIds))
      : [],
    milestones: Array.isArray(raw.milestones)
      ? raw.milestones.map((m) => ({
          id: m.id || generateUniqueId(),
          title: m.title ?? '',
          targetDate: m.targetDate ?? '',
          completed: Boolean(m.completed),
        }))
      : [],
    isCompleted: Boolean(raw.isCompleted),
    completedAt: raw.completedAt ?? null,
    createdAt: raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export const goalService = {
  async getAllGoals(): Promise<Goal[]> {
    const records = await runTransaction<Goal[]>(STORE_GOALS, 'readonly', (store) =>
      store.getAll()
    );
    return (records ?? []).map(normalizeGoalRecord);
  },

  async createGoal(input: CreateGoalInput): Promise<Goal> {
    const trimmedTitle = input.title.trim();
    if (!trimmedTitle) {
      throw new LocalDatabaseError('Tên mục tiêu không được để trống.');
    }

    const now = new Date().toISOString();
    const newGoal: Goal = {
      id: generateUniqueId(),
      title: trimmedTitle,
      description: input.description?.trim() ?? '',
      startDate: input.startDate || getTodayISO(),
      deadline: input.deadline ?? '',
      priority: input.priority ?? 'medium',
      color: input.color || COLOR_SWATCHES[4],
      linkedTaskIds: Array.from(new Set(input.linkedTaskIds ?? [])),
      milestones: (input.milestones ?? []).map((m) => ({
        ...m,
        id: m.id || generateUniqueId(),
        title: m.title.trim(),
      })),
      isCompleted: false,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await runTransaction(STORE_GOALS, 'readwrite', (store) => store.add(newGoal));
    return newGoal;
  },

  async updateGoal(id: string, patch: UpdateGoalInput): Promise<Goal> {
    const existing = await runTransaction<Goal | undefined>(
      STORE_GOALS,
      'readonly',
      (store) => store.get(id)
    );

    if (!existing) {
      throw new LocalDatabaseError('Không tìm thấy mục tiêu cần cập nhật.');
    }

    const prev = normalizeGoalRecord(existing);
    const now = new Date().toISOString();
    const nextIsCompleted =
      patch.isCompleted !== undefined ? patch.isCompleted : prev.isCompleted;

    let nextCompletedAt = prev.completedAt;
    if (patch.isCompleted !== undefined) {
      nextCompletedAt = patch.isCompleted
        ? prev.completedAt ?? now
        : null;
    }

    const updated: Goal = {
      ...prev,
      ...patch,
      title:
        patch.title !== undefined
          ? patch.title.trim() || prev.title
          : prev.title,
      linkedTaskIds:
        patch.linkedTaskIds !== undefined
          ? Array.from(new Set(patch.linkedTaskIds))
          : prev.linkedTaskIds,
      milestones:
        patch.milestones !== undefined ? patch.milestones : prev.milestones,
      isCompleted: nextIsCompleted,
      completedAt:
        patch.completedAt !== undefined ? patch.completedAt : nextCompletedAt,
      updatedAt: now,
    };

    await runTransaction(STORE_GOALS, 'readwrite', (store) => store.put(updated));
    return updated;
  },

  async deleteGoal(id: string): Promise<void> {
    await runTransaction(STORE_GOALS, 'readwrite', (store) => store.delete(id));
  },
};
