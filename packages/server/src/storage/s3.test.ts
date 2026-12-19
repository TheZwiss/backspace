import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { buffer } from 'node:stream/consumers';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import sharp from 'sharp';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../db/schema.js';
import { config } from '../config.js';
import { signJwt } from '../utils/auth.js';
import { setWorkerId } from '../utils/snowflake.js';
import { resizeProfileImage } from '../utils/thumbnail.js';
import { deleteAttachmentFiles, drainUploadDeletions } from '../utils/fileCleanup.js';
import { filesRoutes } from '../routes/files.js';
import { uploadRoutes } from '../routes/uploads.js';
import { stickerRoutes } from '../routes/stickers.js';
import { cleanupStorage, getStorageStats } from '../utils/storageJanitor.js';
import * as storage from './index.js';
import { S3Store } from './s3.js';

const sqlite = new Database(':memory:');
const db = drizzle(sqlite, { schema });
vi.mock('../db/index.js', () => ({ getDb: () => db, getRawDb: () => sqlite, schema }));

// Exercise the real SDK's signing, path encoding, streaming and XML paginator
// against a loopback endpoint. No SDK method mocks or external bucket.
const objects = new Map<string, Buffer>();
const multipart = new Map<string, Buffer[]>();
const requests: string[] = [];
let refusePuts = false;
let refuseParts = false;
let holdWrites: Promise<void> | undefined;
let holdCompletion: Promise<void> | undefined;
const s3 = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url!, 'http://localhost');
  const key = decodeURIComponent(pathname.slice('/bucket/'.length));
  requests.push([req.method, pathname, req.headers.range].filter(Boolean).join(' '));
  if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 Credential=test-key/') ||
      !pathname.startsWith('/bucket') || key === 'chat/denied' ||
      (req.method === 'HEAD' && key.startsWith('chat/proxied'))) {
    res.writeHead(403).end();
    return;
  }
  if (searchParams.has('list-type')) {
    if (searchParams.get('prefix') !== 'chat/' || searchParams.get('delimiter') !== '/') {
      res.writeHead(400).end();
      return;
    }
    const second = searchParams.get('continuation-token') === 'more';
    const keys = [...objects.keys()];
    const page = second ? keys.slice(1) : keys.slice(0, 1);
    const entries = page.map(name => {
      const date = name === 'chat/fresh' ? new Date().toISOString() : '2020-01-01T00:00:00Z';
      return `<Contents><Key>${name}</Key><Size>${objects.get(name)!.length}</Size>` +
        `<LastModified>${date}</LastModified></Contents>`;
    }).join('');
    res.setHeader('content-type', 'application/xml');
    res.end(`<ListBucketResult><IsTruncated>${!second}</IsTruncated>${entries}` +
      (second ? '' : '<NextContinuationToken>more</NextContinuationToken>') + '</ListBucketResult>');
    return;
  }
  if (req.method === 'POST' && searchParams.has('uploads')) {
    multipart.set(key, []);
    res.end('<InitiateMultipartUploadResult><UploadId>session</UploadId></InitiateMultipartUploadResult>');
    return;
  }
  if (searchParams.get('uploadId') === 'session') {
    const parts = multipart.get(key);
    if (!parts) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === 'PUT') {
      const number = Number(searchParams.get('partNumber'));
      const bytes = await buffer(req);
      await holdWrites;
      if (refuseParts) {
        res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
        return;
      }
      parts[number - 1] = bytes;
      res.writeHead(200, { ETag: `"part-${number}"` }).end();
      return;
    }
    multipart.delete(key);
    if (req.method === 'DELETE') {
      res.writeHead(204).end();
      return;
    }
    const xml = (await buffer(req)).toString();
    await holdCompletion;
    const numbers = Array.from(xml.matchAll(/<PartNumber>(\d+)<\/PartNumber>/g), m => Number(m[1]));
    if (numbers.length !== parts.length || numbers.some((n, i) => n !== i + 1 || !xml.includes(`part-${n}`))) {
      res.writeHead(400).end('<Error><Code>InvalidPart</Code></Error>');
      return;
    }
    objects.set(key, Buffer.concat(parts));
    res.end('<CompleteMultipartUploadResult><ETag>"complete"</ETag></CompleteMultipartUploadResult>');
    return;
  }
  if (req.method === 'PUT') {
    if (refusePuts && key.endsWith('.png')) {
      res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
      return;
    }
    const bytes = await buffer(req);
    await holdWrites;
    objects.set(key, bytes);
    res.writeHead(200, { ETag: '"example"' }).end();
    return;
  }
  if (req.method === 'DELETE') {
    objects.delete(key);
    res.writeHead(204).end();
    return;
  }
  const bytes = objects.get(key);
  if (!bytes) {
    res.writeHead(404).end('<Error><Code>NoSuchKey</Code></Error>');
    return;
  }
  if (req.headers.range) {
    if (key === 'chat/proxied-garage-empty') {
      res.writeHead(400).end('<Error><Code>InvalidRequest</Code></Error>');
      return;
    }
    if (!bytes.length) {
      res.writeHead(416, { 'Content-Range': 'bytes */0' }).end('<Error><Code>InvalidRange</Code></Error>');
      return;
    }
    const [start, end] = req.headers.range.slice(6).split('-').map(Number);
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${bytes.length}` });
    res.end(bytes.subarray(start, end! + 1));
    return;
  }
  res.setHeader('content-length', bytes.length);
  res.end(bytes);
});

const app = Fastify();
const directory = mkdtempSync(path.join(tmpdir(), 'backspace-s3-'));
const queueRoot = mkdtempSync(path.join(tmpdir(), 'backspace-s3-queue-'));
const auth = { authorization: 'Bearer ' + signJwt({ userId: 'alice', username: 'alice' }) };
const original = { ...config };
let png: Buffer;

beforeAll(async () => {
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'test-key');
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test-secret');
  vi.stubEnv('AWS_SESSION_TOKEN', undefined);
  vi.stubEnv('AWS_PROFILE', undefined);
  s3.listen(0, '127.0.0.1');
  await once(s3, 'listening');
  const address = s3.address();
  if (!address || typeof address === 'string') throw new Error('Missing test port');
  Object.assign(config, {
    storage: {
      backend: 's3', bucket: 'bucket', prefix: 'chat/', region: 'us-east-1', forcePathStyle: true, uploadQueueBytes: 0,
      partSizeMiB: 32, uploadConcurrency: 4,
      endpoint: `http://127.0.0.1:${address.port}`,
    },
    uploadDir: directory,
    tusUploadDir: path.join(directory, '.tus'),
    domain: 'chat.test',
  } satisfies Partial<typeof config>);
  setWorkerId(1);
  migrate(db, { migrationsFolder: path.resolve('drizzle') });
  db.insert(schema.users).values({ id: 'alice', username: 'alice', passwordHash: 'x', createdAt: 1 }).run();
  db.insert(schema.users).values({ id: 'bob', username: 'bob', passwordHash: 'x', createdAt: 1 }).run();
  await app.register(filesRoutes);
  await app.register(uploadRoutes);
  await app.register(stickerRoutes);
  png = await sharp({ create: { width: 1024, height: 128, channels: 3, background: 'red' } }).png().toBuffer();
});

beforeEach(() => {
  objects.clear();
  multipart.clear();
  requests.length = 0;
  refusePuts = false;
  refuseParts = false;
  sqlite.exec('DELETE FROM attachments');
});

afterAll(async () => {
  await app.close();
  s3.close();
  sqlite.close();
  Object.assign(config, original);
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
  rmSync(queueRoot, { recursive: true, force: true });
});

const headers = { ...auth, 'tus-resumable': '1.0.0' };
const partSize = 5 * 1024 * 1024;
async function createUpload(size: number, name: string, server = app) {
  const create = await server.inject({ method: 'POST', url: '/api/files', headers: {
    ...headers, 'upload-length': String(size), 'content-length': '0',
    'upload-metadata': 'filename ' + Buffer.from(name).toString('base64'),
  } });
  expect(create.statusCode).toBe(201);
  return String(create.headers.location);
}

function patch(url: string, offset: number, payload: Buffer, server = app) {
  return server.inject({ method: 'PATCH', url, payload, headers: {
    ...headers, 'upload-offset': String(offset), 'content-type': 'application/offset+octet-stream',
    'content-length': String(payload.length),
  } });
}

async function upload() {
  return patch(await createUpload(png.length, 'photo.png'), 0, png);
}

describe('private S3 uploads', () => {
  it('keeps chunk requests separate from the general HTTP rate limit', async () => {
    const limited = Fastify();
    await limited.register(rateLimit, { max: 2, timeWindow: '1 minute' });
    await limited.register(filesRoutes);
    limited.get('/ping', async () => 'ok');
    try {
      const url = await createUpload(4, 'test.bin', limited);
      for (let i = 0; i < 4; i++) {
        expect((await patch(url, i, Buffer.of(i), limited)).statusCode).toBe(i < 3 ? 204 : 200);
      }
      expect((await limited.inject('/ping')).statusCode).toBe(200);
      expect((await limited.inject('/ping')).statusCode).toBe(429);
    } finally {
      await limited.close();
    }
  });

  it('serves a queued attachment before S3 responds, then hands off to the bucket', async () => {
    if (config.storage.backend !== 's3') throw new Error('Expected S3 config');
    const store = new S3Store({ ...config.storage, uploadQueueBytes: partSize * 3, uploadConcurrency: 1 }, queueRoot);
    const mock = vi.spyOn(storage, 'uploadStore').mockReturnValue(store);
    store.queue.start();
    let release!: () => void;
    holdWrites = new Promise<void>(resolve => { release = resolve; });
    let complete!: () => void;
    holdCompletion = new Promise<void>(resolve => { complete = resolve; });
    try {
      const data = Buffer.concat([Buffer.alloc(partSize, 1), Buffer.alloc(partSize, 2), Buffer.alloc(123, 3)]);
      const url = await createUpload(data.length, 'queued.bin');
      const first = await patch(url, 0, data.subarray(0, partSize));
      expect(first.statusCode).toBe(204);
      expect(first.headers['upload-storage-bytes']).toBe('0');
      expect(String(first.headers['access-control-expose-headers'])).toContain('Upload-Storage-Bytes');
      await vi.waitFor(() => expect(requests.some(r => r.startsWith('PUT '))).toBe(true));
      expect((await patch(url, partSize, data.subarray(partSize, 2 * partSize))).statusCode).toBe(204);
      expect(store.queue.list()).toEqual([]);
      expect(db.select().from(schema.attachments).all()).toEqual([]);
      const response = await patch(url, 2 * partSize, data.subarray(2 * partSize));
      expect(response.statusCode).toBe(200);
      const { id, filename, processing } = response.json();
      expect(processing).toEqual({ loaded: 0, total: data.length, retrying: false });
      const status = '/api/files/status?ids=' + id;
      expect((await app.inject({ url: status })).statusCode).toBe(401);
      const bob = { authorization: 'Bearer ' + signJwt({ userId: 'bob', username: 'bob' }) };
      expect((await app.inject({ url: status, headers: bob })).json()).toEqual([]);
      const pending = await app.inject({ url: status + ',123', headers: auth });
      expect(pending.headers['cache-control']).toContain('no-store');
      expect(pending.json()).toEqual([{ id, processing }]);
      expect((await app.inject({ url: status + ',invalid', headers: auth })).statusCode).toBe(400);
      const file = '/api/uploads/' + filename;
      expect(objects.size).toBe(0);
      expect(readdirSync(config.tusUploadDir)).toEqual([]);
      expect((await app.inject({ url: file, method: 'HEAD' })).headers['content-length']).toBe(String(data.length));
      expect((await app.inject({ url: file })).rawPayload.equals(data)).toBe(true);
      const range = await app.inject({ url: file, headers: { range: 'bytes=-5' } });
      expect(range.statusCode).toBe(206);
      expect(range.rawPayload).toEqual(data.subarray(-5));
      expect(await getStorageStats()).toMatchObject({ totalFiles: 1, referencedSize: data.length });
      expect(requests.some(req => req.startsWith('HEAD ') || req.startsWith('GET /bucket/chat/'))).toBe(false);
      release();
      await vi.waitFor(() => expect(store.processing(filename)?.loaded).toBe(data.length));
      expect((await app.inject({ url: status, headers: auth })).json()).toEqual([
        { id, processing: { loaded: data.length, total: data.length, retrying: false } },
      ]);
      complete();
      await vi.waitFor(() => expect(store.queue.list()).toEqual([]));
      expect((await app.inject({ url: status, headers: auth })).json()).toEqual([{ id, processing: null }]);
      expect(objects.get('chat/' + filename)?.equals(data)).toBe(true);
      expect(requests.filter(r => r.startsWith('PUT '))).toHaveLength(3);
      expect(await getStorageStats()).toMatchObject({ totalFiles: 1, referencedSize: data.length });
    } finally {
      release();
      complete();
      holdCompletion = undefined;
      holdWrites = undefined;
      await store.queue.stop();
      mock.mockRestore();
    }
  });

  it('reports confirmed parts on PATCH and reuses them when the staged file moves into the queue', async () => {
    if (config.storage.backend !== 's3') throw new Error('Expected S3 config');
    const store = new S3Store({ ...config.storage, uploadQueueBytes: 3 * partSize }, queueRoot);
    const mock = vi.spyOn(storage, 'uploadStore').mockReturnValue(store);
    store.queue.start();
    let release!: () => void;
    try {
      const data = Buffer.concat([Buffer.alloc(partSize, 7), Buffer.alloc(partSize, 8), Buffer.alloc(123, 9)]);
      const url = await createUpload(data.length, 'overlap.bin');
      expect((await patch(url, 0, data.subarray(0, partSize))).statusCode).toBe(204);
      let offset = partSize;
      // Tiny PATCHes probe the response header without completing another part.
      await vi.waitFor(async () => {
        const ack = await patch(url, offset, data.subarray(offset, offset + 1));
        offset++;
        expect(ack.headers['upload-storage-bytes']).toBe(String(partSize));
      }, { timeout: 4000 });
      expect(objects.size).toBe(0);
      expect(store.queue.list()).toEqual([]);
      holdWrites = new Promise(resolve => { release = resolve; });
      const response = await patch(url, offset, data.subarray(offset));
      expect(response.statusCode).toBe(200);
      expect(response.json().processing.loaded).toBe(partSize);
      release();
      await vi.waitFor(() => expect(store.queue.list()).toEqual([]));
      expect(objects.get('chat/' + response.json().filename)?.equals(data)).toBe(true);
      expect(requests.filter(r => r.startsWith('PUT '))).toHaveLength(3);
      expect(requests.filter(r => r.startsWith('POST '))).toHaveLength(2);
    } finally {
      release?.();
      holdWrites = undefined;
      await store.queue.stop();
      mock.mockRestore();
    }
  });

  it('keeps the tus offset after early S3 failure and replays the complete local file', async () => {
    if (config.storage.backend !== 's3') throw new Error('Expected S3 config');
    const store = new S3Store({ ...config.storage, uploadQueueBytes: 2 * partSize }, queueRoot);
    const mock = vi.spyOn(storage, 'uploadStore').mockReturnValue(store);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.queue.start();
    try {
      const data = Buffer.alloc(partSize + 123, 42);
      const url = await createUpload(data.length, 'offline.bin');
      refuseParts = true;
      expect((await patch(url, 0, data.subarray(0, partSize))).statusCode).toBe(204);
      await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Early multipart upload failed'), expect.any(Error),
      ), { timeout: 4000 });
      expect(multipart.size).toBe(0);
      expect((await app.inject({ method: 'HEAD', url, headers })).headers['upload-offset']).toBe(String(partSize));
      refuseParts = false;
      const response = await patch(url, partSize, data.subarray(partSize));
      expect(response.statusCode).toBe(200);
      await vi.waitFor(() => expect(store.queue.list()).toEqual([]));
      expect(objects.get('chat/' + response.json().filename)?.equals(data)).toBe(true);
    } finally {
      refuseParts = false;
      await store.queue.stop();
      warn.mockRestore();
      mock.mockRestore();
    }
  });

  it('reserves the full size across uploads, falls back to multipart when full, and releases on DELETE', async () => {
    if (config.storage.backend !== 's3') throw new Error('Expected S3 config');
    const size = partSize + 1;
    const store = new S3Store({ ...config.storage, uploadQueueBytes: size }, queueRoot);
    const mock = vi.spyOn(storage, 'uploadStore').mockReturnValue(store);
    store.queue.start();
    try {
      const chunk = Buffer.alloc(partSize);
      const first = await createUpload(size, 'first.bin');
      const second = await createUpload(size, 'second.bin');
      expect((await patch(first, 0, chunk)).statusCode).toBe(204);
      await vi.waitFor(() => expect(multipart.size).toBe(1));
      expect((await patch(second, 0, chunk)).statusCode).toBe(204);
      expect(multipart.size).toBe(2);
      expect((await app.inject({ method: 'DELETE', url: second, headers })).statusCode).toBe(204);
      expect((await app.inject({ method: 'DELETE', url: first, headers })).statusCode).toBe(204);
      expect(multipart.size).toBe(0);
      const third = await createUpload(size, 'third.bin');
      expect((await patch(third, 0, chunk)).statusCode).toBe(204);
      await vi.waitFor(() => expect(multipart.size).toBe(1));
      expect((await app.inject({ method: 'DELETE', url: third, headers })).statusCode).toBe(204);
      expect(multipart.size).toBe(0);
    } finally {
      await store.queue.stop();
      mock.mockRestore();
    }
  });

  it('sends full parts before the last PATCH and publishes once, even across unaligned chunks', async () => {
    const data = Buffer.concat([Buffer.alloc(partSize, 1), Buffer.alloc(partSize, 2), Buffer.alloc(123, 3)]);
    const url = await createUpload(data.length, 'parts.bin');
    expect((await patch(url, 0, data.subarray(0, 1000))).statusCode).toBe(204);
    expect(multipart.size).toBe(0);
    const offset = partSize + 1234;
    expect((await patch(url, 1000, data.subarray(1000, offset))).statusCode).toBe(204);
    await vi.waitFor(() => expect([...multipart.values()][0]?.[0]?.length).toBe(partSize));
    expect((await app.inject({ method: 'HEAD', url, headers })).headers['upload-offset']).toBe(String(offset));
    expect(objects.size).toBe(0);
    expect(db.select().from(schema.attachments).all()).toEqual([]);
    const response = await patch(url, offset, data.subarray(offset));
    expect(response.statusCode).toBe(200);
    expect(objects.get('chat/' + response.json().filename)?.equals(data)).toBe(true);
    expect(requests.filter(r => r.startsWith('PUT '))).toHaveLength(3);
    expect(multipart.size).toBe(0);
    expect(readdirSync(config.tusUploadDir)).toEqual([]);
  });

  it('aborts uploaded parts on DELETE without publishing the partial file', async () => {
    const url = await createUpload(partSize + 1, 'cancel.bin');
    expect((await patch(url, 0, Buffer.alloc(partSize))).statusCode).toBe(204);
    expect(multipart.size).toBe(1);
    expect((await app.inject({ method: 'DELETE', url, headers })).statusCode).toBe(204);
    expect(multipart.size).toBe(0);
    expect(objects.size).toBe(0);
    expect(readdirSync(config.tusUploadDir)).toEqual([]);
  });

  it('waits for the full 32 MiB part with a single direct upload slot', async () => {
    if (config.storage.backend !== 's3') throw new Error('Expected S3 config');
    const store = new S3Store({ ...config.storage, uploadConcurrency: 1 }, queueRoot);
    const mock = vi.spyOn(storage, 'uploadStore').mockReturnValue(store);
    const mib = 1024 * 1024;
    try {
      const url = await createUpload(64 * mib, 'large.bin');
      expect((await patch(url, 0, Buffer.alloc(32 * mib))).statusCode).toBe(204);
      // One slot means the PATCH cannot return before the PUT finishes.
      expect([...multipart.values()][0]?.map(part => part.length)).toEqual([32 * mib]);
      expect((await app.inject({ method: 'DELETE', url, headers })).statusCode).toBe(204);
      expect(multipart.size).toBe(0);
    } finally {
      mock.mockRestore();
    }
  });

  it('replays the staged prefix after restart, keeping the browser resume offset', async () => {
    const first = Fastify();
    await first.register(filesRoutes);
    const data = Buffer.alloc(partSize * 3, 42);
    const url = await createUpload(data.length, 'restart.bin', first);
    expect((await patch(url, 0, data.subarray(0, partSize), first)).statusCode).toBe(204);
    await first.close();
    expect(multipart.size).toBe(0);
    expect((await app.inject({ method: 'HEAD', url, headers })).headers['upload-offset']).toBe(String(partSize));
    expect((await patch(url, partSize, data.subarray(partSize, 2 * partSize))).statusCode).toBe(204);
    const response = await patch(url, 2 * partSize, data.subarray(2 * partSize));
    expect(response.statusCode).toBe(200);
    expect(objects.get('chat/' + response.json().filename)?.equals(data)).toBe(true);
    expect(multipart.size).toBe(0);
  });

  it('retains the acknowledged offset on a part failure and aborts a failed final upload', async () => {
    const url = await createUpload(4 * partSize + 1, 'failure.bin');
    refuseParts = true;
    const chunk = Buffer.alloc(partSize);
    expect((await patch(url, 0, chunk)).statusCode).toBe(204);
    expect((await patch(url, partSize, Buffer.alloc(3 * partSize))).statusCode).toBe(503);
    expect(multipart.size).toBe(0);
    expect((await app.inject({ method: 'HEAD', url, headers })).headers['upload-offset']).toBe(String(partSize));
    refuseParts = false;
    expect((await patch(url, partSize, Buffer.alloc(3 * partSize))).statusCode).toBe(204);
    refuseParts = true;
    expect((await patch(url, 4 * partSize, Buffer.of(1))).statusCode).toBe(500);
    expect(multipart.size).toBe(0);
    expect(objects.size).toBe(0);
    expect(db.select().from(schema.attachments).all()).toEqual([]);
    expect(readdirSync(config.tusUploadDir)).toEqual([]);
  });

  it('publishes the original and thumbnail, serves ranges, and replaces resized images', async () => {
    const response = await upload();
    expect(response.statusCode).toBe(200);
    const { filename, thumbnailFilename } = response.json();
    expect(objects.get('chat/' + filename)).toEqual(png);
    expect(objects.has('chat/' + thumbnailFilename)).toBe(true);
    expect(readdirSync(directory)).toEqual(['.tus']);
    expect(readdirSync(config.tusUploadDir)).toEqual([]);
    const url = '/api/uploads/' + filename;
    const full = await app.inject({ url });
    expect(full.rawPayload).toEqual(png);
    expect(full.headers['content-security-policy']).toContain("default-src 'none'");
    expect(full.headers['content-type']).toBe('image/png');
    const head = await app.inject({ method: 'HEAD', url });
    expect(head.headers['content-length']).toBe(String(png.length));
    expect(head.body).toBe('');
    expect(requests.at(-1)).toMatch(/^HEAD /);
    const range = await app.inject({ url, headers: { range: 'bytes=-5' } });
    expect(range.statusCode).toBe(206);
    expect(range.rawPayload).toEqual(png.subarray(-5));
    expect(requests.at(-1)).toContain(`bytes=${png.length - 5}-${png.length - 1}`);
    expect((await app.inject({ url, headers: { range: 'bytes=9999999-' } })).statusCode).toBe(416);
    await resizeProfileImage(filename, 'avatar');
    expect((await sharp(objects.get('chat/' + filename)).metadata()).width).toBe(256);
    expect(readdirSync(config.tusUploadDir)).toEqual([]);
  });

  it('does not acknowledge or record a failed PUT and rolls back its thumbnail', async () => {
    refusePuts = true;
    const response = await upload();
    expect(response.statusCode).toBe(500);
    expect(db.select().from(schema.attachments).all()).toEqual([]);
    expect(requests.some(r => r.startsWith('DELETE ') && r.endsWith('_thumb.webp'))).toBe(true);
    expect(objects.size).toBe(0);
    expect(readdirSync(config.tusUploadDir)).toEqual([]);
  });

  it('rolls back both objects on a failed SQLite insert', async () => {
    sqlite.exec("CREATE TRIGGER refuse BEFORE INSERT ON attachments BEGIN SELECT RAISE(FAIL, 'refused'); END");
    try {
      expect((await upload()).statusCode).toBe(500);
      expect(objects.size).toBe(0);
      expect(requests.filter(r => r.startsWith('DELETE '))).toHaveLength(2);
    } finally {
      sqlite.exec('DROP TRIGGER refuse');
    }
  });

  it('distinguishes missing objects from denied requests and blocks path escapes', async () => {
    expect((await app.inject({ url: '/api/uploads/missing' })).statusCode).toBe(404);
    const denied = await app.inject({ url: '/api/uploads/denied' });
    expect(denied.statusCode).toBe(500);
    expect(denied.json().code).toBe('internal_error');
    const count = requests.length;
    expect((await app.inject({ url: '/api/uploads/stickers%2Fsecret.webp' })).statusCode).toBe(404);
    await expect(storage.uploadStore().remove('../private')).rejects.toThrow('Invalid upload key');
    expect(requests).toHaveLength(count);
  });

  it('handles a proxy rejecting signed HEAD while preserving missing and denied results', async () => {
    objects.set('chat/proxied.png', png);
    objects.set('chat/proxied-empty', Buffer.alloc(0));
    objects.set('chat/proxied-garage-empty', Buffer.alloc(0));
    const url = '/api/uploads/proxied.png';
    const head = await app.inject({ method: 'HEAD', url });
    expect(head.statusCode).toBe(200);
    expect(head.headers['content-length']).toBe(String(png.length));
    expect(requests.at(-1)).toBe('GET /bucket/chat/proxied.png bytes=0-0');
    const range = await app.inject({ url, headers: { range: 'bytes=10-19' } });
    expect(range.statusCode).toBe(206);
    expect(range.rawPayload).toEqual(png.subarray(10, 20));
    expect(await storage.uploadStore().size('proxied-empty')).toBe(0);
    expect(await storage.uploadStore().size('proxied-garage-empty')).toBe(0);
    expect(await storage.uploadStore().size('proxied-missing')).toBeNull();
    await expect(storage.uploadStore().size('denied')).rejects.toMatchObject({ $metadata: { httpStatusCode: 403 } });
  });

  it('paginates stats and confines dry-run and live cleanup to unreferenced uploads', async () => {
    objects.set('chat/1.png', png);
    objects.set('chat/2.png', png);
    objects.set('chat/stickers/3.webp', png);
    objects.set('elsewhere/4.png', png);
    db.update(schema.users).set({ avatar: '1.png' }).run();
    expect(await getStorageStats()).toMatchObject({ totalFiles: 2, orphanedFiles: 1 });
    expect(await cleanupStorage(true)).toMatchObject({ deletedFiles: 1, freedBytes: png.length });
    expect(objects.size).toBe(4);
    expect(await cleanupStorage(false)).toMatchObject({ deletedFiles: 1, errors: [] });
    expect([...objects.keys()]).toEqual(['chat/1.png', 'chat/stickers/3.webp', 'elsewhere/4.png']);
  });

  it('protects fresh objects and reports failed deletes without counting freed space', async () => {
    objects.set('chat/fresh', png);
    objects.set('chat/denied', png);
    const result = await cleanupStorage(false);
    expect(result).toMatchObject({ deletedFiles: 0, freedBytes: 0 });
    expect(result.errors).toHaveLength(1);
    expect(requests.filter(r => r.startsWith('DELETE '))).toEqual(['DELETE /bucket/chat/denied']);
    expect(objects.size).toBe(2);
  });

  it('finishes queued message and thumbnail deletions without deleting peer URL basenames', async () => {
    objects.set('chat/1.png', png);
    objects.set('chat/1_thumb.webp', png);
    objects.set('chat/2.png', png);
    deleteAttachmentFiles([{ filename: '1.png' }, { filename: 'https://peer.test/api/uploads/2.png' }]);
    await drainUploadDeletions();
    expect([...objects.keys()]).toEqual(['chat/2.png']);
  });

  it('removes stale unlinked rows and retries any leftover objects on the next sweep', async () => {
    const response = await upload();
    const { filename, thumbnailFilename } = response.json();
    db.update(schema.attachments).set({ createdAt: 1 }).run();
    expect(await cleanupStorage(true)).toMatchObject({ deletedAttachmentRecords: 1 });
    expect(objects.size).toBe(2);
    const failure = vi.spyOn(storage.uploadStore(), 'remove').mockRejectedValueOnce(new Error('temporarily offline'));
    try {
      const failed = await cleanupStorage(false);
      expect(failed.errors).toHaveLength(1);
      expect(failed.freedBytes).toBe(0);
      expect(objects.has('chat/' + filename)).toBe(true);
      expect(objects.has('chat/' + thumbnailFilename)).toBe(true);
    } finally {
      failure.mockRestore();
    }
    expect(await cleanupStorage(false)).toMatchObject({ deletedFiles: 2, errors: [] });
    expect(objects.size).toBe(0);
  });

  it('stores, serves and reclaims unreferenced stickers through the same bucket', async () => {
    const post = await app.inject({ url: '/api/stickers', method: 'POST', headers: auth,
      payload: { name: 'Red', image: png.toString('base64') } });
    expect(post.statusCode).toBe(200);
    const { id } = post.json();
    const url = `/api/stickers/assets/${id}.webp`;
    const response = await app.inject({ url });
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(objects.get(`chat/stickers/${id}.webp`));
    await app.inject({ method: 'DELETE', url: '/api/stickers/' + id, headers: auth });
    db.update(schema.stickerAssets).set({ createdAt: 1 }).run();
    expect(await cleanupStorage(false)).toMatchObject({ deletedFiles: 1, errors: [] });
    expect(objects.size).toBe(0);
  });
});
