export type TemperatureUnit = 'C' | 'F';
export type ClockFormat = '24h' | '12h';
export type WallpaperSource = 'bing' | 'unsplash' | 'custom' | 'fallback';
export type WallpaperProvider = 'bing' | 'unsplash';

export type FontChoice =
  | 'system'
  | 'inter'
  | 'plus-jakarta-sans'
  | 'space-grotesk'
  | 'fraunces'
  | 'jetbrains-mono';

export interface QuickLink {
  id: string;
  title: string;
  url: string;
  /** Optional custom short monogram or icon fallback */
  iconBg?: string;
}

export interface WeatherLocation {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export interface HourlyWeatherPoint {
  time: string;
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
  precipitationProbability: number;
  windSpeedKmh: number;
}

export interface DailyWeatherPoint {
  date: string;
  weatherCode: number;
  tempMaxC: number;
  tempMinC: number;
  precipitationProbabilityMax: number;
  windSpeedMaxKmh: number;
}

export interface AirQualityData {
  europeanAqi: number;
  pm25?: number;
  pm10?: number;
}

export interface WeatherData {
  temperatureC: number;
  apparentTemperatureC: number;
  weatherCode: number;
  isDay: boolean;
  windSpeedKmh: number;
  humidity: number;
  precipitationProbability?: number;
  hourly?: HourlyWeatherPoint[];
  daily?: DailyWeatherPoint[];
  airQuality?: AirQualityData | null;
  fetchedAt: number;
  locationName: string;
}

export interface PhotoMatchPalette {
  /** Accent hue in OKLCH degrees (0..360) */
  h: number;
  /** Accent chroma in OKLCH (0..0.22) */
  c: number;
  /** Accent lightness in OKLCH (0..1) */
  l: number;
  /** Average wallpaper perceptual lightness in OKLCH (0..1) */
  wallL: number;
  /** Average WCAG relative luminance (0..1) */
  wallY: number;
  /** Computed adaptive tint alpha for large glass panels */
  panelAlpha: number;
  /** Computed adaptive tint alpha for small glass pills/buttons */
  pillAlpha: number;
  /** Computed protective scrim alpha over full-screen wallpaper */
  scrimAlpha: number;
}

export interface WallpaperItem {
  id: string;
  source: WallpaperSource;
  /** Location / photo credit caption (bottom-left) */
  location: string;
  title?: string;
  copyright?: string;
  authorName?: string;
  /** Remote URL for Bing/Unsplash, relative extension asset path for fallback, or empty for custom IndexedDB */
  imageUrl: string;
  /** Date string (YYYYMMDD) for Bing entries */
  dateKey?: string;
  /** 32px WebP base64 LQIP for zero-FOUC Frame 0 */
  lqip?: string;
  palette: PhotoMatchPalette;
}

export interface QuoteItem {
  id: string;
  text: string;
  author?: string;
  isCustom?: boolean;
}

export interface TaskList {
  id: string;
  name: string;
}

export interface TaskItem {
  id: string;
  listId: string;
  text: string;
  completed: boolean;
  createdAt: number;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export type PomodoroPhase = 'work' | 'shortBreak' | 'longBreak';
export type PomodoroStatus = 'idle' | 'running' | 'paused';

export interface PomodoroConfig {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  chimeEnabled: boolean;
}

export type ProceduralSoundId = 'white' | 'pink' | 'brown' | 'rain' | 'wind' | 'drone';

export interface CustomSoundItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
}

export interface SoundMixerState {
  isPlaying: boolean;
  masterVolume: number;
  muted: boolean;
  /** Volume per track id (0..1) */
  trackVolumes: Record<string, number>;
  /** Enabled toggle per track id */
  activeTracks: Record<string, boolean>;
}

export interface BlockedDomainItem {
  id: string;
  domain: string;
  enabled: boolean;
  addedAt: number;
}

export interface SiteBlockerState {
  alwaysOn: boolean;
  autoBlockOnFocus: boolean;
  domains: BlockedDomainItem[];
  /** Map of normalized domain -> epoch ms when temporary snooze expires */
  snoozedUntil: Record<string, number>;
}

export type ChromeTabGroupColor =
  | 'grey'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'green'
  | 'pink'
  | 'purple'
  | 'cyan'
  | 'orange';

export interface StashedTabGroup {
  id: string;
  title: string;
  color: ChromeTabGroupColor;
  collapsed: boolean;
}

export interface StashedTab {
  id: string;
  title: string;
  url: string;
  favIconUrl?: string;
  pinned: boolean;
  groupId: string | null;
}

export interface TabStashCollection {
  id: string;
  name: string;
  createdAt: number;
  groups: StashedTabGroup[];
  tabs: StashedTab[];
}

export interface PomodoroState {
  phase: PomodoroPhase;
  status: PomodoroStatus;
  /** Absolute epoch ms when current running session completes (null when idle/paused) */
  endTimestamp: number | null;
  /** Remaining duration in ms when idle or paused */
  remainingMs: number;
  completedWorkSessions: number;
  showInCenter: boolean;
  config: PomodoroConfig;
}

export type MediaSourceKind = 'spotify' | 'browser';
export type MediaControlAction = 'toggle' | 'next' | 'previous' | 'seek' | 'volume' | 'focusTab';

export interface NowPlayingTrack {
  source: MediaSourceKind;
  isPlaying: boolean;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  /** Vibrant OKLCH accent color sampled from the album artwork for the equalizer bars */
  accentColor?: string;
  progressMs?: number;
  durationMs?: number;
  volumePercent?: number;
  supportsVolume?: boolean;
  updatedAt: number;
  canControl: boolean;
  /** Spotify-specific metadata */
  deviceName?: string;
  trackUrl?: string;
  /** Browser-tab-specific metadata */
  tabId?: number;
  tabFaviconUrl?: string;
  siteName?: string;
}

export interface SpotifyConnectionStatus {
  connected: boolean;
  displayName?: string;
  product?: string;
  error?: string;
}

export interface UpdateInfo {
  latestVersion: string;
  tagName: string;
  releaseUrl: string;
  downloadUrl: string;
  publishedAt?: string;
  checkedAt: number;
}

export interface UserSettings {
  userName: string;
  clockFormat: ClockFormat;
  showSeconds: boolean;
  temperatureUnit: TemperatureUnit;
  weatherLocation: WeatherLocation;
  reducedTransparency: boolean;
  showLinksBar: boolean;
  showWeather: boolean;
  showWallpaperCaption: boolean;
  linksOpenInNewTab: boolean;
  fontChoice: FontChoice;
  wallpaperProvider: WallpaperProvider;
  /** Optional user-provided Unsplash Access Key (stored strictly in chrome.storage.local, never exported) */
  unsplashAccessKey: string;
  unsplashQuery: string;
  showQuotes: boolean;
  focusMode: boolean;
  showTasksWidget: boolean;
  showNotesWidget: boolean;
  showPomodoroWidget: boolean;
  showSoundsWidget: boolean;
  showBlockerWidget: boolean;
  showTabStashWidget: boolean;
  stashSkipPinned: boolean;
  showMediaNotch: boolean;
  mediaBrowserTabsEnabled: boolean;
  /** Optional user-provided Spotify OAuth PKCE Client ID (stored strictly locally, never exported) */
  spotifyClientId: string;
  checkForUpdates: boolean;
}

export interface PersistedAppState {
  version: 1;
  settings: UserSettings;
  links: QuickLink[];
  activeWallpaperId: string;
  pinnedWallpaperId: string | null;
  /** Daily feed token (e.g. "bing:20261215" or "unsplash:20261215") of the last auto-applied daily wallpaper */
  lastDailyWallpaperKey: string | null;
  /** Epoch ms of the last successful remote wallpaper catalog check */
  lastWallpaperSyncAt: number;
  wallpaperCatalog: WallpaperItem[];
  weatherCache: WeatherData | null;
  quotes: QuoteItem[];
  activeQuoteId: string;
  /** Local date (YYYY-MM-DD) when the daily quote was last auto-rotated */
  lastDailyQuoteDate: string | null;
  /** Built-in quote IDs explicitly deleted by the user so upgrades never re-add them */
  removedQuoteIds: string[];
  taskLists: TaskList[];
  activeTaskListId: string;
  tasks: TaskItem[];
  topTaskId: string | null;
  notes: NoteItem[];
  activeNoteId: string;
  pomodoro: PomodoroState;
  customSounds: CustomSoundItem[];
  siteBlocker: SiteBlockerState;
  tabStashes: TabStashCollection[];
  updateInfo: UpdateInfo | null;
  dismissedUpdateVersion: string | null;
}

export interface BootSnapshot {
  lqip?: string;
  h: number;
  c: number;
  l: number;
  wallL: number;
  panelAlpha: number;
  pillAlpha: number;
  scrimAlpha: number;
  reducedTransparency: boolean;
  fontChoice?: FontChoice;
}

export type RuntimeMessage =
  | { type: 'REFRESH_WALLPAPERS'; force?: boolean }
  | { type: 'REFRESH_UNSPLASH'; force?: boolean }
  | { type: 'NEXT_WALLPAPER' }
  | { type: 'REFRESH_WEATHER'; force?: boolean }
  | { type: 'PREFETCH_WALLPAPER_BLOB'; wallpaperId: string }
  | { type: 'POMODORO_START' }
  | { type: 'POMODORO_PAUSE' }
  | { type: 'POMODORO_RESET' }
  | { type: 'POMODORO_SET_PHASE'; phase: PomodoroPhase }
  | { type: 'POMODORO_UPDATE_CONFIG'; config: Partial<PomodoroConfig> }
  | { type: 'POMODORO_TOGGLE_CENTER'; showInCenter: boolean }
  | { type: 'POMODORO_CHECK' }
  | { type: 'POMODORO_TEST_CHIME' }
  | { type: 'SOUND_GET_STATE' }
  | { type: 'SOUND_UPDATE_MIXER'; state: SoundMixerState }
  | { type: 'SOUND_STOP' }
  | { type: 'BLOCKER_SYNC' }
  | { type: 'BLOCKER_SNOOZE_DOMAIN'; domain: string; minutes?: number }
  | { type: 'BLOCKER_CLEAR_SNOOZE'; domain: string }
  | { type: 'TAB_STASH_SAVE'; collection: TabStashCollection }
  | { type: 'CHECK_FOR_UPDATES'; force?: boolean }
  | { type: 'MEDIA_GET_NOW_PLAYING' }
  | {
      type: 'MEDIA_CONTROL';
      action: MediaControlAction;
      positionMs?: number;
      volumePercent?: number;
      tabId?: number;
    }
  | { type: 'SPOTIFY_CONNECT'; clientId: string }
  | { type: 'SPOTIFY_DISCONNECT' }
  | { type: 'SPOTIFY_GET_STATUS' };

export type OffscreenMessage =
  | {
      target: 'offscreen';
      type: 'OFFSCREEN_AUDIO_SYNC';
      state: SoundMixerState;
      customTrackIds: string[];
    }
  | { target: 'offscreen'; type: 'OFFSCREEN_AUDIO_STOP' }
  | {
      target: 'offscreen';
      type: 'OFFSCREEN_PLAY_CHIME';
      variant: 'workComplete' | 'breakComplete';
    }
  | { target: 'offscreen'; type: 'OFFSCREEN_PING' };

export interface RuntimeResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
