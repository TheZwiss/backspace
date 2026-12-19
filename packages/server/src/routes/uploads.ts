import type { FastifyInstance } from 'fastify';
import { uploadStore } from '../storage/index.js';
import { isUploadName, type ByteRange, type StoredBody } from '../storage/store.js';
import { sendError } from '../utils/httpErrors.js';
import { getDb, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import path from 'path';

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

function parseRange(value: string, size: number): ByteRange | undefined {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2]) || size === 0) return undefined;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : undefined;
}

export async function uploadRoutes(app: FastifyInstance): Promise<void> {
  // Fastify's automatic HEAD handler drains streams and replaces the size of
  // an undefined payload with zero. A metadata-only request needs neither.
  app.route<{ Params: { filename: string } }>({
    method: ['GET', 'HEAD'],
    exposeHeadRoute: false,
    url: '/api/uploads/:filename',
    async handler(request, reply) {
      const { filename } = request.params;
      if (!isUploadName(filename)) return sendError(reply, 404, 'file_not_found');

      const store = uploadStore();
      let size: number | null | undefined;
      let range: ByteRange | undefined;
      let body: StoredBody | null | undefined;
      try {
        if (request.method === 'HEAD' || request.headers.range !== undefined) {
          size = await store.size(filename);
          if (size === null) return sendError(reply, 404, 'file_not_found');
          if (request.headers.range !== undefined) {
            range = parseRange(request.headers.range, size);
            if (!range) return reply.code(416).header('Content-Range', `bytes */${size}`).send();
          }
        }
        if (request.method !== 'HEAD') {
          body = await store.read(filename, range);
          if (!body) return sendError(reply, 404, 'file_not_found');
          if (reply.raw.destroyed) {
            body.stream.destroy();
            return;
          }
        }
      } catch (error) {
        request.log.error({ err: error }, 'Failed to read upload');
        return sendError(reply, 500, 'internal_error');
      }

      // Get mimetype from DB, falling back to extension-based lookup for thumbnails/orphans
      const db = getDb();
      const attachment = db.select().from(schema.attachments).where(eq(schema.attachments.filename, filename)).get();
      const originalName = attachment?.originalName ?? filename;
      const mimetype = attachment?.mimetype
        ?? EXT_MIMETYPES[path.extname(filename).toLowerCase()]
        ?? 'application/octet-stream';

      // Set caching and security headers
      reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      reply.header('Content-Type', mimetype);
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'");
      reply.header('X-Frame-Options', 'DENY');

      // For non-media files and SVGs, force download instead of inline rendering
      const isSvg = mimetype === 'image/svg+xml';
      if (isSvg || (!mimetype.startsWith('image/') && !mimetype.startsWith('video/') && !mimetype.startsWith('audio/'))) {
        reply.header('Content-Disposition', `attachment; filename="${encodeURIComponent(originalName)}"`);
      }

      reply.header('Accept-Ranges', 'bytes');
      reply.header('Content-Length', range ? range.end - range.start + 1 : body?.length ?? size);
      if (range) {
        reply.header('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
        reply.code(206);
      }
      return reply.send(body?.stream);
    },
  });
}
