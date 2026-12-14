import type { PomodoroConfig, PomodoroPhase, PomodoroState } from './types';

export const DEFAULT_POMODORO_CONFIG: PomodoroConfig = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  chimeEnabled: true,
};

export function clampPomodoroConfig(raw?: Partial<PomodoroConfig>): PomodoroConfig {
  const clampInt = (val: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
    return Math.max(min, Math.min(max, n));
  };

  return {
    workMinutes: clampInt(raw?.workMinutes, DEFAULT_POMODORO_CONFIG.workMinutes, 1, 120),
    shortBreakMinutes: clampInt(
      raw?.shortBreakMinutes,
      DEFAULT_POMODORO_CONFIG.shortBreakMinutes,
      1,
      60
    ),
    longBreakMinutes: clampInt(
      raw?.longBreakMinutes,
      DEFAULT_POMODORO_CONFIG.longBreakMinutes,
      1,
      90
    ),
    longBreakInterval: clampInt(
      raw?.longBreakInterval,
      DEFAULT_POMODORO_CONFIG.longBreakInterval,
      2,
      10
    ),
    chimeEnabled:
      typeof raw?.chimeEnabled === 'boolean'
        ? raw.chimeEnabled
        : DEFAULT_POMODORO_CONFIG.chimeEnabled,
  };
}

export function getPomodoroDurationMs(phase: PomodoroPhase, config: PomodoroConfig): number {
  switch (phase) {
    case 'work':
      return config.workMinutes * 60 * 1000;
    case 'shortBreak':
      return config.shortBreakMinutes * 60 * 1000;
    case 'longBreak':
      return config.longBreakMinutes * 60 * 1000;
  }
}

export function createInitialPomodoroState(config = DEFAULT_POMODORO_CONFIG): PomodoroState {
  const safeConfig = clampPomodoroConfig(config);
  return {
    phase: 'work',
    status: 'idle',
    endTimestamp: null,
    remainingMs: getPomodoroDurationMs('work', safeConfig),
    completedWorkSessions: 0,
    showInCenter: false,
    config: safeConfig,
  };
}

export function getNextPomodoroPhase(
  currentPhase: PomodoroPhase,
  completedWorkSessions: number,
  longBreakInterval: number
): { nextPhase: PomodoroPhase; nextCompletedWorkSessions: number } {
  if (currentPhase === 'work') {
    const nextCount = completedWorkSessions + 1;
    const isLongBreak = nextCount % Math.max(2, longBreakInterval) === 0;
    return {
      nextPhase: isLongBreak ? 'longBreak' : 'shortBreak',
      nextCompletedWorkSessions: nextCount,
    };
  }
  return {
    nextPhase: 'work',
    nextCompletedWorkSessions: completedWorkSessions,
  };
}

export function getPomodoroPhaseLabel(phase: PomodoroPhase): string {
  switch (phase) {
    case 'work':
      return 'Focus';
    case 'shortBreak':
      return 'Short Break';
    case 'longBreak':
      return 'Long Break';
  }
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
