import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { DayView } from '../components/calendar/DayView';
import { ListView } from '../components/calendar/ListView';
import { MonthView } from '../components/calendar/MonthView';
import { WeekView } from '../components/calendar/WeekView';
import { YearView } from '../components/calendar/YearView';
import { Category, Task } from '../types/task';
import {
  addDaysToISO,
  getWeekDatesMondayFirst,
  MONTH_NAMES_VN,
} from '../utils/calendar';
import {
  formatVietnameseDateFull,
  getTodayISO,
  parseLocalDateISO,
  toLocalDateISO,
} from '../utils/dateTime';

export type CalendarViewMode = 'day' | 'week' | 'month' | 'year' | 'list';

interface CalendarPageProps {
  tasks: Task[];
  categories: Category[];
  isLoading: boolean;
  onOpenQuickAdd: (defaultDate?: string, defaultStartTime?: string) => void;
  onToggleComplete: (task: Task) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onRescheduleTask: (
    task: Task,
    newDueDate: string,
    newStartTime: string,
    newEndTime: string
  ) => void;
}

const VIEW_MODES: { id: CalendarViewMode; label: string; shortLabel: string }[] = [
  { id: 'day', label: 'Lịch ngày', shortLabel: 'Ngày' },
  { id: 'week', label: 'Lịch tuần', shortLabel: 'Tuần' },
  { id: 'month', label: 'Lịch tháng', shortLabel: 'Tháng' },
  { id: 'year', label: 'Lịch năm', shortLabel: 'Năm' },
  { id: 'list', label: 'Danh sách', shortLabel: 'Danh sách' },
];

export const CalendarPage: React.FC<CalendarPageProps> = ({
  tasks,
  categories,
  isLoading,
  onOpenQuickAdd,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onRescheduleTask,
}) => {
  const todayISO = getTodayISO();
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);

  const parsedAnchor = parseLocalDateISO(selectedDate) ?? new Date();
  const activeYear = parsedAnchor.getFullYear();
  const activeMonth = parsedAnchor.getMonth();

  const handleNavigatePrev = () => {
    switch (viewMode) {
      case 'day':
        setSelectedDate(addDaysToISO(selectedDate, -1));
        break;
      case 'week':
        setSelectedDate(addDaysToISO(selectedDate, -7));
        break;
      case 'month': {
        const d = new Date(activeYear, activeMonth - 1, 1);
        setSelectedDate(toLocalDateISO(d));
        break;
      }
      case 'year': {
        const d = new Date(activeYear - 1, activeMonth, 1);
        setSelectedDate(toLocalDateISO(d));
        break;
      }
      case 'list':
        break;
    }
  };

  const handleNavigateNext = () => {
    switch (viewMode) {
      case 'day':
        setSelectedDate(addDaysToISO(selectedDate, 1));
        break;
      case 'week':
        setSelectedDate(addDaysToISO(selectedDate, 7));
        break;
      case 'month': {
        const d = new Date(activeYear, activeMonth + 1, 1);
        setSelectedDate(toLocalDateISO(d));
        break;
      }
      case 'year': {
        const d = new Date(activeYear + 1, activeMonth, 1);
        setSelectedDate(toLocalDateISO(d));
        break;
      }
      case 'list':
        break;
    }
  };

  const handleGoToday = () => {
    setSelectedDate(getTodayISO());
  };

  const periodHeading = useMemo(() => {
    switch (viewMode) {
      case 'day':
        return formatVietnameseDateFull(parsedAnchor);
      case 'week': {
        const week = getWeekDatesMondayFirst(selectedDate);
        const mon = parseLocalDateISO(week[0]) ?? parsedAnchor;
        const sun = parseLocalDateISO(week[6]) ?? parsedAnchor;
        const monStr = `${String(mon.getDate()).padStart(2, '0')}/${String(
          mon.getMonth() + 1
        ).padStart(2, '0')}`;
        const sunStr = `${String(sun.getDate()).padStart(2, '0')}/${String(
          sun.getMonth() + 1
        ).padStart(2, '0')}/${sun.getFullYear()}`;
        return `Tuần ${monStr} – ${sunStr}`;
      }
      case 'month':
        return `${MONTH_NAMES_VN[activeMonth]}, ${activeYear}`;
      case 'year':
        return `Năm ${activeYear}`;
      case 'list':
        return 'Danh sách lịch trình';
    }
  }, [viewMode, parsedAnchor, selectedDate, activeMonth, activeYear]);

  const todayButtonLabel = useMemo(() => {
    switch (viewMode) {
      case 'day':
        return 'Hôm nay';
      case 'week':
        return 'Tuần này';
      case 'month':
        return 'Tháng này';
      case 'year':
        return 'Năm nay';
      case 'list':
        return 'Hôm nay';
    }
  }, [viewMode]);

  return (
    <div className="space-y-5">
      {/* Page Header & View Mode Controls */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
              Lịch trình
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Đồng bộ trực tiếp với danh sách công việc trong IndexedDB (tuần bắt đầu từ Thứ Hai, giờ 24h).
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenQuickAdd(selectedDate)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm lịch mới</span>
          </button>
        </div>

        {/* Toolbar: Date Navigation + 5-Mode Switcher */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between">
          {/* Date Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
            {viewMode !== 'list' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleNavigatePrev}
                  aria-label="Khoảng thời gian trước"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleGoToday}
                  className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {todayButtonLabel}
                </button>
                <button
                  type="button"
                  onClick={handleNavigateNext}
                  aria-label="Khoảng thời gian tiếp theo"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <List className="h-4 w-4" />
              </div>
            )}

            <div className="flex items-center gap-2 pl-1">
              <CalendarDays className="hidden h-4 w-4 text-blue-600 dark:text-blue-400 sm:inline" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {periodHeading}
              </span>
            </div>
          </div>

          {/* 5-Mode Segmented Switcher (Mobile-optimized horizontal layout) */}
          <div
            role="tablist"
            aria-label="Chế độ xem lịch"
            className="grid grid-cols-5 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800 lg:inline-flex"
          >
            {VIEW_MODES.map((mode) => {
              const isActive = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setViewMode(mode.id)}
                  className={`rounded-md px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap transition-colors sm:px-3 ${
                    isActive
                      ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="sm:hidden">{mode.shortLabel}</span>
                  <span className="hidden sm:inline">{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Active View Body */}
      {isLoading ? (
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : (
        <>
          {viewMode === 'day' && (
            <DayView
              selectedDate={selectedDate}
              todayISO={todayISO}
              tasks={tasks}
              categories={categories}
              onOpenQuickAdd={(date, startTime) =>
                onOpenQuickAdd(date, startTime)
              }
              onEditTask={onEditTask}
              onToggleComplete={onToggleComplete}
              onRescheduleTask={onRescheduleTask}
            />
          )}

          {viewMode === 'week' && (
            <WeekView
              selectedDate={selectedDate}
              todayISO={todayISO}
              tasks={tasks}
              categories={categories}
              onSelectDateAndViewDay={(dateISO) => {
                setSelectedDate(dateISO);
                setViewMode('day');
              }}
              onOpenQuickAdd={(date, startTime) =>
                onOpenQuickAdd(date, startTime)
              }
              onEditTask={onEditTask}
              onToggleComplete={onToggleComplete}
              onRescheduleTask={onRescheduleTask}
            />
          )}

          {viewMode === 'month' && (
            <MonthView
              selectedDate={selectedDate}
              todayISO={todayISO}
              tasks={tasks}
              categories={categories}
              onSelectDate={setSelectedDate}
              onOpenDayView={(dateISO) => {
                setSelectedDate(dateISO);
                setViewMode('day');
              }}
              onOpenQuickAdd={(date, startTime) =>
                onOpenQuickAdd(date, startTime)
              }
              onEditTask={onEditTask}
              onToggleComplete={onToggleComplete}
            />
          )}

          {viewMode === 'year' && (
            <YearView
              year={activeYear}
              todayISO={todayISO}
              tasks={tasks}
              onSelectMonth={(yr, monthIndex) => {
                setSelectedDate(toLocalDateISO(new Date(yr, monthIndex, 1)));
                setViewMode('month');
              }}
              onSelectDay={(dateISO) => {
                setSelectedDate(dateISO);
                setViewMode('day');
              }}
            />
          )}

          {viewMode === 'list' && (
            <ListView
              todayISO={todayISO}
              tasks={tasks}
              categories={categories}
              onOpenQuickAdd={(date, startTime) =>
                onOpenQuickAdd(date, startTime)
              }
              onEditTask={onEditTask}
              onDeleteTask={onDeleteTask}
              onToggleComplete={onToggleComplete}
            />
          )}
        </>
      )}
    </div>
  );
};
