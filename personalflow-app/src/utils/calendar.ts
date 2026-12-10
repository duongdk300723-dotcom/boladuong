import { Task } from '../types/task';
import { parseLocalDateISO, toLocalDateISO } from './dateTime';

export const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function timeToMinutes(hhmm: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getTaskIntervalMinutes(
  task: Pick<Task, 'startTime' | 'endTime'>
): { start: number; end: number; hasExplicitEnd: boolean } | null {
  const start = timeToMinutes(task.startTime);
  if (start === null) return null;

  const endParsed = timeToMinutes(task.endTime);
  if (endParsed !== null && endParsed > start) {
    return { start, end: endParsed, hasExplicitEnd: true };
  }

  return {
    start,
    end: Math.min(24 * 60, start + 60),
    hasExplicitEnd: false,
  };
}

export function getTaskDurationMinutes(
  task: Pick<Task, 'startTime' | 'endTime'>
): number | null {
  const start = timeToMinutes(task.startTime);
  const end = timeToMinutes(task.endTime);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

export function formatDurationVN(minutes: number): string {
  if (minutes <= 0) return '0p';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}g ${m}p`;
  if (h > 0) return `${h}g`;
  return `${m}p`;
}

export function findConflictingTasks(
  candidate: {
    id?: string;
    dueDate: string;
    startTime: string;
    endTime?: string;
    status?: string;
  },
  allTasks: Task[]
): Task[] {
  if (!candidate.dueDate || !candidate.startTime) return [];
  if (candidate.status === 'completed' || candidate.status === 'paused') return [];

  const candInterval = getTaskIntervalMinutes({
    startTime: candidate.startTime,
    endTime: candidate.endTime ?? '',
  });
  if (!candInterval) return [];

  return allTasks.filter((other) => {
    if (candidate.id && other.id === candidate.id) return false;
    if (other.dueDate !== candidate.dueDate) return false;
    if (other.status === 'completed' || other.status === 'paused') return false;

    const otherInterval = getTaskIntervalMinutes(other);
    if (!otherInterval) return false;

    return (
      candInterval.start < otherInterval.end &&
      otherInterval.start < candInterval.end
    );
  });
}

export function getConflictTaskIdsForDate(
  tasksForDate: Task[]
): Set<string> {
  const conflictIds = new Set<string>();
  const activeTimed = tasksForDate.filter(
    (t) => t.startTime && t.status !== 'completed' && t.status !== 'paused'
  );

  for (let i = 0; i < activeTimed.length; i++) {
    const a = activeTimed[i];
    const intA = getTaskIntervalMinutes(a);
    if (!intA) continue;
    for (let j = i + 1; j < activeTimed.length; j++) {
      const b = activeTimed[j];
      const intB = getTaskIntervalMinutes(b);
      if (!intB) continue;
      if (intA.start < intB.end && intB.start < intA.end) {
        conflictIds.add(a.id);
        conflictIds.add(b.id);
      }
    }
  }

  return conflictIds;
}

export function addDaysToISO(isoDate: string, days: number): string {
  const d = parseLocalDateISO(isoDate) ?? new Date();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  return toLocalDateISO(next);
}

/**
 * Returns Monday..Sunday (7 ISO strings) for the week containing anchorISO.
 */
export function getWeekDatesMondayFirst(anchorISO: string): string[] {
  const d = parseLocalDateISO(anchorISO) ?? new Date();
  const day = d.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);

  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + i
    );
    return toLocalDateISO(cur);
  });
}

export interface MonthCell {
  iso: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

/**
 * Builds Monday-first calendar grid (35 or 42 cells) for given year & 0-indexed month.
 */
export function getMonthGridMondayFirst(year: number, monthIndex: number): MonthCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const firstWeekday = firstDay.getDay(); // 0 = Sun, 1 = Mon...
  const leadingDays = firstWeekday === 0 ? 6 : firstWeekday - 1;

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((leadingDays + daysInMonth) / 7) * 7;

  const cells: MonthCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, monthIndex, 1 - leadingDays + i);
    cells.push({
      iso: toLocalDateISO(cellDate),
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
    });
  }
  return cells;
}

export const WEEKDAY_NAMES_SHORT_MON = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const MONTH_NAMES_VN = [
  'Tháng 1',
  'Tháng 2',
  'Tháng 3',
  'Tháng 4',
  'Tháng 5',
  'Tháng 6',
  'Tháng 7',
  'Tháng 8',
  'Tháng 9',
  'Tháng 10',
  'Tháng 11',
  'Tháng 12',
];

/**
 * Returns tasks belonging to a specific calendar date:
 * - Tasks with dueDate === dateISO
 * - Plus deadline-only tasks (!dueDate && deadline === dateISO) so deadlines are visible without duplicating dueDate tasks.
 */
export function getTasksForCalendarDate(tasks: Task[], dateISO: string): Task[] {
  return tasks.filter(
    (t) => t.dueDate === dateISO || (!t.dueDate && t.deadline === dateISO)
  );
}

export interface PositionedTaskBlock {
  task: Task;
  startMin: number;
  endMin: number;
  colIndex: number;
  colCount: number;
}

/**
 * Computes side-by-side column positions for overlapping timed tasks on a single day.
 */
export function assignOverlapColumns(timedTasks: Task[]): PositionedTaskBlock[] {
  const items = timedTasks
    .map((task) => {
      const interval = getTaskIntervalMinutes(task);
      if (!interval) return null;
      return {
        task,
        startMin: interval.start,
        endMin: Math.max(interval.start + 30, interval.end), // minimum 30m visual height
      };
    })
    .filter((x): x is { task: Task; startMin: number; endMin: number } => x !== null)
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  if (items.length === 0) return [];

  // Partition into connected overlap clusters
  const result: PositionedTaskBlock[] = [];
  let cluster: typeof items = [];
  let clusterMaxEnd = -1;

  const flushCluster = (group: typeof items) => {
    if (group.length === 0) return;
    const colEnds: number[] = [];
    const assignedCols: number[] = [];

    for (const item of group) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      assignedCols.push(col);
    }

    const colCount = colEnds.length;
    group.forEach((item, idx) => {
      result.push({
        task: item.task,
        startMin: item.startMin,
        endMin: item.endMin,
        colIndex: assignedCols[idx],
        colCount,
      });
    });
  };

  for (const item of items) {
    if (cluster.length === 0 || item.startMin < clusterMaxEnd) {
      cluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
    } else {
      flushCluster(cluster);
      cluster = [item];
      clusterMaxEnd = item.endMin;
    }
  }
  flushCluster(cluster);

  return result;
}

/**
 * Computes new startTime and endTime when dragging a task to a target hour,
 * preserving its original duration if an endTime existed (clamped within 23:59).
 */
export function computeRescheduledTimes(
  task: Pick<Task, 'startTime' | 'endTime'>,
  targetHour: number
): { startTime: string; endTime: string } {
  const safeHour = Math.max(0, Math.min(23, targetHour));
  const origStart = timeToMinutes(task.startTime);
  const origEnd = timeToMinutes(task.endTime);

  const minuteOffset = origStart !== null ? origStart % 60 : 0;
  let newStartMin = safeHour * 60 + minuteOffset;
  if (newStartMin > 23 * 60 + 59) {
    newStartMin = safeHour * 60;
  }

  if (origStart !== null && origEnd !== null && origEnd > origStart) {
    const duration = origEnd - origStart;
    const newEndMin = Math.min(23 * 60 + 59, newStartMin + duration);
    if (newEndMin <= newStartMin) {
      newStartMin = Math.max(0, 23 * 60 + 59 - duration);
    }
    return {
      startTime: minutesToTime(newStartMin),
      endTime: minutesToTime(Math.min(23 * 60 + 59, newStartMin + duration)),
    };
  }

  return {
    startTime: minutesToTime(newStartMin),
    endTime: '',
  };
}

