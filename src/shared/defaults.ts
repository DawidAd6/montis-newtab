import { computeAdaptiveAlphas } from './color';
import { createInitialPomodoroState } from './pomodoro';
import { DEFAULT_SITE_BLOCKER_STATE } from './siteBlocker';
import type {
  FontChoice,
  NoteItem,
  PersistedAppState,
  QuickLink,
  QuoteItem,
  TaskList,
  UserSettings,
  WallpaperItem,
} from './types';

export interface FontOptionMeta {
  id: FontChoice;
  label: string;
  tagline: string;
  previewFamily: string;
}

export const FONT_OPTIONS: FontOptionMeta[] = [
  {
    id: 'system',
    label: 'System',
    tagline: 'Native SF / Segoe UI',
    previewFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif',
  },
  {
    id: 'inter',
    label: 'Inter',
    tagline: 'Clean Swiss neo-grotesque',
    previewFamily: '"Inter Var", system-ui, sans-serif',
  },
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans',
    tagline: 'Warm modern geometric',
    previewFamily: '"Plus Jakarta Sans Var", system-ui, sans-serif',
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    tagline: 'Editorial tech display',
    previewFamily: '"Space Grotesk Var", system-ui, sans-serif',
  },
  {
    id: 'fraunces',
    label: 'Fraunces',
    tagline: 'Soft optical serif',
    previewFamily: '"Fraunces Var", Georgia, serif',
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    tagline: 'Precision monospace',
    previewFamily: '"JetBrains Mono Var", ui-monospace, monospace',
  },
];

export const UNSPLASH_QUERY_PRESETS = [
  'minimalist landscape',
  'alpine mountains',
  'nordic fjord',
  'ocean dusk',
  'desert minimalism',
  'misty forest',
] as const;

export const FALLBACK_WALLPAPERS: WallpaperItem[] = [
  {
    id: 'fallback-uyuni',
    source: 'fallback',
    location: 'Uyuni, Bolivia',
    title: 'Andean Desert Dusk',
    imageUrl: 'wallpapers/uyuni-bolivia.webp',
    lqip: 'data:image/webp;base64,UklGRoYAAABXRUJQVlA4IHoAAADwBACdASogABIAPpVAmkklo6KhMBgIALASiWUAtRrfAaoAjntfwlXuiC2t6hk2SmAA/d1UH/XtN809dhQHy7UX67gq09LJ9Z+iTGuSJ8lmdiySuuIiEDpPJlk5PFMTMRN53szd32CHGq7bDtgBRGdNjPvu2oy8FAAAAA==',
    palette: {
      h: 36,
      c: 0.092,
      l: 0.62,
      wallL: 0.51,
      wallY: 0.24,
      ...computeAdaptiveAlphas(0.24, 0.51),
    },
  },
  {
    id: 'fallback-fjord',
    source: 'fallback',
    location: 'Lofoten, Norway',
    title: 'Misty Nordic Fjord',
    imageUrl: 'wallpapers/nordic-fjord.webp',
    lqip: 'data:image/webp;base64,UklGRrgAAABXRUJQVlA4IKwAAABQBQCdASogABIAPpU8mkmloyIhMBgIALASiWUAtRtyQVlJUQhd58ijNHuyU1SWZ3fwPRgA/pF0KHXz9/8yiSZIlKcd2O6rRD/XAOc7BhfJxWchrDo4QIv8oWao0mos+oraXr4NvzNJDR+3K83T54gXd02LnlEtFKLOn/xJPM5vKTpIjVDeu4Jz11f3RcNKqogU+sfVbGFE3PbioAlZo3qgj5tdsAH6qF4sUwAA',
    palette: {
      h: 224,
      c: 0.072,
      l: 0.64,
      wallL: 0.36,
      wallY: 0.12,
      ...computeAdaptiveAlphas(0.12, 0.36),
    },
  },
  {
    id: 'fallback-dolomites',
    source: 'fallback',
    location: 'Dolomites, Italy',
    title: 'Golden Alpine Ridge',
    imageUrl: 'wallpapers/dolomites-ridge.webp',
    lqip: 'data:image/webp;base64,UklGRo4AAABXRUJQVlA4IIIAAABQBACdASogABIAPpU6l0iloyIhMBgMALASiWMAxvQNymrXe0g/BtexuiZAAP1Gz5fhg7lM2GqSC3cWhmr52H8Wn16wSxXN0Qi25Y5N0JsRi0OavkwxHoHBHIyQSFCWuLr6EJuedvLGBeVuTsH9XMYxoztwm/sXi88QMuZ7zbHfcgAA',
    palette: {
      h: 48,
      c: 0.088,
      l: 0.65,
      wallL: 0.42,
      wallY: 0.17,
      ...computeAdaptiveAlphas(0.17, 0.42),
    },
  },
];

export const DEFAULT_QUOTES: QuoteItem[] = [
  {
    id: 'quote-simplicity',
    text: 'Simplicity is the ultimate sophistication.',
    author: 'Leonardo da Vinci',
  },
  {
    id: 'quote-focus',
    text: 'Where attention goes, energy flows.',
  },
  {
    id: 'quote-calm',
    text: 'Quiet the mind, and the work becomes effortless.',
  },
  {
    id: 'quote-small-steps',
    text: 'Small consistent steps build extraordinary outcomes.',
  },
  {
    id: 'quote-craft',
    text: 'Less, but better.',
    author: 'Dieter Rams',
  },
];

export const DEFAULT_TASK_LISTS: TaskList[] = [
  { id: 'list-today', name: 'Today' },
  { id: 'list-inbox', name: 'Inbox' },
];

export const DEFAULT_NOTES: NoteItem[] = [
  {
    id: 'note-scratchpad',
    title: 'Scratchpad',
    content: '# Quick Notes\n\n- Capture ideas in **Markdown**\n- [ ] Pin your main priority in **Tasks**\n',
    updatedAt: 0,
  },
];

export const DEFAULT_SETTINGS: UserSettings = {
  userName: '',
  clockFormat: '24h',
  showSeconds: false,
  temperatureUnit: 'C',
  weatherLocation: {
    name: 'Zurich',
    admin1: 'Zurich',
    country: 'Switzerland',
    latitude: 47.3769,
    longitude: 8.5417,
  },
  reducedTransparency: false,
  showLinksBar: true,
  showWeather: true,
  showWallpaperCaption: true,
  linksOpenInNewTab: false,
  fontChoice: 'system',
  wallpaperProvider: 'bing',
  unsplashAccessKey: '',
  unsplashQuery: 'minimalist landscape',
  showQuotes: false,
  focusMode: false,
  showTasksWidget: true,
  showNotesWidget: true,
  showPomodoroWidget: true,
  showSoundsWidget: true,
  showBlockerWidget: true,
  showTabStashWidget: true,
  stashSkipPinned: true,
};

export const DEFAULT_LINKS: QuickLink[] = [
  { id: 'link-mail', title: 'Gmail', url: 'https://mail.google.com' },
  { id: 'link-yt', title: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'link-maps', title: 'Maps', url: 'https://maps.google.com' },
  { id: 'link-gh', title: 'GitHub', url: 'https://github.com' },
  { id: 'link-wiki', title: 'Wikipedia', url: 'https://www.wikipedia.org' },
];

export const DEFAULT_PERSISTED_STATE: PersistedAppState = {
  version: 1,
  settings: DEFAULT_SETTINGS,
  links: DEFAULT_LINKS,
  activeWallpaperId: FALLBACK_WALLPAPERS[0].id,
  pinnedWallpaperId: null,
  lastDailyWallpaperKey: null,
  lastWallpaperSyncAt: 0,
  wallpaperCatalog: FALLBACK_WALLPAPERS,
  weatherCache: null,
  quotes: DEFAULT_QUOTES,
  activeQuoteId: DEFAULT_QUOTES[0].id,
  taskLists: DEFAULT_TASK_LISTS,
  activeTaskListId: DEFAULT_TASK_LISTS[0].id,
  tasks: [],
  topTaskId: null,
  notes: DEFAULT_NOTES,
  activeNoteId: DEFAULT_NOTES[0].id,
  pomodoro: createInitialPomodoroState(),
  customSounds: [],
  siteBlocker: DEFAULT_SITE_BLOCKER_STATE,
  tabStashes: [],
};
