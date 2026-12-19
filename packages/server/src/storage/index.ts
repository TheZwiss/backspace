import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { checkedKey, isUploadName, type UploadStore } from './store.js';
import { pipeline } from 'node:stream/promises';
import { config } from '../config.js';
import type { OrphanedFile } from '@backspace/shared';
import { S3Store } from './s3.js';

function localPath(key: string): string {
  return path.join(config.uploadDir, checkedKey(key));
}

function statFile(file: string): fs.Stats | null {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return stat?.isFile() ? stat : null;
}

const local: UploadStore = {
  async commit(key, stagedPath) {
    fs.renameSync(stagedPath, localPath(key));
  },
  async putBytes(key, bytes) {
    const file = localPath(key);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      await fs.promises.writeFile(temp, bytes);
      await fs.promises.rename(temp, file);
    } finally {
      await fs.promises.rm(temp, { force: true });
    }
  },
  async size(key) {
    return statFile(localPath(key))?.size ?? null;
  },
  async read(key, range) {
    const file = localPath(key);
    const stat = statFile(file);
    if (!stat) return null;
    return { stream: fs.createReadStream(file, range), length: range ? range.end - range.start + 1 : stat.size };
  },
  async remove(key) {
    fs.rmSync(localPath(key), { force: true });
  },
  async list() {
    const files: OrphanedFile[] = [];
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(config.uploadDir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    for (const { name } of entries) {
      if (!isUploadName(name)) continue;
      const stat = statFile(localPath(name));
      if (stat) files.push({ filename: name, size: stat.size, modifiedAt: stat.mtimeMs });
    }
    return files;
  },
};

let remote: S3Store | undefined;

export function uploadStore(): UploadStore {
  if (config.storage?.backend !== 's3') return local;
  return remote ??= new S3Store(config.storage, config.uploadDir);
}

/** Only the server drains the queue. Maintenance scripts can still read it. */
export function startUploadQueue(): void {
  const store = uploadStore();
  if (store instanceof S3Store) store.queue.start();
}

export async function stopUploadQueue(): Promise<void> {
  await remote?.queue.stop();
}

/** Run path-based media tools against a private, short-lived copy when using S3. */
export async function withLocalUpload<T>(
  filename: string, processFile: (filepath: string) => Promise<T>,
): Promise<T | null> {
  if (!isUploadName(filename)) return null;
  const store = uploadStore();
  if (store === local) {
    const file = localPath(filename);
    return statFile(file) ? processFile(file) : null;
  }
  fs.mkdirSync(config.tusUploadDir, { recursive: true });
  // Never reuse a user-controlled extension in the tus metadata directory.
  const temp = path.join(config.tusUploadDir, randomUUID() + '.part');
  const body = await store.read(filename);
  if (!body) return null;
  try {
    await pipeline(body.stream, fs.createWriteStream(temp, { flags: 'wx' }));
    return await processFile(temp);
  } finally {
    await fs.promises.rm(temp, { force: true });
  }
}
