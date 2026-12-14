import { createStore, del, get, keys, set } from 'idb-keyval';

const wallpaperStore = createStore('montis-media', 'wallpapers');
const MAX_CACHED_BLOBS = 18;

export async function getWallpaperBlob(wallpaperId: string): Promise<Blob | undefined> {
  try {
    return await get<Blob>(wallpaperId, wallpaperStore);
  } catch (err) {
    console.warn('[wallpaperDb] Failed to read blob:', wallpaperId, err);
    return undefined;
  }
}

export async function putWallpaperBlob(wallpaperId: string, blob: Blob): Promise<boolean> {
  try {
    await set(wallpaperId, blob, wallpaperStore);
    return true;
  } catch (err) {
    console.warn('[wallpaperDb] Failed to store blob:', wallpaperId, err);
    return false;
  }
}

export async function deleteWallpaperBlob(wallpaperId: string): Promise<void> {
  try {
    await del(wallpaperId, wallpaperStore);
  } catch (err) {
    console.warn('[wallpaperDb] Failed to delete blob:', wallpaperId, err);
  }
}

export async function pruneWallpaperBlobs(keepIds: Set<string>): Promise<void> {
  try {
    const allKeys = await keys<string>(wallpaperStore);
    // Never delete custom user uploads automatically during background pruning
    const removable = allKeys.filter((k) => !keepIds.has(k) && !k.startsWith('custom-'));
    if (allKeys.length <= MAX_CACHED_BLOBS && removable.length === 0) return;

    for (const id of removable) {
      await del(id, wallpaperStore);
    }
  } catch (err) {
    console.warn('[wallpaperDb] Prune failed:', err);
  }
}
