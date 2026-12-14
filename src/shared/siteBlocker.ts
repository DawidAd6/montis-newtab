import type { BlockedDomainItem, PersistedAppState, SiteBlockerState } from './types';

export const SITE_BLOCKER_RULE_ID_BASE = 1000;
export const SITE_BLOCKER_RULE_ID_MAX = 1999;
export const SNOOZE_DURATION_MINUTES = 5;
export const SNOOZE_DURATION_MS = SNOOZE_DURATION_MINUTES * 60 * 1000;

export const SUGGESTED_BLOCK_DOMAINS = [
  'youtube.com',
  'x.com',
  'reddit.com',
  'instagram.com',
  'facebook.com',
  'tiktok.com',
  'twitch.tv',
  'netflix.com',
] as const;

export const DEFAULT_SITE_BLOCKER_STATE: SiteBlockerState = {
  alwaysOn: false,
  autoBlockOnFocus: true,
  domains: [],
  snoozedUntil: {},
};

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Normalizes user-entered domains or URLs (e.g. "https://www.Reddit.com/r/all" -> "reddit.com")
 * for deterministic `||domain^` declarativeNetRequest rules.
 */
export function normalizeDomain(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim().toLowerCase();
  if (!value) return null;

  // Reject internal / non-web schemes explicitly
  if (/^(?:chrome|chrome-extension|edge|about|file|javascript|data|mailto|tel):/i.test(value)) {
    return null;
  }

  // Strip wildcard prefixes if user typed "*.example.com" or "||example.com^"
  value = value.replace(/^\|\|/, '').replace(/\^$/, '').replace(/^\*\./, '');

  let hostname = value;
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    hostname = parsed.hostname.toLowerCase();
  } catch {
    return null;
  }

  // Remove trailing dot & leading "www." so blocking "reddit.com" covers root + www + subdomains
  hostname = hostname.replace(/\.$/, '').replace(/^www\./, '');

  if (!hostname || hostname.length > 253) return null;
  if (hostname === 'localhost' || !hostname.includes('.')) return null;
  // Reject IPv4/IPv6 literals to keep domain filter clean
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')) return null;

  const labels = hostname.split('.');
  if (labels.length < 2) return null;
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || !/^(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/.test(tld)) return null;
  if (!labels.every((label) => DOMAIN_LABEL_RE.test(label))) return null;

  return hostname;
}

export function mergeSiteBlockerState(
  raw: Partial<SiteBlockerState> | undefined
): SiteBlockerState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SITE_BLOCKER_STATE, domains: [], snoozedUntil: {} };
  }

  const seen = new Set<string>();
  const domains: BlockedDomainItem[] = [];
  if (Array.isArray(raw.domains)) {
    for (const item of raw.domains) {
      if (!item || typeof item !== 'object') continue;
      const cleanDomain = normalizeDomain(item.domain);
      if (!cleanDomain || seen.has(cleanDomain)) continue;
      seen.add(cleanDomain);
      domains.push({
        id: typeof item.id === 'string' && item.id ? item.id : `block-${cleanDomain}`,
        domain: cleanDomain,
        enabled: item.enabled !== false,
        addedAt: typeof item.addedAt === 'number' && Number.isFinite(item.addedAt) ? item.addedAt : Date.now(),
      });
    }
  }

  const snoozedUntil: Record<string, number> = {};
  if (raw.snoozedUntil && typeof raw.snoozedUntil === 'object') {
    for (const [key, ts] of Object.entries(raw.snoozedUntil)) {
      const cleanDomain = normalizeDomain(key);
      if (cleanDomain && typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
        snoozedUntil[cleanDomain] = ts;
      }
    }
  }

  return {
    alwaysOn: Boolean(raw.alwaysOn),
    autoBlockOnFocus:
      typeof raw.autoBlockOnFocus === 'boolean'
        ? raw.autoBlockOnFocus
        : DEFAULT_SITE_BLOCKER_STATE.autoBlockOnFocus,
    domains,
    snoozedUntil,
  };
}

export type SiteBlockerReason = 'alwaysOn' | 'focusMode' | 'pomodoro' | 'inactive';

export interface SiteBlockerStatus {
  active: boolean;
  reason: SiteBlockerReason;
  activeDomains: string[];
  snoozedDomains: Array<{ domain: string; until: number }>;
}

export function getSiteBlockerStatus(
  state: Pick<PersistedAppState, 'settings' | 'pomodoro' | 'siteBlocker'>,
  now = Date.now()
): SiteBlockerStatus {
  const { siteBlocker, settings, pomodoro } = state;
  const isPomodoroFocusRunning = pomodoro.status === 'running' && pomodoro.phase === 'work';
  const isPomodoroBreakRunning = pomodoro.status === 'running' && pomodoro.phase !== 'work';

  let reason: SiteBlockerReason = 'inactive';
  if (siteBlocker.alwaysOn) {
    reason = 'alwaysOn';
  } else if (siteBlocker.autoBlockOnFocus && !isPomodoroBreakRunning) {
    if (isPomodoroFocusRunning) {
      reason = 'pomodoro';
    } else if (settings.focusMode) {
      reason = 'focusMode';
    }
  }

  const active = reason !== 'inactive';
  const enabledDomains = siteBlocker.domains.filter((d) => d.enabled).map((d) => d.domain);

  const snoozedDomains: Array<{ domain: string; until: number }> = [];
  const activeDomains: string[] = [];

  for (const domain of enabledDomains) {
    const snoozeExpiry = siteBlocker.snoozedUntil[domain];
    if (typeof snoozeExpiry === 'number' && snoozeExpiry > now) {
      snoozedDomains.push({ domain, until: snoozeExpiry });
    } else if (active) {
      activeDomains.push(domain);
    }
  }

  return {
    active,
    reason,
    activeDomains,
    snoozedDomains,
  };
}

export function getSiteBlockerReasonLabel(reason: SiteBlockerReason): string {
  switch (reason) {
    case 'alwaysOn':
      return 'Always On';
    case 'pomodoro':
      return 'Pomodoro Focus';
    case 'focusMode':
      return 'Focus Mode';
    default:
      return 'Standby';
  }
}

export function buildDnrRulesForDomains(
  domains: string[]
): chrome.declarativeNetRequest.Rule[] {
  const maxRules = SITE_BLOCKER_RULE_ID_MAX - SITE_BLOCKER_RULE_ID_BASE + 1;
  const uniqueDomains = Array.from(new Set(domains)).slice(0, maxRules);

  return uniqueDomains.map((domain, index) => ({
    id: SITE_BLOCKER_RULE_ID_BASE + index,
    priority: 1,
    action: {
      type: 'redirect' as chrome.declarativeNetRequest.RuleActionType,
      redirect: {
        extensionPath: `/blocked.html?domain=${encodeURIComponent(domain)}`,
      },
    },
    condition: {
      urlFilter: `||${domain}^`,
      resourceTypes: ['main_frame' as chrome.declarativeNetRequest.ResourceType],
    },
  }));
}
