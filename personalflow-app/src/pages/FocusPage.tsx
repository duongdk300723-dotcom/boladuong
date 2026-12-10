import {
  CheckCircle2,
  Clock,
  Coffee,
  FastForward,
  History,
  Pause,
  Play,
  SlidersHorizontal,
  Square,
  Timer,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  FocusSession,
  POMODORO_PHASE_LABELS,
  PomodoroPhase,
  PomodoroRuntimeState,
  PomodoroSettings,
  StopwatchRuntimeState,
  TaskTimeLog,
} from '../types/focus';
import { Task } from '../types/task';
import { formatShortDateVN, toLocalDateISO } from '../utils/dateTime';
import {
  computePomodoroRemainingMs,
  computeStopwatchElapsedMs,
  formatClockTimeVN,
  formatDurationSecondsVN,
  formatHHMMSS,
  formatMMSS,
} from '../utils/focusTime';

interface FocusPageProps {
  tasks: Task[];
  nowMs: number;
  isLoaded: boolean;
  pomodoroSettings: PomodoroSettings;
  pomodoroRuntime: PomodoroRuntimeState;
  stopwatchRuntime: StopwatchRuntimeState;
  focusSessions: FocusSession[];
  taskTimeLogs: TaskTimeLog[];
  onStartPomodoro: () => Promise<void>;
  onPausePomodoro: () => Promise<void>;
  onResumePomodoro: () => Promise<void>;
  onFinishPomodoro: () => Promise<void>;
  onSkipPomodoro: () => Promise<void>;
  onSwitchToBreak: (breakType?: 'short_break' | 'long_break') => Promise<void>;
  onSelectPhase: (phase: PomodoroPhase) => Promise<void>;
  onSelectPomodoroTask: (taskId: string) => Promise<void>;
  onUpdatePomodoroDurations: (settings: PomodoroSettings) => Promise<void>;
  onStartStopwatch: (taskId: string) => Promise<void>;
  onPauseStopwatch: () => Promise<void>;
  onResumeStopwatch: () => Promise<void>;
  onFinishStopwatch: () => Promise<void>;
}

export const FocusPage: React.FC<FocusPageProps> = ({
  tasks,
  nowMs,
  isLoaded,
  pomodoroSettings,
  pomodoroRuntime,
  stopwatchRuntime,
  focusSessions,
  taskTimeLogs,
  onStartPomodoro,
  onPausePomodoro,
  onResumePomodoro,
  onFinishPomodoro,
  onSkipPomodoro,
  onSwitchToBreak,
  onSelectPhase,
  onSelectPomodoroTask,
  onUpdatePomodoroDurations,
  onStartStopwatch,
  onPauseStopwatch,
  onResumeStopwatch,
  onFinishStopwatch,
}) => {
  const [showSettings, setShowSettings] = useState(false);
  const [workMinInput, setWorkMinInput] = useState(pomodoroSettings.workMinutes);
  const [shortBreakInput, setShortBreakInput] = useState(
    pomodoroSettings.shortBreakMinutes
  );
  const [longBreakInput, setLongBreakInput] = useState(
    pomodoroSettings.longBreakMinutes
  );

  const [selectedStopwatchTaskId, setSelectedStopwatchTaskId] = useState<string>(
    () => stopwatchRuntime.taskId || ''
  );

  useEffect(() => {
    setWorkMinInput(pomodoroSettings.workMinutes);
    setShortBreakInput(pomodoroSettings.shortBreakMinutes);
    setLongBreakInput(pomodoroSettings.longBreakMinutes);
  }, [pomodoroSettings]);

  useEffect(() => {
    if (stopwatchRuntime.taskId) {
      setSelectedStopwatchTaskId(stopwatchRuntime.taskId);
    } else if (!selectedStopwatchTaskId && tasks.length > 0) {
      const firstActive = tasks.find((t) => t.status !== 'completed') ?? tasks[0];
      if (firstActive) setSelectedStopwatchTaskId(firstActive.id);
    }
  }, [stopwatchRuntime.taskId, tasks, selectedStopwatchTaskId]);

  const remainingMs = computePomodoroRemainingMs(pomodoroRuntime, nowMs);
  const totalPlannedMs = Math.max(1000, pomodoroRuntime.plannedDurationSec * 1000);
  const progressRatio = Math.min(
    1,
    Math.max(0, (totalPlannedMs - remainingMs) / totalPlannedMs)
  );

  const stopwatchElapsedMs = computeStopwatchElapsedMs(stopwatchRuntime, nowMs);

  const activeTaskOptions = useMemo(() => {
    return [...tasks].sort((a, b) => {
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      return a.title.localeCompare(b.title);
    });
  }, [tasks]);

  const {
    completedWorkCount,
    todayWorkCount,
    totalWorkFocusSec,
  } = useMemo(() => {
    const todayPrefix = toLocalDateISO(new Date());
    const completedWorks = focusSessions.filter(
      (s) => s.phase === 'work' && s.completed
    );
    const todayWorks = completedWorks.filter(
      (s) => toLocalDateISO(new Date(s.startedAt)) === todayPrefix
    );
    const totalSec = completedWorks.reduce(
      (sum, s) => sum + s.actualDurationSec,
      0
    );
    return {
      completedWorkCount: completedWorks.length,
      todayWorkCount: todayWorks.length,
      totalWorkFocusSec: totalSec,
    };
  }, [focusSessions]);

  const taskDurationTotals = useMemo(() => {
    const map = new Map<
      string,
      { taskId: string; taskTitle: string; totalSec: number; sessions: number }
    >();
    for (const log of taskTimeLogs) {
      const existing = map.get(log.taskId);
      const latestTitle =
        tasks.find((t) => t.id === log.taskId)?.title || log.taskTitle;
      if (existing) {
        existing.totalSec += log.durationSec;
        existing.sessions += 1;
        existing.taskTitle = latestTitle;
      } else {
        map.set(log.taskId, {
          taskId: log.taskId,
          taskTitle: latestTitle,
          totalSec: log.durationSec,
          sessions: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalSec - a.totalSec);
  }, [taskTimeLogs, tasks]);

  const handleSaveDurations = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdatePomodoroDurations({
      workMinutes: workMinInput,
      shortBreakMinutes: shortBreakInput,
      longBreakMinutes: longBreakInput,
    });
    setShowSettings(false);
  };

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  if (!isLoaded) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70 lg:col-span-6" />
          <div className="h-96 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70 lg:col-span-6" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            Tập trung
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Đồng hồ Pomodoro và bộ đếm thời gian công việc dựa trên mốc thời gian thực tế, tự khôi phục khi tải lại trang.
          </p>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Phiên Pomodoro hoàn thành
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {completedWorkCount}
            <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
              ({todayWorkCount} hôm nay)
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng thời gian tập trung Pomodoro
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
            {formatDurationSecondsVN(totalWorkFocusSec)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Phiên bấm giờ công việc đã lưu
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {taskTimeLogs.length}
          </p>
        </div>
      </div>

      {/* Main Split: Module A (Pomodoro) + Module B (Task Time Tracker) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* MODULE A: POMODORO */}
        <section
          aria-label="Đồng hồ Pomodoro"
          className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Timer className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Pomodoro
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Tùy chỉnh thời gian
            </button>
          </div>

          {/* Custom Duration Settings Form */}
          {showSettings && (
            <form
              onSubmit={handleSaveDurations}
              className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Làm việc (phút)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={workMinInput}
                    onChange={(e) =>
                      setWorkMinInput(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Nghỉ ngắn (phút)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={shortBreakInput}
                    onChange={(e) =>
                      setShortBreakInput(
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Nghỉ dài (phút)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={longBreakInput}
                    onChange={(e) =>
                      setLongBreakInput(
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mặc định: 25 / 5 / 15 phút
                </span>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
                >
                  Lưu thời gian
                </button>
              </div>
            </form>
          )}

          {/* Phase Selector Tabs */}
          <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(['work', 'short_break', 'long_break'] as PomodoroPhase[]).map(
              (phase) => {
                const active = pomodoroRuntime.phase === phase;
                return (
                  <button
                    key={phase}
                    type="button"
                    disabled={pomodoroRuntime.status !== 'idle'}
                    onClick={() => void onSelectPhase(phase)}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                      active
                        ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                        : 'text-slate-600 hover:text-slate-900 disabled:opacity-60 dark:text-slate-300'
                    }`}
                  >
                    {POMODORO_PHASE_LABELS[phase]}
                  </button>
                );
              }
            )}
          </div>

          {/* Circular Countdown Display */}
          <div className="my-6 flex flex-col items-center justify-center">
            <div className="relative flex h-48 w-48 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 200 200">
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  strokeWidth="8"
                  className="stroke-slate-100 dark:stroke-slate-800"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className={
                    pomodoroRuntime.phase === 'work'
                      ? 'stroke-blue-600 transition-all duration-200 dark:stroke-blue-500'
                      : 'stroke-emerald-600 transition-all duration-200 dark:stroke-emerald-500'
                  }
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {POMODORO_PHASE_LABELS[pomodoroRuntime.phase]}
                </span>
                <span
                  data-testid="pomodoro-display"
                  className="mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100"
                >
                  {formatMMSS(remainingMs)}
                </span>
                <span className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  {pomodoroRuntime.status === 'running'
                    ? 'Đang chạy'
                    : pomodoroRuntime.status === 'paused'
                    ? 'Đang tạm dừng'
                    : 'Sẵn sàng'}
                </span>
              </div>
            </div>
          </div>

          {/* Linked Task Picker */}
          <div className="mb-4">
            <label
              htmlFor="pomodoro-task-select"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Liên kết công việc (tùy chọn)
            </label>
            <select
              id="pomodoro-task-select"
              value={pomodoroRuntime.linkedTaskId}
              onChange={(e) => void onSelectPomodoroTask(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">Không gắn công việc cụ thể</option>
              {activeTaskOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                  {t.status === 'completed' ? ' (Đã xong)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Control Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {pomodoroRuntime.status === 'idle' && (
              <button
                type="button"
                onClick={() => void onStartPomodoro()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
              >
                <Play className="h-3.5 w-3.5" />
                Bắt đầu
              </button>
            )}

            {pomodoroRuntime.status === 'running' && (
              <button
                type="button"
                onClick={() => void onPausePomodoro()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <Pause className="h-3.5 w-3.5" />
                Tạm dừng
              </button>
            )}

            {pomodoroRuntime.status === 'paused' && (
              <button
                type="button"
                onClick={() => void onResumePomodoro()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
              >
                <Play className="h-3.5 w-3.5" />
                Tiếp tục
              </button>
            )}

            {pomodoroRuntime.status !== 'idle' && (
              <button
                type="button"
                onClick={() => void onFinishPomodoro()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Kết thúc
              </button>
            )}

            <button
              type="button"
              onClick={() => void onSkipPomodoro()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FastForward className="h-3.5 w-3.5" />
              Bỏ qua
            </button>

            {pomodoroRuntime.phase === 'work' && (
              <button
                type="button"
                onClick={() => void onSwitchToBreak('short_break')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Coffee className="h-3.5 w-3.5" />
                Chuyển sang phiên nghỉ
              </button>
            )}
          </div>
        </section>

        {/* MODULE B: TASK TIME TRACKER (STOPWATCH) */}
        <section
          aria-label="Theo dõi thời gian công việc"
          className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Theo dõi thời gian công việc
              </h2>
            </div>
            {stopwatchRuntime.status === 'running' && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Đang tính giờ
              </span>
            )}
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="stopwatch-task-select"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Chọn công việc cần tính giờ
              </label>
              <select
                id="stopwatch-task-select"
                value={
                  stopwatchRuntime.status !== 'idle'
                    ? stopwatchRuntime.taskId
                    : selectedStopwatchTaskId
                }
                disabled={stopwatchRuntime.status !== 'idle'}
                onChange={(e) => setSelectedStopwatchTaskId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50 disabled:opacity-75 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
              >
                {activeTaskOptions.length === 0 ? (
                  <option value="">Chưa có công việc nào</option>
                ) : (
                  activeTaskOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Stopwatch Digital Display */}
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-6 text-center dark:border-slate-800 dark:bg-slate-800/40">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {stopwatchRuntime.status === 'idle'
                  ? 'Thời gian thực tế đã bấm'
                  : tasks.find((t) => t.id === stopwatchRuntime.taskId)
                      ?.title || 'Đang theo dõi'}
              </p>
              <p
                data-testid="stopwatch-display"
                className="mt-1.5 font-mono text-4xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatHHMMSS(stopwatchElapsedMs)}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {stopwatchRuntime.status === 'idle' && (
                  <button
                    type="button"
                    disabled={!selectedStopwatchTaskId}
                    onClick={() => void onStartStopwatch(selectedStopwatchTaskId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Bắt đầu tính giờ
                  </button>
                )}

                {stopwatchRuntime.status === 'running' && (
                  <>
                    <button
                      type="button"
                      disabled
                      className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 opacity-75 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Đang chạy
                    </button>
                    <button
                      type="button"
                      onClick={() => void onPauseStopwatch()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Tạm dừng
                    </button>
                    <button
                      type="button"
                      onClick={() => void onFinishStopwatch()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Kết thúc & Lưu
                    </button>
                  </>
                )}

                {stopwatchRuntime.status === 'paused' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void onResumeStopwatch()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Tiếp tục
                    </button>
                    <button
                      type="button"
                      onClick={() => void onFinishStopwatch()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Kết thúc & Lưu
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Aggregated Per-Task Total Time */}
            <div>
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tổng thời gian thực tế theo công việc
              </h3>
              {taskDurationTotals.length === 0 ? (
                <p className="mt-2 rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Chưa có bản ghi thời gian công việc nào.
                </p>
              ) : (
                <ul className="mt-2 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {taskDurationTotals.map((item) => (
                    <li
                      key={item.taskId}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {item.taskTitle}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {item.sessions} lượt bấm giờ
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatDurationSecondsVN(item.totalSec)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Real Session History (Zero Fake Data) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Lịch sử phiên Pomodoro ({focusSessions.length})
              </h3>
            </div>
          </div>

          {focusSessions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Chưa có phiên Pomodoro nào được ghi nhận. Hãy hoàn thành hoặc kết thúc một phiên để lưu lịch sử thực tế.
            </div>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {focusSessions.map((session) => (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {POMODORO_PHASE_LABELS[session.phase]}
                      {session.taskTitle ? ` · ${session.taskTitle}` : ''}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {formatShortDateVN(toLocalDateISO(new Date(session.startedAt)))} ·{' '}
                      {formatClockTimeVN(session.startedAt)} –{' '}
                      {formatClockTimeVN(session.endedAt)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                    {formatDurationSecondsVN(session.actualDurationSec)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Nhật ký bấm giờ công việc ({taskTimeLogs.length})
              </h3>
            </div>
          </div>

          {taskTimeLogs.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Chưa có lượt theo dõi thời gian công việc nào.
            </div>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {taskTimeLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {log.taskTitle}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {formatShortDateVN(toLocalDateISO(new Date(log.startedAt)))} ·{' '}
                      {formatClockTimeVN(log.startedAt)} –{' '}
                      {formatClockTimeVN(log.endedAt)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatDurationSecondsVN(log.durationSec)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
