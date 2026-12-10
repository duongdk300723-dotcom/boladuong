import {
  PomodoroPhase,
  PomodoroRuntimeState,
  PomodoroSettings,
  StopwatchRuntimeState,
} from '../types/focus';

export function getPhaseDurationSec(
  phase: PomodoroPhase,
  settings: PomodoroSettings
): number {
  switch (phase) {
    case 'work':
      return Math.max(1, settings.workMinutes) * 60;
    case 'short_break':
      return Math.max(1, settings.shortBreakMinutes) * 60;
    case 'long_break':
      return Math.max(1, settings.longBreakMinutes) * 60;
  }
}

export function computePomodoroElapsedMs(
  runtime: PomodoroRuntimeState,
  nowMs: number = Date.now()
): number {
  if (runtime.status === 'running' && runtime.segmentStartedAtMs !== null) {
    return runtime.accumulatedMs + Math.max(0, nowMs - runtime.segmentStartedAtMs);
  }
  return runtime.accumulatedMs;
}

export function computePomodoroRemainingMs(
  runtime: PomodoroRuntimeState,
  nowMs: number = Date.now()
): number {
  const totalMs = runtime.plannedDurationSec * 1000;
  const elapsedMs = computePomodoroElapsedMs(runtime, nowMs);
  return Math.max(0, totalMs - elapsedMs);
}

export function computeStopwatchElapsedMs(
  runtime: StopwatchRuntimeState,
  nowMs: number = Date.now()
): number {
  if (runtime.status === 'running' && runtime.segmentStartedAtMs !== null) {
    return runtime.accumulatedMs + Math.max(0, nowMs - runtime.segmentStartedAtMs);
  }
  return runtime.accumulatedMs;
}

export function formatMMSS(totalMs: number): string {
  const totalSec = Math.max(0, Math.ceil(totalMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHHMMSS(totalMs: number): string {
  const totalSec = Math.max(0, Math.floor(totalMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(
    2,
    '0'
  )}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationSecondsVN(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `${sec} giây`;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}g ${mins}p` : `${hrs}g`;
  }
  return remSec > 0 && mins < 5 ? `${mins}p ${remSec}s` : `${mins} phút`;
}

export function formatClockTimeVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}
