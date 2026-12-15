import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  Disc3,
  ExternalLink,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { extractArtworkAccentColor } from '../../shared/color';
import { useAppStore } from '../store/useAppStore';

const POLL_PLAYING_MS = 8_000;
const POLL_IDLE_MS = 16_000;
const HOVER_OPEN_DELAY_MS = 100;
const HOVER_CLOSE_DELAY_MS = 340;
const COLLAPSE_ANIM_MS = 280;
const VOLUME_DEBOUNCE_MS = 160;
const FULL_CAPSULE_WIDTH = 236;
const MINI_CAPSULE_WIDTH = 64;
const FULL_CLEARANCE_PX = 20;
const MINI_CLEARANCE_PX = 16;

type NotchDisplayMode = 'full' | 'mini' | 'hidden';

function formatTrackTime(ms: number | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '0:00';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface MediaNotchProps {
  isOpen: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onClose: () => void;
}

export function MediaNotch({ isOpen, onOpen, onToggle, onClose }: MediaNotchProps) {
  const showMediaNotch = useAppStore((s) => s.settings.showMediaNotch);
  const showLinksBar = useAppStore((s) => s.settings.showLinksBar);
  const showWeather = useAppStore((s) => s.settings.showWeather);
  const focusMode = useAppStore((s) => s.settings.focusMode);
  const linksCount = useAppStore((s) => s.links.length);
  const nowPlaying = useAppStore((s) => s.nowPlaying);
  const refreshNowPlaying = useAppStore((s) => s.refreshNowPlaying);
  const controlMedia = useAppStore((s) => s.controlMedia);

  const notchRef = useRef<HTMLDivElement | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement | null>(null);
  const trackEndTriggeredRef = useRef<string | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const collapseTimerRef = useRef<number | null>(null);
  const volumeDebounceRef = useRef<number | null>(null);
  const isDraggingVolumeRef = useRef(false);
  const lastNonZeroVolumeRef = useRef(65);
  const prevIsOpenRef = useRef(isOpen);

  const [artFailed, setArtFailed] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [isControlling, setIsControlling] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);
  const [localVolume, setLocalVolume] = useState<number | null>(null);
  const [fallbackAccent, setFallbackAccent] = useState<string | undefined>(undefined);
  const [displayMode, setDisplayMode] = useState<NotchDisplayMode>('full');
  const [viewState, setViewState] = useState<'compact' | 'expanded' | 'closing'>(() =>
    isOpen ? 'expanded' : 'compact'
  );

  // Measure viewport dimensions + actual top-bar clearance to switch cleanly between full -> mini -> hidden
  useEffect(() => {
    if (!showMediaNotch) return;

    let rafId: number | null = null;

    const measure = () => {
      rafId = null;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minHiddenWidth = focusMode ? 520 : 640;
      const minFullWidth = focusMode ? 760 : 1024;

      if (vw < minHiddenWidth || vh < 460) {
        setDisplayMode('hidden');
        return;
      }

      let leftBound = 16;
      let rightBound = vw - 16;
      if (!focusMode) {
        const linksNav = document.querySelector<HTMLElement>('[data-links-nav="true"]');
        if (linksNav) {
          leftBound = Math.max(leftBound, linksNav.getBoundingClientRect().right);
        }
        const weatherBtn = document.querySelector<HTMLElement>('[data-weather-trigger="true"]');
        if (weatherBtn) {
          rightBound = Math.min(rightBound, weatherBtn.getBoundingClientRect().left);
        }
      }

      const center = vw / 2;
      const halfFull = FULL_CAPSULE_WIDTH / 2 + FULL_CLEARANCE_PX;
      const halfMini = MINI_CAPSULE_WIDTH / 2 + MINI_CLEARANCE_PX;

      if (
        vw >= minFullWidth &&
        vh >= 500 &&
        center - halfFull >= leftBound &&
        center + halfFull <= rightBound
      ) {
        setDisplayMode('full');
      } else if (center - halfMini >= leftBound && center + halfMini <= rightBound) {
        setDisplayMode('mini');
      } else {
        setDisplayMode('hidden');
      }
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('resize', scheduleMeasure);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(scheduleMeasure);
      const linksNav = document.querySelector<HTMLElement>('[data-links-nav="true"]');
      const weatherBtn = document.querySelector<HTMLElement>('[data-weather-trigger="true"]');
      if (linksNav) observer.observe(linksNav);
      if (weatherBtn) observer.observe(weatherBtn);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleMeasure);
      observer?.disconnect();
    };
  }, [showMediaNotch, showLinksBar, showWeather, focusMode, linksCount]);

  // Reset popover state if window shrinks into hidden mode while expanded
  useEffect(() => {
    if (displayMode === 'hidden' && isOpen) {
      onClose();
    }
  }, [displayMode, isOpen, onClose]);

  // Coordinate smooth exit animation when closing from expanded -> compact
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;

    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }

    if (isOpen) {
      setViewState('expanded');
      return;
    }

    if (wasOpen) {
      setViewState('closing');
      collapseTimerRef.current = window.setTimeout(() => {
        collapseTimerRef.current = null;
        setViewState('compact');
      }, COLLAPSE_ANIM_MS);
    } else {
      setViewState('compact');
    }
  }, [isOpen]);

  useEffect(() => {
    setArtFailed(false);
    trackEndTriggeredRef.current = null;
  }, [nowPlaying?.artworkUrl, nowPlaying?.title]);

  // Client-side fallback accent extraction (e.g., local Vite preview without Service Worker)
  useEffect(() => {
    if (nowPlaying?.accentColor) {
      setFallbackAccent(undefined);
      return;
    }
    const url = nowPlaying?.artworkUrl;
    if (!url) {
      setFallbackAccent(undefined);
      return;
    }
    let cancelled = false;
    void extractArtworkAccentColor(url).then((color) => {
      if (!cancelled) setFallbackAccent(color);
    });
    return () => {
      cancelled = true;
    };
  }, [nowPlaying?.accentColor, nowPlaying?.artworkUrl]);

  // Keep local volume synced with incoming track state when user is not actively dragging
  useEffect(() => {
    if (isDraggingVolumeRef.current) return;
    if (typeof nowPlaying?.volumePercent === 'number') {
      setLocalVolume(nowPlaying.volumePercent);
      if (nowPlaying.volumePercent > 0) {
        lastNonZeroVolumeRef.current = nowPlaying.volumePercent;
      }
    } else {
      setLocalVolume(null);
    }
  }, [nowPlaying?.volumePercent]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (hoverOpenTimerRef.current !== null) window.clearTimeout(hoverOpenTimerRef.current);
      if (hoverCloseTimerRef.current !== null) window.clearTimeout(hoverCloseTimerRef.current);
      if (collapseTimerRef.current !== null) window.clearTimeout(collapseTimerRef.current);
      if (volumeDebounceRef.current !== null) window.clearTimeout(volumeDebounceRef.current);
    };
  }, []);

  // Poll only while this New Tab is visible (zero background API burn)
  useEffect(() => {
    if (!showMediaNotch) return;

    let timerId: number | null = null;
    let cancelled = false;

    const scheduleNext = (playing: boolean) => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void pollOnce();
      }, playing ? POLL_PLAYING_MS : POLL_IDLE_MS);
    };

    const pollOnce = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      const track = await refreshNowPlaying();
      scheduleNext(Boolean(track?.isPlaying));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pollOnce();
      } else if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };

    void pollOnce();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [showMediaNotch, refreshNowPlaying]);

  // Smooth 1s client-side progress interpolation while playing
  useEffect(() => {
    if (!nowPlaying?.isPlaying || typeof nowPlaying.durationMs !== 'number') return;
    setNowTick(Date.now());
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [nowPlaying?.isPlaying, nowPlaying?.updatedAt, nowPlaying?.durationMs]);

  // Trigger immediate refresh once interpolated track progress finishes
  useEffect(() => {
    if (
      !nowPlaying?.isPlaying ||
      typeof nowPlaying.progressMs !== 'number' ||
      typeof nowPlaying.durationMs !== 'number' ||
      nowPlaying.durationMs <= 0
    ) {
      return;
    }
    const elapsed = Math.max(0, nowTick - nowPlaying.updatedAt);
    if (nowPlaying.progressMs + elapsed >= nowPlaying.durationMs + 1200) {
      const signature = `${nowPlaying.source}:${nowPlaying.title}:${nowPlaying.updatedAt}`;
      if (trackEndTriggeredRef.current !== signature) {
        trackEndTriggeredRef.current = signature;
        void refreshNowPlaying();
      }
    }
  }, [nowPlaying, nowTick, refreshNowPlaying]);

  // Collapse on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: globalThis.MouseEvent) => {
      if (notchRef.current && !notchRef.current.contains(e.target as Node)) {
        onClose();
      }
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

  // Auto-clear transient playback error
  useEffect(() => {
    if (!controlError) return;
    const id = window.setTimeout(() => setControlError(null), 4000);
    return () => window.clearTimeout(id);
  }, [controlError]);

  if (!showMediaNotch || !nowPlaying || displayMode === 'hidden') {
    return null;
  }

  const clearHoverTimers = () => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    clearHoverTimers();
    if (isOpen) return;
    // If re-entering mid-collapse, re-open immediately without waiting
    if (viewState === 'closing') {
      onOpen();
      return;
    }
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      onOpen();
    }, HOVER_OPEN_DELAY_MS);
  };

  const handleMouseLeave = () => {
    clearHoverTimers();
    if (!isOpen || isDraggingVolumeRef.current) return;
    hoverCloseTimerRef.current = window.setTimeout(() => {
      hoverCloseTimerRef.current = null;
      if (!isDraggingVolumeRef.current) {
        onClose();
      }
    }, HOVER_CLOSE_DELAY_MS);
  };

  const hasProgress =
    typeof nowPlaying.progressMs === 'number' &&
    typeof nowPlaying.durationMs === 'number' &&
    nowPlaying.durationMs > 0;

  const liveProgressMs = hasProgress
    ? Math.min(
        nowPlaying.durationMs!,
        nowPlaying.progressMs! +
          (nowPlaying.isPlaying ? Math.max(0, nowTick - nowPlaying.updatedAt) : 0)
      )
    : 0;

  const progressPct = hasProgress
    ? Math.max(0, Math.min(100, (liveProgressMs / nowPlaying.durationMs!) * 100))
    : 0;

  const sourceLabel =
    nowPlaying.source === 'spotify'
      ? nowPlaying.deviceName
        ? `Spotify · ${nowPlaying.deviceName}`
        : 'Spotify'
      : nowPlaying.siteName || 'Browser Tab';

  const runControl = async (
    action: 'toggle' | 'next' | 'previous' | 'seek' | 'volume' | 'focusTab',
    options?: { positionMs?: number; volumePercent?: number }
  ) => {
    if (action !== 'volume' && isControlling) return;
    if (action !== 'volume') setIsControlling(true);
    setControlError(null);
    try {
      const res = await controlMedia(action, {
        positionMs: options?.positionMs,
        volumePercent: options?.volumePercent,
        tabId: nowPlaying.tabId,
      });
      if (!res.ok && res.error) {
        setControlError(res.error);
      }
    } finally {
      if (action !== 'volume') setIsControlling(false);
    }
  };

  const handleSeekClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (!hasProgress || !nowPlaying.durationMs) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    void runControl('seek', { positionMs: Math.round(ratio * nowPlaying.durationMs) });
  };

  const commitVolume = (nextVol: number, immediate = false) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
    setLocalVolume(clamped);
    if (clamped > 0) {
      lastNonZeroVolumeRef.current = clamped;
    }
    if (volumeDebounceRef.current !== null) {
      window.clearTimeout(volumeDebounceRef.current);
      volumeDebounceRef.current = null;
    }
    if (immediate) {
      void runControl('volume', { volumePercent: clamped });
    } else {
      volumeDebounceRef.current = window.setTimeout(() => {
        volumeDebounceRef.current = null;
        void runControl('volume', { volumePercent: clamped });
      }, VOLUME_DEBOUNCE_MS);
    }
  };

  const volumeFromClientY = (clientY: number): number => {
    const track = volumeTrackRef.current;
    if (!track) return localVolume ?? nowPlaying.volumePercent ?? 50;
    const rect = track.getBoundingClientRect();
    // Bottom = 0%, Top = 100%
    const ratio = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
    return Math.round(ratio * 100);
  };

  const handleVolumePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDraggingVolumeRef.current = true;
    clearHoverTimers();
    const nextVol = volumeFromClientY(e.clientY);
    commitVolume(nextVol, false);
  };

  const handleVolumePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingVolumeRef.current) return;
    const nextVol = volumeFromClientY(e.clientY);
    commitVolume(nextVol, false);
  };

  const handleVolumePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingVolumeRef.current) return;
    isDraggingVolumeRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const nextVol = volumeFromClientY(e.clientY);
    commitVolume(nextVol, true);
  };

  const handleVolumeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const current = localVolume ?? nowPlaying.volumePercent ?? 50;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      commitVolume(current + 5, true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      commitVolume(current - 5, true);
    }
  };

  const handleVolumeWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const current = localVolume ?? nowPlaying.volumePercent ?? 50;
    const delta = e.deltaY < 0 ? 5 : -5;
    commitVolume(current + delta, false);
  };

  const handleToggleMute = () => {
    const current = localVolume ?? nowPlaying.volumePercent ?? 65;
    if (current > 0) {
      lastNonZeroVolumeRef.current = current;
      commitVolume(0, true);
    } else {
      commitVolume(lastNonZeroVolumeRef.current || 65, true);
    }
  };

  const showArtwork = Boolean(nowPlaying.artworkUrl && !artFailed);
  const eqColor = nowPlaying.accentColor ?? fallbackAccent ?? 'var(--pm-accent-strong)';
  const canShowVolume =
    Boolean(nowPlaying.supportsVolume) &&
    typeof (localVolume ?? nowPlaying.volumePercent) === 'number';
  const displayedVolume = localVolume ?? nowPlaying.volumePercent ?? 0;
  const isShowingCard = viewState === 'expanded' || viewState === 'closing';
  const isMiniCompact = displayMode === 'mini';

  return (
    <div
      ref={notchRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`pointer-events-auto fixed top-3.5 left-1/2 z-30 -translate-x-1/2 transition-opacity ${
        focusMode && !isShowingCard
          ? 'opacity-40 hover:opacity-100 focus-within:opacity-100'
          : 'opacity-100'
      }`}
    >
      <div
        key={isShowingCard ? 'card' : isMiniCompact ? 'mini' : 'compact'}
        className={`media-notch-shell overflow-hidden ${
          viewState === 'closing'
            ? 'media-notch-shell--closing w-[356px] max-w-[calc(100vw-24px)]'
            : viewState === 'expanded'
              ? 'media-notch-shell--expanded w-[356px] max-w-[calc(100vw-24px)]'
              : isMiniCompact
                ? 'media-notch-shell--compact w-auto'
                : 'media-notch-shell--compact w-[236px] max-w-[calc(100vw-160px)]'
        }`}
      >
        {!isShowingCard ? (
          /* Compact Floating Dynamic Island Capsule (full or mini artwork+bars) */
          <button
            type="button"
            onClick={() => {
              clearHoverTimers();
              onToggle();
            }}
            aria-expanded={false}
            aria-label={`Now playing: ${nowPlaying.title} by ${nowPlaying.artist}. Hover or click to expand.`}
            title={`${nowPlaying.title} — ${nowPlaying.artist}`}
            className={`group relative z-10 flex h-10 cursor-pointer items-center text-left ${
              isMiniCompact
                ? 'gap-2 px-2.5'
                : 'w-full justify-between gap-2.5 px-3'
            }`}
          >
            {/* Mini rounded album art (concentric with 14px capsule corners) */}
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[7px] bg-white/14 ring-1 ring-white/25">
              {showArtwork ? (
                <img
                  src={nowPlaying.artworkUrl}
                  alt=""
                  onError={() => setArtFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Disc3 className="h-3.5 w-3.5 text-white/75" />
              )}
            </span>

            {/* Concise track title (hidden in mini mode on smaller windows) */}
            {!isMiniCompact && (
              <span className="min-w-0 flex-1 truncate text-xs font-medium tracking-tight text-white/94 transition group-hover:text-white">
                {nowPlaying.title}
              </span>
            )}

            {/* 3-bar audio equalizer (adaptive to album cover accent color) */}
            <span
              aria-hidden="true"
              className={`flex h-3 shrink-0 items-end gap-[2px] ${isMiniCompact ? '' : 'pr-1'}`}
            >
              <span
                className={`w-[2.5px] rounded-full transition-colors duration-300 ${
                  nowPlaying.isPlaying ? 'notch-eq-bar h-3' : 'h-1 bg-white/45'
                }`}
                style={
                  nowPlaying.isPlaying
                    ? {
                        backgroundColor: eqColor,
                        boxShadow: `0 0 6px color-mix(in oklab, ${eqColor} 55%, transparent)`,
                      }
                    : undefined
                }
              />
              <span
                className={`w-[2.5px] rounded-full transition-colors duration-300 ${
                  nowPlaying.isPlaying ? 'notch-eq-bar notch-eq-bar--2 h-3' : 'h-1.5 bg-white/45'
                }`}
                style={
                  nowPlaying.isPlaying
                    ? {
                        backgroundColor: `color-mix(in oklab, ${eqColor} 76%, white 24%)`,
                        boxShadow: `0 0 6px color-mix(in oklab, ${eqColor} 55%, transparent)`,
                      }
                    : undefined
                }
              />
              <span
                className={`w-[2.5px] rounded-full transition-colors duration-300 ${
                  nowPlaying.isPlaying ? 'notch-eq-bar notch-eq-bar--3 h-3' : 'h-1 bg-white/45'
                }`}
                style={
                  nowPlaying.isPlaying
                    ? {
                        backgroundColor: eqColor,
                        boxShadow: `0 0 6px color-mix(in oklab, ${eqColor} 55%, transparent)`,
                      }
                    : undefined
                }
              />
            </span>
          </button>
        ) : (
          /* Expanded Floating Liquid Glass Media Capsule with right-side vertical volume rail */
          <div className="relative z-10 flex items-stretch gap-3 px-4 py-3.5">
            {/* Main player column */}
            <div className="min-w-0 flex-1">
              {/* Top row: artwork + track metadata */}
              <div className="flex items-start gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-white/12 shadow-[0_8px_20px_rgba(0,0,0,0.3)] ring-1 ring-white/24">
                  {showArtwork ? (
                    <img
                      src={nowPlaying.artworkUrl}
                      alt={`${nowPlaying.title} artwork`}
                      onError={() => setArtFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Disc3 className="h-6 w-6 text-white/70" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="truncate text-[13px] font-semibold tracking-tight text-white">
                    {nowPlaying.title}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-white/74">
                    {nowPlaying.artist}
                  </div>

                  {/* Source / Device pill */}
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {nowPlaying.source === 'browser' && nowPlaying.tabId !== undefined ? (
                      <button
                        type="button"
                        onClick={() => void runControl('focusTab')}
                        title="Switch to playing tab"
                        className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full bg-white/14 px-2 py-0.5 text-[10px] font-medium text-white/88 transition hover:bg-white/22 hover:text-white"
                      >
                        <span className="truncate">{sourceLabel}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </button>
                    ) : nowPlaying.trackUrl ? (
                      <a
                        href={nowPlaying.trackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open in Spotify"
                        className="inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-400/18 px-2 py-0.5 text-[10px] font-medium text-emerald-100 transition hover:bg-emerald-400/28"
                      >
                        <span className="truncate">{sourceLabel}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="inline-flex max-w-full items-center rounded-full bg-white/12 px-2 py-0.5 text-[10px] font-medium text-white/80">
                        <span className="truncate">{sourceLabel}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Interactive progress scrubber */}
              {hasProgress && (
                <div className="mt-3">
                  <button
                    type="button"
                    role="slider"
                    aria-label="Track progress"
                    aria-valuemin={0}
                    aria-valuemax={nowPlaying.durationMs}
                    aria-valuenow={liveProgressMs}
                    disabled={!nowPlaying.canControl || isControlling}
                    onClick={handleSeekClick}
                    className="group/bar flex h-3 w-full cursor-pointer items-center disabled:cursor-default"
                  >
                    <span className="relative h-1 w-full overflow-hidden rounded-full bg-white/16 transition-all group-hover/bar:h-1.5">
                      <span
                        className="block h-full rounded-full bg-white/90 transition-[width] duration-300 ease-linear"
                        style={{ width: `${progressPct}%` }}
                      />
                    </span>
                  </button>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] tabular-nums text-white/58">
                    <span>{formatTrackTime(liveProgressMs)}</span>
                    <span>{formatTrackTime(nowPlaying.durationMs)}</span>
                  </div>
                </div>
              )}

              {/* Playback transport controls */}
              <div className="mt-2.5 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isControlling}
                  onClick={() => void runControl('previous')}
                  aria-label="Previous track"
                  title="Previous"
                  className="glass-icon-btn flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/88 hover:text-white disabled:opacity-50"
                >
                  <SkipBack className="h-3.5 w-3.5 fill-current" />
                </button>

                <button
                  type="button"
                  disabled={isControlling}
                  onClick={() => void runControl('toggle')}
                  aria-label={nowPlaying.isPlaying ? 'Pause' : 'Play'}
                  title={nowPlaying.isPlaying ? 'Pause' : 'Play'}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_4px_14px_rgba(0,0,0,0.24)] transition hover:bg-white/30 active:scale-95 disabled:opacity-50"
                >
                  {nowPlaying.isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 translate-x-[1px] fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={isControlling}
                  onClick={() => void runControl('next')}
                  aria-label="Next track"
                  title="Next"
                  className="glass-icon-btn flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/88 hover:text-white disabled:opacity-50"
                >
                  <SkipForward className="h-3.5 w-3.5 fill-current" />
                </button>
              </div>

              {controlError && (
                <div
                  role="status"
                  className="mt-2 rounded-xl bg-red-500/20 px-2.5 py-1.5 text-center text-[11px] text-red-100"
                >
                  {controlError}
                </div>
              )}
            </div>

            {/* Right-side vertical bottom-to-top Liquid Glass volume rail */}
            {canShowVolume && (
              <div
                onWheel={handleVolumeWheel}
                className="flex w-7 shrink-0 flex-col items-center justify-between gap-1.5 border-l border-white/[0.1] pl-2.5"
              >
                <span className="text-[9px] font-medium tabular-nums text-white/62">
                  {displayedVolume}%
                </span>

                <div
                  ref={volumeTrackRef}
                  role="slider"
                  tabIndex={0}
                  aria-label="Playback volume"
                  aria-orientation="vertical"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={displayedVolume}
                  title={`Volume: ${displayedVolume}% (drag or scroll)`}
                  onPointerDown={handleVolumePointerDown}
                  onPointerMove={handleVolumePointerMove}
                  onPointerUp={handleVolumePointerUp}
                  onPointerCancel={handleVolumePointerUp}
                  onKeyDown={handleVolumeKeyDown}
                  className="group/vol relative flex w-5 flex-1 cursor-pointer touch-none items-center justify-center py-0.5 outline-none"
                >
                  <div className="relative h-full w-2 overflow-hidden rounded-full bg-white/16 transition-[width] duration-150 group-hover/vol:w-2.5">
                    <div
                      className="absolute inset-x-0 bottom-0 rounded-full bg-white/90 shadow-[0_0_8px_rgba(255,255,255,0.35)]"
                      style={{ height: `${displayedVolume}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={displayedVolume === 0 ? 'Unmute' : 'Mute'}
                  title={displayedVolume === 0 ? 'Unmute' : 'Mute'}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/75 transition hover:bg-white/14 hover:text-white"
                >
                  {displayedVolume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : displayedVolume < 50 ? (
                    <Volume1 className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
