import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import {
  ownsChosenStatus,
  resolveChannelNotificationPolicy,
  type DmMessageWithUser,
  type MessageWithUser,
  type PushPayload,
  type User,
  type UserStatus,
} from '@backspace/shared';
import { isAlertAllowed, isMessageAlert } from '@backspace/shared/src/messageAlerts.js';
import { stickerUrl } from '@backspace/shared/src/stickers.js';
import { splitMentions } from '@backspace/shared/src/mentions.js';
import { getDb, schema } from '../db/index.js';
import { rowToNotificationSetting } from '../routes/notificationSettings.js';
import { getOurOrigin, normalizeOriginForCompare } from '../utils/federationAuth.js';
import { computePermissions, PermissionBits } from '../utils/permissions.js';
import { batchInArray } from '../utils/sqlBatch.js';
import { pushToUsers, type PushDelivery } from './sender.js';
import { usersWithSubscriptions } from './subscriptions.js';

/**
 * When the server pushes (docs/systems/push.md, "What is pushed"). Each
 * trigger picks the recipients the same way the open client decides to alert
 * (`@backspace/shared/src/messageAlerts`): a message by its channel's
 * notification settings and mentions, a DM always, a friend request and a
 * call always, nothing to a user in Do Not Disturb. Only accounts with a
 * subscription are considered, so a space without push users costs one query.
 *
 * Every trigger is fire-and-forget: it is called after the event was stored
 * and broadcast, and never delays or fails the request that caused it.
 */

/** Longest message text carried; the payload must stay well under the 4 KiB push limit. */
const MAX_PUSHED_CONTENT_LENGTH = 300;
const MAX_PUSHED_NAME_LENGTH = 100;

const MESSAGE_DELIVERY: PushDelivery = { ttlSeconds: 24 * 60 * 60, urgency: 'normal' };
const DM_DELIVERY: PushDelivery = { ttlSeconds: 24 * 60 * 60, urgency: 'high' };
const FRIEND_REQUEST_DELIVERY: PushDelivery = { ttlSeconds: 7 * 24 * 60 * 60, urgency: 'normal' };
/** A ring is pointless once the caller gave up, so it is not kept for long. */
const CALL_DELIVERY: PushDelivery = { ttlSeconds: 45, urgency: 'high' };

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function nameOf(user: Pick<User, 'displayName' | 'username'> | null | undefined): string {
  return clip(user?.displayName || user?.username || '?', MAX_PUSHED_NAME_LENGTH);
}

/** Most mention tokens resolved to names in one pushed text; the rest read `@`. */
const MAX_RESOLVED_MENTIONS = 20;

/**
 * `content` with its mention tokens written as the open client shows them:
 * `<@id>` as `@name` (the member's nickname in `spaceId` when they have one),
 * `<@&id>` as `@role`. A token outside code is a mention (`splitMentions`);
 * one that names nobody known here reads `@`.
 */
export function renderMentions(content: string, spaceId: string | null): string {
  const parts = splitMentions(content);
  if (!parts.some((part) => part.kind === 'user' || part.kind === 'role')) return content;
  const db = getDb();
  const userIds = [...new Set(parts.flatMap((part) => (part.kind === 'user' ? [part.userId] : [])))].slice(0, MAX_RESOLVED_MENTIONS);
  const roleIds = [...new Set(parts.flatMap((part) => (part.kind === 'role' ? [part.roleId] : [])))].slice(0, MAX_RESOLVED_MENTIONS);
  const names = new Map<string, string>();
  if (userIds.length > 0) {
    for (const row of db.select({ id: schema.users.id, displayName: schema.users.displayName, username: schema.users.username })
      .from(schema.users).where(inArray(schema.users.id, userIds)).all()) {
      names.set(row.id, row.displayName || row.username);
    }
    if (spaceId) {
      for (const row of db.select({ userId: schema.spaceMembers.userId, nickname: schema.spaceMembers.nickname })
        .from(schema.spaceMembers)
        .where(and(eq(schema.spaceMembers.spaceId, spaceId), inArray(schema.spaceMembers.userId, userIds))).all()) {
        if (row.nickname) names.set(row.userId, row.nickname);
      }
    }
  }
  const roles = new Map<string, string>();
  if (roleIds.length > 0 && spaceId) {
    for (const row of db.select({ id: schema.roles.id, name: schema.roles.name }).from(schema.roles)
      .where(and(eq(schema.roles.spaceId, spaceId), inArray(schema.roles.id, roleIds))).all()) {
      roles.set(row.id, row.name);
    }
  }
  return parts.map((part) => {
    switch (part.kind) {
      case 'text': return part.text;
      case 'user': return `@${names.get(part.userId) ?? ''}`;
      case 'role': return `@${roles.get(part.roleId) ?? ''}`;
      case 'everyone': return part.token;
    }
  }).join('');
}

/** The text a pushed message carries: null for attachments only, nothing for a sticker. */
function pushedContent(content: string | null, spaceId: string | null): { content: string | null; sticker: boolean } {
  if (!content || !content.trim()) return { content: null, sticker: false };
  if (stickerUrl(content) !== null) return { content: null, sticker: true };
  return { content: clip(renderMentions(content.trim(), spaceId), MAX_PUSHED_CONTENT_LENGTH), sticker: false };
}

/**
 * The status a recipient chose, as this instance knows it: their own choice
 * when the account is theirs here, else the presence their home projects
 * (activity-presence.md). Only Do Not Disturb holds a push back.
 */
function statusesOf(userIds: readonly string[]): Map<string, UserStatus> {
  const db = getDb();
  const rows = batchInArray([...userIds], (chunk) => db.select({
    id: schema.users.id,
    status: schema.users.status,
    chosenStatus: schema.users.chosenStatus,
    homeInstance: schema.users.homeInstance,
    federationHomeOrphaned: schema.users.federationHomeOrphaned,
  }).from(schema.users).where(inArray(schema.users.id, chunk)).all());
  const statuses = new Map<string, UserStatus>();
  for (const row of rows) {
    statuses.set(row.id, (ownsChosenStatus(row) ? row.chosenStatus : row.status) as UserStatus);
  }
  return statuses;
}

function allowedRecipients(userIds: readonly string[], kind: 'message' | 'incoming_call' | 'friend_request'): string[] {
  if (userIds.length === 0) return [];
  const statuses = statusesOf(userIds);
  return userIds.filter((id) => isAlertAllowed(kind, statuses.get(id)));
}

function run(task: () => Promise<void>): void {
  setImmediate(() => {
    task().catch((err) => console.error('[push] trigger failed:', err));
  });
}

// ─── Space messages ─────────────────────────────────────────────────────────

/** Whether `userId` would be alerted by `message` in a space channel, by their settings here. */
function spaceMessageAlerts(userId: string, spaceId: string, channelId: string, message: MessageWithUser, now: number): boolean {
  const perms = computePermissions(userId, spaceId, channelId);
  const canRead = (perms & PermissionBits.ADMINISTRATOR) !== 0n
    || (perms & (PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY)) === (PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY);
  if (!canRead) return false;

  const db = getDb();
  const spaceRow = db.select().from(schema.notificationSettings)
    .where(and(
      eq(schema.notificationSettings.userId, userId),
      eq(schema.notificationSettings.spaceId, spaceId),
      isNull(schema.notificationSettings.channelId),
    )).get();
  const channelRow = db.select().from(schema.notificationSettings)
    .where(and(
      eq(schema.notificationSettings.userId, userId),
      eq(schema.notificationSettings.channelId, channelId),
    )).get();
  const policy = resolveChannelNotificationPolicy(
    spaceRow ? rowToNotificationSetting(spaceRow) : null,
    channelRow ? rowToNotificationSetting(channelRow) : null,
    now,
  );
  const roleIds = db.select({ roleId: schema.memberRoles.roleId }).from(schema.memberRoles)
    .where(and(eq(schema.memberRoles.userId, userId), eq(schema.memberRoles.spaceId, spaceId)))
    .all()
    .map((row) => row.roleId);

  return isMessageAlert({
    authoredBySelf: false,
    myId: userId,
    myRoleIds: roleIds,
    isDmChannel: false,
    content: message.content,
    mentionEveryone: message.mentionEveryone,
    mentionRoleIds: message.mentionRoleIds,
    allChannels: false,
    notification: policy,
  });
}

/** Push a message posted in a space channel to the members it alerts. */
export function pushSpaceMessage(spaceId: string, channelId: string, message: MessageWithUser): void {
  if (message.type === 'system') return;
  run(async () => {
    const db = getDb();
    const memberIds = db.select({ userId: schema.spaceMembers.userId }).from(schema.spaceMembers)
      .where(and(eq(schema.spaceMembers.spaceId, spaceId), ne(schema.spaceMembers.userId, message.userId)))
      .all()
      .map((row) => row.userId);
    const subscribed = [...usersWithSubscriptions(memberIds)];
    if (subscribed.length === 0) return;

    const now = Date.now();
    const recipients = allowedRecipients(subscribed, 'message')
      .filter((userId) => spaceMessageAlerts(userId, spaceId, channelId, message, now));
    if (recipients.length === 0) return;

    const space = db.select({ name: schema.spaces.name }).from(schema.spaces).where(eq(schema.spaces.id, spaceId)).get();
    const channel = db.select({ name: schema.channels.name }).from(schema.channels).where(eq(schema.channels.id, channelId)).get();
    const nickname = db.select({ nickname: schema.spaceMembers.nickname }).from(schema.spaceMembers)
      .where(and(eq(schema.spaceMembers.spaceId, spaceId), eq(schema.spaceMembers.userId, message.userId)))
      .get()?.nickname;
    const text = pushedContent(message.content, spaceId);

    await pushToUsers(recipients, (userId): PushPayload => ({
      v: 1,
      kind: 'message',
      tag: `msg:${channelId}`,
      userId,
      channelId,
      spaceId,
      authorName: nickname ? clip(nickname, MAX_PUSHED_NAME_LENGTH) : nameOf(message.user),
      channelName: channel ? clip(channel.name, MAX_PUSHED_NAME_LENGTH) : null,
      spaceName: space ? clip(space.name, MAX_PUSHED_NAME_LENGTH) : null,
      isGroupDm: false,
      ...text,
    }), MESSAGE_DELIVERY, { collapse: true });
  });
}

// ─── DM messages ────────────────────────────────────────────────────────────

/**
 * The tag of a DM conversation's notifications: its federated id, which every
 * instance holding a copy shares, so a browser subscribed to several of them
 * shows one notification. A conversation without one exists only here.
 */
function dmTag(dmChannelId: string, federatedId: string | null): string {
  return federatedId ? `dm:${federatedId}` : `dm:${normalizeOriginForCompare(getOurOrigin()) ?? ''}:${dmChannelId}`;
}

/**
 * Push a DM message to the conversation's other members here. Called for a
 * message written here and for one a peer relayed live; a federated DM is
 * mirrored, so a member subscribed on both instances gets it from both under
 * the same tag.
 */
export function pushDmMessage(dmChannelId: string, message: DmMessageWithUser): void {
  if (message.type === 'system') return;
  run(async () => {
    const db = getDb();
    const channel = db.select({
      id: schema.dmChannels.id,
      ownerId: schema.dmChannels.ownerId,
      federatedId: schema.dmChannels.federatedId,
      name: schema.dmChannels.name,
    }).from(schema.dmChannels).where(eq(schema.dmChannels.id, dmChannelId)).get();
    if (!channel) return;
    const memberIds = db.select({ userId: schema.dmMembers.userId }).from(schema.dmMembers)
      .where(eq(schema.dmMembers.dmChannelId, dmChannelId))
      .all()
      .map((row) => row.userId)
      .filter((userId) => userId !== message.userId);
    const recipients = allowedRecipients([...usersWithSubscriptions(memberIds)], 'message');
    if (recipients.length === 0) return;

    const isGroupDm = channel.ownerId !== null;
    const text = pushedContent(message.content, null);
    await pushToUsers(recipients, (userId): PushPayload => ({
      v: 1,
      kind: 'message',
      tag: dmTag(channel.id, channel.federatedId),
      userId,
      channelId: channel.id,
      spaceId: null,
      authorName: nameOf(message.user),
      channelName: isGroupDm && channel.name ? clip(channel.name, MAX_PUSHED_NAME_LENGTH) : null,
      spaceName: null,
      isGroupDm,
      ...text,
    }), DM_DELIVERY, { collapse: true });
  });
}

// ─── Friend requests ────────────────────────────────────────────────────────

/**
 * Push a friend request to its recipient. The tag names the sender by home
 * identity, so the request a peer relays and the one stored here show once.
 */
export function pushFriendRequest(toUserId: string, from: Pick<User, 'id' | 'displayName' | 'username' | 'homeUserId' | 'homeInstance'>): void {
  run(async () => {
    const recipients = allowedRecipients([...usersWithSubscriptions([toUserId])], 'friend_request');
    if (recipients.length === 0) return;
    // Host only, lowercased: instances store a home as a host or as an origin.
    const home = normalizeOriginForCompare(from.homeInstance || getOurOrigin()) ?? '';
    const tag = `friend:${home}:${from.homeUserId || from.id}`;
    await pushToUsers(recipients, (userId): PushPayload => ({
      v: 1,
      kind: 'friend_request',
      tag,
      userId,
      fromName: nameOf(from),
    }), FRIEND_REQUEST_DELIVERY);
  });
}

// ─── Calls ──────────────────────────────────────────────────────────────────

/** Push a call started here to the conversation's other members. */
export function pushDmCallRing(dmChannelId: string, callerId: string, callerName: string): void {
  const db = getDb();
  const channel = db.select({ federatedId: schema.dmChannels.federatedId }).from(schema.dmChannels)
    .where(eq(schema.dmChannels.id, dmChannelId)).get();
  if (!channel) return;
  const memberIds = db.select({ userId: schema.dmMembers.userId }).from(schema.dmMembers)
    .where(eq(schema.dmMembers.dmChannelId, dmChannelId))
    .all()
    .map((row) => row.userId)
    .filter((userId) => userId !== callerId);
  pushIncomingCall(memberIds, {
    dmChannelId,
    callerName,
    callKey: channel.federatedId ?? `${normalizeOriginForCompare(getOurOrigin()) ?? ''}:${dmChannelId}`,
  });
}

/**
 * Push a ringing call to the members it rings here. `callKey` names the call
 * the same way on every instance (its federated call id, else the
 * conversation's key), so the browser shows one ring.
 */
export function pushIncomingCall(
  userIds: readonly string[],
  call: { dmChannelId: string | null; callerName: string; callKey: string },
): void {
  run(async () => {
    const recipients = allowedRecipients([...usersWithSubscriptions(userIds)], 'incoming_call');
    if (recipients.length === 0) return;
    await pushToUsers(recipients, (userId): PushPayload => ({
      v: 1,
      kind: 'incoming_call',
      tag: `call:${call.callKey}`,
      userId,
      dmChannelId: call.dmChannelId,
      callerName: clip(call.callerName || '?', MAX_PUSHED_NAME_LENGTH),
    }), CALL_DELIVERY);
  });
}
