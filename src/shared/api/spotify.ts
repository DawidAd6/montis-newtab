import type {
  MediaControlAction,
  NowPlayingTrack,
  SpotifyConnectionStatus,
} from '../types';

export const SPOTIFY_AUTH_STORAGE_KEY = 'montis_spotify_auth_v1';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
const SPOTIFY_SCOPES = [
  'user-read-playback-state',
  'user-read-currently-playing',
  'user-modify-playback-state',
].join(' ');

interface StoredSpotifyAuth {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  displayName?: string;
  product?: string;
}

interface SpotifyTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface SpotifyProfileResponse {
  display_name?: string;
  product?: string;
}

interface SpotifyImage {
  url: string;
  width?: number | null;
  height?: number | null;
}

interface SpotifyPlayerResponse {
  is_playing?: boolean;
  progress_ms?: number | null;
  device?: {
    name?: string;
    type?: string;
    volume_percent?: number | null;
    supports_volume?: boolean;
  } | null;
  item?: {
    type?: 'track' | 'episode';
    name?: string;
    duration_ms?: number;
    external_urls?: { spotify?: string };
    artists?: Array<{ name?: string }>;
    album?: {
      name?: string;
      images?: SpotifyImage[];
    };
    show?: {
      name?: string;
      images?: SpotifyImage[];
    };
    images?: SpotifyImage[];
  } | null;
}

let refreshInFlight: Promise<StoredSpotifyAuth | null> | null = null;
let rateLimitedUntil = 0;

export function getSpotifyRedirectUrl(): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL) {
      return chrome.identity.getRedirectURL();
    }
  } catch {
    // Non-extension preview fallback
  }
  return '';
}

function generateRandomString(length: number): string {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += charset[bytes[i] % charset.length];
  }
  return out;
}

async function generatePkceChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function readSpotifyAuth(): Promise<StoredSpotifyAuth | null> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return null;
  const result = await chrome.storage.local.get(SPOTIFY_AUTH_STORAGE_KEY);
  const raw = result[SPOTIFY_AUTH_STORAGE_KEY] as Partial<StoredSpotifyAuth> | undefined;
  if (
    !raw ||
    typeof raw.clientId !== 'string' ||
    !raw.clientId ||
    typeof raw.accessToken !== 'string' ||
    !raw.accessToken ||
    typeof raw.refreshToken !== 'string' ||
    !raw.refreshToken ||
    typeof raw.expiresAt !== 'number'
  ) {
    return null;
  }
  return {
    clientId: raw.clientId,
    accessToken: raw.accessToken,
    refreshToken: raw.refreshToken,
    expiresAt: raw.expiresAt,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : undefined,
    product: typeof raw.product === 'string' ? raw.product : undefined,
  };
}

async function writeSpotifyAuth(auth: StoredSpotifyAuth): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  await chrome.storage.local.set({ [SPOTIFY_AUTH_STORAGE_KEY]: auth });
}

export async function disconnectSpotify(): Promise<void> {
  rateLimitedUntil = 0;
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  await chrome.storage.local.remove(SPOTIFY_AUTH_STORAGE_KEY);
}

export async function getSpotifyConnectionStatus(): Promise<SpotifyConnectionStatus> {
  const auth = await readSpotifyAuth();
  if (!auth) {
    return { connected: false };
  }
  return {
    connected: true,
    displayName: auth.displayName,
    product: auth.product,
  };
}

/**
 * Authenticates with Spotify using OAuth 2.0 PKCE via chrome.identity.launchWebAuthFlow.
 * Requires only the user's Spotify Client ID — zero Client Secret, zero backend server.
 */
export async function connectSpotifyWithPkce(rawClientId: string): Promise<SpotifyConnectionStatus> {
  const clientId = rawClientId.trim();
  if (!clientId) {
    throw new Error('Enter your Spotify Client ID first.');
  }
  if (typeof chrome === 'undefined' || !chrome.identity?.launchWebAuthFlow) {
    throw new Error('Spotify Connect requires running inside Chrome as an extension.');
  }

  const redirectUri = chrome.identity.getRedirectURL();
  const codeVerifier = generateRandomString(64);
  const codeChallenge = await generatePkceChallenge(codeVerifier);
  const expectedState = generateRandomString(24);

  const authUrl = new URL(SPOTIFY_AUTHORIZE_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('scope', SPOTIFY_SCOPES);
  authUrl.searchParams.set('state', expectedState);

  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true,
  });

  if (!responseUrl) {
    throw new Error('Spotify sign-in was cancelled.');
  }

  const parsed = new URL(responseUrl);
  const errorParam = parsed.searchParams.get('error');
  if (errorParam) {
    throw new Error(
      errorParam === 'access_denied'
        ? 'Spotify authorization was denied.'
        : `Spotify authorization error: ${errorParam}`
    );
  }

  const returnedState = parsed.searchParams.get('state');
  const code = parsed.searchParams.get('code');
  if (!code || returnedState !== expectedState) {
    throw new Error('Invalid OAuth response from Spotify. Check your Redirect URI.');
  }

  const tokenRes = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });

  const tokenData = (await tokenRes.json()) as SpotifyTokenResponse;
  if (!tokenRes.ok || !tokenData.access_token || !tokenData.refresh_token) {
    throw new Error(
      tokenData.error_description ||
        tokenData.error ||
        `Spotify token exchange failed (HTTP ${tokenRes.status}).`
    );
  }

  const expiresInSec = typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
  let displayName: string | undefined;
  let product: string | undefined;

  // Best-effort profile lookup for friendly connected status badge
  try {
    const meRes = await fetch(`${SPOTIFY_API_BASE}/me`, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: 'no-store',
    });
    if (meRes.ok) {
      const me = (await meRes.json()) as SpotifyProfileResponse;
      displayName = me.display_name?.trim() || undefined;
      product = me.product?.trim() || undefined;
    }
  } catch {
    // Non-critical
  }

  const stored: StoredSpotifyAuth = {
    clientId,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: Date.now() + expiresInSec * 1000,
    displayName,
    product,
  };
  await writeSpotifyAuth(stored);
  rateLimitedUntil = 0;

  return {
    connected: true,
    displayName: stored.displayName,
    product: stored.product,
  };
}

async function refreshSpotifyAuth(current: StoredSpotifyAuth): Promise<StoredSpotifyAuth | null> {
  if (refreshInFlight) return refreshInFlight;

  const task = (async (): Promise<StoredSpotifyAuth | null> => {
    const res = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: current.clientId,
        grant_type: 'refresh_token',
        refresh_token: current.refreshToken,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as SpotifyTokenResponse;
    if (!res.ok || !data.access_token) {
      if (data.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
        await disconnectSpotify();
      }
      return null;
    }

    const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
    const next: StoredSpotifyAuth = {
      ...current,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || current.refreshToken,
      expiresAt: Date.now() + expiresInSec * 1000,
    };
    await writeSpotifyAuth(next);
    return next;
  })().finally(() => {
    refreshInFlight = null;
  });

  refreshInFlight = task;
  return task;
}

async function getValidSpotifyAuth(forceRefresh = false): Promise<StoredSpotifyAuth | null> {
  const current = await readSpotifyAuth();
  if (!current) return null;
  if (!forceRefresh && Date.now() < current.expiresAt - 60_000) {
    return current;
  }
  return refreshSpotifyAuth(current);
}

function pickBestArtwork(images?: SpotifyImage[]): string | undefined {
  if (!images || images.length === 0) return undefined;
  // Prefer crisp ~300px cover art (fast & sharp on 56px Retina)
  const medium = images.find((img) => {
    const w = img.width ?? 0;
    return w >= 200 && w <= 400;
  });
  return (medium ?? images[0])?.url;
}

function applyRateLimitBackoff(res: Response): void {
  const retryAfterRaw = res.headers.get('Retry-After');
  const retrySec = retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : 30;
  const safeSec = Number.isFinite(retrySec) && retrySec > 0 ? Math.min(retrySec, 300) : 30;
  rateLimitedUntil = Date.now() + safeSec * 1000;
}

export async function fetchSpotifyNowPlaying(): Promise<NowPlayingTrack | null> {
  if (Date.now() < rateLimitedUntil) {
    return null;
  }

  let auth = await getValidSpotifyAuth(false);
  if (!auth) return null;

  const requestPlayer = (token: string) =>
    fetch(`${SPOTIFY_API_BASE}/me/player?additional_types=track,episode`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });

  let res = await requestPlayer(auth.accessToken);
  if (res.status === 401) {
    auth = await getValidSpotifyAuth(true);
    if (!auth) return null;
    res = await requestPlayer(auth.accessToken);
  }

  if (res.status === 204) {
    return null;
  }
  if (res.status === 429) {
    applyRateLimitBackoff(res);
    return null;
  }
  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as SpotifyPlayerResponse;
  const item = data.item;
  if (!item?.name) return null;

  const isEpisode = item.type === 'episode';
  const artist = isEpisode
    ? item.show?.name?.trim() || 'Podcast'
    : (item.artists ?? [])
        .map((a) => a.name?.trim())
        .filter(Boolean)
        .join(', ') || 'Spotify';

  const artworkUrl = isEpisode
    ? pickBestArtwork(item.images?.length ? item.images : item.show?.images)
    : pickBestArtwork(item.album?.images);

  return {
    source: 'spotify',
    isPlaying: Boolean(data.is_playing),
    title: item.name.trim(),
    artist,
    album: isEpisode ? item.show?.name?.trim() : item.album?.name?.trim(),
    artworkUrl,
    progressMs: typeof data.progress_ms === 'number' ? Math.max(0, data.progress_ms) : undefined,
    durationMs: typeof item.duration_ms === 'number' ? Math.max(0, item.duration_ms) : undefined,
    volumePercent:
      typeof data.device?.volume_percent === 'number'
        ? Math.max(0, Math.min(100, Math.round(data.device.volume_percent)))
        : undefined,
    supportsVolume:
      auth.product !== 'free' &&
      (data.device?.supports_volume ?? typeof data.device?.volume_percent === 'number'),
    updatedAt: Date.now(),
    canControl: auth.product !== 'free',
    deviceName: data.device?.name?.trim() || undefined,
    trackUrl: item.external_urls?.spotify,
  };
}

export async function controlSpotifyPlayback(
  action: MediaControlAction,
  options?: { isCurrentlyPlaying?: boolean; positionMs?: number; volumePercent?: number }
): Promise<void> {
  if (action === 'focusTab') return;

  let auth = await getValidSpotifyAuth(false);
  if (!auth) {
    throw new Error('Spotify is not connected.');
  }

  let endpoint = '';
  let method: 'PUT' | 'POST' = 'PUT';

  if (action === 'toggle') {
    endpoint = options?.isCurrentlyPlaying ? '/me/player/pause' : '/me/player/play';
    method = 'PUT';
  } else if (action === 'next') {
    endpoint = '/me/player/next';
    method = 'POST';
  } else if (action === 'previous') {
    endpoint = '/me/player/previous';
    method = 'POST';
  } else if (action === 'seek') {
    const pos = Math.max(0, Math.round(options?.positionMs ?? 0));
    endpoint = `/me/player/seek?position_ms=${pos}`;
    method = 'PUT';
  } else if (action === 'volume') {
    const vol = Math.max(0, Math.min(100, Math.round(options?.volumePercent ?? 50)));
    endpoint = `/me/player/volume?volume_percent=${vol}`;
    method = 'PUT';
  } else {
    return;
  }

  const run = (token: string) =>
    fetch(`${SPOTIFY_API_BASE}${endpoint}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });

  let res = await run(auth.accessToken);
  if (res.status === 401) {
    auth = await getValidSpotifyAuth(true);
    if (!auth) throw new Error('Spotify session expired. Reconnect in Settings.');
    res = await run(auth.accessToken);
  }

  if (res.status === 429) {
    applyRateLimitBackoff(res);
    throw new Error('Spotify rate limit reached. Try again in a moment.');
  }
  if (res.status === 403) {
    throw new Error('Playback controls require Spotify Premium.');
  }
  if (res.status === 404) {
    throw new Error('No active Spotify device found. Start playing in Spotify first.');
  }
  if (!res.ok && res.status !== 204) {
    throw new Error(`Spotify playback error (HTTP ${res.status}).`);
  }
}
