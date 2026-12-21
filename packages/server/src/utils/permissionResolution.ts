import {
  PermissionBits,
  ALL_PERMISSIONS,
  stringToPermissions,
} from '@backspace/shared/src/permissions.js';

// The permission resolution algorithm (docs/systems/permissions.md,
// "Resolution Algorithm") as a pure function of the facts it reads. The
// database reads live in `utils/permissions.ts`: `computePermissions` reads
// them for one user, `computeChannelViewers` for every member of a space at
// once. Both resolve through `resolvePermissions`, so the two can never
// disagree.

/** One override row's bits, parsed. */
export interface OverrideRule {
  allow: bigint;
  deny: bigint;
}

/** The override rows of one channel or one category, keyed by target. */
export interface ScopeOverrides {
  /** `targetType = 'role'` rows by role id; the @everyone row is the one whose id is the space id. */
  roles: ReadonlyMap<string, OverrideRule>;
  /** `targetType = 'member'` rows by user id. */
  members: ReadonlyMap<string, OverrideRule>;
}

/** The overrides that apply in a channel: its category's (null outside a category) and its own. */
export interface ChannelOverrides {
  category: ScopeOverrides | null;
  channel: ScopeOverrides;
}

/** One role assignment of the user: its id and its bits (null when the role row is gone). */
export interface AssignedRole {
  id: string;
  permissions: bigint | null;
}

/** What the resolution needs to know about the user. */
export interface UserPermissionFacts {
  userId: string;
  isOwner: boolean;
  isInstanceAdmin: boolean;
  isMember: boolean;
  roles: readonly AssignedRole[];
}

export interface OverrideRow {
  targetType: string;
  targetId: string;
  allow: string;
  deny: string;
}

/** Index a channel's or a category's override rows for `resolvePermissions`. */
export function indexOverrides(rows: readonly OverrideRow[]): ScopeOverrides {
  const roles = new Map<string, OverrideRule>();
  const members = new Map<string, OverrideRule>();
  for (const row of rows) {
    const rule = { allow: stringToPermissions(row.allow), deny: stringToPermissions(row.deny) };
    if (row.targetType === 'role') roles.set(row.targetId, rule);
    else if (row.targetType === 'member') members.set(row.targetId, rule);
  }
  return { roles, members };
}

function applyRule(base: bigint, rule: OverrideRule | undefined): bigint {
  return rule ? (base & ~rule.deny) | rule.allow : base;
}

function applyCombinedRoleRules(base: bigint, scope: ScopeOverrides | null, roleIds: readonly string[]): bigint {
  if (!scope) return base;
  let allow = 0n;
  let deny = 0n;
  for (const roleId of roleIds) {
    const rule = scope.roles.get(roleId);
    if (rule) {
      allow |= rule.allow;
      deny |= rule.deny;
    }
  }
  return (base & ~deny) | allow;
}

/**
 * The user's effective permissions in a space, or in one of its channels when
 * `overrides` is given:
 *
 * 1. Owner, then instance admin → ALL_PERMISSIONS
 * 2. Not a member → 0
 * 3. Base = @everyone | every assigned role; ADMINISTRATOR → ALL_PERMISSIONS
 * 4. Overrides, three tiers, each category first then channel:
 *    @everyone, the user's roles combined, the user's own.
 */
export function resolvePermissions(
  user: UserPermissionFacts,
  everyonePermissions: bigint,
  overrides: ChannelOverrides | null,
  spaceId: string,
): bigint {
  if (user.isOwner || user.isInstanceAdmin) return ALL_PERMISSIONS;
  if (!user.isMember) return 0n;

  let base = everyonePermissions;
  for (const role of user.roles) {
    if (role.permissions !== null) base |= role.permissions;
  }
  if ((base & PermissionBits.ADMINISTRATOR) !== 0n) return ALL_PERMISSIONS;
  if (!overrides) return base;

  const { category, channel } = overrides;
  const roleIds = user.roles.map((role) => role.id);

  // Tier 1: @everyone (the role override whose id is the space id).
  base = applyRule(base, category?.roles.get(spaceId));
  base = applyRule(base, channel.roles.get(spaceId));

  // Tier 2: the user's roles, combined.
  base = applyCombinedRoleRules(base, category, roleIds);
  base = applyCombinedRoleRules(base, channel, roleIds);

  // Tier 3: the user's own override.
  base = applyRule(base, category?.members.get(user.userId));
  base = applyRule(base, channel.members.get(user.userId));

  return base;
}
