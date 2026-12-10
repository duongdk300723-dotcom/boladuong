import { ChevronLeft, ChevronRight, Coffee } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Habit } from '../../types/habit';
import {
  getMonthGridMondayFirst,
  MONTH_NAMES_VN,
  WEEKDAY_NAMES_SHORT_MON,
} from '../../utils/calendar';
import { getHabitDayCount, getHabitDayState } from '../../utils/habits';

type CalendarActionMode = 'complete' | 'rest';

interface HabitMonthCalendarProps {
  habit: Habit;
  todayISO: string;
  viewYear: number;
  viewMonthIndex: number;
  onChangeMonth: (year: number, monthIndex: number) => void;
  onToggleDateCompletion: (habit: Habit, dateISO: string) => void;
  onToggleDateRest: (habit: Habit, dateISO: string) => void;
}

export const HabitMonthCalendar: React.FC<HabitMonthCalendarProps> = ({
  habit,
  todayISO,
  viewYear,
  viewMonthIndex,
  onChangeMonth,
  onToggleDateCompletion,
  onToggleDateRest,
}) => {
  const [actionMode, setActionMode] = useState<CalendarActionMode>('complete');

  const cells = useMemo(
    () => getMonthGridMondayFirst(viewYear, viewMonthIndex),
    [viewYear, viewMonthIndex]
  );

  const handlePrevMonth = () => {
    if (viewMonthIndex === 0) onChangeMonth(viewYear - 1, 11);
    else onChangeMonth(viewYear, viewMonthIndex - 1);
  };

  const handleNextMonth = () => {
    if (viewMonthIndex === 11) onChangeMonth(viewYear + 1, 0);
    else onChangeMonth(viewYear, viewMonthIndex + 1);
  };

  const handleCellClick = (dateISO: string) => {
    if (habit.startDate && dateISO < habit.startDate) return;

    if (actionMode === 'rest') {
      onToggleDateRest(habit, dateISO);
      return;
    }

    if (dateISO > todayISO) return;
    onToggleDateCompletion(habit, dateISO);
  };

  return (
    <div className="space-y-3">
      {/* Month Navigation + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Tháng trước"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[115px] text-center text-sm font-semibold text-slate-900 dark:text-slate-100">
            {MONTH_NAMES_VN[viewMonthIndex]}, {viewYear}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Tháng sau"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setActionMode('complete')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              actionMode === 'complete'
                ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Đánh dấu
          </button>
          <button
            type="button"
            onClick={() => setActionMode('rest')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              actionMode === 'rest'
                ? 'bg-white text-amber-700 shadow-xs dark:bg-slate-900 dark:text-amber-300'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Coffee className="h-3 w-3" />
            Ngày nghỉ
          </button>
        </div>
      </div>

      {/* Weekday Header (Mon -> Sun) */}
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
        {WEEKDAY_NAMES_SHORT_MON.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          if (!cell.inCurrentMonth) {
            return (
              <div
                key={cell.iso}
                className="h-9 rounded-lg bg-slate-50/40 dark:bg-slate-950/30"
              />
            );
          }

          const state = getHabitDayState(habit, cell.iso, todayISO);
          const count = getHabitDayCount(habit, cell.iso);
          const isToday = cell.iso === todayISO;
          const isDisabled =
            state === 'before_start' ||
            (actionMode === 'complete' && cell.iso > todayISO);

          let style: React.CSSProperties | undefined;
          let cellClass =
            'border border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300';

          if (state === 'completed') {
            style = {
              backgroundColor: habit.color || '#16A34A',
              borderColor: habit.color || '#16A34A',
            };
            cellClass = 'text-white font-semibold border';
          } else if (state === 'partial') {
            cellClass =
              'border border-blue-300 bg-blue-50 text-blue-800 font-semibold dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200';
          } else if (state === 'rest') {
            cellClass =
              'border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300';
          } else if (state === 'unscheduled') {
            cellClass =
              'border border-slate-100 bg-slate-100/70 text-slate-400 dark:border-slate-800/60 dark:bg-slate-800/40 dark:text-slate-500';
          } else if (state === 'before_start' || state === 'future') {
            cellClass =
              'border border-transparent bg-slate-50/70 text-slate-300 dark:bg-slate-950/40 dark:text-slate-600';
          } else if (state === 'missed') {
            cellClass =
              'border border-slate-200 bg-slate-50 text-slate-500 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-400';
          }

          const stateTitleMap: Record<string, string> = {
            completed: `Đã hoàn thành (${count}/${habit.targetCount})`,
            partial: `Đang thực hiện (${count}/${habit.targetCount})`,
            rest: 'Ngày nghỉ (không tính bỏ lỡ)',
            unscheduled: 'Ngày không nằm trong lịch',
            missed: 'Chưa hoàn thành',
            pending_today: 'Chờ thực hiện hôm nay',
            before_start: 'Trước ngày bắt đầu',
            future: 'Ngày sắp tới',
          };

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={isDisabled}
              onClick={() => handleCellClick(cell.iso)}
              title={`${cell.iso}: ${stateTitleMap[state] ?? ''}`}
              style={style}
              className={`relative flex h-9 flex-col items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors disabled:cursor-not-allowed ${cellClass} ${
                isToday ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900' : ''
              }`}
            >
              <span>{cell.dayNumber}</span>
              {state === 'rest' && (
                <span className="text-[9px] font-sans leading-none">Nghỉ</span>
              )}
              {state === 'partial' && (
                <span className="text-[9px] leading-none">
                  {count}/{habit.targetCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: habit.color || '#16A34A' }}
          />
          Hoàn thành
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-amber-400 bg-amber-100 dark:bg-amber-950" />
          Ngày nghỉ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800" />
          Chưa làm / Không lịch
        </span>
      </div>
    </div>
  );
};
