import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import type { OrphanedFile } from '@backspace/shared';
import type { S3Config } from './config.js';
import { checkedKey, isUploadName, type ByteRange, type MultipartUpload, type StagedUpload, type StoredBody, type UploadStore } from './store.js';
import { UploadQueue } from './uploadQueue.js';

const MIB = 1024 * 1024;

// Use larger parts for large objects, whether streamed from tus or drained
// from disk. Keep small uploads lightweight and stay within 10,000 parts.
function partSizeFor(size: number, settings: S3Config): number {
  const preferred = size >= 64 * MIB ? settings.partSizeMiB * MIB : 5 * MIB;
  return Math.max(preferred, Math.ceil(size / 10_000));
}

function consumeStagingFile(stagedPath: string): void {
  // A failed local unlink must not turn a successful PUT into a failed upload.
  try { fs.unlinkSync(stagedPath); }
  catch (error) { console.warn('[storage] Could not remove staging file', error); }
}

function missing(error: unknown): boolean {
  return error instanceof Error && (error.name === 'NoSuchKey' || error.name === 'NotFound');
}

// Keep AWS modules and credential resolution off the local storage startup path.
async function connect(settings: S3Config) {
  const sdk = await import('@aws-sdk/client-s3');
  const client = new sdk.S3Client({
    region: settings.region,
    endpoint: settings.endpoint,
    forcePathStyle: settings.forcePathStyle,
    requestHandler: { connectionTimeout: 10_000, socketTimeout: 120_000 },
    // Compatible endpoints may not implement optional AWS checksum trailers.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { sdk, client };
}

export class S3Store implements UploadStore {
  private readonly connection;
  readonly queue: UploadQueue;

  constructor(private readonly settings: S3Config, uploadDir: string) {
    // Never replay files to a different destination after a config change.
    const destination = createHash('sha256')
      .update(JSON.stringify([settings.endpoint ?? settings.region, settings.bucket, settings.prefix])).digest('hex');
    this.queue = new UploadQueue(path.join(uploadDir, '.s3-queue', destination), settings.uploadQueueBytes,
      (key, file, progress) => this.uploadFile(key, file, progress));
    this.connection = connect(settings);
  }

  processing(key: string) {
    return this.queue.processing(key);
  }

  reserveUpload(key: string, stagedPath: string, size: number): StagedUpload | undefined {
    return this.queue.reserve(checkedKey(key), stagedPath, size, {
      partSize: partSizeFor(size, this.settings),
      open: file => this.openMultipart(key, file, size),
    });
  }

  private object(key: string) {
    return { Bucket: this.settings.bucket, Key: this.settings.prefix + checkedKey(key) };
  }

  async commit(key: string, stagedPath: string): Promise<void> {
    await this.queue.mutate(key, () => this.uploadFile(key, stagedPath));
    consumeStagingFile(stagedPath);
  }

  private async uploadFile(key: string, stagedPath: string, progress?: (loaded: number) => void): Promise<void> {
    const params = this.object(key);
    const [{ client }, { Upload }] = await Promise.all([this.connection, import('@aws-sdk/lib-storage')]);
    const size = fs.statSync(stagedPath).size;
    const body = fs.createReadStream(stagedPath);
    try {
      // Bound the in-flight parts even for uploads larger than a single S3 PUT.
      const upload = new Upload({
        client, params: { ...params, Body: body, ContentLength: size },
        queueSize: this.settings.uploadConcurrency, partSize: partSizeFor(size, this.settings),
      });
      if (progress) upload.on('httpUploadProgress', event => progress(event.loaded ?? 0));
      await upload.done();
    } finally {
      body.destroy();
    }
  }

  async beginMultipart(key: string, stagedPath: string, size: number): Promise<StagedUpload> {
    const upload = await this.openMultipart(key, () => stagedPath, size);
    return {
      confirmed: upload.confirmed,
      async stage(available) {
        upload.advance(available);
        await upload.waitForSlot();
      },
      abort: upload.abort,
      async commit() {
        try {
          await upload.complete();
        } catch (error) {
          await upload.abort();
          throw error;
        }
        consumeStagingFile(stagedPath);
      },
    };
  }

  private async openMultipart(key: string, file: () => string, size: number): Promise<MultipartUpload> {
    const { sdk, client } = await this.connection;
    const object = this.object(key);
    const { UploadId } = await client.send(new sdk.CreateMultipartUploadCommand(object));
    if (!UploadId) throw new Error('Missing S3 multipart upload ID');
    const params = { ...object, UploadId };
    const partSize = partSizeFor(size, this.settings);
    const concurrency = this.settings.uploadConcurrency;
    const parts: { PartNumber: number; ETag: string }[] = [];
    const pending = new Set<Promise<void>>();
    const controller = new AbortController();
    let scheduled = 0;
    let available = 0;
    let confirmed = 0;
    let failure: Error | undefined;

    async function sendPart(start: number, end: number) {
      // Read only a closed range of the growing file. A bounded buffer lets
      // the SDK retry a part without having to rewind a stream.
      // Pin the file before yielding. The final PATCH can rename it into
      // the queue while this or a later part is still reading.
      const source = file();
      const fd = fs.openSync(source, 'r');
      const Body = await buffer(fs.createReadStream(source, { fd, start, end: end - 1 }));
      if (Body.length !== end - start) throw new Error('Truncated staged upload');
      const PartNumber = 1 + start / partSize;
      const { ETag } = await client.send(new sdk.UploadPartCommand({ ...params, PartNumber, Body }),
        { abortSignal: controller.signal });
      if (!ETag) throw new Error('Missing S3 part ETag');
      parts[PartNumber - 1] = { PartNumber, ETag };
      confirmed += Body.length;
    }

    // Keep only an offset for the backlog, never a buffer or promise per
    // waiting part. A completed request immediately fills its own slot.
    function pump() {
      if (failure || controller.signal.aborted) return;
      while (pending.size < concurrency && scheduled < size &&
          (scheduled + partSize <= available || available === size)) {
        const end = Math.min(scheduled + partSize, size);
        const task = sendPart(scheduled, end)
          .catch((error: unknown) => { failure ??= error instanceof Error ? error : new Error('S3 part failed'); })
          .finally(() => {
            pending.delete(task);
            pump();
          });
        pending.add(task);
        scheduled = end;
      }
    }

    function advance(bytes: number) {
      available = bytes;
      pump();
    }

    async function drain() {
      while (pending.size) await Promise.all(pending);
      if (failure) throw failure;
    }

    async function abort() {
      if (controller.signal.aborted) return;
      controller.abort();
      await Promise.all(pending);
      try { await client.send(new sdk.AbortMultipartUploadCommand(params)); }
      catch (error) { console.warn('[storage] Could not abort multipart upload', error); }
    }

    return {
      advance,
      drain,
      abort,
      confirmed: () => confirmed,
      async waitForSlot() {
        while (!failure && pending.size >= concurrency) await Promise.race(pending);
        if (failure) throw failure;
      },
      async complete() {
        advance(size);
        await drain();
        if (controller.signal.aborted || confirmed !== size) throw new Error('Incomplete multipart upload');
        await client.send(new sdk.CompleteMultipartUploadCommand({ ...params, MultipartUpload: { Parts: parts } }));
      },
    };
  }

  async putBytes(key: string, bytes: Buffer): Promise<void> {
    await this.queue.mutate(key, async () => {
      const { sdk, client } = await this.connection;
      await client.send(new sdk.PutObjectCommand({ ...this.object(key), Body: bytes }));
    });
  }

  async size(key: string): Promise<number | null> {
    const queued = this.queue.size(key);
    if (queued !== undefined) return queued;
    const { sdk, client } = await this.connection;
    try {
      const result = await client.send(new sdk.HeadObjectCommand(this.object(key)));
      if (result.ContentLength === undefined) throw new Error('Missing object length');
      return result.ContentLength;
    } catch (error) {
      if (missing(error)) return null;
      // Some proxies forward HEAD as GET on cache misses, invalidating
      // the method-specific signature. Let the origin authorize a signed GET.
      if (this.settings.endpoint && error instanceof sdk.S3ServiceException && error.$metadata.httpStatusCode === 403) {
        return this.sizeFromRange(key);
      }
      throw error;
    }
  }

  private async sizeFromRange(key: string): Promise<number | null> {
    const { sdk, client } = await this.connection;
    try {
      const result = await client.send(new sdk.GetObjectCommand({ ...this.object(key), Range: 'bytes=0-0' }));
      // Never consume a whole object if the endpoint ignores Range.
      if (result.Body instanceof Readable) result.Body.destroy();
      if (result.$metadata.httpStatusCode === 200 && result.ContentLength !== undefined) return result.ContentLength;
      const total = /^bytes 0-0\/(\d+)$/.exec(result.ContentRange ?? '')?.[1];
      if (!total) throw new Error('Missing object length in S3 range response');
      return Number(total);
    } catch (error) {
      if (missing(error)) return null;
      // Only an empty object has no byte at offset zero.
      if (error instanceof sdk.S3ServiceException && error.$metadata.httpStatusCode === 416) return 0;
      // Garage may send InvalidRequest instead of 416 for an empty
      // object. Confirm the length rather than assuming every 400 is empty.
      if (error instanceof sdk.S3ServiceException && error.name === 'InvalidRequest' && error.$metadata.httpStatusCode === 400) {
        const body = await this.read(key);
        if (!body) return null;
        body.stream.destroy();
        return body.length;
      }
      throw error;
    }
  }

  async read(key: string, range?: ByteRange): Promise<StoredBody | null> {
    const queued = this.queue.read(key, range);
    if (queued) return queued;
    const { sdk, client } = await this.connection;
    try {
      const { Body, ContentRange, ContentLength } = await client.send(new sdk.GetObjectCommand({
        ...this.object(key), Range: range && `bytes=${range.start}-${range.end}`,
      }));
      if (!(Body instanceof Readable)) throw new Error('Missing object stream');
      if (range && !ContentRange?.startsWith(`bytes ${range.start}-${range.end}/`)) {
        Body.destroy();
        throw new Error('Unexpected S3 byte range');
      }
      const length = range ? range.end - range.start + 1 : ContentLength;
      if (length === undefined) {
        Body.destroy();
        throw new Error('Missing object length');
      }
      return { stream: Body, length };
    } catch (error) {
      if (missing(error)) return null;
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await this.queue.mutate(key, async () => {
      const { sdk, client } = await this.connection;
      await client.send(new sdk.DeleteObjectCommand(this.object(key)));
    }, true);
  }

  async list(): Promise<OrphanedFile[]> {
    const { sdk, client } = await this.connection;
    const { bucket, prefix } = this.settings;
    const files = this.queue.list();
    const queued = new Set(files.map(file => file.filename));
    const pages = sdk.paginateListObjectsV2({ client }, { Bucket: bucket, Prefix: prefix, Delimiter: '/' });
    for await (const page of pages) {
      for (const { Key, Size, LastModified } of page.Contents ?? []) {
        if (!Key?.startsWith(prefix)) continue;
        const filename = Key.slice(prefix.length);
        if (queued.has(filename) || !isUploadName(filename) || Size === undefined || !LastModified) continue;
        files.push({ filename, size: Size, modifiedAt: LastModified.getTime() });
      }
    }
    return files;
  }
}
