import {
  Category,
  RecurrenceRule,
  RECURRENCE_LABELS,
  Task,
  WEEKDAY_SHORT_LABELS,
} from '../types/task';

const WEEKDAYS_VN = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

export function toLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateISO(isoDate: string): Date | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function getTodayISO(): string {
  return toLocalDateISO(new Date());
}

export function getTomorrowISO(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return toLocalDateISO(date);
}

export function getEndOfWeekISO(): string {
  const date = new Date();
  const day = date.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToSunday = day === 0 ? 0 : 7 - day;
  date.setDate(date.getDate() + diffToSunday);
  return toLocalDateISO(date);
}

export function formatVietnameseDateFull(date: Date = new Date()): string {
  const weekday = WEEKDAYS_VN[date.getDay()];
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  return `${weekday}, ${day} tháng ${month}, ${year}`;
}

export function formatShortDateVN(isoDate: string): string {
  if (!isoDate) return 'Chưa có ngày';
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = toLocalDateISO(yesterdayDate);

  if (isoDate === today) return 'Hôm nay';
  if (isoDate === tomorrow) return 'Ngày mai';
  if (isoDate === yesterday) return 'Hôm qua';

  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  const currentYear = String(new Date().getFullYear());
  return y === currentYear ? `${d}/${m}` : `${d}/${m}/${y}`;
}

export function getVietnameseGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export interface TimeParseResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Parses and normalizes keyboard-entered 24-hour time strings.
 * Supported examples:
 * - "" -> "" (valid empty)
 * - "08:30", "8:30" -> "08:30"
 * - "830", "0830" -> "08:30"
 * - "1430" -> "14:30"
 * - "8h30", "8.30", "8 30" -> "08:30"
 * - "9", "09", "14" -> "09:00", "14:00"
 */
export function parseAndNormalizeTime(rawInput: string): TimeParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  const invalidResult: TimeParseResult = {
    valid: false,
    normalized: trimmed,
    error: 'Giờ không hợp lệ (ví dụ: 08:30, 830 hoặc 1430)',
  };

  const unified = trimmed.toLowerCase().replace(/[h.\s]+/g, ':');

  let hours: number;
  let minutes: number;

  if (unified.includes(':')) {
    const parts = unified.split(':');
    if (parts.length !== 2) return invalidResult;
    const [hStr, mStr] = parts;
    if (!/^\d{1,2}$/.test(hStr) || !/^\d{1,2}$/.test(mStr)) return invalidResult;
    hours = Number(hStr);
    minutes = Number(mStr);
  } else {
    if (!/^\d{1,4}$/.test(unified)) return invalidResult;

    if (unified.length <= 2) {
      hours = Number(unified);
      minutes = 0;
    } else if (unified.length === 3) {
      hours = Number(unified.slice(0, 1));
      minutes = Number(unified.slice(1, 3));
    } else {
      hours = Number(unified.slice(0, 2));
      minutes = Number(unified.slice(2, 4));
    }
  }

  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return invalidResult;
  }

  const normalized = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  return { valid: true, normalized };
}

export function isEndTimeBeforeStartTime(startTime: string, endTime: string): boolean {
  if (!startTime || !endTime) return false;
  return endTime < startTime;
}

export function formatTimeRangeVN(startTime: string, endTime: string): string {
  if (startTime && endTime) return `${startTime} – ${endTime}`;
  if (startTime) return startTime;
  if (endTime) return `Đến ${endTime}`;
  return '';
}

export function generateUniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function isTaskOverdue(task: Task, todayISO: string = getTodayISO()): boolean {
  if (task.status === 'completed') return false;
  if (task.status === 'overdue') return true;
  if (task.status === 'paused') return false;
  const hasPastDueDate = Boolean(task.dueDate && task.dueDate < todayISO);
  const hasPastDeadline = Boolean(task.deadline && task.deadline < todayISO);
  return hasPastDueDate || hasPastDeadline;
}

export function getNextRecurrenceDate(
  baseDateISO: string,
  recurrence: RecurrenceRule
): string | null {
  if (!recurrence || recurrence.frequency === 'none') return null;

  const anchor = parseLocalDateISO(baseDateISO) ?? new Date();
  const next = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());

  switch (recurrence.frequency) {
    case 'daily':
      next.setDate(next.getDate() + 1);
      break;
    case 'weekly':
      next.setDate(next.getDate() + 7);
      break;
    case 'monthly': {
      const targetDay = anchor.getDate();
      next.setMonth(next.getMonth() + 1, 1);
      const maxDays = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDays));
      break;
    }
    case 'yearly': {
      const targetMonth = anchor.getMonth();
      const targetDay = anchor.getDate();
      next.setFullYear(next.getFullYear() + 1, targetMonth, 1);
      const maxDays = new Date(next.getFullYear(), targetMonth + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDays));
      break;
    }
    case 'custom_weekdays': {
      const days = recurrence.weekdays.length > 0 ? recurrence.weekdays : [anchor.getDay()];
      let found = false;
      for (let offset = 1; offset <= 7; offset++) {
        const candidate = new Date(
          anchor.getFullYear(),
          anchor.getMonth(),
          anchor.getDate() + offset
        );
        if (days.includes(candidate.getDay())) {
          next.setTime(candidate.getTime());
          found = true;
          break;
        }
      }
      if (!found) {
        next.setDate(next.getDate() + 7);
      }
      break;
    }
  }

  const nextISO = toLocalDateISO(next);
  if (recurrence.endDate && nextISO > recurrence.endDate) {
    return null;
  }
  return nextISO;
}

export function formatRecurrenceSummary(recurrence: RecurrenceRule): string {
  if (!recurrence || recurrence.frequency === 'none') return '';
  if (recurrence.frequency === 'custom_weekdays') {
    if (recurrence.weekdays.length === 0) return RECURRENCE_LABELS.custom_weekdays;
    const labels = WEEKDAY_SHORT_LABELS.filter((w) =>
      recurrence.weekdays.includes(w.day)
    ).map((w) => w.label);
    return `Lặp ${labels.join(', ')}`;
  }
  return RECURRENCE_LABELS[recurrence.frequency];
}

export function resolveCategoryDisplay(
  categoryId: string,
  categories: Category[]
): { name: string; color: string } {
  if (!categoryId) {
    return { name: 'Không danh mục', color: '#64748B' };
  }
  const found = categories.find((c) => c.id === categoryId);
  if (found) {
    return { name: found.name, color: found.color };
  }
  if (categoryId === 'finance') return { name: 'Tài chính', color: '#475569' };
  if (categoryId === 'other') return { name: 'Khác', color: '#64748B' };
  return { name: 'Không danh mục', color: '#64748B' };
}
