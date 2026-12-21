import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Channel, ChannelCategory } from '@backspace/shared';

// A channel in a category shows, on its Permissions tab, whether its overrides
// are a copy of the category's, and offers to copy them again when they are
// not (permissions.md, "Channels synced with their category").

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

const mockChannelOverrides = vi.fn();
const mockCategoryOverrides = vi.fn();
const mockSync = vi.fn();
vi.mock('../../utils/crossStoreResolvers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/crossStoreResolvers')>()),
  getApiForOrigin: () => ({
    channels: {
      getOverrides: (...args: unknown[]) => mockChannelOverrides(...args),
      syncOverrides: (...args: unknown[]) => mockSync(...args),
    },
    categories: {
      getOverrides: (...args: unknown[]) => mockCategoryOverrides(...args),
    },
  }),
}));

import { ChannelSettingsModal } from './ChannelSettingsModal';
import { useSpaceStore, type TaggedSpace } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { PermissionBits, permissionsToString, overrideSetVersion } from '../../utils/permissions';
import { HttpError } from '../../api/client';

const SPACE_ID = 'space-1';

const space: TaggedSpace = {
  id: SPACE_ID,
  name: 'Aether Drift',
  icon: null,
  banner: null,
  avatarColor: 'lavender',
  ownerId: 'viewer',
  inviteCode: null,
  visibility: 'public',
  directoryListed: false,
  description: '',
  createdAt: 1,
  _instanceOrigin: '',
};

const category: ChannelCategory = { id: 'cat-1', spaceId: SPACE_ID, name: 'Staff', position: 0, isPrivate: true, createdAt: 1 };

const channelIn = (categoryId: string | null): Channel => ({
  id: 'channel-1',
  spaceId: SPACE_ID,
  name: 'events',
  type: 'text',
  topic: null,
  position: 0,
  categoryId,
  createdAt: 1,
});

const VIEW = permissionsToString(PermissionBits.VIEW_CHANNEL);
const SEND = permissionsToString(PermissionBits.SEND_MESSAGES);
const everyoneHidden = { targetType: 'role', targetId: SPACE_ID, allow: '0', deny: VIEW };
const everyoneMuted = { targetType: 'role', targetId: SPACE_ID, allow: '0', deny: SEND };

function seed(categoryId: string | null): void {
  const all = permissionsToString(PermissionBits.VIEW_CHANNEL | PermissionBits.MANAGE_CHANNELS | PermissionBits.MANAGE_ROLES | PermissionBits.SEND_MESSAGES);
  useSpaceStore.setState({
    spaces: [space],
    currentSpaceId: SPACE_ID,
    channels: [channelIn(categoryId)],
    categories: [category],
    roles: [],
    members: [],
    spacePermissions: new Map([[SPACE_ID, all]]),
    channelPermissions: new Map([['channel-1', all]]),
  });
  useUIStore.setState({ activeModal: 'channelSettings', modalData: { channelId: 'channel-1' } });
}

async function openPermissions(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<ChannelSettingsModal />);
  await user.click(screen.getByRole('button', { name: 'Permissions' }));
  return user;
}

beforeEach(() => {
  mockChannelOverrides.mockReset();
  mockCategoryOverrides.mockReset();
  mockSync.mockReset();
  mockCategoryOverrides.mockResolvedValue([{ categoryId: 'cat-1', ...everyoneHidden }]);
});

describe('ChannelSettingsModal category sync', () => {
  it('says the channel is synced when its overrides match the category', async () => {
    mockChannelOverrides.mockResolvedValue([{ channelId: 'channel-1', ...everyoneHidden }]);
    seed('cat-1');
    await openPermissions();
    await waitFor(() => expect(screen.getByText(/Synced with/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
    expect(mockCategoryOverrides).toHaveBeenCalledWith('cat-1');
  });

  it('offers the sync when they differ, and sends the version of the rows it was shown', async () => {
    const channelRows = [{ channelId: 'channel-1', ...everyoneMuted }];
    mockChannelOverrides.mockResolvedValue(channelRows);
    mockSync.mockResolvedValue({ success: true, version: 'x' });
    seed('cat-1');
    const user = await openPermissions();
    await user.click(await screen.findByRole('button', { name: 'Sync now' }));
    expect(screen.getByText('Sync with Staff?')).toBeTruthy();
    mockChannelOverrides.mockResolvedValue([{ channelId: 'channel-1', ...everyoneHidden }]);
    await user.click(screen.getByRole('button', { name: 'Sync' }));
    expect(mockSync).toHaveBeenCalledWith('channel-1', overrideSetVersion(channelRows));
    await waitFor(() => expect(screen.getByText(/Synced with/)).toBeTruthy());
    expect(mockCategoryOverrides).toHaveBeenCalledTimes(2);
  });

  it('shows a refused sync and reads both lists again', async () => {
    mockChannelOverrides.mockResolvedValue([{ channelId: 'channel-1', ...everyoneMuted }]);
    mockSync.mockRejectedValue(new HttpError(409, 'conflict', undefined, 'overrides_conflict'));
    seed('cat-1');
    const user = await openPermissions();
    await user.click(await screen.findByRole('button', { name: 'Sync now' }));
    await user.click(screen.getByRole('button', { name: 'Sync' }));
    await waitFor(() => expect(mockChannelOverrides).toHaveBeenCalledTimes(2));
    expect(mockCategoryOverrides).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/changed/i)).toBeTruthy();
  });

  it('shows nothing about a category for a channel outside one', async () => {
    mockChannelOverrides.mockResolvedValue([]);
    seed(null);
    await openPermissions();
    await waitFor(() => expect(mockChannelOverrides).toHaveBeenCalled());
    expect(screen.queryByText(/Synced with|Not synced with/)).toBeNull();
    expect(mockCategoryOverrides).not.toHaveBeenCalled();
  });
});
