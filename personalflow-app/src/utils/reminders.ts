import { Habit } from '../types/habit';
import {
  REMINDER_PRESET_LABELS,
  ReminderOffsetPreset,
  Task,
} from '../types/task';
import {
  formatShortDateVN,
  getTodayISO,
  parseLocalDateISO,
  toLocalDateISO,
} from './dateTime';
import { isHabitCompletedOnDate, isHabitScheduledOnDate } from './habits';

export interface ComputedReminderSlot {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  triggerMs: number;
  preset: ReminderOffsetPreset;
}

export interface UpcomingReminderItem {
  id: string;
  kind: 'task' | 'habit';
  entityId: string;
  title: string;
  date: string;
  time: string;
  triggerMs: number;
  presetLabel: string;
  relativeLabel: string;
}

const PRESET_OFFSET_MINUTES: Record<
  Exclude<ReminderOffsetPreset, 'custom'>,
  number
> = {
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '1d': 24 * 60,
};

export function computeReminderDateTimeFromPreset(
  preset: ReminderOffsetPreset,
  dueDate: string,
  startTime: string,
  deadline: string = ''
): { date: string; time: string; needsStartTime: boolean } {
  if (preset === 'custom') {
    return {
      date: dueDate || deadline || getTodayISO(),
      time: startTime || '09:00',
      needsStartTime: false,
    };
  }

  const baseDateStr = dueDate || deadline || getTodayISO();
  const baseDate = parseLocalDateISO(baseDateStr);
  if (!baseDate) {
    return { date: '', time: '', needsStartTime: false };
  }

  // Relative minute/hour offsets require startTime unless 1d
  const hasStartTime = Boolean(startTime && /^\d{2}:\d{2}$/.test(startTime));
  if (!hasStartTime && preset !== '1d') {
    return {
      date: baseDateStr,
      time: '',
      needsStartTime: true,
    };
  }

  const [hh, mm] = (hasStartTime ? startTime : '09:00')
    .split(':')
    .map(Number);
  const anchor = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    hh,
    mm,
    0,
    0
  );

  const offsetMin = PRESET_OFFSET_MINUTES[preset];
  const trigger = new Date(anchor.getTime() - offsetMin * 60 * 1000);

  return {
    date: toLocalDateISO(trigger),
    time: `${String(trigger.getHours()).padStart(2, '0')}:${String(
      trigger.getMinutes()
    ).padStart(2, '0')}`,
    needsStartTime: false,
  };
}

export function resolveEffectiveTaskReminder(
  task: Task
): ComputedReminderSlot | null {
  if (!task.reminder?.enabled || task.status === 'completed') return null;

  const preset: ReminderOffsetPreset = task.reminder.preset ?? 'custom';
  let date = task.reminder.date;
  let time = task.reminder.time;

  if (preset !== 'custom') {
    const computed = computeReminderDateTimeFromPreset(
      preset,
      task.dueDate,
      task.startTime,
      task.deadline
    );
    if (!computed.needsStartTime && computed.date && computed.time) {
      date = computed.date;
      time = computed.time;
    }
  }

  if (!date) {
    date = task.dueDate || task.deadline || getTodayISO();
  }
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return null;

  const parsedDate = parseLocalDateISO(date);
  if (!parsedDate) return null;
  const [hh, mm] = time.split(':').map(Number);
  const triggerMs = new Date(
    parsedDate.getFullYear(),
    parsedDate.getMonth(),
    parsedDate.getDate(),
    hh,
    mm,
    0,
    0
  ).getTime();

  return { date, time, triggerMs, preset };
}

export function formatRelativeCountdownVN(
  triggerMs: number,
  dateISO: string,
  timeHHMM: string,
  nowMs: number = Date.now()
): string {
  const diffMin = Math.round((triggerMs - nowMs) / 60000);
  if (diffMin <= 0 && diffMin > -2) return 'Ngay bây giờ';
  if (diffMin > 0 && diffMin < 60) return `Sau ${diffMin} phút`;
  if (diffMin >= 60 && diffMin < 24 * 60) {
    const hrs = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return mins > 0 ? `Sau ${hrs} giờ ${mins} phút` : `Sau ${hrs} giờ`;
  }
  return `${formatShortDateVN(dateISO)} lúc ${timeHHMM}`;
}

export function getUpcomingReminders(
  tasks: Task[],
  habits: Habit[],
  nowMs: number = Date.now(),
  daysAhead: number = 7
): UpcomingReminderItem[] {
  const horizonMs = nowMs + daysAhead * 24 * 60 * 60 * 1000;
  const items: UpcomingReminderItem[] = [];

  for (const task of tasks) {
    const slot = resolveEffectiveTaskReminder(task);
    if (!slot) continue;
    if (slot.triggerMs >= nowMs - 60000 && slot.triggerMs <= horizonMs) {
      items.push({
        id: `task_${task.id}_${slot.date}_${slot.time}`,
        kind: 'task',
        entityId: task.id,
        title: task.title,
        date: slot.date,
        time: slot.time,
        triggerMs: slot.triggerMs,
        presetLabel: REMINDER_PRESET_LABELS[slot.preset],
        relativeLabel: formatRelativeCountdownVN(
          slot.triggerMs,
          slot.date,
          slot.time,
          nowMs
        ),
      });
    }
  }

  const nowDate = new Date(nowMs);
  for (const habit of habits) {
    if (!habit.reminderTime || !/^\d{2}:\d{2}$/.test(habit.reminderTime)) {
      continue;
    }
    const [hh, mm] = habit.reminderTime.split(':').map(Number);
    for (let offset = 0; offset <= daysAhead; offset++) {
      const candidate = new Date(
        nowDate.getFullYear(),
        nowDate.getMonth(),
        nowDate.getDate() + offset,
        hh,
        mm,
        0,
        0
      );
      const dateISO = toLocalDateISO(candidate);
      const triggerMs = candidate.getTime();
      if (triggerMs < nowMs - 60000 || triggerMs > horizonMs) continue;
      if (!isHabitScheduledOnDate(habit, dateISO)) continue;
      if (offset === 0 && isHabitCompletedOnDate(habit, dateISO)) continue;

      items.push({
        id: `habit_${habit.id}_${dateISO}_${habit.reminderTime}`,
        kind: 'habit',
        entityId: habit.id,
        title: `Thói quen: ${habit.name}`,
        date: dateISO,
        time: habit.reminderTime,
        triggerMs,
        presetLabel: 'Hằng ngày',
        relativeLabel: formatRelativeCountdownVN(
          triggerMs,
          dateISO,
          habit.reminderTime,
          nowMs
        ),
      });
      break;
    }
  }

  return items.sort((a, b) => a.triggerMs - b.triggerMs);
}

export function getBrowserNotificationStatus(): {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
} {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { supported: false, permission: 'unsupported' };
  }
  return { supported: true, permission: Notification.permission };
}

export async function requestBrowserNotificationPermissionExplicitly(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotificationIfGranted(
  title: string,
  body: string
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    });
    return true;
  } catch {
    return false;
  }
}
