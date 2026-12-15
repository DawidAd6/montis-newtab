import { create } from 'zustand';
import { deleteAudioBlob, putAudioBlob } from '../../shared/audioDb';
import { analyzeImageBitmap } from '../../shared/color';
import { DEFAULT_PERSISTED_STATE } from '../../shared/defaults';
import { createInitialPomodoroState } from '../../shared/pomodoro';
import {
  BUILT_IN_QUOTE_IDS,
  getLocalQuoteDateKey,
  pickDailyQuoteId,
} from '../../shared/quotes';
import { normalizeDomain } from '../../shared/siteBlocker';
import {
  clampVolume,
  createDefaultSoundMixerState,
  mergeSoundMixerState,
  readSessionSoundState,
  SESSION_SOUND_KEY,
  type SoundPreset,
} from '../../shared/sounds';
import {
  applyPaletteAndBootSnapshot,
  mergeWithDefaults,
  normalizeUrl,
  readPersistedState,
  STORAGE_KEY,
  writePersistedState,
  type ParsedImportData,
} from '../../shared/storage';
import {
  restoreSingleStashedTab,
  restoreTabStashCollection,
  stashCurrentWindowTabs,
  type StashExecutionResult,
} from '../../shared/tabStash';
import type {
  CustomSoundItem,
  MediaControlAction,
  NowPlayingTrack,
  PersistedAppState,
  PomodoroConfig,
  PomodoroPhase,
  PomodoroState,
  QuickLink,
  RuntimeMessage,
  RuntimeResponse,
  SoundMixerState,
  SpotifyConnectionStatus,
  TabStashCollection,
  UpdateInfo,
  UserSettings,
  WallpaperItem,
  WeatherLocation,
} from '../../shared/types';
import { deleteWallpaperBlob, putWallpaperBlob } from '../../shared/wallpaperDb';

interface AppStoreState extends PersistedAppState {
  hydrated: boolean;
  isSwitchingWallpaper: boolean;
  isRefreshingWeather: boolean;
  isCheckingUpdates: boolean;
  isConnectingSpotify: boolean;
  nowPlaying: NowPlayingTrack | null;
  spotifyStatus: SpotifyConnectionStatus;
  soundMixer: SoundMixerState;

  hydrate: () => Promise<void>;
  applyExternalState: (next: PersistedAppState) => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  setWeatherLocation: (location: WeatherLocation) => Promise<void>;

  addLink: (title: string, url: string) => Promise<boolean>;
  updateLink: (id: string, title: string, url: string) => Promise<boolean>;
  removeLink: (id: string) => Promise<void>;
  reorderLinks: (fromIndex: number, toIndex: number) => Promise<void>;

  nextWallpaper: () => Promise<void>;
  selectWallpaper: (wallpaperId: string) => Promise<void>;
  togglePinWallpaper: (wallpaperId: string) => Promise<void>;
  uploadCustomWallpaper: (file: File) => Promise<{ ok: boolean; error?: string }>;
  deleteCustomWallpaper: (wallpaperId: string) => Promise<void>;
  refreshWallpapers: (force?: boolean) => Promise<RuntimeResponse>;
  refreshUnsplash: (force?: boolean) => Promise<RuntimeResponse>;
  refreshWeather: (force?: boolean) => Promise<void>;
  checkForUpdates: (force?: boolean) => Promise<RuntimeResponse<UpdateInfo | null>>;
  dismissUpdate: (version: string) => Promise<void>;

  // Media Notch (Hybrid Spotify PKCE + Browser Media)
  refreshNowPlaying: () => Promise<NowPlayingTrack | null>;
  controlMedia: (
    action: MediaControlAction,
    options?: { positionMs?: number; volumePercent?: number; tabId?: number }
  ) => Promise<RuntimeResponse<NowPlayingTrack | null>>;
  refreshSpotifyStatus: () => Promise<void>;
  connectSpotify: (clientId: string) => Promise<RuntimeResponse<SpotifyConnectionStatus>>;
  disconnectSpotify: () => Promise<void>;

  // Quotes
  addQuote: (text: string, author?: string) => Promise<boolean>;
  removeQuote: (id: string) => Promise<void>;
  selectQuote: (id: string) => Promise<void>;
  nextQuote: () => Promise<void>;

  // Tasks + Top Task
  addTaskList: (name: string) => Promise<boolean>;
  deleteTaskList: (listId: string) => Promise<void>;
  selectTaskList: (listId: string) => Promise<void>;
  addTask: (text: string, listId?: string) => Promise<boolean>;
  toggleTask: (taskId: string) => Promise<void>;
  updateTask: (taskId: string, text: string) => Promise<boolean>;
  deleteTask: (taskId: string) => Promise<void>;
  clearCompletedTasks: (listId: string) => Promise<void>;
  pinTopTask: (taskId: string | null) => Promise<void>;

  // Notes
  addNote: (title?: string) => Promise<string>;
  updateNote: (noteId: string, patch: { title?: string; content?: string }) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;
  selectNote: (noteId: string) => Promise<void>;

  // Pomodoro (backed by Service Worker endTimestamp + chrome.alarms)
  pomodoroStart: () => Promise<void>;
  pomodoroPause: () => Promise<void>;
  pomodoroReset: () => Promise<void>;
  pomodoroSetPhase: (phase: PomodoroPhase) => Promise<void>;
  pomodoroUpdateConfig: (config: Partial<PomodoroConfig>) => Promise<void>;
  pomodoroToggleCenter: (showInCenter: boolean) => Promise<void>;
  pomodoroCheck: () => Promise<void>;
  pomodoroTestChime: () => Promise<void>;

  // Focus Sounds (offscreen Web Audio API + chrome.storage.session + IndexedDB loops)
  soundTogglePlay: () => Promise<void>;
  soundSetMasterVolume: (volume: number) => Promise<void>;
  soundToggleMute: () => Promise<void>;
  soundToggleTrack: (trackId: string) => Promise<void>;
  soundSetTrackVolume: (trackId: string, volume: number) => Promise<void>;
  soundApplyPreset: (preset: SoundPreset) => Promise<void>;
  uploadCustomSound: (file: File) => Promise<{ ok: boolean; error?: string }>;
  deleteCustomSound: (soundId: string) => Promise<void>;

  // Site Blocker (declarativeNetRequest + chrome.alarms)
  blockerSetAlwaysOn: (enabled: boolean) => Promise<void>;
  blockerSetAutoFocus: (enabled: boolean) => Promise<void>;
  blockerAddDomain: (raw: string) => Promise<{ ok: boolean; error?: string }>;
  blockerToggleDomain: (id: string) => Promise<void>;
  blockerRemoveDomain: (id: string) => Promise<void>;
  blockerSnoozeDomain: (domain: string, minutes?: number) => Promise<void>;
  blockerClearSnooze: (domain: string) => Promise<void>;

  // Tab Stash & Tab Groups
  stashOpenTabs: (customName?: string) => Promise<StashExecutionResult>;
  restoreTabStash: (
    collectionId: string,
    removeAfterRestore?: boolean
  ) => Promise<{ ok: boolean; openedCount: number; error?: string }>;
  restoreSingleTab: (
    collectionId: string,
    tabId: string,
    removeAfterRestore?: boolean
  ) => Promise<boolean>;
  renameTabStash: (collectionId: string, name: string) => Promise<void>;
  removeTabFromStash: (collectionId: string, tabId: string) => Promise<void>;
  deleteTabStash: (collectionId: string) => Promise<void>;

  replaceImportedConfig: (data: ParsedImportData) => Promise<void>;
  resetToDefaults: () => Promise<void>;
}

function getActiveWallpaper(state: PersistedAppState): WallpaperItem {
  return (
    state.wallpaperCatalog.find((w) => w.id === state.activeWallpaperId) ??
    state.wallpaperCatalog[0] ??
    DEFAULT_PERSISTED_STATE.wallpaperCatalog[0]
  );
}

function syncVisualTokens(state: PersistedAppState): void {
  const active = getActiveWallpaper(state);
  applyPaletteAndBootSnapshot(
    active.palette,
    active.lqip,
    state.settings.reducedTransparency,
    state.settings.fontChoice
  );
}

function extractPersisted(state: AppStoreState): PersistedAppState {
  return {
    version: 1,
    settings: state.settings,
    links: state.links,
    activeWallpaperId: state.activeWallpaperId,
    pinnedWallpaperId: state.pinnedWallpaperId,
    lastDailyWallpaperKey: state.lastDailyWallpaperKey,
    lastWallpaperSyncAt: state.lastWallpaperSyncAt,
    wallpaperCatalog: state.wallpaperCatalog,
    weatherCache: state.weatherCache,
    quotes: state.quotes,
    activeQuoteId: state.activeQuoteId,
    lastDailyQuoteDate: state.lastDailyQuoteDate,
    removedQuoteIds: state.removedQuoteIds,
    taskLists: state.taskLists,
    activeTaskListId: state.activeTaskListId,
    tasks: state.tasks,
    topTaskId: state.topTaskId,
    notes: state.notes,
    activeNoteId: state.activeNoteId,
    pomodoro: state.pomodoro,
    customSounds: state.customSounds,
    siteBlocker: state.siteBlocker,
    tabStashes: state.tabStashes,
    updateInfo: state.updateInfo,
    dismissedUpdateVersion: state.dismissedUpdateVersion,
  };
}

async function sendSwMessage<T = unknown>(message: RuntimeMessage): Promise<RuntimeResponse<T>> {
  try {
    return (await chrome.runtime.sendMessage(message)) as RuntimeResponse<T>;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

let storageListenerRegistered = false;
let pendingSoundSyncCount = 0;

async function sendSoundSwMessage<T = SoundMixerState>(
  message: RuntimeMessage
): Promise<RuntimeResponse<T>> {
  pendingSoundSyncCount++;
  try {
    return await sendSwMessage<T>(message);
  } finally {
    pendingSoundSyncCount = Math.max(0, pendingSoundSyncCount - 1);
  }
}

export const useAppStore = create<AppStoreState>((set, get) => {
  const commitPersisted = async (
    prev: PersistedAppState,
    next: PersistedAppState,
    options?: {
      syncTokens?: boolean;
      extraSet?: Partial<AppStoreState>;
      rollbackExtra?: Partial<AppStoreState>;
    }
  ): Promise<boolean> => {
    set(options?.extraSet ? { ...next, ...options.extraSet } : next);
    if (options?.syncTokens) {
      syncVisualTokens(next);
    }
    try {
      await writePersistedState(next);
      return true;
    } catch (err) {
      console.error('[useAppStore] Failed to persist state, rolling back:', err);
      set(options?.rollbackExtra ? { ...prev, ...options.rollbackExtra } : prev);
      if (options?.syncTokens) {
        syncVisualTokens(prev);
      }
      return false;
    }
  };

  return {
  ...DEFAULT_PERSISTED_STATE,
  hydrated: false,
  isSwitchingWallpaper: false,
  isRefreshingWeather: false,
  isCheckingUpdates: false,
  isConnectingSpotify: false,
  nowPlaying: null,
  spotifyStatus: { connected: false },
  soundMixer: createDefaultSoundMixerState(),

  hydrate: async () => {
    let persisted = DEFAULT_PERSISTED_STATE;
    let sessionSound = createDefaultSoundMixerState();
    try {
      [persisted, sessionSound] = await Promise.all([
        readPersistedState(),
        readSessionSoundState(),
      ]);
    } catch (err) {
      console.error('[useAppStore] Failed to hydrate persisted state:', err);
    }

    // Rotate to a fresh random quote once per local calendar day
    const todayQuoteKey = getLocalQuoteDateKey();
    if (persisted.quotes.length > 1 && persisted.lastDailyQuoteDate !== todayQuoteKey) {
      const rotated: PersistedAppState = {
        ...persisted,
        activeQuoteId: pickDailyQuoteId(persisted.quotes, persisted.activeQuoteId),
        lastDailyQuoteDate: todayQuoteKey,
      };
      persisted = rotated;
      void writePersistedState(rotated).catch(() => {});
    }

    set({ ...persisted, soundMixer: sessionSound, hydrated: true });
    syncVisualTokens(persisted);

    if (!storageListenerRegistered && typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      storageListenerRegistered = true;
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local') {
          const change = changes[STORAGE_KEY];
          if (!change?.newValue) return;
          const next = mergeWithDefaults(change.newValue as Partial<PersistedAppState>);
          get().applyExternalState(next);
        } else if (areaName === 'session') {
          if (pendingSoundSyncCount > 0) return;
          const change = changes[SESSION_SOUND_KEY];
          if (!change?.newValue) return;
          const nextMixer = mergeSoundMixerState(
            change.newValue as Partial<SoundMixerState>
          );
          set({ soundMixer: nextMixer });
        }
      });
    }

    // Trigger non-blocking background checks
    void sendSwMessage<SoundMixerState>({ type: 'SOUND_GET_STATE' }).then((res) => {
      if (res.ok && res.data) {
        set({ soundMixer: mergeSoundMixerState(res.data) });
      }
    });
    void sendSwMessage({ type: 'REFRESH_WEATHER', force: false });
    if (persisted.pomodoro.status === 'running') {
      void sendSwMessage({ type: 'POMODORO_CHECK' });
    }
    if (
      persisted.settings.wallpaperProvider === 'unsplash' &&
      persisted.settings.unsplashAccessKey.trim()
    ) {
      void sendSwMessage({ type: 'REFRESH_UNSPLASH', force: false });
    } else {
      void sendSwMessage({ type: 'REFRESH_WALLPAPERS', force: false });
    }
    if (persisted.settings.checkForUpdates) {
      void sendSwMessage({ type: 'CHECK_FOR_UPDATES', force: false });
    }
    void sendSwMessage<SpotifyConnectionStatus>({ type: 'SPOTIFY_GET_STATUS' }).then((res) => {
      if (res.ok && res.data) {
        set({ spotifyStatus: res.data });
      }
    });
  },

  applyExternalState: (next) => {
    set({ ...next, hydrated: true });
    syncVisualTokens(next);
  },

  updateSettings: async (patch) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      settings: {
        ...current.settings,
        ...patch,
      },
    };
    await commitPersisted(current, next, { syncTokens: true });
  },

  setWeatherLocation: async (location) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      settings: {
        ...current.settings,
        weatherLocation: location,
      },
    };
    const ok = await commitPersisted(current, next, {
      extraSet: { isRefreshingWeather: true },
      rollbackExtra: { isRefreshingWeather: false },
    });
    if (!ok) return;
    try {
      await sendSwMessage({ type: 'REFRESH_WEATHER', force: true });
    } finally {
      set({ isRefreshingWeather: false });
    }
  },

  addLink: async (title, url) => {
    const safeUrl = normalizeUrl(url);
    const cleanTitle = title.trim().slice(0, 40);
    if (!safeUrl || !cleanTitle) return false;

    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      links: [...current.links, { id: crypto.randomUUID(), title: cleanTitle, url: safeUrl }],
    };
    return commitPersisted(current, next);
  },

  updateLink: async (id, title, url) => {
    const safeUrl = normalizeUrl(url);
    const cleanTitle = title.trim().slice(0, 40);
    if (!safeUrl || !cleanTitle) return false;

    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      links: current.links.map((l) =>
        l.id === id ? { ...l, title: cleanTitle, url: safeUrl } : l
      ),
    };
    return commitPersisted(current, next);
  },

  removeLink: async (id) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      links: current.links.filter((l) => l.id !== id),
    };
    await commitPersisted(current, next);
  },

  reorderLinks: async (fromIndex, toIndex) => {
    const current = extractPersisted(get());
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= current.links.length ||
      toIndex >= current.links.length
    ) {
      return;
    }
    const nextLinks: QuickLink[] = [...current.links];
    const [moved] = nextLinks.splice(fromIndex, 1);
    nextLinks.splice(toIndex, 0, moved);

    const next: PersistedAppState = {
      ...current,
      links: nextLinks,
    };
    await commitPersisted(current, next);
  },

  nextWallpaper: async () => {
    if (get().isSwitchingWallpaper) return;
    set({ isSwitchingWallpaper: true });
    try {
      const res = await sendSwMessage({ type: 'NEXT_WALLPAPER' });
      if (!res.ok) {
        const current = extractPersisted(get());
        const idx = current.wallpaperCatalog.findIndex((w) => w.id === current.activeWallpaperId);
        const nextItem = current.wallpaperCatalog[(idx + 1) % current.wallpaperCatalog.length];
        if (nextItem) {
          const next = { ...current, activeWallpaperId: nextItem.id };
          await commitPersisted(current, next, { syncTokens: true });
        }
      }
    } finally {
      set({ isSwitchingWallpaper: false });
    }
  },

  selectWallpaper: async (wallpaperId) => {
    const current = extractPersisted(get());
    const target = current.wallpaperCatalog.find((w) => w.id === wallpaperId);
    if (!target) return;
    const next: PersistedAppState = {
      ...current,
      activeWallpaperId: wallpaperId,
    };
    const ok = await commitPersisted(current, next, { syncTokens: true });
    if (ok && (target.source === 'bing' || target.source === 'unsplash')) {
      void sendSwMessage({ type: 'PREFETCH_WALLPAPER_BLOB', wallpaperId });
    }
  },

  togglePinWallpaper: async (wallpaperId) => {
    const current = extractPersisted(get());
    if (!current.wallpaperCatalog.some((w) => w.id === wallpaperId)) return;
    const isAlreadyPinned = current.pinnedWallpaperId === wallpaperId;
    const next: PersistedAppState = {
      ...current,
      pinnedWallpaperId: isAlreadyPinned ? null : wallpaperId,
      activeWallpaperId: isAlreadyPinned ? current.activeWallpaperId : wallpaperId,
    };
    await commitPersisted(current, next, { syncTokens: true });
  },

  uploadCustomWallpaper: async (file) => {
    if (!file.type.startsWith('image/')) {
      return { ok: false, error: 'Please choose an image file (JPEG, PNG, WebP, or AVIF).' };
    }
    if (file.size > 25 * 1024 * 1024) {
      return { ok: false, error: 'Image is larger than 25 MB. Choose a smaller photo.' };
    }

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const { palette, lqip } = await analyzeImageBitmap(bitmap);
      const id = `custom-${crypto.randomUUID()}`;
      const saved = await putWallpaperBlob(id, file);
      if (!saved) {
        return { ok: false, error: 'Could not save photo to local IndexedDB storage.' };
      }

      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Custom Photo';
      const newItem: WallpaperItem = {
        id,
        source: 'custom',
        location: cleanName.slice(0, 60),
        title: cleanName.slice(0, 60),
        imageUrl: '',
        lqip,
        palette,
      };

      const current = extractPersisted(get());
      const next: PersistedAppState = {
        ...current,
        activeWallpaperId: id,
        wallpaperCatalog: [newItem, ...current.wallpaperCatalog],
      };
      const ok = await commitPersisted(current, next, { syncTokens: true });
      if (!ok) {
        void deleteWallpaperBlob(id);
        return { ok: false, error: 'Could not save wallpaper metadata to local storage.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not decode image file. Try PNG, JPEG, or WebP.' };
    } finally {
      bitmap?.close();
    }
  },

  deleteCustomWallpaper: async (wallpaperId) => {
    const current = extractPersisted(get());
    const target = current.wallpaperCatalog.find((w) => w.id === wallpaperId);
    if (!target || target.source !== 'custom') return;

    const remainingCatalog = current.wallpaperCatalog.filter((w) => w.id !== wallpaperId);
    const nextActiveId =
      current.activeWallpaperId === wallpaperId
        ? remainingCatalog[0]?.id ?? DEFAULT_PERSISTED_STATE.activeWallpaperId
        : current.activeWallpaperId;
    const nextPinnedId = current.pinnedWallpaperId === wallpaperId ? null : current.pinnedWallpaperId;

    const next: PersistedAppState = {
      ...current,
      activeWallpaperId: nextActiveId,
      pinnedWallpaperId: nextPinnedId,
      wallpaperCatalog: remainingCatalog,
    };
    const ok = await commitPersisted(current, next, { syncTokens: true });
    if (ok) {
      await deleteWallpaperBlob(wallpaperId);
    }
  },

  refreshWallpapers: async (force = false) => {
    set({ isSwitchingWallpaper: true });
    try {
      return await sendSwMessage({ type: 'REFRESH_WALLPAPERS', force });
    } finally {
      set({ isSwitchingWallpaper: false });
    }
  },

  refreshUnsplash: async (force = true) => {
    set({ isSwitchingWallpaper: true });
    try {
      // Ensure latest Access Key & query from store are flushed to chrome.storage.local before SW reads
      try {
        await writePersistedState(extractPersisted(get()));
      } catch (err) {
        console.error('[useAppStore] Failed to flush settings before Unsplash refresh:', err);
        return { ok: false, error: 'Failed to save Unsplash settings before refresh.' };
      }
      return await sendSwMessage({ type: 'REFRESH_UNSPLASH', force });
    } finally {
      set({ isSwitchingWallpaper: false });
    }
  },

  refreshWeather: async (force = true) => {
    set({ isRefreshingWeather: true });
    try {
      await sendSwMessage({ type: 'REFRESH_WEATHER', force });
    } finally {
      set({ isRefreshingWeather: false });
    }
  },

  checkForUpdates: async (force = true) => {
    set({ isCheckingUpdates: true });
    try {
      return await sendSwMessage<UpdateInfo | null>({ type: 'CHECK_FOR_UPDATES', force });
    } finally {
      set({ isCheckingUpdates: false });
    }
  },

  dismissUpdate: async (version) => {
    const clean = version.trim();
    if (!clean) return;
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      dismissedUpdateVersion: clean,
    };
    await commitPersisted(current, next);
  },

  // --------------------------------------------------------------------------
  // Media Notch (Hybrid Spotify PKCE + Browser Media)
  // --------------------------------------------------------------------------
  refreshNowPlaying: async () => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      set({ nowPlaying: null });
      return null;
    }

    const res = await sendSwMessage<NowPlayingTrack | null>({ type: 'MEDIA_GET_NOW_PLAYING' });
    if (res.ok) {
      const track = res.data ?? null;
      set({ nowPlaying: track });
      return track;
    }
    return get().nowPlaying;
  },

  controlMedia: async (action, options) => {
    const prev = get().nowPlaying;

    // Instant optimistic UI update so Play/Pause, Seek, and Volume respond in 0ms
    if (prev) {
      if (action === 'toggle') {
        const elapsed = prev.isPlaying ? Math.max(0, Date.now() - prev.updatedAt) : 0;
        const frozenProgress =
          typeof prev.progressMs === 'number'
            ? typeof prev.durationMs === 'number'
              ? Math.min(prev.durationMs, prev.progressMs + elapsed)
              : prev.progressMs + elapsed
            : undefined;
        set({
          nowPlaying: {
            ...prev,
            isPlaying: !prev.isPlaying,
            progressMs: frozenProgress,
            updatedAt: Date.now(),
          },
        });
      } else if (action === 'seek' && typeof options?.positionMs === 'number') {
        set({
          nowPlaying: {
            ...prev,
            progressMs: Math.max(0, Math.round(options.positionMs)),
            updatedAt: Date.now(),
          },
        });
      } else if (action === 'volume' && typeof options?.volumePercent === 'number') {
        set({
          nowPlaying: {
            ...prev,
            volumePercent: Math.max(0, Math.min(100, Math.round(options.volumePercent))),
          },
        });
      }
    }

    // In local Vite preview mode (outside Chrome extension runtime), keep optimistic state
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      return { ok: true, data: get().nowPlaying };
    }

    const res = await sendSwMessage<NowPlayingTrack | null>({
      type: 'MEDIA_CONTROL',
      action,
      positionMs: options?.positionMs,
      volumePercent: options?.volumePercent,
      tabId: options?.tabId,
    });
    if (res.ok && res.data !== undefined) {
      set({ nowPlaying: res.data });
    } else if (!res.ok && prev) {
      // Roll back optimistic change if Spotify/tab rejected the command
      set({ nowPlaying: prev });
    }
    return res;
  },

  refreshSpotifyStatus: async () => {
    const res = await sendSwMessage<SpotifyConnectionStatus>({ type: 'SPOTIFY_GET_STATUS' });
    if (res.ok && res.data) {
      set({ spotifyStatus: res.data });
    }
  },

  connectSpotify: async (clientId) => {
    set({ isConnectingSpotify: true });
    try {
      const cleanId = clientId.trim();
      if (cleanId !== get().settings.spotifyClientId) {
        await get().updateSettings({ spotifyClientId: cleanId });
      }
      const res = await sendSwMessage<SpotifyConnectionStatus>({
        type: 'SPOTIFY_CONNECT',
        clientId: cleanId,
      });
      if (res.ok && res.data) {
        set({ spotifyStatus: res.data });
        void get().refreshNowPlaying();
      }
      return res;
    } finally {
      set({ isConnectingSpotify: false });
    }
  },

  disconnectSpotify: async () => {
    const res = await sendSwMessage<SpotifyConnectionStatus>({ type: 'SPOTIFY_DISCONNECT' });
    if (res.ok) {
      set({ spotifyStatus: { connected: false }, nowPlaying: null });
      void get().refreshNowPlaying();
    }
  },

  // --------------------------------------------------------------------------
  // Quotes
  // --------------------------------------------------------------------------
  addQuote: async (text, author) => {
    const cleanText = text.trim().slice(0, 180);
    if (!cleanText) return false;
    const cleanAuthor = author?.trim().slice(0, 60) || undefined;
    const id = `quote-custom-${crypto.randomUUID()}`;

    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      quotes: [{ id, text: cleanText, author: cleanAuthor, isCustom: true }, ...current.quotes],
      activeQuoteId: id,
      lastDailyQuoteDate: getLocalQuoteDateKey(),
    };
    return commitPersisted(current, next);
  },

  removeQuote: async (id) => {
    const current = extractPersisted(get());
    if (current.quotes.length <= 1) return;
    const remaining = current.quotes.filter((q) => q.id !== id);
    const nextRemoved =
      BUILT_IN_QUOTE_IDS.has(id) && !current.removedQuoteIds.includes(id)
        ? [...current.removedQuoteIds, id]
        : current.removedQuoteIds;
    const next: PersistedAppState = {
      ...current,
      quotes: remaining,
      activeQuoteId:
        current.activeQuoteId === id ? remaining[0].id : current.activeQuoteId,
      removedQuoteIds: nextRemoved,
    };
    await commitPersisted(current, next);
  },

  selectQuote: async (id) => {
    const current = extractPersisted(get());
    if (!current.quotes.some((q) => q.id === id)) return;
    const next: PersistedAppState = {
      ...current,
      activeQuoteId: id,
      lastDailyQuoteDate: getLocalQuoteDateKey(),
    };
    await commitPersisted(current, next);
  },

  nextQuote: async () => {
    const current = extractPersisted(get());
    if (current.quotes.length <= 1) return;
    const nextId = pickDailyQuoteId(current.quotes, current.activeQuoteId);
    const next: PersistedAppState = {
      ...current,
      activeQuoteId: nextId,
      lastDailyQuoteDate: getLocalQuoteDateKey(),
    };
    await commitPersisted(current, next);
  },

  // --------------------------------------------------------------------------
  // Tasks + Top Task
  // --------------------------------------------------------------------------
  addTaskList: async (name) => {
    const clean = name.trim().slice(0, 30);
    if (!clean) return false;
    const id = `list-${crypto.randomUUID()}`;
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      taskLists: [...current.taskLists, { id, name: clean }],
      activeTaskListId: id,
    };
    return commitPersisted(current, next);
  },

  deleteTaskList: async (listId) => {
    const current = extractPersisted(get());
    if (current.taskLists.length <= 1) return;
    const remainingLists = current.taskLists.filter((l) => l.id !== listId);
    const remainingTasks = current.tasks.filter((t) => t.listId !== listId);
    const topStillExists = current.topTaskId
      ? remainingTasks.some((t) => t.id === current.topTaskId)
      : false;

    const next: PersistedAppState = {
      ...current,
      taskLists: remainingLists,
      activeTaskListId:
        current.activeTaskListId === listId ? remainingLists[0].id : current.activeTaskListId,
      tasks: remainingTasks,
      topTaskId: topStillExists ? current.topTaskId : null,
    };
    await commitPersisted(current, next);
  },

  selectTaskList: async (listId) => {
    const current = extractPersisted(get());
    if (!current.taskLists.some((l) => l.id === listId)) return;
    const next: PersistedAppState = {
      ...current,
      activeTaskListId: listId,
    };
    await commitPersisted(current, next);
  },

  addTask: async (text, listId) => {
    const clean = text.trim().slice(0, 160);
    if (!clean) return false;
    const current = extractPersisted(get());
    const targetListId =
      listId && current.taskLists.some((l) => l.id === listId)
        ? listId
        : current.activeTaskListId;

    const next: PersistedAppState = {
      ...current,
      tasks: [
        ...current.tasks,
        {
          id: `task-${crypto.randomUUID()}`,
          listId: targetListId,
          text: clean,
          completed: false,
          createdAt: Date.now(),
        },
      ],
    };
    return commitPersisted(current, next);
  },

  toggleTask: async (taskId) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      tasks: current.tasks.map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed } : t
      ),
    };
    await commitPersisted(current, next);
  },

  updateTask: async (taskId, text) => {
    const clean = text.trim().slice(0, 160);
    if (!clean) return false;
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      tasks: current.tasks.map((t) => (t.id === taskId ? { ...t, text: clean } : t)),
    };
    return commitPersisted(current, next);
  },

  deleteTask: async (taskId) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      tasks: current.tasks.filter((t) => t.id !== taskId),
      topTaskId: current.topTaskId === taskId ? null : current.topTaskId,
    };
    await commitPersisted(current, next);
  },

  clearCompletedTasks: async (listId) => {
    const current = extractPersisted(get());
    const remaining = current.tasks.filter((t) => !(t.listId === listId && t.completed));
    const topStillExists = current.topTaskId
      ? remaining.some((t) => t.id === current.topTaskId)
      : false;
    const next: PersistedAppState = {
      ...current,
      tasks: remaining,
      topTaskId: topStillExists ? current.topTaskId : null,
    };
    await commitPersisted(current, next);
  },

  pinTopTask: async (taskId) => {
    const current = extractPersisted(get());
    const validId =
      taskId && current.tasks.some((t) => t.id === taskId) ? taskId : null;
    const next: PersistedAppState = {
      ...current,
      topTaskId: current.topTaskId === validId ? null : validId,
    };
    await commitPersisted(current, next);
  },

  // --------------------------------------------------------------------------
  // Markdown Notes
  // --------------------------------------------------------------------------
  addNote: async (title) => {
    const id = `note-${crypto.randomUUID()}`;
    const current = extractPersisted(get());
    const cleanTitle = title?.trim().slice(0, 60) || `Note ${current.notes.length + 1}`;
    const next: PersistedAppState = {
      ...current,
      notes: [
        {
          id,
          title: cleanTitle,
          content: '',
          updatedAt: Date.now(),
        },
        ...current.notes,
      ],
      activeNoteId: id,
    };
    const ok = await commitPersisted(current, next);
    return ok ? id : '';
  },

  updateNote: async (noteId, patch) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      notes: current.notes.map((n) =>
        n.id === noteId
          ? {
              ...n,
              title: patch.title !== undefined ? patch.title.slice(0, 80) : n.title,
              content: patch.content !== undefined ? patch.content : n.content,
              updatedAt: Date.now(),
            }
          : n
      ),
    };
    await commitPersisted(current, next);
  },

  deleteNote: async (noteId) => {
    const current = extractPersisted(get());
    if (current.notes.length <= 1) {
      // Clear single remaining note instead of leaving notes empty
      const next: PersistedAppState = {
        ...current,
        notes: current.notes.map((n) =>
          n.id === noteId ? { ...n, title: 'Scratchpad', content: '', updatedAt: Date.now() } : n
        ),
      };
      await commitPersisted(current, next);
      return;
    }
    const remaining = current.notes.filter((n) => n.id !== noteId);
    const next: PersistedAppState = {
      ...current,
      notes: remaining,
      activeNoteId: current.activeNoteId === noteId ? remaining[0].id : current.activeNoteId,
    };
    await commitPersisted(current, next);
  },

  selectNote: async (noteId) => {
    const current = extractPersisted(get());
    if (!current.notes.some((n) => n.id === noteId)) return;
    const next: PersistedAppState = {
      ...current,
      activeNoteId: noteId,
    };
    await commitPersisted(current, next);
  },

  // --------------------------------------------------------------------------
  // Pomodoro (Service Worker engine)
  // --------------------------------------------------------------------------
  pomodoroStart: async () => {
    const res = await sendSwMessage<PomodoroState>({ type: 'POMODORO_START' });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroPause: async () => {
    const res = await sendSwMessage<PomodoroState>({ type: 'POMODORO_PAUSE' });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroReset: async () => {
    const res = await sendSwMessage<PomodoroState>({ type: 'POMODORO_RESET' });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroSetPhase: async (phase) => {
    const res = await sendSwMessage<PomodoroState>({ type: 'POMODORO_SET_PHASE', phase });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroUpdateConfig: async (config) => {
    const res = await sendSwMessage<PomodoroState>({ type: 'POMODORO_UPDATE_CONFIG', config });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroToggleCenter: async (showInCenter) => {
    const res = await sendSwMessage<PomodoroState>({
      type: 'POMODORO_TOGGLE_CENTER',
      showInCenter,
    });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroCheck: async () => {
    const res = await sendSwMessage<PomodoroState>({ type: 'POMODORO_CHECK' });
    if (res.ok && res.data) set({ pomodoro: res.data });
  },

  pomodoroTestChime: async () => {
    await sendSwMessage({ type: 'POMODORO_TEST_CHIME' });
  },

  // --------------------------------------------------------------------------
  // Focus Sounds (offscreen Web Audio API + chrome.storage.session)
  // --------------------------------------------------------------------------
  soundTogglePlay: async () => {
    const current = get().soundMixer;
    const willPlay = !current.isPlaying;
    const nextActive = { ...current.activeTracks };
    if (willPlay && !Object.values(nextActive).some(Boolean)) {
      nextActive.rain = true;
    }
    const next: SoundMixerState = {
      ...current,
      isPlaying: willPlay,
      muted: willPlay ? false : current.muted,
      activeTracks: nextActive,
    };
    set({ soundMixer: next });
    const res = await sendSoundSwMessage<SoundMixerState>({
      type: willPlay ? 'SOUND_UPDATE_MIXER' : 'SOUND_STOP',
      ...(willPlay ? { state: next } : {}),
    } as RuntimeMessage);
    if (res.ok && res.data && pendingSoundSyncCount === 0) {
      set({ soundMixer: mergeSoundMixerState(res.data) });
    } else if (!res.ok) {
      set({ soundMixer: current });
    }
  },

  soundSetMasterVolume: async (volume) => {
    const current = get().soundMixer;
    const safeVol = clampVolume(volume, current.masterVolume);
    const next: SoundMixerState = {
      ...current,
      masterVolume: safeVol,
      muted: safeVol > 0 ? false : current.muted,
    };
    set({ soundMixer: next });
    await sendSoundSwMessage({ type: 'SOUND_UPDATE_MIXER', state: next });
  },

  soundToggleMute: async () => {
    const current = get().soundMixer;
    const next: SoundMixerState = {
      ...current,
      muted: !current.muted,
    };
    set({ soundMixer: next });
    await sendSoundSwMessage({ type: 'SOUND_UPDATE_MIXER', state: next });
  },

  soundToggleTrack: async (trackId) => {
    const current = get().soundMixer;
    const nextEnabled = !current.activeTracks[trackId];
    const currentVol = current.trackVolumes[trackId] ?? 0.5;
    const next: SoundMixerState = {
      ...current,
      activeTracks: {
        ...current.activeTracks,
        [trackId]: nextEnabled,
      },
      trackVolumes: {
        ...current.trackVolumes,
        [trackId]: nextEnabled && currentVol <= 0.01 ? 0.5 : currentVol,
      },
    };
    set({ soundMixer: next });
    await sendSoundSwMessage({ type: 'SOUND_UPDATE_MIXER', state: next });
  },

  soundSetTrackVolume: async (trackId, volume) => {
    const current = get().soundMixer;
    const safeVol = clampVolume(volume, 0.5);
    const next: SoundMixerState = {
      ...current,
      trackVolumes: {
        ...current.trackVolumes,
        [trackId]: safeVol,
      },
      activeTracks: {
        ...current.activeTracks,
        [trackId]: safeVol > 0.001,
      },
    };
    set({ soundMixer: next });
    await sendSoundSwMessage({ type: 'SOUND_UPDATE_MIXER', state: next });
  },

  soundApplyPreset: async (preset) => {
    const current = get().soundMixer;
    const resetActive: Record<string, boolean> = {};
    for (const key of Object.keys(current.activeTracks)) {
      resetActive[key] = false;
    }
    const next: SoundMixerState = {
      ...current,
      isPlaying: true,
      muted: false,
      activeTracks: {
        ...resetActive,
        ...preset.activeTracks,
      },
      trackVolumes: {
        ...current.trackVolumes,
        ...preset.trackVolumes,
      },
    };
    set({ soundMixer: next });
    const res = await sendSoundSwMessage<SoundMixerState>({
      type: 'SOUND_UPDATE_MIXER',
      state: next,
    });
    if (res.ok && res.data && pendingSoundSyncCount === 0) {
      set({ soundMixer: mergeSoundMixerState(res.data) });
    } else if (!res.ok) {
      set({ soundMixer: current });
    }
  },

  uploadCustomSound: async (file) => {
    const lowerName = file.name.toLowerCase();
    const isAllowedExt = /\.(mp3|ogg|oga|wav|m4a|opus|webm)$/i.test(lowerName);
    if (!file.type.startsWith('audio/') && !isAllowedExt) {
      return { ok: false, error: 'Please choose an audio file (.mp3, .ogg, .wav, or .m4a).' };
    }
    if (file.size > 25 * 1024 * 1024) {
      return { ok: false, error: 'Audio file is larger than 25 MB.' };
    }

    // Verify Chromium can actually decode the file before storing in IndexedDB
    let testCtx: AudioContext | null = null;
    try {
      const arrayBuffer = await file.arrayBuffer();
      testCtx = new AudioContext();
      await testCtx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      return { ok: false, error: 'Could not decode this audio file. Try MP3 or OGG.' };
    } finally {
      if (testCtx) {
        await testCtx.close().catch(() => {});
      }
    }

    const id = `custom-sound-${crypto.randomUUID()}`;
    const saved = await putAudioBlob(id, file);
    if (!saved) {
      return { ok: false, error: 'Could not save audio loop to IndexedDB.' };
    }

    const cleanName =
      file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 48) ||
      'Custom Loop';

    const newItem: CustomSoundItem = {
      id,
      name: cleanName,
      mimeType: file.type || 'audio/mpeg',
      size: file.size,
      createdAt: Date.now(),
    };

    const current = extractPersisted(get());
    const nextPersisted: PersistedAppState = {
      ...current,
      customSounds: [newItem, ...current.customSounds],
    };
    const ok = await commitPersisted(current, nextPersisted);
    if (!ok) {
      void deleteAudioBlob(id);
      return { ok: false, error: 'Could not save audio track metadata to local storage.' };
    }

    const mixer = get().soundMixer;
    const nextMixer: SoundMixerState = {
      ...mixer,
      trackVolumes: { ...mixer.trackVolumes, [id]: 0.55 },
      activeTracks: { ...mixer.activeTracks, [id]: true },
    };
    set({ soundMixer: nextMixer });
    await sendSoundSwMessage({ type: 'SOUND_UPDATE_MIXER', state: nextMixer });

    return { ok: true };
  },

  deleteCustomSound: async (soundId) => {
    const current = extractPersisted(get());
    const nextPersisted: PersistedAppState = {
      ...current,
      customSounds: current.customSounds.filter((s) => s.id !== soundId),
    };
    const ok = await commitPersisted(current, nextPersisted);
    if (!ok) return;
    await deleteAudioBlob(soundId);

    const mixer = get().soundMixer;
    const nextVolumes = { ...mixer.trackVolumes };
    const nextActive = { ...mixer.activeTracks };
    delete nextVolumes[soundId];
    delete nextActive[soundId];
    const nextMixer: SoundMixerState = {
      ...mixer,
      trackVolumes: nextVolumes,
      activeTracks: nextActive,
    };
    set({ soundMixer: nextMixer });
    await sendSoundSwMessage({ type: 'SOUND_UPDATE_MIXER', state: nextMixer });
  },

  // --------------------------------------------------------------------------
  // Site Blocker (declarativeNetRequest + chrome.alarms)
  // --------------------------------------------------------------------------
  blockerSetAlwaysOn: async (enabled) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      siteBlocker: {
        ...current.siteBlocker,
        alwaysOn: enabled,
      },
    };
    const ok = await commitPersisted(current, next);
    if (ok) {
      await sendSwMessage({ type: 'BLOCKER_SYNC' });
    }
  },

  blockerSetAutoFocus: async (enabled) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      siteBlocker: {
        ...current.siteBlocker,
        autoBlockOnFocus: enabled,
      },
    };
    const ok = await commitPersisted(current, next);
    if (ok) {
      await sendSwMessage({ type: 'BLOCKER_SYNC' });
    }
  },

  blockerAddDomain: async (raw) => {
    const domain = normalizeDomain(raw);
    if (!domain) {
      return { ok: false, error: 'Enter a valid domain like youtube.com or reddit.com.' };
    }
    const current = extractPersisted(get());
    if (current.siteBlocker.domains.some((d) => d.domain === domain)) {
      return { ok: false, error: `${domain} is already in your blocklist.` };
    }
    const next: PersistedAppState = {
      ...current,
      siteBlocker: {
        ...current.siteBlocker,
        domains: [
          {
            id: `block-${crypto.randomUUID()}`,
            domain,
            enabled: true,
            addedAt: Date.now(),
          },
          ...current.siteBlocker.domains,
        ],
      },
    };
    const ok = await commitPersisted(current, next);
    if (!ok) {
      return { ok: false, error: 'Could not save domain to local storage.' };
    }
    await sendSwMessage({ type: 'BLOCKER_SYNC' });
    return { ok: true };
  },

  blockerToggleDomain: async (id) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      siteBlocker: {
        ...current.siteBlocker,
        domains: current.siteBlocker.domains.map((d) =>
          d.id === id ? { ...d, enabled: !d.enabled } : d
        ),
      },
    };
    const ok = await commitPersisted(current, next);
    if (ok) {
      await sendSwMessage({ type: 'BLOCKER_SYNC' });
    }
  },

  blockerRemoveDomain: async (id) => {
    const current = extractPersisted(get());
    const target = current.siteBlocker.domains.find((d) => d.id === id);
    const nextSnoozes = { ...current.siteBlocker.snoozedUntil };
    if (target) {
      delete nextSnoozes[target.domain];
    }
    const next: PersistedAppState = {
      ...current,
      siteBlocker: {
        ...current.siteBlocker,
        domains: current.siteBlocker.domains.filter((d) => d.id !== id),
        snoozedUntil: nextSnoozes,
      },
    };
    const ok = await commitPersisted(current, next);
    if (ok) {
      await sendSwMessage({ type: 'BLOCKER_SYNC' });
    }
  },

  blockerSnoozeDomain: async (domain, minutes = 5) => {
    await sendSwMessage({ type: 'BLOCKER_SNOOZE_DOMAIN', domain, minutes });
  },

  blockerClearSnooze: async (domain) => {
    await sendSwMessage({ type: 'BLOCKER_CLEAR_SNOOZE', domain });
  },

  // --------------------------------------------------------------------------
  // Tab Stash & Chrome Tab Groups
  // --------------------------------------------------------------------------
  stashOpenTabs: async (customName) => {
    const skipPinned = get().settings.stashSkipPinned;
    return stashCurrentWindowTabs({
      customName,
      skipPinned,
      persistCollection: async (collection: TabStashCollection) => {
        // Persist atomically through the Service Worker's serialized storageMutex so concurrent
        // weather/Pomodoro/snooze writes or another New Tab can never clobber the saved stash.
        const res = await sendSwMessage<TabStashCollection[]>({
          type: 'TAB_STASH_SAVE',
          collection,
        });
        if (!res.ok || !Array.isArray(res.data)) {
          throw new Error(res.error || 'Could not persist stash in Service Worker storage.');
        }
        set({ tabStashes: res.data });
      },
    });
  },

  restoreTabStash: async (collectionId, removeAfterRestore = false) => {
    const collection = get().tabStashes.find((c) => c.id === collectionId);
    if (!collection) {
      return { ok: false, openedCount: 0, error: 'Stash collection not found.' };
    }
    const result = await restoreTabStashCollection(collection);
    if (result.ok && removeAfterRestore) {
      await get().deleteTabStash(collectionId);
    }
    return result;
  },

  restoreSingleTab: async (collectionId, tabId, removeAfterRestore = false) => {
    const collection = get().tabStashes.find((c) => c.id === collectionId);
    const tab = collection?.tabs.find((t) => t.id === tabId);
    if (!tab) return false;
    const ok = await restoreSingleStashedTab(tab);
    if (ok && removeAfterRestore) {
      await get().removeTabFromStash(collectionId, tabId);
    }
    return ok;
  },

  renameTabStash: async (collectionId, name) => {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      tabStashes: current.tabStashes.map((c) =>
        c.id === collectionId ? { ...c, name: clean } : c
      ),
    };
    await commitPersisted(current, next);
  },

  removeTabFromStash: async (collectionId, tabId) => {
    const current = extractPersisted(get());
    const nextStashes = current.tabStashes
      .map((c) => {
        if (c.id !== collectionId) return c;
        const remainingTabs = c.tabs.filter((t) => t.id !== tabId);
        const usedGroupIds = new Set(
          remainingTabs.map((t) => t.groupId).filter((id): id is string => Boolean(id))
        );
        return {
          ...c,
          tabs: remainingTabs,
          groups: c.groups.filter((g) => usedGroupIds.has(g.id)),
        };
      })
      .filter((c) => c.tabs.length > 0);

    const next: PersistedAppState = {
      ...current,
      tabStashes: nextStashes,
    };
    await commitPersisted(current, next);
  },

  deleteTabStash: async (collectionId) => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...current,
      tabStashes: current.tabStashes.filter((c) => c.id !== collectionId),
    };
    await commitPersisted(current, next);
  },

  // --------------------------------------------------------------------------
  // Backup & Reset
  // --------------------------------------------------------------------------
  replaceImportedConfig: async (data) => {
    const current = extractPersisted(get());
    const locationChanged =
      current.settings.weatherLocation.latitude !== data.settings.weatherLocation.latitude ||
      current.settings.weatherLocation.longitude !== data.settings.weatherLocation.longitude;

    const next: PersistedAppState = {
      ...current,
      settings: data.settings,
      links: data.links,
      quotes: data.quotes ?? current.quotes,
      activeQuoteId: data.quotes ? data.quotes[0].id : current.activeQuoteId,
      taskLists: data.taskLists ?? current.taskLists,
      activeTaskListId: data.taskLists ? data.taskLists[0].id : current.activeTaskListId,
      tasks: data.tasks ?? current.tasks,
      topTaskId: data.topTaskId !== undefined ? data.topTaskId : current.topTaskId,
      notes: data.notes ?? current.notes,
      activeNoteId: data.notes ? data.notes[0].id : current.activeNoteId,
      pomodoro: data.pomodoroConfig
        ? createInitialPomodoroState(data.pomodoroConfig)
        : current.pomodoro,
      siteBlocker: data.siteBlocker ?? current.siteBlocker,
      tabStashes: data.tabStashes ?? current.tabStashes,
    };
    const ok = await commitPersisted(current, next, { syncTokens: true });
    if (!ok) return;
    if (data.pomodoroConfig) {
      void sendSwMessage({ type: 'POMODORO_RESET' });
    }
    if (locationChanged) {
      void sendSwMessage({ type: 'REFRESH_WEATHER', force: true });
    }
    void sendSwMessage({ type: 'BLOCKER_SYNC' });
  },

  resetToDefaults: async () => {
    const current = extractPersisted(get());
    const next: PersistedAppState = {
      ...DEFAULT_PERSISTED_STATE,
      wallpaperCatalog: current.wallpaperCatalog,
      activeWallpaperId: current.activeWallpaperId,
      pinnedWallpaperId: null,
      weatherCache: null,
      customSounds: current.customSounds,
    };
    const ok = await commitPersisted(current, next, { syncTokens: true });
    if (!ok) return;
    void sendSwMessage({ type: 'POMODORO_RESET' });
    void sendSwMessage({ type: 'BLOCKER_SYNC' });
    void sendSwMessage({ type: 'REFRESH_WEATHER', force: true });
  },
  };
});
