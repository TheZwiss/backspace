import { computePermissions, PermissionBits } from './permissions.js';

/**
 * Voice-move access (permissions.md, "Voice-move access").
 *
 * A moderator's `voice_move` may put a member into a voice channel they cannot
 * see (no VIEW_CHANNEL) or join (no CONNECT). For as long as they stay in that
 * channel's voice room they keep an access to it: the channel is listed for
 * them, they see who is in it and can (re)connect to it. Its text side stays
 * closed: `computePermissions` is not touched, so every message, history,
 * search, unread or poke gate still answers from the stored permissions.
 *
 * The access is held in memory, like the rooms. It is granted only by
 * `handleVoiceMove` and released by the ConnectionManager wherever the user
 * stops being a participant of that room (leave, a join elsewhere, a room torn
 * down), so it never outlives the presence that justifies it. A user holds at
 * most one, as they sit in at most one room.
 */
const accessByUser = new Map<string, string>();

/**
 * The text bits of a channel. A voice-move access never opens them, so they are
 * cleared from the permissions the client is told about when the access is all
 * that lists the channel (the client then shows no history and no composer).
 */
export const CHANNEL_TEXT_BITS =
  PermissionBits.SEND_MESSAGES |
  PermissionBits.MANAGE_MESSAGES |
  PermissionBits.ATTACH_FILES |
  PermissionBits.READ_MESSAGE_HISTORY |
  PermissionBits.ADD_REACTIONS |
  PermissionBits.MENTION_EVERYONE;

/** Record that `userId` was moved into `channelId` without being able to see or join it. */
export function grantVoiceMoveAccess(userId: string, channelId: string): void {
  accessByUser.set(userId, channelId);
}

/**
 * End `userId`'s access to `channelId`, if that is the one they hold.
 * Returns whether an access was removed.
 */
export function releaseVoiceMoveAccess(userId: string, channelId: string): boolean {
  if (accessByUser.get(userId) !== channelId) return false;
  accessByUser.delete(userId);
  return true;
}

export function hasVoiceMoveAccess(userId: string, channelId: string): boolean {
  return accessByUser.get(userId) === channelId;
}

/** Users holding an access to `channelId`. */
export function voiceMoveAccessHolders(channelId: string): string[] {
  const holders: string[] = [];
  for (const [userId, heldChannelId] of accessByUser) {
    if (heldChannelId === channelId) holders.push(userId);
  }
  return holders;
}

function canView(perms: bigint): boolean {
  return (perms & (PermissionBits.VIEW_CHANNEL | PermissionBits.ADMINISTRATOR)) !== 0n;
}

/**
 * Whether a move into `channelId` has to grant an access: the stored
 * permissions do not let `userId` both see and join it.
 */
export function moveNeedsVoiceAccess(userId: string, spaceId: string, channelId: string): boolean {
  const perms = computePermissions(userId, spaceId, channelId);
  if ((perms & PermissionBits.ADMINISTRATOR) !== 0n) return false;
  const needed = PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT;
  return (perms & needed) !== needed;
}

export interface ChannelAccess {
  /**
   * The permissions to tell the client (`myPermissions`) and to check voice
   * entry (CONNECT, SPEAK, STREAM) against. The stored permissions, plus
   * CONNECT under a voice-move access, minus the text bits when the access is
   * all that lists the channel.
   */
  perms: bigint;
  /** Whether the channel is listed for the user. */
  visible: boolean;
  /** Listed only through a voice-move access: no VIEW_CHANNEL, text side closed. */
  voiceAccessOnly: boolean;
}

/**
 * How `channelId` stands for `userId` as far as listing it and its voice go.
 * Pass `perms` when `computePermissions` was already run for this channel.
 * Never use it for a text gate: those keep `computePermissions`.
 */
export function resolveChannelAccess(
  userId: string,
  spaceId: string,
  channelId: string,
  perms: bigint = computePermissions(userId, spaceId, channelId),
): ChannelAccess {
  const viewable = canView(perms);
  if (!hasVoiceMoveAccess(userId, channelId)) {
    return { perms, visible: viewable, voiceAccessOnly: false };
  }
  if (viewable) {
    return { perms: perms | PermissionBits.CONNECT, visible: true, voiceAccessOnly: false };
  }
  return {
    perms: (perms & ~CHANNEL_TEXT_BITS) | PermissionBits.CONNECT,
    visible: true,
    voiceAccessOnly: true,
  };
}

/**
 * Whether `userId` may enter `channelId`'s voice: CONNECT from the stored
 * permissions, or the voice-move access they hold to it. The gate of
 * `voice_join` and of the LiveKit token, so a member moved into a channel they
 * could not join can reconnect to it (a reload, a dropped socket) for as long
 * as they are still in its room.
 */
export function canConnectToVoice(userId: string, spaceId: string, channelId: string): boolean {
  const { perms } = resolveChannelAccess(userId, spaceId, channelId);
  return (perms & (PermissionBits.CONNECT | PermissionBits.ADMINISTRATOR)) !== 0n;
}
