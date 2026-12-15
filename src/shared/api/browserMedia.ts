import type { MediaControlAction, NowPlayingTrack } from '../types';

interface ExtractedTabMedia {
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  isPlaying: boolean;
  progressMs?: number;
  durationMs?: number;
  volumePercent?: number;
  hasMediaElement: boolean;
}

function isInspectableTabUrl(url?: string): boolean {
  if (!url) return false;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return false;
  if (
    url.startsWith('https://chromewebstore.google.com/') ||
    url.startsWith('https://chrome.google.com/webstore')
  ) {
    return false;
  }
  return true;
}

function getFriendlySiteName(url?: string): string {
  if (!url) return 'Browser';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'music.youtube.com') return 'YouTube Music';
    if (host.endsWith('youtube.com')) return 'YouTube';
    if (host === 'open.spotify.com') return 'Spotify Web';
    if (host.endsWith('soundcloud.com')) return 'SoundCloud';
    if (host.endsWith('music.apple.com')) return 'Apple Music';
    if (host.endsWith('tidal.com')) return 'TIDAL';
    if (host.endsWith('twitch.tv')) return 'Twitch';
    return host;
  } catch {
    return 'Browser';
  }
}

function cleanTabTitle(rawTitle: string | undefined, siteName: string): string {
  if (!rawTitle) return siteName;
  return rawTitle
    .replace(/^\(\d+\)\s*/, '')
    .replace(/\s*[-–|•]\s*(YouTube Music|YouTube|Spotify|SoundCloud|Apple Music|Twitch)\s*$/i, '')
    .trim() || siteName;
}

/**
 * Self-contained page function injected on-demand ONLY into the currently audible media tab.
 * Reads `navigator.mediaSession.metadata` and active `<video>`/`<audio>` playback progress.
 */
function extractTabMediaSnapshot(): ExtractedTabMedia {
  const mediaEls = Array.from(
    document.querySelectorAll<HTMLMediaElement>('video, audio')
  );

  let primary: HTMLMediaElement | null =
    mediaEls.find((el) => !el.paused && !el.ended && el.readyState >= 2) ??
    mediaEls.find((el) => Number.isFinite(el.duration) && el.duration > 0 && el.currentTime > 0) ??
    mediaEls.find((el) => Number.isFinite(el.duration) && el.duration > 0) ??
    null;

  if (!primary && mediaEls.length > 0) {
    primary = mediaEls[0];
  }

  const ms = navigator.mediaSession;
  const meta = ms?.metadata;

  let artworkUrl: string | undefined;
  if (meta?.artwork && meta.artwork.length > 0) {
    let bestScore = -1;
    for (const art of meta.artwork) {
      if (!art.src) continue;
      const sizeMatch = (art.sizes || '').match(/(\d+)x(\d+)/);
      const dim = sizeMatch ? Number.parseInt(sizeMatch[1], 10) : 128;
      // Prefer crisp artwork around 256-512px
      const score = dim <= 512 ? dim : 512 - Math.min(200, (dim - 512) / 10);
      if (score > bestScore) {
        bestScore = score;
        artworkUrl = art.src;
      }
    }
  }

  const hasValidDuration =
    primary !== null && Number.isFinite(primary.duration) && primary.duration > 0;
  const isPlaying =
    (primary !== null && !primary.paused && !primary.ended) ||
    ms?.playbackState === 'playing';

  return {
    title: meta?.title?.trim() || undefined,
    artist: meta?.artist?.trim() || undefined,
    album: meta?.album?.trim() || undefined,
    artworkUrl,
    isPlaying,
    progressMs:
      primary && Number.isFinite(primary.currentTime)
        ? Math.max(0, Math.round(primary.currentTime * 1000))
        : undefined,
    durationMs: hasValidDuration
      ? Math.max(0, Math.round(primary!.duration * 1000))
      : undefined,
    volumePercent: primary
      ? primary.muted
        ? 0
        : Math.max(0, Math.min(100, Math.round(primary.volume * 100)))
      : undefined,
    hasMediaElement: primary !== null || Boolean(meta?.title),
  };
}

/**
 * Self-contained page function for controlling media playback inside an active browser tab.
 * Note: Chrome's chrome.scripting.executeScript rejects `undefined` in `args`, so nullable
 * arguments are passed as `number | null`.
 */
function executeTabMediaControl(
  action: 'toggle' | 'next' | 'previous' | 'seek' | 'volume',
  positionMs: number | null,
  volumePercent: number | null
): boolean {
  const clickFirstVisible = (selectors: string[]): boolean => {
    for (const sel of selectors) {
      const btn = document.querySelector<HTMLElement>(sel);
      if (!btn || btn.hasAttribute('disabled')) continue;
      const style = window.getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      btn.click();
      return true;
    }
    return false;
  };

  const mediaEls = Array.from(document.querySelectorAll<HTMLMediaElement>('video, audio'));
  const primary =
    mediaEls.find((el) => !el.paused && !el.ended && el.readyState >= 2) ??
    document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
    mediaEls.find((el) => Number.isFinite(el.duration) && el.duration > 0) ??
    mediaEls[0] ??
    null;

  if (action === 'next') {
    const clicked = clickFirstVisible([
      '[data-testid="control-button-skip-forward"]',
      'ytmusic-player-bar .next-button',
      '.ytp-next-button',
      '.skipControl__next',
      '[aria-label="Next"]',
      '[aria-label="Next track"]',
    ]);
    if (clicked) return true;
    // Fallback for YouTube: navigate via href on .ytp-next-button if click was blocked
    const ytNext = document.querySelector<HTMLAnchorElement>('a.ytp-next-button');
    if (ytNext?.href) {
      window.location.href = ytNext.href;
      return true;
    }
    return false;
  }

  if (action === 'previous') {
    // If more than 3 seconds into a track/video and no dedicated visible previous button exists, restart it
    const clicked = clickFirstVisible([
      '[data-testid="control-button-skip-back"]',
      'ytmusic-player-bar .previous-button',
      '.ytp-prev-button',
      '.skipControl__previous',
      '[aria-label="Previous"]',
      '[aria-label="Previous track"]',
    ]);
    if (clicked) return true;
    if (primary && Number.isFinite(primary.currentTime) && primary.currentTime > 3) {
      primary.currentTime = 0;
      return true;
    }
    if (location.hostname.includes('youtube.com') && window.history.length > 1) {
      window.history.back();
      return true;
    }
    if (primary) {
      primary.currentTime = 0;
      return true;
    }
    return false;
  }

  if (action === 'seek' && primary && typeof positionMs === 'number') {
    if (Number.isFinite(primary.duration) && primary.duration > 0) {
      primary.currentTime = Math.max(0, Math.min(primary.duration, positionMs / 1000));
      return true;
    }
    return false;
  }

  if (action === 'volume' && primary && typeof volumePercent === 'number') {
    const clamped = Math.max(0, Math.min(100, volumePercent));
    primary.muted = clamped === 0;
    if (clamped > 0) {
      primary.volume = clamped / 100;
    }
    return true;
  }

  if (action === 'toggle') {
    const host = location.hostname.toLowerCase();
    // Prefer dedicated SPA play/pause button on Spotify Web & YouTube Music
    if (host === 'open.spotify.com' || host === 'music.youtube.com') {
      const clicked = clickFirstVisible([
        '[data-testid="control-button-playpause"]',
        'ytmusic-player-bar #play-pause-button',
      ]);
      if (clicked) return true;
    }

    if (primary) {
      if (primary.paused) {
        void primary.play();
      } else {
        primary.pause();
      }
      return true;
    }

    return clickFirstVisible([
      '.ytp-play-button',
      '[data-testid="control-button-playpause"]',
      'ytmusic-player-bar #play-pause-button',
      '.playControl',
    ]);
  }

  return false;
}

async function inspectTabForMedia(tab: chrome.tabs.Tab): Promise<NowPlayingTrack | null> {
  if (!tab.id || !isInspectableTabUrl(tab.url)) return null;
  const siteName = getFriendlySiteName(tab.url);

  let snapshot: ExtractedTabMedia | null = null;
  if (chrome.scripting?.executeScript) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractTabMediaSnapshot,
      });
      snapshot = (results?.[0]?.result as ExtractedTabMedia | undefined) ?? null;
    } catch {
      // Tab may block scripting; fall back to tab metadata when audible
    }
  }

  if (!snapshot && !tab.audible) {
    return null;
  }
  if (snapshot && !snapshot.hasMediaElement && !tab.audible) {
    return null;
  }

  const title = snapshot?.title || cleanTabTitle(tab.title, siteName);
  const artist = snapshot?.artist || siteName;

  return {
    source: 'browser',
    isPlaying: snapshot?.hasMediaElement ? snapshot.isPlaying : Boolean(tab.audible),
    title,
    artist,
    album: snapshot?.album,
    artworkUrl: snapshot?.artworkUrl || tab.favIconUrl || undefined,
    progressMs: snapshot?.progressMs,
    durationMs: snapshot?.durationMs,
    volumePercent: snapshot?.volumePercent,
    supportsVolume: typeof snapshot?.volumePercent === 'number',
    updatedAt: Date.now(),
    canControl: true,
    tabId: tab.id,
    tabFaviconUrl: tab.favIconUrl || undefined,
    siteName,
  };
}

export async function detectBrowserNowPlaying(
  lastMediaTabId: number | null
): Promise<NowPlayingTrack | null> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) return null;

  const audibleTabs = (await chrome.tabs.query({ audible: true })).filter(
    (t) => t.id !== undefined && isInspectableTabUrl(t.url) && !t.mutedInfo?.muted
  );

  // Prefer the previously tracked tab if it is still audible, otherwise first audible tab
  const preferredAudible =
    (lastMediaTabId !== null ? audibleTabs.find((t) => t.id === lastMediaTabId) : undefined) ??
    audibleTabs[0];

  if (preferredAudible) {
    return inspectTabForMedia(preferredAudible);
  }

  // Keep showing a recently paused browser media tab while it remains open
  if (lastMediaTabId !== null) {
    try {
      const prevTab = await chrome.tabs.get(lastMediaTabId);
      if (prevTab && isInspectableTabUrl(prevTab.url)) {
        return inspectTabForMedia(prevTab);
      }
    } catch {
      // Tab was closed
    }
  }

  return null;
}

export async function controlBrowserMedia(
  tabId: number,
  action: MediaControlAction,
  options?: { positionMs?: number; volumePercent?: number }
): Promise<boolean> {
  if (typeof chrome === 'undefined') return false;

  if (action === 'focusTab') {
    try {
      const tab = await chrome.tabs.update(tabId, { active: true });
      if (tab?.windowId !== undefined && chrome.windows?.update) {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
      return true;
    } catch {
      return false;
    }
  }

  if (!chrome.scripting?.executeScript) return false;
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: executeTabMediaControl,
      args: [action, options?.positionMs ?? null, options?.volumePercent ?? null],
    });
    return Boolean(results?.[0]?.result);
  } catch {
    return false;
  }
}
