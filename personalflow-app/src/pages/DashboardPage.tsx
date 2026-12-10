import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Timer,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { TaskRow } from '../components/TaskRow';
import { PlanningAssistantPanel } from '../components/assistant/PlanningAssistantPanel';
import { PlanningSuggestion } from '../types/assistant';
import {
  DashboardWidgetConfig,
  DashboardWidgetId,
  DEFAULT_DASHBOARD_WIDGETS,
} from '../types/dashboard';
import { FocusSession, TaskTimeLog } from '../types/focus';
import { Goal, GOAL_STATUS_LABELS } from '../types/goal';
import { Habit } from '../types/habit';
import {
  Category,
  NavSection,
  PRIORITY_WEIGHT,
  Task,
} from '../types/task';
import { addDaysToISO } from '../utils/calendar';
import {
  formatShortDateVN,
  formatTimeRangeVN,
  formatVietnameseDateFull,
  getTodayISO,
  getVietnameseGreeting,
  isTaskOverdue,
  resolveCategoryDisplay,
  toLocalDateISO,
} from '../utils/dateTime';
import { formatDurationSecondsVN } from '../utils/focusTime';
import { computeGoalMetrics } from '../utils/goals';
import { computeHabitStats } from '../utils/habits';

interface DashboardPageProps {
  tasks: Task[];
  categories: Category[];
  goals: Goal[];
  habits: Habit[];
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
  widgetLayout: DashboardWidgetConfig[];
  suggestions: PlanningSuggestion[];
  dismissedSuggestionsCount: number;
  isLoading: boolean;
  onOpenQuickAdd: (defaultDate?: string) => void;
  onToggleComplete: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onSetHabitLogCount: (habit: Habit, dateISO: string, nextCount: number) => Promise<Habit>;
  onUpdateWidgetLayout: (nextLayout: DashboardWidgetConfig[]) => void;
  onApplySuggestion: (suggestion: PlanningSuggestion) => Promise<void> | void;
  onDismissSuggestion: (suggestionId: string) => void;
  onRestoreDismissedSuggestions: () => void;
  onNavigate: (section: NavSection) => void;
}

function sortActiveTasks(a: Task, b: Task): number {
  if (a.status === 'completed' && b.status !== 'completed') return 1;
  if (a.status !== 'completed' && b.status === 'completed') return -1;

  if (a.startTime && b.startTime) {
    const tCmp = a.startTime.localeCompare(b.startTime);
    if (tCmp !== 0) return tCmp;
  } else if (a.startTime) {
    return -1;
  } else if (b.startTime) {
    return 1;
  }

  const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  if (pDiff !== 0) return pDiff;

  return b.createdAt.localeCompare(a.createdAt);
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  tasks,
  categories,
  goals,
  habits,
  focusSessions,
  taskTimeLogs,
  widgetLayout,
  suggestions,
  dismissedSuggestionsCount,
  isLoading,
  onOpenQuickAdd,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onSetHabitLogCount,
  onUpdateWidgetLayout,
  onApplySuggestion,
  onDismissSuggestion,
  onRestoreDismissedSuggestions,
  onNavigate,
}) => {
  const [dashboardTab, setDashboardTab] = useState<'overview' | 'assistant'>(
    'overview'
  );
  const [customizingLayout, setCustomizingLayout] = useState(false);

  const todayISO = getTodayISO();
  const greeting = getVietnameseGreeting();
  const fullDateVN = formatVietnameseDateFull();

  const {
    todayTasks,
    overdueTasks,
    incompleteTasks,
    completedTasks,
    dueSoonTasks,
    todaySchedule,
    todayCompletedCount,
    completionRate,
    activeGoalsWithMetrics,
    todayHabitsWithStats,
    todayPomodoroSec,
    todayPomodoroCount,
    todayStopwatchSec,
    todayFocusTotalSec,
  } = useMemo(() => {
    const todayList: Task[] = [];
    const overdueList: Task[] = [];
    const incompleteList: Task[] = [];
    const completedList: Task[] = [];
    const dueSoonList: Task[] = [];
    const threeDaysAheadISO = addDaysToISO(todayISO, 3);

    for (const task of tasks) {
      if (task.dueDate === todayISO) {
        todayList.push(task);
      }

      if (task.status === 'completed') {
        completedList.push(task);
      } else {
        incompleteList.push(task);
      }

      if (isTaskOverdue(task, todayISO)) {
        overdueList.push(task);
      } else if (task.status !== 'completed' && task.status !== 'paused') {
        const targetDate = task.deadline || task.dueDate;
        if (
          targetDate &&
          targetDate >= todayISO &&
          targetDate <= threeDaysAheadISO
        ) {
          dueSoonList.push(task);
        }
      }
    }

    todayList.sort(sortActiveTasks);
    overdueList.sort((a, b) => {
      const dateA = a.deadline || a.dueDate || '9999-99-99';
      const dateB = b.deadline || b.dueDate || '9999-99-99';
      const dCmp = dateA.localeCompare(dateB);
      if (dCmp !== 0) return dCmp;
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    });
    incompleteList.sort(sortActiveTasks);
    completedList.sort((a, b) => {
      const timeA = a.completedAt || a.updatedAt;
      const timeB = b.completedAt || b.updatedAt;
      return timeB.localeCompare(timeA);
    });
    dueSoonList.sort((a, b) => {
      const dA = a.deadline || a.dueDate || '9999-99-99';
      const dB = b.deadline || b.dueDate || '9999-99-99';
      const dCmp = dA.localeCompare(dB);
      if (dCmp !== 0) return dCmp;
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    });

    const scheduleList = todayList
      .filter((t) => Boolean(t.startTime))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    const completedToday = todayList.filter(
      (t) => t.status === 'completed'
    ).length;
    const rate =
      todayList.length > 0
        ? Math.round((completedToday / todayList.length) * 100)
        : 0;

    const goalsComputed = goals
      .map((goal) => ({
        goal,
        metrics: computeGoalMetrics(goal, tasks, todayISO),
      }))
      .filter((item) => item.metrics.status !== 'completed');

    const habitsComputed = habits
      .map((habit) => ({
        habit,
        stats: computeHabitStats(habit, todayISO),
      }))
      .filter((item) => item.stats.isTodayScheduled);

    const todayPomoSessions = focusSessions.filter(
      (s) =>
        s.phase === 'work' &&
        toLocalDateISO(new Date(s.startedAt)) === todayISO
    );
    const pomoSec = todayPomoSessions.reduce(
      (sum, s) => sum + s.actualDurationSec,
      0
    );
    const swSec = taskTimeLogs
      .filter((l) => toLocalDateISO(new Date(l.startedAt)) === todayISO)
      .reduce((sum, l) => sum + l.durationSec, 0);

    return {
      todayTasks: todayList,
      overdueTasks: overdueList,
      incompleteTasks: incompleteList,
      completedTasks: completedList,
      dueSoonTasks: dueSoonList,
      todaySchedule: scheduleList,
      todayCompletedCount: completedToday,
      completionRate: rate,
      activeGoalsWithMetrics: goalsComputed,
      todayHabitsWithStats: habitsComputed,
      todayPomodoroSec: pomoSec,
      todayPomodoroCount: todayPomoSessions.length,
      todayStopwatchSec: swSec,
      todayFocusTotalSec: pomoSec + swSec,
    };
  }, [tasks, goals, habits, focusSessions, taskTimeLogs, todayISO]);

  const orderedWidgets = useMemo(
    () => [...widgetLayout].sort((a, b) => a.order - b.order),
    [widgetLayout]
  );

  const visibleWidgets = useMemo(
    () => orderedWidgets.filter((w) => w.visible),
    [orderedWidgets]
  );

  const handleToggleWidgetVisible = (id: DashboardWidgetId) => {
    const next = orderedWidgets.map((w) =>
      w.id === id ? { ...w, visible: !w.visible } : w
    );
    onUpdateWidgetLayout(next);
  };

  const handleMoveWidget = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedWidgets.length) return;
    const copy = [...orderedWidgets];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    onUpdateWidgetLayout(copy.map((w, idx) => ({ ...w, order: idx })));
  };

  const handleResetLayout = () => {
    onUpdateWidgetLayout(DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })));
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-16 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-72 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
      </div>
    );
  }

  const renderWidget = (widget: DashboardWidgetConfig) => {
    switch (widget.id) {
      case 'today_overview':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            aria-label="Chỉ số tổng quan hôm nay"
            className="lg:col-span-2"
          >
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Công việc hôm nay
                </p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {todayTasks.length}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-blue-500"
                    style={{ width: `${completionRate}%` }}
                  />
                </div>
                <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Tiến độ {completionRate}%
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Đã hoàn thành
                </p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {completedTasks.length}
                </p>
                <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Hôm nay: {todayCompletedCount} việc
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Chưa hoàn thành
                </p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {incompleteTasks.length}
                </p>
                <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  Cần xử lý trong kỳ
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Quá hạn
                </p>
                <p
                  className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                    overdueTasks.length > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {overdueTasks.length}
                </p>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {overdueTasks.length > 0
                    ? 'Cần ưu tiên xử lý'
                    : 'Không có việc trễ'}
                </p>
              </div>

              <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:col-span-1">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Tập trung hôm nay
                </p>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {formatDurationSecondsVN(todayFocusTotalSec)}
                </p>
                <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {todayPomodoroCount} phiên Pomodoro
                </p>
              </div>
            </div>
          </section>
        );

      case 'planning_assistant':
        return (
          <div
            key={widget.id}
            data-widget-id={widget.id}
            className="lg:col-span-2"
          >
            <PlanningAssistantPanel
              suggestions={suggestions}
              dismissedCount={dismissedSuggestionsCount}
              onApplySuggestion={onApplySuggestion}
              onDismissSuggestion={onDismissSuggestion}
              onRestoreDismissed={onRestoreDismissedSuggestions}
              compact
              onOpenFullAssistant={() => setDashboardTab('assistant')}
            />
          </div>
        );

      case 'overdue_tasks':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className={`overflow-hidden rounded-xl border bg-white dark:bg-slate-900 ${
              overdueTasks.length > 0
                ? 'border-red-200 dark:border-red-900/50'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2
                  className={`text-sm font-semibold ${
                    overdueTasks.length > 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  Công việc quá hạn
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({overdueTasks.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Quản lý
              </button>
            </div>
            {overdueTasks.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Không có công việc quá hạn.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {overdueTasks.slice(0, 6).map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    categories={categories}
                    onToggleComplete={onToggleComplete}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                  />
                ))}
              </div>
            )}
          </section>
        );

      case 'today_tasks':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Công việc hôm nay
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({todayTasks.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenQuickAdd(todayISO)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm việc
              </button>
            </div>

            {todayTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-slate-300 dark:text-slate-700" />
                <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Chưa có công việc nào cho hôm nay
                </p>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd(todayISO)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm công việc đầu tiên
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {todayTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    categories={categories}
                    onToggleComplete={onToggleComplete}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                    showStatusLabel
                  />
                ))}
              </div>
            )}
          </section>
        );

      case 'today_schedule':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Lịch trình trong ngày
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({todaySchedule.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Mở Lịch
                <Clock className="h-3.5 w-3.5" />
              </button>
            </div>

            {todaySchedule.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Chưa có khung giờ cụ thể hôm nay
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Công việc hôm nay có giờ bắt đầu sẽ xuất hiện theo thứ tự tại đây.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {todaySchedule.map((task) => {
                  const isDone = task.status === 'completed';
                  const catDisplay = resolveCategoryDisplay(
                    task.category,
                    categories
                  );
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onEditTask(task)}
                      className="flex w-full items-start gap-3.5 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <span
                        className={`w-28 shrink-0 whitespace-nowrap font-mono text-xs tabular-nums ${
                          isDone
                            ? 'text-slate-400 dark:text-slate-500'
                            : 'font-medium text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {formatTimeRangeVN(task.startTime, task.endTime)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-sm font-medium ${
                            isDone
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {catDisplay.name}
                          {isDone ? ' · Đã xong' : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'due_soon_tasks':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Việc sắp đến hạn
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({dueSoonTasks.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Xem tất cả
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {dueSoonTasks.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <CalendarClock className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-700" />
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Không có công việc nào sắp đến hạn trong 3 ngày tới.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dueSoonTasks.slice(0, 5).map((task) => {
                  const targetDate = task.deadline || task.dueDate;
                  const catDisplay = resolveCategoryDisplay(
                    task.category,
                    categories
                  );
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onEditTask(task)}
                      className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {catDisplay.name}
                          {task.startTime
                            ? ` · ${formatTimeRangeVN(task.startTime, task.endTime)}`
                            : ''}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-amber-600 dark:text-amber-400">
                        {formatShortDateVN(targetDate)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'incomplete_tasks':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Công việc chưa hoàn thành
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({incompleteTasks.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Xem tất cả
              </button>
            </div>
            {incompleteTasks.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Tất cả công việc đã được hoàn thành.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {incompleteTasks.slice(0, 5).map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    categories={categories}
                    onToggleComplete={onToggleComplete}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                  />
                ))}
              </div>
            )}
          </section>
        );

      case 'completed_tasks':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Công việc đã hoàn thành
                </h2>
                <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
                  ({completedTasks.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Lịch sử
              </button>
            </div>
            {completedTasks.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Chưa có công việc nào được đánh dấu hoàn thành.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {completedTasks.slice(0, 5).map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    categories={categories}
                    onToggleComplete={onToggleComplete}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                  />
                ))}
              </div>
            )}
          </section>
        );

      case 'active_goals':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Mục tiêu đang theo đuổi
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  ({activeGoalsWithMetrics.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Mở Mục tiêu
              </button>
            </div>

            {activeGoalsWithMetrics.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Chưa có mục tiêu đang thực hiện.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeGoalsWithMetrics.slice(0, 4).map(({ goal, metrics }) => (
                  <div key={goal.id} className="space-y-2 px-5 py-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {goal.title}
                      </span>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                        {metrics.progressPercent}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          metrics.status === 'behind'
                            ? 'bg-red-600 dark:bg-red-500'
                            : 'bg-blue-600 dark:bg-blue-500'
                        }`}
                        style={{ width: `${metrics.progressPercent}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {GOAL_STATUS_LABELS[metrics.status]} · {metrics.completedTasks}/
                      {metrics.totalTasks} nhiệm vụ · {metrics.timeRemainingLabel}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'today_habits':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Thói quen hôm nay
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  (
                  {
                    todayHabitsWithStats.filter((h) => h.stats.todayCompleted)
                      .length
                  }
                  /{todayHabitsWithStats.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('habits')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Mở Thói quen
              </button>
            </div>

            {todayHabitsWithStats.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Không có thói quen cần thực hiện hôm nay.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {todayHabitsWithStats.map(({ habit, stats }) => {
                  const target = Math.max(1, habit.targetCount);
                  const nextCount = stats.todayCompleted
                    ? 0
                    : Math.min(target, stats.todayCount + 1);
                  return (
                    <div
                      key={habit.id}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {habit.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {stats.todayCount}/{target} lần · Chuỗi {stats.currentStreak} ngày
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void onSetHabitLogCount(habit, todayISO, nextCount)
                        }
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          stats.todayCompleted
                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {stats.todayCompleted ? 'Đã xong' : 'Đánh dấu'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'focus_time':
        return (
          <section
            key={widget.id}
            data-widget-id={widget.id}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Thời gian tập trung hôm nay
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('focus')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                Mở Tập trung
              </button>
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-100 px-2 py-5 text-center dark:divide-slate-800">
              <div className="px-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pomodoro
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {formatDurationSecondsVN(todayPomodoroSec)}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                  {todayPomodoroCount} phiên
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Bấm giờ việc
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatDurationSecondsVN(todayStopwatchSec)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Thực tế</p>
              </div>
              <div className="px-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tổng hôm nay
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatDurationSecondsVN(todayFocusTotalSec)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Đã ghi nhận</p>
              </div>
            </div>
          </section>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Tabs + Customize Button */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {fullDateVN}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            {greeting}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setDashboardTab('overview')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                dashboardTab === 'overview'
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Bảng điều khiển
            </button>
            <button
              type="button"
              onClick={() => setDashboardTab('assistant')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                dashboardTab === 'assistant'
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Trợ lý lập kế hoạch ({suggestions.length})
            </button>
          </div>

          {dashboardTab === 'overview' && (
            <button
              type="button"
              onClick={() => setCustomizingLayout((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                customizingLayout
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">Tùy chỉnh widget</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenQuickAdd(todayISO)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            <span className="whitespace-nowrap">Thêm nhanh công việc</span>
          </button>
        </div>
      </div>

      {/* Widget Layout Customization Panel (Show/Hide & Reorder) */}
      {dashboardTab === 'overview' && customizingLayout && (
        <section
          aria-label="Tùy chỉnh bố cục widget Dashboard"
          className="rounded-xl border border-blue-200 bg-white p-5 dark:border-blue-900/60 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ẩn, hiện và sắp xếp thứ tự widget
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Cấu hình được lưu tự động vào IndexedDB.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetLayout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Khôi phục mặc định
            </button>
          </div>

          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {orderedWidgets.map((widget, idx) => (
              <li
                key={widget.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    {widget.label}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {widget.description}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveWidget(idx, -1)}
                    aria-label={`Đưa ${widget.label} lên trên`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === orderedWidgets.length - 1}
                    onClick={() => handleMoveWidget(idx, 1)}
                    aria-label={`Đưa ${widget.label} xuống dưới`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleWidgetVisible(widget.id)}
                    aria-label={`${widget.visible ? 'Ẩn' : 'Hiện'} ${widget.label}`}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      widget.visible
                        ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {widget.visible ? (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        Đang hiện
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Đang ẩn
                      </>
                    )}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Main Content by Active Tab */}
      {dashboardTab === 'assistant' ? (
        <PlanningAssistantPanel
          suggestions={suggestions}
          dismissedCount={dismissedSuggestionsCount}
          onApplySuggestion={onApplySuggestion}
          onDismissSuggestion={onDismissSuggestion}
          onRestoreDismissed={onRestoreDismissedSuggestions}
        />
      ) : visibleWidgets.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Tất cả widget đang bị ẩn
          </p>
          <button
            type="button"
            onClick={handleResetLayout}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Hiện lại tất cả widget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {visibleWidgets.map((w) => renderWidget(w))}
        </div>
      )}
    </div>
  );
};
