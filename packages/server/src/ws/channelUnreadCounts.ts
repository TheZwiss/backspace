import type { ServerEvent } from '@backspace/shared';
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { massMentionFields } from '@backspace/shared/src/mentions.js';
import { countsAsUnreadMention } from '@backspace/shared/src/messageAlerts.js';
import { getDb, schema } from '../db/index.js';
import { computePermissions, PermissionBits } from '../utils/permissions.js';
import { userWrittenMessages } from '../db/userWrittenMessages.js';
import { batchInArray } from '../utils/sqlBatch.js';

/**
 * Exact unread message counts for the sidebar badges (websocket.md,
 * "Unread counts").
 *
 * A count is the number of messages in a channel or DM after the user's
 * persisted read cursor, leaving out the user's own. It stops at
 * UNREAD_COUNT_CAP: the badges show anything above 99 as "99+", so a value of
 * UNREAD_COUNT_CAP reads "this many or more". The cap also bounds the work:
 * each count walks at most that many entries of idx_messages_channel_unread
 * (or idx_dm_messages_channel_unread), however long the channel is.
 */
export const UNREAD_COUNT_CAP = 100;

/** A channel's count is shown only to a user who can see it and read its history. */
export function canCountUnread(perms: bigint): boolean {
  if ((perms & PermissionBits.ADMINISTRATOR) !== 0n) return true;
  const needed = PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY;
  return (perms & needed) === needed;
}

function readCursor(userId: string, channelId: string): string {
  const row = getDb().select({ id: schema.readStates.lastReadMessageId })
    .from(schema.readStates)
    .where(and(eq(schema.readStates.userId, userId), eq(schema.readStates.channelId, channelId)))
    .get();
  return row?.id ?? '0';
}

// Message ids are decimal snowflakes stored as TEXT, and their length grows
// over time, so they are compared as numbers. `CAST(... AS INTEGER)` is
// written exactly as in the index definition: SQLite matches an index
// expression only when the type name has the same case.

/**
 * Messages members wrote in space channel `channelId` after `cursor` by anyone
 * but `userId`, up to the cap. A system row (a poke) is not counted.
 */
export function countChannelUnread(userId: string, channelId: string, cursor: string): number {
  const db = getDb();
  const unread = db.select({ one: sql<number>`1`.as('one') }).from(schema.messages).where(and(
    eq(schema.messages.channelId, channelId),
    sql`CAST(${schema.messages.id} AS INTEGER) > CAST(${cursor} AS INTEGER)`,
    ne(schema.messages.userId, userId),
    userWrittenMessages(),
  )).limit(UNREAD_COUNT_CAP).as('unread');
  return db.select({ count: sql<number>`count(*)` }).from(unread).get()?.count ?? 0;
}

/**
 * What decides whether a message mentions the reader in a space: their role
 * ids there and the space's suppress switches (their space notification
 * setting). One per space, shared by its channels.
 */
export interface MentionContext {
  roleIds: string[];
  suppressEveryone: boolean;
  suppressRoles: boolean;
}

export function mentionContext(userId: string, spaceId: string): MentionContext {
  const db = getDb();
  const roleIds = db.select({ roleId: schema.memberRoles.roleId }).from(schema.memberRoles)
    .where(and(eq(schema.memberRoles.userId, userId), eq(schema.memberRoles.spaceId, spaceId)))
    .all()
    .map((row) => row.roleId);
  const setting = db.select({
    suppressEveryone: schema.notificationSettings.suppressEveryone,
    suppressRoles: schema.notificationSettings.suppressRoles,
  }).from(schema.notificationSettings).where(and(
    eq(schema.notificationSettings.userId, userId),
    eq(schema.notificationSettings.spaceId, spaceId),
    isNull(schema.notificationSettings.channelId),
  )).get();
  return {
    roleIds,
    suppressEveryone: setting?.suppressEveryone === 1,
    suppressRoles: setting?.suppressRoles === 1,
  };
}

/**
 * Unread messages in space channel `channelId` that mention `userId`
 * (`countsAsUnreadMention`): among the newest UNREAD_COUNT_CAP messages after
 * `cursor` by anyone but `userId`, so the work stays bounded like the message
 * count's and a long backlog counts its latest mentions. A system row is
 * never a mention.
 */
export function countChannelMentions(userId: string, channelId: string, cursor: string, context: MentionContext): number {
  const rows = getDb().select({ content: schema.messages.content }).from(schema.messages).where(and(
    eq(schema.messages.channelId, channelId),
    sql`CAST(${schema.messages.id} AS INTEGER) > CAST(${cursor} AS INTEGER)`,
    ne(schema.messages.userId, userId),
    userWrittenMessages(),
  )).orderBy(desc(sql`CAST(${schema.messages.id} AS INTEGER)`)).limit(UNREAD_COUNT_CAP).all();
  let mentions = 0;
  for (const row of rows) {
    if (!row.content) continue;
    const stamps = massMentionFields(row.content);
    if (countsAsUnreadMention({ myId: userId, myRoleIds: context.roleIds, content: row.content, ...stamps }, context)) mentions += 1;
  }
  return mentions;
}

/** Messages in DM `dmChannelId` after `cursor` by anyone but `userId`, up to the cap. */
export function countDmUnread(userId: string, dmChannelId: string, cursor: string): number {
  const db = getDb();
  const unread = db.select({ one: sql<number>`1`.as('one') }).from(schema.dmMessages).where(and(
    eq(schema.dmMessages.dmChannelId, dmChannelId),
    sql`CAST(${schema.dmMessages.id} AS INTEGER) > CAST(${cursor} AS INTEGER)`,
    ne(schema.dmMessages.userId, userId),
  )).limit(UNREAD_COUNT_CAP).as('unread');
  return db.select({ count: sql<number>`count(*)` }).from(unread).get()?.count ?? 0;
}

/**
 * The `ready` snapshot. `channelIds` are the space channels the caller
 * already found countable (`canCountUnread` on the permissions it computed),
 * `dmChannelIds` the open DMs in the payload, `cursors` the user's read
 * states. Every listed id gets an entry, zero included, so the client can
 * tell a read channel from one this instance did not count.
 */
export function readyUnreadCounts(
  userId: string,
  channelIds: readonly string[],
  dmChannelIds: readonly string[],
  cursors: ReadonlyMap<string, string>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of channelIds) counts[id] = countChannelUnread(userId, id, cursors.get(id) ?? '0');
  for (const id of dmChannelIds) counts[id] = countDmUnread(userId, id, cursors.get(id) ?? '0');
  return counts;
}

/**
 * The mention counts of the `ready` snapshot: one entry, zero included, for
 * every space channel in `channelIds` (those the caller found countable).
 */
export function readyMentionCounts(
  userId: string,
  channelIds: readonly string[],
  cursors: ReadonlyMap<string, string>,
): Record<string, number> {
  const db = getDb();
  const spaceOf = new Map(batchInArray([...channelIds], (chunk) => db.select({ id: schema.channels.id, spaceId: schema.channels.spaceId })
    .from(schema.channels).where(inArray(schema.channels.id, chunk)).all()).map((row) => [row.id, row.spaceId]));
  const contexts = new Map<string, MentionContext>();
  const mentions: Record<string, number> = {};
  for (const id of channelIds) {
    const spaceId = spaceOf.get(id);
    if (!spaceId) continue;
    let context = contexts.get(spaceId);
    if (!context) {
      context = mentionContext(userId, spaceId);
      contexts.set(spaceId, context);
    }
    mentions[id] = countChannelMentions(userId, id, cursors.get(id) ?? '0', context);
  }
  return mentions;
}

interface SpaceChannelCounts {
  count: number;
  mentions: number;
}

/**
 * Counts for one space channel. `perms` are the user's permissions in it when
 * the caller has them (a channel fan-out computes them to pick the
 * audience); otherwise they are computed here. A channel the user may not
 * read counts zero, so a badge clears when access is lost.
 */
function spaceChannelCounts(userId: string, channelId: string, perms: bigint | undefined): SpaceChannelCounts | null {
  const channel = getDb().select({ spaceId: schema.channels.spaceId })
    .from(schema.channels).where(eq(schema.channels.id, channelId)).get();
  if (!channel) return null;
  const resolved = perms ?? computePermissions(userId, channel.spaceId, channelId);
  if (!canCountUnread(resolved)) return { count: 0, mentions: 0 };
  const cursor = readCursor(userId, channelId);
  return {
    count: countChannelUnread(userId, channelId, cursor),
    mentions: countChannelMentions(userId, channelId, cursor, mentionContext(userId, channel.spaceId)),
  };
}

/**
 * Counts for every channel of `spaceId` the user may read: after a change
 * to their space notification setting, whose suppress switches decide which
 * mentions count.
 */
function spaceCounts(userId: string, spaceId: string): ServerEvent | null {
  const db = getDb();
  const channels = db.select({ id: schema.channels.id, type: schema.channels.type }).from(schema.channels)
    .where(eq(schema.channels.spaceId, spaceId)).all();
  const context = mentionContext(userId, spaceId);
  const counts: Record<string, number> = {};
  const mentionCounts: Record<string, number> = {};
  for (const channel of channels) {
    if (channel.type !== 'text') continue;
    if (!canCountUnread(computePermissions(userId, spaceId, channel.id))) continue;
    const cursor = readCursor(userId, channel.id);
    counts[channel.id] = countChannelUnread(userId, channel.id, cursor);
    mentionCounts[channel.id] = countChannelMentions(userId, channel.id, cursor, context);
  }
  if (Object.keys(counts).length === 0) return null;
  return { type: 'channel_unread_count', counts, mentionCounts };
}

/** Count for one DM, only while the user is an open member of a live conversation. */
function dmCount(userId: string, dmChannelId: string): number | null {
  const membership = getDb().select({ id: schema.dmMembers.dmChannelId })
    .from(schema.dmMembers)
    .innerJoin(schema.dmChannels, eq(schema.dmChannels.id, schema.dmMembers.dmChannelId))
    .where(and(
      eq(schema.dmMembers.dmChannelId, dmChannelId),
      eq(schema.dmMembers.userId, userId),
      eq(schema.dmMembers.closed, 0),
      isNull(schema.dmChannels.deletedAt),
    ))
    .get();
  if (!membership) return null;
  return countDmUnread(userId, dmChannelId, readCursor(userId, dmChannelId));
}

function isSpaceChannel(channelId: string): boolean {
  return getDb().select({ id: schema.channels.id })
    .from(schema.channels).where(eq(schema.channels.id, channelId)).get() !== undefined;
}

function countEvent(channelId: string, count: number | null): ServerEvent | null {
  return count === null ? null : { type: 'channel_unread_count', counts: { [channelId]: count } };
}

function spaceCountEvent(channelId: string, counts: SpaceChannelCounts | null): ServerEvent | null {
  return counts === null ? null : {
    type: 'channel_unread_count',
    counts: { [channelId]: counts.count },
    mentionCounts: { [channelId]: counts.mentions },
  };
}

/**
 * The `channel_unread_count` that follows `event` on the same socket, or
 * null when the event does not change what the user has unread.
 *
 * Only events that move a count are followed: a new or deleted message, a
 * read cursor moved by the user (here or, for a DM, relayed from a peer as
 * `channel_ack`), a channel whose visibility was recomputed, and a DM that
 * opened for the user, and a change to the user's space notification setting
 * (it decides which mentions count), and an edited space message (it can add
 * or remove a mention). A new channel has nothing to count, and
 * a deleted or closed one leaves the sidebar with its row. A space channel's
 * follow-up carries its mention count too.
 */
export function unreadCountFollowUp(userId: string, event: ServerEvent, channelPerms?: bigint): ServerEvent | null {
  switch (event.type) {
    case 'message_created':
      return spaceCountEvent(event.message.channelId, spaceChannelCounts(userId, event.message.channelId, channelPerms));
    case 'message_deleted':
      return spaceCountEvent(event.channelId, spaceChannelCounts(userId, event.channelId, channelPerms));
    case 'message_updated':
      // An edit can add or remove a mention.
      return spaceCountEvent(event.message.channelId, spaceChannelCounts(userId, event.message.channelId, channelPerms));
    case 'channel_updated':
      return spaceCountEvent(event.channel.id, spaceChannelCounts(userId, event.channel.id, channelPerms));
    case 'dm_message_created':
      return countEvent(event.message.dmChannelId, dmCount(userId, event.message.dmChannelId));
    case 'dm_message_deleted':
      return countEvent(event.dmChannelId, dmCount(userId, event.dmChannelId));
    case 'dm_channel_created':
      return countEvent(event.dmChannel.id, dmCount(userId, event.dmChannel.id));
    case 'channel_ack':
    case 'mark_unread':
      return isSpaceChannel(event.channelId)
        ? spaceCountEvent(event.channelId, spaceChannelCounts(userId, event.channelId, undefined))
        : countEvent(event.channelId, dmCount(userId, event.channelId));
    case 'notification_settings_updated':
      return event.setting.channelId === null ? spaceCounts(userId, event.setting.spaceId) : null;
    default:
      return null;
  }
}
