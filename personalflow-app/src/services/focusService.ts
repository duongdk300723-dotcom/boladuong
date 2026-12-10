import {
  DEFAULT_POMODORO_SETTINGS,
  FocusSession,
  PomodoroRuntimeState,
  PomodoroSettings,
  StopwatchRuntimeState,
  TaskTimeLog,
} from '../types/focus';
import { generateUniqueId } from '../utils/dateTime';
import {
  runTransaction,
  STORE_FOCUS_SESSIONS,
  STORE_SETTINGS,
  STORE_TASK_TIME_LOGS,
} from './db';

const KEY_POMODORO_SETTINGS = 'pomodoro_settings';
const KEY_POMODORO_RUNTIME = 'pomodoro_runtime';
const KEY_STOPWATCH_RUNTIME = 'time_tracker_runtime';

interface SettingRecord<T> {
  key: string;
  value: T;
}

export function createDefaultPomodoroRuntime(
  settings: PomodoroSettings = DEFAULT_POMODORO_SETTINGS
): PomodoroRuntimeState {
  return {
    phase: 'work',
    status: 'idle',
    plannedDurationSec: settings.workMinutes * 60,
    accumulatedMs: 0,
    segmentStartedAtMs: null,
    sessionStartedAtISO: null,
    linkedTaskId: '',
    cycleWorkCount: 0,
  };
}

export function createDefaultStopwatchRuntime(): StopwatchRuntimeState {
  return {
    status: 'idle',
    taskId: '',
    accumulatedMs: 0,
    segmentStartedAtMs: null,
    sessionStartedAtISO: null,
  };
}

export const focusService = {
  async getPomodoroSettings(): Promise<PomodoroSettings> {
    try {
      const rec = await runTransaction<SettingRecord<PomodoroSettings> | undefined>(
        STORE_SETTINGS,
        'readonly',
        (store) => store.get(KEY_POMODORO_SETTINGS)
      );
      if (rec?.value) {
        return {
          workMinutes: Math.max(1, Math.min(180, rec.value.workMinutes || 25)),
          shortBreakMinutes: Math.max(
            1,
            Math.min(60, rec.value.shortBreakMinutes || 5)
          ),
          longBreakMinutes: Math.max(
            1,
            Math.min(90, rec.value.longBreakMinutes || 15)
          ),
        };
      }
    } catch {
      // fallback to defaults
    }
    return { ...DEFAULT_POMODORO_SETTINGS };
  },

  async savePomodoroSettings(settings: PomodoroSettings): Promise<void> {
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: KEY_POMODORO_SETTINGS, value: settings })
    );
  },

  async getPomodoroRuntime(
    fallbackSettings: PomodoroSettings
  ): Promise<PomodoroRuntimeState> {
    try {
      const rec = await runTransaction<
        SettingRecord<PomodoroRuntimeState> | undefined
      >(STORE_SETTINGS, 'readonly', (store) => store.get(KEY_POMODORO_RUNTIME));
      if (rec?.value) {
        return {
          ...createDefaultPomodoroRuntime(fallbackSettings),
          ...rec.value,
        };
      }
    } catch {
      // ignore
    }
    return createDefaultPomodoroRuntime(fallbackSettings);
  },

  async savePomodoroRuntime(runtime: PomodoroRuntimeState): Promise<void> {
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: KEY_POMODORO_RUNTIME, value: runtime })
    );
  },

  async getStopwatchRuntime(): Promise<StopwatchRuntimeState> {
    try {
      const rec = await runTransaction<
        SettingRecord<StopwatchRuntimeState> | undefined
      >(STORE_SETTINGS, 'readonly', (store) => store.get(KEY_STOPWATCH_RUNTIME));
      if (rec?.value) {
        return {
          ...createDefaultStopwatchRuntime(),
          ...rec.value,
        };
      }
    } catch {
      // ignore
    }
    return createDefaultStopwatchRuntime();
  },

  async saveStopwatchRuntime(runtime: StopwatchRuntimeState): Promise<void> {
    await runTransaction(STORE_SETTINGS, 'readwrite', (store) =>
      store.put({ key: KEY_STOPWATCH_RUNTIME, value: runtime })
    );
  },

  async getAllFocusSessions(): Promise<FocusSession[]> {
    const records = await runTransaction<FocusSession[]>(
      STORE_FOCUS_SESSIONS,
      'readonly',
      (store) => store.getAll()
    );
    return (records ?? []).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    );
  },

  async addFocusSession(
    input: Omit<FocusSession, 'id'>
  ): Promise<FocusSession> {
    const session: FocusSession = {
      ...input,
      id: generateUniqueId(),
    };
    await runTransaction(STORE_FOCUS_SESSIONS, 'readwrite', (store) =>
      store.add(session)
    );
    return session;
  },

  async getAllTaskTimeLogs(): Promise<TaskTimeLog[]> {
    const records = await runTransaction<TaskTimeLog[]>(
      STORE_TASK_TIME_LOGS,
      'readonly',
      (store) => store.getAll()
    );
    return (records ?? []).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    );
  },

  async addTaskTimeLog(input: Omit<TaskTimeLog, 'id'>): Promise<TaskTimeLog> {
    const log: TaskTimeLog = {
      ...input,
      id: generateUniqueId(),
    };
    await runTransaction(STORE_TASK_TIME_LOGS, 'readwrite', (store) =>
      store.add(log)
    );
    return log;
  },
};
