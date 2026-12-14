import type {
  ChromeTabGroupColor,
  StashedTab,
  StashedTabGroup,
  TabStashCollection,
} from './types';

export const VALID_GROUP_COLORS = new Set<ChromeTabGroupColor>([
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
]);

export const CHROME_GROUP_COLOR_STYLE: Record<
  ChromeTabGroupColor,
  { dot: string; bg: string; text: string }
> = {
  grey: { dot: 'bg-slate-300', bg: 'bg-slate-400/20', text: 'text-slate-100' },
  blue: { dot: 'bg-sky-400', bg: 'bg-sky-400/20', text: 'text-sky-100' },
  red: { dot: 'bg-rose-400', bg: 'bg-rose-400/20', text: 'text-rose-100' },
  yellow: { dot: 'bg-amber-300', bg: 'bg-amber-300/20', text: 'text-amber-100' },
  green: { dot: 'bg-emerald-400', bg: 'bg-emerald-400/20', text: 'text-emerald-100' },
  pink: { dot: 'bg-pink-400', bg: 'bg-pink-400/20', text: 'text-pink-100' },
  purple: { dot: 'bg-violet-400', bg: 'bg-violet-400/20', text: 'text-violet-100' },
  cyan: { dot: 'bg-cyan-300', bg: 'bg-cyan-300/20', text: 'text-cyan-100' },
  orange: { dot: 'bg-orange-400', bg: 'bg-orange-400/20', text: 'text-orange-100' },
};

const SKIPPED_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'chrome-search://',
  'edge://',
  'about:',
  'devtools://',
  'view-source:',
  'javascript:',
  'data:',
];

export function isStashableUrl(url: string | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (SKIPPED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }
  return lower.startsWith('http://') || lower.startsWith('https://');
}

function getEffectiveTabUrl(tab: chrome.tabs.Tab): string | undefined {
  return tab.url || tab.pendingUrl;
}

export function sanitizeGroupColor(color: unknown): ChromeTabGroupColor {
  if (typeof color === 'string' && VALID_GROUP_COLORS.has(color as ChromeTabGroupColor)) {
    return color as ChromeTabGroupColor;
  }
  return 'grey';
}

export function formatDefaultStashName(tabCount: number, now = new Date()): string {
  const datePart = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const timePart = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} · ${timePart} (${tabCount} ${tabCount === 1 ? 'tab' : 'tabs'})`;
}

export function mergeTabStashes(raw: unknown): TabStashCollection[] {
  if (!Array.isArray(raw)) return [];
  const result: TabStashCollection[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const col = item as Partial<TabStashCollection>;
    if (typeof col.id !== 'string' || !col.id || !Array.isArray(col.tabs)) continue;

    const groups: StashedTabGroup[] = Array.isArray(col.groups)
      ? col.groups
          .filter(
            (g): g is StashedTabGroup =>
              Boolean(g && typeof g.id === 'string' && g.id && typeof g.title === 'string')
          )
          .map((g) => ({
            id: g.id,
            title: g.title,
            color: sanitizeGroupColor(g.color),
            collapsed: Boolean(g.collapsed),
          }))
      : [];
    const groupIds = new Set(groups.map((g) => g.id));

    const tabs: StashedTab[] = col.tabs
      .filter(
        (t): t is StashedTab =>
          Boolean(t && typeof t.id === 'string' && typeof t.url === 'string' && isStashableUrl(t.url))
      )
      .map((t) => ({
        id: t.id,
        title: typeof t.title === 'string' && t.title.trim() ? t.title.trim() : t.url,
        url: t.url,
        favIconUrl: typeof t.favIconUrl === 'string' && t.favIconUrl ? t.favIconUrl : undefined,
        pinned: Boolean(t.pinned),
        groupId: typeof t.groupId === 'string' && groupIds.has(t.groupId) ? t.groupId : null,
      }));

    if (tabs.length === 0) continue;

    result.push({
      id: col.id,
      name:
        typeof col.name === 'string' && col.name.trim()
          ? col.name.trim().slice(0, 80)
          : formatDefaultStashName(tabs.length, new Date(col.createdAt || Date.now())),
      createdAt:
        typeof col.createdAt === 'number' && Number.isFinite(col.createdAt)
          ? col.createdAt
          : Date.now(),
      groups,
      tabs,
    });
  }
  return result;
}

export interface StashPreview {
  stashableCount: number;
  pinnedSkippedCount: number;
  groupCount: number;
}

export async function inspectCurrentWindowTabs(skipPinned: boolean): Promise<StashPreview> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
    return { stashableCount: 0, pinnedSkippedCount: 0, groupCount: 0 };
  }

  const [tabs, currentTab] = await Promise.all([
    chrome.tabs.query({ currentWindow: true }),
    chrome.tabs.getCurrent().catch(() => undefined),
  ]);

  const currentTabId = currentTab?.id;
  const noGroupId = chrome.tabGroups?.TAB_GROUP_ID_NONE ?? -1;
  const groupIds = new Set<number>();
  let stashableCount = 0;
  let pinnedSkippedCount = 0;

  for (const tab of tabs) {
    if (tab.id === undefined || tab.id === currentTabId) continue;
    if (!isStashableUrl(getEffectiveTabUrl(tab))) continue;
    if (skipPinned && tab.pinned) {
      pinnedSkippedCount++;
      continue;
    }
    stashableCount++;
    if (typeof tab.groupId === 'number' && tab.groupId !== noGroupId) {
      groupIds.add(tab.groupId);
    }
  }

  return {
    stashableCount,
    pinnedSkippedCount,
    groupCount: groupIds.size,
  };
}

export interface StashExecutionResult {
  ok: boolean;
  collection?: TabStashCollection;
  closedCount?: number;
  error?: string;
}

/**
 * Stashes open tabs from the current window, preserving Chrome Tab Groups.
 * SAFETY INVARIANT: `persistCollection` (which awaits `chrome.storage.local.set`)
 * MUST resolve completely before `chrome.tabs.remove` is ever called.
 */
export async function stashCurrentWindowTabs(options: {
  customName?: string;
  skipPinned: boolean;
  persistCollection: (collection: TabStashCollection) => Promise<void>;
}): Promise<StashExecutionResult> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
    return { ok: false, error: 'Chrome Tabs API is unavailable.' };
  }

  const [tabs, currentTab] = await Promise.all([
    chrome.tabs.query({ currentWindow: true }),
    chrome.tabs.getCurrent().catch(() => undefined),
  ]);

  const currentTabId = currentTab?.id;
  const sortedTabs = [...tabs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const stashableTabs = sortedTabs.filter((tab) => {
    if (tab.id === undefined || tab.id === currentTabId) return false;
    if (!isStashableUrl(getEffectiveTabUrl(tab))) return false;
    if (options.skipPinned && tab.pinned) return false;
    return true;
  });

  if (stashableTabs.length === 0) {
    return { ok: false, error: 'No stashable web tabs are open in this window.' };
  }

  const noGroupId = chrome.tabGroups?.TAB_GROUP_ID_NONE ?? -1;
  const chromeGroupById = new Map<number, chrome.tabGroups.TabGroup>();
  if (chrome.tabGroups?.query) {
    try {
      const windowId = stashableTabs[0]?.windowId;
      const groups = await chrome.tabGroups.query(
        typeof windowId === 'number' ? { windowId } : {}
      );
      for (const group of groups) {
        chromeGroupById.set(group.id, group);
      }
    } catch (err) {
      console.warn('[TabStash] Failed to query tabGroups, proceeding without group metadata:', err);
    }
  }

  const chromeToLocalGroupId = new Map<number, string>();
  const stashedGroups: StashedTabGroup[] = [];
  const stashedTabs: StashedTab[] = [];
  const tabIdsToClose: number[] = [];

  for (const tab of stashableTabs) {
    const effectiveUrl = getEffectiveTabUrl(tab);
    if (tab.id === undefined || !isStashableUrl(effectiveUrl)) continue;
    let localGroupId: string | null = null;

    if (typeof tab.groupId === 'number' && tab.groupId !== noGroupId && !tab.pinned) {
      localGroupId = chromeToLocalGroupId.get(tab.groupId) ?? null;
      if (!localGroupId) {
        const meta = chromeGroupById.get(tab.groupId);
        localGroupId = `grp-${crypto.randomUUID()}`;
        chromeToLocalGroupId.set(tab.groupId, localGroupId);
        stashedGroups.push({
          id: localGroupId,
          title: meta?.title ?? '',
          color: sanitizeGroupColor(meta?.color),
          collapsed: Boolean(meta?.collapsed),
        });
      }
    }

    stashedTabs.push({
      id: `tab-${crypto.randomUUID()}`,
      title: (tab.title || effectiveUrl).trim().slice(0, 140),
      url: effectiveUrl,
      favIconUrl: tab.favIconUrl && tab.favIconUrl.startsWith('http') ? tab.favIconUrl : undefined,
      pinned: Boolean(tab.pinned),
      groupId: localGroupId,
    });
    tabIdsToClose.push(tab.id);
  }

  const trimmedCustom = options.customName?.trim().slice(0, 80);
  const collection: TabStashCollection = {
    id: `stash-${crypto.randomUUID()}`,
    name: trimmedCustom || formatDefaultStashName(stashedTabs.length),
    createdAt: Date.now(),
    groups: stashedGroups,
    tabs: stashedTabs,
  };

  // CRITICAL DATA SAFETY: persist to chrome.storage.local FIRST and await completion.
  try {
    await options.persistCollection(collection);
  } catch (err) {
    return {
      ok: false,
      error: `Failed to save stash safely; no tabs were closed. (${err instanceof Error ? err.message : String(err)})`,
    };
  }

  // Only close tabs AFTER storage write has succeeded.
  let closedCount = 0;
  try {
    await chrome.tabs.remove(tabIdsToClose);
    closedCount = tabIdsToClose.length;
  } catch {
    // Some tabs may have been manually closed mid-operation; try remaining individually
    for (const id of tabIdsToClose) {
      try {
        await chrome.tabs.remove(id);
        closedCount++;
      } catch {
        // Ignore already-closed tab
      }
    }
  }

  return { ok: true, collection, closedCount };
}

export async function restoreTabStashCollection(
  collection: TabStashCollection
): Promise<{ ok: boolean; openedCount: number; error?: string }> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.create) {
    return { ok: false, openedCount: 0, error: 'Chrome Tabs API is unavailable.' };
  }

  // Pin all restored tabs & Tab Groups to the originating window so focus changes mid-restore cannot split groups
  let targetWindowId: number | undefined;
  try {
    const currentTab = await chrome.tabs.getCurrent?.();
    if (typeof currentTab?.windowId === 'number') {
      targetWindowId = currentTab.windowId;
    }
  } catch {
    // Fallback to browser default current window
  }

  const groupTabIds = new Map<string, number[]>();
  let openedCount = 0;

  for (const tab of collection.tabs) {
    if (!isStashableUrl(tab.url)) continue;
    try {
      const created = await chrome.tabs.create({
        ...(targetWindowId !== undefined ? { windowId: targetWindowId } : {}),
        url: tab.url,
        pinned: tab.pinned,
        active: false,
      });
      if (created.id !== undefined) {
        openedCount++;
        if (tab.groupId && !tab.pinned) {
          const list = groupTabIds.get(tab.groupId) ?? [];
          list.push(created.id);
          groupTabIds.set(tab.groupId, list);
        }
      }
    } catch (err) {
      console.warn('[TabStash] Could not restore tab:', tab.url, err);
    }
  }

  // Recreate Chrome Tab Groups with preserved titles, colors, and collapsed state
  if (chrome.tabs.group && chrome.tabGroups?.update) {
    for (const group of collection.groups) {
      const tabIds = groupTabIds.get(group.id);
      if (!tabIds || tabIds.length === 0) continue;
      try {
        const chromeGroupId = await chrome.tabs.group({
          ...(targetWindowId !== undefined ? { createProperties: { windowId: targetWindowId } } : {}),
          tabIds: tabIds as [number, ...number[]],
        });
        await chrome.tabGroups.update(chromeGroupId, {
          title: group.title,
          color: group.color,
          collapsed: group.collapsed,
        });
      } catch (err) {
        console.warn('[TabStash] Failed to restore tab group:', group.title, err);
      }
    }
  }

  return { ok: true, openedCount };
}

export async function restoreSingleStashedTab(tab: StashedTab): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.create || !isStashableUrl(tab.url)) {
    return false;
  }
  try {
    await chrome.tabs.create({ url: tab.url, active: true });
    return true;
  } catch {
    return false;
  }
}
