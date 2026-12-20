import { and, eq, ne } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { hasPermission, PermissionBits } from './permissions.js';
import { hasRoleMention, OWNER_MENTION_ID, requiresMentionEveryone } from '@backspace/shared/src/mentions.js';

/**
 * The role-token ids any member of `spaceId` may mention without
 * MENTION_EVERYONE: its roles marked mentionable (never @everyone, which is
 * mentioned by keyword) and `OWNER_MENTION_ID` when the owner made the owner
 * group mentionable.
 */
export function freelyMentionableIds(spaceId: string): Set<string> {
  const db = getDb();
  const ids = new Set(
    db.select({ id: schema.roles.id })
      .from(schema.roles)
      .where(and(eq(schema.roles.spaceId, spaceId), eq(schema.roles.mentionable, 1), ne(schema.roles.id, spaceId)))
      .all()
      .map((row) => row.id),
  );
  const space = db.select({ ownerMentionable: schema.spaces.ownerMentionable })
    .from(schema.spaces).where(eq(schema.spaces.id, spaceId)).get();
  if (space?.ownerMentionable === 1) ids.add(OWNER_MENTION_ID);
  return ids;
}

/**
 * Whether the mass mention rule refuses `userId` storing `content` in
 * `channelId` of `spaceId` (permissions.md, "Mass mentions"): the content
 * needs MENTION_EVERYONE (`requiresMentionEveryone`) and the author does not
 * hold it at channel scope. `before` is the stored text for an edit, so only
 * the mass mentions the edit adds count. A channel with no space (`spaceId`
 * null) grants nobody the permission.
 */
export function massMentionRefused(
  userId: string,
  spaceId: string | null,
  channelId: string,
  content: string | null | undefined,
  before?: string | null,
): boolean {
  const freely = spaceId !== null && hasRoleMention(content) ? freelyMentionableIds(spaceId) : new Set<string>();
  if (!requiresMentionEveryone(content, freely, before)) return false;
  return spaceId === null || !hasPermission(userId, spaceId, PermissionBits.MENTION_EVERYONE, channelId);
}
