import { Goal, GoalStatus } from '../types/goal';
import { Task } from '../types/task';
import { getTodayISO, isTaskOverdue, parseLocalDateISO } from './dateTime';

export interface ComputedGoalMetrics {
  linkedTasks: Task[];
  totalTasks: number;
  completedTasks: number;
  remainingTasks: number;
  completedMilestones: number;
  totalMilestones: number;
  progressPercent: number;
  daysRemaining: number | null;
  timeRemainingLabel: string;
  status: GoalStatus;
  behindReason: string | null;
}

export function diffLocalDays(fromISO: string, toISO: string): number | null {
  const fromDate = parseLocalDateISO(fromISO);
  const toDate = parseLocalDateISO(toISO);
  if (!fromDate || !toDate) return null;
  const msPerDay = 24 * 60 * 60 * 1000;
  const utcFrom = Date.UTC(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  );
  const utcTo = Date.UTC(
    toDate.getFullYear(),
    toDate.getMonth(),
    toDate.getDate()
  );
  return Math.round((utcTo - utcFrom) / msPerDay);
}

export function getGoalLinkedTasks(goal: Goal, allTasks: Task[]): Task[] {
  const idSet = new Set(goal.linkedTaskIds);
  return allTasks.filter((t) => idSet.has(t.id) || t.goalId === goal.id);
}

export function computeGoalMetrics(
  goal: Goal,
  allTasks: Task[],
  todayISO: string = getTodayISO()
): ComputedGoalMetrics {
  const linkedTasks = getGoalLinkedTasks(goal, allTasks);
  const totalTasks = linkedTasks.length;
  const completedTasks = linkedTasks.filter(
    (t) => t.status === 'completed'
  ).length;
  const remainingTasks = totalTasks - completedTasks;

  const totalMilestones = goal.milestones.length;
  const completedMilestones = goal.milestones.filter((m) => m.completed).length;

  // Progress strictly derived from real completed tasks (or milestones only if no tasks attached yet)
  let progressPercent = 0;
  if (goal.isCompleted) {
    progressPercent = 100;
  } else if (totalTasks > 0) {
    progressPercent = Math.round((completedTasks / totalTasks) * 100);
  } else if (totalMilestones > 0) {
    progressPercent = Math.round((completedMilestones / totalMilestones) * 100);
  }

  const daysRemaining = goal.deadline
    ? diffLocalDays(todayISO, goal.deadline)
    : null;

  let timeRemainingLabel = 'Không có deadline';
  if (goal.isCompleted || (totalTasks > 0 && remainingTasks === 0)) {
    timeRemainingLabel = goal.deadline
      ? daysRemaining !== null && daysRemaining < 0
        ? 'Đã hoàn thành'
        : daysRemaining === 0
        ? 'Hoàn thành đúng hạn'
        : `Hoàn thành (${daysRemaining} ngày trước hạn)`
      : 'Đã hoàn thành';
  } else if (daysRemaining !== null) {
    if (daysRemaining < 0) {
      timeRemainingLabel = `Quá hạn ${Math.abs(daysRemaining)} ngày`;
    } else if (daysRemaining === 0) {
      timeRemainingLabel = 'Hạn hôm nay';
    } else if (daysRemaining === 1) {
      timeRemainingLabel = 'Còn 1 ngày';
    } else {
      timeRemainingLabel = `Còn ${daysRemaining} ngày`;
    }
  }

  // Deterministic status calculation
  const effectiveDone =
    goal.isCompleted || (totalTasks > 0 && completedTasks === totalTasks);

  let status: GoalStatus = 'in_progress';
  let behindReason: string | null = null;

  if (effectiveDone) {
    status = 'completed';
  } else if (daysRemaining !== null && daysRemaining < 0) {
    status = 'behind';
    behindReason = `Đã quá deadline ${Math.abs(daysRemaining)} ngày`;
  } else {
    const hasOverdueTask = linkedTasks.some((t) =>
      isTaskOverdue(t, todayISO)
    );
    if (hasOverdueTask) {
      status = 'behind';
      behindReason = 'Có công việc gắn kèm đang quá hạn';
    } else if (
      goal.startDate &&
      goal.deadline &&
      goal.startDate < goal.deadline &&
      todayISO >= goal.startDate
    ) {
      const totalSpan = diffLocalDays(goal.startDate, goal.deadline) ?? 0;
      const elapsed = diffLocalDays(goal.startDate, todayISO) ?? 0;
      if (totalSpan > 0 && elapsed > 0) {
        const expectedPercent = Math.round((elapsed / totalSpan) * 100);
        if (expectedPercent >= 30 && progressPercent + 20 < expectedPercent) {
          status = 'behind';
          behindReason = `Đã qua ${expectedPercent}% thời gian nhưng mới đạt ${progressPercent}%`;
        }
      }
    }

    if (status === 'in_progress' && daysRemaining !== null && daysRemaining <= 7) {
      status = 'due_soon';
    }
  }

  return {
    linkedTasks,
    totalTasks,
    completedTasks,
    remainingTasks,
    completedMilestones,
    totalMilestones,
    progressPercent,
    daysRemaining,
    timeRemainingLabel,
    status,
    behindReason,
  };
}
