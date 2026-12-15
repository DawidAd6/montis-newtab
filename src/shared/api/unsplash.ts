import { DEFAULT_PALETTE } from '../color';
import type { WallpaperItem } from '../types';

interface UnsplashPhotoRecord {
  id: string;
  width?: number;
  height?: number;
  description?: string | null;
  alt_description?: string | null;
  urls?: {
    raw?: string;
    regular?: string;
    full?: string;
  };
  user?: {
    name?: string;
    username?: string;
  };
  location?: {
    name?: string | null;
    city?: string | null;
    country?: string | null;
  };
}

function buildUnsplashLocation(photo: UnsplashPhotoRecord): string {
  const loc = photo.location;
  if (loc?.name?.trim()) return loc.name.trim();
  const cityCountry = [loc?.city?.trim(), loc?.country?.trim()].filter(Boolean).join(', ');
  if (cityCountry) return cityCountry;
  if (photo.user?.name?.trim()) return `Photo by ${photo.user.name.trim()}`;
  return 'Unsplash';
}

function buildUnsplashImageUrl(photo: UnsplashPhotoRecord): string {
  if (photo.urls?.raw) {
    const sep = photo.urls.raw.includes('?') ? '&' : '?';
    return `${photo.urls.raw}${sep}w=3840&q=88&fit=max&fm=webp`;
  }
  return photo.urls?.regular || photo.urls?.full || '';
}

const MIN_WIDESCREEN_RATIO = 1.3;
const MAX_UNSPLASH_BATCH = 6;

function getPhotoAspectRatio(photo: UnsplashPhotoRecord): number | null {
  if (
    typeof photo.width === 'number' &&
    typeof photo.height === 'number' &&
    photo.width > 0 &&
    photo.height > 0
  ) {
    return photo.width / photo.height;
  }
  return null;
}

/**
 * Builds query parameters for Unsplash `/photos/random`.
 * Accepts either a free-text topic query (e.g. "minimalist landscape") OR an Unsplash
 * collection ID / comma-separated IDs / collection URL (e.g. "1053828" or
 * "https://unsplash.com/collections/1053828/minimal"), routing collections to `collections`
 * instead of `query` as required by Unsplash API v1.
 */
export function buildUnsplashRandomParams(rawQuery: string): URLSearchParams {
  const cleanQuery = rawQuery.trim() || 'minimalist landscape';
  const params = new URLSearchParams({
    count: '10',
    orientation: 'landscape',
    content_filter: 'high',
  });

  const urlMatch = cleanQuery.match(/unsplash\.com\/collections\/([^/?#]+)/i);
  if (urlMatch?.[1]) {
    params.set('collections', urlMatch[1]);
    return params;
  }

  const prefixedMatch = cleanQuery.match(/^collections?:\s*([a-zA-Z0-9_-]+(?:\s*,\s*[a-zA-Z0-9_-]+)*)$/i);
  if (prefixedMatch?.[1]) {
    params.set('collections', prefixedMatch[1].replace(/\s+/g, ''));
    return params;
  }

  if (/^\d+(?:\s*,\s*\d+)*$/.test(cleanQuery)) {
    params.set('collections', cleanQuery.replace(/\s+/g, ''));
    return params;
  }

  params.set('query', cleanQuery);
  return params;
}

/**
 * Fetches curated landscape wallpapers from Unsplash using the user's own Access Key
 * stored exclusively in chrome.storage.local.
 */
export async function fetchUnsplashCatalog(
  accessKey: string,
  query: string
): Promise<WallpaperItem[]> {
  const trimmedKey = accessKey.trim();
  if (!trimmedKey) {
    throw new Error('Enter your Unsplash Access Key first.');
  }

  const cleanQuery = query.trim() || 'minimalist landscape';
  const params = buildUnsplashRandomParams(cleanQuery);

  const res = await fetch(`https://api.unsplash.com/photos/random?${params.toString()}`, {
    headers: {
      Authorization: `Client-ID ${trimmedKey}`,
      'Accept-Version': 'v1',
    },
    cache: 'no-store',
  });

  if (res.status === 401) {
    throw new Error('Unsplash rejected the Access Key (HTTP 401). Check your key.');
  }
  if (res.status === 403) {
    throw new Error('Unsplash rate limit reached or key forbidden (HTTP 403).');
  }
  if (res.status === 404) {
    throw new Error(`No Unsplash photos found for "${cleanQuery}".`);
  }
  if (!res.ok) {
    throw new Error(`Unsplash API error (HTTP ${res.status}).`);
  }

  const raw = (await res.json()) as UnsplashPhotoRecord | UnsplashPhotoRecord[];
  const list = Array.isArray(raw) ? raw : [raw];

  // Prefer comfortable desktop widescreen framing (>= 1.3) while gracefully falling back
  // to any landscape photo (width > height) for small custom collections.
  const widescreen = list.filter((photo) => {
    const ratio = getPhotoAspectRatio(photo);
    return ratio === null || ratio >= MIN_WIDESCREEN_RATIO;
  });
  const landscape = list.filter((photo) => {
    const ratio = getPhotoAspectRatio(photo);
    return ratio === null || ratio > 1;
  });
  const selected = (widescreen.length > 0 ? widescreen : landscape.length > 0 ? landscape : list).slice(
    0,
    MAX_UNSPLASH_BATCH
  );

  return selected
    .map((photo): WallpaperItem | null => {
      const imageUrl = buildUnsplashImageUrl(photo);
      if (!photo.id || !imageUrl) return null;
      const author = photo.user?.name?.trim();
      const location = buildUnsplashLocation(photo);
      const title = (photo.description || photo.alt_description || '').trim() || undefined;
      return {
        id: `unsplash-${photo.id}`,
        source: 'unsplash',
        location,
        title,
        authorName: author,
        copyright: author ? `Photo by ${author} · Unsplash` : 'Unsplash',
        imageUrl,
        palette: DEFAULT_PALETTE,
      };
    })
    .filter((item): item is WallpaperItem => item !== null);
}
