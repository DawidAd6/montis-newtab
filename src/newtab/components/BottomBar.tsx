import {
  AudioLines,
  CheckSquare,
  EyeOff,
  FileText,
  Layers,
  Pin,
  RefreshCw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
} from 'lucide-react';
import { extractShortLocation } from '../../shared/api/bing';
import { getCurrentExtensionVersion, isNewerVersion } from '../../shared/api/updates';
import { formatCountdown } from '../../shared/pomodoro';
import { getSiteBlockerStatus } from '../../shared/siteBlocker';
import { hasAudibleActiveTrack } from '../../shared/sounds';
import { usePomodoroClock } from '../hooks/usePomodoroClock';
import { useAppStore } from '../store/useAppStore';

export type BottomBarPopoverTarget =
  | 'settings'
  | 'tasks'
  | 'notes'
  | 'pomodoro'
  | 'sounds'
  | 'blocker'
  | 'stash';

interface BottomBarProps {
  activePopover: 'none' | 'links' | 'weather' | 'media' | BottomBarPopoverTarget;
  onTogglePopover: (target: BottomBarPopoverTarget) => void;
  onToggleFocusMode: () => void;
}

export function BottomBar({
  activePopover,
  onTogglePopover,
  onToggleFocusMode,
}: BottomBarProps) {
  const showCaption = useAppStore((s) => s.settings.showWallpaperCaption);
  const showQuotes = useAppStore((s) => s.settings.showQuotes);
  const focusMode = useAppStore((s) => s.settings.focusMode);
  const showTasksWidget = useAppStore((s) => s.settings.showTasksWidget);
  const showNotesWidget = useAppStore((s) => s.settings.showNotesWidget);
  const showPomodoroWidget = useAppStore((s) => s.settings.showPomodoroWidget);
  const showSoundsWidget = useAppStore((s) => s.settings.showSoundsWidget);
  const showBlockerWidget = useAppStore((s) => s.settings.showBlockerWidget);
  const showTabStashWidget = useAppStore((s) => s.settings.showTabStashWidget);
  const settings = useAppStore((s) => s.settings);
  const soundMixer = useAppStore((s) => s.soundMixer);
  const siteBlocker = useAppStore((s) => s.siteBlocker);
  const tabStashes = useAppStore((s) => s.tabStashes);

  const activeWallpaperId = useAppStore((s) => s.activeWallpaperId);
  const pinnedWallpaperId = useAppStore((s) => s.pinnedWallpaperId);
  const wallpaperCatalog = useAppStore((s) => s.wallpaperCatalog);
  const updateInfo = useAppStore((s) => s.updateInfo);
  const dismissedUpdateVersion = useAppStore((s) => s.dismissedUpdateVersion);
  const isSwitching = useAppStore((s) => s.isSwitchingWallpaper);
  const nextWallpaper = useAppStore((s) => s.nextWallpaper);

  const quotes = useAppStore((s) => s.quotes);
  const activeQuoteId = useAppStore((s) => s.activeQuoteId);
  const nextQuote = useAppStore((s) => s.nextQuote);

  const tasks = useAppStore((s) => s.tasks);
  const openTasksCount = tasks.filter((t) => !t.completed).length;

  const { pomodoro, remainingMs } = usePomodoroClock();
  const isPomodoroActive = pomodoro.status === 'running' || pomodoro.status === 'paused';

  const activeWallpaper =
    wallpaperCatalog.find((w) => w.id === activeWallpaperId) ?? wallpaperCatalog[0];
  const isWallpaperPinned = Boolean(activeWallpaper && pinnedWallpaperId === activeWallpaper.id);

  const shortLocation = activeWallpaper
    ? activeWallpaper.source === 'bing'
      ? extractShortLocation(activeWallpaper.location) || activeWallpaper.location
      : activeWallpaper.location
    : '';

  const fullDescription = activeWallpaper
    ? activeWallpaper.copyright ||
      (activeWallpaper.title && activeWallpaper.title !== shortLocation
        ? `${activeWallpaper.title} — ${activeWallpaper.location}`
        : activeWallpaper.location)
    : '';

  const activeQuote = quotes.find((q) => q.id === activeQuoteId) ?? quotes[0];

  const settingsOpen = activePopover === 'settings';
  const pomodoroOpen = activePopover === 'pomodoro';
  const notesOpen = activePopover === 'notes';
  const tasksOpen = activePopover === 'tasks';
  const soundsOpen = activePopover === 'sounds';
  const blockerOpen = activePopover === 'blocker';
  const stashOpen = activePopover === 'stash';

  const isSoundsAudible = hasAudibleActiveTrack(soundMixer);
  const blockerStatus = getSiteBlockerStatus({ settings, pomodoro, siteBlocker });
  const isBlockerEnforcing = blockerStatus.active && blockerStatus.activeDomains.length > 0;
  const currentVersion = getCurrentExtensionVersion();
  const hasAvailableUpdate = Boolean(
    settings.checkForUpdates &&
      updateInfo &&
      isNewerVersion(updateInfo.latestVersion, currentVersion) &&
      dismissedUpdateVersion !== updateInfo.latestVersion
  );

  return (
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-20 grid grid-cols-[1fr_auto_1fr] items-end gap-3 px-5 pb-4">
      {/* Bottom-left: Settings + concise wallpaper location + quick switch on hover */}
      <div
        className={`group/caption pointer-events-auto flex min-h-8 min-w-0 items-center gap-2.5 transition-opacity ${
          focusMode ? 'opacity-35 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          data-settings-trigger="true"
          onClick={() => onTogglePopover('settings')}
          aria-expanded={settingsOpen}
          aria-label={
            hasAvailableUpdate && updateInfo
              ? `Settings (Update v${updateInfo.latestVersion} available)`
              : 'Settings'
          }
          title={
            hasAvailableUpdate && updateInfo
              ? `Settings — Update v${updateInfo.latestVersion} available`
              : 'Settings'
          }
          className={`relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
            settingsOpen
              ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
              : 'text-white/80 hover:bg-white/14 hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-[17px] w-[17px] stroke-[1.7] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
          {hasAvailableUpdate && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)] ring-2 ring-black/30"
            />
          )}
        </button>

        {!focusMode && showCaption && activeWallpaper && (
          <div className="hidden min-w-0 items-center gap-1.5 sm:flex">
            {isWallpaperPinned && (
              <Pin
                aria-label="Wallpaper pinned"
                className="h-3 w-3 shrink-0 text-white/75 drop-shadow-[0_1px_3px_rgba(0,0,0,0.4)]"
              />
            )}
            <span
              title={fullDescription}
              className="max-w-[26vw] truncate text-xs font-normal tracking-wide text-white/88 [text-shadow:var(--text-shadow-subtle)]"
            >
              {shortLocation}
            </span>

            <button
              type="button"
              onClick={() => void nextWallpaper()}
              disabled={isSwitching}
              aria-label="Next wallpaper"
              title="Switch wallpaper"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/70 opacity-0 transition group-hover/caption:opacity-100 hover:bg-white/16 hover:text-white focus-visible:opacity-100 disabled:cursor-wait"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSwitching ? 'animate-spin opacity-100' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Bottom-center: Optional minimalist quote (hidden in Focus Mode and narrower windows) */}
      <div className="pointer-events-auto hidden min-h-8 min-w-0 items-center justify-center lg:flex">
        {!focusMode && showQuotes && activeQuote && (
          <button
            type="button"
            onClick={() => void nextQuote()}
            title={
              activeQuote.author
                ? `${activeQuote.text} — ${activeQuote.author} (click for next quote)`
                : 'Click for next quote'
            }
            className="group/quote flex max-w-[min(42vw,520px)] cursor-pointer flex-col items-center rounded-full px-3 py-1 text-center transition hover:bg-white/10"
          >
            <span className="line-clamp-1 text-xs font-normal tracking-wide text-white/88 [text-shadow:var(--text-shadow-subtle)]">
              &ldquo;{activeQuote.text}&rdquo;
            </span>
            {activeQuote.author && (
              <span className="mt-0.5 text-[10px] text-white/66 [text-shadow:var(--text-shadow-subtle)]">
                {activeQuote.author}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Bottom-right: Focus Mode, Pomodoro, Notes, Tasks */}
      <div
        className={`pointer-events-auto flex min-h-8 items-center justify-end gap-1.5 transition-opacity ${
          focusMode ? 'opacity-45 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
        }`}
      >
        {/* Focus Mode toggle */}
        <button
          type="button"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          aria-label={focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
          title={focusMode ? 'Exit Focus Mode' : 'Focus Mode (hide distractors)'}
          className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
            focusMode
              ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
              : 'text-white/80 hover:bg-white/14 hover:text-white'
          }`}
        >
          <EyeOff className="h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
          <span className="hidden [text-shadow:var(--text-shadow-subtle)] sm:inline">
            {focusMode ? 'Exit Focus' : 'Focus'}
          </span>
        </button>

        {/* Focus Sounds trigger (stays accessible in Focus Mode) */}
        {showSoundsWidget && (
          <button
            type="button"
            data-sounds-trigger="true"
            onClick={() => onTogglePopover('sounds')}
            aria-expanded={soundsOpen}
            aria-label="Focus Sounds"
            title={isSoundsAudible ? 'Focus Sounds (Playing)' : 'Focus Sounds'}
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
              soundsOpen || isSoundsAudible
                ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
                : 'text-white/80 hover:bg-white/14 hover:text-white'
            }`}
          >
            <AudioLines
              className={`h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${
                isSoundsAudible ? 'text-emerald-200' : ''
              }`}
            />
            <span className="hidden [text-shadow:var(--text-shadow-subtle)] lg:inline">Sounds</span>
          </button>
        )}

        {/* Site Blocker trigger (stays accessible in Focus Mode) */}
        {showBlockerWidget && (
          <button
            type="button"
            data-blocker-trigger="true"
            onClick={() => onTogglePopover('blocker')}
            aria-expanded={blockerOpen}
            aria-label="Site Blocker"
            title={
              isBlockerEnforcing
                ? `Site Blocker (${blockerStatus.activeDomains.length} active)`
                : 'Site Blocker'
            }
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
              blockerOpen || isBlockerEnforcing
                ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
                : 'text-white/80 hover:bg-white/14 hover:text-white'
            }`}
          >
            {isBlockerEnforcing ? (
              <ShieldCheck className="h-3.5 w-3.5 stroke-[1.8] text-emerald-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
            ) : (
              <Shield className="h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
            )}
            <span className="hidden [text-shadow:var(--text-shadow-subtle)] lg:inline">
              Blocker
            </span>
          </button>
        )}

        {/* Tab Stash trigger (hidden in Focus Mode) */}
        {!focusMode && showTabStashWidget && (
          <button
            type="button"
            data-stash-trigger="true"
            onClick={() => onTogglePopover('stash')}
            aria-expanded={stashOpen}
            aria-label="Tab Stash"
            title="Tab Stash & Tab Groups"
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
              stashOpen
                ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
                : 'text-white/80 hover:bg-white/14 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
            <span className="hidden [text-shadow:var(--text-shadow-subtle)] lg:inline">Stash</span>
            {tabStashes.length > 0 && (
              <span className="rounded-full bg-white/18 px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-white">
                {tabStashes.length}
              </span>
            )}
          </button>
        )}

        {/* Pomodoro trigger */}
        {showPomodoroWidget && (
          <button
            type="button"
            data-pomodoro-trigger="true"
            onClick={() => onTogglePopover('pomodoro')}
            aria-expanded={pomodoroOpen}
            aria-label="Pomodoro timer"
            title="Pomodoro timer"
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
              pomodoroOpen || isPomodoroActive
                ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
                : 'text-white/80 hover:bg-white/14 hover:text-white'
            }`}
          >
            <Timer className="h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
            <span className="tabular-nums [text-shadow:var(--text-shadow-subtle)]">
              {isPomodoroActive ? formatCountdown(remainingMs) : 'Timer'}
            </span>
          </button>
        )}

        {/* Notes trigger (hidden in Focus Mode) */}
        {!focusMode && showNotesWidget && (
          <button
            type="button"
            data-notes-trigger="true"
            onClick={() => onTogglePopover('notes')}
            aria-expanded={notesOpen}
            aria-label="Notes"
            title="Markdown Notes"
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
              notesOpen
                ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
                : 'text-white/80 hover:bg-white/14 hover:text-white'
            }`}
          >
            <FileText className="h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
            <span className="hidden [text-shadow:var(--text-shadow-subtle)] sm:inline">Notes</span>
          </button>
        )}

        {/* Tasks trigger (hidden in Focus Mode) */}
        {!focusMode && showTasksWidget && (
          <button
            type="button"
            data-tasks-trigger="true"
            onClick={() => onTogglePopover('tasks')}
            aria-expanded={tasksOpen}
            aria-label="Tasks"
            title="Tasks & Top Task"
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
              tasksOpen
                ? 'glass-surface glass-surface--pill glass-surface--interactive text-white'
                : 'text-white/80 hover:bg-white/14 hover:text-white'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5 stroke-[1.8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
            <span className="hidden [text-shadow:var(--text-shadow-subtle)] sm:inline">Tasks</span>
            {openTasksCount > 0 && (
              <span className="rounded-full bg-white/18 px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-white">
                {openTasksCount}
              </span>
            )}
          </button>
        )}
      </div>
    </footer>
  );
}
