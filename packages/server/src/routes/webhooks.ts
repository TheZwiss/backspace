import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, count, eq } from 'drizzle-orm';
import { MAX_MESSAGE_LENGTH, type ChannelWebhook } from '@backspace/shared';
import { MAX_CHANNEL_WEBHOOKS } from '@backspace/shared/src/constants.js';
import { config } from '../config.js';
import { getDb, schema } from '../db/index.js';
import { authenticate } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';
import { hasPermission, PermissionBits } from '../utils/permissions.js';
import { generateSnowflake } from '../utils/snowflake.js';
import { deleteAttachmentByFilename } from '../utils/fileCleanup.js';
import { uploadedAvatarFilename, slackPayload, webhookPayload, webhookSettings } from '../utils/webhookPayload.js';
import { connectionManager } from '../ws/handler.js';
import { hydrateChannelMessages } from './messages.js';

const { webhooks, channels, users } = schema;
const manage = PermissionBits.VIEW_CHANNEL | PermissionBits.MANAGE_WEBHOOKS;
const issue = manage | PermissionBits.SEND_MESSAGES;
const collection = '/api/channels/:channelId/webhooks';
const item = collection + '/:id';
type ChannelParams = { channelId: string };
type ItemParams = ChannelParams & { id: string };

function metadata(row: typeof webhooks.$inferSelect): ChannelWebhook {
  const { id, channelId, name, avatarUrl, createdAt } = row;
  return { id, channelId, name, avatarUrl, createdAt };
}

function digest(token: string) {
  return createHash('sha256').update(token).digest();
}

// Existing rows hold a digest of a previously issued token. Binding a
// repeatable URL to that value lets managers copy it without invalidating
// integrations that still use the original URL.
function copyToken(row: typeof webhooks.$inferSelect) {
  return createHmac('sha256', config.jwtSecret)
    .update(`backspace:webhook-url:v1:${row.id}:${row.tokenHash}`)
    .digest('base64url');
}

function acceptsToken(row: typeof webhooks.$inferSelect, token: string) {
  const supplied = digest(token);
  if (timingSafeEqual(supplied, digest(copyToken(row)))) return true;
  return !row.tokenHash.startsWith('v1:') && timingSafeEqual(supplied, Buffer.from(row.tokenHash, 'hex'));
}

function authorize(bits: bigint) {
  return async (request: FastifyRequest<{ Params: ChannelParams }>, reply: FastifyReply) => {
    const { channelId } = request.params;
    const channel = getDb().select().from(channels).where(eq(channels.id, channelId)).get();
    if (channel?.type !== 'text') return sendError(reply, 404, 'channel_not_found');
    if (!hasPermission(request.userId, channel.spaceId, bits, channelId)) {
      return sendError(reply, 403, 'forbidden');
    }
  };
}

// Claim only a fresh upload owned by the manager. Once saved, the webhook
// and its historical messages own the file through their avatar paths.
function checkAvatarUpload(filename: string, userId: string) {
  const attachment = getDb().select().from(schema.attachments)
    .where(eq(schema.attachments.filename, filename)).get();
  if (!attachment || attachment.messageId || attachment.dmMessageId) return 'attachment_invalid';
  if (attachment.uploaderId !== userId) return 'attachment_not_owned';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(attachment.mimetype)) return 'icon_not_image';
  if (attachment.size > 1024 * 1024) return 'icon_too_large';
  return null;
}

function inChannel({ channelId, id }: ItemParams) {
  return and(eq(webhooks.id, id), eq(webhooks.channelId, channelId));
}

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  const managers = { preHandler: [authenticate, authorize(manage)] };
  const issuers = { preHandler: [authenticate, authorize(issue)] };

  app.get<{ Params: ChannelParams }>(collection, managers, async (request) => {
    return getDb().select().from(webhooks).where(eq(webhooks.channelId, request.params.channelId)).all().map(metadata);
  });

  app.post<{ Params: ChannelParams }>(collection, issuers, async (request, reply) => {
    const settings = webhookSettings(request.body, undefined, true);
    if (!settings) return sendError(reply, 400, 'invalid_body');
    const { channelId } = request.params;
    const db = getDb();
    const total = db.select({ n: count() }).from(webhooks).where(eq(webhooks.channelId, channelId)).get()!;
    if (total.n >= MAX_CHANNEL_WEBHOOKS) return sendError(reply, 409, 'validation_failed');

    const filename = uploadedAvatarFilename(settings.avatarUrl);
    const problem = filename && checkAvatarUpload(filename, request.userId);
    if (problem) return sendError(reply, problem === 'attachment_not_owned' ? 403 : 400, problem, { max: 1 });
    const row = db.insert(webhooks).values({
      ...settings, id: generateSnowflake(), channelId, issuerId: request.userId,
      tokenHash: 'v1:' + randomBytes(32).toString('hex'), createdAt: Date.now(),
    }).returning().get();
    if (filename) deleteAttachmentByFilename(filename);
    return reply.header('Cache-Control', 'no-store').code(201).send({ ...metadata(row), token: copyToken(row) });
  });

  app.post<{ Params: ItemParams }>(item + '/token', issuers, async (request, reply) => {
    const row = getDb().select().from(webhooks).where(inChannel(request.params)).get();
    if (!row) return sendError(reply, 404, 'not_found');
    return reply.header('Cache-Control', 'no-store').send({ token: copyToken(row) });
  });

  app.patch<{ Params: ItemParams }>(item, managers, async (request, reply) => {
    const db = getDb();
    const where = inChannel(request.params);
    const row = db.select().from(webhooks).where(where).get();
    if (!row) return sendError(reply, 404, 'not_found');
    const settings = webhookSettings(request.body, row, true);
    if (!settings) return sendError(reply, 400, 'invalid_body');
    const filename = settings.avatarUrl !== row.avatarUrl ? uploadedAvatarFilename(settings.avatarUrl) : undefined;
    const problem = filename && checkAvatarUpload(filename, request.userId);
    if (problem) return sendError(reply, problem === 'attachment_not_owned' ? 403 : 400, problem, { max: 1 });
    const updated = db.update(webhooks).set(settings).where(where).returning().get();
    if (filename) deleteAttachmentByFilename(filename);
    return metadata(updated);
  });

  app.post<{ Params: ItemParams }>(item + '/rotate', issuers, async (request, reply) => {
    const row = getDb().update(webhooks).set({
      tokenHash: 'v1:' + randomBytes(32).toString('hex'), issuerId: request.userId,
    }).where(inChannel(request.params)).returning().get();
    if (!row) return sendError(reply, 404, 'not_found');
    return reply.header('Cache-Control', 'no-store').send({ ...metadata(row), token: copyToken(row) });
  });

  app.delete<{ Params: ItemParams }>(item, managers, async (request, reply) => {
    const result = getDb().delete(webhooks).where(inChannel(request.params)).run();
    if (!result.changes) return sendError(reply, 404, 'not_found');
    return { success: true };
  });

  // Legacy Slack integrations send form-encoded payload=<JSON>.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (request, body, done) => {
    if (request.routeOptions.url !== '/api/webhooks/:id/:token/slack') return done(null, null);
    try {
      done(null, JSON.parse(new URLSearchParams(body.toString()).get('payload') ?? 'null'));
    } catch {
      done(null, null);
    }
  });

  for (const slack of [false, true]) {
    const path = slack ? '/api/webhooks/:id/:token/slack' : '/api/webhooks/:id/:token';
    app.post<{ Params: { id: string; token: string }; Querystring: { wait?: string } }>(path, {
      bodyLimit: 128 * 1024,
      config: { rateLimit: { max: 5, timeWindow: '5 seconds' } },
    }, async (request, reply) => {
      const db = getDb();
      const { id, token } = request.params;
      const hook = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
      if (!hook || !acceptsToken(hook, token)) {
        return sendError(reply, 404, 'not_found');
      }
      const { channelId, issuerId } = hook;
      const channel = db.select().from(channels).where(eq(channels.id, channelId)).get();
      const issuer = db.select().from(users).where(eq(users.id, issuerId)).get();
      if (channel?.type !== 'text' || !issuer || issuer.isDeleted ||
          !hasPermission(issuerId, channel.spaceId, issue, channelId)) {
        return sendError(reply, 403, 'forbidden');
      }

      const messageId = generateSnowflake();
      const createdAt = Date.now();
      const payload = webhookPayload(slack ? slackPayload(request.body) : request.body, hook, messageId, createdAt);
      if (payload.error) {
        return sendError(reply, payload.error === 'forbidden' ? 403 : 400, payload.error,
          payload.error === 'content_too_long' ? { max: MAX_MESSAGE_LENGTH } : undefined);
      }

      const row = db.transaction(tx => {
        // messages.user_id has a mandatory users FK. Share one non-login
        // tombstone across all hooks, never granting a human author rights.
        tx.insert(users).values({
          id: 'webhook', username: '[webhook]', passwordHash: '', isDeleted: 1, discoverable: 0, createdAt,
        }).onConflictDoNothing({ target: users.id }).run();
        return tx.insert(schema.messages).values({
          id: messageId, channelId, userId: 'webhook', content: payload.content, createdAt,
          webhook: { id, ...payload.settings, embeds: payload.embeds, webhookName: hook.name },
        }).returning().get();
      });
      const [message] = hydrateChannelMessages(channelId, [row]);
      if (!message) return sendError(reply, 500, 'message_lookup_failed');
      connectionManager.sendToChannel(channel.spaceId, channelId, { type: 'message_created', message });
      if (request.query.wait === 'false') return reply.code(204).send();
      if (slack) return reply.type('text/plain').send('ok');
      if (request.query.wait !== 'true') return reply.code(204).send();
      return reply.send({
        id: message.id, channel_id: channelId, webhook_id: id, type: 0,
        author: { id, username: payload.settings.name, avatar: null, bot: true, discriminator: '0000' },
        content: message.content ?? '', timestamp: new Date(createdAt).toISOString(),
        edited_timestamp: null, tts: false, pinned: false, mention_everyone: false,
        mentions: [], mention_roles: [], attachments: [],
        embeds: message.embeds.map(e => ({
          type: 'rich', title: e.title ?? undefined, description: e.description ?? undefined,
          color: e.color ? parseInt(e.color.slice(1), 16) : undefined,
          url: e.url || undefined, fields: e.fields,
          image: e.image ? { url: e.image } : undefined,
          thumbnail: e.thumbnail ? { url: e.thumbnail } : undefined,
          author: e.author ? { name: e.author } : undefined,
          footer: e.footer ? { text: e.footer } : undefined,
        })),
      });
    });
  }
}
