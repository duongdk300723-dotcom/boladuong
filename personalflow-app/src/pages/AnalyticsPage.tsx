import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  CategoryPieChart,
  ColumnBarChart,
  ProgressChartsSection,
  TrendLineChart,
} from '../components/analytics/AnalyticsCharts';
import { FocusSession, TaskTimeLog } from '../types/focus';
import { Goal } from '../types/goal';
import { Habit } from '../types/habit';
import { Category, NavSection, Task } from '../types/task';
import {
  AnalyticsPeriod,
  computeAnalyticsReport,
} from '../utils/analytics';
import { addDaysToISO } from '../utils/calendar';
import { getTodayISO, parseLocalDateISO, toLocalDateISO } from '../utils/dateTime';
import { formatDurationSecondsVN } from '../utils/focusTime';

interface AnalyticsPageProps {
  tasks: Task[];
  categories: Category[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
  isLoading: boolean;
  onOpenQuickAdd: () => void;
  onNavigate: (section: NavSection) => void;
}

const PERIOD_TABS: { id: AnalyticsPeriod; label: string }[] = [
  { id: 'day', label: 'Ngày' },
  { id: 'week', label: 'Tuần' },
  { id: 'month', label: 'Tháng' },
  { id: 'custom', label: 'Tùy chỉnh' },
];

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  tasks,
  categories,
  goals,
  habits,
  focusSessions,
  taskTimeLogs,
  isLoading,
  onOpenQuickAdd,
  onNavigate,
}) => {
  const todayISO = getTodayISO();
  const [period, setPeriod] = useState<AnalyticsPeriod>('week');
  const [anchorISO, setAnchorISO] = useState<string>(todayISO);
  const [customFromISO, setCustomFromISO] = useState<string>(() =>
    addDaysToISO(todayISO, -6)
  );
  const [customToISO, setCustomToISO] = useState<string>(todayISO);

  const report = useMemo(
    () =>
      computeAnalyticsReport({
        tasks,
        categories,
        goals,
        habits,
        focusSessions,
        taskTimeLogs,
        period,
        anchorISO,
        customFromISO,
        customToISO,
      }),
    [
      tasks,
      categories,
      goals,
      habits,
      focusSessions,
      taskTimeLogs,
      period,
      anchorISO,
      customFromISO,
      customToISO,
    ]
  );

  const handleShiftPeriod = (direction: -1 | 1) => {
    if (period === 'day') {
      setAnchorISO((prev) => addDaysToISO(prev, direction));
    } else if (period === 'week') {
      setAnchorISO((prev) => addDaysToISO(prev, direction * 7));
    } else if (period === 'month') {
      const parsed = parseLocalDateISO(anchorISO) ?? new Date();
      const next = new Date(
        parsed.getFullYear(),
        parsed.getMonth() + direction,
        1
      );
      setAnchorISO(toLocalDateISO(next));
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-16 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Thống kê hiệu suất
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Báo cáo tổng hợp công việc, thời gian tập trung, mục tiêu và thói quen từ dữ liệu thực tế trong IndexedDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
            {PERIOD_TABS.map((tab) => {
              const active = period === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriod(tab.id)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Period Navigation & Custom Range Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        {period !== 'custom' ? (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleShiftPeriod(-1)}
                aria-label="Kỳ trước"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-44 text-center text-sm font-semibold text-slate-900 dark:text-slate-100">
                {report.periodLabel}
              </span>
              <button
                type="button"
                onClick={() => handleShiftPeriod(1)}
                aria-label="Kỳ sau"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {anchorISO !== todayISO && (
                <button
                  type="button"
                  onClick={() => setAnchorISO(todayISO)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Về hiện tại
                </button>
              )}
              <input
                type="date"
                value={anchorISO}
                onChange={(e) => {
                  if (e.target.value) setAnchorISO(e.target.value);
                }}
                aria-label="Chọn mốc ngày báo cáo"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Từ ngày</span>
                <input
                  type="date"
                  value={customFromISO}
                  onChange={(e) => {
                    if (e.target.value) setCustomFromISO(e.target.value);
                  }}
                  aria-label="Từ ngày"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Đến ngày</span>
                <input
                  type="date"
                  value={customToISO}
                  onChange={(e) => {
                    if (e.target.value) setCustomToISO(e.target.value);
                  }}
                  aria-label="Đến ngày"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>
            <span className="font-mono text-xs font-medium text-slate-600 dark:text-slate-300">
              {report.periodLabel}
            </span>
          </div>
        )}
      </div>

      {/* Global Empty Banner when IndexedDB has zero activity in range */}
      {!report.hasAnyDataInRange && (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <BarChart3 className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-base font-semibold text-slate-800 dark:text-slate-100">
            Chưa có dữ liệu hoạt động trong khoảng thời gian này
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Tất cả thống kê trên PersonalFlow được tính trực tiếp từ dữ liệu bạn tạo trong IndexedDB. Hãy thêm công việc, bật phiên Pomodoro hoặc theo dõi thói quen để xem báo cáo thực tế.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm công việc
            </button>
            <button
              type="button"
              onClick={() => onNavigate('focus')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Mở trang Tập trung
            </button>
          </div>
        </div>
      )}

      {/* 8 Real KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng số công việc
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {report.summary.totalTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Thuộc kỳ {report.periodLabel}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Công việc hoàn thành
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {report.summary.completedTasks}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Tỷ lệ: {report.summary.completionRate}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Công việc quá hạn
          </p>
          <p
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              report.summary.overdueTasks > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {report.summary.overdueTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {report.summary.overdueTasks > 0
              ? 'Cần xử lý sớm'
              : 'Không có việc trễ hạn'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tỷ lệ hoàn thành
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
            {report.summary.completionRate}%
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
              style={{ width: `${report.summary.completionRate}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Thời gian tập trung (Pomodoro)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatDurationSecondsVN(report.summary.focusSeconds)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {report.summary.pomodoroSessionsCount} phiên làm việc
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Thời gian thực tế làm việc
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatDurationSecondsVN(report.summary.actualWorkSeconds)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            Bấm giờ: {formatDurationSecondsVN(report.summary.stopwatchSeconds)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tiến độ mục tiêu trung bình
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {report.summary.averageGoalProgress}%
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {report.summary.completedGoalsCount}/{report.summary.totalGoalsCount}{' '}
            mục tiêu đạt
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tỷ lệ duy trì thói quen
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {report.summary.habitMaintenanceRate}%
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {report.summary.habitCompletedLogs}/
            {report.summary.habitScheduledTotal} lượt có lịch
          </p>
        </div>
      </div>

      {/* Charts Grid: Column Chart + Line Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ColumnBarChart
          buckets={report.buckets}
          hasData={report.hasTasksInRange}
        />
        <TrendLineChart
          buckets={report.buckets}
          hasTimeData={report.hasTimeTrackingInRange}
          hasHabitData={report.hasHabitsInRange}
        />
      </div>

      {/* Category Pie Chart + Priority / Goals / Habits Progress Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <CategoryPieChart
            byCategory={report.byCategory}
            totalTasks={report.summary.totalTasks}
          />
        </div>
        <div className="lg:col-span-7">
          <ProgressChartsSection
            byPriority={report.byPriority}
            hasTasks={report.hasTasksInRange}
            goalProgressList={report.goalProgressList}
            habitRateList={report.habitRateList}
          />
        </div>
      </div>
    </div>
  );
};
