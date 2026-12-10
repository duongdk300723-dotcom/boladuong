import {
  AlertTriangle,
  Check,
  Clock,
  GripVertical,
  Pencil,
  Plus,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Category, Task } from '../../types/task';
import {
  assignOverlapColumns,
  computeRescheduledTimes,
  formatDurationVN,
  formatHourLabel,
  getConflictTaskIdsForDate,
  getTaskDurationMinutes,
  getTasksForCalendarDate,
  HOURS_24,
} from '../../utils/calendar';
import {
  formatTimeRangeVN,
  formatVietnameseDateFull,
  parseLocalDateISO,
  resolveCategoryDisplay,
} from '../../utils/dateTime';

const HOUR_HEIGHT = 64; // px per hour

interface DayViewProps {
  selectedDate: string;
  todayISO: string;
  tasks: Task[];
  categories: Category[];
  onOpenQuickAdd: (date: string, startTime?: string) => void;
  onEditTask: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
  onRescheduleTask: (
    task: Task,
    newDate: string,
    newStartTime: string,
    newEndTime: string
  ) => void;
}

export const DayView: React.FC<DayViewProps> = ({
  selectedDate,
  todayISO,
  tasks,
  categories,
  onOpenQuickAdd,
  onEditTask,
  onToggleComplete,
  onRescheduleTask,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  const dayTasks = useMemo(
    () => getTasksForCalendarDate(tasks, selectedDate),
    [tasks, selectedDate]
  );

  const timedTasks = useMemo(
    () => dayTasks.filter((t) => Boolean(t.startTime)),
    [dayTasks]
  );

  const untimedTasks = useMemo(
    () => dayTasks.filter((t) => !t.startTime),
    [dayTasks]
  );

  const conflictIds = useMemo(
    () => getConflictTaskIdsForDate(dayTasks),
    [dayTasks]
  );

  const positionedBlocks = useMemo(
    () => assignOverlapColumns(timedTasks),
    [timedTasks]
  );

  // Track which hours already have any timed coverage so we can label free slots clearly
  const occupiedHours = useMemo(() => {
    const set = new Set<number>();
    for (const block of positionedBlocks) {
      const startH = Math.floor(block.startMin / 60);
      const endH = Math.floor(Math.max(block.startMin, block.endMin - 1) / 60);
      for (let h = startH; h <= endH; h++) {
        set.add(h);
      }
    }
    return set;
  }, [positionedBlocks]);

  const totalScheduledMinutes = useMemo(() => {
    return timedTasks.reduce((sum, t) => {
      const dur = getTaskDurationMinutes(t);
      return sum + (dur ?? 60);
    }, 0);
  }, [timedTasks]);

  // Scroll smoothly to morning window (07:00) or earliest task hour on date change
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    let targetHour = 7;
    if (positionedBlocks.length > 0) {
      const earliestHour = Math.floor(positionedBlocks[0].startMin / 60);
      targetHour = Math.max(0, Math.min(7, earliestHour - 1));
    }
    el.scrollTop = targetHour * HOUR_HEIGHT;
  }, [selectedDate]); // intentionally only when date switches

  const parsedDate = parseLocalDateISO(selectedDate) ?? new Date();
  const isToday = selectedDate === todayISO;
  const nowMinutes = useMemo(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }, [selectedDate]);

  const handleDropOnHour = (e: React.DragEvent, targetHour: number) => {
    e.preventDefault();
    setHoverHour(null);
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDraggingTaskId(null);
    if (!taskId) return;

    const dragged = tasks.find((t) => t.id === taskId);
    if (!dragged) return;

    const { startTime, endTime } = computeRescheduledTimes(dragged, targetHour);
    onRescheduleTask(dragged, selectedDate, startTime, endTime);
  };

  return (
    <div className="space-y-4">
      {/* Day Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {formatVietnameseDateFull(parsedDate)}
            </h2>
            {isToday && (
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                • Hôm nay
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">{dayTasks.length}</span> công việc trong ngày
            {totalScheduledMinutes > 0 && (
              <>
                {' '}• Tổng thời lượng có giờ:{' '}
                <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">
                  {formatDurationVN(totalScheduledMinutes)}
                </span>
              </>
            )}
          </p>
        </div>

        <p className="hidden text-xs text-slate-500 dark:text-slate-400 lg:block">
          Nhấn vào khung giờ trống để thêm nhanh hoặc kéo thả công việc để đổi giờ
        </p>
      </div>

      {/* Overlap Conflict Alert */}
      {conflictIds.size > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-medium">
              Cảnh báo trùng lịch ({conflictIds.size} công việc bị chồng thời gian)
            </p>
            <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-300/90">
              Các khung giờ trùng nhau được đánh dấu màu cam bên dưới. Bạn có thể kéo thả hoặc mở công việc để điều chỉnh lại giờ.
            </p>
          </div>
        </div>
      )}

      {/* Main Split: Untimed Section + 24h Timeline */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Untimed Tasks Area */}
        <section
          aria-label="Công việc chưa có giờ cụ thể"
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4 lg:self-start"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Chưa có giờ cụ thể
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">{untimedTasks.length}</span> công việc trong ngày
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenQuickAdd(selectedDate)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm
            </button>
          </div>

          {untimedTasks.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Không có công việc chưa xếp giờ trong ngày này.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {untimedTasks.map((task) => {
                const cat = resolveCategoryDisplay(task.category, categories);
                const dotColor = task.color || cat.color;
                const isCompleted = task.status === 'completed';
                const isDeadlineOnly = !task.dueDate && task.deadline === selectedDate;

                return (
                  <li
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', task.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggingTaskId(task.id);
                    }}
                    onDragEnd={() => {
                      setDraggingTaskId(null);
                      setHoverHour(null);
                    }}
                    className="group flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-slate-700"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleComplete(task)}
                      aria-label={
                        isCompleted ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'
                      }
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        isCompleted
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'border-slate-300 bg-white hover:border-blue-500 dark:border-slate-600 dark:bg-slate-900'
                      }`}
                    >
                      {isCompleted && <Check className="h-3 w-3 stroke-[2.5]" />}
                    </button>

                    <div
                      onClick={() => onEditTask(task)}
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <p
                        className={`text-sm font-medium leading-snug ${
                          isCompleted
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          {cat.name}
                        </span>
                        {isDeadlineOnly && (
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            • Hạn chót
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        title="Kéo thả vào khung giờ để xếp lịch"
                        className="hidden cursor-grab text-slate-400 lg:inline-flex"
                      >
                        <GripVertical className="h-4 w-4" />
                      </span>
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
        </section>

        {/* 24-Hour Timeline */}
        <section
          aria-label="Dòng thời gian theo giờ"
          className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Dòng thời gian 24 giờ
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {timedTasks.length} công việc có giờ
            </span>
          </div>

          <div
            ref={scrollContainerRef}
            className="relative max-h-[680px] overflow-y-auto"
          >
            <div
              className="relative"
              style={{ height: `${24 * HOUR_HEIGHT}px` }}
            >
              {/* Background Hourly Drop Zones */}
              {HOURS_24.map((hour) => {
                const hourStr = formatHourLabel(hour);
                const isOccupied = occupiedHours.has(hour);
                const isDropHover = hoverHour === hour;

                return (
                  <div
                    key={hour}
                    style={{
                      top: `${hour * HOUR_HEIGHT}px`,
                      height: `${HOUR_HEIGHT}px`,
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (hoverHour !== hour) setHoverHour(hour);
                    }}
                    onDragLeave={() => {
                      if (hoverHour === hour) setHoverHour(null);
                    }}
                    onDrop={(e) => handleDropOnHour(e, hour)}
                    className={`absolute inset-x-0 flex border-b border-slate-100 transition-colors dark:border-slate-800/80 ${
                      isDropHover
                        ? 'bg-blue-50/90 ring-1 ring-inset ring-blue-400 dark:bg-blue-950/40 dark:ring-blue-600'
                        : ''
                    }`}
                  >
                    {/* Hour Gutter */}
                    <div className="w-16 shrink-0 border-r border-slate-100 px-2 pt-2 text-right font-mono text-xs tabular-nums text-slate-400 dark:border-slate-800 dark:text-slate-500 sm:w-20 sm:px-3">
                      {hourStr}
                    </div>

                    {/* Clickable Free Slot */}
                    <button
                      type="button"
                      onClick={() => onOpenQuickAdd(selectedDate, hourStr)}
                      aria-label={`Thêm công việc lúc ${hourStr}`}
                      className="group flex flex-1 items-center justify-between px-3 text-left transition-colors hover:bg-slate-50/90 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-500 dark:hover:bg-slate-800/40"
                    >
                      {!isOccupied ? (
                        <span className="text-xs text-slate-400/90 group-hover:text-blue-600 dark:text-slate-600 dark:group-hover:text-blue-400">
                          Khoảng thời gian trống • Nhấn để thêm lúc {hourStr}
                        </span>
                      ) : (
                        <span className="text-xs text-transparent group-hover:text-blue-600 dark:group-hover:text-blue-400">
                          + Thêm lúc {hourStr}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}

              {/* Current Time Indicator Line */}
              {isToday && (
                <div
                  aria-hidden="true"
                  style={{ top: `${(nowMinutes / 60) * HOUR_HEIGHT}px` }}
                  className="pointer-events-none absolute left-16 right-0 z-20 flex items-center sm:left-20"
                >
                  <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-red-500" />
                  <div className="h-[1.5px] flex-1 bg-red-500/80" />
                </div>
              )}

              {/* Positioned Timed Task Blocks */}
              <div className="pointer-events-none absolute inset-y-0 left-16 right-2 sm:left-20 sm:right-3">
                {positionedBlocks.map(({ task, startMin, endMin, colIndex, colCount }) => {
                  const cat = resolveCategoryDisplay(task.category, categories);
                  const dotColor = task.color || cat.color;
                  const isCompleted = task.status === 'completed';
                  const hasConflict = conflictIds.has(task.id);
                  const durationMin = getTaskDurationMinutes(task);

                  const topPx = (startMin / 60) * HOUR_HEIGHT + 2;
                  const heightPx = Math.max(
                    36,
                    ((endMin - startMin) / 60) * HOUR_HEIGHT - 4
                  );
                  const widthPct = 100 / colCount;
                  const leftPct = colIndex * widthPct;

                  return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', task.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingTaskId(task.id);
                      }}
                      onDragEnd={() => {
                        setDraggingTaskId(null);
                        setHoverHour(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditTask(task);
                      }}
                      style={{
                        top: `${topPx}px`,
                        height: `${heightPx}px`,
                        left: `calc(${leftPct}% + 4px)`,
                        width: `calc(${widthPct}% - 8px)`,
                      }}
                      className={`pointer-events-auto absolute z-10 flex cursor-pointer flex-col justify-between overflow-hidden rounded-lg border px-2.5 py-1.5 shadow-sm transition-shadow hover:shadow-md ${
                        hasConflict
                          ? 'border-amber-400 bg-amber-50/95 dark:border-amber-600 dark:bg-amber-950/75'
                          : isCompleted
                          ? 'border-slate-200 bg-slate-100/95 dark:border-slate-700 dark:bg-slate-800/85'
                          : 'border-slate-200 bg-white/95 dark:border-slate-700 dark:bg-slate-800/95'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleComplete(task);
                            }}
                            aria-label={
                              isCompleted
                                ? 'Đánh dấu chưa hoàn thành'
                                : 'Đánh dấu hoàn thành'
                            }
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              isCompleted
                                ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                                : 'border-slate-300 bg-white hover:border-blue-500 dark:border-slate-600 dark:bg-slate-900'
                            }`}
                          >
                            {isCompleted && <Check className="h-3 w-3 stroke-[2.5]" />}
                          </button>

                          <div className="min-w-0">
                            <p
                              className={`truncate text-xs font-semibold sm:text-sm ${
                                isCompleted
                                  ? 'text-slate-400 line-through dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {task.title}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono tabular-nums">
                                {formatTimeRangeVN(task.startTime, task.endTime)}
                              </span>
                              {durationMin !== null && (
                                <span className="tabular-nums">
                                  ({formatDurationVN(durationMin)})
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: dotColor }}
                                />
                                {cat.name}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {hasConflict && (
                            <span
                              title="Công việc này bị trùng giờ với lịch khác"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Trùng lịch</span>
                            </span>
                          )}
                          <span className="hidden cursor-grab text-slate-400 lg:inline-flex">
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
