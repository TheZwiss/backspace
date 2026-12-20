import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Channel } from '@backspace/shared';

// Stub AudioManager to avoid an AudioWorkletNode reference error in jsdom.
// Reached transitively via spaceStore -> chatStore -> useWebSocket -> voiceStore.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

// jsdom lacks URL.createObjectURL/revokeObjectURL; the avatar preview path
// needs both.
vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:avatar-preview', revokeObjectURL: () => {} }));

// The real react-easy-crop widget doesn't fire onCropComplete under jsdom, so
// the cropper is replaced with a button that hands a synthetic Blob straight
// back — exercising the same staged-avatar state transition as production.
vi.mock('../ui/ImageCropModal', () => ({
  ImageCropModal: ({
    isOpen,
    onCropComplete,
    onClose,
  }: {
    isOpen: boolean;
    imageSrc: string;
    onCropComplete: (blob: Blob) => void;
    onClose: () => void;
    title?: string;
    cropShape?: 'rect' | 'round';
    aspectRatio?: number;
    maxOutputDimension?: number;
  }) => {
    if (!isOpen) return null;
    return (
      <div role="dialog" aria-label="cropper-mock">
        <button
          type="button"
          data-testid="cropper-mock-confirm"
          onClick={() => onCropComplete(new Blob(['fake-image-bytes'], { type: 'image/webp' }))}
        >
          Confirm Crop
        </button>
        <button type="button" data-testid="cropper-mock-cancel" onClick={onClose}>
          Cancel Crop
        </button>
      </div>
    );
  },
}));

// Mock transferStore — Save path goes through startUpload → waitForTransferAttachment.
// We expose a controllable mock so tests assert call counts.
const mockStartUpload = vi.fn();
vi.mock('../../stores/transferStore', () => ({
  useTransferStore: Object.assign(
    (selector: (s: unknown) => unknown) => selector({}),
    {
      getState: () => ({
        startUpload: (...args: unknown[]) => mockStartUpload(...args),
      }),
      setState: vi.fn(),
      subscribe: vi.fn(),
    },
  ),
}));

// Mock waitForTransferAttachment to resolve with a deterministic filename.
const mockWaitForTransferAttachment = vi.fn();
vi.mock('../../utils/waitForTransfer', () => ({
  waitForTransferAttachment: (...args: unknown[]) => mockWaitForTransferAttachment(...args),
}));

const mockWebhooks = { token: vi.fn(), list: vi.fn(), create: vi.fn(), update: vi.fn(), rotate: vi.fn(), delete: vi.fn() };
const mockGetOverrides = vi.fn();
const mockUpdateChannel = vi.fn();
// Mocked where it is defined, so the modal and the store's own actions both
// reach the stub.
vi.mock('../../utils/crossStoreResolvers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/crossStoreResolvers')>()),
  getApiForOrigin: () => ({
    webhooks: mockWebhooks,
    channels: {
      getOverrides: (...args: unknown[]) => mockGetOverrides(...args),
      update: (...args: unknown[]) => mockUpdateChannel(...args),
    },
    uploads: { url: (filename: string) => `/api/uploads/${filename}` },
  }),
}));

import { ChannelSettingsModal } from './ChannelSettingsModal';
import { useSpaceStore, type TaggedSpace } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { PermissionBits, permissionsToString } from '../../utils/permissions';
import { HttpError } from '../../api/client';

const space: TaggedSpace = {
  id: 'space-1',
  name: 'Aether Drift',
  icon: null,
  banner: null,
  avatarColor: 'lavender',
  ownerId: 'someone-else',
  inviteCode: null,
  visibility: 'public',
  directoryListed: false,
  description: '',
  createdAt: 1,
  _instanceOrigin: '',
};

const channel: Channel = {
  id: 'channel-1',
  spaceId: 'space-1',
  name: 'events',
  type: 'text',
  topic: null,
  position: 0,
  categoryId: null,
  createdAt: 1,
};

const bits = (...b: bigint[]) => permissionsToString(b.reduce((acc, x) => acc | x, 0n));

function seed(spacePerms: string, channelPerms: string): void {
  useSpaceStore.setState({
    spaces: [space],
    currentSpaceId: 'space-1',
    channels: [channel],
    spacePermissions: new Map([['space-1', spacePerms]]),
    channelPermissions: new Map([['channel-1', channelPerms]]),
  });
  useUIStore.setState({ activeModal: 'channelSettings', modalData: { channelId: 'channel-1' } });
}

beforeEach(() => {
  mockGetOverrides.mockReset();
  mockGetOverrides.mockResolvedValue([]);
  mockUpdateChannel.mockReset();
  mockStartUpload.mockReset().mockReturnValue('transfer-1');
  mockWaitForTransferAttachment.mockReset().mockResolvedValue({
    attachmentId: 'att-1',
    filename: '12345.png',
  });
});

// Each control reads the permissions at the scope its server route checks:
// PATCH/DELETE /api/channels/:id resolve MANAGE_CHANNELS with this channel's
// overrides, the override routes check MANAGE_ROLES space-wide.
describe('ChannelSettingsModal permission scope', () => {
  it('offers delete when only a channel override grants MANAGE_CHANNELS', () => {
    seed(bits(PermissionBits.VIEW_CHANNEL), bits(PermissionBits.VIEW_CHANNEL, PermissionBits.MANAGE_CHANNELS));
    render(<ChannelSettingsModal />);
    expect(screen.getByRole('button', { name: 'Delete Channel' })).toBeTruthy();
  });

  it('hides delete when a channel override denies the space-wide MANAGE_CHANNELS', () => {
    seed(bits(PermissionBits.VIEW_CHANNEL, PermissionBits.MANAGE_CHANNELS), bits(PermissionBits.VIEW_CHANNEL));
    render(<ChannelSettingsModal />);
    expect(screen.queryByRole('button', { name: 'Delete Channel' })).toBeNull();
  });

  it('without MANAGE_ROLES neither fetches overrides nor shows the privacy row', async () => {
    const manage = bits(PermissionBits.VIEW_CHANNEL, PermissionBits.MANAGE_CHANNELS);
    seed(manage, manage);
    render(<ChannelSettingsModal />);
    expect(screen.getByRole('button', { name: 'Delete Channel' })).toBeTruthy();
    expect(screen.queryByText('Private Channel')).toBeNull();
    expect(mockGetOverrides).not.toHaveBeenCalled();
  });

  it('with MANAGE_ROLES fetches overrides and shows the privacy row', async () => {
    const manage = bits(PermissionBits.VIEW_CHANNEL, PermissionBits.MANAGE_CHANNELS, PermissionBits.MANAGE_ROLES);
    seed(manage, manage);
    render(<ChannelSettingsModal />);
    expect(screen.getByText('Private Channel')).toBeTruthy();
    await waitFor(() => expect(mockGetOverrides).toHaveBeenCalledWith('channel-1'));
  });
});

describe('ChannelSettingsModal rename', () => {
  const manage = bits(PermissionBits.VIEW_CHANNEL, PermissionBits.MANAGE_CHANNELS);

  it('saves through the store and shows the name the server stored', async () => {
    seed(manage, manage);
    useSpaceStore.getState().channelOriginMap.set('channel-1', '');
    mockUpdateChannel.mockImplementation((_id: string, data: { name: string }) =>
      Promise.resolve({ ...channel, name: data.name.toLowerCase().replace(/\s+/g, '-') }));
    const user = userEvent.setup();
    render(<ChannelSettingsModal />);
    await user.click(screen.getByRole('button', { name: /Rename Channel/ }));
    const field = screen.getByRole('textbox', { name: 'Channel Name' });
    await user.clear(field);
    await user.type(field, 'Game Night{Enter}');
    expect(mockUpdateChannel).toHaveBeenCalledWith('channel-1', { name: 'Game Night' });
    await waitFor(() => expect(screen.getByRole('button', { name: /Rename Channel/ }).textContent).toContain('game-night'));
    expect(useSpaceStore.getState().channels[0].name).toBe('game-night');
  });

  it('shows the server error and keeps the editor open', async () => {
    seed(manage, manage);
    mockUpdateChannel.mockRejectedValue(new HttpError(403, 'Missing MANAGE_CHANNELS permission', undefined, 'missing_permission', { permission: 'MANAGE_CHANNELS' }));
    const user = userEvent.setup();
    render(<ChannelSettingsModal />);
    await user.click(screen.getByRole('button', { name: /Rename Channel/ }));
    const field = screen.getByRole('textbox', { name: 'Channel Name' });
    await user.clear(field);
    await user.type(field, 'renamed{Enter}');
    await waitFor(() => expect(screen.getByText(/permission to do that/)).toBeTruthy());
    expect((screen.getByRole('textbox', { name: 'Channel Name' }) as HTMLInputElement).value).toBe('renamed');
  });
});

describe('ChannelSettingsModal topic', () => {
  const manage = bits(PermissionBits.VIEW_CHANNEL, PermissionBits.MANAGE_CHANNELS);

  it('edits the topic of an existing channel through the store', async () => {
    seed(manage, manage);
    useSpaceStore.getState().channelOriginMap.set('channel-1', '');
    mockUpdateChannel.mockImplementation((_id: string, data: { topic: string | null }) =>
      Promise.resolve({ ...channel, topic: data.topic }));
    const user = userEvent.setup();
    render(<ChannelSettingsModal />);
    const field = screen.getByRole('textbox', { name: 'Topic' });
    await user.type(field, '  Weekly game night  ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(mockUpdateChannel).toHaveBeenCalledWith('channel-1', { topic: 'Weekly game night' });
    await waitFor(() => expect(useSpaceStore.getState().channels[0].topic).toBe('Weekly game night'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
  });

  it('shows the server error for a refused topic and keeps the typed text', async () => {
    seed(manage, manage);
    mockUpdateChannel.mockRejectedValue(new HttpError(400, 'Channel topic can be at most 1024 characters', undefined, 'channel_topic_length', { max: 1024 }));
    const user = userEvent.setup();
    render(<ChannelSettingsModal />);
    const field = screen.getByRole('textbox', { name: 'Topic' });
    await user.type(field, 'Refused');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('Channel topics can be at most 1024 characters long.')).toBeTruthy());
    expect(screen.getByRole('textbox', { name: 'Topic' })).toHaveValue('Refused');
  });

  it('shows the topic read-only without MANAGE_CHANNELS', () => {
    const view = bits(PermissionBits.VIEW_CHANNEL);
    seed(view, view);
    useSpaceStore.setState({ channels: [{ ...channel, topic: 'Read me' }] });
    render(<ChannelSettingsModal />);
    expect(screen.queryByRole('textbox', { name: 'Topic' })).toBeNull();
    expect(screen.getByText('Read me')).toBeTruthy();
  });

  it('offers no topic field for a voice channel', () => {
    seed(manage, manage);
    useSpaceStore.setState({ channels: [{ ...channel, type: 'voice' }] });
    render(<ChannelSettingsModal />);
    expect(screen.queryByRole('textbox', { name: 'Topic' })).toBeNull();
  });
});

describe('channel webhooks', () => {
  it('only offers the tab to webhook managers in text channels', () => {
    seed('0', bits(PermissionBits.MANAGE_CHANNELS, PermissionBits.VIEW_CHANNEL));
    render(<ChannelSettingsModal />);
    expect(screen.queryByRole('button', { name: 'Webhooks' })).toBeNull();
  });

  it('creates both URLs on the hosting instance and hides the secret when dismissed', async () => {
    const user = userEvent.setup();
    const permissions = bits(PermissionBits.MANAGE_WEBHOOKS, PermissionBits.VIEW_CHANNEL, PermissionBits.SEND_MESSAGES);
    seed('0', permissions);
    useSpaceStore.setState({ spaces: [{ ...space, _instanceOrigin: 'https://remote.example' }] });
    mockWebhooks.list.mockResolvedValue([]);
    const hook = { id: '123', name: 'Builds', avatarUrl: null, channelId: channel.id, createdAt: 1 };
    mockWebhooks.create.mockResolvedValue({ ...hook, token: 'first' });
    mockWebhooks.rotate.mockResolvedValue({ ...hook, token: 'second' });
    render(<ChannelSettingsModal />);
    await user.click(screen.getByRole('button', { name: 'Webhooks' }));
    await user.click(await screen.findByRole('button', { name: 'Create webhook' }));
    await user.type(screen.getByLabelText('Webhook name'), hook.name);
    await user.click(screen.getByRole('button', { name: 'Create webhook' }));
    expect(mockWebhooks.create).toHaveBeenCalledWith(channel.id, { name: 'Builds', avatarUrl: null });
    const base = 'https://remote.example/api/webhooks/123/';
    expect(await screen.findByDisplayValue(base + 'first')).toBeTruthy();
    expect(screen.getByDisplayValue(base + 'first/slack')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByDisplayValue(base + 'first')).toBeNull();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    mockWebhooks.token.mockResolvedValue({ token: 'first' });
    await user.click(screen.getByRole('button', { name: 'Copy Discord URL' }));
    expect(write).toHaveBeenLastCalledWith(base + 'first');
    await user.click(screen.getByRole('button', { name: 'Copy Slack URL' }));
    expect(write).toHaveBeenLastCalledWith(base + 'first/slack');
    expect(mockWebhooks.token).toHaveBeenCalledWith(channel.id, hook.id);
    await user.click(screen.getByRole('button', { name: 'Reset URLs' }));
    expect(mockWebhooks.rotate).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button', { name: 'Reset URLs' });
    await user.click(buttons[buttons.length - 1]!);
    expect(await screen.findByDisplayValue(base + 'second/slack')).toBeTruthy();
  });
});

describe('webhook avatar', () => {
  const permissions = bits(PermissionBits.MANAGE_WEBHOOKS, PermissionBits.VIEW_CHANNEL, PermissionBits.SEND_MESSAGES);

  async function openCreateForm(user: ReturnType<typeof userEvent.setup>) {
    seed('0', permissions);
    mockWebhooks.list.mockResolvedValue([]);
    const hook = { id: '123', name: 'Builds', avatarUrl: null, channelId: channel.id, createdAt: 1 };
    mockWebhooks.create.mockResolvedValue({ ...hook, token: 'first' });
    render(<ChannelSettingsModal />);
    await user.click(screen.getByRole('button', { name: 'Webhooks' }));
    await user.click(await screen.findByRole('button', { name: 'Create webhook' }));
    await user.type(screen.getByLabelText('Webhook name'), 'Builds');
    return user;
  }

  it('uploads the cropped image and sends the upload path as avatarUrl on create', async () => {
    const user = userEvent.setup();
    await openCreateForm(user);
    const input = screen.getByLabelText('Choose image') as HTMLInputElement;
    await user.upload(input, new File(['not-a-real-image'], 'avatar.png', { type: 'image/png' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Crop' }));
    await user.click(screen.getByRole('button', { name: 'Create webhook' }));
    await waitFor(() => expect(mockWebhooks.create).toHaveBeenCalled());
    expect(mockStartUpload).toHaveBeenCalledOnce();
    const file = mockStartUpload.mock.calls[0]![0] as File;
    expect(file.name).toBe('webhook-avatar.webp');
    expect(file.type).toBe('image/webp');
    expect(mockStartUpload.mock.calls[0]![1]).toEqual({ tray: false, origin: '' });
    expect(mockWaitForTransferAttachment).toHaveBeenCalledWith('transfer-1');
    expect(mockWebhooks.create).toHaveBeenCalledWith(channel.id, { name: 'Builds', avatarUrl: '/api/uploads/12345.png' });
  });

  it('replaces an existing upload avatar when editing a webhook', async () => {
    const user = userEvent.setup();
    seed('0', permissions);
    useSpaceStore.setState({ spaces: [{ ...space, _instanceOrigin: 'https://remote.example' }] });
    mockWebhooks.update.mockResolvedValue({ id: '123', name: 'Builds', avatarUrl: '/api/uploads/12345.png' });
    mockWebhooks.list.mockResolvedValue([
      { id: '123', name: 'Builds', avatarUrl: '/api/uploads/old.png', channelId: channel.id, createdAt: 1 },
    ]);
    render(<ChannelSettingsModal />);
    await user.click(screen.getByRole('button', { name: 'Webhooks' }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
    const input = screen.getByLabelText('Choose image') as HTMLInputElement;
    await user.upload(input, new File(['bytes'], 'avatar.png', { type: 'image/png' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Crop' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockWebhooks.update).toHaveBeenCalled());
    expect(mockStartUpload).toHaveBeenCalledOnce();
    expect(mockStartUpload.mock.calls[0]![1]).toEqual({ tray: false, origin: 'https://remote.example' });
    expect(mockWebhooks.update).toHaveBeenCalledWith(channel.id, '123', {
      name: 'Builds',
      avatarUrl: '/api/uploads/12345.png',
    });
  });

  // fireEvent.change — not userEvent.upload — because the accept attribute
  // filters non-images before the change handler can reject them.
  it('rejects non-image files before opening the cropper', async () => {
    const user = userEvent.setup();
    await openCreateForm(user);
    fireEvent.change(screen.getByLabelText('Choose image', { selector: 'input' }), {
      target: { files: [new File(['nope'], 'avatar.txt', { type: 'text/plain' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Pick a PNG, JPEG or WebP image.');
    expect(screen.queryByRole('button', { name: 'Confirm Crop' })).toBeNull();
  });

  it('rejects oversized files with the size error', async () => {
    const user = userEvent.setup();
    await openCreateForm(user);
    fireEvent.change(screen.getByLabelText('Choose image', { selector: 'input' }), {
      target: { files: [new File([new Uint8Array(1024 * 1024 + 1)], 'avatar.png', { type: 'image/png' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('The image must be at most 1 MB.');
  });

  it('sends the HTTPS URL from URL mode', async () => {
    const user = userEvent.setup();
    await openCreateForm(user);
    await user.click(screen.getByRole('button', { name: 'URL' }));
    await user.type(screen.getByRole('textbox', { name: /HTTPS image URL/i }), 'https://cdn.example/bot.png');
    await user.click(screen.getByRole('button', { name: 'Create webhook' }));
    await waitFor(() => expect(mockWebhooks.create).toHaveBeenCalled());
    expect(mockStartUpload).not.toHaveBeenCalled();
    expect(mockWebhooks.create).toHaveBeenCalledWith(channel.id, {
      name: 'Builds',
      avatarUrl: 'https://cdn.example/bot.png',
    });
  });

  async function openEditForm(user: ReturnType<typeof userEvent.setup>, avatarUrl: string) {
    seed('0', permissions);
    const hook = { id: '123', name: 'Builds', avatarUrl, channelId: channel.id, createdAt: 1 };
    mockWebhooks.list.mockResolvedValue([hook]);
    mockWebhooks.update.mockImplementation(async (_channel, _id, settings) => ({ ...hook, ...settings }));
    render(<ChannelSettingsModal />);
    await user.click(screen.getByRole('button', { name: 'Webhooks' }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
  }

  it.each(['/api/uploads/123.png', 'https://cdn.example/avatar.png'])('preserves %s when only the name changes', async (avatarUrl) => {
    const user = userEvent.setup();
    await openEditForm(user, avatarUrl);
    await user.clear(screen.getByLabelText('Webhook name'));
    await user.type(screen.getByLabelText('Webhook name'), 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockWebhooks.update).toHaveBeenCalledWith(channel.id, '123', { name: 'Renamed', avatarUrl }));
    expect(mockStartUpload).not.toHaveBeenCalled();
  });

  it('removes the saved avatar from both preview and settings', async () => {
    const user = userEvent.setup();
    await openEditForm(user, '/api/uploads/123.png');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(document.querySelector('img[src="/api/uploads/123.png"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockWebhooks.update).toHaveBeenCalledWith(channel.id, '123', { name: 'Builds', avatarUrl: null }));
  });

  it('discards a cancelled image draft before opening another editor', async () => {
    const user = userEvent.setup();
    await openEditForm(user, '/api/uploads/123.png');
    await user.upload(screen.getByLabelText('Choose image'), new File(['bytes'], 'avatar.png', { type: 'image/png' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Crop' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Create webhook' }));
    await user.type(screen.getByLabelText('Webhook name'), 'Other');
    await user.click(screen.getByRole('button', { name: 'Create webhook' }));
    await waitFor(() => expect(mockWebhooks.create).toHaveBeenCalledWith(channel.id, { name: 'Other', avatarUrl: null }));
    expect(mockStartUpload).not.toHaveBeenCalled();
  });

  it('saves the URL instead of the staged image and preserves it across mode changes', async () => {
    const user = userEvent.setup();
    await openCreateForm(user);
    await user.upload(screen.getByLabelText('Choose image'), new File(['bytes'], 'avatar.png', { type: 'image/png' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Crop' }));
    await user.click(screen.getByRole('button', { name: 'URL' }));
    await user.type(screen.getByRole('textbox', { name: /HTTPS image URL/i }), 'https://cdn.example/bot.png');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    await user.click(screen.getByRole('button', { name: 'URL' }));
    expect(screen.getByRole('textbox', { name: /HTTPS image URL/i })).toHaveValue('https://cdn.example/bot.png');
    await user.click(screen.getByRole('button', { name: 'Create webhook' }));
    await waitFor(() => expect(mockWebhooks.create).toHaveBeenCalledWith(channel.id, { name: 'Builds', avatarUrl: 'https://cdn.example/bot.png' }));
    expect(mockStartUpload).not.toHaveBeenCalled();
  });

  it('portals the cropper outside settings and Escape closes only the cropper', async () => {
    const user = userEvent.setup();
    await openCreateForm(user);
    await user.upload(screen.getByLabelText('Choose image'), new File(['bytes'], 'avatar.png', { type: 'image/png' }));
    const cropper = await screen.findByRole('dialog', { name: 'cropper-mock' });
    expect(cropper.parentElement).toBe(document.body);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'cropper-mock' })).toBeNull();
    expect(screen.getByLabelText('Webhook name')).toHaveValue('Builds');
  });

});
