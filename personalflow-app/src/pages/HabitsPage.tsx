import {
  Bell,
  Calendar,
  Check,
  Coffee,
  Flame,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { HabitFormModal } from '../components/habits/HabitFormModal';
import { HabitMonthCalendar } from '../components/habits/HabitMonthCalendar';
import { CreateHabitInput, Habit, UpdateHabitInput } from '../types/habit';
import {
  getWeekDatesMondayFirst,
  WEEKDAY_NAMES_SHORT_MON,
} from '../utils/calendar';
import {
  formatShortDateVN,
  getTodayISO,
  parseLocalDateISO,
} from '../utils/dateTime';
import {
  computeHabitStats,
  formatHabitScheduleSummary,
  getHabitDayCount,
  getHabitDayState,
  isHabitCompletedOnDate,
  isHabitScheduledOnDate,
} from '../utils/habits';

interface HabitsPageProps {
  habits: Habit[];
  isLoading: boolean;
  onCreateHabit: (input: CreateHabitInput) => Promise<Habit>;
  onUpdateHabit: (id: string, patch: UpdateHabitInput) => Promise<Habit>;
  onSetHabitLogCount: (
    habit: Habit,
    dateISO: string,
    nextCount: number
  ) => Promise<Habit>;
  onToggleHabitRestDate: (habit: Habit, dateISO: string) => Promise<Habit>;
  onDeleteHabit: (habit: Habit) => void;
}

export const HabitsPage: React.FC<HabitsPageProps> = ({
  habits,
  isLoading,
  onCreateHabit,
  onUpdateHabit,
  onSetHabitLogCount,
  onToggleHabitRestDate,
  onDeleteHabit,
}) => {
  const todayISO = getTodayISO();
  const todayParsed = parseLocalDateISO(todayISO) ?? new Date();

  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [viewYear, setViewYear] = useState(todayParsed.getFullYear());
  const [viewMonthIndex, setViewMonthIndex] = useState(todayParsed.getMonth());

  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  const weekDates = useMemo(() => getWeekDatesMondayFirst(todayISO), [todayISO]);

  const habitsWithStats = useMemo(() => {
    return habits
      .map((habit) => ({
        habit,
        stats: computeHabitStats(habit, todayISO, viewYear, viewMonthIndex),
      }))
      .sort((a, b) => a.habit.createdAt.localeCompare(b.habit.createdAt));
  }, [habits, todayISO, viewYear, viewMonthIndex]);

  const selectedItem = useMemo(() => {
    if (habitsWithStats.length === 0) return null;
    const found = habitsWithStats.find((x) => x.habit.id === selectedHabitId);
    return found ?? habitsWithStats[0];
  }, [habitsWithStats, selectedHabitId]);

  const summary = useMemo(() => {
    let todayScheduled = 0;
    let todayCompleted = 0;
    let maxStreak = 0;
    let totalRateSum = 0;
    let rateCount = 0;

    for (const { stats } of habitsWithStats) {
      if (stats.isTodayScheduled) {
        todayScheduled++;
        if (stats.todayCompleted) todayCompleted++;
      }
      if (stats.currentStreak > maxStreak) maxStreak = stats.currentStreak;
      if (stats.overallScheduledElapsedDays > 0) {
        totalRateSum += stats.overallCompletionRate;
        rateCount++;
      }
    }

    const avgRate = rateCount > 0 ? Math.round(totalRateSum / rateCount) : 0;

    return {
      todayScheduled,
      todayCompleted,
      maxStreak,
      avgRate,
    };
  }, [habitsWithStats]);

  // 7-day weekly bar chart across all active habits (Mon -> Sun)
  const weeklyChartData = useMemo(() => {
    return weekDates.map((iso, idx) => {
      let scheduled = 0;
      let completed = 0;
      for (const { habit } of habitsWithStats) {
        if (isHabitScheduledOnDate(habit, iso)) {
          scheduled++;
          if (isHabitCompletedOnDate(habit, iso)) completed++;
        }
      }
      const pct = scheduled > 0 ? Math.round((completed / scheduled) * 100) : 0;
      const d = parseLocalDateISO(iso) ?? new Date();
      return {
        iso,
        label: WEEKDAY_NAMES_SHORT_MON[idx],
        dayLabel: `${d.getDate()}/${d.getMonth() + 1}`,
        scheduled,
        completed,
        pct,
        isFuture: iso > todayISO,
      };
    });
  }, [weekDates, habitsWithStats, todayISO]);

  const handleToggleDateCompletion = (habit: Habit, dateISO: string) => {
    if (dateISO > todayISO) return;
    if (habit.startDate && dateISO < habit.startDate) return;

    const current = getHabitDayCount(habit, dateISO);
    const target = Math.max(1, habit.targetCount);
    if (target === 1) {
      void onSetHabitLogCount(habit, dateISO, current >= 1 ? 0 : 1);
    } else {
      // Increment up to target; clicking once reached wraps back to 0 to allow easy uncheck
      const next = current >= target ? 0 : current + 1;
      void onSetHabitLogCount(habit, dateISO, next);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Thói quen
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Theo dõi duy trì chuỗi ngày (streak), cấu hình ngày nghỉ và xem lịch sử theo tuần, tháng.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingHabit(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          <Plus className="h-4 w-4" />
          <span className="whitespace-nowrap">Tạo thói quen</span>
        </button>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Hôm nay
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.todayCompleted}/{summary.todayScheduled}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Thói quen cần làm hôm nay
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Chuỗi cao nhất hiện tại
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {summary.maxStreak} ngày
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Không bị đứt vào ngày nghỉ
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng số thói quen
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {habits.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Đang lưu trong IndexedDB
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tỷ lệ hoàn thành chung
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.avgRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Trung bình các ngày đã qua
          </p>
        </div>
      </div>

      {/* Weekly Progress Bar Chart (only shown when habits exist) */}
      {habits.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Biểu đồ hoàn thành tuần này (T2 – CN)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Tỷ lệ thói quen đạt mục tiêu theo từng ngày
            </span>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-2 sm:gap-4">
            {weeklyChartData.map((bar) => (
              <div key={bar.iso} className="flex flex-col items-center">
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {bar.isFuture ? '–' : `${bar.pct}%`}
                </span>
                <div className="mt-1.5 flex h-24 w-full max-w-[36px] items-end overflow-hidden rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <div
                    className={`w-full rounded-md transition-all duration-300 ${
                      bar.iso === todayISO
                        ? 'bg-blue-600 dark:bg-blue-500'
                        : 'bg-emerald-500 dark:bg-emerald-500'
                    }`}
                    style={{
                      height: bar.isFuture
                        ? '0%'
                        : `${Math.max(bar.completed > 0 ? 12 : 0, bar.pct)}%`,
                    }}
                    title={`${bar.label} (${bar.dayLabel}): ${bar.completed}/${bar.scheduled}`}
                  />
                </div>
                <span
                  className={`mt-1.5 text-xs font-semibold ${
                    bar.iso === todayISO
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {bar.label}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-slate-400">
                  {bar.dayLabel}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Empty State or Master-Detail Habit Tracker */}
      {habitsWithStats.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <Flame className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            Chưa có thói quen nào được theo dõi
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Bắt đầu với những thói quen nhỏ như đọc sách, tập thể dục, học ngoại ngữ, uống đủ nước hoặc ngủ đúng giờ.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingHabit(null);
              setFormOpen(true);
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            Tạo thói quen đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Habit Cards + 7-Day Interactive Strip */}
          <div className="space-y-3 xl:col-span-7">
            {habitsWithStats.map(({ habit, stats }) => {
              const isSelected = selectedItem?.habit.id === habit.id;
              const accent = habit.color || '#16A34A';

              return (
                <div
                  key={habit.id}
                  onClick={() => setSelectedHabitId(habit.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedHabitId(habit.id);
                    }
                  }}
                  className={`cursor-pointer rounded-xl border bg-white p-4 transition-colors dark:bg-slate-900 ${
                    isSelected
                      ? 'border-blue-500 ring-1 ring-blue-500/30 dark:border-blue-500'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {/* Quick Today Check-in Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (stats.isTodayRest) {
                            void onToggleHabitRestDate(habit, todayISO);
                          } else {
                            handleToggleDateCompletion(habit, todayISO);
                          }
                        }}
                        aria-label={
                          stats.todayCompleted
                            ? `Bỏ đánh dấu ${habit.name} hôm nay`
                            : `Đánh dấu hoàn thành ${habit.name} hôm nay`
                        }
                        style={
                          stats.todayCompleted
                            ? { backgroundColor: accent, borderColor: accent }
                            : undefined
                        }
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          stats.todayCompleted
                            ? 'text-white'
                            : stats.isTodayRest
                            ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'border-slate-300 bg-white text-slate-400 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950'
                        }`}
                      >
                        {stats.todayCompleted ? (
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        ) : stats.isTodayRest ? (
                          <Coffee className="h-3.5 w-3.5" />
                        ) : (
                          <Check className="h-3.5 w-3.5 opacity-40" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                            {habit.name}
                          </h3>
                          {habit.targetCount > 1 && (
                            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              ({stats.todayCount}/{habit.targetCount} hôm nay)
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatHabitScheduleSummary(habit)}</span>
                          {habit.reminderTime && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Bell className="h-3 w-3" />
                                {habit.reminderTime}
                              </span>
                            </>
                          )}
                          <span>·</span>
                          <span className="font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                            Streak {stats.currentStreak} ngày
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">
                            Tỷ lệ {stats.overallCompletionRate}%
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Multi-count stepper or edit/delete */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex shrink-0 items-center gap-1"
                    >
                      {habit.targetCount > 1 && !stats.isTodayRest && (
                        <div className="mr-1 flex items-center rounded-lg border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() =>
                              void onSetHabitLogCount(
                                habit,
                                todayISO,
                                Math.max(0, stats.todayCount - 1)
                              )
                            }
                            aria-label="Giảm 1 lần"
                            className="p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void onSetHabitLogCount(
                                habit,
                                todayISO,
                                stats.todayCount + 1
                              )
                            }
                            aria-label="Tăng 1 lần"
                            className="p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingHabit(habit);
                          setFormOpen(true);
                        }}
                        aria-label={`Chỉnh sửa ${habit.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteHabit(habit)}
                        aria-label={`Xóa ${habit.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Weekly 7-Day Interactive Strip (Mon -> Sun) */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3.5 grid grid-cols-7 gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800"
                  >
                    {weekDates.map((iso, idx) => {
                      const state = getHabitDayState(habit, iso, todayISO);
                      const isToday = iso === todayISO;
                      const isDisabled =
                        state === 'before_start' || iso > todayISO;

                      let btnClass =
                        'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400';
                      let btnStyle: React.CSSProperties | undefined;

                      if (state === 'completed') {
                        btnStyle = {
                          backgroundColor: accent,
                          borderColor: accent,
                        };
                        btnClass = 'text-white font-semibold';
                      } else if (state === 'partial') {
                        btnClass =
                          'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-300';
                      } else if (state === 'rest') {
                        btnClass =
                          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300';
                      } else if (state === 'unscheduled') {
                        btnClass =
                          'border-slate-100 bg-slate-100/70 text-slate-400 dark:border-slate-800/60 dark:bg-slate-800/30 dark:text-slate-600';
                      } else if (state === 'before_start' || state === 'future') {
                        btnClass =
                          'border-transparent bg-slate-50/50 text-slate-300 dark:bg-slate-950/40 dark:text-slate-600';
                      }

                      return (
                        <button
                          key={iso}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => handleToggleDateCompletion(habit, iso)}
                          style={btnStyle}
                          title={`${WEEKDAY_NAMES_SHORT_MON[idx]} (${iso})`}
                          className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[11px] transition-colors disabled:cursor-not-allowed ${btnClass} ${
                            isToday ? 'ring-1 ring-blue-500' : ''
                          }`}
                        >
                          <span className="font-medium">
                            {WEEKDAY_NAMES_SHORT_MON[idx]}
                          </span>
                          <span className="mt-0.5 text-[10px]">
                            {state === 'completed'
                              ? '✓'
                              : state === 'rest'
                              ? 'Nghỉ'
                              : state === 'partial'
                              ? `${getHabitDayCount(habit, iso)}/${habit.targetCount}`
                              : '·'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Selected Habit Stats & Month Calendar */}
          {selectedItem && (
            <aside
              aria-label="Chi tiết và lịch tháng thói quen"
              className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-5 xl:self-start"
            >
              <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{
                          backgroundColor:
                            selectedItem.habit.color || '#16A34A',
                        }}
                      />
                      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {selectedItem.habit.name}
                      </h2>
                    </div>
                    {selectedItem.habit.description && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {selectedItem.habit.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Bắt đầu: {formatShortDateVN(selectedItem.habit.startDate)}
                  </span>
                  <span>
                    · Mục tiêu: {selectedItem.habit.targetCount} lần/ngày
                  </span>
                </div>

                {/* Today Primary Actions */}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedItem.stats.todayCompleted) {
                        void onSetHabitLogCount(selectedItem.habit, todayISO, 0);
                      } else {
                        void onSetHabitLogCount(
                          selectedItem.habit,
                          todayISO,
                          selectedItem.habit.targetCount
                        );
                      }
                    }}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      selectedItem.stats.todayCompleted
                        ? 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        : 'bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600'
                    }`}
                  >
                    {selectedItem.stats.todayCompleted ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Bỏ đánh dấu hôm nay
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Hoàn thành hôm nay
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void onToggleHabitRestDate(selectedItem.habit, todayISO)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      selectedItem.habit.restDates.includes(todayISO)
                        ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Coffee className="h-3.5 w-3.5" />
                    {selectedItem.habit.restDates.includes(todayISO)
                      ? 'Hủy ngày nghỉ'
                      : 'Nghỉ hôm nay'}
                  </button>
                </div>
              </div>

              {/* Streak & Progress Stats Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Streak hiện tại
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                    {selectedItem.stats.currentStreak} ngày
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Chuỗi dài nhất
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {selectedItem.stats.bestStreak} ngày
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tiến độ tuần
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {selectedItem.stats.weekCompletedDays}/
                    {selectedItem.stats.weekScheduledDays} ngày (
                    {selectedItem.stats.weekProgressPercent}%)
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tiến độ tháng
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {selectedItem.stats.monthCompletedDays}/
                    {selectedItem.stats.monthScheduledElapsedDays} ngày (
                    {selectedItem.stats.monthProgressPercent}%)
                  </p>
                </div>
              </div>

              {/* Monthly Visual History & Rest-Day Picker */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <HabitMonthCalendar
                  habit={selectedItem.habit}
                  todayISO={todayISO}
                  viewYear={viewYear}
                  viewMonthIndex={viewMonthIndex}
                  onChangeMonth={(yr, mIdx) => {
                    setViewYear(yr);
                    setViewMonthIndex(mIdx);
                  }}
                  onToggleDateCompletion={handleToggleDateCompletion}
                  onToggleDateRest={(h, dateISO) =>
                    void onToggleHabitRestDate(h, dateISO)
                  }
                />
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Habit Create / Edit Modal */}
      <HabitFormModal
        isOpen={formOpen}
        habit={editingHabit}
        onClose={() => {
          setFormOpen(false);
          setEditingHabit(null);
        }}
        onCreate={async (input) => {
          const created = await onCreateHabit(input);
          setSelectedHabitId(created.id);
        }}
        onUpdate={async (id, patch) => {
          await onUpdateHabit(id, patch);
        }}
      />
    </div>
  );
};
