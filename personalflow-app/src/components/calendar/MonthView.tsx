import { AlertTriangle, Calendar, Check, Pencil, Plus } from 'lucide-react';
import React, { useMemo } from 'react';
import { Category, PRIORITY_LABELS, STATUS_LABELS, Task } from '../../types/task';
import {
  formatDurationVN,
  getConflictTaskIdsForDate,
  getMonthGridMondayFirst,
  getTaskDurationMinutes,
  getTasksForCalendarDate,
  WEEKDAY_NAMES_SHORT_MON,
} from '../../utils/calendar';
import {
  formatTimeRangeVN,
  formatVietnameseDateFull,
  parseLocalDateISO,
  resolveCategoryDisplay,
} from '../../utils/dateTime';

interface MonthViewProps {
  selectedDate: string;
  todayISO: string;
  tasks: Task[];
  categories: Category[];
  onSelectDate: (dateISO: string) => void;
  onOpenDayView: (dateISO: string) => void;
  onOpenQuickAdd: (date: string, startTime?: string) => void;
  onEditTask: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
}

export const MonthView: React.FC<MonthViewProps> = ({
  selectedDate,
  todayISO,
  tasks,
  categories,
  onSelectDate,
  onOpenDayView,
  onOpenQuickAdd,
  onEditTask,
  onToggleComplete,
}) => {
  const anchor = parseLocalDateISO(selectedDate) ?? new Date();
  const year = anchor.getFullYear();
  const monthIndex = anchor.getMonth();

  const cells = useMemo(
    () => getMonthGridMondayFirst(year, monthIndex),
    [year, monthIndex]
  );

  // Precompute tasks and conflict flags per cell ISO
  const cellDataMap = useMemo(() => {
    const map = new Map<
      string,
      { dayTasks: Task[]; hasConflict: boolean; isBusy: boolean }
    >();
    for (const cell of cells) {
      const dayTasks = getTasksForCalendarDate(tasks, cell.iso).sort((a, b) => {
        if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
        if (a.startTime) return -1;
        if (b.startTime) return 1;
        return a.title.localeCompare(b.title);
      });
      const conflicts = getConflictTaskIdsForDate(dayTasks);
      map.set(cell.iso, {
        dayTasks,
        hasConflict: conflicts.size > 0,
        isBusy: dayTasks.length >= 3,
      });
    }
    return map;
  }, [cells, tasks]);

  const selectedDayTasks = useMemo(() => {
    return getTasksForCalendarDate(tasks, selectedDate).sort((a, b) => {
      if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
      if (a.startTime) return -1;
      if (b.startTime) return 1;
      return a.title.localeCompare(b.title);
    });
  }, [tasks, selectedDate]);

  const selectedConflicts = useMemo(
    () => getConflictTaskIdsForDate(selectedDayTasks),
    [selectedDayTasks]
  );

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Month Calendar Grid */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-8">
        {/* Weekday Header (Mon -> Sun) */}
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900">
          {WEEKDAY_NAMES_SHORT_MON.map((dayName, idx) => (
            <div
              key={dayName}
              className={`py-2.5 text-center text-xs font-semibold ${
                idx >= 5
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {dayName}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7">
          {cells.map((cell) => {
            const info = cellDataMap.get(cell.iso) ?? {
              dayTasks: [],
              hasConflict: false,
              isBusy: false,
            };
            const isToday = cell.iso === todayISO;
            const isSelected = cell.iso === selectedDate;
            const count = info.dayTasks.length;

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => onSelectDate(cell.iso)}
                aria-label={`Ngày ${cell.dayNumber}, ${count} công việc`}
                className={`group flex min-h-[82px] flex-col justify-between border-b border-r border-slate-100 p-1.5 text-left transition-colors focus:outline-none dark:border-slate-800/80 sm:min-h-[104px] sm:p-2 ${
                  !cell.inCurrentMonth
                    ? 'bg-slate-50/60 text-slate-400 dark:bg-slate-950/40 dark:text-slate-600'
                    : isSelected
                    ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-500 dark:bg-blue-950/35 dark:ring-blue-500'
                    : 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/50'
                }`}
              >
                {/* Top row: Date number + Task count / Busy indicator */}
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums ${
                      isToday
                        ? 'bg-blue-600 text-white dark:bg-blue-500'
                        : isSelected
                        ? 'text-blue-700 dark:text-blue-300'
                        : cell.inCurrentMonth
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {cell.dayNumber}
                  </span>

                  {count > 0 && (
                    <div className="flex items-center gap-1">
                      {info.hasConflict && (
                        <AlertTriangle
                          aria-label="Có trùng lịch"
                          className="h-3 w-3 text-amber-500"
                        />
                      )}
                      <span
                        className={`font-mono text-[11px] font-medium tabular-nums ${
                          info.isBusy
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <span className="sm:hidden">{count}</span>
                        <span className="hidden sm:inline">{count} việc</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Desktop Previews (up to 3 items) */}
                <div className="mt-1 hidden w-full space-y-0.5 sm:block">
                  {info.dayTasks.slice(0, 3).map((t) => {
                    const cat = resolveCategoryDisplay(t.category, categories);
                    const dotColor = t.color || cat.color;
                    const isDone = t.status === 'completed';
                    return (
                      <div
                        key={t.id}
                        className={`flex items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] ${
                          isDone
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        {t.startTime && (
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                            {t.startTime}
                          </span>
                        )}
                        <span className="truncate">{t.title}</span>
                      </div>
                    );
                  })}
                  {count > 3 && (
                    <p className="px-1 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                      +{count - 3} công việc nữa
                    </p>
                  )}
                </div>

                {/* Mobile Activity Bar Indicator */}
                {count > 0 && (
                  <div className="mt-1 flex items-center gap-0.5 sm:hidden">
                    {Array.from({ length: Math.min(4, count) }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-1 flex-1 rounded-full ${
                          info.isBusy
                            ? 'bg-blue-600 dark:bg-blue-400'
                            : 'bg-slate-400 dark:bg-slate-500'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Detail Panel */}
      <aside
        aria-label="Chi tiết lịch ngày đã chọn"
        className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 xl:col-span-4 xl:self-start"
      >
        <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Lịch ngày đã chọn
              </p>
              <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                {formatVietnameseDateFull(anchor)}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenDayView(selectedDate)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Calendar className="h-3.5 w-3.5" />
              Mở Lịch ngày
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {selectedDayTasks.length} công việc
          </p>
        </div>

        {selectedConflicts.size > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Ngày này có {selectedConflicts.size} công việc bị trùng giờ.</span>
          </div>
        )}

        <div className="mt-3 flex-1">
          {selectedDayTasks.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Chưa có công việc nào
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Nhấn nút bên dưới để thêm công việc vào ngày này.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {selectedDayTasks.map((task) => {
                const cat = resolveCategoryDisplay(task.category, categories);
                const dotColor = task.color || cat.color;
                const isDone = task.status === 'completed';
                const hasConflict = selectedConflicts.has(task.id);
                const durationMin = getTaskDurationMinutes(task);
                const isDeadlineOnly =
                  !task.dueDate && task.deadline === selectedDate;

                return (
                  <li
                    key={task.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      hasConflict
                        ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                        : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleComplete(task)}
                        aria-label={
                          isDone
                            ? 'Đánh dấu chưa hoàn thành'
                            : 'Đánh dấu hoàn thành'
                        }
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          isDone
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                        }`}
                      >
                        {isDone && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </button>

                      <div
                        onClick={() => onEditTask(task)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <p
                          className={`text-sm font-medium ${
                            isDone
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {task.startTime ? (
                            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatTimeRangeVN(task.startTime, task.endTime)}
                              {durationMin !== null
                                ? ` (${formatDurationVN(durationMin)})`
                                : ''}
                            </span>
                          ) : (
                            <span>
                              {isDeadlineOnly ? 'Hạn chót' : 'Chưa có giờ'}
                            </span>
                          )}
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            {cat.name}
                          </span>
                          <span>• {PRIORITY_LABELS[task.priority]}</span>
                          <span>• {STATUS_LABELS[task.status]}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        aria-label={`Chỉnh sửa ${task.title}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenQuickAdd(selectedDate)}
          className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          <Plus className="h-4 w-4" />
          Thêm công việc cho ngày này
        </button>
      </aside>
    </div>
  );
};
