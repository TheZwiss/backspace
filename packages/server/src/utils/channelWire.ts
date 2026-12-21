import { eq } from 'drizzle-orm';
import type { Channel } from '@backspace/shared';
import { isHiddenFromEveryone } from '@backspace/shared/src/permissions.js';
import { getDb, schema } from '../db/index.js';
import { permissionsToString } from './permissions.js';
import { resolveChannelAccess } from './voiceMoveAccess.js';

type ChannelRow = typeof schema.channels.$inferSelect;

/** A `channels` row as the wire `Channel`, before any per-viewer field (isPrivate, myPermissions, …). */
export function channelRowToWire(row: ChannelRow): Channel {
  return {
    id: row.id,
    spaceId: row.spaceId,
    name: row.name,
    type: row.type as Channel['type'],
    topic: row.topic,
    position: row.position ?? 0,
    categoryId: row.categoryId ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * The channel as `userId` is told about it in a channel list or a
 * `channel_created`/`channel_updated`/`channel_layout_updated`, or null when it
 * is not listed for them (`resolveChannelAccess`). A channel listed only
 * through a voice-move access carries `voiceAccessOnly` and no text bits in
 * `myPermissions`. Pass `perms` when `computePermissions` already ran for it.
 */
export function listedChannelFor(
  userId: string,
  row: ChannelRow,
  isPrivate: boolean,
  perms?: bigint,
): Channel | null {
  const access = resolveChannelAccess(userId, row.spaceId, row.id, perms);
  if (!access.visible) return null;
  return {
    ...channelRowToWire(row),
    isPrivate,
    myPermissions: permissionsToString(access.perms),
    ...(access.voiceAccessOnly ? { voiceAccessOnly: true } : {}),
  };
}

/** Whether a channel is private (@everyone denied VIEW_CHANNEL on it), read from its own overrides. */
export function isChannelPrivate(channelId: string, spaceId: string): boolean {
  const overrides = getDb().select().from(schema.channelOverrides)
    .where(eq(schema.channelOverrides.channelId, channelId))
    .all();
  return isHiddenFromEveryone(overrides, spaceId);
}

/**
 * How one channel now stands for one user, as the event that updates their
 * sidebar: `channel_updated` when it is listed for them, `channel_deleted`
 * (removes it from their UI) when it is not. Null when the channel is gone.
 * Used where a single user's view of a single channel changes, such as a
 * voice-move access starting or ending.
 */
export function channelStandingEvent(
  userId: string,
  channelId: string,
):
  | { type: 'channel_updated'; channel: Channel; spaceId: string }
  | { type: 'channel_deleted'; channelId: string; spaceId: string }
  | null {
  const row = getDb().select().from(schema.channels).where(eq(schema.channels.id, channelId)).get();
  if (!row) return null;
  const channel = listedChannelFor(userId, row, isChannelPrivate(row.id, row.spaceId));
  return channel
    ? { type: 'channel_updated', channel, spaceId: row.spaceId }
    : { type: 'channel_deleted', channelId, spaceId: row.spaceId };
}
