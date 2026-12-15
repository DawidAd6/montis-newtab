import { analyzeImageBitmap, DEFAULT_PALETTE } from '../color';
import { getWallpaperBlob, putWallpaperBlob } from '../wallpaperDb';
import type { WallpaperItem } from '../types';

interface BingImageRecord {
  startdate: string;
  urlbase: string;
  copyright?: string;
  title?: string;
}

interface BingArchiveResponse {
  images?: BingImageRecord[];
}

const BING_ARCHIVE_URL =
  'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US';
const BING_UHD_SUFFIX = '_UHD.jpg';
const BING_1080P_SUFFIX = '_1920x1080.jpg';

const PLACE_CONNECTORS = new Set([
  'de',
  'del',
  'della',
  'la',
  'las',
  'los',
  'le',
  'les',
  'du',
  'des',
  'da',
  'do',
  'dos',
  'das',
  'di',
  'van',
  'von',
  'der',
  'den',
  'am',
  'an',
  'im',
  'sur',
  'sous',
  'en',
  'of',
  'the',
  'and',
  '&',
  'al',
  'el',
  'at',
  'by',
  'upon',
]);

/**
 * Checks whether a comma-separated segment looks like a proper place name
 * (e.g. "Levi", "Salar de Uyuni", "Lake Bled") rather than a photo description
 * (e.g. "Snow-covered forest under the Northern Lights").
 */
function isProperPlaceSegment(segment: string): boolean {
  const words = segment.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 5) return false;

  return words.every((word, wordIdx) => {
    const clean = word.replace(/^['"“‘(]+|['"”’.,:;!?)]+$/g, '');
    if (!clean) return true;
    const subParts = clean.split('-').filter(Boolean);
    return subParts.every((part, subIdx) => {
      if ((wordIdx > 0 || subIdx > 0) && PLACE_CONNECTORS.has(part.toLowerCase())) {
        return true;
      }
      return /^[\p{Lu}\d]/u.test(part);
    });
  });
}

/**
 * Extracts a trailing proper place name after a spatial preposition in a descriptive clause, e.g.:
 * "Aurora borealis over snowy trees in Levi" -> "Levi"
 * "Pink flamingos at Laguna Colorada" -> "Laguna Colorada"
 * "Aerial view of the Dolomites" (with allowOf=true) -> "Dolomites"
 */
function extractTrailingPlace(segment: string, allowOf = false): string | null {
  const regex = allowOf
    ? /^.*\b(?:in|at|near|over|on|from|above|off|along|across|around|outside|of)\s+(?:the\s+)?([\p{Lu}][\p{L}\p{M}'’.-]*(?:\s+(?:de|del|della|la|las|los|le|les|du|des|da|do|di|van|von|der|den|of|the|and|&|upon|[\p{Lu}][\p{L}\p{M}'’.-]*))*)$/u
    : /^.*\b(?:in|at|near|over|on|from|above|off|along|across|around|outside)\s+(?:the\s+)?([\p{Lu}][\p{L}\p{M}'’.-]*(?:\s+(?:de|del|della|la|las|los|le|les|du|des|da|do|di|van|von|der|den|of|the|and|&|upon|[\p{Lu}][\p{L}\p{M}'’.-]*))*)$/u;
  const match = segment.match(regex);
  const candidate = match?.[1]?.trim();
  if (!candidate) return null;
  return isProperPlaceSegment(candidate) ? candidate : null;
}

/**
 * Condenses a Bing photo caption/copyright string down to just the concise location, e.g.:
 * "Snow-covered forest under the Northern Lights, Levi, Lapland, Finland (© ...)" -> "Levi, Lapland, Finland"
 * "Salar de Uyuni, Bolivia (© ...)" -> "Salar de Uyuni, Bolivia"
 */
export function extractShortLocation(raw?: string): string {
  if (!raw) return '';
  const stripped = raw.replace(/\s*\(©.*?\)\s*$/u, '').trim();
  if (!stripped) return '';

  const parts = stripped
    .split(/\s*,\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return '';

  if (parts.length === 1) {
    if (isProperPlaceSegment(parts[0])) return parts[0];
    return extractTrailingPlace(parts[0], true) ?? parts[0];
  }

  if (parts.length === 2) {
    if (isProperPlaceSegment(parts[0])) {
      return `${parts[0]}, ${parts[1]}`;
    }
    const trailing = extractTrailingPlace(parts[0], true);
    return trailing ? `${trailing}, ${parts[1]}` : parts[1];
  }

  // 3+ comma-separated segments
  if (!isProperPlaceSegment(parts[0])) {
    const trailing = extractTrailingPlace(parts[0], false);
    if (trailing && parts.length === 3) {
      return `${trailing}, ${parts[1]}, ${parts[2]}`;
    }
    const rest = parts.slice(1);
    return (rest.length > 3 ? rest.slice(-3) : rest).join(', ');
  }

  return (parts.length > 3 ? parts.slice(-3) : parts).join(', ');
}

/**
 * Extracts a clean, concise location caption from Bing's copyright string, e.g.:
 * "Snow-covered forest under the Northern Lights, Levi, Lapland, Finland (© ...)" -> "Levi, Lapland, Finland"
 */
export function parseBingLocation(copyright?: string, title?: string): string {
  if (copyright) {
    const concise = extractShortLocation(copyright);
    if (concise) return concise;
  }
  return title?.trim() || 'Bing Photo of the Day';
}

/** Fetches the latest 8 Bing Photo of the Day entries without any API key. */
export async function fetchBingCatalog(): Promise<WallpaperItem[]> {
  const response = await fetch(BING_ARCHIVE_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Bing API responded with HTTP ${response.status}`);
  }
  const json = (await response.json()) as BingArchiveResponse;
  const images = json.images ?? [];

  return images
    .filter((img) => Boolean(img.urlbase && img.startdate))
    .map((img): WallpaperItem => {
      const id = `bing-${img.startdate}`;
      return {
        id,
        source: 'bing',
        dateKey: img.startdate,
        title: img.title?.trim(),
        copyright: img.copyright?.trim(),
        location: parseBingLocation(img.copyright, img.title),
        imageUrl: `https://www.bing.com${img.urlbase}${BING_UHD_SUFFIX}`,
        palette: DEFAULT_PALETTE,
      };
    });
}

/**
 * Ensures a wallpaper's binary Blob is cached in IndexedDB and computes its
 * PhotoMatchPalette + 32px WebP LQIP using createImageBitmap + OffscreenCanvas
 * (100% MV3 Service Worker safe — never uses DOM `new Image()`).
 */
export async function cacheAndAnalyzeWallpaper(
  item: WallpaperItem,
  options?: { forceRefetch?: boolean }
): Promise<WallpaperItem> {
  let blob = options?.forceRefetch ? undefined : await getWallpaperBlob(item.id);
  let resolvedImageUrl = item.imageUrl;

  if (!blob) {
    if (item.source === 'custom') {
      return item;
    }
    const fetchUrl =
      item.source === 'fallback' ? chrome.runtime.getURL(item.imageUrl) : item.imageUrl;
    let res = await fetch(fetchUrl);

    // Gracefully fall back from Bing 4K UHD to 1080p if a specific photo lacks a UHD asset
    if (!res.ok && item.source === 'bing' && fetchUrl.endsWith(BING_UHD_SUFFIX)) {
      const fallbackUrl = fetchUrl.slice(0, -BING_UHD_SUFFIX.length) + BING_1080P_SUFFIX;
      const fallbackRes = await fetch(fallbackUrl);
      if (fallbackRes.ok) {
        res = fallbackRes;
        resolvedImageUrl = fallbackUrl;
      }
    }

    if (!res.ok) {
      throw new Error(`Failed to fetch wallpaper ${item.id}: HTTP ${res.status}`);
    }
    blob = await res.blob();
    if (item.source === 'bing' || item.source === 'unsplash') {
      await putWallpaperBlob(item.id, blob);
    }
  }

  const nextItem: WallpaperItem =
    resolvedImageUrl === item.imageUrl ? item : { ...item, imageUrl: resolvedImageUrl };

  // Skip re-analysis if we already have an LQIP and non-default palette
  if (nextItem.lqip && nextItem.palette.wallY !== DEFAULT_PALETTE.wallY) {
    return nextItem;
  }

  const bitmap = await createImageBitmap(blob);
  try {
    const { palette, lqip } = await analyzeImageBitmap(bitmap);
    return {
      ...nextItem,
      palette,
      lqip: lqip || nextItem.lqip,
    };
  } finally {
    bitmap.close();
  }
}
