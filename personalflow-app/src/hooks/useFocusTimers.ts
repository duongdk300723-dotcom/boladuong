import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDefaultPomodoroRuntime,
  createDefaultStopwatchRuntime,
  focusService,
} from '../services/focusService';
import {
  DEFAULT_POMODORO_SETTINGS,
  FocusSession,
  POMODORO_PHASE_LABELS,
  PomodoroPhase,
  PomodoroRuntimeState,
  PomodoroSettings,
  StopwatchRuntimeState,
  TaskTimeLog,
} from '../types/focus';
import { Task } from '../types/task';
import {
  computePomodoroElapsedMs,
  computePomodoroRemainingMs,
  computeStopwatchElapsedMs,
  getPhaseDurationSec,
} from '../utils/focusTime';

interface UseFocusTimersOptions {
  tasks: Task[];
  onNotify: (message: string) => void;
  onError: (message: string) => void;
}

export function useFocusTimers({
  tasks,
  onNotify,
  onError,
}: UseFocusTimersOptions) {
  const [pomodoroSettings, setPomodoroSettings] = useState<PomodoroSettings>({
    ...DEFAULT_POMODORO_SETTINGS,
  });
  const [pomodoroRuntime, setPomodoroRuntime] = useState<PomodoroRuntimeState>(() =>
    createDefaultPomodoroRuntime(DEFAULT_POMODORO_SETTINGS)
  );
  const [stopwatchRuntime, setStopwatchRuntime] = useState<StopwatchRuntimeState>(
    () => createDefaultStopwatchRuntime()
  );
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [taskTimeLogs, setTaskTimeLogs] = useState<TaskTimeLog[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isLoaded, setIsLoaded] = useState(false);

  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;

  const pomodoroRef = useRef(pomodoroRuntime);
  pomodoroRef.current = pomodoroRuntime;

  const stopwatchRef = useRef(stopwatchRuntime);
  stopwatchRef.current = stopwatchRuntime;

  const settingsRef = useRef(pomodoroSettings);
  settingsRef.current = pomodoroSettings;

  const pomodoroActionLockRef = useRef(false);
  const stopwatchActionLockRef = useRef(false);

  const resolveTaskTitle = useCallback((taskId: string) => {
    if (!taskId) return '';
    return tasksRef.current.find((t) => t.id === taskId)?.title ?? '';
  }, []);

  const persistPomodoro = useCallback(
    async (next: PomodoroRuntimeState) => {
      pomodoroRef.current = next;
      setPomodoroRuntime(next);
      try {
        await focusService.savePomodoroRuntime(next);
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : 'Không thể lưu trạng thái Pomodoro.'
        );
      }
    },
    [onError]
  );

  const persistStopwatch = useCallback(
    async (next: StopwatchRuntimeState) => {
      stopwatchRef.current = next;
      setStopwatchRuntime(next);
      try {
        await focusService.saveStopwatchRuntime(next);
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : 'Không thể lưu trạng thái theo dõi thời gian.'
        );
      }
    },
    [onError]
  );

  const completeExpiredPomodoro = useCallback(
    async (runtime: PomodoroRuntimeState, isCatchupOnReload = false) => {
      if (pomodoroActionLockRef.current) return;
      pomodoroActionLockRef.current = true;
      try {
        const now = Date.now();
        const startedISO =
          runtime.sessionStartedAtISO ??
          new Date(now - runtime.plannedDurationSec * 1000).toISOString();
        const endedISO = isCatchupOnReload
          ? new Date(
              Math.min(
                now,
                new Date(startedISO).getTime() + runtime.plannedDurationSec * 1000
              )
            ).toISOString()
          : new Date(now).toISOString();

        const savedSession = await focusService.addFocusSession({
          phase: runtime.phase,
          startedAt: startedISO,
          endedAt: endedISO,
          actualDurationSec: runtime.plannedDurationSec,
          plannedDurationSec: runtime.plannedDurationSec,
          taskId: runtime.linkedTaskId,
          taskTitle: resolveTaskTitle(runtime.linkedTaskId),
          completed: true,
        });
        setFocusSessions((prev) => [savedSession, ...prev]);

        const nextCycleCount =
          runtime.phase === 'work'
            ? runtime.cycleWorkCount + 1
            : runtime.cycleWorkCount;

        const nextPhase: PomodoroPhase =
          runtime.phase === 'work'
            ? nextCycleCount % 4 === 0
              ? 'long_break'
              : 'short_break'
            : 'work';

        const nextRuntime: PomodoroRuntimeState = {
          phase: nextPhase,
          status: 'idle',
          plannedDurationSec: getPhaseDurationSec(nextPhase, settingsRef.current),
          accumulatedMs: 0,
          segmentStartedAtMs: null,
          sessionStartedAtISO: null,
          linkedTaskId: runtime.linkedTaskId,
          cycleWorkCount: nextCycleCount,
        };

        await persistPomodoro(nextRuntime);
        onNotify(
          `Hoàn thành phiên ${POMODORO_PHASE_LABELS[runtime.phase]}. Sẵn sàng chuyển sang ${POMODORO_PHASE_LABELS[nextPhase]}.`
        );
      } finally {
        pomodoroActionLockRef.current = false;
      }
    },
    [onNotify, persistPomodoro, resolveTaskTitle]
  );

  // Load persisted settings, runtimes, and logs on startup
  const loadFocusData = useCallback(async () => {
    try {
      const loadedSettings = await focusService.getPomodoroSettings();
      settingsRef.current = loadedSettings;
      setPomodoroSettings(loadedSettings);

      const [loadedPomodoro, loadedStopwatch, loadedSessions, loadedLogs] =
        await Promise.all([
          focusService.getPomodoroRuntime(loadedSettings),
          focusService.getStopwatchRuntime(),
          focusService.getAllFocusSessions(),
          focusService.getAllTaskTimeLogs(),
        ]);

      setFocusSessions(loadedSessions);
      setTaskTimeLogs(loadedLogs);
      stopwatchRef.current = loadedStopwatch;
      setStopwatchRuntime(loadedStopwatch);

      const now = Date.now();
      setNowMs(now);

      if (
        loadedPomodoro.status === 'running' &&
        computePomodoroRemainingMs(loadedPomodoro, now) <= 0
      ) {
        await completeExpiredPomodoro(loadedPomodoro, true);
      } else {
        pomodoroRef.current = loadedPomodoro;
        setPomodoroRuntime(loadedPomodoro);
      }
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu tập trung từ IndexedDB.'
      );
    } finally {
      setIsLoaded(true);
    }
  }, [completeExpiredPomodoro, onError]);

  useEffect(() => {
    void loadFocusData();
  }, [loadFocusData]);

  // Real-time display ticker based strictly on Date.now()
  useEffect(() => {
    const anyRunning =
      pomodoroRuntime.status === 'running' ||
      stopwatchRuntime.status === 'running';
    if (!anyRunning) return;

    const tick = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      const activePom = pomodoroRef.current;
      if (
        activePom.status === 'running' &&
        computePomodoroRemainingMs(activePom, currentNow) <= 0
      ) {
        void completeExpiredPomodoro(activePom, false);
      }
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [
    pomodoroRuntime.status,
    stopwatchRuntime.status,
    completeExpiredPomodoro,
  ]);

  // Pomodoro controls
  const startPomodoro = useCallback(async () => {
    const curr = pomodoroRef.current;
    if (curr.status === 'running' || pomodoroActionLockRef.current) return;
    const now = Date.now();
    await persistPomodoro({
      ...curr,
      status: 'running',
      segmentStartedAtMs: now,
      sessionStartedAtISO: curr.sessionStartedAtISO ?? new Date(now).toISOString(),
    });
    setNowMs(now);
  }, [persistPomodoro]);

  const pausePomodoro = useCallback(async () => {
    const curr = pomodoroRef.current;
    if (curr.status !== 'running' || pomodoroActionLockRef.current) return;
    const now = Date.now();
    const elapsedMs = computePomodoroElapsedMs(curr, now);
    await persistPomodoro({
      ...curr,
      status: 'paused',
      accumulatedMs: elapsedMs,
      segmentStartedAtMs: null,
    });
    setNowMs(now);
  }, [persistPomodoro]);

  const resumePomodoro = useCallback(async () => {
    const curr = pomodoroRef.current;
    if (curr.status !== 'paused' || pomodoroActionLockRef.current) return;
    const now = Date.now();
    await persistPomodoro({
      ...curr,
      status: 'running',
      segmentStartedAtMs: now,
    });
    setNowMs(now);
  }, [persistPomodoro]);

  const finishPomodoroEarly = useCallback(async () => {
    const curr = pomodoroRef.current;
    if (curr.status === 'idle' || pomodoroActionLockRef.current) return;
    pomodoroActionLockRef.current = true;
    try {
      const now = Date.now();
      const elapsedSec = Math.max(
        1,
        Math.round(computePomodoroElapsedMs(curr, now) / 1000)
      );
      const startedISO =
        curr.sessionStartedAtISO ??
        new Date(now - elapsedSec * 1000).toISOString();

      const savedSession = await focusService.addFocusSession({
        phase: curr.phase,
        startedAt: startedISO,
        endedAt: new Date(now).toISOString(),
        actualDurationSec: elapsedSec,
        plannedDurationSec: curr.plannedDurationSec,
        taskId: curr.linkedTaskId,
        taskTitle: resolveTaskTitle(curr.linkedTaskId),
        completed: true,
      });
      setFocusSessions((prev) => [savedSession, ...prev]);

      const nextCycleCount =
        curr.phase === 'work' ? curr.cycleWorkCount + 1 : curr.cycleWorkCount;

      await persistPomodoro({
        phase: curr.phase,
        status: 'idle',
        plannedDurationSec: getPhaseDurationSec(curr.phase, settingsRef.current),
        accumulatedMs: 0,
        segmentStartedAtMs: null,
        sessionStartedAtISO: null,
        linkedTaskId: curr.linkedTaskId,
        cycleWorkCount: nextCycleCount,
      });
      setNowMs(now);
      onNotify(
        `Đã kết thúc và lưu phiên ${POMODORO_PHASE_LABELS[curr.phase]}.`
      );
    } finally {
      pomodoroActionLockRef.current = false;
    }
  }, [onNotify, persistPomodoro, resolveTaskTitle]);

  const skipPomodoro = useCallback(async () => {
    const curr = pomodoroRef.current;
    if (pomodoroActionLockRef.current) return;
    const nextPhase: PomodoroPhase =
      curr.phase === 'work' ? 'short_break' : 'work';
    await persistPomodoro({
      phase: nextPhase,
      status: 'idle',
      plannedDurationSec: getPhaseDurationSec(nextPhase, settingsRef.current),
      accumulatedMs: 0,
      segmentStartedAtMs: null,
      sessionStartedAtISO: null,
      linkedTaskId: curr.linkedTaskId,
      cycleWorkCount: curr.cycleWorkCount,
    });
    setNowMs(Date.now());
  }, [persistPomodoro]);

  const switchToBreakPhase = useCallback(
    async (breakType: 'short_break' | 'long_break' = 'short_break') => {
      const curr = pomodoroRef.current;
      if (pomodoroActionLockRef.current) return;
      pomodoroActionLockRef.current = true;
      try {
        const now = Date.now();
        // If user was actively working and spent >= 10s, save actual focus time before switching to break
        if (curr.phase === 'work' && curr.status !== 'idle') {
          const elapsedSec = Math.round(computePomodoroElapsedMs(curr, now) / 1000);
          if (elapsedSec >= 10) {
            const savedSession = await focusService.addFocusSession({
              phase: 'work',
              startedAt:
                curr.sessionStartedAtISO ??
                new Date(now - elapsedSec * 1000).toISOString(),
              endedAt: new Date(now).toISOString(),
              actualDurationSec: elapsedSec,
              plannedDurationSec: curr.plannedDurationSec,
              taskId: curr.linkedTaskId,
              taskTitle: resolveTaskTitle(curr.linkedTaskId),
              completed: true,
            });
            setFocusSessions((prev) => [savedSession, ...prev]);
          }
        }

        await persistPomodoro({
          phase: breakType,
          status: 'idle',
          plannedDurationSec: getPhaseDurationSec(breakType, settingsRef.current),
          accumulatedMs: 0,
          segmentStartedAtMs: null,
          sessionStartedAtISO: null,
          linkedTaskId: curr.linkedTaskId,
          cycleWorkCount: curr.cycleWorkCount,
        });
        setNowMs(now);
      } finally {
        pomodoroActionLockRef.current = false;
      }
    },
    [persistPomodoro, resolveTaskTitle]
  );

  const selectPomodoroPhase = useCallback(
    async (phase: PomodoroPhase) => {
      const curr = pomodoroRef.current;
      if (curr.status !== 'idle') return; // Prevent accidental reset while active
      await persistPomodoro({
        ...curr,
        phase,
        plannedDurationSec: getPhaseDurationSec(phase, settingsRef.current),
        accumulatedMs: 0,
        segmentStartedAtMs: null,
        sessionStartedAtISO: null,
      });
    },
    [persistPomodoro]
  );

  const setPomodoroTask = useCallback(
    async (taskId: string) => {
      const curr = pomodoroRef.current;
      await persistPomodoro({
        ...curr,
        linkedTaskId: taskId,
      });
    },
    [persistPomodoro]
  );

  const updatePomodoroDurations = useCallback(
    async (nextSettings: PomodoroSettings) => {
      const sanitized: PomodoroSettings = {
        workMinutes: Math.max(1, Math.min(180, Math.round(nextSettings.workMinutes))),
        shortBreakMinutes: Math.max(
          1,
          Math.min(60, Math.round(nextSettings.shortBreakMinutes))
        ),
        longBreakMinutes: Math.max(
          1,
          Math.min(90, Math.round(nextSettings.longBreakMinutes))
        ),
      };
      settingsRef.current = sanitized;
      setPomodoroSettings(sanitized);
      await focusService.savePomodoroSettings(sanitized);

      const curr = pomodoroRef.current;
      if (curr.status === 'idle') {
        await persistPomodoro({
          ...curr,
          plannedDurationSec: getPhaseDurationSec(curr.phase, sanitized),
        });
      }
    },
    [persistPomodoro]
  );

  // Task Time Tracker (Stopwatch) controls with strict duplicate-start guard
  const startStopwatch = useCallback(
    async (taskId: string) => {
      const curr = stopwatchRef.current;
      // Idempotent guard: never reset or double-start if already running
      if (curr.status === 'running' || stopwatchActionLockRef.current) {
        return;
      }
      if (!taskId) return;

      const now = Date.now();
      await persistStopwatch({
        status: 'running',
        taskId,
        accumulatedMs: curr.status === 'paused' && curr.taskId === taskId ? curr.accumulatedMs : 0,
        segmentStartedAtMs: now,
        sessionStartedAtISO:
          curr.status === 'paused' && curr.taskId === taskId && curr.sessionStartedAtISO
            ? curr.sessionStartedAtISO
            : new Date(now).toISOString(),
      });
      setNowMs(now);
    },
    [persistStopwatch]
  );

  const pauseStopwatch = useCallback(async () => {
    const curr = stopwatchRef.current;
    if (curr.status !== 'running' || stopwatchActionLockRef.current) return;
    const now = Date.now();
    const elapsedMs = computeStopwatchElapsedMs(curr, now);
    await persistStopwatch({
      ...curr,
      status: 'paused',
      accumulatedMs: elapsedMs,
      segmentStartedAtMs: null,
    });
    setNowMs(now);
  }, [persistStopwatch]);

  const resumeStopwatch = useCallback(async () => {
    const curr = stopwatchRef.current;
    if (curr.status !== 'paused' || stopwatchActionLockRef.current) return;
    const now = Date.now();
    await persistStopwatch({
      ...curr,
      status: 'running',
      segmentStartedAtMs: now,
    });
    setNowMs(now);
  }, [persistStopwatch]);

  const finishStopwatch = useCallback(async () => {
    const curr = stopwatchRef.current;
    if (curr.status === 'idle' || stopwatchActionLockRef.current) return;
    stopwatchActionLockRef.current = true;
    try {
      const now = Date.now();
      const durationSec = Math.max(
        1,
        Math.round(computeStopwatchElapsedMs(curr, now) / 1000)
      );
      const savedLog = await focusService.addTaskTimeLog({
        taskId: curr.taskId,
        taskTitle: resolveTaskTitle(curr.taskId) || 'Công việc không xác định',
        startedAt:
          curr.sessionStartedAtISO ??
          new Date(now - durationSec * 1000).toISOString(),
        endedAt: new Date(now).toISOString(),
        durationSec,
      });
      setTaskTimeLogs((prev) => [savedLog, ...prev]);

      await persistStopwatch(createDefaultStopwatchRuntime());
      setNowMs(now);
      onNotify(`Đã lưu thời gian thực hiện "${savedLog.taskTitle}".`);
    } finally {
      stopwatchActionLockRef.current = false;
    }
  }, [onNotify, persistStopwatch, resolveTaskTitle]);

  return {
    isLoaded,
    nowMs,
    pomodoroSettings,
    pomodoroRuntime,
    stopwatchRuntime,
    focusSessions,
    taskTimeLogs,
    reloadFocusData: loadFocusData,
    // Pomodoro actions
    startPomodoro,
    pausePomodoro,
    resumePomodoro,
    finishPomodoroEarly,
    skipPomodoro,
    switchToBreakPhase,
    selectPomodoroPhase,
    setPomodoroTask,
    updatePomodoroDurations,
    // Stopwatch actions
    startStopwatch,
    pauseStopwatch,
    resumeStopwatch,
    finishStopwatch,
  };
}
