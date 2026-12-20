import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { MAX_PINS_PER_CHANNEL } from '@backspace/shared';
import { channelSystemContent } from '@backspace/shared/src/channelSystemEvents.js';
import { getDb, schema } from '../db/index.js';
import { authenticate } from '../utils/auth.js';
import { generateSnowflake } from '../utils/snowflake.js';
import { getChannelSpaceId, hasPermission, isDeadOneOnOne, isDmMember, PermissionBits } from '../utils/permissions.js';
import { sendError } from '../utils/httpErrors.js';
import { connectionManager } from '../ws/handler.js';
import { buildMessageWithUser, hydrateChannelMessages } from './messages.js';
import { hydrateDmMessages } from './dm.js';
import { relayActorOfUser } from './federation/identity.js';
import {
  channelPinCount,
  dmPinCount,
  lastChannelPinAt,
  lastDmPinAt,
  recordPinsSeen,
} from '../utils/pinStates.js';
import { applyDmPinChange, localPinChangeTime, relayDmPinChange } from '../utils/dmPins.js';

/**
 * Pinned messages of space channels and DMs (docs/systems/api.md, "Pinned
 * messages"). A space channel's pins live on the instance hosting the space
 * and are never relayed. A DM's pins live on every copy of the conversation:
 * a change made here is relayed as `pin_add` / `pin_remove`
 * (`utils/dmPins.ts`).
 *
 * Pinning and unpinning answer with the message's pin state after the
 * request. Pinning a pinned message, or unpinning one that is not pinned,
 * changes nothing and answers the same way, so a retry is harmless.
 */

/** What a pin or unpin answers: the message's pin and the channel's newest pin after it. */
interface PinResponse {
  messageId: string;
  pinnedAt: number | null;
  lastPinAt: number | null;
}

/** What acknowledging a channel's pins answers. */
interface PinAckResponse {
  seenAt: number;
}

/**
 * Pins and unpins write a row other members see (the system message) and
 * announce it, so they are held below the message limit. Per client address,
 * like every route limit here (api.md, "Rate limiting").
 */
const PIN_RATE_LIMIT = {
  rateLimit: {
    max: 10,
    timeWindow: '10 seconds',
    keyGenerator: (request: FastifyRequest) => request.ip,
  },
};

type ChannelMessageRow = typeof schema.messages.$inferSelect;
type DmMessageRow = typeof schema.dmMessages.$inferSelect;

/**
 * The space and message a channel pin request names, after the checks every
 * pin and unpin share: the channel exists and the caller sees it (a channel
 * they cannot see answers as one that does not exist), they hold
 * PIN_MESSAGES there, and the message is in that channel.
 */
function channelPinTarget(
  reply: FastifyReply,
  userId: string,
  channelId: string,
  messageId: string,
): { spaceId: string; message: ChannelMessageRow } | null {
  const spaceId = getChannelSpaceId(channelId);
  if (!spaceId || !hasPermission(userId, spaceId, PermissionBits.VIEW_CHANNEL, channelId)) {
    sendError(reply, 404, 'channel_not_found');
    return null;
  }
  if (!hasPermission(userId, spaceId, PermissionBits.PIN_MESSAGES, channelId)) {
    sendError(reply, 403, 'missing_permission', { permission: 'PIN_MESSAGES' });
    return null;
  }
  const message = getDb().select().from(schema.messages)
    .where(and(eq(schema.messages.id, messageId), eq(schema.messages.channelId, channelId)))
    .get();
  if (!message) {
    sendError(reply, 404, 'message_not_found');
    return null;
  }
  return { spaceId, message };
}

/**
 * The message a DM pin request names, after the checks every pin and unpin
 * share: the caller is a member, the conversation is not a 1-on-1 whose
 * partner was deleted (read-only, like messages and reactions there), and the
 * message is in it.
 */
function dmPinTarget(reply: FastifyReply, userId: string, dmChannelId: string, messageId: string): DmMessageRow | null {
  if (!isDmMember(dmChannelId, userId)) {
    sendError(reply, 403, 'not_dm_member');
    return null;
  }
  if (isDeadOneOnOne(dmChannelId, userId)) {
    sendError(reply, 403, 'recipient_deleted');
    return null;
  }
  const message = getDb().select().from(schema.dmMessages)
    .where(and(eq(schema.dmMessages.id, messageId), eq(schema.dmMessages.dmChannelId, dmChannelId)))
    .get();
  if (!message) {
    sendError(reply, 404, 'message_not_found');
    return null;
  }
  return message;
}

export async function pinRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/channels/:id/pins - The channel's pinned messages, newest pin first
  app.get<{ Params: { id: string } }>('/api/channels/:id/pins', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    const spaceId = getChannelSpaceId(id);
    if (!spaceId) return sendError(reply, 404, 'channel_not_found');
    if (!hasPermission(request.userId, spaceId, PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY, id)) {
      return sendError(reply, 403, 'missing_permission', { permission: 'VIEW_CHANNEL or READ_MESSAGE_HISTORY' });
    }
    const rows = getDb().select().from(schema.messages)
      .where(and(eq(schema.messages.channelId, id), isNotNull(schema.messages.pinnedAt)))
      .orderBy(desc(schema.messages.pinnedAt), desc(schema.messages.id))
      .limit(MAX_PINS_PER_CHANNEL)
      .all();
    return reply.code(200).send(hydrateChannelMessages(id, rows));
  });

  // PUT /api/channels/:id/pins/:messageId - Pin a message
  app.put<{ Params: { id: string; messageId: string } }>('/api/channels/:id/pins/:messageId', {
    preHandler: authenticate,
    config: PIN_RATE_LIMIT,
  }, async (request, reply) => {
    const { id, messageId } = request.params;
    const target = channelPinTarget(reply, request.userId, id, messageId);
    if (!target) return reply;
    const { spaceId, message } = target;
    if (message.type === 'system') return sendError(reply, 400, 'message_not_pinnable');
    if (message.pinnedAt !== null) {
      return reply.code(200).send({ messageId, pinnedAt: message.pinnedAt, lastPinAt: lastChannelPinAt(id) } satisfies PinResponse);
    }
    if (channelPinCount(id) >= MAX_PINS_PER_CHANNEL) {
      return sendError(reply, 400, 'pin_limit_reached', { max: MAX_PINS_PER_CHANNEL });
    }

    const db = getDb();
    const actor = db.select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!actor) return sendError(reply, 500, 'internal_error');
    const pinnedAt = Date.now();
    const systemRow = db.transaction((tx) => {
      tx.update(schema.messages).set({ pinnedAt }).where(eq(schema.messages.id, messageId)).run();
      return tx.insert(schema.messages).values({
        id: generateSnowflake(),
        channelId: id,
        userId: request.userId,
        type: 'system',
        content: channelSystemContent({ event: 'message_pinned', messageId }),
        createdAt: pinnedAt,
      }).returning().get();
    });

    const lastPinAt = lastChannelPinAt(id);
    // The system row rides in the pin event rather than a message_created,
    // as a poke's does (websocket.md, "Pinned messages"): a client from
    // before pins ignores the event instead of alerting on the row.
    connectionManager.sendToChannel(spaceId, id, {
      type: 'message_pin_updated',
      channelId: id,
      messageId,
      pinnedAt,
      lastPinAt,
      systemMessage: buildMessageWithUser(systemRow, actor, []),
    });
    // Whoever pins has seen the pin.
    recordPinsSeen(request.userId, id, pinnedAt);
    return reply.code(200).send({ messageId, pinnedAt, lastPinAt } satisfies PinResponse);
  });

  // DELETE /api/channels/:id/pins/:messageId - Unpin a message
  app.delete<{ Params: { id: string; messageId: string } }>('/api/channels/:id/pins/:messageId', {
    preHandler: authenticate,
    config: PIN_RATE_LIMIT,
  }, async (request, reply) => {
    const { id, messageId } = request.params;
    const target = channelPinTarget(reply, request.userId, id, messageId);
    if (!target) return reply;
    const { spaceId, message } = target;
    if (message.pinnedAt === null) {
      return reply.code(200).send({ messageId, pinnedAt: null, lastPinAt: lastChannelPinAt(id) } satisfies PinResponse);
    }
    getDb().update(schema.messages).set({ pinnedAt: null }).where(eq(schema.messages.id, messageId)).run();
    const lastPinAt = lastChannelPinAt(id);
    connectionManager.sendToChannel(spaceId, id, {
      type: 'message_pin_updated',
      channelId: id,
      messageId,
      pinnedAt: null,
      lastPinAt,
    });
    return reply.code(200).send({ messageId, pinnedAt: null, lastPinAt } satisfies PinResponse);
  });

  // POST /api/channels/:id/pins/ack - The caller opened the channel's pinned messages
  app.post<{ Params: { id: string } }>('/api/channels/:id/pins/ack', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    const spaceId = getChannelSpaceId(id);
    if (!spaceId || !hasPermission(request.userId, spaceId, PermissionBits.VIEW_CHANNEL, id)) {
      return sendError(reply, 404, 'channel_not_found');
    }
    const seenAt = recordPinsSeen(request.userId, id, Math.max(Date.now(), lastChannelPinAt(id) ?? 0));
    return reply.code(200).send({ seenAt } satisfies PinAckResponse);
  });

  // GET /api/dm/:id/pins - The conversation's pinned messages, newest pin first
  app.get<{ Params: { id: string } }>('/api/dm/:id/pins', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    if (!isDmMember(id, request.userId)) return sendError(reply, 403, 'not_dm_member');
    const rows = getDb().select().from(schema.dmMessages)
      .where(and(eq(schema.dmMessages.dmChannelId, id), isNotNull(schema.dmMessages.pinnedAt)))
      .orderBy(desc(schema.dmMessages.pinnedAt), desc(schema.dmMessages.id))
      .limit(MAX_PINS_PER_CHANNEL)
      .all();
    return reply.code(200).send(hydrateDmMessages(id, rows));
  });

  // PUT /api/dm/:id/pins/:messageId - Pin a message (any member)
  app.put<{ Params: { id: string; messageId: string } }>('/api/dm/:id/pins/:messageId', {
    preHandler: authenticate,
    config: PIN_RATE_LIMIT,
  }, async (request, reply) => {
    const { id, messageId } = request.params;
    const message = dmPinTarget(reply, request.userId, id, messageId);
    if (!message) return reply;
    if (message.type === 'system') return sendError(reply, 400, 'message_not_pinnable');
    if (message.pinnedAt !== null) {
      return reply.code(200).send({ messageId, pinnedAt: message.pinnedAt, lastPinAt: lastDmPinAt(id) } satisfies PinResponse);
    }
    if (dmPinCount(id) >= MAX_PINS_PER_CHANNEL) {
      return sendError(reply, 400, 'pin_limit_reached', { max: MAX_PINS_PER_CHANNEL });
    }
    const actor = getDb().select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!actor) return sendError(reply, 500, 'internal_error');

    const at = localPinChangeTime(message);
    applyDmPinChange(message, { pinned: true, at, actorUserId: request.userId });
    const identity = relayActorOfUser(actor);
    if (identity) relayDmPinChange(message, true, at, identity);
    recordPinsSeen(request.userId, id, at);
    return reply.code(200).send({ messageId, pinnedAt: at, lastPinAt: lastDmPinAt(id) } satisfies PinResponse);
  });

  // DELETE /api/dm/:id/pins/:messageId - Unpin a message (any member)
  app.delete<{ Params: { id: string; messageId: string } }>('/api/dm/:id/pins/:messageId', {
    preHandler: authenticate,
    config: PIN_RATE_LIMIT,
  }, async (request, reply) => {
    const { id, messageId } = request.params;
    const message = dmPinTarget(reply, request.userId, id, messageId);
    if (!message) return reply;
    if (message.pinnedAt === null) {
      return reply.code(200).send({ messageId, pinnedAt: null, lastPinAt: lastDmPinAt(id) } satisfies PinResponse);
    }
    const actor = getDb().select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!actor) return sendError(reply, 500, 'internal_error');

    const at = localPinChangeTime(message);
    applyDmPinChange(message, { pinned: false, at, actorUserId: request.userId });
    const identity = relayActorOfUser(actor);
    if (identity) relayDmPinChange(message, false, at, identity);
    return reply.code(200).send({ messageId, pinnedAt: null, lastPinAt: lastDmPinAt(id) } satisfies PinResponse);
  });

  // POST /api/dm/:id/pins/ack - The caller opened the conversation's pinned messages
  app.post<{ Params: { id: string } }>('/api/dm/:id/pins/ack', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    if (!isDmMember(id, request.userId)) return sendError(reply, 403, 'not_dm_member');
    const seenAt = recordPinsSeen(request.userId, id, Math.max(Date.now(), lastDmPinAt(id) ?? 0));
    return reply.code(200).send({ seenAt } satisfies PinAckResponse);
  });
}
