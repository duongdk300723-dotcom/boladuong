import { X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  CreateHabitInput,
  Habit,
  HABIT_FREQUENCY_LABELS,
  HabitFrequency,
  UpdateHabitInput,
} from '../../types/habit';
import { COLOR_SWATCHES, WEEKDAY_SHORT_LABELS } from '../../types/task';
import { getTodayISO, parseAndNormalizeTime } from '../../utils/dateTime';
import { TimeInput } from '../TimeInput';

const HABIT_SUGGESTIONS: {
  name: string;
  description: string;
  targetCount: number;
  color: string;
}[] = [
  {
    name: 'Đọc sách',
    description: 'Đọc ít nhất 20 trang sách mỗi ngày',
    targetCount: 1,
    color: '#2563EB',
  },
  {
    name: 'Tập thể dục',
    description: 'Vận động 30 phút để duy trì sức khỏe',
    targetCount: 1,
    color: '#16A34A',
  },
  {
    name: 'Học ngoại ngữ',
    description: 'Ôn từ vựng và luyện nghe 20 phút',
    targetCount: 1,
    color: '#7C3AED',
  },
  {
    name: 'Uống đủ nước',
    description: 'Uống đủ 8 ly nước trong ngày',
    targetCount: 8,
    color: '#0D9488',
  },
  {
    name: 'Ngủ đúng giờ',
    description: 'Đi ngủ trước 23:00 hằng ngày',
    targetCount: 1,
    color: '#D97706',
  },
];

interface HabitFormModalProps {
  isOpen: boolean;
  habit: Habit | null;
  onClose: () => void;
  onCreate: (input: CreateHabitInput) => Promise<void>;
  onUpdate: (id: string, patch: UpdateHabitInput) => Promise<void>;
}

export const HabitFormModal: React.FC<HabitFormModalProps> = ({
  isOpen,
  habit,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const nameRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [frequency, setFrequency] = useState<HabitFrequency>('daily');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [restWeekdays, setRestWeekdays] = useState<number[]>([]);
  const [targetCount, setTargetCount] = useState<number>(1);
  const [reminderTime, setReminderTime] = useState('');
  const [reminderError, setReminderError] = useState<string | undefined>();
  const [color, setColor] = useState(COLOR_SWATCHES[3]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (habit) {
      setName(habit.name);
      setDescription(habit.description);
      setStartDate(habit.startDate || getTodayISO());
      setFrequency(habit.frequency);
      setWeekdays(
        habit.weekdays.length > 0 ? [...habit.weekdays] : [1, 2, 3, 4, 5]
      );
      setRestWeekdays([...habit.restWeekdays]);
      setTargetCount(habit.targetCount || 1);
      setReminderTime(habit.reminderTime);
      setColor(habit.color || COLOR_SWATCHES[3]);
    } else {
      setName('');
      setDescription('');
      setStartDate(getTodayISO());
      setFrequency('daily');
      setWeekdays([1, 2, 3, 4, 5]);
      setRestWeekdays([]);
      setTargetCount(1);
      setReminderTime('');
      setColor(COLOR_SWATCHES[3]);
    }
    setReminderError(undefined);
    setFormError(null);
    setIsSaving(false);

    const t = window.setTimeout(() => nameRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [isOpen, habit]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleDayInList = (day: number, list: number[], setter: (v: number[]) => void) => {
    setter(
      list.includes(day) ? list.filter((d) => d !== day) : [...list, day]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Vui lòng nhập tên thói quen.');
      nameRef.current?.focus();
      return;
    }

    if (frequency === 'weekdays' && weekdays.length === 0) {
      setFormError('Vui lòng chọn ít nhất một thứ trong tuần.');
      return;
    }

    const parsedRem = parseAndNormalizeTime(reminderTime);
    if (!parsedRem.valid) {
      setReminderError(parsedRem.error);
      return;
    }

    setIsSaving(true);
    try {
      if (habit) {
        await onUpdate(habit.id, {
          name: trimmedName,
          description: description.trim(),
          startDate,
          frequency,
          weekdays: frequency === 'weekdays' ? weekdays : [],
          restWeekdays: frequency === 'daily' ? restWeekdays : [],
          targetCount: Math.max(1, targetCount),
          reminderTime: parsedRem.normalized,
          color,
        });
      } else {
        await onCreate({
          name: trimmedName,
          description: description.trim(),
          startDate,
          frequency,
          weekdays: frequency === 'weekdays' ? weekdays : [],
          restWeekdays: frequency === 'daily' ? restWeekdays : [],
          targetCount: Math.max(1, targetCount),
          reminderTime: parsedRem.normalized,
          color,
        });
      }
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể lưu thói quen.'
      );
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2
            id="habit-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {habit ? 'Chỉnh sửa thói quen' : 'Tạo thói quen mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          {/* Quick Suggestion Fillers (only on creation) */}
          {!habit && (
            <div>
              <span className="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">
                Gợi ý nhanh:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {HABIT_SUGGESTIONS.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => {
                      setName(s.name);
                      setDescription(s.description);
                      setTargetCount(s.targetCount);
                      setColor(s.color);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    + {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="habit-name-input"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tên thói quen <span className="text-red-500">*</span>
            </label>
            <input
              ref={nameRef}
              id="habit-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Đọc sách, Tập thể dục, Uống đủ nước..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="habit-desc-input"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Mô tả
            </label>
            <textarea
              id="habit-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú ngắn về cách thực hiện thói quen..."
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="habit-start-date"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Ngày bắt đầu
              </label>
              <input
                id="habit-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="habit-target-count"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Mục tiêu số lần / ngày
              </label>
              <input
                id="habit-target-count"
                type="number"
                min={1}
                max={99}
                value={targetCount}
                onChange={(e) =>
                  setTargetCount(Math.max(1, Number(e.target.value) || 1))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Frequency */}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tần suất thực hiện
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
              {(['daily', 'weekdays'] as HabitFrequency[]).map((freq) => (
                <button
                  key={freq}
                  type="button"
                  onClick={() => setFrequency(freq)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    frequency === freq
                      ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {HABIT_FREQUENCY_LABELS[freq]}
                </button>
              ))}
            </div>
          </div>

          {/* Weekdays or Recurring Rest Days */}
          {frequency === 'weekdays' ? (
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Chọn các thứ thực hiện trong tuần
              </span>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_SHORT_LABELS.map((w) => {
                  const active = weekdays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() =>
                        toggleDayInList(w.day, weekdays, setWeekdays)
                      }
                      className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Ngày nghỉ cố định trong tuần (tùy chọn, không làm đứt streak)
              </span>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_SHORT_LABELS.map((w) => {
                  const isRest = restWeekdays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() =>
                        toggleDayInList(w.day, restWeekdays, setRestWeekdays)
                      }
                      className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                        isRest
                          ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Reminder Time */}
          <div>
            <TimeInput
              id="habit-reminder-time"
              label="Thời gian nhắc nhở hằng ngày (tùy chọn)"
              value={reminderTime}
              onChange={setReminderTime}
              error={reminderError}
              onValidationError={setReminderError}
              placeholder="21:00 hoặc 2100"
            />
          </div>

          {/* Color */}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Màu sắc
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Chọn màu ${swatch}`}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    color === swatch
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
            >
              {isSaving
                ? 'Đang lưu...'
                : habit
                ? 'Lưu thay đổi'
                : 'Tạo thói quen'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
