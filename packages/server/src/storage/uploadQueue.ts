import fs from 'node:fs';
import path from 'node:path';
import type { OrphanedFile, UploadProcessing } from '@backspace/shared';
import { isUploadName, type ByteRange, type MultipartUpload, type StagedUpload, type StoredBody } from './store.js';

const WORKERS = 2;
const MAX_RETRY_MS = 5 * 60_000;

// On POSIX, syncing the data alone does not persist the new directory entry.
async function syncDirectory(directory: string): Promise<void> {
  if (process.platform === 'win32') return;
  const dir = await fs.promises.open(directory, 'r');
  try { await dir.sync(); }
  finally { await dir.close(); }
}

interface MultipartPlan {
  partSize: number;
  open(file: () => string): Promise<MultipartUpload>;
}

interface Entry extends OrphanedFile {
  file: string;
  staging?: MultipartPlan & { available: number; upload?: MultipartUpload };
  running?: Promise<void>;
  retry?: NodeJS.Timeout;
  failures: number;
  loaded: number;
  paused: boolean;
}

/**
 * The directory is the persistent queue. Each filename is its final object key.
 * Only complete, synced files enter it via rename from the sibling tus directory.
 * The in-memory budget covers both those files and outstanding reservations.
 */
export class UploadQueue {
  private readonly files = new Map<string, Entry>();
  private readonly reservations = new Map<string, Entry>();
  private readonly ready = new Set<Entry>();
  private used = 0;
  private active = 0;
  private started = false;

  constructor(
    private readonly directory: string,
    private readonly budget: number,
    private readonly send: (key: string, file: string, progress: (loaded: number) => void) => Promise<void>,
  ) {
    // Drain existing files even when the operator reduced the budget to zero.
    if (!budget && !fs.existsSync(directory)) return;
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!file.isFile() || !isUploadName(file.name)) continue;
      const { size, mtimeMs } = fs.statSync(path.join(directory, file.name));
      this.used += size;
      this.add({ filename: file.name, size, modifiedAt: mtimeMs, file: path.join(directory, file.name),
        failures: 0, loaded: 0, paused: false });
    }
  }

  start(): void {
    this.started = true;
    this.pump();
  }

  async stop(): Promise<void> {
    this.started = false;
    await Promise.all(Array.from(this.reservations.values(), entry => this.cancel(entry)));
    await Promise.all(Array.from(this.files.values(), async entry => {
      clearTimeout(entry.retry);
      await entry.running;
      await entry.staging?.upload?.abort();
      entry.staging = undefined;
      if (this.files.get(entry.filename) === entry) this.ready.add(entry);
    }));
  }

  reserve(filename: string, source: string, size: number, plan?: MultipartPlan): StagedUpload | undefined {
    if (!this.started || !isUploadName(filename) || this.files.has(filename) || this.reservations.has(filename) ||
        !Number.isSafeInteger(size) || size <= 0 || size > this.budget - this.used) return;
    this.used += size;
    const entry: Entry = {
      filename, size, file: source, modifiedAt: Date.now(), failures: 0, loaded: 0, paused: false,
      staging: plan && { ...plan, available: 0 },
    };
    this.reservations.set(filename, entry);
    return {
      confirmed: () => entry.staging?.upload?.confirmed() ?? 0,
      stage: async bytes => {
        const staging = entry.staging;
        if (!staging || this.reservations.get(filename) !== entry) return;
        // Only closed parts are safe to read. A fast browser can run ahead
        // of S3 without waiting for a worker or allocating more part buffers.
        const available = bytes - bytes % staging.partSize;
        if (available <= staging.available) return;
        staging.available = available;
        this.schedule(entry);
      },
      abort: () => this.cancel(entry),
      commit: async () => {
        if (this.reservations.get(filename) !== entry) throw new Error('Upload reservation expired');
        try {
          const file = await fs.promises.open(source, 'r');
          try {
            if ((await file.stat()).size !== size) throw new Error('Incorrect staged upload size');
            await file.sync();
          } finally {
            await file.close();
          }
          const target = path.join(this.directory, filename);
          if (fs.existsSync(target)) throw new Error('Duplicate queued upload');
          fs.renameSync(source, target);
          entry.file = target;
          try {
            await syncDirectory(this.directory);
          } catch (error) {
            fs.renameSync(target, source);
            entry.file = source;
            throw error;
          }
          this.reservations.delete(filename); // The durable file now owns the reservation.
          entry.modifiedAt = Date.now();
          this.add(entry);
        } catch (error) {
          await this.cancel(entry);
          throw error;
        }
      },
    };
  }

  private async cancel(entry: Entry): Promise<void> {
    if (this.reservations.get(entry.filename) !== entry) return;
    this.reservations.delete(entry.filename);
    this.used -= entry.size;
    this.ready.delete(entry);
    await Promise.all([entry.staging?.upload?.abort(), entry.running]);
  }

  size(key: string): number | undefined {
    return this.files.get(key)?.size;
  }

  processing(key: string): UploadProcessing | undefined {
    const entry = this.files.get(key);
    if (!entry) return;
    return { loaded: entry.staging?.upload?.confirmed() ?? entry.loaded, total: entry.size, retrying: !!entry.retry };
  }

  read(key: string, range?: ByteRange): StoredBody | undefined {
    const entry = this.files.get(key);
    if (!entry) return;
    // Pin the inode before returning. A successful background PUT may unlink
    // the path before createReadStream would otherwise open it.
    const file = path.join(this.directory, key);
    const fd = fs.openSync(file, 'r');
    return {
      stream: fs.createReadStream(file, { fd, ...range }),
      length: range ? range.end - range.start + 1 : entry.size,
    };
  }

  list(): OrphanedFile[] {
    return Array.from(this.files.values(), ({ filename, size, modifiedAt }) => ({ filename, size, modifiedAt }));
  }

  /** An older PUT must never finish after a delete or profile image replacement. */
  async mutate(key: string, operation: () => Promise<void>, deleting = false): Promise<void> {
    const entry = this.files.get(key);
    if (!entry) return operation();
    entry.paused = true;
    clearTimeout(entry.retry);
    this.ready.delete(entry);
    await entry.running;
    await entry.staging?.upload?.abort();
    entry.staging = undefined;
    try {
      if (deleting) this.discard(entry);
      await operation();
      if (!deleting) this.discard(entry);
    } finally {
      if (this.files.get(key) === entry) {
        entry.paused = false;
        this.ready.add(entry);
        this.pump();
      }
    }
  }

  private add(entry: Entry): void {
    this.files.set(entry.filename, entry);
    this.schedule(entry);
  }

  private schedule(entry: Entry): void {
    if (entry.running) {
      // The worker may still be opening the session. It reads the latest
      // offset once open, including a possible handoff to the final file.
      entry.staging?.upload?.advance(this.files.has(entry.filename) ? entry.size : entry.staging.available);
      return;
    }
    this.ready.add(entry);
    this.pump();
  }

  private discard(entry: Entry): void {
    if (this.files.get(entry.filename) !== entry) return;
    fs.unlinkSync(path.join(this.directory, entry.filename));
    this.files.delete(entry.filename);
    this.used -= entry.size;
  }

  private pump(): void {
    while (this.started && this.active < WORKERS) {
      const entry = this.ready.values().next().value;
      if (!entry) return;
      this.ready.delete(entry);
      this.active++;
      entry.running = this.upload(entry).finally(() => {
        entry.running = undefined;
        this.active--;
        // A PATCH can arrive between drain() settling and this worker
        // releasing its slot. Never leave the new offset unscheduled.
        const staging = entry.staging;
        const moreParts = staging && this.reservations.get(entry.filename) === entry &&
          staging.available > (staging.upload?.confirmed() ?? 0);
        const queued = this.files.get(entry.filename) === entry && !entry.paused && !entry.retry;
        if (moreParts || queued) this.ready.add(entry);
        this.pump();
      });
    }
  }

  private async upload(entry: Entry): Promise<void> {
    try {
      entry.retry = undefined;
      entry.loaded = 0;
      const staging = entry.staging;
      if (staging && this.reservations.get(entry.filename) === entry) {
        const upload = staging.upload ??= await staging.open(() => entry.file);
        if (this.reservations.get(entry.filename) === entry) {
          upload.advance(staging.available);
          await upload.drain();
          // Keep the session but yield the worker between PATCHes.
          if (this.reservations.get(entry.filename) === entry) return;
        }
        if (this.files.get(entry.filename) !== entry) {
          await upload.abort();
          return;
        }
      }
      if (staging?.upload) {
        await staging.upload.complete();
        entry.staging = undefined;
      } else {
        entry.staging = undefined;
        await this.send(entry.filename, entry.file, loaded => {
          entry.loaded = Math.min(loaded, entry.size);
        });
      }
      this.discard(entry);
    } catch (error) {
      await entry.staging?.upload?.abort();
      entry.staging = undefined;
      if (this.reservations.get(entry.filename) === entry) {
        // Remote failures cannot invalidate a locally accepted PATCH.
        // Replay the synced file through the normal queue at commit.
        console.warn('[storage] Early multipart upload failed, will retry after staging', error);
        return;
      }
      if (this.files.get(entry.filename) !== entry) return;
      if (!this.started || entry.paused) return;
      const delay = Math.min(MAX_RETRY_MS, 1000 * 2 ** entry.failures++);
      console.warn('[storage] Queued upload %s failed, retrying in %d ms', entry.filename, delay, error);
      entry.retry = setTimeout(() => {
        this.ready.add(entry);
        this.pump();
      }, delay).unref();
    }
  }
}
