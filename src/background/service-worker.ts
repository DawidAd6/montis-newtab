import { cacheAndAnalyzeWallpaper, fetchBingCatalog } from '../shared/api/bing';
import { controlBrowserMedia, detectBrowserNowPlaying } from '../shared/api/browserMedia';
import {
  connectSpotifyWithPkce,
  controlSpotifyPlayback,
  disconnectSpotify,
  fetchSpotifyNowPlaying,
  getSpotifyConnectionStatus,
} from '../shared/api/spotify';
import { fetchLatestGitHubRelease } from '../shared/api/updates';
import { fetchUnsplashCatalog } from '../shared/api/unsplash';
import { fetchOpenMeteoWeather } from '../shared/api/weather';
import { extractArtworkAccentColor } from '../shared/color';
import { DEFAULT_PERSISTED_STATE, FALLBACK_WALLPAPERS } from '../shared/defaults';
import {
  clampPomodoroConfig,
  getNextPomodoroPhase,
  getPomodoroDurationMs,
  getPomodoroPhaseLabel,
} from '../shared/pomodoro';
import {
  buildDnrRulesForDomains,
  getSiteBlockerStatus,
  normalizeDomain,
  SITE_BLOCKER_RULE_ID_BASE,
  SITE_BLOCKER_RULE_ID_MAX,
  SNOOZE_DURATION_MINUTES,
} from '../shared/siteBlocker';
import {
  mergeSoundMixerState,
  readSessionSoundState,
  writeSessionSoundState,
} from '../shared/sounds';
import {
  mergeWithDefaults,
  readPersistedState,
  STORAGE_KEY,
  writePersistedState,
} from '../shared/storage';
import { mergeTabStashes } from '../shared/tabStash';
import type {
  MediaControlAction,
  NowPlayingTrack,
  OffscreenMessage,
  PersistedAppState,
  PomodoroConfig,
  PomodoroPhase,
  PomodoroState,
  RuntimeMessage,
  RuntimeResponse,
  SoundMixerState,
  TabStashCollection,
  UpdateInfo,
  WallpaperItem,
} from '../shared/types';
import { deleteWallpaperBlob, pruneWallpaperBlobs } from '../shared/wallpaperDb';

const ALARM_WEATHER = 'montis-refresh-weather';
const ALARM_WALLPAPERS = 'montis-refresh-wallpapers';
const ALARM_UPDATES = 'montis-check-updates';
const ALARM_POMODORO = 'montis-pomodoro-end';
const ALARM_BLOCKER_SNOOZE = 'montis-blocker-snooze';
const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
const WEATHER_TTL_MS = 15 * 60 * 1000;
const WALLPAPER_REFRESH_COOLDOWN_MS = 30 * 60 * 1000;
const UPDATE_CHECK_TTL_MS = 24 * 60 * 60 * 1000;

// Serializes all chrome.storage.local read-modify-write mutations inside the Service Worker
// so concurrent alarms, weather refreshes, wallpaper syncs, and Pomodoro actions never clobber each other.
let storageMutex: Promise<unknown> = Promise.resolve();
let blockerMutex: Promise<unknown> = Promise.resolve();
let soundMutex: Promise<unknown> = Promise.resolve();
let soundGeneration = 0;
let creatingOffscreen: Promise<void> | null = null;
let inFlightWallpaperSync: Promise<PersistedAppState> | null = null;
let inFlightUpdateCheck: Promise<UpdateInfo | null> | null = null;
let lastBrowserMediaTabId: number | null = null;
let lastResolvedTrack: NowPlayingTrack | null = null;

function withStorageLock<T>(task: () => Promise<T>): Promise<T> {
  const next = storageMutex.then(task, task);
  storageMutex = next.catch(() => {});
  return next;
}

function withBlockerLock<T>(task: () => Promise<T>): Promise<T> {
  const next = blockerMutex.then(task, task);
  blockerMutex = next.catch(() => {});
  return next;
}

function withSoundLock<T>(task: () => Promise<T>): Promise<T> {
  const next = soundMutex.then(task, task);
  soundMutex = next.catch(() => {});
  return next;
}

function mutatePersistedState(
  updater: (current: PersistedAppState) => PersistedAppState
): Promise<PersistedAppState> {
  return withStorageLock(async () => {
    const current = await readPersistedState();
    const next = updater(current);
    await writePersistedState(next);
    return next;
  });
}

async function ensureAlarms(): Promise<void> {
  const existing = await chrome.alarms.getAll();
  const names = new Set(existing.map((a) => a.name));

  if (!names.has(ALARM_WEATHER)) {
    await chrome.alarms.create(ALARM_WEATHER, { periodInMinutes: 20 });
  }
  if (!names.has(ALARM_WALLPAPERS)) {
    await chrome.alarms.create(ALARM_WALLPAPERS, { periodInMinutes: 360 });
  }
  if (!names.has(ALARM_UPDATES)) {
    await chrome.alarms.create(ALARM_UPDATES, { periodInMinutes: 1440 });
  }
}

async function checkForUpdates(force = false): Promise<UpdateInfo | null> {
  if (!force && inFlightUpdateCheck) {
    return inFlightUpdateCheck;
  }

  const pending = (async () => {
    const state = await readPersistedState();
    if (!force && !state.settings.checkForUpdates) {
      return state.updateInfo;
    }

    const existing = state.updateInfo;
    if (!force && existing && Date.now() - existing.checkedAt < UPDATE_CHECK_TTL_MS) {
      return existing;
    }

    const latest = await fetchLatestGitHubRelease();
    const nextState = await mutatePersistedState((current) => ({
      ...current,
      updateInfo: latest,
      dismissedUpdateVersion:
        force && latest && current.dismissedUpdateVersion === latest.latestVersion
          ? null
          : current.dismissedUpdateVersion,
    }));
    return nextState.updateInfo;
  })().finally(() => {
    if (inFlightUpdateCheck === pending) {
      inFlightUpdateCheck = null;
    }
  });

  if (!force) {
    inFlightUpdateCheck = pending;
  }
  return pending;
}

// ============================================================================
// Hybrid Media Notch Engine (Spotify PKCE + Browser Audio Tabs)
// ============================================================================

async function getHybridNowPlaying(): Promise<NowPlayingTrack | null> {
  const state = await readPersistedState();
  if (!state.settings.showMediaNotch) {
    lastResolvedTrack = null;
    return null;
  }

  const [spotifyTrack, browserTrack] = await Promise.all([
    fetchSpotifyNowPlaying().catch(() => null),
    state.settings.mediaBrowserTabsEnabled
      ? detectBrowserNowPlaying(lastBrowserMediaTabId).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (browserTrack?.tabId !== undefined) {
    lastBrowserMediaTabId = browserTrack.tabId;
  } else {
    lastBrowserMediaTabId = null;
  }

  let resolved: NowPlayingTrack | null = null;
  if (spotifyTrack?.isPlaying) {
    resolved = spotifyTrack;
  } else if (browserTrack?.isPlaying) {
    resolved = browserTrack;
  } else if (spotifyTrack) {
    resolved = spotifyTrack;
  } else if (browserTrack) {
    resolved = browserTrack;
  }

  if (resolved?.artworkUrl) {
    const accentColor = await extractArtworkAccentColor(resolved.artworkUrl);
    if (accentColor) {
      resolved = { ...resolved, accentColor };
    }
  }

  lastResolvedTrack = resolved;
  return resolved;
}

async function handleMediaControl(
  action: MediaControlAction,
  options?: { positionMs?: number; volumePercent?: number; tabId?: number }
): Promise<NowPlayingTrack | null> {
  const explicitTabId = options?.tabId;
  const track = lastResolvedTrack ?? (await getHybridNowPlaying());

  if (action === 'focusTab') {
    const targetTabId = explicitTabId ?? track?.tabId;
    if (targetTabId !== undefined) {
      await controlBrowserMedia(targetTabId, 'focusTab');
    }
    return track;
  }

  // If the UI explicitly targeted a browser tab, control it directly even if the SW just woke up
  if (explicitTabId !== undefined && (!track || track.source === 'browser')) {
    lastBrowserMediaTabId = explicitTabId;
    await controlBrowserMedia(explicitTabId, action, {
      positionMs: options?.positionMs,
      volumePercent: options?.volumePercent,
    });
    const delayMs = action === 'next' || action === 'previous' ? 450 : 120;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return getHybridNowPlaying();
  }

  if (!track) {
    throw new Error('No active media session found.');
  }

  if (track.source === 'spotify') {
    const expectedPlaying = action === 'toggle' ? !track.isPlaying : track.isPlaying;
    await controlSpotifyPlayback(action, {
      isCurrentlyPlaying: track.isPlaying,
      positionMs: options?.positionMs,
      volumePercent: options?.volumePercent,
    });

    // For volume/seek/toggle, Spotify's GET /me/player is eventually consistent (500-1200ms lag).
    // Preserve the newly applied local state so the UI stays snappy without snapping back.
    if (action === 'volume' && typeof options?.volumePercent === 'number') {
      const updated: NowPlayingTrack = {
        ...track,
        volumePercent: Math.max(0, Math.min(100, Math.round(options.volumePercent))),
      };
      lastResolvedTrack = updated;
      return updated;
    }

    if (action === 'toggle') {
      const elapsed = track.isPlaying ? Math.max(0, Date.now() - track.updatedAt) : 0;
      const frozenProgress =
        typeof track.progressMs === 'number'
          ? typeof track.durationMs === 'number'
            ? Math.min(track.durationMs, track.progressMs + elapsed)
            : track.progressMs + elapsed
          : undefined;
      const updated: NowPlayingTrack = {
        ...track,
        isPlaying: expectedPlaying,
        progressMs: frozenProgress,
        updatedAt: Date.now(),
      };
      lastResolvedTrack = updated;
      return updated;
    }

    if (action === 'seek' && typeof options?.positionMs === 'number') {
      const updated: NowPlayingTrack = {
        ...track,
        progressMs: Math.max(0, Math.round(options.positionMs)),
        updatedAt: Date.now(),
      };
      lastResolvedTrack = updated;
      return updated;
    }

    // For next/previous, give Spotify a moment to switch tracks then fetch the fresh track
    await new Promise((resolve) => setTimeout(resolve, 550));
    return getHybridNowPlaying();
  }

  if (track.tabId !== undefined) {
    await controlBrowserMedia(track.tabId, action, {
      positionMs: options?.positionMs,
      volumePercent: options?.volumePercent,
    });
    const delayMs = action === 'next' || action === 'previous' ? 450 : 120;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return getHybridNowPlaying();
  }

  return getHybridNowPlaying();
}

async function refreshWeather(force = false): Promise<PersistedAppState> {
  const state = await readPersistedState();
  const cache = state.weatherCache;
  const loc = state.settings.weatherLocation;

  const hasProFields = Boolean(cache?.hourly?.length && cache?.daily?.length);
  const isFresh =
    cache &&
    hasProFields &&
    cache.locationName === loc.name &&
    Date.now() - cache.fetchedAt < WEATHER_TTL_MS;

  if (!force && isFresh) {
    return state;
  }

  const weather = await fetchOpenMeteoWeather(loc);
  return mutatePersistedState((latest) => ({
    ...latest,
    weatherCache: weather,
  }));
}

function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function computeDailyWallpaperKey(
  source: 'bing' | 'unsplash',
  firstIncoming: WallpaperItem
): string {
  if (source === 'bing') {
    return `bing:${firstIncoming.dateKey || firstIncoming.id}`;
  }
  return `unsplash:${getLocalDateKey()}`;
}

function buildMergedCatalog(
  existingCatalog: WallpaperItem[],
  incoming: WallpaperItem[],
  incomingSource: 'bing' | 'unsplash',
  pinnedWallpaperId: string | null = null
): WallpaperItem[] {
  const existingById = new Map(existingCatalog.map((w) => [w.id, w]));

  const customItems = existingCatalog.filter((w) => w.source === 'custom');
  const otherRemoteItems = existingCatalog.filter(
    (w) => w.source !== incomingSource && w.source !== 'custom' && w.source !== 'fallback'
  );

  const mergedIncoming: WallpaperItem[] = incoming.map((item) => {
    const prev = existingById.get(item.id);
    if (!prev) return item;
    return {
      ...item,
      lqip: prev.lqip,
      palette: prev.palette,
    };
  });

  // Preserve a pinned wallpaper from incomingSource even after it ages out of the latest remote batch
  const pinnedSameSource =
    pinnedWallpaperId && !mergedIncoming.some((w) => w.id === pinnedWallpaperId)
      ? existingCatalog
          .filter((w) => w.id === pinnedWallpaperId && w.source === incomingSource)
          .map((w) =>
            w.source === 'bing' && w.imageUrl.endsWith('_1920x1080.jpg')
              ? { ...w, imageUrl: w.imageUrl.replace(/_1920x1080\.jpg$/, '_UHD.jpg') }
              : w
          )
      : [];

  const fallbacks = FALLBACK_WALLPAPERS.map((fb) => existingById.get(fb.id) ?? fb);

  // Deduplicate by id while preserving priority order:
  // custom -> fresh incoming -> preserved pinned remote -> other remote -> fallbacks
  const seen = new Set<string>();
  const combined: WallpaperItem[] = [];
  for (const list of [
    customItems,
    mergedIncoming,
    pinnedSameSource,
    otherRemoteItems,
    fallbacks,
  ]) {
    for (const item of list) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
  }
  return combined;
}

function resolveActiveWallpaperAfterSync(params: {
  catalog: WallpaperItem[];
  source: 'bing' | 'unsplash';
  activeWallpaperId: string;
  pinnedWallpaperId: string | null;
  lastDailyWallpaperKey: string | null;
  forceSwitchToLatest: boolean;
}): {
  activeWallpaperId: string;
  lastDailyWallpaperKey: string | null;
} {
  const {
    catalog,
    source,
    activeWallpaperId,
    pinnedWallpaperId,
    lastDailyWallpaperKey,
    forceSwitchToLatest,
  } = params;

  const firstIncoming = catalog.find((w) => w.source === source) ?? catalog[0];
  if (!firstIncoming) {
    return { activeWallpaperId, lastDailyWallpaperKey };
  }

  const dailyKey = computeDailyWallpaperKey(source, firstIncoming);
  const isPinnedValid = Boolean(
    pinnedWallpaperId && catalog.some((w) => w.id === pinnedWallpaperId)
  );
  const isActiveValid = catalog.some((w) => w.id === activeWallpaperId);
  const isOnFallback = FALLBACK_WALLPAPERS.some((fb) => fb.id === activeWallpaperId);
  const isNewDailyPhoto = lastDailyWallpaperKey !== dailyKey;

  if (isPinnedValid) {
    return {
      activeWallpaperId: isActiveValid ? activeWallpaperId : pinnedWallpaperId!,
      lastDailyWallpaperKey,
    };
  }

  if (forceSwitchToLatest || isOnFallback || !isActiveValid || isNewDailyPhoto) {
    return {
      activeWallpaperId: firstIncoming.id,
      lastDailyWallpaperKey: dailyKey,
    };
  }

  return {
    activeWallpaperId,
    lastDailyWallpaperKey,
  };
}

async function finalizeWallpaperSync(
  incoming: WallpaperItem[],
  source: 'bing' | 'unsplash',
  forceSwitchToLatest: boolean
): Promise<PersistedAppState> {
  const state = await readPersistedState();
  if (incoming.length === 0) return state;

  const catalog = buildMergedCatalog(
    state.wallpaperCatalog,
    incoming,
    source,
    state.pinnedWallpaperId
  );

  // Evict stale cached blobs when an existing wallpaper's imageUrl upgrades (e.g. Bing 1080p -> 4K UHD)
  const previousUrlById = new Map(state.wallpaperCatalog.map((w) => [w.id, w.imageUrl]));
  const upgradedIds = catalog
    .filter((item) => {
      const prevUrl = previousUrlById.get(item.id);
      return Boolean(prevUrl && prevUrl !== item.imageUrl);
    })
    .map((item) => item.id);
  if (upgradedIds.length > 0) {
    await Promise.allSettled(upgradedIds.map((id) => deleteWallpaperBlob(id)));
  }

  const preliminary = resolveActiveWallpaperAfterSync({
    catalog,
    source,
    activeWallpaperId: state.activeWallpaperId,
    pinnedWallpaperId: state.pinnedWallpaperId,
    lastDailyWallpaperKey: state.lastDailyWallpaperKey,
    forceSwitchToLatest,
  });

  // Download + decode via createImageBitmap + analyze active wallpaper in IndexedDB (outside lock)
  const activeIdx = catalog.findIndex((w) => w.id === preliminary.activeWallpaperId);
  let analyzedActive: WallpaperItem | null = null;
  if (activeIdx >= 0 && catalog[activeIdx].source !== 'custom') {
    try {
      const activeUpgraded = upgradedIds.includes(catalog[activeIdx].id);
      analyzedActive = await cacheAndAnalyzeWallpaper(catalog[activeIdx], {
        forceRefetch: activeUpgraded,
      });
      catalog[activeIdx] = analyzedActive;
    } catch (err) {
      console.warn(`[SW] Failed to cache active ${source} wallpaper:`, err);
    }
  }

  const syncedAt = Date.now();

  // Re-merge against the latest catalog inside the lock so concurrent custom uploads/deletes/pins are preserved
  const nextState = await mutatePersistedState((latestBeforeWrite) => {
    const freshCatalog = buildMergedCatalog(
      latestBeforeWrite.wallpaperCatalog,
      incoming,
      source,
      latestBeforeWrite.pinnedWallpaperId
    ).map((item) => (analyzedActive && item.id === analyzedActive.id ? analyzedActive : item));

    const resolved = resolveActiveWallpaperAfterSync({
      catalog: freshCatalog,
      source,
      activeWallpaperId: latestBeforeWrite.activeWallpaperId,
      pinnedWallpaperId: latestBeforeWrite.pinnedWallpaperId,
      lastDailyWallpaperKey: latestBeforeWrite.lastDailyWallpaperKey,
      forceSwitchToLatest,
    });

    return {
      ...latestBeforeWrite,
      activeWallpaperId: resolved.activeWallpaperId,
      lastDailyWallpaperKey: resolved.lastDailyWallpaperKey,
      lastWallpaperSyncAt: syncedAt,
      wallpaperCatalog: freshCatalog,
    };
  });

  // Prune stale IndexedDB blobs (never deletes custom uploads) and prefetch upcoming remote wallpaper
  await pruneWallpaperBlobs(new Set(nextState.wallpaperCatalog.map((w) => w.id)));
  const resolvedIdx = nextState.wallpaperCatalog.findIndex(
    (w) => w.id === nextState.activeWallpaperId
  );
  const nextIdx = (Math.max(0, resolvedIdx) + 1) % nextState.wallpaperCatalog.length;
  const upcoming = nextState.wallpaperCatalog[nextIdx];
  if (upcoming && (upcoming.source === 'bing' || upcoming.source === 'unsplash')) {
    try {
      const analyzed = await cacheAndAnalyzeWallpaper(upcoming);
      await mutatePersistedState((fresh) => ({
        ...fresh,
        wallpaperCatalog: fresh.wallpaperCatalog.map((w) =>
          w.id === analyzed.id ? analyzed : w
        ),
      }));
    } catch {
      // Best-effort prefetch
    }
  }

  return nextState;
}

function runCoalescedWallpaperSync(
  force: boolean,
  task: () => Promise<PersistedAppState>
): Promise<PersistedAppState> {
  if (!force && inFlightWallpaperSync) {
    return inFlightWallpaperSync;
  }
  const pending = task().finally(() => {
    if (inFlightWallpaperSync === pending) {
      inFlightWallpaperSync = null;
    }
  });
  if (!force) {
    inFlightWallpaperSync = pending;
  }
  return pending;
}

async function refreshBingWallpapers(forceSwitchToLatest = false): Promise<PersistedAppState> {
  return runCoalescedWallpaperSync(forceSwitchToLatest, async () => {
    const state = await readPersistedState();
    if (!forceSwitchToLatest) {
      const todayKey = getLocalDateKey();
      const latestBing = state.wallpaperCatalog.find((w) => w.source === 'bing');
      const hasAnyUhdBing = state.wallpaperCatalog.some(
        (w) => w.source === 'bing' && w.imageUrl.endsWith('_UHD.jpg')
      );
      const needsUhdMigration = Boolean(latestBing && !hasAnyUhdBing);
      const hasTodayBing = Boolean(latestBing?.dateKey && latestBing.dateKey >= todayKey);
      const isPinnedValid = Boolean(
        state.pinnedWallpaperId &&
          state.wallpaperCatalog.some((w) => w.id === state.pinnedWallpaperId)
      );
      const alreadyAppliedToday = Boolean(
        !needsUhdMigration &&
          hasTodayBing &&
          latestBing &&
          (isPinnedValid ||
            state.lastDailyWallpaperKey === computeDailyWallpaperKey('bing', latestBing))
      );
      if (alreadyAppliedToday) {
        return state;
      }

      const recentlySynced =
        state.lastWallpaperSyncAt > 0 &&
        Date.now() - state.lastWallpaperSyncAt < WALLPAPER_REFRESH_COOLDOWN_MS;
      if (!needsUhdMigration && !hasTodayBing && recentlySynced) {
        return state;
      }
    }

    const freshBing = await fetchBingCatalog();
    return finalizeWallpaperSync(freshBing, 'bing', forceSwitchToLatest);
  });
}

async function refreshUnsplashWallpapers(forceSwitchToLatest = false): Promise<PersistedAppState> {
  return runCoalescedWallpaperSync(forceSwitchToLatest, async () => {
    const state = await readPersistedState();
    const key = state.settings.unsplashAccessKey.trim();
    if (!key) {
      throw new Error('Add your Unsplash Access Key in Settings first.');
    }

    if (!forceSwitchToLatest) {
      const todayKey = getLocalDateKey();
      const todayDailyKey = `unsplash:${todayKey}`;
      const hasUnsplash = state.wallpaperCatalog.some((w) => w.source === 'unsplash');
      const isPinnedValid = Boolean(
        state.pinnedWallpaperId &&
          state.wallpaperCatalog.some((w) => w.id === state.pinnedWallpaperId)
      );
      const syncedToday =
        state.lastWallpaperSyncAt > 0 &&
        getLocalDateKey(new Date(state.lastWallpaperSyncAt)) === todayKey;

      if (hasUnsplash && (state.lastDailyWallpaperKey === todayDailyKey || (isPinnedValid && syncedToday))) {
        return state;
      }

      const recentlySynced =
        state.lastWallpaperSyncAt > 0 &&
        Date.now() - state.lastWallpaperSyncAt < WALLPAPER_REFRESH_COOLDOWN_MS;
      if (hasUnsplash && recentlySynced) {
        return state;
      }
    }

    const freshUnsplash = await fetchUnsplashCatalog(key, state.settings.unsplashQuery);
    return finalizeWallpaperSync(freshUnsplash, 'unsplash', forceSwitchToLatest);
  });
}

async function switchToNextWallpaper(): Promise<WallpaperItem> {
  const state = await readPersistedState();
  const catalog = [...state.wallpaperCatalog];
  if (catalog.length === 0) {
    throw new Error('Wallpaper catalog is empty');
  }

  const currentIndex = catalog.findIndex((w) => w.id === state.activeWallpaperId);
  const nextIndex = (currentIndex + 1) % catalog.length;
  let target = catalog[nextIndex];

  if (target.source !== 'custom') {
    try {
      target = await cacheAndAnalyzeWallpaper(target);
      catalog[nextIndex] = target;
    } catch (err) {
      console.warn('[SW] Could not fetch target wallpaper, using metadata/fallback:', err);
    }
  }

  const updatedState = await mutatePersistedState((latest) => {
    const existsInLatest = latest.wallpaperCatalog.some((w) => w.id === target.id);
    return {
      ...latest,
      activeWallpaperId: existsInLatest ? target.id : latest.activeWallpaperId,
      wallpaperCatalog: latest.wallpaperCatalog.map((w) => (w.id === target.id ? target : w)),
    };
  });

  // Pre-warm the one after next in the background
  const latestCatalog = updatedState.wallpaperCatalog;
  const latestActiveIndex = latestCatalog.findIndex((w) => w.id === updatedState.activeWallpaperId);
  const prefetchIndex = (Math.max(0, latestActiveIndex) + 1) % latestCatalog.length;
  const upcoming = latestCatalog[prefetchIndex];
  if (upcoming && (upcoming.source === 'bing' || upcoming.source === 'unsplash')) {
    cacheAndAnalyzeWallpaper(upcoming)
      .then((analyzed) =>
        mutatePersistedState((fresh) => ({
          ...fresh,
          wallpaperCatalog: fresh.wallpaperCatalog.map((w) =>
            w.id === analyzed.id ? analyzed : w
          ),
        }))
      )
      .catch(() => {});
  }

  return target;
}

// ============================================================================
// Pomodoro Engine (100% endTimestamp + chrome.alarms + chrome.notifications)
// ============================================================================

async function notifyPomodoroCompleted(
  finishedPhase: PomodoroPhase,
  nextPhase: PomodoroPhase,
  completedWorkSessions: number
): Promise<void> {
  if (!chrome.notifications?.create) return;

  const isWorkDone = finishedPhase === 'work';
  const title = isWorkDone ? 'Focus session complete' : `${getPomodoroPhaseLabel(finishedPhase)} complete`;
  const nextLabel = getPomodoroPhaseLabel(nextPhase);
  const message = isWorkDone
    ? `Nice work! Completed ${completedWorkSessions} session${completedWorkSessions === 1 ? '' : 's'}. Ready for ${nextLabel}.`
    : `Break finished. Ready to start ${nextLabel}.`;

  try {
    await chrome.notifications.create(`montis-pomodoro-${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title,
      message,
      priority: 2,
    });
  } catch (err) {
    console.warn('[SW] Failed to show Pomodoro notification:', err);
  }
}

async function savePomodoroState(
  updater: (current: PomodoroState) => PomodoroState
): Promise<PomodoroState> {
  const next = await mutatePersistedState((state) => ({
    ...state,
    pomodoro: updater(state.pomodoro),
  }));
  return next.pomodoro;
}

async function startPomodoro(): Promise<PomodoroState> {
  const result = await withStorageLock(async () => {
    const state = await readPersistedState();
    const p = state.pomodoro;
    if (p.status === 'running' && p.endTimestamp && p.endTimestamp > Date.now()) {
      await chrome.alarms.create(ALARM_POMODORO, { when: p.endTimestamp });
      return p;
    }

    const duration =
      p.status === 'paused' && p.remainingMs > 0
        ? p.remainingMs
        : getPomodoroDurationMs(p.phase, p.config);
    const endTimestamp = Date.now() + duration;

    const nextPomodoro: PomodoroState = {
      ...p,
      status: 'running',
      endTimestamp,
      remainingMs: duration,
    };

    await writePersistedState({
      ...state,
      pomodoro: nextPomodoro,
    });
    await chrome.alarms.clear(ALARM_POMODORO);
    await chrome.alarms.create(ALARM_POMODORO, { when: endTimestamp });
    return nextPomodoro;
  });

  await syncSiteBlockerRules();
  return result;
}

async function pausePomodoro(): Promise<PomodoroState> {
  const result = await withStorageLock(async () => {
    await chrome.alarms.clear(ALARM_POMODORO);
    const state = await readPersistedState();
    const p = state.pomodoro;
    let nextPomodoro: PomodoroState;
    if (p.status !== 'running' || !p.endTimestamp) {
      nextPomodoro = {
        ...p,
        status: p.status === 'idle' ? 'idle' : 'paused',
        endTimestamp: null,
      };
    } else {
      const remainingMs = Math.max(0, p.endTimestamp - Date.now());
      nextPomodoro = {
        ...p,
        status: remainingMs > 0 ? 'paused' : 'idle',
        endTimestamp: null,
        remainingMs: remainingMs > 0 ? remainingMs : getPomodoroDurationMs(p.phase, p.config),
      };
    }
    await writePersistedState({ ...state, pomodoro: nextPomodoro });
    return nextPomodoro;
  });

  await syncSiteBlockerRules();
  return result;
}

async function resetPomodoro(): Promise<PomodoroState> {
  const result = await withStorageLock(async () => {
    await chrome.alarms.clear(ALARM_POMODORO);
    const state = await readPersistedState();
    const nextPomodoro: PomodoroState = {
      ...state.pomodoro,
      status: 'idle',
      endTimestamp: null,
      remainingMs: getPomodoroDurationMs(state.pomodoro.phase, state.pomodoro.config),
    };
    await writePersistedState({ ...state, pomodoro: nextPomodoro });
    return nextPomodoro;
  });

  await syncSiteBlockerRules();
  return result;
}

async function setPomodoroPhase(phase: PomodoroPhase): Promise<PomodoroState> {
  const result = await withStorageLock(async () => {
    await chrome.alarms.clear(ALARM_POMODORO);
    const state = await readPersistedState();
    const nextPomodoro: PomodoroState = {
      ...state.pomodoro,
      phase,
      status: 'idle',
      endTimestamp: null,
      remainingMs: getPomodoroDurationMs(phase, state.pomodoro.config),
    };
    await writePersistedState({ ...state, pomodoro: nextPomodoro });
    return nextPomodoro;
  });

  await syncSiteBlockerRules();
  return result;
}

async function updatePomodoroConfig(patch: Partial<PomodoroConfig>): Promise<PomodoroState> {
  return savePomodoroState((p) => {
    const config = clampPomodoroConfig({ ...p.config, ...patch });
    const phaseDuration = getPomodoroDurationMs(p.phase, config);
    return {
      ...p,
      config,
      remainingMs:
        p.status === 'idle'
          ? phaseDuration
          : p.status === 'paused'
            ? Math.min(p.remainingMs, phaseDuration)
            : p.remainingMs,
    };
  });
}

async function togglePomodoroCenter(showInCenter: boolean): Promise<PomodoroState> {
  return savePomodoroState((p) => ({
    ...p,
    showInCenter,
  }));
}

async function checkAndCompletePomodoro(): Promise<PomodoroState> {
  let notificationPayload: {
    finishedPhase: PomodoroPhase;
    nextPhase: PomodoroPhase;
    completedWorkSessions: number;
    chimeEnabled: boolean;
  } | null = null;

  const result = await withStorageLock(async () => {
    const state = await readPersistedState();
    const p = state.pomodoro;
    if (p.status !== 'running' || !p.endTimestamp) {
      return p;
    }

    // Allow 1.5s tolerance for alarm jitter
    if (Date.now() < p.endTimestamp - 1500) {
      return p;
    }

    await chrome.alarms.clear(ALARM_POMODORO);
    const finishedPhase = p.phase;
    const { nextPhase, nextCompletedWorkSessions } = getNextPomodoroPhase(
      finishedPhase,
      p.completedWorkSessions,
      p.config.longBreakInterval
    );

    const nextPomodoro: PomodoroState = {
      ...p,
      phase: nextPhase,
      status: 'idle',
      endTimestamp: null,
      remainingMs: getPomodoroDurationMs(nextPhase, p.config),
      completedWorkSessions: nextCompletedWorkSessions,
    };

    await writePersistedState({
      ...state,
      pomodoro: nextPomodoro,
    });

    notificationPayload = {
      finishedPhase,
      nextPhase,
      completedWorkSessions: nextCompletedWorkSessions,
      chimeEnabled: p.config.chimeEnabled,
    };
    return nextPomodoro;
  });

  if (notificationPayload) {
    const { finishedPhase, nextPhase, completedWorkSessions, chimeEnabled } = notificationPayload;
    await Promise.allSettled([
      syncSiteBlockerRules(),
      notifyPomodoroCompleted(finishedPhase, nextPhase, completedWorkSessions),
      chimeEnabled
        ? playPomodoroChime(finishedPhase === 'work' ? 'workComplete' : 'breakComplete')
        : Promise.resolve(),
    ]);
  }

  return result;
}

async function reconcilePomodoroAlarm(): Promise<void> {
  const state = await readPersistedState();
  const p = state.pomodoro;
  if (p.status !== 'running' || !p.endTimestamp) return;

  if (Date.now() >= p.endTimestamp - 1500) {
    await checkAndCompletePomodoro();
  } else {
    await chrome.alarms.create(ALARM_POMODORO, { when: p.endTimestamp });
  }
}

// ============================================================================
// Focus Sounds & Chime Engine (chrome.offscreen + chrome.storage.session)
// ============================================================================

async function hasOffscreenDocument(): Promise<boolean> {
  if (!chrome.runtime?.getContexts) return false;
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
    documentUrls: [offscreenUrl],
  });
  return contexts.length > 0;
}

async function ensureOffscreenDocument(): Promise<void> {
  if (creatingOffscreen) {
    return creatingOffscreen;
  }

  const pending = (async () => {
    if (await hasOffscreenDocument()) return;
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_DOCUMENT_PATH,
        reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
        justification:
          'Play offline procedural Focus Sounds, custom ambient loops, and Pomodoro completion chimes.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('single offscreen')) {
        throw err;
      }
    }
  })().finally(() => {
    if (creatingOffscreen === pending) {
      creatingOffscreen = null;
    }
  });

  creatingOffscreen = pending;
  return pending;
}

async function sendOffscreenMessage(
  message: OffscreenMessage,
  createIfMissing = true
): Promise<RuntimeResponse> {
  if (createIfMissing) {
    await ensureOffscreenDocument();
  } else if (!(await hasOffscreenDocument())) {
    return { ok: true };
  }

  // Retry briefly if the newly-created offscreen ES module is still registering its onMessage listener
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = (await chrome.runtime.sendMessage(message)) as RuntimeResponse | undefined;
      if (res && res.ok === false) {
        throw new Error(res.error || 'Offscreen audio engine returned an error.');
      }
      return res ?? { ok: true };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('Receiving end does not exist') || attempt === 4) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function getReconciledSoundState(): Promise<SoundMixerState> {
  return withSoundLock(async () => {
    const sessionState = await readSessionSoundState();
    if (sessionState.isPlaying) {
      const alive = await hasOffscreenDocument();
      if (!alive) {
        const reconciled: SoundMixerState = { ...sessionState, isPlaying: false };
        await writeSessionSoundState(reconciled);
        return reconciled;
      }
    }
    return sessionState;
  });
}

async function updateSoundMixer(incoming: SoundMixerState): Promise<SoundMixerState> {
  const myGen = ++soundGeneration;
  const sanitized = mergeSoundMixerState(incoming);

  return withSoundLock(async () => {
    // Coalesce superseded rapid slider/toggle requests so stale values never clobber newer ones
    if (myGen !== soundGeneration) {
      return readSessionSoundState();
    }

    await writeSessionSoundState(sanitized);

    if (sanitized.isPlaying) {
      const persisted = await readPersistedState();
      if (myGen !== soundGeneration) {
        return readSessionSoundState();
      }
      await ensureOffscreenDocument();
      // Critical: if SOUND_STOP or a newer SOUND_UPDATE_MIXER arrived while creating offscreen, abort this stale sync
      if (myGen !== soundGeneration) {
        return readSessionSoundState();
      }
      const customTrackIds = persisted.customSounds.map((s) => s.id);
      await sendOffscreenMessage(
        {
          target: 'offscreen',
          type: 'OFFSCREEN_AUDIO_SYNC',
          state: sanitized,
          customTrackIds,
        },
        false
      );
    } else {
      await sendOffscreenMessage(
        {
          target: 'offscreen',
          type: 'OFFSCREEN_AUDIO_STOP',
        },
        false
      );
    }

    return sanitized;
  });
}

async function stopSoundMixer(): Promise<SoundMixerState> {
  const myGen = ++soundGeneration;

  return withSoundLock(async () => {
    if (myGen !== soundGeneration) {
      return readSessionSoundState();
    }
    const current = await readSessionSoundState();
    const stopped: SoundMixerState = { ...current, isPlaying: false };
    await writeSessionSoundState(stopped);
    await sendOffscreenMessage(
      {
        target: 'offscreen',
        type: 'OFFSCREEN_AUDIO_STOP',
      },
      false
    );
    return stopped;
  });
}

async function playPomodoroChime(variant: 'workComplete' | 'breakComplete'): Promise<void> {
  try {
    await sendOffscreenMessage(
      {
        target: 'offscreen',
        type: 'OFFSCREEN_PLAY_CHIME',
        variant,
      },
      true
    );
  } catch (err) {
    console.warn('[SW] Failed to play Pomodoro chime:', err);
  }
}

// ============================================================================
// Site Blocker Engine (declarativeNetRequest + chrome.alarms temporary snooze)
// ============================================================================

async function syncSiteBlockerRules(): Promise<void> {
  if (!chrome.declarativeNetRequest?.updateDynamicRules) return;

  await withBlockerLock(async () => {
    const now = Date.now();
    let state = await readPersistedState();

    // Prune expired snoozes from persisted state
    const hadExpiredSnooze = Object.values(state.siteBlocker.snoozedUntil).some(
      (expiry) => typeof expiry !== 'number' || expiry <= now
    );

    if (hadExpiredSnooze) {
      state = await mutatePersistedState((latest) => {
        const cleaned: Record<string, number> = {};
        for (const [domain, expiry] of Object.entries(latest.siteBlocker.snoozedUntil)) {
          if (typeof expiry === 'number' && expiry > now) {
            cleaned[domain] = expiry;
          }
        }
        return {
          ...latest,
          siteBlocker: {
            ...latest.siteBlocker,
            snoozedUntil: cleaned,
          },
        };
      });
    }

    // Compute soonest remaining snooze from the freshest state after pruning
    let soonestSnoozeExpiry: number | null = null;
    for (const expiry of Object.values(state.siteBlocker.snoozedUntil)) {
      if (typeof expiry === 'number' && expiry > now) {
        if (soonestSnoozeExpiry === null || expiry < soonestSnoozeExpiry) {
          soonestSnoozeExpiry = expiry;
        }
      }
    }

    // Reconcile snooze wakeup alarm
    await chrome.alarms.clear(ALARM_BLOCKER_SNOOZE);
    if (soonestSnoozeExpiry !== null) {
      await chrome.alarms.create(ALARM_BLOCKER_SNOOZE, {
        when: Math.max(Date.now() + 1000, soonestSnoozeExpiry),
      });
    }

    const status = getSiteBlockerStatus(state, now);
    const addRules = status.active ? buildDnrRulesForDomains(status.activeDomains) : [];

    const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existingRules
      .map((rule) => rule.id)
      .filter((id) => id >= SITE_BLOCKER_RULE_ID_BASE && id <= SITE_BLOCKER_RULE_ID_MAX);

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules,
    });
  });
}

async function snoozeBlockedDomain(
  rawDomain: string,
  minutes = SNOOZE_DURATION_MINUTES
): Promise<{ domain: string; until: number }> {
  const domain = normalizeDomain(rawDomain);
  if (!domain) {
    throw new Error('Invalid domain name.');
  }
  const safeMinutes = Math.max(1, Math.min(60, Math.round(minutes)));
  const until = Date.now() + safeMinutes * 60 * 1000;

  await mutatePersistedState((latest) => ({
    ...latest,
    siteBlocker: {
      ...latest.siteBlocker,
      snoozedUntil: {
        ...latest.siteBlocker.snoozedUntil,
        [domain]: until,
      },
    },
  }));

  await syncSiteBlockerRules();
  return { domain, until };
}

async function clearBlockedDomainSnooze(rawDomain: string): Promise<void> {
  const domain = normalizeDomain(rawDomain);
  if (!domain) return;

  await mutatePersistedState((latest) => {
    const nextSnoozes = { ...latest.siteBlocker.snoozedUntil };
    delete nextSnoozes[domain];
    return {
      ...latest,
      siteBlocker: {
        ...latest.siteBlocker,
        snoozedUntil: nextSnoozes,
      },
    };
  });

  await syncSiteBlockerRules();
}

// ============================================================================
// Top-level synchronous MV3 event registrations (survives SW restart)
// ============================================================================

async function refreshConfiguredDailyWallpapers(
  force = false
): Promise<PersistedAppState> {
  const state = await readPersistedState();
  if (
    state.settings.wallpaperProvider === 'unsplash' &&
    state.settings.unsplashAccessKey.trim()
  ) {
    return refreshUnsplashWallpapers(force);
  }
  return refreshBingWallpapers(force);
}

chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    if (details.reason === 'install') {
      await writePersistedState(DEFAULT_PERSISTED_STATE);
    } else {
      const merged = await readPersistedState();
      await writePersistedState(merged);
    }
    await ensureAlarms();
    await reconcilePomodoroAlarm();
    await syncSiteBlockerRules();
    await Promise.allSettled([
      refreshWeather(true),
      refreshConfiguredDailyWallpapers(false),
      checkForUpdates(false),
    ]);
  } catch (err) {
    console.error('[SW] onInstalled error:', err);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await ensureAlarms();
    await reconcilePomodoroAlarm();
    await syncSiteBlockerRules();
    await Promise.allSettled([
      refreshWeather(false),
      refreshConfiguredDailyWallpapers(false),
      checkForUpdates(false),
    ]);
  } catch (err) {
    console.error('[SW] onStartup error:', err);
  }
});

// Automatically keep Site Blocker DNR rules in sync whenever Focus Mode, Pomodoro, or Blocker config changes
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const change = changes[STORAGE_KEY];
  if (!change?.newValue) return;

  const prev = change.oldValue
    ? mergeWithDefaults(change.oldValue as Partial<PersistedAppState>)
    : null;
  const next = mergeWithDefaults(change.newValue as Partial<PersistedAppState>);

  const blockerChanged =
    !prev ||
    prev.settings.focusMode !== next.settings.focusMode ||
    prev.pomodoro.status !== next.pomodoro.status ||
    prev.pomodoro.phase !== next.pomodoro.phase ||
    JSON.stringify(prev.siteBlocker) !== JSON.stringify(next.siteBlocker);

  if (blockerChanged) {
    void syncSiteBlockerRules();
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  try {
    if (alarm.name === ALARM_WEATHER) {
      await refreshWeather(true);
    } else if (alarm.name === ALARM_WALLPAPERS) {
      await refreshConfiguredDailyWallpapers(false);
    } else if (alarm.name === ALARM_UPDATES) {
      await checkForUpdates(false);
    } else if (alarm.name === ALARM_POMODORO) {
      await checkAndCompletePomodoro();
    } else if (alarm.name === ALARM_BLOCKER_SNOOZE) {
      await syncSiteBlockerRules();
    }
  } catch (err) {
    console.warn('[SW] Alarm handler failed:', alarm.name, err);
  }
});

chrome.runtime.onMessage.addListener(
  (
    message: RuntimeMessage | { target?: string },
    _sender,
    sendResponse: (res: RuntimeResponse) => void
  ) => {
    // Ignore messages routed to the offscreen audio document
    if (!message || (message as { target?: string }).target === 'offscreen') {
      return false;
    }

    (async () => {
      try {
        const msg = message as RuntimeMessage;
        switch (msg.type) {
          case 'REFRESH_WALLPAPERS': {
            const state = await refreshBingWallpapers(Boolean(msg.force));
            sendResponse({ ok: true, data: state.activeWallpaperId });
            return;
          }
          case 'REFRESH_UNSPLASH': {
            const state = await refreshUnsplashWallpapers(Boolean(msg.force));
            sendResponse({ ok: true, data: state.activeWallpaperId });
            return;
          }
          case 'NEXT_WALLPAPER': {
            const next = await switchToNextWallpaper();
            sendResponse({ ok: true, data: next });
            return;
          }
          case 'REFRESH_WEATHER': {
            const state = await refreshWeather(Boolean(msg.force));
            sendResponse({ ok: true, data: state.weatherCache });
            return;
          }
          case 'PREFETCH_WALLPAPER_BLOB': {
            const state = await readPersistedState();
            const item = state.wallpaperCatalog.find((w) => w.id === msg.wallpaperId);
            if (!item) {
              sendResponse({ ok: false, error: 'Wallpaper not found' });
              return;
            }
            if (item.source === 'custom') {
              sendResponse({ ok: true, data: item });
              return;
            }
            const analyzed = await cacheAndAnalyzeWallpaper(item);
            await mutatePersistedState((latest) => ({
              ...latest,
              wallpaperCatalog: latest.wallpaperCatalog.map((w) =>
                w.id === analyzed.id ? analyzed : w
              ),
            }));
            sendResponse({ ok: true, data: analyzed });
            return;
          }
          case 'POMODORO_START': {
            const data = await startPomodoro();
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_PAUSE': {
            const data = await pausePomodoro();
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_RESET': {
            const data = await resetPomodoro();
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_SET_PHASE': {
            const data = await setPomodoroPhase(msg.phase);
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_UPDATE_CONFIG': {
            const data = await updatePomodoroConfig(msg.config);
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_TOGGLE_CENTER': {
            const data = await togglePomodoroCenter(Boolean(msg.showInCenter));
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_CHECK': {
            const data = await checkAndCompletePomodoro();
            sendResponse({ ok: true, data });
            return;
          }
          case 'POMODORO_TEST_CHIME': {
            await playPomodoroChime('workComplete');
            sendResponse({ ok: true });
            return;
          }
          case 'SOUND_GET_STATE': {
            const data = await getReconciledSoundState();
            sendResponse({ ok: true, data });
            return;
          }
          case 'SOUND_UPDATE_MIXER': {
            const data = await updateSoundMixer(msg.state);
            sendResponse({ ok: true, data });
            return;
          }
          case 'SOUND_STOP': {
            const data = await stopSoundMixer();
            sendResponse({ ok: true, data });
            return;
          }
          case 'BLOCKER_SYNC': {
            await syncSiteBlockerRules();
            sendResponse({ ok: true });
            return;
          }
          case 'BLOCKER_SNOOZE_DOMAIN': {
            const data = await snoozeBlockedDomain(msg.domain, msg.minutes);
            sendResponse({ ok: true, data });
            return;
          }
          case 'BLOCKER_CLEAR_SNOOZE': {
            await clearBlockedDomainSnooze(msg.domain);
            sendResponse({ ok: true });
            return;
          }
          case 'TAB_STASH_SAVE': {
            const validated = mergeTabStashes([msg.collection])[0];
            if (!validated) {
              sendResponse({ ok: false, error: 'Invalid tab stash collection.' });
              return;
            }
            const nextState = await mutatePersistedState((latest) => ({
              ...latest,
              tabStashes: [validated, ...latest.tabStashes],
            }));
            sendResponse({ ok: true, data: nextState.tabStashes as TabStashCollection[] });
            return;
          }
          case 'CHECK_FOR_UPDATES': {
            const data = await checkForUpdates(Boolean(msg.force));
            sendResponse({ ok: true, data });
            return;
          }
          case 'MEDIA_GET_NOW_PLAYING': {
            const data = await getHybridNowPlaying();
            sendResponse({ ok: true, data });
            return;
          }
          case 'MEDIA_CONTROL': {
            const data = await handleMediaControl(msg.action, {
              positionMs: msg.positionMs,
              volumePercent: msg.volumePercent,
              tabId: msg.tabId,
            });
            sendResponse({ ok: true, data });
            return;
          }
          case 'SPOTIFY_CONNECT': {
            const data = await connectSpotifyWithPkce(msg.clientId);
            sendResponse({ ok: true, data });
            return;
          }
          case 'SPOTIFY_DISCONNECT': {
            await disconnectSpotify();
            lastResolvedTrack = null;
            sendResponse({ ok: true, data: { connected: false } });
            return;
          }
          case 'SPOTIFY_GET_STATUS': {
            const data = await getSpotifyConnectionStatus();
            sendResponse({ ok: true, data });
            return;
          }
          default:
            sendResponse({ ok: false, error: 'Unknown message type' });
        }
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    return true; // Keep message channel open for async response
  }
);
