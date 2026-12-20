import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { PinState } from '@backspace/shared';
import { getDb, schema } from '../db/index.js';
import { connectionManager } from '../ws/handler.js';

/**
 * Pin read state: when the newest message still pinned in a space channel or
 * DM was pinned, and when a user last opened that channel's pinned messages.
 * The client shows a dot on the pin button while the first is later than the
 * second (docs/systems/websocket.md, "Pinned messages").
 *
 * Channel and DM ids never collide (both are snowflakes of this instance), so
 * `pin_read_states.channel_id` holds either, as `read_states` does.
 */

/** The pin time of the newest message pinned in space channel `channelId`, or null with none. */
export function lastChannelPinAt(channelId: string): number | null {
  const row = getDb()
    .select({ lastPinAt: sql<number | null>`max(${schema.messages.pinnedAt})` })
    .from(schema.messages)
    .where(and(eq(schema.messages.channelId, channelId), isNotNull(schema.messages.pinnedAt)))
    .get();
  return row?.lastPinAt ?? null;
}

/** The pin time of the newest message pinned in DM `dmChannelId`, or null with none. */
export function lastDmPinAt(dmChannelId: string): number | null {
  const row = getDb()
    .select({ lastPinAt: sql<number | null>`max(${schema.dmMessages.pinnedAt})` })
    .from(schema.dmMessages)
    .where(and(eq(schema.dmMessages.dmChannelId, dmChannelId), isNotNull(schema.dmMessages.pinnedAt)))
    .get();
  return row?.lastPinAt ?? null;
}

/** How many messages are pinned in space channel `channelId`. */
export function channelPinCount(channelId: string): number {
  const row = getDb()
    .select({ count: sql<number>`count(*)` })
    .from(schema.messages)
    .where(and(eq(schema.messages.channelId, channelId), isNotNull(schema.messages.pinnedAt)))
    .get();
  return row?.count ?? 0;
}

/** How many messages are pinned in DM `dmChannelId`. */
export function dmPinCount(dmChannelId: string): number {
  const row = getDb()
    .select({ count: sql<number>`count(*)` })
    .from(schema.dmMessages)
    .where(and(eq(schema.dmMessages.dmChannelId, dmChannelId), isNotNull(schema.dmMessages.pinnedAt)))
    .get();
  return row?.count ?? 0;
}

/**
 * The pin state of every channel and DM given that has a message pinned, for
 * `userId`. Channels without a pin are left out: the client reads a missing
 * entry as "nothing pinned".
 */
export function pinStatesForUser(
  userId: string,
  channelIds: readonly string[],
  dmChannelIds: readonly string[],
): Record<string, PinState> {
  const db = getDb();
  const lastPins = new Map<string, number>();
  if (channelIds.length > 0) {
    const rows = db
      .select({ channelId: schema.messages.channelId, lastPinAt: sql<number>`max(${schema.messages.pinnedAt})` })
      .from(schema.messages)
      .where(and(inArray(schema.messages.channelId, [...channelIds]), isNotNull(schema.messages.pinnedAt)))
      .groupBy(schema.messages.channelId)
      .all();
    for (const row of rows) lastPins.set(row.channelId, row.lastPinAt);
  }
  if (dmChannelIds.length > 0) {
    const rows = db
      .select({ channelId: schema.dmMessages.dmChannelId, lastPinAt: sql<number>`max(${schema.dmMessages.pinnedAt})` })
      .from(schema.dmMessages)
      .where(and(inArray(schema.dmMessages.dmChannelId, [...dmChannelIds]), isNotNull(schema.dmMessages.pinnedAt)))
      .groupBy(schema.dmMessages.dmChannelId)
      .all();
    for (const row of rows) lastPins.set(row.channelId, row.lastPinAt);
  }
  if (lastPins.size === 0) return {};

  const seen = new Map(
    db.select({ channelId: schema.pinReadStates.channelId, seenAt: schema.pinReadStates.seenAt })
      .from(schema.pinReadStates)
      .where(and(eq(schema.pinReadStates.userId, userId), inArray(schema.pinReadStates.channelId, [...lastPins.keys()])))
      .all()
      .map((row) => [row.channelId, row.seenAt]),
  );
  const states: Record<string, PinState> = {};
  for (const [channelId, lastPinAt] of lastPins) {
    states[channelId] = { lastPinAt, seenAt: seen.get(channelId) ?? null };
  }
  return states;
}

/**
 * Record that `userId` has seen the pins of `channelId` up to `seenAt`, and
 * tell the user's sessions. The stored time only moves forward; the value
 * returned and sent is the stored one.
 */
export function recordPinsSeen(userId: string, channelId: string, seenAt: number): number {
  const db = getDb();
  db.insert(schema.pinReadStates)
    .values({ userId, channelId, seenAt })
    .onConflictDoUpdate({
      target: [schema.pinReadStates.userId, schema.pinReadStates.channelId],
      set: { seenAt: sql`max(${schema.pinReadStates.seenAt}, excluded.seen_at)` },
    })
    .run();
  const stored = db
    .select({ seenAt: schema.pinReadStates.seenAt })
    .from(schema.pinReadStates)
    .where(and(eq(schema.pinReadStates.userId, userId), eq(schema.pinReadStates.channelId, channelId)))
    .get()?.seenAt ?? seenAt;
  connectionManager.sendToUser(userId, { type: 'pins_ack', channelId, seenAt: stored });
  return stored;
}
