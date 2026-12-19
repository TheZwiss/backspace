import { FileStore } from '@tus/file-store';
import { truncate } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { extractExtension } from '../utils/tusHooks.js';
import { uploadStore } from './index.js';
import type { StagedUpload } from './store.js';

const MIN_PART_SIZE = 5 * 1024 * 1024;
const IDLE_TIMEOUT = 5 * 60_000;

/** The local file remains authoritative for tus offsets, resumes and media tools.
 * A multipart upload is disposable: after an idle timeout or restart the next
 * PATCH can replay the staged prefix without asking the client for it again. */
export class TusFileStore extends FileStore {
  private readonly sessions = new Map<string, { upload: StagedUpload; timer: NodeJS.Timeout }>();

  confirmed(id: string): number | undefined {
    return this.sessions.get(id)?.upload.confirmed?.();
  }

  private take(id: string): StagedUpload | undefined {
    const session = this.sessions.get(id);
    if (!session) return;
    clearTimeout(session.timer);
    this.sessions.delete(id);
    return session.upload;
  }

  finish(id: string, filename: string, stagedPath: string, size: number): StagedUpload | undefined {
    // A small file or a single PATCH may never have opened a session.
    return this.take(id) ?? uploadStore().reserveUpload?.(filename, stagedPath, size);
  }

  override async write(readable: Readable, id: string, offset: number): Promise<number> {
    const available = await super.write(readable, id, offset);
    const store = uploadStore();
    if (!store.beginMultipart || available < MIN_PART_SIZE) return available;

    // tus holds its per-upload lock through write(). Leave the last chunk to
    // the finish hook, which also handles single-request uploads.
    const file = await this.configstore.get(id);
    const size = file?.size;
    const meta = file?.metadata;
    if (!size || available >= size || !meta?.snowflakeId || !meta.originalName) return available;

    const stagedPath = path.join(this.directory, id);
    let upload = this.take(id);
    try {
      const filename = meta.snowflakeId + extractExtension(meta.originalName);
      upload ??= store.reserveUpload?.(filename, stagedPath, size)
        ?? await store.beginMultipart(filename, stagedPath, size);
      await upload.stage?.(available);
      const timer = setTimeout(() => { void this.take(id)?.abort(); }, IDLE_TIMEOUT);
      this.sessions.set(id, { upload, timer: timer.unref() });
      return available;
    } catch (error) {
      await upload?.abort();
      // The client retries via HEAD. Keep the last acknowledged offset valid.
      await truncate(stagedPath, offset);
      console.error('[files] Failed to stage upload part', error);
      throw { status_code: 503, body: 'Failed to store upload part' };
    }
  }

  override async remove(id: string): Promise<void> {
    await this.take(id)?.abort();
    await super.remove(id);
  }

  async close(): Promise<void> {
    await Promise.all(Array.from(this.sessions.keys(), id => this.take(id)?.abort()));
  }
}
