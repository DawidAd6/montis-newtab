import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Layers,
  Pin,
  Trash2,
  X,
} from 'lucide-react';
import {
  CHROME_GROUP_COLOR_STYLE,
  inspectCurrentWindowTabs,
  type StashPreview,
} from '../../shared/tabStash';
import type { StashedTab, TabStashCollection } from '../../shared/types';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface TabStashPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

function getChromeFaviconUrl(pageUrl: string, size = 32): string {
  try {
    const base = chrome.runtime.getURL('/_favicon/');
    const url = new URL(base);
    url.searchParams.set('pageUrl', pageUrl);
    url.searchParams.set('size', String(size));
    return url.toString();
  } catch {
    return '';
  }
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function formatStashTimestamp(ts: number): string {
  const d = new Date(ts);
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

export function TabStashPopover({ isOpen, onClose }: TabStashPopoverProps) {
  const tabStashes = useAppStore((s) => s.tabStashes);
  const skipPinned = useAppStore((s) => s.settings.stashSkipPinned);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const stashOpenTabs = useAppStore((s) => s.stashOpenTabs);
  const restoreTabStash = useAppStore((s) => s.restoreTabStash);
  const restoreSingleTab = useAppStore((s) => s.restoreSingleTab);
  const removeTabFromStash = useAppStore((s) => s.removeTabFromStash);
  const deleteTabStash = useAppStore((s) => s.deleteTabStash);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const [customName, setCustomName] = useState('');
  const [preview, setPreview] = useState<StashPreview>({
    stashableCount: 0,
    pinnedSkippedCount: 0,
    groupCount: 0,
  });
  const [isStashing, setIsStashing] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const refreshPreview = useCallback(async () => {
    const next = await inspectCurrentWindowTabs(skipPinned);
    setPreview(next);
  }, [skipPinned]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshPreview();

    const onTabChanged = () => {
      void refreshPreview();
    };
    const onTabUpdated = (_tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (
        changeInfo.url !== undefined ||
        changeInfo.pinned !== undefined ||
        changeInfo.groupId !== undefined ||
        changeInfo.status === 'complete'
      ) {
        void refreshPreview();
      }
    };
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.onCreated.addListener(onTabChanged);
      chrome.tabs.onRemoved.addListener(onTabChanged);
      chrome.tabs.onUpdated.addListener(onTabUpdated);
      chrome.tabs.onAttached?.addListener(onTabChanged);
      chrome.tabs.onDetached?.addListener(onTabChanged);
    }
    if (typeof chrome !== 'undefined' && chrome.tabGroups) {
      chrome.tabGroups.onCreated?.addListener(onTabChanged);
      chrome.tabGroups.onRemoved?.addListener(onTabChanged);
      chrome.tabGroups.onUpdated?.addListener(onTabChanged);
    }

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest('[data-stash-trigger="true"]')) return;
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
      if (typeof chrome !== 'undefined' && chrome.tabs) {
        chrome.tabs.onCreated.removeListener(onTabChanged);
        chrome.tabs.onRemoved.removeListener(onTabChanged);
        chrome.tabs.onUpdated.removeListener(onTabUpdated);
        chrome.tabs.onAttached?.removeListener(onTabChanged);
        chrome.tabs.onDetached?.removeListener(onTabChanged);
      }
      if (typeof chrome !== 'undefined' && chrome.tabGroups) {
        chrome.tabGroups.onCreated?.removeListener(onTabChanged);
        chrome.tabGroups.onRemoved?.removeListener(onTabChanged);
        chrome.tabGroups.onUpdated?.removeListener(onTabChanged);
      }
    };
  }, [isOpen, onClose, refreshPreview]);

  if (!isOpen) return null;

  const handleStash = async (e: FormEvent) => {
    e.preventDefault();
    if (isStashing || preview.stashableCount === 0) return;
    setIsStashing(true);
    setStatus(null);
    try {
      const res = await stashOpenTabs(customName);
      if (res.ok && res.collection) {
        setCustomName('');
        setExpandedIds((prev) => ({ ...prev, [res.collection!.id]: true }));
        const grpText =
          res.collection.groups.length > 0
            ? ` across ${res.collection.groups.length} ${res.collection.groups.length === 1 ? 'group' : 'groups'}`
            : '';
        setStatus({
          kind: 'ok',
          text: `Saved ${res.collection.tabs.length} ${res.collection.tabs.length === 1 ? 'tab' : 'tabs'}${grpText}.`,
        });
        await refreshPreview();
      } else {
        setStatus({ kind: 'err', text: res.error || 'Could not stash tabs.' });
      }
    } finally {
      setIsStashing(false);
    }
  };

  const handleRestoreCollection = async (collection: TabStashCollection) => {
    setRestoringId(collection.id);
    setStatus(null);
    try {
      const res = await restoreTabStash(collection.id, false);
      if (res.ok) {
        const grpText =
          collection.groups.length > 0
            ? ` with ${collection.groups.length} ${collection.groups.length === 1 ? 'Tab Group' : 'Tab Groups'}`
            : '';
        setStatus({
          kind: 'ok',
          text: `Restored ${res.openedCount} ${res.openedCount === 1 ? 'tab' : 'tabs'}${grpText}.`,
        });
        await refreshPreview();
      } else {
        setStatus({ kind: 'err', text: res.error || 'Could not restore stash.' });
      }
    } finally {
      setRestoringId(null);
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderTabRow = (collectionId: string, tab: StashedTab) => (
    <div
      key={tab.id}
      className="group/tab flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition hover:bg-white/10"
    >
      <button
        type="button"
        onClick={() => void restoreSingleTab(collectionId, tab.id, false)}
        title={`Open ${tab.url}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
      >
        <img
          src={getChromeFaviconUrl(tab.url, 32)}
          alt=""
          className="h-3.5 w-3.5 shrink-0 rounded-sm bg-white/10"
          onError={(ev) => {
            (ev.currentTarget as HTMLImageElement).style.visibility = 'hidden';
          }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            {tab.pinned && <Pin className="h-2.5 w-2.5 shrink-0 text-white/60" />}
            <span className="truncate text-[11px] font-medium text-white/92">{tab.title}</span>
          </div>
          <div className="truncate text-[10px] text-white/50">{getHostname(tab.url)}</div>
        </div>
        <ExternalLink className="h-3 w-3 shrink-0 text-white/45 opacity-0 transition group-hover/tab:opacity-100" />
      </button>

      <button
        type="button"
        onClick={() => void removeTabFromStash(collectionId, tab.id)}
        aria-label={`Remove ${tab.title} from stash`}
        title="Remove tab"
        className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/45 opacity-0 transition group-hover/tab:opacity-100 hover:bg-red-500/25 hover:text-red-100"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );

  return createPortal(
    <div ref={panelRef} className="fixed right-4 bottom-14 z-40 xl:right-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex max-h-[calc(100vh-84px)] w-[344px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[392px]"
      >
        {/* Header */}
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Tab Stash</h2>
            <p className="text-[11px] text-white/66">
              {preview.stashableCount > 0
                ? `${preview.stashableCount} open ${preview.stashableCount === 1 ? 'tab' : 'tabs'} ready${preview.groupCount > 0 ? ` · ${preview.groupCount} ${preview.groupCount === 1 ? 'group' : 'groups'}` : ''}`
                : 'No web tabs to stash in this window'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Tab Stash"
            title="Close"
            className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Stash Controls */}
        <form onSubmit={(e) => void handleStash(e)} className="mb-3 shrink-0 space-y-2">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              maxLength={80}
              placeholder="Optional collection name..."
              className="glass-field min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              disabled={isStashing || preview.stashableCount === 0}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-white/24 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition hover:bg-white/32 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Archive className="h-3.5 w-3.5" />
              {isStashing ? 'Saving...' : `Stash (${preview.stashableCount})`}
            </button>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl bg-black/16 px-3 py-1.5">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-white/90">Skip pinned tabs</div>
              <div className="text-[10px] text-white/55">
                System pages &amp; New Tab are always kept open
                {skipPinned && preview.pinnedSkippedCount > 0
                  ? ` · ${preview.pinnedSkippedCount} pinned skipped`
                  : ''}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={skipPinned}
              onClick={() => void updateSettings({ stashSkipPinned: !skipPinned })}
              className={`relative h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors ${
                skipPinned ? 'bg-[var(--pm-accent)]' : 'bg-white/18'
              }`}
            >
              <span
                className={`block h-3 w-3 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                  skipPinned ? 'translate-x-[14px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </label>
        </form>

        {status && (
          <div
            role="status"
            className={`mb-2.5 shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] ${
              status.kind === 'ok'
                ? 'bg-emerald-500/20 text-emerald-100'
                : 'bg-red-500/20 text-red-100'
            }`}
          >
            {status.text}
          </div>
        )}

        {/* Saved Collections */}
        <div className="glass-scroll min-h-0 flex-1 overflow-y-auto pr-1">
          {tabStashes.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl bg-black/15 px-4 py-6 text-center">
              <Layers className="mb-2 h-6 w-6 text-white/45" />
              <p className="text-xs font-medium text-white/80">No saved stashes yet</p>
              <p className="mt-0.5 text-[11px] text-white/55">
                Stash open tabs into a snapshot while preserving Chrome Tab Group names &amp;
                colors.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {tabStashes.map((collection) => {
                const isExpanded = Boolean(expandedIds[collection.id]);
                const ungroupedTabs = collection.tabs.filter((t) => !t.groupId);

                return (
                  <li
                    key={collection.id}
                    className="glass-list-row rounded-2xl bg-black/14 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleExpanded(collection.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/65" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/65" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-white/95">
                            {collection.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-white/58">
                            <span>{formatStashTimestamp(collection.createdAt)}</span>
                            <span>·</span>
                            <span>
                              {collection.tabs.length}{' '}
                              {collection.tabs.length === 1 ? 'tab' : 'tabs'}
                            </span>
                            {collection.groups.map((grp) => {
                              const colors = CHROME_GROUP_COLOR_STYLE[grp.color];
                              return (
                                <span
                                  key={grp.id}
                                  className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.25 text-[9px] font-medium ${colors.bg} ${colors.text}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${colors.dot}`} />
                                  {grp.title || 'Group'}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={restoringId === collection.id}
                          onClick={() => void handleRestoreCollection(collection)}
                          title="Restore all tabs & Tab Groups"
                          className="glass-icon-btn flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-white/95 disabled:opacity-50"
                        >
                          <FolderOpen className="h-3 w-3" />
                          {restoringId === collection.id ? '...' : 'Open'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteTabStash(collection.id)}
                          aria-label={`Delete stash ${collection.name}`}
                          title="Delete stash"
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/55 transition hover:bg-red-500/25 hover:text-red-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-2 space-y-2 border-t border-white/[0.08] pt-2">
                        {collection.groups.map((group) => {
                          const groupTabs = collection.tabs.filter((t) => t.groupId === group.id);
                          if (groupTabs.length === 0) return null;
                          const colors = CHROME_GROUP_COLOR_STYLE[group.color];

                          return (
                            <div key={group.id} className="space-y-0.5">
                              <div className="flex items-center gap-1.5 px-2 pb-0.5">
                                <span className={`h-2 w-2 rounded-full ${colors.dot}`} />
                                <span
                                  className={`text-[10px] font-semibold uppercase tracking-wider ${colors.text}`}
                                >
                                  {group.title || 'Untitled Group'} ({groupTabs.length})
                                </span>
                              </div>
                              {groupTabs.map((tab) => renderTabRow(collection.id, tab))}
                            </div>
                          );
                        })}

                        {ungroupedTabs.length > 0 && (
                          <div className="space-y-0.5">
                            {collection.groups.length > 0 && (
                              <div className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/50">
                                Ungrouped ({ungroupedTabs.length})
                              </div>
                            )}
                            {ungroupedTabs.map((tab) => renderTabRow(collection.id, tab))}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </GlassSurface>
    </div>,
    document.body
  );
}
