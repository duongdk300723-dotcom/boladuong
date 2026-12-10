import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  Plus,
  Square,
  Trash2,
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
  STATUS_LABELS,
  STATUS_OPTIONS,
  Task,
  TaskPriority,
  TaskReminder,
  TaskStatus,
  UpdateTaskInput,
} from '../types/task';
import { findConflictingTasks } from '../utils/calendar';
import {
  formatShortDateVN,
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

interface TaskFormModalProps {
  isOpen: boolean;
  task: Task | null;
  categories: Category[];
  allTasks?: Task[];
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => Promise<void>;
  onUpdate: (id: string, patch: UpdateTaskInput) => Promise<void>;
  onRequestDelete?: (task: Task) => void;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  task,
  categories,
  allTasks = [],
  onClose,
  onCreate,
  onUpdate,
  onRequestDelete,
}) => {
  const titleRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('todo');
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
    if (!isOpen) return;

    if (task) {
      setTitle(task.title);
      setDescription(task.description ?? '');
      setDueDate(task.dueDate);
      setDeadline(task.deadline ?? '');
      setStartTime(task.startTime);
      setEndTime(task.endTime);
      setCategory(task.category);
      setColor(task.color ?? '');
      setPriority(task.priority);
      setStatus(task.status);
      setNotes(task.notes);
      setChecklist(task.checklist.map((item) => ({ ...item })));
      setRecurrence(
        task.recurrence
          ? {
              frequency: task.recurrence.frequency,
              weekdays: [...task.recurrence.weekdays],
              endDate: task.recurrence.endDate,
            }
          : { ...DEFAULT_RECURRENCE }
      );
      setReminder(
        task.reminder ? { ...task.reminder } : { ...DEFAULT_REMINDER }
      );
    } else {
      setTitle('');
      setDescription('');
      setDueDate(getTodayISO());
      setDeadline('');
      setStartTime('');
      setEndTime('');
      setCategory(categories[0]?.id ?? '');
      setColor('');
      setPriority('medium');
      setStatus('todo');
      setNotes('');
      setChecklist([]);
      setRecurrence({ ...DEFAULT_RECURRENCE });
      setReminder({ ...DEFAULT_REMINDER });
    }

    setNewChecklistText('');
    setTitleError(undefined);
    setStartTimeError(undefined);
    setEndTimeError(undefined);
    setReminderTimeError(undefined);
    setSubmitError(undefined);
    setIsSubmitting(false);

    const timer = window.setTimeout(() => {
      titleRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, task, categories]);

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

  const conflictingTasks = useMemo(() => {
    const parsedStart = parseAndNormalizeTime(startTime);
    if (!dueDate || !parsedStart.valid || !parsedStart.normalized) return [];
    const parsedEnd = parseAndNormalizeTime(endTime);
    return findConflictingTasks(
      {
        id: task?.id,
        dueDate,
        startTime: parsedStart.normalized,
        endTime: parsedEnd.valid ? parsedEnd.normalized : '',
        status,
      },
      allTasks
    );
  }, [task?.id, dueDate, startTime, endTime, status, allTasks]);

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

  const handleToggleChecklistItem = (id: string) => {
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
  };

  const handleUpdateChecklistText = (id: string, text: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, text } : item))
    );
  };

  const handleRemoveChecklistItem = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(undefined);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Vui lòng nhập tên công việc.');
      titleRef.current?.focus();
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
      if (task) {
        await onUpdate(task.id, {
          title: trimmedTitle,
          description: description.trim(),
          dueDate,
          deadline,
          startTime: parsedStart.normalized,
          endTime: parsedEnd.normalized,
          category,
          color,
          priority,
          status,
          notes: notes.trim(),
          checklist: cleanedChecklist,
          reminder: normalizedReminder,
          recurrence,
        });
      } else {
        await onCreate({
          title: trimmedTitle,
          description: description.trim(),
          dueDate,
          deadline,
          startTime: parsedStart.normalized,
          endTime: parsedEnd.normalized,
          category,
          color,
          priority,
          status,
          notes: notes.trim(),
          checklist: cleanedChecklist,
          reminder: normalizedReminder,
          recurrence,
        });
      }
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu thay đổi vào IndexedDB.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl sm:pb-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
          <h2
            id="task-form-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {task ? 'Chi tiết & chỉnh sửa công việc' : 'Tạo công việc mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {/* Title */}
          <div>
            <label
              htmlFor="task-form-title-input"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tên công việc <span className="text-red-500">*</span>
            </label>
            <input
              ref={titleRef}
              id="task-form-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError && e.target.value.trim()) setTitleError(undefined);
              }}
              placeholder="Nhập tên công việc..."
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

          {/* Description */}
          <div>
            <label
              htmlFor="task-form-description"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Mô tả
            </label>
            <textarea
              id="task-form-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả mục tiêu hoặc nội dung chính của công việc..."
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {/* Scheduled Date & Deadline */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="task-form-date"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Ngày thực hiện
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDueDate(todayISO)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    dueDate === todayISO
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => setDueDate(tomorrowISO)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    dueDate === tomorrowISO
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Ngày mai
                </button>
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    dueDate === ''
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Chưa lên lịch
                </button>
              </div>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="task-form-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-2.5 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="task-form-deadline"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Deadline (Hạn chót)
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDeadline(todayISO)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    deadline === todayISO
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => setDeadline(tomorrowISO)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    deadline === tomorrowISO
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Ngày mai
                </button>
                <button
                  type="button"
                  onClick={() => setDeadline('')}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    deadline === ''
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Không deadline
                </button>
              </div>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="task-form-deadline"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-2.5 font-mono text-xs tabular-nums text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Time */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TimeInput
                id="task-form-start-time"
                label="Giờ bắt đầu (tùy chọn)"
                value={startTime}
                onChange={setStartTime}
                error={startTimeError}
                onValidationError={setStartTimeError}
              />
              <TimeInput
                id="task-form-end-time"
                label="Giờ kết thúc (tùy chọn)"
                value={endTime}
                onChange={setEndTime}
                error={endTimeError}
                onValidationError={setEndTimeError}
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

          {/* Status, Priority, Category */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="task-form-status"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Trạng thái
              </label>
              <select
                id="task-form-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="task-form-priority"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Mức ưu tiên
              </label>
              <select
                id="task-form-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="task-form-category"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Danh mục
              </label>
              <select
                id="task-form-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                <option value="">Không danh mục</option>
              </select>
            </div>
          </div>

          {/* Color, Recurrence, Reminder */}
          <RecurrenceReminderFields
            idPrefix="task-form"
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
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Checklist
              </span>
              {checklist.length > 0 && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {checklist.filter((i) => i.completed).length}/{checklist.length}
                </span>
              )}
            </div>

            {checklist.length > 0 && (
              <div className="mb-2.5 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {checklist.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleChecklistItem(item.id)}
                      aria-label={
                        item.completed
                          ? 'Đánh dấu chưa hoàn thành mục'
                          : 'Đánh dấu hoàn thành mục'
                      }
                      className="shrink-0 text-slate-400 transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {item.completed ? (
                        <CheckSquare className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) =>
                        handleUpdateChecklistText(item.id, e.target.value)
                      }
                      className={`min-w-0 flex-1 bg-transparent text-sm focus:outline-none ${
                        item.completed
                          ? 'text-slate-400 line-through dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveChecklistItem(item.id)}
                      aria-label="Xóa mục kiểm tra"
                      className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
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
                placeholder="Thêm bước thực hiện nhỏ rồi nhấn Enter..."
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={handleAddChecklistItem}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm mục
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="task-form-notes"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Ghi chú
            </label>
            <textarea
              id="task-form-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Thêm ghi chú, đường dẫn hoặc lưu ý quan trọng..."
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          {task && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 dark:text-slate-500">
              <span className="tabular-nums">
                Tạo: {formatShortDateVN(task.createdAt.slice(0, 10))}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Chỉnh sửa: {formatShortDateVN(task.updatedAt.slice(0, 10))}
              </span>
            </div>
          )}

          {submitError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {submitError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              {task && onRequestDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestDelete(task);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                  Xóa
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
              >
                {isSubmitting
                  ? 'Đang lưu...'
                  : task
                  ? 'Lưu thay đổi'
                  : 'Tạo công việc'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
