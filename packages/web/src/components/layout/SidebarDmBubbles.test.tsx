import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DmChannel, User, UserStatus } from '@backspace/shared';
import { useSpaceStore } from '../../stores/spaceStore';
import { useChatStore } from '../../stores/chatStore';
import { useDmSidebarPinStore } from '../../stores/dmSidebarPinStore';
import { SidebarDmBubbles } from './SidebarDmBubbles';

vi.mock('../../audio/AudioManager', () => ({ AudioManager: { getInstance: () => ({ setOutputDevice: vi.fn(), setVolume: vi.fn() }) } }));
vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn() }));

function makeUser(id: string, status: UserStatus): User {
  return {
    id,
    username: id,
    displayName: null,
    avatar: null,
    banner: null,
    accentColor: null,
    avatarColor: null,
    bio: null,
    status,
    customStatus: null,
    isAdmin: false,
  } as User;
}

function makeDm(id: string, members: User[], ownerId: string | null = null): DmChannel {
  return { id, members, ownerId, name: null, icon: null, lastMessage: null } as unknown as DmChannel;
}

function setDms(dms: DmChannel[]) {
  useSpaceStore.setState({ dmChannels: dms, userViews: new Map(), channelOriginMap: new Map() });
  for (const dm of dms) for (const member of dm.members) useSpaceStore.getState().upsertUserView(member, '');
}

function renderStrip() {
  return render(<MemoryRouter><SidebarDmBubbles /></MemoryRouter>);
}

beforeEach(() => {
  useDmSidebarPinStore.getState().reset();
  useChatStore.setState({ unreadChannels: new Set() });
});

describe('DM bubble status', () => {
  it('shows a pinned 1-on-1 partner\'s status in the corner', () => {
    setDms([makeDm('dm-a', [makeUser('alice', 'idle')])]);
    useDmSidebarPinStore.setState({ pins: ['channel:dm-a'] });
    renderStrip();
    const dot = screen.getByTestId('dm-bubble-status');
    expect(dot).toHaveAttribute('data-status', 'idle');
    expect(dot.firstElementChild).toHaveClass('bg-status-idle');
  });

  it('shows the status of an unread, unpinned 1-on-1 too', () => {
    setDms([makeDm('dm-b', [makeUser('bob', 'dnd')])]);
    useChatStore.setState({ unreadChannels: new Set(['dm-b']) });
    renderStrip();
    expect(screen.getByTestId('dm-bubble-status')).toHaveAttribute('data-status', 'dnd');
  });

  it('follows presence updates', () => {
    const bob = makeUser('bob', 'online');
    setDms([makeDm('dm-b', [bob])]);
    useChatStore.setState({ unreadChannels: new Set(['dm-b']) });
    renderStrip();
    expect(screen.getByTestId('dm-bubble-status')).toHaveAttribute('data-status', 'online');
    act(() => useSpaceStore.getState().updateMemberPresence(bob, '', 'offline'));
    expect(screen.getByTestId('dm-bubble-status')).toHaveAttribute('data-status', 'offline');
  });

  it('draws no status on a group bubble', () => {
    setDms([makeDm('dm-g', [makeUser('alice', 'online'), makeUser('bob', 'online')], 'alice')]);
    useDmSidebarPinStore.setState({ pins: ['channel:dm-g'] });
    renderStrip();
    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(screen.queryByTestId('dm-bubble-status')).toBeNull();
  });
});
