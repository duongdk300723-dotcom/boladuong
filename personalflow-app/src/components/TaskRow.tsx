import { Bell, Check, Pencil, Repeat, Trash2 } from 'lucide-react';
import React from 'react';
import {
  Category,
  PRIORITY_LABELS,
  STATUS_LABELS,
  Task,
  TaskPriority,
  TaskStatus,
} from '../types/task';
import {
  formatRecurrenceSummary,
  formatShortDateVN,
  formatTimeRangeVN,
  getTodayISO,
  isTaskOverdue,
  resolveCategoryDisplay,
} from '../utils/dateTime';

interface TaskRowProps {
  task: Task;
  categories: Category[];
  onToggleComplete: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  showStatusLabel?: boolean;
}

function getPriorityTextClass(priority: TaskPriority, isCompleted: boolean): string {
  if (isCompleted) return 'text-slate-400 dark:text-slate-500';
  switch (priority) {
    case 'urgent':
      return 'font-medium text-red-600 dark:text-red-400';
    case 'high':
      return 'font-medium text-amber-600 dark:text-amber-400';
    case 'medium':
      return 'text-slate-600 dark:text-slate-400';
    case 'low':
      return 'text-slate-500 dark:text-slate-400';
  }
}

function getStatusTextClass(status: TaskStatus, overdue: boolean): string {
  if (overdue || status === 'overdue') {
    return 'font-medium text-red-600 dark:text-red-400';
  }
  switch (status) {
    case 'in_progress':
      return 'font-medium text-blue-600 dark:text-blue-400';
    case 'paused':
      return 'font-medium text-amber-600 dark:text-amber-400';
    case 'completed':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'todo':
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

export const TaskRow: React.FC<TaskRowProps> = ({
  task,
  categories,
  onToggleComplete,
  onEdit,
  onDelete,
  showStatusLabel = false,
}) => {
  const isCompleted = task.status === 'completed';
  const todayISO = getTodayISO();
  const overdue = isTaskOverdue(task, todayISO);
  const deadlineOverdue = Boolean(
    task.deadline && task.deadline < todayISO && !isCompleted
  );

  const categoryDisplay = resolveCategoryDisplay(task.category, categories);
  const accentColor = task.color || categoryDisplay.color;

  const timeRange = formatTimeRangeVN(task.startTime, task.endTime);
  const recurrenceText = formatRecurrenceSummary(task.recurrence);
  const checklistDone = task.checklist.filter((item) => item.completed).length;
  const checklistTotal = task.checklist.length;

  const displayStatusText = overdue
    ? 'Quá hạn'
    : task.status !== 'todo' && task.status !== 'completed'
    ? STATUS_LABELS[task.status]
    : '';

  return (
    <div className="group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 sm:items-center sm:px-5">
      {/* Completion Toggle */}
      <button
        type="button"
        onClick={() => onToggleComplete(task)}
        aria-label={
          isCompleted
            ? `Đánh dấu chưa hoàn thành: ${task.title}`
            : `Đánh dấu hoàn thành: ${task.title}`
        }
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
            isCompleted
              ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
              : 'border-slate-300 bg-white group-hover:border-blue-500 dark:border-slate-600 dark:bg-slate-900'
          }`}
        >
          {isCompleted && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        </span>
      </button>

      {/* Main Content */}
      <button
        type="button"
        onClick={() => onEdit(task)}
        className="min-w-0 flex-1 text-left focus:outline-none"
      >
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            />
            <p
              className={`truncate text-sm font-medium ${
                isCompleted
                  ? 'text-slate-400 line-through dark:text-slate-500'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {task.title}
            </p>
          </div>
          {timeRange && (
            <span
              className={`hidden shrink-0 font-mono text-xs tabular-nums sm:inline ${
                isCompleted
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {timeRange}
            </span>
          )}
        </div>

        {task.description && (
          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
            {task.description}
          </p>
        )}

        {/* Clean Unboxed Metadata */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <span className={getPriorityTextClass(task.priority, isCompleted)}>
            {PRIORITY_LABELS[task.priority]}
          </span>
          <span aria-hidden="true">·</span>
          <span>{categoryDisplay.name}</span>

          {(showStatusLabel || overdue || task.status === 'paused') &&
            displayStatusText && (
              <>
                <span aria-hidden="true">·</span>
                <span className={getStatusTextClass(task.status, overdue)}>
                  {displayStatusText}
                </span>
              </>
            )}

          {task.dueDate && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={`tabular-nums ${
                  task.dueDate < todayISO && !isCompleted && task.status !== 'paused'
                    ? 'font-medium text-red-600 dark:text-red-400'
                    : ''
                }`}
              >
                {formatShortDateVN(task.dueDate)}
              </span>
            </>
          )}

          {task.deadline && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={`tabular-nums ${
                  deadlineOverdue
                    ? 'font-medium text-red-600 dark:text-red-400'
                    : ''
                }`}
              >
                Hạn chót {formatShortDateVN(task.deadline)}
              </span>
            </>
          )}

          {timeRange && (
            <>
              <span aria-hidden="true" className="sm:hidden">
                ·
              </span>
              <span className="font-mono tabular-nums sm:hidden">{timeRange}</span>
            </>
          )}

          {recurrenceText && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Repeat className="h-3 w-3" />
                {recurrenceText}
              </span>
            </>
          )}

          {task.reminder?.enabled && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Bell className="h-3 w-3" />
                {task.reminder.time || 'Nhắc nhở'}
              </span>
            </>
          )}

          {checklistTotal > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {checklistDone}/{checklistTotal} mục
              </span>
            </>
          )}

          {task.notes && (
            <>
              <span aria-hidden="true">·</span>
              <span>Có ghi chú</span>
            </>
          )}
        </div>
      </button>

      {/* Row Actions */}
      <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-60 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Chỉnh sửa: ${task.title}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <Pencil className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`Xóa: ${task.title}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
