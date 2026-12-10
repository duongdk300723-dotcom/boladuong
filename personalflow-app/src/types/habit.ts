export type HabitFrequency = 'daily' | 'weekdays';

export interface Habit {
  id: string;
  name: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  frequency: HabitFrequency;
  weekdays: number[]; // Used when frequency === 'weekdays': 0 = CN, 1 = T2 ... 6 = T7
  restWeekdays: number[]; // Used when frequency === 'daily': recurring weekly off days
  targetCount: number; // Daily target completions (e.g., 1 time, or 8 glasses of water)
  reminderTime: string; // HH:MM (24h) or ''
  color: string;
  logs: Record<string, number>; // Map YYYY-MM-DD -> count completed
  restDates: string[]; // Explicit YYYY-MM-DD off/rest dates
  createdAt: string;
  updatedAt: string;
}

export type CreateHabitInput = {
  name: string;
  description?: string;
  startDate: string;
  frequency?: HabitFrequency;
  weekdays?: number[];
  restWeekdays?: number[];
  targetCount?: number;
  reminderTime?: string;
  color?: string;
};

export type UpdateHabitInput = Partial<Omit<Habit, 'id' | 'createdAt'>>;

export const HABIT_FREQUENCY_LABELS: Record<HabitFrequency, string> = {
  daily: 'Hằng ngày',
  weekdays: 'Theo các thứ trong tuần',
};
