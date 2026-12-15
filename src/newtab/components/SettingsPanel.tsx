import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { extractShortLocation } from '../../shared/api/bing';
import { FONT_OPTIONS, UNSPLASH_QUERY_PRESETS } from '../../shared/defaults';
import { createExportPayload, parseImportPayload } from '../../shared/storage';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <div className="text-xs font-medium text-white/95">{label}</div>
        {description && <div className="text-[11px] text-white/64">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
          checked
            ? 'bg-[var(--pm-accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
            : 'bg-white/18'
        }`}
      >
        <span
          className={`block h-4 w-4 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
          }`}
        />
      </button>
    </label>
  );
}

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab = 'general' | 'photos' | 'style' | 'backup';

export function SettingsPanel({ isOpen, onClose }: SettingsPanelProps) {
  const settings = useAppStore((s) => s.settings);
  const links = useAppStore((s) => s.links);
  const activeWallpaperId = useAppStore((s) => s.activeWallpaperId);
  const pinnedWallpaperId = useAppStore((s) => s.pinnedWallpaperId);
  const lastDailyWallpaperKey = useAppStore((s) => s.lastDailyWallpaperKey);
  const lastWallpaperSyncAt = useAppStore((s) => s.lastWallpaperSyncAt);
  const wallpaperCatalog = useAppStore((s) => s.wallpaperCatalog);
  const weatherCache = useAppStore((s) => s.weatherCache);
  const quotes = useAppStore((s) => s.quotes);
  const activeQuoteId = useAppStore((s) => s.activeQuoteId);
  const taskLists = useAppStore((s) => s.taskLists);
  const activeTaskListId = useAppStore((s) => s.activeTaskListId);
  const tasks = useAppStore((s) => s.tasks);
  const topTaskId = useAppStore((s) => s.topTaskId);
  const notes = useAppStore((s) => s.notes);
  const activeNoteId = useAppStore((s) => s.activeNoteId);
  const pomodoro = useAppStore((s) => s.pomodoro);
  const customSounds = useAppStore((s) => s.customSounds);
  const siteBlocker = useAppStore((s) => s.siteBlocker);
  const tabStashes = useAppStore((s) => s.tabStashes);
  const isSwitchingWallpaper = useAppStore((s) => s.isSwitchingWallpaper);

  const updateSettings = useAppStore((s) => s.updateSettings);
  const selectWallpaper = useAppStore((s) => s.selectWallpaper);
  const togglePinWallpaper = useAppStore((s) => s.togglePinWallpaper);
  const uploadCustomWallpaper = useAppStore((s) => s.uploadCustomWallpaper);
  const deleteCustomWallpaper = useAppStore((s) => s.deleteCustomWallpaper);
  const refreshWallpapers = useAppStore((s) => s.refreshWallpapers);
  const refreshUnsplash = useAppStore((s) => s.refreshUnsplash);
  const addQuote = useAppStore((s) => s.addQuote);
  const removeQuote = useAppStore((s) => s.removeQuote);
  const selectQuote = useAppStore((s) => s.selectQuote);
  const replaceImportedConfig = useAppStore((s) => s.replaceImportedConfig);
  const resetToDefaults = useAppStore((s) => s.resetToDefaults);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperUploadRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<SettingsTab>('general');
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [photoStatus, setPhotoStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [showUnsplashKey, setShowUnsplashKey] = useState(false);
  const [quoteText, setQuoteText] = useState('');
  const [quoteAuthor, setQuoteAuthor] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const activeWallpaper =
    wallpaperCatalog.find((w) => w.id === activeWallpaperId) ?? wallpaperCatalog[0];

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-settings-trigger="true"]')) return;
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

  if (!isOpen) return null;

  const handleUploadWallpaper = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingPhoto(true);
    setPhotoStatus(null);
    try {
      const res = await uploadCustomWallpaper(file);
      if (res.ok) {
        setPhotoStatus({ kind: 'ok', text: `Uploaded "${file.name}" to local IndexedDB.` });
      } else {
        setPhotoStatus({ kind: 'err', text: res.error || 'Upload failed.' });
      }
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSyncBing = async () => {
    setPhotoStatus(null);
    const res = await refreshWallpapers(true);
    if (res.ok) {
      setPhotoStatus({ kind: 'ok', text: 'Synced latest Bing Daily wallpapers.' });
    } else {
      setPhotoStatus({ kind: 'err', text: res.error || 'Could not sync Bing right now.' });
    }
  };

  const handleSyncUnsplash = async () => {
    setPhotoStatus(null);
    const res = await refreshUnsplash(true);
    if (res.ok) {
      setPhotoStatus({ kind: 'ok', text: `Loaded Unsplash photos for "${settings.unsplashQuery}".` });
    } else {
      setPhotoStatus({ kind: 'err', text: res.error || 'Could not fetch Unsplash photos.' });
    }
  };

  const handleAddQuote = async (e: FormEvent) => {
    e.preventDefault();
    if (!quoteText.trim()) return;
    const ok = await addQuote(quoteText, quoteAuthor);
    if (ok) {
      setQuoteText('');
      setQuoteAuthor('');
      if (!settings.showQuotes) {
        await updateSettings({ showQuotes: true });
      }
    }
  };

  const handleExport = () => {
    const payload = createExportPayload({
      version: 1,
      settings,
      links,
      activeWallpaperId,
      pinnedWallpaperId,
      lastDailyWallpaperKey,
      lastWallpaperSyncAt,
      wallpaperCatalog,
      weatherCache,
      quotes,
      activeQuoteId,
      taskLists,
      activeTaskListId,
      tasks,
      topTaskId,
      notes,
      activeNoteId,
      pomodoro,
      customSounds,
      siteBlocker,
      tabStashes,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `montis-backup-${dateStamp}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage({
      kind: 'ok',
      text: 'Backup exported to JSON (private API keys excluded).',
    });
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportPayload(text, settings.unsplashAccessKey);
      await replaceImportedConfig(parsed);
      setStatusMessage({
        kind: 'ok',
        text: `Imported settings, ${parsed.links.length} links${parsed.tasks ? `, ${parsed.tasks.length} tasks` : ''}.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to import JSON file.',
      });
    }
  };

  const handleReset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    await resetToDefaults();
    setConfirmReset(false);
    setStatusMessage({ kind: 'ok', text: 'Restored default settings and starter workspace.' });
  };

  const getSourceLabel = (source: string, dateKey?: string) => {
    if (source === 'custom') return 'Custom Upload · IndexedDB';
    if (source === 'unsplash') return 'Unsplash';
    if (source === 'bing') return `Bing · ${dateKey ?? ''}`;
    return 'Local Offline';
  };

  return createPortal(
    <div ref={panelRef} className="fixed bottom-14 left-4 z-40 xl:left-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex max-h-[calc(100vh-76px)] w-[368px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[404px]"
      >
        {/* Header */}
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Settings</h2>
            <p className="text-[11px] text-white/66">Montis · Local &amp; Private</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            title="Close"
            className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* macOS Segmented Navigation Pill */}
        <div className="glass-segmented mb-4 w-full shrink-0" role="tablist" aria-label="Settings sections">
          {(
            [
              ['general', 'General'],
              ['photos', 'Photos'],
              ['style', 'Style'],
              ['backup', 'Backup'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setConfirmReset(false);
              }}
              className={`glass-segmented__btn flex-1 cursor-pointer px-2.5 py-1.5 text-xs font-medium ${
                tab === id ? 'glass-segmented__btn--active' : ''
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="glass-scroll min-h-0 max-h-[58vh] flex-1 space-y-3.5 overflow-y-auto pr-1">
          {tab === 'general' && (
            <>
              <div>
                <label
                  htmlFor="settings-name"
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-white/70"
                >
                  Greeting Name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  value={settings.userName}
                  onChange={(e) => void updateSettings({ userName: e.target.value })}
                  maxLength={32}
                  placeholder="Your name"
                  className="glass-field w-full rounded-xl px-3 py-1.5 text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-xs font-medium text-white/92">Clock Format</span>
                <div className="glass-segmented" role="group" aria-label="Clock format">
                  <button
                    type="button"
                    aria-pressed={settings.clockFormat === '24h'}
                    onClick={() => void updateSettings({ clockFormat: '24h' })}
                    className={`glass-segmented__btn cursor-pointer px-3 py-1 text-xs font-medium ${
                      settings.clockFormat === '24h' ? 'glass-segmented__btn--active' : ''
                    }`}
                  >
                    24h
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.clockFormat === '12h'}
                    onClick={() => void updateSettings({ clockFormat: '12h' })}
                    className={`glass-segmented__btn cursor-pointer px-3 py-1 text-xs font-medium ${
                      settings.clockFormat === '12h' ? 'glass-segmented__btn--active' : ''
                    }`}
                  >
                    12h
                  </button>
                </div>
              </div>

              <div className="divide-y divide-white/[0.08] border-t border-white/[0.08] pt-1">
                <ToggleRow
                  label="Focus Mode"
                  description="Hides Links, Weather, Quotes & panels for pure focus"
                  checked={settings.focusMode}
                  onChange={(v) => void updateSettings({ focusMode: v })}
                />
                <ToggleRow
                  label="Show seconds"
                  checked={settings.showSeconds}
                  onChange={(v) => void updateSettings({ showSeconds: v })}
                />
                <ToggleRow
                  label="Show Links bar"
                  checked={settings.showLinksBar}
                  onChange={(v) => void updateSettings({ showLinksBar: v })}
                />
                <ToggleRow
                  label="Open links in new tab"
                  checked={settings.linksOpenInNewTab}
                  onChange={(v) => void updateSettings({ linksOpenInNewTab: v })}
                />
                <ToggleRow
                  label="Show Weather widget"
                  checked={settings.showWeather}
                  onChange={(v) => void updateSettings({ showWeather: v })}
                />
                <ToggleRow
                  label="Show Tasks widget"
                  checked={settings.showTasksWidget}
                  onChange={(v) => void updateSettings({ showTasksWidget: v })}
                />
                <ToggleRow
                  label="Show Notes widget"
                  checked={settings.showNotesWidget}
                  onChange={(v) => void updateSettings({ showNotesWidget: v })}
                />
                <ToggleRow
                  label="Show Pomodoro timer"
                  checked={settings.showPomodoroWidget}
                  onChange={(v) => void updateSettings({ showPomodoroWidget: v })}
                />
                <ToggleRow
                  label="Show Focus Sounds"
                  checked={settings.showSoundsWidget}
                  onChange={(v) => void updateSettings({ showSoundsWidget: v })}
                />
                <ToggleRow
                  label="Show Site Blocker"
                  checked={settings.showBlockerWidget}
                  onChange={(v) => void updateSettings({ showBlockerWidget: v })}
                />
                <ToggleRow
                  label="Show Tab Stash"
                  checked={settings.showTabStashWidget}
                  onChange={(v) => void updateSettings({ showTabStashWidget: v })}
                />
                <ToggleRow
                  label="Show photo location"
                  checked={settings.showWallpaperCaption}
                  onChange={(v) => void updateSettings({ showWallpaperCaption: v })}
                />
                <ToggleRow
                  label="Show bottom quote"
                  checked={settings.showQuotes}
                  onChange={(v) => void updateSettings({ showQuotes: v })}
                />
              </div>
            </>
          )}

          {tab === 'photos' && (
            <>
              {/* Custom Local Upload */}
              <div className="space-y-2 border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-white">Custom Wallpapers</div>
                    <div className="text-[11px] text-white/64">
                      Stored locally in IndexedDB with LQIP &amp; Photo Match
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isUploadingPhoto}
                    onClick={() => wallpaperUploadRef.current?.click()}
                    className="glass-icon-btn flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {isUploadingPhoto ? 'Processing...' : 'Upload'}
                  </button>
                  <input
                    ref={wallpaperUploadRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={(e) => void handleUploadWallpaper(e)}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Wallpaper Provider + Optional Unsplash API */}
              <div className="space-y-2.5 border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white/92">Daily Feed Source</span>
                  <div className="glass-segmented" role="group" aria-label="Wallpaper provider">
                    <button
                      type="button"
                      aria-pressed={settings.wallpaperProvider === 'bing'}
                      onClick={() => void updateSettings({ wallpaperProvider: 'bing' })}
                      className={`glass-segmented__btn cursor-pointer px-2.5 py-1 text-xs font-medium ${
                        settings.wallpaperProvider === 'bing' ? 'glass-segmented__btn--active' : ''
                      }`}
                    >
                      Bing
                    </button>
                    <button
                      type="button"
                      aria-pressed={settings.wallpaperProvider === 'unsplash'}
                      onClick={() => void updateSettings({ wallpaperProvider: 'unsplash' })}
                      className={`glass-segmented__btn cursor-pointer px-2.5 py-1 text-xs font-medium ${
                        settings.wallpaperProvider === 'unsplash'
                          ? 'glass-segmented__btn--active'
                          : ''
                      }`}
                    >
                      Unsplash
                    </button>
                  </div>
                </div>

                {settings.wallpaperProvider === 'unsplash' && (
                  <div className="space-y-2 pt-1">
                    <div>
                      <label
                        htmlFor="unsplash-key"
                        className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-white/68"
                      >
                        Unsplash Access Key (Local Only)
                      </label>
                      <div className="relative">
                        <input
                          id="unsplash-key"
                          type={showUnsplashKey ? 'text' : 'password'}
                          value={settings.unsplashAccessKey}
                          onChange={(e) =>
                            void updateSettings({ unsplashAccessKey: e.target.value })
                          }
                          placeholder="Paste your Unsplash API Access Key"
                          autoComplete="off"
                          className="glass-field w-full rounded-xl py-1.5 pr-9 pl-3 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setShowUnsplashKey((v) => !v)}
                          aria-label={showUnsplashKey ? 'Hide key' : 'Show key'}
                          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-white/65 hover:text-white"
                        >
                          {showUnsplashKey ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="unsplash-query"
                        className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-white/68"
                      >
                        Collection / Topic Query
                      </label>
                      <input
                        id="unsplash-query"
                        type="text"
                        value={settings.unsplashQuery}
                        onChange={(e) => void updateSettings({ unsplashQuery: e.target.value })}
                        placeholder="minimalist landscape or collection ID"
                        maxLength={120}
                        className="glass-field w-full rounded-xl px-3 py-1.5 text-xs text-white"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {UNSPLASH_QUERY_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => void updateSettings({ unsplashQuery: preset })}
                            className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] transition ${
                              settings.unsplashQuery === preset
                                ? 'bg-white/22 text-white'
                                : 'bg-white/[0.08] text-white/75 hover:bg-white/16 hover:text-white'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSwitchingWallpaper}
                      onClick={() => void handleSyncUnsplash()}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/18 px-3 py-1.5 text-xs font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition hover:bg-white/26 disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isSwitchingWallpaper ? 'animate-spin' : ''}`}
                      />
                      Fetch Unsplash Photos
                    </button>
                  </div>
                )}

                {photoStatus && (
                  <div
                    role="status"
                    className={`rounded-xl px-3 py-1.5 text-[11px] ${
                      photoStatus.kind === 'ok'
                        ? 'bg-emerald-500/20 text-emerald-100'
                        : 'bg-red-500/20 text-red-100'
                    }`}
                  >
                    {photoStatus.text}
                  </div>
                )}
              </div>

              {/* Wallpaper catalog picker (transparent list rows) */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                    Wallpaper Library ({wallpaperCatalog.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSyncBing()}
                    className="glass-icon-btn flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-white/92"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isSwitchingWallpaper ? 'animate-spin' : ''}`}
                    />
                    Sync Bing
                  </button>
                </div>

                <ul>
                  {wallpaperCatalog.map((item) => {
                    const isSelected = item.id === activeWallpaperId;
                    const isPinned = item.id === pinnedWallpaperId;
                    const conciseLoc =
                      item.source === 'bing'
                        ? extractShortLocation(item.location) || item.location
                        : item.location;
                    const fullDesc = item.copyright || item.location;

                    return (
                      <li
                        key={item.id}
                        className={`glass-list-row group flex items-center gap-1.5 rounded-lg px-2 py-2 ${
                          isSelected ? 'glass-list-row--active' : ''
                        }`}
                      >
                        <button
                          type="button"
                          title={fullDesc}
                          onClick={() => void selectWallpaper(item.id)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-white">
                              {conciseLoc}
                            </span>
                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
                          </div>
                          <div className="text-[10px] uppercase tracking-wider text-white/58">
                            {getSourceLabel(item.source, item.dateKey)}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => void togglePinWallpaper(item.id)}
                          aria-label={isPinned ? 'Unpin wallpaper' : 'Pin wallpaper'}
                          title={
                            isPinned
                              ? 'Pinned (click to unpin)'
                              : 'Pin wallpaper to keep across daily refreshes'
                          }
                          className={`cursor-pointer rounded-full p-1.5 transition ${
                            isPinned
                              ? 'bg-[var(--pm-accent-soft)] text-white'
                              : 'text-white/60 opacity-0 group-hover:opacity-100 hover:bg-white/16 hover:text-white focus-visible:opacity-100'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>

                        {item.source === 'custom' && (
                          <button
                            type="button"
                            onClick={() => void deleteCustomWallpaper(item.id)}
                            aria-label={`Delete ${conciseLoc}`}
                            title="Delete custom wallpaper"
                            className="cursor-pointer rounded-full p-1.5 text-white/60 opacity-0 transition group-hover:opacity-100 hover:bg-red-500/25 hover:text-red-200 focus-visible:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}

          {tab === 'style' && (
            <>
              <div className="border-b border-white/[0.08] pb-2.5">
                <ToggleRow
                  label="Reduced Transparency / Performance Mode"
                  description="Disables SVG edge refraction and uses lightweight CSS blur"
                  checked={settings.reducedTransparency}
                  onChange={(v) => void updateSettings({ reducedTransparency: v })}
                />
              </div>

              {/* Photo Match adaptive summary */}
              {activeWallpaper && (
                <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3">
                  <span
                    className="h-5 w-5 shrink-0 rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_6px_rgba(0,0,0,0.2)]"
                    style={{ background: 'var(--pm-accent)' }}
                  />
                  <div>
                    <div className="flex items-center gap-1 text-xs font-medium text-white">
                      <Sparkles className="h-3 w-3 text-white/80" />
                      Photo Match Adaptive Tint
                    </div>
                    <div className="text-[10px] text-white/66">
                      Wallpaper L: {Math.round(activeWallpaper.palette.wallL * 100)}% · Glass tint:{' '}
                      {Math.round(activeWallpaper.palette.panelAlpha * 100)}%
                    </div>
                  </div>
                </div>
              )}

              {/* Local Variable Font Picker */}
              <div className="border-b border-white/[0.08] pb-3.5">
                <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-white/70">
                  Typography (Bundled Local Variable Fonts)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {FONT_OPTIONS.map((font) => {
                    const isSelected = settings.fontChoice === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => void updateSettings({ fontChoice: font.id })}
                        className={`flex cursor-pointer flex-col items-start rounded-xl px-3 py-2 text-left transition ${
                          isSelected
                            ? 'bg-white/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34)]'
                            : 'bg-white/[0.06] text-white/86 hover:bg-white/[0.13] hover:text-white'
                        }`}
                      >
                        <span
                          className="text-xs font-semibold"
                          style={{ fontFamily: font.previewFamily }}
                        >
                          {font.label}
                        </span>
                        <span className="mt-0.5 text-[10px] text-white/62">{font.tagline}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quotes Manager */}
              <div className="space-y-2.5">
                <ToggleRow
                  label="Bottom-Center Quote"
                  description="Display a minimalist quote at the bottom center"
                  checked={settings.showQuotes}
                  onChange={(v) => void updateSettings({ showQuotes: v })}
                />

                <form onSubmit={(e) => void handleAddQuote(e)} className="space-y-1.5">
                  <input
                    type="text"
                    value={quoteText}
                    onChange={(e) => setQuoteText(e.target.value)}
                    placeholder="Add your own quote..."
                    maxLength={180}
                    className="glass-field w-full rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={quoteAuthor}
                      onChange={(e) => setQuoteAuthor(e.target.value)}
                      placeholder="Author (optional)"
                      maxLength={60}
                      className="glass-field min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-white/18 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/26"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </form>

                <ul>
                  {quotes.map((q) => {
                    const isSelected = q.id === activeQuoteId;
                    return (
                      <li
                        key={q.id}
                        className={`glass-list-row group flex items-center gap-2 rounded-lg px-2 py-2 ${
                          isSelected ? 'glass-list-row--active' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void selectQuote(q.id)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="truncate text-xs text-white/95">&ldquo;{q.text}&rdquo;</div>
                          {q.author && (
                            <div className="text-[10px] text-white/60">— {q.author}</div>
                          )}
                        </button>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
                        {quotes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void removeQuote(q.id)}
                            aria-label="Delete quote"
                            title="Delete quote"
                            className="cursor-pointer rounded-full p-1 text-white/60 opacity-0 transition group-hover:opacity-100 hover:bg-red-500/25 hover:text-red-200 focus-visible:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}

          {tab === 'backup' && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-white/78">
                All data stays 100% local in your Chrome profile. Export a JSON snapshot anytime to
                back up your settings, links, tasks, notes, quotes, and Pomodoro durations.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="glass-icon-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export JSON
                </button>

                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="glass-icon-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import JSON
                </button>
                <input
                  ref={backupInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                />
              </div>

              <div className="border-t border-white/[0.08] pt-3">
                <button
                  type="button"
                  onClick={() => void handleReset()}
                  className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition active:scale-[0.98] ${
                    confirmReset
                      ? 'bg-red-500/25 text-red-100 hover:bg-red-500/35'
                      : 'glass-icon-btn text-white/86'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {confirmReset ? 'Click again to confirm reset' : 'Reset Workspace to Defaults'}
                </button>
              </div>

              {statusMessage && (
                <div
                  role="status"
                  className={`rounded-xl px-3 py-2 text-xs ${
                    statusMessage.kind === 'ok'
                      ? 'bg-emerald-500/20 text-emerald-100'
                      : 'bg-red-500/20 text-red-100'
                  }`}
                >
                  {statusMessage.text}
                </div>
              )}
            </div>
          )}
        </div>
      </GlassSurface>
    </div>,
    document.body
  );
}
