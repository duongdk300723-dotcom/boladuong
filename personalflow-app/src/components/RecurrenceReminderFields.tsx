import { Bell, Repeat } from 'lucide-react';
import React from 'react';
import {
  COLOR_SWATCHES,
  RECURRENCE_LABELS,
  RECURRENCE_OPTIONS,
  REMINDER_PRESET_LABELS,
  REMINDER_PRESET_OPTIONS,
  RecurrenceFrequency,
  RecurrenceRule,
  ReminderOffsetPreset,
  TaskReminder,
  WEEKDAY_SHORT_LABELS,
} from '../types/task';
import { formatShortDateVN } from '../utils/dateTime';
import { computeReminderDateTimeFromPreset } from '../utils/reminders';
import { TimeInput } from './TimeInput';

interface RecurrenceReminderFieldsProps {
  idPrefix: string;
  color: string;
  onChangeColor: (color: string) => void;
  recurrence: RecurrenceRule;
  onChangeRecurrence: (rule: RecurrenceRule) => void;
  reminder: TaskReminder;
  onChangeReminder: (reminder: TaskReminder) => void;
  taskDueDate?: string;
  taskStartTime?: string;
  taskDeadline?: string;
  reminderTimeError?: string;
  onReminderTimeError?: (err: string | undefined) => void;
}

export const RecurrenceReminderFields: React.FC<RecurrenceReminderFieldsProps> = ({
  idPrefix,
  color,
  onChangeColor,
  recurrence,
  onChangeRecurrence,
  reminder,
  onChangeReminder,
  taskDueDate = '',
  taskStartTime = '',
  taskDeadline = '',
  reminderTimeError,
  onReminderTimeError,
}) => {
  const toggleWeekday = (day: number) => {
    const exists = recurrence.weekdays.includes(day);
    const nextDays = exists
      ? recurrence.weekdays.filter((d) => d !== day)
      : [...recurrence.weekdays, day];
    onChangeRecurrence({ ...recurrence, weekdays: nextDays });
  };

  const activePreset: ReminderOffsetPreset = reminder.preset ?? 'custom';

  const handleToggleReminder = (checked: boolean) => {
    if (!checked) {
      onChangeReminder({ ...reminder, enabled: false });
      return;
    }
    const nextPreset: ReminderOffsetPreset =
      reminder.preset ?? (taskStartTime ? '15m' : 'custom');
    const computed = computeReminderDateTimeFromPreset(
      nextPreset,
      taskDueDate,
      taskStartTime,
      taskDeadline
    );
    onChangeReminder({
      enabled: true,
      preset: nextPreset,
      date: computed.date || reminder.date,
      time: computed.time || reminder.time,
    });
    onReminderTimeError?.(undefined);
  };

  const handleSelectPreset = (preset: ReminderOffsetPreset) => {
    const computed = computeReminderDateTimeFromPreset(
      preset,
      taskDueDate,
      taskStartTime,
      taskDeadline
    );
    onChangeReminder({
      enabled: true,
      preset,
      date: computed.date,
      time: computed.time,
    });
    onReminderTimeError?.(undefined);
  };

  const presetNeedsTime =
    reminder.enabled &&
    activePreset !== 'custom' &&
    activePreset !== '1d' &&
    !taskStartTime;

  const computedPreview =
    reminder.enabled && activePreset !== 'custom'
      ? computeReminderDateTimeFromPreset(
          activePreset,
          taskDueDate,
          taskStartTime,
          taskDeadline
        )
      : null;

  return (
    <div className="space-y-4">
      {/* Task Color */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Màu sắc đánh dấu (tùy chọn)
          </span>
          {color && (
            <button
              type="button"
              onClick={() => onChangeColor('')}
              className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Mặc định theo danh mục
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => onChangeColor(swatch)}
              aria-label={`Chọn màu ${swatch}`}
              className={`h-7 w-7 rounded-full border-2 transition-transform ${
                color === swatch
                  ? 'scale-110 border-slate-900 dark:border-white'
                  : 'border-transparent'
              }`}
              style={{ backgroundColor: swatch }}
            />
          ))}
          <input
            type="color"
            aria-label="Chọn màu tùy chỉnh cho công việc"
            value={color || '#2563EB'}
            onChange={(e) => onChangeColor(e.target.value)}
            className="h-7 w-8 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-slate-700"
          />
        </div>
      </div>

      {/* Recurrence */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-center gap-2">
          <Repeat className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
          <label
            htmlFor={`${idPrefix}-recurrence-freq`}
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Tần suất lặp lại
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <select
            id={`${idPrefix}-recurrence-freq`}
            value={recurrence.frequency}
            onChange={(e) =>
              onChangeRecurrence({
                ...recurrence,
                frequency: e.target.value as RecurrenceFrequency,
              })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {RECURRENCE_OPTIONS.map((freq) => (
              <option key={freq} value={freq}>
                {RECURRENCE_LABELS[freq]}
              </option>
            ))}
          </select>

          {recurrence.frequency !== 'none' && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-recurrence-end`}
                className="text-[11px] text-slate-500 dark:text-slate-400"
              >
                Kết thúc lặp lại (tùy chọn)
              </label>
              <input
                id={`${idPrefix}-recurrence-end`}
                type="date"
                value={recurrence.endDate}
                onChange={(e) =>
                  onChangeRecurrence({ ...recurrence, endDate: e.target.value })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          )}
        </div>

        {recurrence.frequency === 'custom_weekdays' && (
          <div>
            <span className="mb-1.5 block text-xs text-slate-500 dark:text-slate-400">
              Chọn các thứ trong tuần
            </span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT_LABELS.map((item) => {
                const selected = recurrence.weekdays.includes(item.day);
                return (
                  <button
                    key={item.day}
                    type="button"
                    onClick={() => toggleWeekday(item.day)}
                    className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Reminder with Preset Offsets & Custom */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <label className="flex cursor-pointer items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <Bell className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            Thiết lập nhắc nhở
          </span>
          <input
            type="checkbox"
            checked={reminder.enabled}
            onChange={(e) => handleToggleReminder(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
        </label>

        {reminder.enabled && (
          <div className="space-y-3">
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Chọn thời điểm nhắc
              </span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {REMINDER_PRESET_OPTIONS.map((preset) => {
                  const selected = activePreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {REMINDER_PRESET_LABELS[preset]}
                    </button>
                  );
                })}
              </div>
            </div>

            {presetNeedsTime && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                Vui lòng nhập <strong>Giờ bắt đầu</strong> ở phía trên để tự động tính thời điểm nhắc trước, hoặc chuyển sang <strong>Tùy chỉnh</strong>.
              </p>
            )}

            {computedPreview &&
              !computedPreview.needsStartTime &&
              computedPreview.date &&
              computedPreview.time && (
                <p className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
                  Thời gian nhắc dự kiến:{' '}
                  <strong className="font-mono">
                    {computedPreview.time}
                  </strong>{' '}
                  ngày{' '}
                  <strong>{formatShortDateVN(computedPreview.date)}</strong>
                </p>
              )}

            {activePreset === 'custom' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={`${idPrefix}-reminder-date`}
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Ngày nhắc
                  </label>
                  <input
                    id={`${idPrefix}-reminder-date`}
                    type="date"
                    value={reminder.date}
                    onChange={(e) =>
                      onChangeReminder({
                        ...reminder,
                        preset: 'custom',
                        date: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <TimeInput
                  id={`${idPrefix}-reminder-time`}
                  label="Giờ nhắc"
                  value={reminder.time}
                  onChange={(val) =>
                    onChangeReminder({
                      ...reminder,
                      preset: 'custom',
                      time: val,
                    })
                  }
                  error={reminderTimeError}
                  onValidationError={onReminderTimeError}
                  placeholder="08:00 hoặc 800"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
