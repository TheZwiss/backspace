import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { EVENTS, Server as TusServer } from '@tus/server';
import { TusFileStore } from '../storage/tus.js';
import { config } from '../config.js';
import { getDb, schema } from '../db/index.js';
import { generateSnowflake } from '../utils/snowflake.js';
import { authenticate, verifyJwtAndUser, AuthError } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';
import {
  parseUploadMetadata,
  extractExtension,
  buildTusMetadata,
  isOwnerOfUpload,
  type UploadMetadata,
} from '../utils/tusHooks.js';
import {
  generateThumbnail,
  isResizableImage,
  probeImageDimensions,
  probeMediaMeta,
  generateVideoThumbnail,
} from '../utils/thumbnail.js';
import { discardUpload, publishUpload } from '../storage/publish.js';
import { attachmentProcessing } from '../storage/progress.js';
import { classifyVideoPlayable } from '../utils/mediaPlayable.js';
import { and, eq, inArray } from 'drizzle-orm';
import type { UploadReceipt, UploadStatus } from '@backspace/shared';
import fs from 'node:fs';
import path from 'node:path';

// ─── Per-user rate limit for upload creation (30 creates / min) ─────────────
const UPLOAD_CREATE_LIMIT = 30;
const UPLOAD_CREATE_WINDOW_MS = 60_000;
const createCounts = new Map<string, { count: number; windowStart: number }>();

function checkCreateRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = createCounts.get(userId);
  if (!entry || now - entry.windowStart > UPLOAD_CREATE_WINDOW_MS) {
    createCounts.set(userId, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= UPLOAD_CREATE_LIMIT) return false;
  entry.count += 1;
  return true;
}

// ─── Per-user rate limit for PATCH (slowloris defense, ~1000 / min / user) ──
// Production runs behind Caddy, so req.socket.remoteAddress is always
// 127.0.0.1 — keying on userId is the only meaningful identifier.
const PATCH_LIMIT = 1000;
const PATCH_WINDOW_MS = 60_000;
const patchCounts = new Map<string, { count: number; windowStart: number }>();

function withinPatchLimit(userId: string): boolean {
  const now = Date.now();
  const entry = patchCounts.get(userId);
  if (!entry || now - entry.windowStart > PATCH_WINDOW_MS) {
    patchCounts.set(userId, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= PATCH_LIMIT) return false;
  entry.count += 1;
  return true;
}

// ─── Periodic prune of stale rate-limit entries (every 60s) ─────────────────
let rateLimitPruneTimer: ReturnType<typeof setInterval> | null = null;
function startRateLimitPruner(): void {
  if (rateLimitPruneTimer) return;
  rateLimitPruneTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of createCounts) {
      if (now - v.windowStart > UPLOAD_CREATE_WINDOW_MS) createCounts.delete(k);
    }
    for (const [k, v] of patchCounts) {
      if (now - v.windowStart > PATCH_WINDOW_MS) patchCounts.delete(k);
    }
  }, 60_000);
  // Don't keep the event loop alive solely for this timer
  if (typeof rateLimitPruneTimer.unref === 'function') rateLimitPruneTimer.unref();
}

// ─── Derive mimetype from metadata filename, falling back to octet-stream ───
const EXT_MIMETYPES: Record<string, string> = {
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.avif': 'image/avif', '.tiff': 'image/tiff', '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.flac': 'audio/flac', '.aac': 'audio/aac', '.opus': 'audio/opus',
  '.pdf': 'application/pdf',
};

function mimetypeFromFilename(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  return EXT_MIMETYPES[ext] ?? 'application/octet-stream';
}

export async function filesRoutes(app: FastifyInstance): Promise<void> {
  // Ensure tus staging directory exists
  fs.mkdirSync(config.tusUploadDir, { recursive: true });
  startRateLimitPruner();

  const datastore = new TusFileStore({
    directory: config.tusUploadDir,
    expirationPeriodInMilliseconds: config.tusExpirationMs,
  });
  app.addHook('onClose', () => datastore.close());
  const tusServer = new TusServer({
    path: '/api/files',
    datastore,
    // The Location header is a path, never an absolute URL. An absolute one has
    // to be assembled from Host / X-Forwarded-Host, which is whatever the
    // fronting proxy chose to send: nginx's `$host` drops the port, so an
    // instance published on a custom port got a Location pointing at a port the
    // client never used (#44). tus-js-client resolves a relative Location
    // against the endpoint it uploaded to, which is the one origin guaranteed
    // to be right.
    relativeLocation: true,
    disableTerminationForFinishedUploads: true,

    // ── Auth: verify JWT on every incoming request ─────────────────────────
    async onIncomingRequest(req, _res, uploadId) {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw { status_code: 401, body: 'Missing or invalid authorization header' };
      }
      const token = authHeader.slice(7);
      let identity: { userId: string; username: string; homeInstance: string | null };
      try {
        identity = await verifyJwtAndUser(token);
      } catch (err) {
        if (err instanceof AuthError) {
          throw { status_code: err.statusCode, body: err.message };
        }
        throw { status_code: 401, body: 'Invalid or expired token' };
      }
      const userId = identity.userId;

      // Attach userId to the raw request so downstream hooks can read it.
      (req as NodeJS.Dict<unknown> & typeof req).userId = userId;

      // Ownership guard for any method that targets a specific upload by id.
      // PATCH/HEAD/DELETE/GET all leak or modify state otherwise:
      //  - DELETE: any authed user could cancel any upload
      //  - HEAD:   leaks Upload-Metadata (userId, snowflakeId, originalName)
      //  - GET:    streams partial file contents during the .tus staging window
      //  - PATCH:  writes bytes into someone else's upload
      const guarded = req.method === 'PATCH' || req.method === 'HEAD'
        || req.method === 'DELETE' || req.method === 'GET';
      if (guarded && uploadId) {
        // PATCH-specific slowloris/rate defense (per-user, see comment above).
        if (req.method === 'PATCH') {
          if (!withinPatchLimit(userId)) {
            throw { status_code: 429, body: 'PATCH rate limit exceeded' };
          }
        }

        let upload;
        try {
          upload = await tusServer.datastore.getUpload(uploadId);
        } catch (err: unknown) {
          // Let tus format 404 / 410 errors with status_code; let other
          // errors propagate so the caller sees the underlying failure.
          if (err !== null && typeof err === 'object' && 'status_code' in err) {
            throw err;
          }
          throw err;
        }
        if (!isOwnerOfUpload(upload.metadata as UploadMetadata, userId)) {
          throw { status_code: 403, body: 'Forbidden: you do not own this upload' };
        }
      }
    },

    // ── Upload create: assign snowflake + validate size + store userId ─────
    async onUploadCreate(req, res, upload) {
      const userId: string = (req as NodeJS.Dict<unknown> & typeof req).userId as string;

      // Per-user create rate limit
      if (!checkCreateRateLimit(userId)) {
        throw { status_code: 429, body: 'Upload creation rate limit exceeded' };
      }

      // Read dynamic upload limit from instance_settings, fall back to config
      const db = getDb();
      const settings = db
        .select({ maxUploadSizeBytes: schema.instanceSettings.maxUploadSizeBytes })
        .from(schema.instanceSettings)
        .where(eq(schema.instanceSettings.id, 1))
        .get();
      const maxSize = settings?.maxUploadSizeBytes ?? config.maxUploadSize;

      if (upload.size !== undefined && upload.size > maxSize) {
        throw { status_code: 413, body: 'File too large' };
      }

      // Extract originalName from existing metadata (decoded by tus already)
      const rawMetaHeader = req.headers['upload-metadata'] as string | undefined;
      const parsedMeta = parseUploadMetadata(rawMetaHeader ?? null);
      const originalName = parsedMeta.originalName ?? parsedMeta.filename;
      if (!originalName || !originalName.trim()) {
        throw {
          status_code: 400,
          body: 'Upload-Metadata missing required field: filename',
        };
      }

      // Assign snowflake and embed userId into tus metadata
      const snowflakeId = generateSnowflake();
      const augmented = buildTusMetadata({ snowflakeId, userId, originalName });

      // tus's metadata type is Record<string, string | null>. buildTusMetadata
      // returns UploadMetadata with optional fields; we filter undefined to
      // satisfy that constraint (all three fields are guaranteed strings here
      // since we just constructed them above).
      const mergedMetadata: Record<string, string | null> = {};
      for (const [k, v] of Object.entries({ ...upload.metadata, ...augmented })) {
        if (v !== undefined) mergedMetadata[k] = v;
      }

      return { res, metadata: mergedMetadata };
    },

    // Process the staged payload, publish it, then create the DB reference.
    async onUploadFinish(req, res, upload) {
      const requestUserId: string = (req as NodeJS.Dict<unknown> & typeof req).userId as string;
      const meta = upload.metadata ?? {};

      const snowflakeId = meta.snowflakeId ?? null;
      const storedUserId = meta.userId ?? null;
      const originalName = meta.originalName ?? 'upload';

      // Defense in depth: re-verify ownership
      if (!snowflakeId || !storedUserId || storedUserId !== requestUserId) {
        throw { status_code: 403, body: 'Forbidden: ownership mismatch' };
      }

      const ext = extractExtension(originalName);
      const filename = `${snowflakeId}${ext}`;
      const srcPath = path.join(config.tusUploadDir, upload.id);
      const mimetype = mimetypeFromFilename(originalName);

      // ── Media processing (on the still-staging file in .tus/) ────────────
      // Wrapped defensively: any failure here must not abort the upload —
      // we still want the file to land and get an attachments row, just
      // without thumb/dimensions/duration metadata.
      let stagedThumbName: string | null = null;
      let width: number | null = null;
      let height: number | null = null;
      let duration: number | null = null;
      // Tri-state web-playability for video (null = unknown/optimistic). Lets
      // the client render a download fallback for codecs the browser can't
      // decode (e.g. HEVC .mov) instead of a dead <video> stuck at 0:00.
      let playable: boolean | null = null;
      try {
        if (isResizableImage(mimetype)) {
          stagedThumbName = await generateThumbnail(srcPath, mimetype, config.tusUploadDir);
          const dims = await probeImageDimensions(srcPath);
          if (dims) {
            width = dims.width;
            height = dims.height;
          }
        } else if (mimetype.startsWith('video/')) {
          const videoThumb = await generateVideoThumbnail(srcPath, config.tusUploadDir);
          if (videoThumb) {
            stagedThumbName = videoThumb.thumbnailFilename;
            width = videoThumb.width;
            height = videoThumb.height;
          }
          const mediaMeta = await probeMediaMeta(srcPath, mimetype);
          if (mediaMeta) {
            duration = mediaMeta.duration ?? null;
            if (width === null && mediaMeta.width) width = mediaMeta.width;
            if (height === null && mediaMeta.height) height = mediaMeta.height;
            playable = classifyVideoPlayable(mimetype, mediaMeta.codec);
          }
        } else if (mimetype.startsWith('audio/')) {
          const mediaMeta = await probeMediaMeta(srcPath, mimetype);
          if (mediaMeta?.duration) duration = mediaMeta.duration;
        }
      } catch (err) {
        console.error('[files] Media processing failed (non-fatal):', err);
        // Reset to a clean baseline; if a partial thumb was written we
        // attempt to clean it up below.
        if (stagedThumbName) {
          try {
            fs.unlinkSync(path.join(config.tusUploadDir, stagedThumbName));
          } catch { /* ignore */ }
          stagedThumbName = null;
        }
        width = null; height = null; duration = null; playable = null;
      }

      const size = upload.size ?? fs.statSync(srcPath).size;
      const stagedThumb = stagedThumbName ? path.join(config.tusUploadDir, stagedThumbName) : null;
      let thumbnailFilename: string | null;
      try {
        const original = datastore.finish(upload.id, filename, srcPath, size);
        thumbnailFilename = await publishUpload(filename, srcPath, stagedThumb, original);
      } catch (error) {
        console.error('[files] Failed to store upload', error);
        // A completed tus session cannot accept another PATCH. Force a new
        // session on retry instead of advertising an unusable final offset.
        try { fs.unlinkSync(srcPath); } catch { /* staging sweep retries */ }
        throw { status_code: 500, body: 'Failed to store upload' };
      } finally {
        try { fs.unlinkSync(`${srcPath}.json`); } catch { /* staging sweep retries */ }
      }
      const now = Date.now();

      // ── Insert attachments row ───────────────────────────────────────────
      try {
        const db = getDb();
        db.insert(schema.attachments).values({
          id: snowflakeId,
          uploaderId: storedUserId,
          messageId: null,
          dmMessageId: null,
          filename,
          originalName,
          mimetype,
          size,
          thumbnailFilename,
          width,
          height,
          duration,
          playable,
          createdAt: now,
        }).run();
      } catch (err) {
        await discardUpload(filename);
        if (thumbnailFilename) await discardUpload(thumbnailFilename);
        throw err;
      }

      const attachment: UploadReceipt = {
        id: snowflakeId,
        messageId: '',
        filename,
        originalName,
        mimetype,
        size,
        thumbnailFilename: thumbnailFilename ?? undefined,
        width: width ?? undefined,
        height: height ?? undefined,
        duration: duration ?? undefined,
        playable,
        createdAt: now,
        processing: attachmentProcessing({ filename, thumbnailFilename, size }),
      };

      return {
        res,
        status_code: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attachment),
      };
    },
  });

  // Piggyback storage progress on authenticated PATCH acknowledgements.
  // tus sets its own CORS headers on the raw response, bypassing Fastify.
  tusServer.on(EVENTS.POST_RECEIVE, (_req, res, upload) => {
    const confirmed = datastore.confirmed(upload.id);
    if (confirmed === undefined || res.headersSent) return;
    res.setHeader('Upload-Storage-Bytes', confirmed);
    res.appendHeader('Access-Control-Expose-Headers', 'Upload-Storage-Bytes');
  });

  // Batch by instance so multiple staged files share a single poll. Omit
  // unknown and foreign IDs alike, even after the queue has drained.
  app.get<{ Querystring: { ids?: string } }>('/api/files/status', { preHandler: authenticate }, (request, reply) => {
    const raw = request.query.ids;
    const ids = typeof raw === 'string' ? raw.split(',') : [];
    if (!ids.length || ids.length > 50 || ids.some(id => !/^\d{1,20}$/.test(id))) {
      return sendError(reply, 400, 'validation_failed');
    }
    const { id, filename, thumbnailFilename, size, uploaderId } = schema.attachments;
    const rows = getDb().select({ id, filename, thumbnailFilename, size }).from(schema.attachments)
      .where(and(eq(uploaderId, request.userId), inArray(id, ids))).all();
    const statuses: UploadStatus[] = rows.map(row => ({ id: row.id, processing: attachmentProcessing(row) ?? null }));
    return reply.header('Cache-Control', 'private, no-store').send(statuses);
  });

  // Register the content-type parser that tus requires
  app.addContentTypeParser(
    'application/offset+octet-stream',
    (_request, _payload, done) => done(null),
  );

  // Delegate all /api/files and /api/files/* requests to tus.
  // reply.hijack() tells Fastify the response is being managed externally —
  // prevents lifecycle races (double-send, reply timing) under load.
  function handleTus(request: FastifyRequest, reply: FastifyReply) {
    reply.hijack();
    tusServer.handle(request.raw, reply.raw);
  }
  app.all('/api/files', handleTus);
  // Fast uploads can consume the entire general API allowance in seconds.
  // Give chunks a separate IP budget in addition to the per-user check above.
  const url = '/api/files/*';
  app.route({ url, method: app.supportedMethods.filter(method => method !== 'PATCH'), handler: handleTus });
  app.patch(url, { config: { rateLimit: { max: PATCH_LIMIT, timeWindow: PATCH_WINDOW_MS } } }, handleTus);
}
