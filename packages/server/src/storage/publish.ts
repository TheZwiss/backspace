import fs from 'node:fs';
import { thumbFilename } from '../utils/thumbnail.js';
import { uploadStore } from './index.js';
import type { StagedUpload } from './store.js';

// Keep media processing on staging files. A permanent filename is safe to
// record in SQLite only after the backend has accepted the complete object.
export async function publishUpload(
  filename: string, stagedPath: string, stagedThumb: string | null, original?: StagedUpload,
): Promise<string | null> {
  const store = uploadStore();
  let thumbnail: string | null = null;
  if (stagedThumb) {
    const name = thumbFilename(filename);
    try {
      const thumbnailUpload = original && store.reserveUpload?.(name, stagedThumb, fs.statSync(stagedThumb).size);
      if (thumbnailUpload) await thumbnailUpload.commit();
      else await store.commit(name, stagedThumb);
      thumbnail = name;
    } catch (error) {
      console.warn('[storage] Could not publish thumbnail', error);
      try { fs.unlinkSync(stagedThumb); } catch { /* staging sweep retries */ }
    }
  }
  try {
    if (original) await original.commit();
    else await store.commit(filename, stagedPath);
    return thumbnail;
  } catch (error) {
    if (thumbnail) await discardUpload(thumbnail);
    throw error;
  }
}

/** Best-effort cleanup after a failed insert or a committed DB deletion. */
export async function discardUpload(filename: string): Promise<void> {
  try {
    await uploadStore().remove(filename);
  } catch (error) {
    console.error('[storage] Could not delete %s', filename, error);
  }
}
