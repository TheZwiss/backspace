import { DEFAULT_OWNER_DISPLAY, type MemberWithUser, type OwnerDisplay, type Role, type Space } from '@backspace/shared';

// How a space's member list groups and colours its members, in one place for
// every surface that shows them: the desktop member list, the phone members
// screen and the author name on a space message.
//
// A member's top role is their role with the highest position (their rank,
// docs/systems/permissions.md, "Role hierarchy"). Their name takes its colour;
// anyone without a role has no colour of their own and the surface's text
// colour applies. The owner can hold roles too; how they are shown next to
// them is the space's owner display (`OwnerDisplay`, docs/systems/spaces.md,
// "Owner display"): their own group or not, and their own colour (rose by
// default) under or over their top role's.

/** The default colour of the owner's name. */
export const OWNER_NAME_COLOR = 'rgb(var(--accent-rose))';

/** What the member list needs to know about a space's owner. */
export type SpaceOwnerSource = Pick<Space, 'ownerId' | 'ownerDisplay'>;

/** The space's owner display, or the defaults from a host that does not keep one. */
export function ownerDisplayOf(space: Pick<Space, 'ownerDisplay'> | undefined): OwnerDisplay {
  return space?.ownerDisplay ?? DEFAULT_OWNER_DISPLAY;
}

/**
 * Whether the space's host keeps the owner display. A host from before the
 * setting does not send `ownerDisplay` and ignores it in a PATCH, so the
 * controls are hidden there rather than offered and silently dropped.
 */
export function hostKeepsOwnerDisplay(space: Pick<Space, 'ownerDisplay'>): boolean {
  return space.ownerDisplay !== undefined;
}

/**
 * The owner's own colour: the one they chose, or rose. `fallback` is the rose
 * to use, for a surface that needs a hex value rather than the theme token.
 */
export function ownerColor(space: Pick<Space, 'ownerDisplay'> | undefined, fallback: string = OWNER_NAME_COLOR): string {
  return ownerDisplayOf(space).color ?? fallback;
}

/** The member's top role, or undefined without one. @everyone is never among a member's roles. */
export function memberTopRole(member: Pick<MemberWithUser, 'roles'>): Role | undefined {
  let top: Role | undefined;
  for (const role of member.roles ?? []) {
    if (!top || role.position > top.position) top = role;
  }
  return top;
}

/**
 * Whether a role groups its holders in the member list. A role from a host
 * before the setting carries no `hoisted` and groups them, as every role did.
 */
export function roleIsShownApart(role: Pick<Role, 'hoisted'>): boolean {
  return role.hoisted !== false;
}

/** The member's highest role shown apart (`roleIsShownApart`), the one they are listed under; undefined without one. */
export function memberGroupRole(member: Pick<MemberWithUser, 'roles'>): Role | undefined {
  let top: Role | undefined;
  for (const role of member.roles ?? []) {
    if (roleIsShownApart(role) && (!top || role.position > top.position)) top = role;
  }
  return top;
}

/** Whether `member` owns `space`. */
export function isSpaceOwner(member: Pick<MemberWithUser, 'userId'>, space: SpaceOwnerSource | undefined): boolean {
  return space !== undefined && member.userId === space.ownerId;
}

/**
 * The colour of the member's name, or undefined for the surface's own text
 * colour. `ownerFallback` is the owner's default rose (see `ownerColor`).
 */
export function memberNameColor(
  member: Pick<MemberWithUser, 'userId' | 'roles'>,
  space: SpaceOwnerSource | undefined,
  ownerFallback: string = OWNER_NAME_COLOR,
): string | undefined {
  const top = memberTopRole(member);
  if (!isSpaceOwner(member, space)) return top?.color;
  if (top && !ownerDisplayOf(space).colorOverridesRoles) return top.color;
  return ownerColor(space, ownerFallback);
}

/** Whether a crown goes beside the member's name in the member list. */
export function memberShowsCrown(member: Pick<MemberWithUser, 'userId'>, space: SpaceOwnerSource | undefined): boolean {
  return isSpaceOwner(member, space) && ownerDisplayOf(space).crown;
}

/**
 * The owner group's heading as the space's host stores it: the owner title,
 * or null for the translated default ("Owner"). It labels the group, never the
 * owner's name: the owner's row, messages and profile show their nickname or
 * account name like anyone else's (`spaceMemberName`). Every surface that
 * shows the heading reads it here.
 */
export function ownerGroupTitle(space: { ownerTitle?: string | null }): string | null {
  return typeof space.ownerTitle === 'string' ? space.ownerTitle : null;
}

/**
 * Whether the space's host keeps owner titles. A host on 1.10.0 or older does
 * not send `ownerTitle` and ignores it in a PATCH, so a title written there
 * would be dropped without an error.
 */
export function hostKeepsOwnerTitle(space: { ownerTitle?: string | null }): boolean {
  return space.ownerTitle !== undefined;
}

/**
 * Which heading a member is listed under: the owner first (unless the owner
 * display lists them with everyone else), then one group per role shown
 * apart, highest first, each member under their highest such role, then
 * everyone online without one. The name colour stays the top role's, shown
 * apart or not.
 */
export type MemberGroupKind = 'owner' | 'role' | 'online';

export interface MemberGroup {
  key: string;
  kind: MemberGroupKind;
  /** The role name for `kind: 'role'`; null for the translated headings. */
  label: string | null;
  /** Orders the groups: higher first. */
  position: number;
}

/** The group `member` is listed under. */
export function memberGroup(member: MemberWithUser, space: SpaceOwnerSource | undefined): MemberGroup {
  if (isSpaceOwner(member, space) && ownerDisplayOf(space).hoisted) {
    return { key: '__owner__', kind: 'owner', label: null, position: Infinity };
  }
  const shown = memberGroupRole(member);
  if (shown) return { key: shown.id, kind: 'role', label: shown.name.toUpperCase(), position: shown.position };
  return { key: '__online__', kind: 'online', label: null, position: -1 };
}

/**
 * The online members grouped by `memberGroup`, groups highest first, and the
 * offline members as one list (roles do not group them).
 */
export function groupMembers(
  members: readonly MemberWithUser[],
  space: SpaceOwnerSource | undefined,
): { groups: (MemberGroup & { members: MemberWithUser[] })[]; offline: MemberWithUser[] } {
  const byKey = new Map<string, MemberGroup & { members: MemberWithUser[] }>();
  const offline: MemberWithUser[] = [];
  for (const member of members) {
    if (member.user.status === 'offline') {
      offline.push(member);
      continue;
    }
    const group = memberGroup(member, space);
    const entry = byKey.get(group.key) ?? { ...group, members: [] };
    entry.members.push(member);
    byKey.set(group.key, entry);
  }
  return { groups: [...byKey.values()].sort((a, b) => b.position - a.position), offline };
}
