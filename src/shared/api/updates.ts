import type { UpdateInfo } from '../types';

export const GITHUB_REPO_OWNER = 'DawidAd6';
export const GITHUB_REPO_NAME = 'montis-newtab';
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
const ALLOWED_GITHUB_PREFIX = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/`;

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubLatestReleaseResponse {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export function normalizeVersionString(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function parseSemver(raw: string): [number, number, number] | null {
  const clean = normalizeVersionString(raw);
  const match = clean.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!match) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = match[2] ? Number.parseInt(match[2], 10) : 0;
  const patch = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }
  return [major, minor, patch];
}

/** Returns true strictly when `latest` is a higher semver than `current`. */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  if (!a || !b) return false;
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

export function getCurrentExtensionVersion(): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
      return chrome.runtime.getManifest().version || '0.0.0';
    }
  } catch {
    // Fallback for non-extension dev previews
  }
  return '1.1.0';
}

export function sanitizeGitHubReleaseUrl(url: string | undefined): string {
  if (typeof url === 'string' && url.startsWith(ALLOWED_GITHUB_PREFIX)) {
    return url;
  }
  return GITHUB_RELEASES_PAGE_URL;
}

/**
 * Queries the public GitHub Releases API anonymously (no cookies, no auth, no telemetry)
 * to check whether a newer pre-built extension ZIP is available.
 */
export async function fetchLatestGitHubRelease(): Promise<UpdateInfo | null> {
  const res = await fetch(GITHUB_RELEASES_API_URL, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
    credentials: 'omit',
    cache: 'no-store',
  });

  if (res.status === 404) {
    return null;
  }
  if (res.status === 403) {
    throw new Error('GitHub API rate limit reached. Try again later.');
  }
  if (!res.ok) {
    throw new Error(`GitHub API responded with HTTP ${res.status}.`);
  }

  const json = (await res.json()) as GitHubLatestReleaseResponse;
  if (json.draft || json.prerelease || !json.tag_name) {
    return null;
  }

  const tagName = json.tag_name.trim();
  const latestVersion = normalizeVersionString(tagName);
  if (!parseSemver(latestVersion)) {
    return null;
  }

  const releaseUrl = sanitizeGitHubReleaseUrl(json.html_url);
  const zipAsset = (json.assets ?? []).find(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.zip') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith(ALLOWED_GITHUB_PREFIX)
  );

  return {
    latestVersion,
    tagName,
    releaseUrl,
    downloadUrl: zipAsset?.browser_download_url
      ? sanitizeGitHubReleaseUrl(zipAsset.browser_download_url)
      : releaseUrl,
    publishedAt: typeof json.published_at === 'string' ? json.published_at : undefined,
    checkedAt: Date.now(),
  };
}
