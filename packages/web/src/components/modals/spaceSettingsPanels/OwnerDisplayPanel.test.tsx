import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_OWNER_DISPLAY, type MemberWithUser, type Role, type User } from '@backspace/shared';

// Reached transitively via spaceStore -> chatStore -> useWebSocket -> voiceStore.
vi.mock('../../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }),
  },
}));

import { RolesPanel } from './RolesPanel';
import { useSpaceStore, type TaggedSpace } from '../../../stores/spaceStore';
import { useAuthStore } from '../../../stores/authStore';
import { useUIStore } from '../../../stores/uiStore';
import { ALL_PERMISSIONS, PermissionBits, permissionsToString } from '../../../utils/permissions';
import { api } from '../../../api/client';

// The owner entry above the role list opens the owner display editor:
// everyone who sees the panel can look, only the owner can change it, and
// one save writes the title and the display together.

const SPACE_ID = 'space-1';
const SPACE: TaggedSpace = {
  id: SPACE_ID, name: 'Space', icon: null, banner: null, avatarColor: null, ownerId: 'owner', ownerTitle: null,
  ownerDisplay: { ...DEFAULT_OWNER_DISPLAY },
  inviteCode: null, visibility: 'public', directoryListed: false, description: null, createdAt: 1, _instanceOrigin: '',
};
const LEADS: Role = { id: 'r-lead', spaceId: SPACE_ID, name: 'Leads', color: '#c4b5fd', position: 1, mentionable: false, permissions: permissionsToString(PermissionBits.MANAGE_ROLES), createdAt: 1 };

function user(id: string): User {
  return {
    id, username: id, displayName: id, avatar: null, banner: null, accentColor: null, avatarColor: null, bio: null,
    status: 'online', customStatus: null, isAdmin: false, createdAt: 1, homeInstance: null, homeUserId: null,
    replicatedInstances: [],
  };
}
function member(id: string, roles: Role[]): MemberWithUser {
  return { spaceId: SPACE_ID, userId: id, nickname: null, joinedAt: 1, user: user(id), roles };
}

let updateSpace: ReturnType<typeof vi.fn>;

function seed(viewer: string, space: TaggedSpace = SPACE): void {
  useUIStore.setState({ isMobile: false });
  useAuthStore.setState({ user: user(viewer) });
  updateSpace = vi.fn(async () => undefined);
  useSpaceStore.setState({
    spaces: [space],
    currentSpaceId: SPACE_ID,
    roles: [LEADS],
    members: [member('owner', []), member('lead', [LEADS])],
    spacePermissions: new Map([[SPACE_ID, permissionsToString(ALL_PERMISSIONS)]]),
    loadSpaceDetail: vi.fn(async () => undefined),
    updateSpace,
  });
}

describe('owner display in Space Settings > Roles', () => {
  beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); });

  it('lets the owner change the display and the title in one save', async () => {
    seed('owner');
    const actor = userEvent.setup({ delay: null });
    render(<RolesPanel spaceId={SPACE_ID} />);

    await actor.click(screen.getByRole('button', { name: /Owner/ }));
    await actor.type(screen.getByLabelText('Owner title'), 'Captain');
    await actor.click(screen.getByRole('switch', { name: "Show a crown next to the owner's name in the member list" }));
    await actor.click(screen.getByRole('switch', { name: 'Allow anyone to @mention the owner' }));
    await actor.click(screen.getByRole('button', { name: 'Save' }));

    expect(updateSpace).toHaveBeenCalledWith(SPACE_ID, {
      ownerTitle: 'Captain',
      ownerDisplay: { crown: true, mentionable: true },
    });
  });

  it('shows a manager the settings without letting them change anything', async () => {
    seed('lead');
    const actor = userEvent.setup({ delay: null });
    render(<RolesPanel spaceId={SPACE_ID} />);

    await actor.click(screen.getByRole('button', { name: /Owner/ }));
    expect(screen.getByText('Only the owner can change how the owner is shown.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: "Show a crown next to the owner's name in the member list" })).toBeDisabled();
    expect(screen.getByLabelText('Owner title')).toBeDisabled();
  });

  it('is not offered on a host that does not keep the owner display', () => {
    const legacy: TaggedSpace = { ...SPACE };
    delete legacy.ownerDisplay;
    seed('owner', legacy);
    render(<RolesPanel spaceId={SPACE_ID} />);

    expect(screen.queryByText('Has every permission. Choose how the owner is shown.')).not.toBeInTheDocument();
  });
});

describe('the role editor\'s mentionable switch', () => {
  it('saves the switch, and hides it on a role from a host that does not keep it', async () => {
    seed('owner');
    // The space is on the home instance, whose client is `api`.
    const update = vi.spyOn(api.roles, 'update').mockResolvedValue({ ...LEADS, mentionable: true });
    const actor = userEvent.setup({ delay: null });
    const view = render(<RolesPanel spaceId={SPACE_ID} />);

    await actor.click(screen.getByText('Leads'));
    await actor.click(screen.getByRole('switch', { name: 'Allow anyone to @mention this role' }));
    await actor.click(screen.getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith(SPACE_ID, 'r-lead', { mentionable: true });

    view.unmount();
    const legacyRole: Role = { ...LEADS };
    delete legacyRole.mentionable;
    useSpaceStore.setState({ roles: [legacyRole] });
    render(<RolesPanel spaceId={SPACE_ID} />);
    await actor.click(screen.getByText('Leads'));
    expect(screen.queryByRole('switch', { name: 'Allow anyone to @mention this role' })).not.toBeInTheDocument();
    update.mockRestore();
  });
});

describe('the role editor\'s shown-apart switch', () => {
  it('saves the switch, and hides it on a role from a host that does not keep it', async () => {
    seed('owner');
    useSpaceStore.setState({ roles: [{ ...LEADS, hoisted: true }] });
    const update = vi.spyOn(api.roles, 'update').mockResolvedValue({ ...LEADS, hoisted: false });
    const actor = userEvent.setup({ delay: null });
    const view = render(<RolesPanel spaceId={SPACE_ID} />);

    await actor.click(screen.getByText('Leads'));
    const toggle = screen.getByRole('switch', { name: 'Show members with this role separately in the member list' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await actor.click(toggle);
    await actor.click(screen.getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith(SPACE_ID, 'r-lead', { hoisted: false });

    view.unmount();
    useSpaceStore.setState({ roles: [LEADS] });
    render(<RolesPanel spaceId={SPACE_ID} />);
    await actor.click(screen.getByText('Leads'));
    expect(screen.queryByRole('switch', { name: 'Show members with this role separately in the member list' })).not.toBeInTheDocument();
    update.mockRestore();
  });
});
