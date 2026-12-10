export type PomodoroPhase = 'work' | 'short_break' | 'long_break';
export type TimerStatus = 'idle' | 'running' | 'paused';

export interface PomodoroSettings {
  workMinutes: number; // default 25
  shortBreakMinutes: number; // default 5
  longBreakMinutes: number; // default 15
}

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
};

export interface PomodoroRuntimeState {
  phase: PomodoroPhase;
  status: TimerStatus;
  plannedDurationSec: number;
  accumulatedMs: number;
  segmentStartedAtMs: number | null;
  sessionStartedAtISO: string | null;
  linkedTaskId: string;
  cycleWorkCount: number;
}

export interface FocusSession {
  id: string;
  phase: PomodoroPhase;
  startedAt: string; // ISO timestamp
  endedAt: string; // ISO timestamp
  actualDurationSec: number;
  plannedDurationSec: number;
  taskId: string;
  taskTitle: string;
  completed: boolean;
}

export interface StopwatchRuntimeState {
  status: TimerStatus;
  taskId: string;
  accumulatedMs: number;
  segmentStartedAtMs: number | null;
  sessionStartedAtISO: string | null;
}

export interface TaskTimeLog {
  id: string;
  taskId: string;
  taskTitle: string;
  startedAt: string; // ISO timestamp
  endedAt: string; // ISO timestamp
  durationSec: number;
}

export const POMODORO_PHASE_LABELS: Record<PomodoroPhase, string> = {
  work: 'Làm việc',
  short_break: 'Nghỉ ngắn',
  long_break: 'Nghỉ dài',
};
