import { useEffect, useRef, useState } from 'react';
import { getPomodoroDurationMs } from '../../shared/pomodoro';
import { useAppStore } from '../store/useAppStore';

export function usePomodoroClock() {
  const pomodoro = useAppStore((s) => s.pomodoro);
  const pomodoroCheck = useAppStore((s) => s.pomodoroCheck);

  const [now, setNow] = useState<number>(() => Date.now());
  const lastCheckAtRef = useRef<number>(0);

  useEffect(() => {
    if (pomodoro.status !== 'running' || !pomodoro.endTimestamp) {
      lastCheckAtRef.current = 0;
      return;
    }

    const endTs = pomodoro.endTimestamp;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= endTs && current - lastCheckAtRef.current >= 2000) {
        lastCheckAtRef.current = current;
        void pomodoroCheck();
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [pomodoro.status, pomodoro.endTimestamp, pomodoroCheck]);

  const totalMs = Math.max(1000, getPomodoroDurationMs(pomodoro.phase, pomodoro.config));
  const remainingMs =
    pomodoro.status === 'running' && pomodoro.endTimestamp
      ? Math.max(0, pomodoro.endTimestamp - now)
      : pomodoro.remainingMs;
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));

  return {
    pomodoro,
    remainingMs,
    totalMs,
    progress,
  };
}
