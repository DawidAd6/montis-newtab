import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, ExternalLink, ShieldAlert, Timer } from 'lucide-react';
import { GlassSurface } from '../newtab/components/GlassSurface';
import { LiquidGlassProvider } from '../newtab/components/LiquidGlassRegistry';
import { DEFAULT_PERSISTED_STATE } from '../shared/defaults';
import { formatCountdown, getPomodoroPhaseLabel } from '../shared/pomodoro';
import {
  getSiteBlockerReasonLabel,
  getSiteBlockerStatus,
  normalizeDomain,
  SNOOZE_DURATION_MINUTES,
} from '../shared/siteBlocker';
import {
  applyPaletteAndBootSnapshot,
  getAssetUrl,
  mergeWithDefaults,
  readPersistedState,
  STORAGE_KEY,
} from '../shared/storage';
import type { PersistedAppState, RuntimeResponse } from '../shared/types';
import { getWallpaperBlob } from '../shared/wallpaperDb';

function readBlockedDomainFromQuery(): string {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('domain') ?? '';
  return normalizeDomain(raw) ?? raw.trim().slice(0, 120);
}

export function BlockedApp() {
  const [state, setState] = useState<PersistedAppState>(DEFAULT_PERSISTED_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());
  const [snoozing, setSnoozing] = useState(false);
  const [snoozeError, setSnoozeError] = useState<string | null>(null);
  const [wallpaperSrc, setWallpaperSrc] = useState<string | null>(null);
  const [wallpaperLoaded, setWallpaperLoaded] = useState(false);
  const objectUrlRef = useRef<string | null>(null);
  const lastPomoCheckRef = useRef<number>(0);

  const blockedDomain = useMemo(() => readBlockedDomainFromQuery(), []);

  useEffect(() => {
    let active = true;

    const syncFromPersisted = (next: PersistedAppState) => {
      if (!active) return;
      setState(next);
      setHydrated(true);
      const wp =
        next.wallpaperCatalog.find((w) => w.id === next.activeWallpaperId) ??
        next.wallpaperCatalog[0];
      if (wp) {
        applyPaletteAndBootSnapshot(
          wp.palette,
          wp.lqip,
          next.settings.reducedTransparency,
          next.settings.fontChoice
        );
      }
    };

    void readPersistedState().then(syncFromPersisted);

    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local') return;
      const change = changes[STORAGE_KEY];
      if (!change?.newValue) return;
      syncFromPersisted(mergeWithDefaults(change.newValue as Partial<PersistedAppState>));
    };

    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(onChanged);
    }

    return () => {
      active = false;
      if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(onChanged);
      }
    };
  }, []);

  // Load crisp wallpaper from IndexedDB / fallback over Frame-0 LQIP
  const activeWallpaper = useMemo(
    () =>
      state.wallpaperCatalog.find((w) => w.id === state.activeWallpaperId) ??
      state.wallpaperCatalog[0],
    [state.wallpaperCatalog, state.activeWallpaperId]
  );

  useEffect(() => {
    if (!hydrated || !activeWallpaper) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    const load = async () => {
      let src = '';
      if (activeWallpaper.source === 'fallback') {
        src = getAssetUrl(activeWallpaper.imageUrl);
      } else {
        const blob = await getWallpaperBlob(activeWallpaper.id);
        if (cancelled) return;
        if (blob) {
          src = URL.createObjectURL(blob);
          createdUrl = src;
        } else if (activeWallpaper.source !== 'custom' && activeWallpaper.imageUrl) {
          src = activeWallpaper.imageUrl;
        } else {
          src = getAssetUrl('wallpapers/uyuni-bolivia.webp');
        }
      }

      // Pre-decode off-screen so transition over Frame-0 LQIP never flashes a blank or broken frame
      const preloader = new Image();
      preloader.src = src;
      try {
        await preloader.decode();
      } catch {
        if (cancelled) return;
        if (createdUrl) {
          URL.revokeObjectURL(createdUrl);
          createdUrl = null;
        }
        src = getAssetUrl('wallpapers/uyuni-bolivia.webp');
      }

      if (cancelled) {
        if (createdUrl) URL.revokeObjectURL(createdUrl);
        return;
      }

      const prevUrl = objectUrlRef.current;
      objectUrlRef.current = createdUrl;
      setWallpaperLoaded(false);
      setWallpaperSrc(src);
      requestAnimationFrame(() => {
        if (!cancelled) setWallpaperLoaded(true);
      });
      if (prevUrl && prevUrl !== createdUrl) {
        URL.revokeObjectURL(prevUrl);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [hydrated, activeWallpaper?.id, activeWallpaper?.imageUrl, activeWallpaper?.source]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Live tick for Pomodoro countdown, alarm-jitter completion check, and snooze expiration
  useEffect(() => {
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const p = state.pomodoro;
      if (
        p.status === 'running' &&
        p.endTimestamp &&
        current >= p.endTimestamp &&
        current - lastPomoCheckRef.current >= 2000
      ) {
        lastPomoCheckRef.current = current;
        void chrome.runtime?.sendMessage({ type: 'POMODORO_CHECK' }).catch(() => {});
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state.pomodoro.status, state.pomodoro.endTimestamp]);

  const topTask = state.topTaskId
    ? state.tasks.find((t) => t.id === state.topTaskId) ?? null
    : null;

  const pomodoro = state.pomodoro;
  const isPomodoroRunning = pomodoro.status === 'running' && Boolean(pomodoro.endTimestamp);
  const isPomodoroPaused = pomodoro.status === 'paused';
  const showPomodoroCard = isPomodoroRunning || isPomodoroPaused;
  const remainingMs =
    isPomodoroRunning && pomodoro.endTimestamp
      ? Math.max(0, pomodoro.endTimestamp - now)
      : pomodoro.remainingMs;

  const blockerStatus = getSiteBlockerStatus(state, now);
  const isStillBlocked =
    !hydrated || (Boolean(blockedDomain) && blockerStatus.activeDomains.includes(blockedDomain));

  const handleBackToNewTab = async () => {
    try {
      if (typeof chrome !== 'undefined' && chrome.tabs?.getCurrent && chrome.tabs?.update) {
        const currentTab = await chrome.tabs.getCurrent();
        if (currentTab?.id !== undefined) {
          await chrome.tabs.update(currentTab.id, { url: 'chrome://newtab' });
          return;
        }
      }
    } catch {
      // Fallback below
    }
    window.location.href = getAssetUrl('newtab.html');
  };

  const handleSnooze = async () => {
    if (!blockedDomain || snoozing) return;
    setSnoozing(true);
    setSnoozeError(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'BLOCKER_SNOOZE_DOMAIN',
        domain: blockedDomain,
        minutes: SNOOZE_DURATION_MINUTES,
      })) as RuntimeResponse;
      if (!res?.ok) {
        setSnoozeError(res?.error || 'Could not snooze this domain.');
        setSnoozing(false);
        return;
      }
      window.location.href = `https://${blockedDomain}`;
    } catch (err) {
      setSnoozeError(err instanceof Error ? err.message : 'Could not snooze right now.');
      setSnoozing(false);
    }
  };

  const handleContinueUnblocked = () => {
    if (!blockedDomain) return;
    window.location.href = `https://${blockedDomain}`;
  };

  return (
    <LiquidGlassProvider reducedTransparency={state.settings.reducedTransparency}>
      {/* Background wallpaper + protective scrim */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        {wallpaperSrc && (
          <img
            src={wallpaperSrc}
            alt=""
            className={`h-full w-full object-cover object-center transition-opacity duration-500 ease-out ${
              wallpaperLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
        <div className="wallpaper-scrim absolute inset-0" />
      </div>

      {/* Centered Liquid Glass Interstitial */}
      <main className="relative z-10 flex min-h-screen w-full items-center justify-center p-6">
        <GlassSurface
          variant="panel"
          className="animate-glass-in w-full max-w-[468px] p-7 text-center"
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.34)]">
            <ShieldAlert className="h-6 w-6 text-white" />
          </div>

          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/14 px-3 py-1 text-[11px] font-medium tracking-wide text-white/90">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isStillBlocked ? 'bg-amber-300' : 'bg-emerald-300'
              }`}
            />
            {!hydrated
              ? 'Site Blocker · Active'
              : isStillBlocked
                ? `Site Blocker · ${getSiteBlockerReasonLabel(blockerStatus.reason)}`
                : 'Site Blocker · Unblocked'}
          </div>

          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white [text-shadow:var(--text-shadow-subtle)]">
            Stay with what matters
          </h1>

          {blockedDomain && (
            <p className="mt-1.5 text-sm text-white/75">
              <span className="font-medium text-white">{blockedDomain}</span> is paused to protect
              your focus.
            </p>
          )}

          {/* Contextual Focus Cards: Top Task + Pomodoro Countdown */}
          {(topTask || showPomodoroCard) && (
            <div className="mt-5 space-y-2.5 text-left">
              {topTask && (
                <div className="rounded-2xl bg-black/20 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/62">
                    <CheckCircle2 className="h-3 w-3" />
                    Today&apos;s Top Task
                  </div>
                  <p
                    className={`text-sm font-medium text-white ${
                      topTask.completed ? 'line-through opacity-65' : ''
                    }`}
                  >
                    {topTask.text}
                  </p>
                </div>
              )}

              {showPomodoroCard && (
                <div className="flex items-center justify-between rounded-2xl bg-black/20 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/62">
                      <Timer className="h-3 w-3" />
                      Pomodoro · {getPomodoroPhaseLabel(pomodoro.phase)}
                    </div>
                    <p className="mt-0.5 text-xs text-white/72">
                      {isPomodoroRunning ? 'Session in progress' : 'Timer paused'}
                    </p>
                  </div>
                  <div className="text-2xl font-medium tracking-tight tabular-nums text-white">
                    {formatCountdown(remainingMs)}
                  </div>
                </div>
              )}
            </div>
          )}

          {snoozeError && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-red-500/20 px-3 py-2 text-xs text-red-100"
            >
              {snoozeError}
            </div>
          )}

          {/* Primary & Snooze Actions */}
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleBackToNewTab()}
              className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white/24 px-4 py-2.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.42)] transition hover:bg-white/32 active:scale-[0.98]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to New Tab
            </button>

            {hydrated && blockedDomain && isStillBlocked && (
              <button
                type="button"
                disabled={snoozing}
                onClick={() => void handleSnooze()}
                className="glass-icon-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-medium text-white/90 disabled:opacity-60"
              >
                <Clock className="h-3.5 w-3.5" />
                {snoozing
                  ? 'Snoozing...'
                  : `Temporary ${SNOOZE_DURATION_MINUTES}-min snooze`}
              </button>
            )}

            {hydrated && blockedDomain && !isStillBlocked && (
              <button
                type="button"
                onClick={handleContinueUnblocked}
                className="glass-icon-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-medium text-white/95"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Continue to {blockedDomain}
              </button>
            )}
          </div>
        </GlassSurface>
      </main>
    </LiquidGlassProvider>
  );
}
