import { describe, it, expect } from 'vitest';
import type { MemberWithUser, Role, User } from '@backspace/shared';
import { DEFAULT_OWNER_DISPLAY, type OwnerDisplay } from '@backspace/shared';
import { groupMembers, hostKeepsOwnerDisplay, hostKeepsOwnerTitle, memberGroup, memberNameColor, memberShowsCrown, memberTopRole, ownerColor, roleIsShownApart, ownerDisplayOf, ownerGroupTitle, OWNER_NAME_COLOR } from './memberGroups';

function role(id: string, position: number, color: string): Role {
  return { id, spaceId: 's', name: id, color, position, permissions: '0', createdAt: 1 };
}
function member(userId: string, roles: Role[], status: User['status'] = 'online'): MemberWithUser {
  return {
    spaceId: 's', userId, nickname: null, joinedAt: 1, roles,
    user: {
      id: userId, username: userId, displayName: null, avatar: null, banner: null, accentColor: null, avatarColor: null,
      bio: null, status, customStatus: null, isAdmin: false, createdAt: 1, homeInstance: null, homeUserId: null, replicatedInstances: [],
    },
  };
}

// The server lists a member's roles lowest first (#365: the owner's group
// used to take the first role above 0, which is the lowest).
const LOW = role('r-low', 1, '#a5f3c4');
const TOP = role('r-top', 3, '#c4b5fd');
// A space from a host that sends no owner display reads as the defaults.
const OWNER = { ownerId: 'owner' };
const withDisplay = (display: Partial<OwnerDisplay>) => ({ ownerId: 'owner', ownerDisplay: { ...DEFAULT_OWNER_DISPLAY, ...display } });

describe('member colour and group', () => {
  it('takes the top role, whatever order the roles arrive in', () => {
    expect(memberTopRole(member('a', [LOW, TOP]))).toBe(TOP);
    expect(memberNameColor(member('a', [LOW, TOP]), OWNER)).toBe(TOP.color);
    expect(memberGroup(member('a', [LOW, TOP]), OWNER)).toMatchObject({ key: 'r-top', kind: 'role', position: 3 });
  });

  it('colours the owner by their top role, and rose without one', () => {
    expect(memberNameColor(member('owner', [LOW, TOP]), OWNER)).toBe(TOP.color);
    expect(memberNameColor(member('owner', []), OWNER)).toBe(OWNER_NAME_COLOR);
    expect(memberGroup(member('owner', [LOW, TOP]), OWNER).kind).toBe('owner');
  });

  it('leaves a member without a role uncoloured', () => {
    expect(memberNameColor(member('plain', []), OWNER)).toBeUndefined();
    expect(memberGroup(member('plain', []), OWNER).kind).toBe('online');
  });

  it('groups online members highest first and keeps offline members apart', () => {
    const { groups, offline } = groupMembers([
      member('plain', []), member('low', [LOW]), member('owner', [LOW]), member('top', [LOW, TOP]), member('away', [TOP], 'offline'),
    ], OWNER);
    expect(groups.map((g) => [g.key, g.members.map((m) => m.userId)])).toEqual([
      ['__owner__', ['owner']], ['r-top', ['top']], ['r-low', ['low']], ['__online__', ['plain']],
    ]);
    expect(offline.map((m) => m.userId)).toEqual(['away']);
  });
});

describe('roles shown apart', () => {
  const HIDDEN_TOP = { ...TOP, hoisted: false };
  it('lists a member under their highest role shown apart, coloured by their top role', () => {
    const m = member('a', [LOW, HIDDEN_TOP]);
    expect(memberGroup(m, OWNER)).toMatchObject({ key: 'r-low', kind: 'role', position: 1 });
    expect(memberNameColor(m, OWNER)).toBe(TOP.color);
  });

  it('lists a member whose roles are all hidden with everyone online', () => {
    expect(memberGroup(member('a', [{ ...LOW, hoisted: false }, HIDDEN_TOP]), OWNER).kind).toBe('online');
  });

  it('groups by every role from a host that does not send the setting', () => {
    expect(roleIsShownApart(LOW)).toBe(true);
    expect(roleIsShownApart({ hoisted: false })).toBe(false);
  });

  it('applies to the owner when the owner display does not list them apart', () => {
    expect(memberGroup(member('owner', [LOW, HIDDEN_TOP]), withDisplay({ hoisted: false })).key).toBe('r-low');
  });
});

describe('owner display', () => {
  it('falls back to the defaults on a host that does not keep it', () => {
    expect(ownerDisplayOf(OWNER)).toEqual(DEFAULT_OWNER_DISPLAY);
    expect(hostKeepsOwnerDisplay(OWNER)).toBe(false);
    expect(hostKeepsOwnerDisplay(withDisplay({}))).toBe(true);
    expect(ownerColor(OWNER)).toBe(OWNER_NAME_COLOR);
  });

  it('lists the owner under their top role, or with everyone online, when not hoisted', () => {
    const space = withDisplay({ hoisted: false });
    expect(memberGroup(member('owner', [LOW, TOP]), space)).toMatchObject({ key: 'r-top', kind: 'role' });
    expect(memberGroup(member('owner', []), space).kind).toBe('online');
  });

  it('uses the chosen colour without a role, under a role, or over it', () => {
    const chosen = withDisplay({ color: '#123456' });
    expect(memberNameColor(member('owner', []), chosen)).toBe('#123456');
    expect(memberNameColor(member('owner', [TOP]), chosen)).toBe(TOP.color);
    expect(memberNameColor(member('owner', [TOP]), withDisplay({ color: '#123456', colorOverridesRoles: true }))).toBe('#123456');
    expect(memberNameColor(member('owner', [TOP]), withDisplay({ colorOverridesRoles: true }))).toBe(OWNER_NAME_COLOR);
    // Only the owner is affected.
    expect(memberNameColor(member('plain', []), withDisplay({ color: '#123456', colorOverridesRoles: true }))).toBeUndefined();
  });

  it('shows the crown for the owner only, and only when asked', () => {
    expect(memberShowsCrown(member('owner', []), OWNER)).toBe(false);
    expect(memberShowsCrown(member('owner', []), withDisplay({ crown: true }))).toBe(true);
    expect(memberShowsCrown(member('plain', []), withDisplay({ crown: true }))).toBe(false);
  });
});

describe('owner group title', () => {
  it('reads the stored title, or null for the default heading', () => {
    expect(ownerGroupTitle({ ownerTitle: 'Captain' })).toBe('Captain');
    expect(ownerGroupTitle({ ownerTitle: null })).toBeNull();
    expect(ownerGroupTitle({})).toBeNull();
  });

  it('treats a host that does not send the field as one that does not keep titles', () => {
    expect(hostKeepsOwnerTitle({ ownerTitle: null })).toBe(true);
    expect(hostKeepsOwnerTitle({ ownerTitle: 'Captain' })).toBe(true);
    expect(hostKeepsOwnerTitle({})).toBe(false);
  });
});
