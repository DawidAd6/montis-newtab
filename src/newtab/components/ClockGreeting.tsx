import { useEffect, useState } from 'react';
import { Check, Clock, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { formatCountdown, getPomodoroPhaseLabel } from '../../shared/pomodoro';
import { usePomodoroClock } from '../hooks/usePomodoroClock';
import { useAppStore } from '../store/useAppStore';

function formatClock(now: Date, format: '24h' | '12h', showSeconds: boolean): string {
  const hours24 = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  let hoursStr: string;
  if (format === '12h') {
    const h12 = hours24 % 12 || 12;
    hoursStr = String(h12);
  } else {
    hoursStr = String(hours24).padStart(2, '0');
  }

  return showSeconds ? `${hoursStr}:${minutes}:${seconds}` : `${hoursStr}:${minutes}`;
}

function getGreetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function ClockGreeting() {
  const userName = useAppStore((s) => s.settings.userName);
  const clockFormat = useAppStore((s) => s.settings.clockFormat);
  const showSeconds = useAppStore((s) => s.settings.showSeconds);
  const showPomodoroWidget = useAppStore((s) => s.settings.showPomodoroWidget);
  const tasks = useAppStore((s) => s.tasks);
  const topTaskId = useAppStore((s) => s.topTaskId);
  const toggleTask = useAppStore((s) => s.toggleTask);
  const pinTopTask = useAppStore((s) => s.pinTopTask);
  const pomodoroStart = useAppStore((s) => s.pomodoroStart);
  const pomodoroPause = useAppStore((s) => s.pomodoroPause);
  const pomodoroReset = useAppStore((s) => s.pomodoroReset);
  const pomodoroToggleCenter = useAppStore((s) => s.pomodoroToggleCenter);

  const { pomodoro, remainingMs } = usePomodoroClock();
  const topTask = topTaskId ? tasks.find((t) => t.id === topTaskId) ?? null : null;

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let timerId: number;
    const scheduleTick = () => {
      const current = new Date();
      setNow(current);
      const delay = showSeconds
        ? 1000 - current.getMilliseconds()
        : (60 - current.getSeconds()) * 1000 - current.getMilliseconds() + 20;
      timerId = window.setTimeout(scheduleTick, Math.max(50, delay));
    };

    scheduleTick();
    return () => window.clearTimeout(timerId);
  }, [showSeconds]);

  const timeString = formatClock(now, clockFormat, showSeconds);
  const greetingPrefix = getGreetingForHour(now.getHours());
  const trimmedName = userName.trim();
  const greetingText = trimmedName ? `${greetingPrefix}, ${trimmedName}.` : `${greetingPrefix}.`;
  const isPomodoroCenter = showPomodoroWidget && pomodoro.showInCenter;

  return (
    <section
      aria-label={isPomodoroCenter ? 'Pomodoro focus timer' : 'Clock and greeting'}
      className="group/hero relative flex flex-col items-center justify-center px-6 text-center select-none"
    >
      {isPomodoroCenter ? (
        <>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-white/85 [text-shadow:var(--text-shadow-subtle)]">
            <span>{getPomodoroPhaseLabel(pomodoro.phase)}</span>
            {pomodoro.completedWorkSessions > 0 && (
              <span className="text-white/65">
                ·{' '}
                {pomodoro.phase === 'work'
                  ? `Session #${pomodoro.completedWorkSessions + 1}`
                  : `${pomodoro.completedWorkSessions} done`}
              </span>
            )}
          </div>

          <div className="hero-clock text-white">{formatCountdown(remainingMs)}</div>

          <div className="pointer-events-auto mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void (pomodoro.status === 'running' ? pomodoroPause() : pomodoroStart())
              }
              className="glass-surface glass-surface--pill glass-surface--interactive flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white"
            >
              {pomodoro.status === 'running' ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  {pomodoro.status === 'paused' ? 'Resume' : 'Start'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void pomodoroReset()}
              aria-label="Reset timer"
              title="Reset timer"
              className="glass-surface glass-surface--pill glass-surface--interactive flex h-8 w-8 cursor-pointer items-center justify-center text-white/90"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void pomodoroToggleCenter(false)}
              aria-label="Switch back to clock"
              title="Show clock"
              className="glass-surface glass-surface--pill glass-surface--interactive flex h-8 w-8 cursor-pointer items-center justify-center text-white/90"
            >
              <Clock className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="group/clock pointer-events-auto relative flex items-center justify-center">
            <time dateTime={now.toISOString()} className="hero-clock text-white">
              {timeString}
            </time>
            {showPomodoroWidget && (
              <button
                type="button"
                onClick={() => void pomodoroToggleCenter(true)}
                aria-label="Switch clock to Pomodoro timer"
                title="Switch to Pomodoro timer"
                className="absolute -right-11 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/70 opacity-0 transition group-hover/clock:opacity-100 hover:bg-white/16 hover:text-white focus-visible:opacity-100"
              >
                <Timer className="h-4 w-4 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
              </button>
            )}
          </div>
          <h1 className="hero-greeting mt-2 text-white">{greetingText}</h1>
        </>
      )}

      {/* Top Task: anchored below greeting so opening panels or pinning never shifts the hero clock */}
      {topTask && (
        <div
          aria-label="Pinned top task"
          className="group/toptask pointer-events-auto absolute top-full left-1/2 mt-6 flex w-max max-w-[min(560px,88vw)] -translate-x-1/2 flex-col items-center"
        >
          <span className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75 [text-shadow:var(--text-shadow-subtle)]">
            Today&apos;s Focus
          </span>
          <div className="flex items-center gap-2.5 rounded-full px-3 py-1 transition hover:bg-white/10">
            <button
              type="button"
              role="checkbox"
              aria-checked={topTask.completed}
              aria-label={topTask.completed ? 'Mark top task incomplete' : 'Mark top task complete'}
              onClick={() => void toggleTask(topTask.id)}
              className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition ${
                topTask.completed
                  ? 'border-white/90 bg-white/90 text-slate-900'
                  : 'border-white/75 bg-black/15 text-transparent hover:border-white hover:bg-white/15'
              }`}
            >
              <Check className="h-3 w-3 stroke-[2.8]" />
            </button>
            <span
              className={`max-w-[min(460px,72vw)] truncate text-lg font-medium text-white [text-shadow:var(--text-shadow-hero)] transition sm:text-xl ${
                topTask.completed ? 'line-through opacity-65' : ''
              }`}
            >
              {topTask.text}
            </span>
            <button
              type="button"
              onClick={() => void pinTopTask(null)}
              aria-label="Unpin top task"
              title="Unpin top task"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/65 opacity-0 transition group-hover/toptask:opacity-100 hover:bg-white/18 hover:text-white focus-visible:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
