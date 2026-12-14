import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Pause, Play, RotateCcw, Settings2, SkipForward, X } from 'lucide-react';
import {
  formatCountdown,
  getNextPomodoroPhase,
  getPomodoroPhaseLabel,
} from '../../shared/pomodoro';
import type { PomodoroPhase } from '../../shared/types';
import { usePomodoroClock } from '../hooks/usePomodoroClock';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface PomodoroPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PomodoroPopover({ isOpen, onClose }: PomodoroPopoverProps) {
  const pomodoroStart = useAppStore((s) => s.pomodoroStart);
  const pomodoroPause = useAppStore((s) => s.pomodoroPause);
  const pomodoroReset = useAppStore((s) => s.pomodoroReset);
  const pomodoroSetPhase = useAppStore((s) => s.pomodoroSetPhase);
  const pomodoroUpdateConfig = useAppStore((s) => s.pomodoroUpdateConfig);
  const pomodoroToggleCenter = useAppStore((s) => s.pomodoroToggleCenter);
  const pomodoroTestChime = useAppStore((s) => s.pomodoroTestChime);

  const { pomodoro, remainingMs, progress } = usePomodoroClock();

  const panelRef = useRef<HTMLDivElement | null>(null);
  const [showDurations, setShowDurations] = useState(false);
  const [workDraft, setWorkDraft] = useState(String(pomodoro.config.workMinutes));
  const [shortDraft, setShortDraft] = useState(String(pomodoro.config.shortBreakMinutes));
  const [longDraft, setLongDraft] = useState(String(pomodoro.config.longBreakMinutes));

  useEffect(() => {
    setWorkDraft(String(pomodoro.config.workMinutes));
    setShortDraft(String(pomodoro.config.shortBreakMinutes));
    setLongDraft(String(pomodoro.config.longBreakMinutes));
  }, [
    pomodoro.config.workMinutes,
    pomodoro.config.shortBreakMinutes,
    pomodoro.config.longBreakMinutes,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest('[data-pomodoro-trigger="true"]')) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSkip = () => {
    const { nextPhase } = getNextPomodoroPhase(
      pomodoro.phase,
      pomodoro.completedWorkSessions,
      pomodoro.config.longBreakInterval
    );
    void pomodoroSetPhase(nextPhase);
  };

  const commitDuration = (
    key: 'workMinutes' | 'shortBreakMinutes' | 'longBreakMinutes',
    raw: string,
    max: number
  ) => {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setWorkDraft(String(pomodoro.config.workMinutes));
      setShortDraft(String(pomodoro.config.shortBreakMinutes));
      setLongDraft(String(pomodoro.config.longBreakMinutes));
      return;
    }
    const clamped = Math.max(1, Math.min(max, parsed));
    void pomodoroUpdateConfig({ [key]: clamped });
  };

  return createPortal(
    <div ref={panelRef} className="fixed right-4 bottom-14 z-40 xl:right-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex w-[320px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[336px]"
      >
        {/* Header */}
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Pomodoro</h2>
            <p className="text-[11px] text-white/68">
              {getPomodoroPhaseLabel(pomodoro.phase)} · {pomodoro.completedWorkSessions} done
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowDurations((v) => !v)}
              aria-expanded={showDurations}
              aria-label="Timer durations"
              title="Configure durations"
              className={`glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full ${
                showDurations ? 'bg-white/24 text-white' : 'text-white/85'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Pomodoro panel"
              title="Close"
              className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Phase switcher */}
        <div className="glass-segmented mb-4 w-full" role="tablist" aria-label="Pomodoro phases">
          {(
            [
              ['work', 'Focus'],
              ['shortBreak', 'Short'],
              ['longBreak', 'Long'],
            ] as Array<[PomodoroPhase, string]>
          ).map(([phase, label]) => (
            <button
              key={phase}
              type="button"
              role="tab"
              aria-selected={pomodoro.phase === phase}
              onClick={() => void pomodoroSetPhase(phase)}
              className={`glass-segmented__btn flex-1 cursor-pointer px-2.5 py-1 text-xs font-medium ${
                pomodoro.phase === phase ? 'glass-segmented__btn--active' : ''
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Countdown readout + hairline progress */}
        <div className="mb-4 flex flex-col items-center">
          <div className="text-5xl font-medium tracking-tight tabular-nums text-white [text-shadow:var(--text-shadow-subtle)]">
            {formatCountdown(remainingMs)}
          </div>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/14">
            <div
              className="h-full rounded-full bg-[var(--pm-accent-strong)] transition-[width] duration-300"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>

        {/* Controls */}
        <div className="mb-3.5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void pomodoroReset()}
            aria-label="Reset timer"
            title="Reset"
            className="glass-icon-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/88"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              void (pomodoro.status === 'running' ? pomodoroPause() : pomodoroStart())
            }
            className="flex h-9 min-w-[122px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white/22 px-5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)] transition hover:bg-white/30 active:scale-[0.98]"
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
            onClick={handleSkip}
            aria-label="Skip to next phase"
            title="Next phase"
            className="glass-icon-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/88"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        {/* Show in center clock switch */}
        <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/[0.08] pt-3">
          <div>
            <div className="text-xs font-medium text-white/94">Display in main clock</div>
            <div className="text-[11px] text-white/64">Replaces center clock with live timer</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={pomodoro.showInCenter}
            onClick={() => void pomodoroToggleCenter(!pomodoro.showInCenter)}
            className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
              pomodoro.showInCenter
                ? 'bg-[var(--pm-accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                : 'bg-white/18'
            }`}
          >
            <span
              className={`block h-4 w-4 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                pomodoro.showInCenter ? 'translate-x-[18px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </label>

        {/* Configurable durations & completion chime */}
        {showDurations && (
          <div className="mt-3 space-y-3 border-t border-white/[0.08] pt-3">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="pomo-work-min"
                  className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-white/68"
                >
                  Focus (m)
                </label>
                <input
                  id="pomo-work-min"
                  type="number"
                  min={1}
                  max={120}
                  value={workDraft}
                  onChange={(e) => {
                    setWorkDraft(e.target.value);
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n) && n >= 1 && n <= 120) {
                      void pomodoroUpdateConfig({ workMinutes: n });
                    }
                  }}
                  onBlur={() => commitDuration('workMinutes', workDraft, 120)}
                  className="glass-field w-full rounded-xl px-2.5 py-1.5 text-center text-xs tabular-nums text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="pomo-short-min"
                  className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-white/68"
                >
                  Short (m)
                </label>
                <input
                  id="pomo-short-min"
                  type="number"
                  min={1}
                  max={60}
                  value={shortDraft}
                  onChange={(e) => {
                    setShortDraft(e.target.value);
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n) && n >= 1 && n <= 60) {
                      void pomodoroUpdateConfig({ shortBreakMinutes: n });
                    }
                  }}
                  onBlur={() => commitDuration('shortBreakMinutes', shortDraft, 60)}
                  className="glass-field w-full rounded-xl px-2.5 py-1.5 text-center text-xs tabular-nums text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="pomo-long-min"
                  className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-white/68"
                >
                  Long (m)
                </label>
                <input
                  id="pomo-long-min"
                  type="number"
                  min={1}
                  max={90}
                  value={longDraft}
                  onChange={(e) => {
                    setLongDraft(e.target.value);
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n) && n >= 1 && n <= 90) {
                      void pomodoroUpdateConfig({ longBreakMinutes: n });
                    }
                  }}
                  onBlur={() => commitDuration('longBreakMinutes', longDraft, 90)}
                  className="glass-field w-full rounded-xl px-2.5 py-1.5 text-center text-xs tabular-nums text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
              <div className="min-w-0">
                <div className="text-xs font-medium text-white/94">Completion chime</div>
                <div className="text-[11px] text-white/64">
                  Soft Web Audio bell via offscreen engine
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void pomodoroTestChime()}
                  title="Preview chime sound"
                  className="glass-icon-btn flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium text-white/85"
                >
                  <Bell className="h-3 w-3" />
                  Test
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-label="Toggle Pomodoro completion chime"
                  aria-checked={pomodoro.config.chimeEnabled}
                  onClick={() =>
                    void pomodoroUpdateConfig({ chimeEnabled: !pomodoro.config.chimeEnabled })
                  }
                  className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
                    pomodoro.config.chimeEnabled
                      ? 'bg-[var(--pm-accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                      : 'bg-white/18'
                  }`}
                >
                  <span
                    className={`block h-4 w-4 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                      pomodoro.config.chimeEnabled ? 'translate-x-[18px]' : 'translate-x-[2px]'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        )}
      </GlassSurface>
    </div>,
    document.body
  );
}
