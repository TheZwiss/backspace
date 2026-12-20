import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { User } from '@backspace/shared';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via the voice components and stores.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));
vi.mock('../../hooks/useHubUpdateState', () => ({
  useHubUpdateState: () => ({ state: 'current', version: '1.2.0' }),
}));

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { ChannelSidebar } from './ChannelSidebar';

const jannis: User = {
  id: 'jannis', username: 'jannis', displayName: 'Jannis', avatar: null, banner: null,
  accentColor: null, avatarColor: null, bio: null, status: 'online', customStatus: null,
  isAdmin: false, createdAt: 1, homeInstance: null, homeUserId: null, replicatedInstances: [],
};

const closedPopout = { user: null, origin: '', anchor: null, placement: 'right' as const, member: null, statusPicker: false };

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/channels/@me']}>
      <ChannelSidebar />
    </MemoryRouter>,
  );
}

/** The avatar + name area at the bottom of the sidebar. */
function userArea(): HTMLElement {
  const area = screen.getByText('@jannis').closest<HTMLElement>('[role="button"]');
  if (!area) throw new Error('no user area');
  return area;
}

beforeEach(() => {
  useChatStore.setState({ currentChannelId: null });
  useSpaceStore.setState({ spaces: [], currentSpaceId: null, channels: [], dmChannels: [] });
  useUIStore.setState({ showDms: true, isMobile: false, userProfilePopout: closedPopout });
  useAuthStore.setState({ user: jannis, trueHomeStatus: null });
});

afterEach(() => {
  useAuthStore.setState({ user: null, trueHomeStatus: null });
  useUIStore.setState({ userProfilePopout: closedPopout });
});

describe('ChannelSidebar user area', () => {
  it('opens the own profile card with the status picker from the name', async () => {
    renderSidebar();

    await userEvent.click(screen.getByText('@jannis'));

    const popout = useUIStore.getState().userProfilePopout;
    expect(popout.user?.id).toBe('jannis');
    expect(popout.origin).toBe('');
    expect(popout.statusPicker).toBe(true);
  });

  it('opens the same card from the avatar', async () => {
    renderSidebar();

    await userEvent.click(userArea().querySelector('[data-avatar]')!);

    expect(useUIStore.getState().userProfilePopout.statusPicker).toBe(true);
  });

  it('anchors the card on the avatar wherever the click lands', async () => {
    const avatarRect = { top: 600, left: 12, right: 46, bottom: 634, width: 34, height: 34, x: 12, y: 600, toJSON: () => ({}) } as DOMRect;
    renderSidebar();
    const avatarBox = userArea().querySelector('[data-avatar]')!.parentElement!;
    vi.spyOn(avatarBox, 'getBoundingClientRect').mockReturnValue(avatarRect);

    await userEvent.click(screen.getByText('@jannis'));

    expect(useUIStore.getState().userProfilePopout.anchor).toEqual(avatarRect);
  });

  it('opens from the keyboard', () => {
    renderSidebar();

    fireEvent.keyDown(userArea(), { key: 'Enter' });

    expect(useUIStore.getState().userProfilePopout.statusPicker).toBe(true);
  });
});
