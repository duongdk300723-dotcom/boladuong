import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Plus,
  Square,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Category,
  ChecklistItem,
  CreateTaskInput,
  DEFAULT_RECURRENCE,
  DEFAULT_REMINDER,
  PRIORITY_LABELS,
  PRIORITY_OPTIONS,
  RecurrenceRule,
  Task,
  TaskPriority,
  TaskReminder,
} from '../types/task';
import { findConflictingTasks } from '../utils/calendar';
import {
  formatTimeRangeVN,
  generateUniqueId,
  getTodayISO,
  getTomorrowISO,
  isEndTimeBeforeStartTime,
  parseAndNormalizeTime,
} from '../utils/dateTime';
import { RecurrenceReminderFields } from './RecurrenceReminderFields';
import { TimeInput } from './TimeInput';
import { computeReminderDateTimeFromPreset } from '../utils/reminders';

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  categories: Category[];
  defaultDate?: string;
  defaultStartTime?: string;
  allTasks?: Task[];
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  onCreateTask,
  categories,
  defaultDate,
  defaultStartTime,
  allTasks = [],
}) => {
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState<string>(defaultDate ?? getTodayISO());
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [category, setCategory] = useState<string>(categories[0]?.id ?? '');
  const [priority, setPriority] = useState<TaskPriority>('medium');

  // Optional expandable advanced fields
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState('');
  const [color, setColor] = useState('');
  const [notes, setNotes] = useState('');
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>({
    ...DEFAULT_RECURRENCE,
  });
  const [reminder, setReminder] = useState<TaskReminder>({ ...DEFAULT_REMINDER });

  const [titleError, setTitleError] = useState<string | undefined>();
  const [startTimeError, setStartTimeError] = useState<string | undefined>();
  const [endTimeError, setEndTimeError] = useState<string | undefined>();
  const [reminderTimeError, setReminderTimeError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const todayISO = getTodayISO();
  const tomorrowISO = getTomorrowISO();

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setDueDate(defaultDate ?? getTodayISO());
      setStartTime(defaultStartTime ?? '');
      setEndTime('');
      setCategory(categories[0]?.id ?? '');
      setPriority('medium');

      setShowAdvanced(false);
      setDescription('');
      setDeadline('');
      setColor('');
      setNotes('');
      setChecklist([]);
      setNewChecklistText('');
      setRecurrence({ ...DEFAULT_RECURRENCE });
      setReminder({ ...DEFAULT_REMINDER });

      setTitleError(undefined);
      setStartTimeError(undefined);
      setEndTimeError(undefined);
      setReminderTimeError(undefined);
      setSubmitError(undefined);
      setIsSubmitting(false);

      const timer = window.setTimeout(() => {
        titleInputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, defaultDate, defaultStartTime, categories]);

  const conflictingTasks = useMemo(() => {
    const parsedStart = parseAndNormalizeTime(startTime);
    if (!dueDate || !parsedStart.valid || !parsedStart.normalized) return [];
    const parsedEnd = parseAndNormalizeTime(endTime);
    return findConflictingTasks(
      {
        dueDate,
        startTime: parsedStart.normalized,
        endTime: parsedEnd.valid ? parsedEnd.normalized : '',
      },
      allTasks
    );
  }, [dueDate, startTime, endTime, allTasks]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAddChecklistItem = () => {
    const trimmed = newChecklistText.trim();
    if (!trimmed) return;
    setChecklist((prev) => [
      ...prev,
      { id: generateUniqueId(), text: trimmed, completed: false },
    ]);
    setNewChecklistText('');
  };

  const submitForm = async (keepOpen: boolean) => {
    setSubmitError(undefined);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Vui lòng nhập tên công việc.');
      titleInputRef.current?.focus();
      return;
    }

    const parsedStart = parseAndNormalizeTime(startTime);
    if (!parsedStart.valid) {
      setStartTimeError(parsedStart.error);
      return;
    }
    setStartTime(parsedStart.normalized);

    const parsedEnd = parseAndNormalizeTime(endTime);
    if (!parsedEnd.valid) {
      setEndTimeError(parsedEnd.error);
      return;
    }
    setEndTime(parsedEnd.normalized);

    if (
      parsedStart.normalized &&
      parsedEnd.normalized &&
      isEndTimeBeforeStartTime(parsedStart.normalized, parsedEnd.normalized)
    ) {
      setEndTimeError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }

    let normalizedReminder = { ...reminder };
    if (reminder.enabled) {
      const preset = reminder.preset ?? 'custom';
      if (preset !== 'custom') {
        const computed = computeReminderDateTimeFromPreset(
          preset,
          dueDate,
          parsedStart.normalized,
          deadline
        );
        if (computed.needsStartTime) {
          setReminderTimeError(
            'Cần nhập giờ bắt đầu hoặc chuyển nhắc nhở sang Tùy chỉnh.'
          );
          setShowAdvanced(true);
          return;
        }
        normalizedReminder = {
          enabled: true,
          preset,
          date: computed.date,
          time: computed.time,
        };
      } else if (reminder.time.trim()) {
        const parsedRem = parseAndNormalizeTime(reminder.time);
        if (!parsedRem.valid) {
          setReminderTimeError(parsedRem.error);
          setShowAdvanced(true);
          return;
        }
        normalizedReminder = {
          ...reminder,
          preset: 'custom',
          time: parsedRem.normalized,
        };
      }
    }

    const cleanedChecklist = checklist
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0);

    setIsSubmitting(true);

    try {
      await onCreateTask({
        title: trimmedTitle,
        description: description.trim(),
        dueDate,
        deadline,
        startTime: parsedStart.normalized,
        endTime: parsedEnd.normalized,
        category,
        color,
        priority,
        status: 'todo',
        checklist: cleanedChecklist,
        notes: notes.trim(),
        reminder: normalizedReminder,
        recurrence,
      });

      if (keepOpen) {
        setTitle('');
        setStartTime('');
        setEndTime('');
        setDescription('');
        setDeadline('');
        setColor('');
        setNotes('');
        setChecklist([]);
        setNewChecklistText('');
        setRecurrence({ ...DEFAULT_RECURRENCE });
        setReminder({ ...DEFAULT_REMINDER });
        setTitleError(undefined);
        setStartTimeError(undefined);
        setEndTimeError(undefined);
        setReminderTimeError(undefined);
        window.setTimeout(() => {
          titleInputRef.current?.focus();
        }, 20);
      } else {
        onClose();
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu công việc vào cơ sở dữ liệu cục bộ.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitForm(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl sm:pb-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
          <div>
            <h2
              id="quick-add-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Thêm nhanh công việc
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Nhập nhanh bằng bàn phím · Nhấn Enter để lưu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại thêm nhanh"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {/* Task Title */}
          <div>
            <label
              htmlFor="quick-add-task-title"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tên công việc <span className="text-red-500">*</span>
            </label>
            <input
              ref={titleInputRef}
              id="quick-add-task-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError && e.target.value.trim()) {
                  setTitleError(undefined);
                }
              }}
              placeholder="Ví dụ: Hoàn thành báo cáo tuần, Họp nhóm sản phẩm..."
              className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 sm:text-sm ${
                titleError
                  ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/20 dark:border-slate-700 dark:focus:border-blue-500'
              }`}
            />
            {titleError && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                {titleError}
              </p>
            )}
          </div>

          {/* Date with Today / Tomorrow shortcuts */}
          <div>
            <label
              htmlFor="quick-add-date"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Ngày thực hiện
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDueDate(todayISO)}
                className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  dueDate === todayISO
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setDueDate(tomorrowISO)}
                className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  dueDate === tomorrowISO
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                Ngày mai
              </button>
              <button
                type="button"
                onClick={() => setDueDate('')}
                className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  dueDate === ''
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                Không có ngày
              </button>
              <div className="relative min-w-[148px] flex-1">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="quick-add-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Start & End Time (Keyboard-friendly, end time NEVER auto-filled) */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TimeInput
                id="quick-add-start-time"
                label="Giờ bắt đầu (tùy chọn)"
                value={startTime}
                onChange={setStartTime}
                error={startTimeError}
                onValidationError={setStartTimeError}
                placeholder="08:30 hoặc 830"
              />
              <TimeInput
                id="quick-add-end-time"
                label="Giờ kết thúc (tùy chọn)"
                value={endTime}
                onChange={setEndTime}
                error={endTimeError}
                onValidationError={setEndTimeError}
                placeholder="14:30 hoặc 1430"
              />
            </div>
            {conflictingTasks.length > 0 && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Cảnh báo trùng lịch với:{' '}
                  {conflictingTasks
                    .map(
                      (t) =>
                        `${t.title} (${formatTimeRangeVN(t.startTime, t.endTime)})`
                    )
                    .join(', ')}
                </span>
              </div>
            )}
          </div>

          {/* Category & Priority */}
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="quick-add-category"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Danh mục
              </label>
              <select
                id="quick-add-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                <option value="">Không danh mục</option>
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Độ ưu tiên
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950 sm:grid-cols-4">
                {PRIORITY_OPTIONS.map((prio) => {
                  const active = priority === prio;
                  return (
                    <button
                      key={prio}
                      type="button"
                      onClick={() => setPriority(prio)}
                      className={`whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
                        active
                          ? prio === 'urgent'
                            ? 'bg-red-600 text-white shadow-sm'
                            : prio === 'high'
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {PRIORITY_LABELS[prio]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Expandable Advanced Info (Requirement G) */}
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 transition-colors hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              {showAdvanced
                ? 'Thu gọn thông tin nâng cao'
                : 'Mở rộng thông tin nâng cao (mô tả, deadline, lặp lại, checklist...)'}
            </button>

            {showAdvanced && (
              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="quick-add-description"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Mô tả
                  </label>
                  <textarea
                    id="quick-add-description"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Mô tả ngắn gọn mục tiêu hoặc phạm vi công việc..."
                    className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="quick-add-deadline"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Deadline (Hạn chót)
                  </label>
                  <input
                    id="quick-add-deadline"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <RecurrenceReminderFields
                  idPrefix="quick-add"
                  color={color}
                  onChangeColor={setColor}
                  recurrence={recurrence}
                  onChangeRecurrence={setRecurrence}
                  reminder={reminder}
                  onChangeReminder={setReminder}
                  taskDueDate={dueDate}
                  taskStartTime={startTime}
                  taskDeadline={deadline}
                  reminderTimeError={reminderTimeError}
                  onReminderTimeError={setReminderTimeError}
                />

                {/* Checklist */}
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Checklist
                  </span>
                  {checklist.length > 0 && (
                    <div className="mb-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {checklist.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 px-3 py-1.5"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setChecklist((prev) =>
                                prev.map((c) =>
                                  c.id === item.id
                                    ? { ...c, completed: !c.completed }
                                    : c
                                )
                              )
                            }
                            className="shrink-0 text-slate-400"
                          >
                            {item.completed ? (
                              <CheckSquare className="h-4 w-4 text-blue-600" />
                            ) : (
                              <Square className="h-4 w-4" />
                            )}
                          </button>
                          <span className="min-w-0 flex-1 truncate text-xs text-slate-800 dark:text-slate-200">
                            {item.text}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setChecklist((prev) =>
                                prev.filter((c) => c.id !== item.id)
                              )
                            }
                            className="text-slate-400 hover:text-red-500"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newChecklistText}
                      onChange={(e) => setNewChecklistText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddChecklistItem();
                        }
                      }}
                      placeholder="Thêm mục kiểm tra..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handleAddChecklistItem}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Thêm
                    </button>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label
                    htmlFor="quick-add-notes"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Ghi chú
                  </label>
                  <textarea
                    id="quick-add-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ghi chú thêm..."
                    className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          {submitError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {submitError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitForm(true)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Lưu & thêm tiếp
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
            >
              <Plus className="h-4 w-4" />
              {isSubmitting ? 'Đang lưu...' : 'Thêm công việc'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
