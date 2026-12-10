import { FocusSession, TaskTimeLog } from '../types/focus';
import { Goal, GoalStatus } from '../types/goal';
import { Habit } from '../types/habit';
import {
  Category,
  PRIORITY_LABELS,
  Task,
  TaskPriority,
} from '../types/task';
import { addDaysToISO, MONTH_NAMES_VN } from './calendar';
import {
  getTodayISO,
  isTaskOverdue,
  parseLocalDateISO,
  resolveCategoryDisplay,
  toLocalDateISO,
} from './dateTime';
import { computeGoalMetrics } from './goals';
import { isHabitCompletedOnDate, isHabitScheduledOnDate } from './habits';

export type AnalyticsPeriod = 'day' | 'week' | 'month' | 'custom';

export interface AnalyticsBucket {
  key: string;
  label: string;
  tooltipLabel: string;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  focusMinutes: number;
  workMinutes: number;
  habitRate: number | null;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  color: string;
  total: number;
  completed: number;
  percentage: number;
}

export interface PriorityBreakdownItem {
  priority: TaskPriority;
  label: string;
  color: string;
  total: number;
  completed: number;
  percentage: number;
}

export interface GoalProgressReportItem {
  id: string;
  title: string;
  progressPercent: number;
  completedTasks: number;
  totalTasks: number;
  remainingTasks: number;
  status: GoalStatus;
  timeRemainingLabel: string;
}

export interface HabitRateReportItem {
  id: string;
  name: string;
  color: string;
  completedDays: number;
  scheduledDays: number;
  ratePercent: number;
}

export interface AnalyticsReport {
  fromISO: string;
  toISO: string;
  periodLabel: string;
  hasAnyDataInRange: boolean;
  hasTasksInRange: boolean;
  hasTimeTrackingInRange: boolean;
  hasGoals: boolean;
  hasHabitsInRange: boolean;
  summary: {
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    overdueTasks: number;
    focusSeconds: number;
    pomodoroSessionsCount: number;
    stopwatchSeconds: number;
    actualWorkSeconds: number;
    averageGoalProgress: number;
    completedGoalsCount: number;
    totalGoalsCount: number;
    habitMaintenanceRate: number;
    habitCompletedLogs: number;
    habitScheduledTotal: number;
  };
  buckets: AnalyticsBucket[];
  byCategory: CategoryBreakdownItem[];
  byPriority: PriorityBreakdownItem[];
  goalProgressList: GoalProgressReportItem[];
  habitRateList: HabitRateReportItem[];
}

const PRIORITY_CHART_COLORS: Record<TaskPriority, string> = {
  urgent: '#DC2626',
  high: '#D97706',
  medium: '#2563EB',
  low: '#64748B',
};

export function resolvePeriodRange(
  period: AnalyticsPeriod,
  anchorISO: string,
  customFromISO: string,
  customToISO: string
): { fromISO: string; toISO: string; periodLabel: string } {
  const anchor = parseLocalDateISO(anchorISO) ?? new Date();

  if (period === 'day') {
    const d = toLocalDateISO(anchor);
    return {
      fromISO: d,
      toISO: d,
      periodLabel: `Ngày ${String(anchor.getDate()).padStart(2, '0')}/${String(
        anchor.getMonth() + 1
      ).padStart(2, '0')}/${anchor.getFullYear()}`,
    };
  }

  if (period === 'week') {
    const day = anchor.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const monday = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate() + diffToMon
    );
    const sunday = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + 6
    );
    const fromISO = toLocalDateISO(monday);
    const toISO = toLocalDateISO(sunday);
    return {
      fromISO,
      toISO,
      periodLabel: `Tuần ${String(monday.getDate()).padStart(2, '0')}/${String(
        monday.getMonth() + 1
      ).padStart(2, '0')} – ${String(sunday.getDate()).padStart(
        2,
        '0'
      )}/${String(sunday.getMonth() + 1).padStart(2, '0')}`,
    };
  }

  if (period === 'month') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    return {
      fromISO: toLocalDateISO(start),
      toISO: toLocalDateISO(end),
      periodLabel: `${MONTH_NAMES_VN[anchor.getMonth()]} ${anchor.getFullYear()}`,
    };
  }

  const from = customFromISO || anchorISO;
  const to = customToISO || anchorISO;
  const [minISO, maxISO] = from <= to ? [from, to] : [to, from];
  const f = parseLocalDateISO(minISO);
  const t = parseLocalDateISO(maxISO);
  const label =
    f && t
      ? `${String(f.getDate()).padStart(2, '0')}/${String(
          f.getMonth() + 1
        ).padStart(2, '0')} – ${String(t.getDate()).padStart(2, '0')}/${String(
          t.getMonth() + 1
        ).padStart(2, '0')}/${t.getFullYear()}`
      : `${minISO} – ${maxISO}`;

  return {
    fromISO: minISO,
    toISO: maxISO,
    periodLabel: label,
  };
}

function getTaskReportDateISO(task: Task): string {
  if (task.dueDate) return task.dueDate;
  if (task.deadline) return task.deadline;
  const d = new Date(task.createdAt);
  if (!Number.isNaN(d.getTime())) return toLocalDateISO(d);
  return getTodayISO();
}

function getTaskTimeSlotHour(task: Task): number {
  if (task.startTime && /^\d{2}:\d{2}$/.test(task.startTime)) {
    return Number(task.startTime.slice(0, 2));
  }
  const d = new Date(task.createdAt);
  return Number.isNaN(d.getTime()) ? 9 : d.getHours();
}

function listDatesBetween(fromISO: string, toISO: string): string[] {
  const result: string[] = [];
  let cursor = fromISO;
  let guard = 0;
  while (cursor <= toISO && guard < 400) {
    result.push(cursor);
    cursor = addDaysToISO(cursor, 1);
    guard++;
  }
  return result;
}

export function computeAnalyticsReport(params: {
  tasks: Task[];
  categories: Category[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
  period: AnalyticsPeriod;
  anchorISO: string;
  customFromISO: string;
  customToISO: string;
}): AnalyticsReport {
  const {
    tasks,
    categories,
    goals,
    habits,
    focusSessions,
    taskTimeLogs,
    period,
    anchorISO,
    customFromISO,
    customToISO,
  } = params;

  const todayISO = getTodayISO();
  const { fromISO, toISO, periodLabel } = resolvePeriodRange(
    period,
    anchorISO,
    customFromISO,
    customToISO
  );

  // 1. Tasks inside selected range
  const tasksInRange = tasks.filter((t) => {
    const d = getTaskReportDateISO(t);
    return d >= fromISO && d <= toISO;
  });

  const totalTasks = tasksInRange.length;
  const completedTasks = tasksInRange.filter(
    (t) => t.status === 'completed'
  ).length;
  const completionRate =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const overdueTasks = tasksInRange.filter((t) =>
    isTaskOverdue(t, todayISO)
  ).length;

  // 2. Focus & Actual work time inside selected range
  const sessionsInRange = focusSessions.filter((s) => {
    const d = toLocalDateISO(new Date(s.startedAt));
    return d >= fromISO && d <= toISO;
  });
  const workPomodoroSessions = sessionsInRange.filter(
    (s) => s.phase === 'work'
  );
  const focusSeconds = workPomodoroSessions.reduce(
    (sum, s) => sum + Math.max(0, s.actualDurationSec),
    0
  );

  const timeLogsInRange = taskTimeLogs.filter((l) => {
    const d = toLocalDateISO(new Date(l.startedAt));
    return d >= fromISO && d <= toISO;
  });
  const stopwatchSeconds = timeLogsInRange.reduce(
    (sum, l) => sum + Math.max(0, l.durationSec),
    0
  );
  const actualWorkSeconds = focusSeconds + stopwatchSeconds;

  // 3. Goals (real progress from linked completed tasks)
  const goalProgressList: GoalProgressReportItem[] = goals.map((g) => {
    const m = computeGoalMetrics(g, tasks, todayISO);
    return {
      id: g.id,
      title: g.title,
      progressPercent: m.progressPercent,
      completedTasks: m.completedTasks,
      totalTasks: m.totalTasks,
      remainingTasks: m.remainingTasks,
      status: m.status,
      timeRemainingLabel: m.timeRemainingLabel,
    };
  });

  const completedGoalsCount = goalProgressList.filter(
    (g) => g.status === 'completed'
  ).length;
  const averageGoalProgress =
    goalProgressList.length > 0
      ? Math.round(
          goalProgressList.reduce((sum, g) => sum + g.progressPercent, 0) /
            goalProgressList.length
        )
      : 0;

  // 4. Habits maintenance rate in [fromISO .. min(toISO, todayISO)]
  const effectiveHabitEndISO = toISO < todayISO ? toISO : todayISO;
  const habitDates =
    fromISO <= effectiveHabitEndISO
      ? listDatesBetween(fromISO, effectiveHabitEndISO)
      : [];

  let habitScheduledTotal = 0;
  let habitCompletedLogs = 0;

  const habitRateList: HabitRateReportItem[] = habits.map((habit) => {
    let scheduledDays = 0;
    let completedDays = 0;
    for (const d of habitDates) {
      if (isHabitScheduledOnDate(habit, d)) {
        scheduledDays++;
        if (isHabitCompletedOnDate(habit, d)) {
          completedDays++;
        }
      }
    }
    habitScheduledTotal += scheduledDays;
    habitCompletedLogs += completedDays;

    return {
      id: habit.id,
      name: habit.name,
      color: habit.color,
      completedDays,
      scheduledDays,
      ratePercent:
        scheduledDays > 0
          ? Math.round((completedDays / scheduledDays) * 100)
          : 0,
    };
  });

  const habitMaintenanceRate =
    habitScheduledTotal > 0
      ? Math.round((habitCompletedLogs / habitScheduledTotal) * 100)
      : 0;

  // 5. Category breakdown
  const catMap = new Map<
    string,
    { categoryId: string; name: string; color: string; total: number; completed: number }
  >();

  for (const task of tasksInRange) {
    const resolved = resolveCategoryDisplay(task.category, categories);
    const key = task.category || 'uncategorized';
    const curr = catMap.get(key) ?? {
      categoryId: key,
      name: resolved.name,
      color: resolved.color,
      total: 0,
      completed: 0,
    };
    curr.total += 1;
    if (task.status === 'completed') curr.completed += 1;
    catMap.set(key, curr);
  }

  const byCategory: CategoryBreakdownItem[] = Array.from(catMap.values())
    .sort((a, b) => b.total - a.total)
    .map((item) => ({
      ...item,
      percentage: totalTasks > 0 ? Math.round((item.total / totalTasks) * 100) : 0,
    }));

  // 6. Priority breakdown
  const priorityOrder: TaskPriority[] = ['urgent', 'high', 'medium', 'low'];
  const byPriority: PriorityBreakdownItem[] = priorityOrder.map((priority) => {
    const matching = tasksInRange.filter((t) => t.priority === priority);
    const completed = matching.filter((t) => t.status === 'completed').length;
    return {
      priority,
      label: PRIORITY_LABELS[priority],
      color: PRIORITY_CHART_COLORS[priority],
      total: matching.length,
      completed,
      percentage:
        totalTasks > 0 ? Math.round((matching.length / totalTasks) * 100) : 0,
    };
  });

  // 7. Time-series Buckets for Bar Chart & Line Chart
  const buckets: AnalyticsBucket[] = [];

  if (period === 'day') {
    const blocks = [
      { key: '00-06', label: '00–06g', tooltip: '00:00 – 05:59', startH: 0, endH: 5 },
      { key: '06-12', label: '06–12g', tooltip: '06:00 – 11:59', startH: 6, endH: 11 },
      { key: '12-18', label: '12–18g', tooltip: '12:00 – 17:59', startH: 12, endH: 17 },
      { key: '18-24', label: '18–24g', tooltip: '18:00 – 23:59', startH: 18, endH: 23 },
    ];

    const dayHabitScheduled = habits.filter((h) =>
      isHabitScheduledOnDate(h, fromISO)
    ).length;
    const dayHabitDone = habits.filter(
      (h) => isHabitScheduledOnDate(h, fromISO) && isHabitCompletedOnDate(h, fromISO)
    ).length;
    const dayHabitRate =
      dayHabitScheduled > 0
        ? Math.round((dayHabitDone / dayHabitScheduled) * 100)
        : null;

    for (const block of blocks) {
      const bTasks = tasksInRange.filter((t) => {
        const h = getTaskTimeSlotHour(t);
        return h >= block.startH && h <= block.endH;
      });
      const bFocusSec = workPomodoroSessions
        .filter((s) => {
          const h = new Date(s.startedAt).getHours();
          return h >= block.startH && h <= block.endH;
        })
        .reduce((acc, s) => acc + s.actualDurationSec, 0);
      const bStopwatchSec = timeLogsInRange
        .filter((l) => {
          const h = new Date(l.startedAt).getHours();
          return h >= block.startH && h <= block.endH;
        })
        .reduce((acc, l) => acc + l.durationSec, 0);

      buckets.push({
        key: block.key,
        label: block.label,
        tooltipLabel: block.tooltip,
        totalTasks: bTasks.length,
        completedTasks: bTasks.filter((t) => t.status === 'completed').length,
        overdueTasks: bTasks.filter((t) => isTaskOverdue(t, todayISO)).length,
        focusMinutes: Math.round(bFocusSec / 60),
        workMinutes: Math.round((bFocusSec + bStopwatchSec) / 60),
        habitRate: dayHabitRate,
      });
    }
  } else {
    const allDates = listDatesBetween(fromISO, toISO);
    const useWeeklyGrouping = allDates.length > 35;

    if (!useWeeklyGrouping) {
      const shortDayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
      for (const dateISO of allDates) {
        const parsed = parseLocalDateISO(dateISO);
        const dayNum = parsed ? String(parsed.getDate()).padStart(2, '0') : dateISO;
        const monthNum = parsed
          ? String(parsed.getMonth() + 1).padStart(2, '0')
          : '';
        const label =
          period === 'week' && parsed
            ? `${shortDayNames[parsed.getDay()]} ${dayNum}`
            : allDates.length > 15
            ? dayNum
            : `${dayNum}/${monthNum}`;

        const dTasks = tasksInRange.filter(
          (t) => getTaskReportDateISO(t) === dateISO
        );
        const dFocusSec = workPomodoroSessions
          .filter((s) => toLocalDateISO(new Date(s.startedAt)) === dateISO)
          .reduce((acc, s) => acc + s.actualDurationSec, 0);
        const dStopwatchSec = timeLogsInRange
          .filter((l) => toLocalDateISO(new Date(l.startedAt)) === dateISO)
          .reduce((acc, l) => acc + l.durationSec, 0);

        let dHabitRate: number | null = null;
        if (dateISO <= todayISO && habits.length > 0) {
          let sched = 0;
          let done = 0;
          for (const h of habits) {
            if (isHabitScheduledOnDate(h, dateISO)) {
              sched++;
              if (isHabitCompletedOnDate(h, dateISO)) done++;
            }
          }
          if (sched > 0) {
            dHabitRate = Math.round((done / sched) * 100);
          }
        }

        buckets.push({
          key: dateISO,
          label,
          tooltipLabel: `${dayNum}/${monthNum}`,
          totalTasks: dTasks.length,
          completedTasks: dTasks.filter((t) => t.status === 'completed').length,
          overdueTasks: dTasks.filter((t) => isTaskOverdue(t, todayISO)).length,
          focusMinutes: Math.round(dFocusSec / 60),
          workMinutes: Math.round((dFocusSec + dStopwatchSec) / 60),
          habitRate: dHabitRate,
        });
      }
    } else {
      for (let i = 0; i < allDates.length; i += 7) {
        const chunk = allDates.slice(i, i + 7);
        const first = chunk[0];
        const last = chunk[chunk.length - 1];
        const set = new Set(chunk);

        const cTasks = tasksInRange.filter((t) =>
          set.has(getTaskReportDateISO(t))
        );
        const cFocusSec = workPomodoroSessions
          .filter((s) => set.has(toLocalDateISO(new Date(s.startedAt))))
          .reduce((acc, s) => acc + s.actualDurationSec, 0);
        const cStopwatchSec = timeLogsInRange
          .filter((l) => set.has(toLocalDateISO(new Date(l.startedAt))))
          .reduce((acc, l) => acc + l.durationSec, 0);

        let cSched = 0;
        let cDone = 0;
        for (const d of chunk) {
          if (d > todayISO) continue;
          for (const h of habits) {
            if (isHabitScheduledOnDate(h, d)) {
              cSched++;
              if (isHabitCompletedOnDate(h, d)) cDone++;
            }
          }
        }

        const fDate = parseLocalDateISO(first);
        const lDate = parseLocalDateISO(last);
        const shortLabel = fDate
          ? `${String(fDate.getDate()).padStart(2, '0')}/${String(
              fDate.getMonth() + 1
            ).padStart(2, '0')}`
          : first;
        const tip =
          fDate && lDate
            ? `${shortLabel} – ${String(lDate.getDate()).padStart(
                2,
                '0'
              )}/${String(lDate.getMonth() + 1).padStart(2, '0')}`
            : first;

        buckets.push({
          key: first,
          label: shortLabel,
          tooltipLabel: tip,
          totalTasks: cTasks.length,
          completedTasks: cTasks.filter((t) => t.status === 'completed').length,
          overdueTasks: cTasks.filter((t) => isTaskOverdue(t, todayISO)).length,
          focusMinutes: Math.round(cFocusSec / 60),
          workMinutes: Math.round((cFocusSec + cStopwatchSec) / 60),
          habitRate: cSched > 0 ? Math.round((cDone / cSched) * 100) : null,
        });
      }
    }
  }

  const hasTasksInRange = tasksInRange.length > 0;
  const hasTimeTrackingInRange =
    workPomodoroSessions.length > 0 || timeLogsInRange.length > 0;
  const hasGoals = goalProgressList.length > 0;
  const hasHabitsInRange = habitScheduledTotal > 0;
  const hasAnyDataInRange =
    hasTasksInRange || hasTimeTrackingInRange || hasGoals || hasHabitsInRange;

  return {
    fromISO,
    toISO,
    periodLabel,
    hasAnyDataInRange,
    hasTasksInRange,
    hasTimeTrackingInRange,
    hasGoals,
    hasHabitsInRange,
    summary: {
      totalTasks,
      completedTasks,
      completionRate,
      overdueTasks,
      focusSeconds,
      pomodoroSessionsCount: workPomodoroSessions.length,
      stopwatchSeconds,
      actualWorkSeconds,
      averageGoalProgress,
      completedGoalsCount,
      totalGoalsCount: goalProgressList.length,
      habitMaintenanceRate,
      habitCompletedLogs,
      habitScheduledTotal,
    },
    buckets,
    byCategory,
    byPriority,
    goalProgressList,
    habitRateList,
  };
}
