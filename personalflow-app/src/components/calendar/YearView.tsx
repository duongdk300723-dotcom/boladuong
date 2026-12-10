import React, { useMemo } from 'react';
import { Task } from '../../types/task';
import {
  formatDurationVN,
  getMonthGridMondayFirst,
  getTaskDurationMinutes,
  getTasksForCalendarDate,
  MONTH_NAMES_VN,
  WEEKDAY_NAMES_SHORT_MON,
} from '../../utils/calendar';

interface YearViewProps {
  year: number;
  todayISO: string;
  tasks: Task[];
  onSelectMonth: (year: number, monthIndex: number) => void;
  onSelectDay: (dateISO: string) => void;
}

export const YearView: React.FC<YearViewProps> = ({
  year,
  todayISO,
  tasks,
  onSelectMonth,
  onSelectDay,
}) => {
  const yearPrefix = `${year}-`;

  // Precompute stats for each month and the whole year
  const { monthStats, totalTasks, completedTasks, totalMinutes, busiestMonthIndex } =
    useMemo(() => {
      const stats = MONTH_NAMES_VN.map((name, monthIndex) => {
        const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
        const monthTasks = tasks.filter(
          (t) =>
            t.dueDate.startsWith(monthPrefix) ||
            (!t.dueDate && t.deadline.startsWith(monthPrefix))
        );
        const completed = monthTasks.filter((t) => t.status === 'completed').length;
        const scheduledMinutes = monthTasks.reduce((sum, t) => {
          const dur = getTaskDurationMinutes(t);
          return sum + (dur ?? (t.startTime ? 60 : 0));
        }, 0);

        return {
          name,
          monthIndex,
          total: monthTasks.length,
          completed,
          scheduledMinutes,
          cells: getMonthGridMondayFirst(year, monthIndex),
        };
      });

      const yearTasks = tasks.filter(
        (t) =>
          t.dueDate.startsWith(yearPrefix) ||
          (!t.dueDate && t.deadline.startsWith(yearPrefix))
      );

      let maxCount = 0;
      let busiest = -1;
      for (const m of stats) {
        if (m.total > maxCount) {
          maxCount = m.total;
          busiest = m.monthIndex;
        }
      }

      const yearMinutes = stats.reduce((acc, m) => acc + m.scheduledMinutes, 0);

      return {
        monthStats: stats,
        totalTasks: yearTasks.length,
        completedTasks: yearTasks.filter((t) => t.status === 'completed').length,
        totalMinutes: yearMinutes,
        busiestMonthIndex: busiest,
      };
    }, [tasks, year, yearPrefix]);

  const completionPct =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Year Overview Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng công việc năm {year}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {totalTasks}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Đã hoàn thành
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {completedTasks}
            <span className="ml-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
              ({completionPct}%)
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng giờ đã xếp lịch
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {totalMinutes > 0 ? formatDurationVN(totalMinutes) : '0g'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tháng bận rộn nhất
          </p>
          <p className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100">
            {busiestMonthIndex >= 0
              ? MONTH_NAMES_VN[busiestMonthIndex]
              : 'Chưa có dữ liệu'}
          </p>
        </div>
      </div>

      {/* 12 Months Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {monthStats.map((month) => {
          const isCurrentMonth =
            todayISO.startsWith(
              `${year}-${String(month.monthIndex + 1).padStart(2, '0')}-`
            );

          return (
            <div
              key={month.monthIndex}
              className={`flex flex-col rounded-xl border bg-white p-3.5 transition-colors dark:bg-slate-900 ${
                isCurrentMonth
                  ? 'border-blue-300 dark:border-blue-800'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {/* Month Card Header (clicks open Month View) */}
              <button
                type="button"
                onClick={() => onSelectMonth(year, month.monthIndex)}
                className="flex items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {month.name}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {month.total > 0 ? `${month.total} việc` : 'Trống'}
                </span>
              </button>

              {/* Weekday Mini Header */}
              <div className="mt-2.5 grid grid-cols-7 text-center text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {WEEKDAY_NAMES_SHORT_MON.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>

              {/* Mini Days Grid */}
              <div className="mt-1 grid grid-cols-7 gap-y-0.5 text-center">
                {month.cells.map((cell) => {
                  if (!cell.inCurrentMonth) {
                    return <span key={cell.iso} className="h-6" />;
                  }

                  const dayTasks = getTasksForCalendarDate(tasks, cell.iso);
                  const count = dayTasks.length;
                  const isToday = cell.iso === todayISO;

                  let intensityClass =
                    'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
                  if (isToday) {
                    intensityClass =
                      'bg-blue-600 font-semibold text-white dark:bg-blue-500';
                  } else if (count >= 3) {
                    intensityClass =
                      'bg-blue-100 font-semibold text-blue-800 hover:bg-blue-200 dark:bg-blue-900/60 dark:text-blue-200';
                  } else if (count > 0) {
                    intensityClass =
                      'bg-slate-100 font-medium text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100';
                  }

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => onSelectDay(cell.iso)}
                      title={`${cell.dayNumber}/${month.monthIndex + 1}: ${count} công việc`}
                      className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] tabular-nums transition-colors ${intensityClass}`}
                    >
                      {cell.dayNumber}
                    </button>
                  );
                })}
              </div>

              {/* Footer Action */}
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span className="tabular-nums">
                  Xong: {month.completed}/{month.total}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectMonth(year, month.monthIndex)}
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Xem tháng →
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
