import type { AcademicTaskType } from './academic';

export type TaskStatus =
  | 'todo'
  | 'in_progress'
  | 'completed'
  | 'paused'
  | 'overdue';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type RecurrenceFrequency =
  | 'none'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'custom_weekdays';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  weekdays: number[]; // 0 = Chủ Nhật, 1 = Thứ 2 ... 6 = Thứ 7
  endDate: string; // YYYY-MM-DD or ''
}

export type ReminderOffsetPreset =
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '1d'
  | 'custom';

export interface TaskReminder {
  enabled: boolean;
  preset?: ReminderOffsetPreset;
  date: string; // YYYY-MM-DD or ''
  time: string; // HH:MM or ''
}

export interface ReminderPreferences {
  inAppEnabled: boolean;
  browserNotificationEnabled: boolean;
  habitReminderEnabled: boolean;
  defaultPreset: ReminderOffsetPreset;
}

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  inAppEnabled: true,
  browserNotificationEnabled: false,
  habitReminderEnabled: true,
  defaultPreset: '15m',
};

export const REMINDER_PRESET_LABELS: Record<ReminderOffsetPreset, string> = {
  '5m': 'Trước 5 phút',
  '15m': 'Trước 15 phút',
  '30m': 'Trước 30 phút',
  '1h': 'Trước 1 giờ',
  '1d': 'Trước 1 ngày',
  custom: 'Tùy chỉnh',
};

export const REMINDER_PRESET_OPTIONS: ReminderOffsetPreset[] = [
  '5m',
  '15m',
  '30m',
  '1h',
  '1d',
  'custom',
];

export interface Category {
  id: string;
  name: string;
  color: string;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  dueDate: string; // Ngày thực hiện: Local YYYY-MM-DD or ''
  deadline: string; // Hạn chót: Local YYYY-MM-DD or ''
  startTime: string; // HH:MM (24h) or ''
  endTime: string; // HH:MM (24h) or ''
  category: string; // Category ID or ''
  color: string; // Hex color override or ''
  priority: TaskPriority;
  status: TaskStatus;
  checklist: ChecklistItem[];
  notes: string;
  reminder: TaskReminder;
  recurrence: RecurrenceRule;
  seriesId?: string;
  goalId?: string;
  semesterId?: string;
  subjectId?: string;
  academicType?: AcademicTaskType;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export type CreateTaskInput = {
  title: string;
  description?: string;
  dueDate?: string;
  deadline?: string;
  startTime?: string;
  endTime?: string;
  category?: string;
  color?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  checklist?: ChecklistItem[];
  notes?: string;
  reminder?: TaskReminder;
  recurrence?: RecurrenceRule;
  seriesId?: string;
  goalId?: string;
  semesterId?: string;
  subjectId?: string;
  academicType?: AcademicTaskType;
};

export type UpdateTaskInput = Partial<Omit<Task, 'id' | 'createdAt'>>;

export type NavSection =
  | 'dashboard'
  | 'calendar'
  | 'tasks'
  | 'goals'
  | 'habits'
  | 'focus'
  | 'notes'
  | 'analytics'
  | 'settings';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'light' | 'dark' | 'system';

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  urgent: 'Khẩn cấp',
};

export const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Chưa làm',
  in_progress: 'Đang làm',
  completed: 'Hoàn thành',
  paused: 'Tạm hoãn',
  overdue: 'Quá hạn',
};

export const STATUS_WEIGHT: Record<TaskStatus, number> = {
  overdue: 5,
  in_progress: 4,
  todo: 3,
  paused: 2,
  completed: 1,
};

export const RECURRENCE_LABELS: Record<RecurrenceFrequency, string> = {
  none: 'Không lặp lại',
  daily: 'Hằng ngày',
  weekly: 'Hằng tuần',
  monthly: 'Hằng tháng',
  yearly: 'Hằng năm',
  custom_weekdays: 'Theo các thứ trong tuần',
};

export const WEEKDAY_SHORT_LABELS: { day: number; label: string }[] = [
  { day: 1, label: 'T2' },
  { day: 2, label: 'T3' },
  { day: 3, label: 'T4' },
  { day: 4, label: 'T5' },
  { day: 5, label: 'T6' },
  { day: 6, label: 'T7' },
  { day: 0, label: 'CN' },
];

export const DEFAULT_CATEGORIES: Omit<Category, 'createdAt' | 'updatedAt'>[] = [
  { id: 'work', name: 'Công việc', color: '#2563EB', isDefault: true },
  { id: 'study', name: 'Học tập', color: '#7C3AED', isDefault: true },
  { id: 'personal', name: 'Cá nhân', color: '#0D9488', isDefault: true },
  { id: 'health', name: 'Sức khỏe', color: '#16A34A', isDefault: true },
  { id: 'goal', name: 'Mục tiêu', color: '#D97706', isDefault: true },
  { id: 'habit', name: 'Thói quen', color: '#DB2777', isDefault: true },
];

export const COLOR_SWATCHES: string[] = [
  '#2563EB',
  '#7C3AED',
  '#0D9488',
  '#16A34A',
  '#D97706',
  '#DC2626',
  '#DB2777',
  '#475569',
];

export const PRIORITY_OPTIONS: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
export const STATUS_OPTIONS: TaskStatus[] = [
  'todo',
  'in_progress',
  'completed',
  'paused',
  'overdue',
];
export const RECURRENCE_OPTIONS: RecurrenceFrequency[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'custom_weekdays',
];

export const DEFAULT_RECURRENCE: RecurrenceRule = {
  frequency: 'none',
  weekdays: [],
  endDate: '',
};

export const DEFAULT_REMINDER: TaskReminder = {
  enabled: false,
  preset: 'custom',
  date: '',
  time: '',
};
