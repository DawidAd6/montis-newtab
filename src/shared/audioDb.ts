import { createStore, del, get, keys, set } from 'idb-keyval';

const audioStore = createStore('montis-audio', 'custom-loops');

export async function getAudioBlob(soundId: string): Promise<Blob | undefined> {
  try {
    return await get<Blob>(soundId, audioStore);
  } catch (err) {
    console.warn('[audioDb] Failed to read audio blob:', soundId, err);
    return undefined;
  }
}

export async function putAudioBlob(soundId: string, blob: Blob): Promise<boolean> {
  try {
    await set(soundId, blob, audioStore);
    return true;
  } catch (err) {
    console.warn('[audioDb] Failed to store audio blob:', soundId, err);
    return false;
  }
}

export async function deleteAudioBlob(soundId: string): Promise<void> {
  try {
    await del(soundId, audioStore);
  } catch (err) {
    console.warn('[audioDb] Failed to delete audio blob:', soundId, err);
  }
}

export async function pruneAudioBlobs(keepIds: Set<string>): Promise<void> {
  try {
    const allKeys = await keys<string>(audioStore);
    for (const id of allKeys) {
      if (!keepIds.has(id)) {
        await del(id, audioStore);
      }
    }
  } catch (err) {
    console.warn('[audioDb] Prune failed:', err);
  }
}
