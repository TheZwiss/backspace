import { eq, and, sql } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import {
  PermissionBits,
  ALL_PERMISSIONS,
  stringToPermissions,
  permissionsToString,
} from '@backspace/shared/src/permissions.js';
import {
  resolvePermissions,
  indexOverrides,
  type AssignedRole,
  type ChannelOverrides,
  type UserPermissionFacts,
} from './permissionResolution.js';

// Re-export for convenience
export { PermissionBits, ALL_PERMISSIONS, permissionsToString, stringToPermissions };

// ─── Core Resolution Engine ─────────────────────────────────────────────────

// The algorithm itself is `resolvePermissions` (utils/permissionResolution.ts);
// this module reads the facts it needs from the database.

type Db = ReturnType<typeof getDb>;

function readEveryonePermissions(db: Db, spaceId: string): bigint {
  const everyoneRole = db.select({ permissions: schema.roles.permissions }).from(schema.roles)
    .where(and(eq(schema.roles.id, spaceId), eq(schema.roles.spaceId, spaceId)))
    .get();
  return everyoneRole ? stringToPermissions(everyoneRole.permissions) : 0n;
}

/**
 * The overrides that apply in `channelId`, or null when the channel does not
 * exist (the user's space-level permissions then apply).
 */
function readChannelOverrides(db: Db, channelId: string): ChannelOverrides | null {
  const channel = db.select({ categoryId: schema.channels.categoryId }).from(schema.channels)
    .where(eq(schema.channels.id, channelId)).get();
  if (!channel) return null;
  const category = channel.categoryId
    ? indexOverrides(db.select().from(schema.categoryOverrides)
      .where(eq(schema.categoryOverrides.categoryId, channel.categoryId))
      .all())
    : null;
  const own = indexOverrides(db.select().from(schema.channelOverrides)
    .where(eq(schema.channelOverrides.channelId, channelId))
    .all());
  return { category, channel: own };
}

/**
 * The role assignments in `spaceId`, with each role's bits, grouped by user;
 * only `userId`'s when given. An assignment whose role row is gone keeps its
 * id (its overrides still apply) with null bits.
 */
function readAssignedRoles(db: Db, spaceId: string, userId?: string): Map<string, AssignedRole[]> {
  const rows = db.select({
    userId: schema.memberRoles.userId,
    roleId: schema.memberRoles.roleId,
    permissions: schema.roles.permissions,
    roleExists: schema.roles.id,
  }).from(schema.memberRoles)
    .leftJoin(schema.roles, eq(schema.roles.id, schema.memberRoles.roleId))
    .where(userId === undefined
      ? eq(schema.memberRoles.spaceId, spaceId)
      : and(eq(schema.memberRoles.spaceId, spaceId), eq(schema.memberRoles.userId, userId)))
    .all();
  const byUser = new Map<string, AssignedRole[]>();
  for (const row of rows) {
    const assigned = byUser.get(row.userId) ?? [];
    assigned.push({ id: row.roleId, permissions: row.roleExists === null ? null : stringToPermissions(row.permissions) });
    byUser.set(row.userId, assigned);
  }
  return byUser;
}

/**
 * Compute the effective permissions for a user in a space, optionally scoped
 * to a specific channel (docs/systems/permissions.md, "Resolution Algorithm"):
 *
 * 1. Owner, instance admin → ALL_PERMISSIONS
 * 2. Not a member → 0
 * 3. Base = @everyone.permissions | union of all assigned role permissions;
 *    ADMINISTRATOR in base → ALL_PERMISSIONS
 * 4. If channelId provided, apply the category's then the channel's overrides
 *    for @everyone, the user's roles combined, then the user.
 */
export function computePermissions(userId: string, spaceId: string, channelId?: string): bigint {
  const db = getDb();

  const space = db.select({ ownerId: schema.spaces.ownerId }).from(schema.spaces)
    .where(eq(schema.spaces.id, spaceId)).get();
  if (!space) return 0n;

  const userRow = db.select({ isAdmin: schema.users.isAdmin }).from(schema.users)
    .where(eq(schema.users.id, userId)).get();
  const isOwner = space.ownerId === userId;
  const isInstanceAdmin = userRow?.isAdmin === 1;
  // Owner and instance admin hold everything: nothing more to read.
  if (isOwner || isInstanceAdmin) return ALL_PERMISSIONS;

  // A user who has not joined the space has NO permissions in it. Without
  // this, the @everyone role leaks default member rights (VIEW_CHANNEL,
  // READ_MESSAGE_HISTORY, CREATE_INVITE, …) to any authenticated non-member.
  if (!getMember(spaceId, userId)) return 0n;

  const facts: UserPermissionFacts = {
    userId,
    isOwner,
    isInstanceAdmin,
    isMember: true,
    roles: readAssignedRoles(db, spaceId, userId).get(userId) ?? [],
  };
  const overrides = channelId ? readChannelOverrides(db, channelId) : null;
  return resolvePermissions(facts, readEveryonePermissions(db, spaceId), overrides, spaceId);
}

/**
 * The bits a member must hold in a channel to be listed in its member list
 * (`GET /api/channels/:id/viewers`): seeing a text channel; seeing a voice
 * channel and being allowed to join it.
 */
export function channelViewerRequirement(channelType: string): bigint {
  return channelType === 'voice'
    ? PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT
    : PermissionBits.VIEW_CHANNEL;
}

/**
 * The ids of the members of the channel's space who hold every bit of
 * `channelViewerRequirement` in it, or null when the channel is not a space
 * channel. Reads the space's roles, members and overrides once and resolves
 * each member with `resolvePermissions`, the same algorithm as
 * `computePermissions` (calling that once per member costs about 1 ms per
 * member; this about 3 µs, docs/systems/permissions.md, "Channel viewers").
 */
export function computeChannelViewers(channelId: string): string[] | null {
  const db = getDb();
  const channel = db.select({ spaceId: schema.channels.spaceId, type: schema.channels.type })
    .from(schema.channels).where(eq(schema.channels.id, channelId)).get();
  if (!channel) return null;
  const { spaceId } = channel;

  const space = db.select({ ownerId: schema.spaces.ownerId }).from(schema.spaces)
    .where(eq(schema.spaces.id, spaceId)).get();
  if (!space) return null;

  const members = db.select({ userId: schema.spaceMembers.userId, isAdmin: schema.users.isAdmin })
    .from(schema.spaceMembers)
    .leftJoin(schema.users, eq(schema.users.id, schema.spaceMembers.userId))
    .where(eq(schema.spaceMembers.spaceId, spaceId))
    .all();
  const assignedRoles = readAssignedRoles(db, spaceId);
  const everyonePermissions = readEveryonePermissions(db, spaceId);
  const overrides = readChannelOverrides(db, channelId);
  const required = channelViewerRequirement(channel.type);

  const viewers: string[] = [];
  for (const member of members) {
    const perms = resolvePermissions({
      userId: member.userId,
      isOwner: member.userId === space.ownerId,
      isInstanceAdmin: member.isAdmin === 1,
      isMember: true,
      roles: assignedRoles.get(member.userId) ?? [],
    }, everyonePermissions, overrides, spaceId);
    if ((perms & required) === required) viewers.push(member.userId);
  }
  return viewers;
}

/**
 * Check if a user has a specific permission in a space/channel.
 */
export function hasPermission(
  userId: string,
  spaceId: string,
  permission: bigint,
  channelId?: string,
): boolean {
  const perms = computePermissions(userId, spaceId, channelId);
  // ADMINISTRATOR grants everything
  if ((perms & PermissionBits.ADMINISTRATOR) !== 0n) return true;
  return (perms & permission) === permission;
}

// ─── Existing helpers ───────────────────────────────────────────────────────

export function getMember(spaceId: string, userId: string) {
  const db = getDb();
  return db.select().from(schema.spaceMembers)
    .where(and(
      eq(schema.spaceMembers.spaceId, spaceId),
      eq(schema.spaceMembers.userId, userId),
    ))
    .get();
}

export function isMember(spaceId: string, userId: string): boolean {
  return getMember(spaceId, userId) !== undefined;
}

export function isSpaceOwner(spaceId: string, userId: string): boolean {
  const db = getDb();
  const space = db.select().from(schema.spaces).where(eq(schema.spaces.id, spaceId)).get();
  return space?.ownerId === userId;
}

export function getChannelSpaceId(channelId: string): string | null {
  const db = getDb();
  const channel = db.select().from(schema.channels).where(eq(schema.channels.id, channelId)).get();
  return channel?.spaceId ?? null;
}

export function isDmMember(dmChannelId: string, userId: string): boolean {
  const db = getDb();
  const member = db.select().from(schema.dmMembers)
    .where(and(
      eq(schema.dmMembers.dmChannelId, dmChannelId),
      eq(schema.dmMembers.userId, userId),
    ))
    .get();
  return member !== undefined;
}

/**
 * True when a DM is a 1-on-1 (ownerId NULL) whose only other participant(s)
 * are tombstoned (isDeleted=1). Used to make a Deleted-User thread read-only:
 * no message create/edit/delete, so we never enqueue doomed/mis-directed relays.
 */
export function isDeadOneOnOne(dmChannelId: string, requesterId: string): boolean {
  const db = getDb();
  const channel = db.select({ ownerId: schema.dmChannels.ownerId })
    .from(schema.dmChannels).where(eq(schema.dmChannels.id, dmChannelId)).get();
  if (!channel || channel.ownerId !== null) return false; // groups are never a dead 1-on-1
  const others = db.select({ isDeleted: schema.users.isDeleted })
    .from(schema.dmMembers)
    .innerJoin(schema.users, eq(schema.dmMembers.userId, schema.users.id))
    .where(and(
      eq(schema.dmMembers.dmChannelId, dmChannelId),
      sql`${schema.dmMembers.userId} != ${requesterId}`,
    ))
    .all();
  if (others.length === 0) return false;
  return others.every(o => o.isDeleted === 1);
}

export function isBanned(spaceId: string, userId: string): boolean {
  const db = getDb();
  const ban = db.select().from(schema.bans)
    .where(and(
      eq(schema.bans.spaceId, spaceId),
      eq(schema.bans.userId, userId),
    ))
    .get();
  return ban !== undefined;
}
