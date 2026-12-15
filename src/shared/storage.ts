import { sanitizeGitHubReleaseUrl } from './api/updates';
import { computeAdaptiveAlphas } from './color';
import {
  DEFAULT_LINKS,
  DEFAULT_NOTES,
  DEFAULT_PERSISTED_STATE,
  DEFAULT_QUOTES,
  DEFAULT_SETTINGS,
  DEFAULT_TASK_LISTS,
  FALLBACK_WALLPAPERS,
  FONT_OPTIONS,
} from './defaults';
import {
  clampPomodoroConfig,
  createInitialPomodoroState,
  getPomodoroDurationMs,
} from './pomodoro';
import { mergeSiteBlockerState } from './siteBlocker';
import { mergeTabStashes } from './tabStash';
import type {
  BootSnapshot,
  CustomSoundItem,
  FontChoice,
  NoteItem,
  PersistedAppState,
  PhotoMatchPalette,
  PomodoroPhase,
  PomodoroState,
  PomodoroStatus,
  QuickLink,
  QuoteItem,
  SiteBlockerState,
  TabStashCollection,
  TaskItem,
  TaskList,
  UpdateInfo,
  UserSettings,
  WallpaperItem,
} from './types';

export const STORAGE_KEY = 'montis_state_v1';
export const BOOT_SNAPSHOT_KEY = 'montis_boot_v1';

const VALID_FONTS = new Set<FontChoice>(FONT_OPTIONS.map((f) => f.id));
const VALID_PHASES = new Set<PomodoroPhase>(['work', 'shortBreak', 'longBreak']);
const VALID_STATUSES = new Set<PomodoroStatus>(['idle', 'running', 'paused']);

const FORBIDDEN_SCHEME_RE =
  /^(?:javascript|data|vbscript|file|blob|about|chrome|chrome-extension|mailto|tel):/i;

export function normalizeUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (FORBIDDEN_SCHEME_RE.test(trimmed)) return null;

  // Reject any other explicit non-http(s) scheme (e.g. ftp:, custom:) while still allowing host:port (e.g. localhost:3000)
  const hasExplicitScheme =
    /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) ||
    /^[a-zA-Z][a-zA-Z\d+\-.]*:(?!\d+(?:[/?#]|$))/.test(trimmed);
  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function mergePomodoro(raw: Partial<PomodoroState> | undefined): PomodoroState {
  if (!raw || typeof raw !== 'object') {
    return createInitialPomodoroState();
  }
  const config = clampPomodoroConfig(raw.config);
  const phase: PomodoroPhase = raw.phase && VALID_PHASES.has(raw.phase) ? raw.phase : 'work';
  const status: PomodoroStatus =
    raw.status && VALID_STATUSES.has(raw.status) ? raw.status : 'idle';
  const endTimestamp =
    status === 'running' && typeof raw.endTimestamp === 'number' && Number.isFinite(raw.endTimestamp)
      ? raw.endTimestamp
      : null;
  const defaultDuration = getPomodoroDurationMs(phase, config);
  const remainingMs =
    typeof raw.remainingMs === 'number' && Number.isFinite(raw.remainingMs) && raw.remainingMs >= 0
      ? raw.remainingMs
      : defaultDuration;

  return {
    phase,
    status: endTimestamp === null && status === 'running' ? 'idle' : status,
    endTimestamp,
    remainingMs,
    completedWorkSessions:
      typeof raw.completedWorkSessions === 'number' && raw.completedWorkSessions >= 0
        ? Math.floor(raw.completedWorkSessions)
        : 0,
    showInCenter: Boolean(raw.showInCenter),
    config,
  };
}

export function mergeWithDefaults(partial: Partial<PersistedAppState> | undefined): PersistedAppState {
  const rawSettings = partial?.settings;
  const fontChoice: FontChoice =
    rawSettings?.fontChoice && VALID_FONTS.has(rawSettings.fontChoice)
      ? rawSettings.fontChoice
      : DEFAULT_SETTINGS.fontChoice;

  const wallpaperProvider =
    rawSettings?.wallpaperProvider === 'unsplash' ? 'unsplash' : 'bing';

  const settings: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...(rawSettings ?? {}),
    fontChoice,
    wallpaperProvider,
    unsplashAccessKey:
      typeof rawSettings?.unsplashAccessKey === 'string' ? rawSettings.unsplashAccessKey : '',
    spotifyClientId:
      typeof rawSettings?.spotifyClientId === 'string' ? rawSettings.spotifyClientId : '',
    unsplashQuery:
      typeof rawSettings?.unsplashQuery === 'string'
        ? rawSettings.unsplashQuery
        : DEFAULT_SETTINGS.unsplashQuery,
    weatherLocation: {
      ...DEFAULT_SETTINGS.weatherLocation,
      ...(rawSettings?.weatherLocation ?? {}),
    },
  };

  const links: QuickLink[] = Array.isArray(partial?.links)
    ? partial.links.filter(
        (item): item is QuickLink =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.title === 'string' &&
              typeof item.url === 'string'
          )
      )
    : DEFAULT_LINKS;

  const catalog =
    Array.isArray(partial?.wallpaperCatalog) && partial.wallpaperCatalog.length > 0
      ? partial.wallpaperCatalog
      : FALLBACK_WALLPAPERS;

  const existingIds = new Set(catalog.map((w) => w.id));
  const mergedCatalog: WallpaperItem[] = [
    ...catalog,
    ...FALLBACK_WALLPAPERS.filter((fb) => !existingIds.has(fb.id)),
  ].map((item) => {
    if (item.palette.panelAlpha > 0.32 || item.palette.pillAlpha > 0.24) {
      return {
        ...item,
        palette: {
          ...item.palette,
          ...computeAdaptiveAlphas(item.palette.wallY, item.palette.wallL),
        },
      };
    }
    return item;
  });

  const activeWallpaperId =
    partial?.activeWallpaperId && mergedCatalog.some((w) => w.id === partial.activeWallpaperId)
      ? partial.activeWallpaperId
      : mergedCatalog[0].id;

  const pinnedWallpaperId =
    partial?.pinnedWallpaperId && mergedCatalog.some((w) => w.id === partial.pinnedWallpaperId)
      ? partial.pinnedWallpaperId
      : null;

  const lastDailyWallpaperKey =
    typeof partial?.lastDailyWallpaperKey === 'string' && partial.lastDailyWallpaperKey.trim()
      ? partial.lastDailyWallpaperKey.trim()
      : null;

  const lastWallpaperSyncAt =
    typeof partial?.lastWallpaperSyncAt === 'number' &&
    Number.isFinite(partial.lastWallpaperSyncAt) &&
    partial.lastWallpaperSyncAt > 0
      ? partial.lastWallpaperSyncAt
      : 0;

  const removedQuoteIds: string[] = Array.isArray(partial?.removedQuoteIds)
    ? partial.removedQuoteIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const removedQuoteSet = new Set(removedQuoteIds);

  const storedQuotes: QuoteItem[] =
    Array.isArray(partial?.quotes) && partial.quotes.length > 0
      ? partial.quotes.filter(
          (q): q is QuoteItem =>
            Boolean(q && typeof q.id === 'string' && typeof q.text === 'string' && q.text.trim())
        )
      : [];

  // Preserve user's existing/custom quotes and merge in newly added built-in quotes (unless explicitly deleted)
  const existingQuoteIds = new Set(storedQuotes.map((q) => q.id));
  const mergedQuotes: QuoteItem[] =
    storedQuotes.length > 0
      ? [
          ...storedQuotes,
          ...DEFAULT_QUOTES.filter(
            (q) => !existingQuoteIds.has(q.id) && !removedQuoteSet.has(q.id)
          ),
        ]
      : DEFAULT_QUOTES.filter((q) => !removedQuoteSet.has(q.id));

  const safeQuotes = mergedQuotes.length > 0 ? mergedQuotes : DEFAULT_QUOTES;
  const activeQuoteId =
    partial?.activeQuoteId && safeQuotes.some((q) => q.id === partial.activeQuoteId)
      ? partial.activeQuoteId
      : safeQuotes[0].id;
  const lastDailyQuoteDate =
    typeof partial?.lastDailyQuoteDate === 'string' && partial.lastDailyQuoteDate.trim()
      ? partial.lastDailyQuoteDate.trim()
      : null;

  const rawLists = Array.isArray(partial?.taskLists)
    ? partial.taskLists.filter(
        (l): l is TaskList =>
          Boolean(l && typeof l.id === 'string' && typeof l.name === 'string' && l.name.trim())
      )
    : [];
  const taskLists = rawLists.length > 0 ? rawLists : DEFAULT_TASK_LISTS;
  const listIds = new Set(taskLists.map((l) => l.id));
  const activeTaskListId =
    partial?.activeTaskListId && listIds.has(partial.activeTaskListId)
      ? partial.activeTaskListId
      : taskLists[0].id;

  const tasks: TaskItem[] = Array.isArray(partial?.tasks)
    ? partial.tasks
        .filter(
          (t): t is TaskItem =>
            Boolean(
              t &&
                typeof t.id === 'string' &&
                typeof t.listId === 'string' &&
                typeof t.text === 'string'
            )
        )
        .map((t) => ({
          ...t,
          listId: listIds.has(t.listId) ? t.listId : taskLists[0].id,
          completed: Boolean(t.completed),
          createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
        }))
    : [];

  const topTaskId =
    partial?.topTaskId && tasks.some((t) => t.id === partial.topTaskId)
      ? partial.topTaskId
      : null;

  const rawNotes = Array.isArray(partial?.notes)
    ? partial.notes.filter(
        (n): n is NoteItem =>
          Boolean(
            n &&
              typeof n.id === 'string' &&
              typeof n.title === 'string' &&
              typeof n.content === 'string'
          )
      )
    : [];
  const notes = rawNotes.length > 0 ? rawNotes : DEFAULT_NOTES;
  const activeNoteId =
    partial?.activeNoteId && notes.some((n) => n.id === partial.activeNoteId)
      ? partial.activeNoteId
      : notes[0].id;

  const customSounds: CustomSoundItem[] = Array.isArray(partial?.customSounds)
    ? partial.customSounds.filter(
        (s): s is CustomSoundItem =>
          Boolean(
            s &&
              typeof s.id === 'string' &&
              s.id &&
              typeof s.name === 'string' &&
              s.name.trim()
          )
      )
    : [];

  return {
    version: 1,
    settings,
    links,
    activeWallpaperId,
    pinnedWallpaperId,
    lastDailyWallpaperKey,
    lastWallpaperSyncAt,
    wallpaperCatalog: mergedCatalog,
    weatherCache: partial?.weatherCache ?? null,
    quotes: safeQuotes,
    activeQuoteId,
    lastDailyQuoteDate,
    removedQuoteIds,
    taskLists,
    activeTaskListId,
    tasks,
    topTaskId,
    notes,
    activeNoteId,
    pomodoro: mergePomodoro(partial?.pomodoro),
    customSounds,
    siteBlocker: mergeSiteBlockerState(partial?.siteBlocker),
    tabStashes: mergeTabStashes(partial?.tabStashes),
    updateInfo: mergeUpdateInfo(partial?.updateInfo),
    dismissedUpdateVersion:
      typeof partial?.dismissedUpdateVersion === 'string' &&
      partial.dismissedUpdateVersion.trim()
        ? partial.dismissedUpdateVersion.trim()
        : null,
  };
}

function mergeUpdateInfo(raw: Partial<UpdateInfo> | null | undefined): UpdateInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  if (
    typeof raw.latestVersion !== 'string' ||
    !raw.latestVersion.trim() ||
    typeof raw.tagName !== 'string' ||
    !raw.tagName.trim() ||
    typeof raw.checkedAt !== 'number' ||
    !Number.isFinite(raw.checkedAt)
  ) {
    return null;
  }
  return {
    latestVersion: raw.latestVersion.trim(),
    tagName: raw.tagName.trim(),
    releaseUrl: sanitizeGitHubReleaseUrl(raw.releaseUrl),
    downloadUrl: sanitizeGitHubReleaseUrl(raw.downloadUrl),
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : undefined,
    checkedAt: raw.checkedAt,
  };
}

export function getAssetUrl(path: string): string {
  const normalized = path.replace(/^\/+/, '');
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(normalized);
  }
  return `./${normalized}`;
}

export async function readPersistedState(): Promise<PersistedAppState> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const stored = result[STORAGE_KEY] as Partial<PersistedAppState> | undefined;
    return mergeWithDefaults(stored);
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return mergeWithDefaults(JSON.parse(raw) as Partial<PersistedAppState>);
      }
    } catch {
      // Fall back to defaults on corrupt preview storage
    }
  }
  return mergeWithDefaults(undefined);
}

export async function writePersistedState(state: PersistedAppState): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: state });
    return;
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
}

/**
 * Syncs the minimal Frame-0 boot snapshot into localStorage and updates CSS custom properties
 * immediately on the active document.
 */
export function applyPaletteAndBootSnapshot(
  palette: PhotoMatchPalette,
  lqip: string | undefined,
  reducedTransparency: boolean,
  fontChoice: FontChoice = 'system'
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const root = document.documentElement;
  const style = root.style;
  style.setProperty('--pm-h', palette.h.toFixed(1));
  style.setProperty('--pm-c', palette.c.toFixed(4));
  style.setProperty('--pm-l', palette.l.toFixed(3));
  style.setProperty('--pm-wall-l', palette.wallL.toFixed(3));
  style.setProperty('--glass-panel-alpha', palette.panelAlpha.toFixed(3));
  style.setProperty('--glass-pill-alpha', palette.pillAlpha.toFixed(3));
  style.setProperty('--scrim-alpha', palette.scrimAlpha.toFixed(3));

  if (lqip && lqip.startsWith('data:image/')) {
    style.setProperty('--boot-lqip', `url("${lqip}")`);
    root.dataset.hasLqip = 'true';
  } else {
    style.removeProperty('--boot-lqip');
    delete root.dataset.hasLqip;
  }

  root.dataset.reducedTransparency = reducedTransparency ? 'true' : 'false';
  root.dataset.font = fontChoice;

  const snapshot: BootSnapshot = {
    lqip,
    h: palette.h,
    c: palette.c,
    l: palette.l,
    wallL: palette.wallL,
    panelAlpha: palette.panelAlpha,
    pillAlpha: palette.pillAlpha,
    scrimAlpha: palette.scrimAlpha,
    reducedTransparency,
    fontChoice,
  };

  try {
    window.localStorage.setItem(BOOT_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore localStorage quota failures; IndexedDB + chrome.storage remain intact.
  }
}

export interface ExportPayload {
  schema: 'montis-backup';
  version: 3;
  exportedAt: string;
  settings: Omit<UserSettings, 'unsplashAccessKey' | 'spotifyClientId'>;
  links: QuickLink[];
  quotes?: QuoteItem[];
  taskLists?: TaskList[];
  tasks?: TaskItem[];
  topTaskId?: string | null;
  notes?: NoteItem[];
  pomodoroConfig?: PomodoroState['config'];
  siteBlocker?: Omit<SiteBlockerState, 'snoozedUntil'>;
  tabStashes?: TabStashCollection[];
}

export function createExportPayload(state: PersistedAppState): ExportPayload {
  // Never leak private API keys or OAuth client IDs in exported JSON backups
  const {
    unsplashAccessKey: _omittedUnsplash,
    spotifyClientId: _omittedSpotify,
    ...safeSettings
  } = state.settings;
  const { snoozedUntil: _ephemeralSnoozes, ...safeBlocker } = state.siteBlocker;
  return {
    schema: 'montis-backup',
    version: 3,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    links: state.links,
    quotes: state.quotes,
    taskLists: state.taskLists,
    tasks: state.tasks,
    topTaskId: state.topTaskId,
    notes: state.notes,
    pomodoroConfig: state.pomodoro.config,
    siteBlocker: safeBlocker,
    tabStashes: state.tabStashes,
  };
}

export interface ParsedImportData {
  settings: UserSettings;
  links: QuickLink[];
  quotes?: QuoteItem[];
  taskLists?: TaskList[];
  tasks?: TaskItem[];
  topTaskId?: string | null;
  notes?: NoteItem[];
  pomodoroConfig?: PomodoroState['config'];
  siteBlocker?: SiteBlockerState;
  tabStashes?: TabStashCollection[];
}

export function parseImportPayload(
  rawJson: string,
  preserveUnsplashAccessKey = '',
  preserveSpotifyClientId = ''
): ParsedImportData {
  const parsed = JSON.parse(rawJson) as Partial<ExportPayload> & {
    version?: number;
    settings?: Partial<UserSettings>;
  };
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON backup structure.');
  }
  if (parsed.schema && parsed.schema !== 'montis-backup') {
    throw new Error('Unrecognized backup schema.');
  }

  const sanitizedLinks = Array.isArray(parsed.links)
    ? parsed.links
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          if (typeof item.url !== 'string' || typeof item.title !== 'string') return null;
          const safeUrl = normalizeUrl(item.url);
          if (!safeUrl || !item.title.trim()) return null;
          return {
            id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
            title: item.title.trim().slice(0, 40),
            url: safeUrl,
          };
        })
        .filter((x): x is QuickLink => x !== null)
    : DEFAULT_PERSISTED_STATE.links;

  const merged = mergeWithDefaults({
    version: 1,
    settings: {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
      unsplashAccessKey: preserveUnsplashAccessKey,
      spotifyClientId: preserveSpotifyClientId,
    },
    links: sanitizedLinks,
    quotes: parsed.quotes,
    taskLists: parsed.taskLists,
    tasks: parsed.tasks,
    topTaskId: parsed.topTaskId ?? null,
    notes: parsed.notes,
    pomodoro: parsed.pomodoroConfig
      ? createInitialPomodoroState(parsed.pomodoroConfig)
      : undefined,
    siteBlocker: parsed.siteBlocker
      ? { ...parsed.siteBlocker, snoozedUntil: {} }
      : undefined,
    tabStashes: parsed.tabStashes,
  });

  return {
    settings: merged.settings,
    links: merged.links,
    quotes: parsed.quotes ? merged.quotes : undefined,
    taskLists: parsed.taskLists ? merged.taskLists : undefined,
    tasks: parsed.tasks ? merged.tasks : undefined,
    topTaskId: parsed.tasks ? merged.topTaskId : undefined,
    notes: parsed.notes ? merged.notes : undefined,
    pomodoroConfig: parsed.pomodoroConfig ? merged.pomodoro.config : undefined,
    siteBlocker: parsed.siteBlocker ? merged.siteBlocker : undefined,
    tabStashes: parsed.tabStashes ? merged.tabStashes : undefined,
  };
}
