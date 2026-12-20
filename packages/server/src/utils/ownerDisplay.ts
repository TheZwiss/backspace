import { DEFAULT_OWNER_DISPLAY, type OwnerDisplay } from '@backspace/shared';
import type { normalizeOwnerDisplayPatch } from '@backspace/shared/src/constants.js';
import type { schema } from '../db/index.js';

type SpaceRow = typeof schema.spaces.$inferSelect;
type SpaceColumns = Partial<typeof schema.spaces.$inferInsert>;
type OwnerDisplayRow = Pick<SpaceRow, 'ownerHoisted' | 'ownerColor' | 'ownerColorOverride' | 'ownerCrown' | 'ownerMentionable'>;

/** A space row's owner display settings as `Space.ownerDisplay` carries them. */
export function ownerDisplayView(row: OwnerDisplayRow): OwnerDisplay {
  return {
    hoisted: row.ownerHoisted === 1,
    color: row.ownerColor ?? null,
    colorOverridesRoles: row.ownerColorOverride === 1,
    crown: row.ownerCrown === 1,
    mentionable: row.ownerMentionable === 1,
  };
}

/** The `spaces` columns a validated owner display change (`normalizeOwnerDisplayPatch`) writes. */
export function ownerDisplayColumns(patch: NonNullable<ReturnType<typeof normalizeOwnerDisplayPatch>>): SpaceColumns {
  const columns: SpaceColumns = {};
  if (patch.hoisted !== undefined) columns.ownerHoisted = patch.hoisted ? 1 : 0;
  if (patch.color !== undefined) columns.ownerColor = patch.color;
  if (patch.colorOverridesRoles !== undefined) columns.ownerColorOverride = patch.colorOverridesRoles ? 1 : 0;
  if (patch.crown !== undefined) columns.ownerCrown = patch.crown ? 1 : 0;
  if (patch.mentionable !== undefined) columns.ownerMentionable = patch.mentionable ? 1 : 0;
  return columns;
}

/**
 * The owner display columns an ownership transfer writes: the defaults. The
 * settings were the previous owner's choices about how they are shown, like
 * the owner title the transfer clears too.
 */
export const OWNER_DISPLAY_RESET_COLUMNS: SpaceColumns = ownerDisplayColumns({ ...DEFAULT_OWNER_DISPLAY });
