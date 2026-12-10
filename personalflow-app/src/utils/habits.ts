import { Habit } from '../types/habit';
import { addDaysToISO, getWeekDatesMondayFirst } from './calendar';
import { getTodayISO, parseLocalDateISO, toLocalDateISO } from './dateTime';

export type HabitDayState =
  | 'before_start'
  | 'future'
  | 'rest'
  | 'unscheduled'
  | 'completed'
  | 'partial'
  | 'missed'
  | 'pending_today';

export interface HabitStats {
  currentStreak: number;
  bestStreak: number;
  todayCount: number;
  todayCompleted: boolean;
  isTodayRest: boolean;
  isTodayScheduled: boolean;
  weekCompletedDays: number;
  weekScheduledDays: number;
  weekProgressPercent: number;
  monthCompletedDays: number;
  monthScheduledElapsedDays: number;
  monthProgressPercent: number;
  overallCompletedDays: number;
  overallScheduledElapsedDays: number;
  overallCompletionRate: number;
}

export function isHabitRestDate(habit: Habit, dateISO: string): boolean {
  if (habit.restDates.includes(dateISO)) return true;
  const parsed = parseLocalDateISO(dateISO);
  if (!parsed) return false;
  const weekday = parsed.getDay();

  if (habit.frequency === 'daily') {
    return habit.restWeekdays.includes(weekday);
  }
  return !habit.weekdays.includes(weekday);
}

export function isHabitScheduledOnDate(habit: Habit, dateISO: string): boolean {
  if (habit.startDate && dateISO < habit.startDate) return false;
  return !isHabitRestDate(habit, dateISO);
}

export function getHabitDayCount(habit: Habit, dateISO: string): number {
  return habit.logs[dateISO] ?? 0;
}

export function isHabitCompletedOnDate(habit: Habit, dateISO: string): boolean {
  return getHabitDayCount(habit, dateISO) >= Math.max(1, habit.targetCount);
}

export function getHabitDayState(
  habit: Habit,
  dateISO: string,
  todayISO: string = getTodayISO()
): HabitDayState {
  if (habit.startDate && dateISO < habit.startDate) return 'before_start';
  if (habit.restDates.includes(dateISO)) return 'rest';

  const parsed = parseLocalDateISO(dateISO);
  if (parsed) {
    const weekday = parsed.getDay();
    if (habit.frequency === 'daily' && habit.restWeekdays.includes(weekday)) {
      return 'rest';
    }
    if (habit.frequency === 'weekdays' && !habit.weekdays.includes(weekday)) {
      return 'unscheduled';
    }
  }

  const count = getHabitDayCount(habit, dateISO);
  if (count >= Math.max(1, habit.targetCount)) return 'completed';
  if (dateISO > todayISO) return 'future';
  if (count > 0) return 'partial';
  if (dateISO === todayISO) return 'pending_today';
  return 'missed';
}

/**
 * Recomputes current streak, best streak, weekly/monthly progress, and overall completion rate
 * dynamically from habit logs and rest-day configuration, ensuring retroactive edits never corrupt streaks.
 */
export function computeHabitStats(
  habit: Habit,
  todayISO: string = getTodayISO(),
  viewYear?: number,
  viewMonthIndex?: number
): HabitStats {
  const startDate = habit.startDate || todayISO;

  // 1. Current Streak (walk backwards from todayISO down to startDate)
  let currentStreak = 0;
  if (todayISO >= startDate) {
    let cursor = todayISO;
    const todayScheduled = isHabitScheduledOnDate(habit, todayISO);
    const todayDone = isHabitCompletedOnDate(habit, todayISO);

    // If today is scheduled and not completed yet, don't break yesterday's active streak yet
    if (todayScheduled && !todayDone) {
      cursor = addDaysToISO(todayISO, -1);
    }

    let guard = 0;
    while (cursor >= startDate && guard < 4000) {
      guard++;
      const state = getHabitDayState(habit, cursor, todayISO);
      if (state === 'rest' || state === 'unscheduled') {
        cursor = addDaysToISO(cursor, -1);
        continue;
      }
      if (state === 'completed') {
        currentStreak++;
        cursor = addDaysToISO(cursor, -1);
        continue;
      }
      break;
    }
  }

  // 2. Best Streak & Overall Completion Rate (walk forward startDate -> todayISO)
  let bestStreak = 0;
  let running = 0;
  let overallCompletedDays = 0;
  let overallScheduledElapsedDays = 0;

  if (startDate <= todayISO) {
    let cursor = startDate;
    let guard = 0;
    while (cursor <= todayISO && guard < 4000) {
      guard++;
      const scheduled = isHabitScheduledOnDate(habit, cursor);
      if (!scheduled) {
        cursor = addDaysToISO(cursor, 1);
        continue;
      }

      overallScheduledElapsedDays++;
      if (isHabitCompletedOnDate(habit, cursor)) {
        overallCompletedDays++;
        running++;
        if (running > bestStreak) bestStreak = running;
      } else {
        // Incomplete today doesn't reduce already-earned bestStreak (just stops current running)
        if (cursor < todayISO) {
          running = 0;
        }
      }
      cursor = addDaysToISO(cursor, 1);
    }
  }

  const overallCompletionRate =
    overallScheduledElapsedDays > 0
      ? Math.round((overallCompletedDays / overallScheduledElapsedDays) * 100)
      : 0;

  // 3. Current Week Progress (Mon -> Sun containing todayISO)
  const weekDates = getWeekDatesMondayFirst(todayISO);
  let weekCompletedDays = 0;
  let weekScheduledDays = 0;
  for (const d of weekDates) {
    if (isHabitScheduledOnDate(habit, d)) {
      weekScheduledDays++;
      if (isHabitCompletedOnDate(habit, d)) {
        weekCompletedDays++;
      }
    }
  }
  const weekProgressPercent =
    weekScheduledDays > 0
      ? Math.round((weekCompletedDays / weekScheduledDays) * 100)
      : 0;

  // 4. Month Progress (for viewYear/viewMonthIndex or today's month)
  const todayParsed = parseLocalDateISO(todayISO) ?? new Date();
  const targetYear = viewYear ?? todayParsed.getFullYear();
  const targetMonth = viewMonthIndex ?? todayParsed.getMonth();
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();

  let monthCompletedDays = 0;
  let monthScheduledElapsedDays = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = toLocalDateISO(new Date(targetYear, targetMonth, day));
    if (iso > todayISO) continue;
    if (isHabitScheduledOnDate(habit, iso)) {
      monthScheduledElapsedDays++;
      if (isHabitCompletedOnDate(habit, iso)) {
        monthCompletedDays++;
      }
    }
  }
  const monthProgressPercent =
    monthScheduledElapsedDays > 0
      ? Math.round((monthCompletedDays / monthScheduledElapsedDays) * 100)
      : 0;

  return {
    currentStreak,
    bestStreak,
    todayCount: getHabitDayCount(habit, todayISO),
    todayCompleted: isHabitCompletedOnDate(habit, todayISO),
    isTodayRest: isHabitRestDate(habit, todayISO),
    isTodayScheduled: isHabitScheduledOnDate(habit, todayISO),
    weekCompletedDays,
    weekScheduledDays,
    weekProgressPercent,
    monthCompletedDays,
    monthScheduledElapsedDays,
    monthProgressPercent,
    overallCompletedDays,
    overallScheduledElapsedDays,
    overallCompletionRate,
  };
}

export function formatHabitScheduleSummary(habit: Habit): string {
  const daysMap: Record<number, string> = {
    1: 'T2',
    2: 'T3',
    3: 'T4',
    4: 'T5',
    5: 'T6',
    6: 'T7',
    0: 'CN',
  };
  const order = [1, 2, 3, 4, 5, 6, 0];

  if (habit.frequency === 'daily') {
    if (habit.restWeekdays.length === 0) return 'Hằng ngày';
    const restLabels = order
      .filter((d) => habit.restWeekdays.includes(d))
      .map((d) => daysMap[d]);
    return `Hằng ngày (nghỉ ${restLabels.join(', ')})`;
  }

  const activeLabels = order
    .filter((d) => habit.weekdays.includes(d))
    .map((d) => daysMap[d]);
  return activeLabels.length > 0
    ? `Thứ ${activeLabels.join(', ')}`
    : 'Chưa chọn ngày';
}
