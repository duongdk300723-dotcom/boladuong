import { AlertTriangle, Check, Plus } from 'lucide-react';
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
  getWeekDatesMondayFirst,
  HOURS_24,
  WEEKDAY_NAMES_SHORT_MON,
} from '../../utils/calendar';
import {
  formatTimeRangeVN,
  parseLocalDateISO,
  resolveCategoryDisplay,
} from '../../utils/dateTime';

const WEEK_HOUR_HEIGHT = 52; // px per hour

interface WeekViewProps {
  selectedDate: string;
  todayISO: string;
  tasks: Task[];
  categories: Category[];
  onSelectDateAndViewDay: (dateISO: string) => void;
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

export const WeekView: React.FC<WeekViewProps> = ({
  selectedDate,
  todayISO,
  tasks,
  categories,
  onSelectDateAndViewDay,
  onOpenQuickAdd,
  onEditTask,
  onToggleComplete,
  onRescheduleTask,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [hoverSlot, setHoverSlot] = useState<{ date: string; hour: number } | null>(
    null
  );

  const weekDates = useMemo(
    () => getWeekDatesMondayFirst(selectedDate),
    [selectedDate]
  );

  const dayMetaList = useMemo(() => {
    return weekDates.map((iso, idx) => {
      const dayTasks = getTasksForCalendarDate(tasks, iso);
      const untimed = dayTasks.filter((t) => !t.startTime);
      const timed = dayTasks.filter((t) => Boolean(t.startTime));
      const positioned = assignOverlapColumns(timed);
      const conflictIds = getConflictTaskIdsForDate(dayTasks);
      const totalDurationMin = timed.reduce((sum, t) => {
        return sum + (getTaskDurationMinutes(t) ?? 60);
      }, 0);
      const parsed = parseLocalDateISO(iso) ?? new Date();
      const isBusy = dayTasks.length >= 3 || totalDurationMin >= 240;

      return {
        iso,
        weekdayLabel: WEEKDAY_NAMES_SHORT_MON[idx],
        dayNumber: parsed.getDate(),
        monthNumber: parsed.getMonth() + 1,
        dayTasks,
        untimed,
        timed,
        positioned,
        conflictIds,
        totalDurationMin,
        isBusy,
      };
    });
  }, [weekDates, tasks]);

  const weekConflictCount = useMemo(
    () => dayMetaList.reduce((acc, d) => acc + d.conflictIds.size, 0),
    [dayMetaList]
  );

  const hasAnyUntimed = useMemo(
    () => dayMetaList.some((d) => d.untimed.length > 0),
    [dayMetaList]
  );

  // Scroll to 07:00 on week switch so core hours are immediately visible
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 7 * WEEK_HOUR_HEIGHT;
    }
  }, [weekDates[0]]);

  const handleDropOnCell = (
    e: React.DragEvent,
    targetDate: string,
    targetHour: number
  ) => {
    e.preventDefault();
    setHoverSlot(null);
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDraggingTaskId(null);
    if (!taskId) return;

    const dragged = tasks.find((t) => t.id === taskId);
    if (!dragged) return;

    const { startTime, endTime } = computeRescheduledTimes(dragged, targetHour);
    onRescheduleTask(dragged, targetDate, startTime, endTime);
  };

  return (
    <div className="space-y-4">
      {/* Week Conflict Warning */}
      {weekConflictCount > 0 && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Có lịch trùng trong tuần này ({weekConflictCount} công việc bị chồng giờ). Các thẻ trùng giờ được viền cam để bạn dễ kiểm tra.
          </span>
        </div>
      )}

      {/* Mobile Quick Day Selector (jumps directly to Day View if desired) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {dayMetaList.map((d) => {
          const isToday = d.iso === todayISO;
          return (
            <button
              key={d.iso}
              type="button"
              onClick={() => onSelectDateAndViewDay(d.iso)}
              className={`flex shrink-0 flex-col items-center rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                isToday
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <span className="font-medium">{d.weekdayLabel}</span>
              <span className="font-mono text-[11px] tabular-nums">
                {d.dayNumber}/{d.monthNumber}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Weekly Grid Container */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <div className="min-w-[840px]">
            {/* Sticky Day Columns Header (Mon -> Sun) */}
            <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-center border-r border-slate-200 px-2 py-2.5 text-[11px] font-medium text-slate-400 dark:border-slate-800">
                Giờ
              </div>
              {dayMetaList.map((d) => {
                const isToday = d.iso === todayISO;
                const isSelected = d.iso === selectedDate;
                return (
                  <div
                    key={d.iso}
                    className={`border-r border-slate-200 px-2 py-2.5 last:border-r-0 dark:border-slate-800 ${
                      isToday
                        ? 'bg-blue-50/70 dark:bg-blue-950/25'
                        : isSelected
                        ? 'bg-slate-100/60 dark:bg-slate-800/40'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectDateAndViewDay(d.iso)}
                        title="Mở lịch chi tiết của ngày này"
                        className="flex items-baseline gap-1.5 text-left hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {d.weekdayLabel}
                        </span>
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 font-mono text-xs font-semibold tabular-nums ${
                            isToday
                              ? 'bg-blue-600 text-white dark:bg-blue-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {d.dayNumber}/{d.monthNumber}
                        </span>
                      </button>

                      {d.conflictIds.size > 0 && (
                        <AlertTriangle
                          aria-label="Có lịch trùng"
                          className="h-3.5 w-3.5 shrink-0 text-amber-500"
                        />
                      )}
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums">
                        {d.dayTasks.length > 0 ? `${d.dayTasks.length} việc` : 'Trống'}
                      </span>
                      {d.totalDurationMin > 0 && (
                        <span
                          className={`font-mono tabular-nums ${
                            d.isBusy
                              ? 'font-semibold text-blue-600 dark:text-blue-400'
                              : ''
                          }`}
                        >
                          {formatDurationVN(d.totalDurationMin)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Untimed Row Across Week */}
            {hasAnyUntimed && (
              <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-950/30">
                <div className="flex items-start justify-center border-r border-slate-200 px-1.5 py-2 text-center text-[11px] font-medium text-slate-400 dark:border-slate-800">
                  Cả ngày
                </div>
                {dayMetaList.map((d) => (
                  <div
                    key={d.iso}
                    className="space-y-1 border-r border-slate-200 p-1.5 last:border-r-0 dark:border-slate-800"
                  >
                    {d.untimed.map((task) => {
                      const cat = resolveCategoryDisplay(task.category, categories);
                      const dotColor = task.color || cat.color;
                      const isDone = task.status === 'completed';
                      return (
                        <button
                          key={task.id}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', task.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggingTaskId(task.id);
                          }}
                          onDragEnd={() => {
                            setDraggingTaskId(null);
                            setHoverSlot(null);
                          }}
                          onClick={() => onEditTask(task)}
                          className={`flex w-full items-center gap-1.5 rounded border px-1.5 py-1 text-left text-[11px] transition-colors ${
                            isDone
                              ? 'border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-500'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate font-medium">{task.title}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {/* 24-Hour Scrollable Grid */}
            <div ref={scrollRef} className="max-h-[600px] overflow-y-auto">
              <div
                className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))]"
                style={{ height: `${24 * WEEK_HOUR_HEIGHT}px` }}
              >
                {/* Left Hour Axis */}
                <div className="relative border-r border-slate-200 dark:border-slate-800">
                  {HOURS_24.map((hour) => (
                    <div
                      key={hour}
                      style={{ height: `${WEEK_HOUR_HEIGHT}px` }}
                      className="border-b border-slate-100 pr-2 pt-1 text-right font-mono text-[11px] tabular-nums text-slate-400 dark:border-slate-800/70 dark:text-slate-500"
                    >
                      {formatHourLabel(hour)}
                    </div>
                  ))}
                </div>

                {/* 7 Day Columns */}
                {dayMetaList.map((d) => {
                  const isToday = d.iso === todayISO;
                  return (
                    <div
                      key={d.iso}
                      className={`relative border-r border-slate-200 last:border-r-0 dark:border-slate-800 ${
                        isToday ? 'bg-blue-50/20 dark:bg-blue-950/10' : ''
                      }`}
                    >
                      {/* 24 Hour Clickable/Droppable Cells */}
                      {HOURS_24.map((hour) => {
                        const hourStr = formatHourLabel(hour);
                        const isHover =
                          hoverSlot?.date === d.iso && hoverSlot?.hour === hour;
                        return (
                          <button
                            key={hour}
                            type="button"
                            onClick={() => onOpenQuickAdd(d.iso, hourStr)}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (
                                hoverSlot?.date !== d.iso ||
                                hoverSlot?.hour !== hour
                              ) {
                                setHoverSlot({ date: d.iso, hour });
                              }
                            }}
                            onDragLeave={() => {
                              if (
                                hoverSlot?.date === d.iso &&
                                hoverSlot?.hour === hour
                              ) {
                                setHoverSlot(null);
                              }
                            }}
                            onDrop={(e) => handleDropOnCell(e, d.iso, hour)}
                            aria-label={`Thêm công việc ngày ${d.dayNumber}/${d.monthNumber} lúc ${hourStr}`}
                            style={{ height: `${WEEK_HOUR_HEIGHT}px` }}
                            className={`group flex w-full items-center justify-center border-b border-slate-100 text-left transition-colors focus:outline-none dark:border-slate-800/70 ${
                              isHover
                                ? 'bg-blue-100/70 ring-1 ring-inset ring-blue-400 dark:bg-blue-950/50 dark:ring-blue-500'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <Plus className="h-3.5 w-3.5 text-transparent transition-colors group-hover:text-blue-500" />
                          </button>
                        );
                      })}

                      {/* Positioned Task Blocks for This Day */}
                      {d.positioned.map(
                        ({ task, startMin, endMin, colIndex, colCount }) => {
                          const cat = resolveCategoryDisplay(task.category, categories);
                          const dotColor = task.color || cat.color;
                          const isCompleted = task.status === 'completed';
                          const hasConflict = d.conflictIds.has(task.id);
                          const durationMin = getTaskDurationMinutes(task);

                          const topPx = (startMin / 60) * WEEK_HOUR_HEIGHT + 2;
                          const heightPx = Math.max(
                            28,
                            ((endMin - startMin) / 60) * WEEK_HOUR_HEIGHT - 4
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
                                setHoverSlot(null);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditTask(task);
                              }}
                              style={{
                                top: `${topPx}px`,
                                height: `${heightPx}px`,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                              }}
                              title={`${task.title} (${formatTimeRangeVN(
                                task.startTime,
                                task.endTime
                              )})`}
                              className={`absolute z-10 cursor-pointer overflow-hidden rounded-md border px-1.5 py-1 shadow-xs transition-shadow hover:z-20 hover:shadow-md ${
                                hasConflict
                                  ? 'border-amber-400 bg-amber-50/95 dark:border-amber-500 dark:bg-amber-950/80'
                                  : isCompleted
                                  ? 'border-slate-200 bg-slate-100/95 dark:border-slate-700 dark:bg-slate-800/85'
                                  : 'border-slate-200 bg-white/95 dark:border-slate-700 dark:bg-slate-800/95'
                              }`}
                            >
                              <div className="flex items-start gap-1">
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
                                  className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                    isCompleted
                                      ? 'border-blue-600 bg-blue-600 text-white'
                                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                                  }`}
                                >
                                  {isCompleted && (
                                    <Check className="h-2.5 w-2.5 stroke-[2.5]" />
                                  )}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`truncate text-[11px] font-semibold leading-tight ${
                                      isCompleted
                                        ? 'text-slate-400 line-through dark:text-slate-500'
                                        : 'text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {task.title}
                                  </p>
                                  <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: dotColor }}
                                    />
                                    <span className="truncate font-mono tabular-nums">
                                      {task.startTime}
                                      {durationMin !== null
                                        ? ` (${formatDurationVN(durationMin)})`
                                        : ''}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
