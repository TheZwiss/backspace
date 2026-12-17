import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DmChannel, MessageWithUser, User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useContextMenuStore, type ContextMenuAction } from '../../stores/contextMenuStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { copyImageToClipboard } from '../../utils/imageActions';
import { Message } from './Message';

vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn(() => true), wsSendAll: vi.fn() }));
vi.mock('../../utils/imageActions', () => ({
  saveImage: vi.fn(),
  copyImageToClipboard: vi.fn(),
}));
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

/**
 * An image opened full screen from a message keeps the message's menu: the
 * preview offers what a right click on the image in the chat offers, and the
 * actions that show their result in the chat close the preview first.
 */

function makeUser(id: string, username: string): User {
  return {
    id, username, displayName: null, avatar: null, banner: null, accentColor: null, avatarColor: null,
    bio: null, status: 'online', customStatus: null, isAdmin: false, createdAt: 1,
    homeInstance: null, homeUserId: null, replicatedInstances: [],
  };
}

const me = makeUser('me', 'alice');
const bob = makeUser('bob', 'bob');
const dm = { id: 'dm-1', ownerId: 'me', name: null, createdAt: 1, members: [me, bob], lastMessage: null } as unknown as DmChannel;

const message: MessageWithUser = {
  id: 'm-1',
  channelId: '',
  dmChannelId: dm.id,
  userId: me.id,
  replyToId: null,
  content: '',
  editedAt: null,
  createdAt: 1,
  user: me,
  attachments: [{
    id: 'a-1', messageId: 'm-1', filename: 'f00d.png', originalName: 'cat.png', mimetype: 'image/png',
    size: 10, thumbnailFilename: 'f00d_thumb.webp', width: 100, height: 100, createdAt: 1,
  }],
  embeds: [],
  reactions: [],
} as MessageWithUser;

function renderMessage() {
  return render(<Message message={message} isCompact={false} isFirstInGroup previousMessageId={null} />);
}

/** The menu the preview would open, as label → item. */
function previewMenu(): Map<string, ContextMenuAction> {
  const source = useUIStore.getState().imagePreviewMenuSource;
  expect(source).not.toBeNull();
  const items = source!.buildItems().filter((item): item is ContextMenuAction => item.type === 'action');
  return new Map(items.map((item) => [item.label, item]));
}

beforeEach(() => {
  useAuthStore.setState({ user: me, myRowIds: new Map() });
  useSpaceStore.setState({ dmChannels: [dm], channelOriginMap: new Map([[dm.id, '']]) });
  useChatStore.setState({
    messages: new Map([[dm.id, [message]]]), detachedChannels: new Map(),
    reactionAddsInFlight: new Map(), replyTargets: new Map(), editingMessageId: null,
  });
});

afterEach(() => {
  act(() => useContextMenuStore.getState().close());
  useUIStore.getState().closeImagePreview();
  useAuthStore.setState({ user: null, myRowIds: new Map() });
  useSpaceStore.setState({ dmChannels: [], channelOriginMap: new Map() });
  useChatStore.setState({ messages: new Map(), reactionAddsInFlight: new Map(), replyTargets: new Map(), editingMessageId: null });
});

describe('a right click on an image attachment in the chat', () => {
  it('copies and saves the original, not the thumbnail the message draws', async () => {
    const { saveImage } = await import('../../utils/imageActions');
    renderMessage();
    const img = screen.getByAltText('cat.png');
    expect(img.getAttribute('src')).toBe('/api/uploads/f00d_thumb.webp');

    fireEvent.contextMenu(img);
    const items = (useContextMenuStore.getState().menu?.items ?? [])
      .filter((item): item is ContextMenuAction => item.type === 'action');
    items.find((item) => item.label === 'Copy Image')!.onClick();
    items.find((item) => item.label === 'Save Image')!.onClick();

    expect(copyImageToClipboard).toHaveBeenCalledWith('/api/uploads/f00d.png');
    expect(saveImage).toHaveBeenCalledWith('/api/uploads/f00d.png');
  });
});

describe('an image opened from a message', () => {
  it('shows the original, and offers the image and message actions on it', () => {
    renderMessage();
    fireEvent.click(screen.getByAltText('cat.png'));

    expect(useUIStore.getState()).toMatchObject({ activeModal: 'imagePreview', imagePreviewUrl: '/api/uploads/f00d.png' });
    const menu = previewMenu();
    for (const label of ['Save Image', 'Copy Image', 'Add to my stickers', 'Reply', 'Edit Message', 'Delete Message']) {
      expect(menu.has(label), label).toBe(true);
    }
  });

  it('acts on the original, not the thumbnail the message draws', () => {
    renderMessage();
    fireEvent.click(screen.getByAltText('cat.png'));

    previewMenu().get('Copy Image')!.onClick();
    expect(copyImageToClipboard).toHaveBeenCalledWith('/api/uploads/f00d.png');
  });

  it('closes the preview to reply, and the composer gets the reply', () => {
    renderMessage();
    fireEvent.click(screen.getByAltText('cat.png'));

    act(() => previewMenu().get('Reply')!.onClick());

    expect(useUIStore.getState().activeModal).toBeNull();
    expect(useChatStore.getState().replyTargets.get(dm.id)?.id).toBe(message.id);
  });

  it('closes the preview to edit', () => {
    renderMessage();
    fireEvent.click(screen.getByAltText('cat.png'));

    act(() => previewMenu().get('Edit Message')!.onClick());

    expect(useUIStore.getState().activeModal).toBeNull();
    expect(useChatStore.getState().editingMessageId).toBe(message.id);
  });

  it('closes with the message when the message leaves the screen', () => {
    const { unmount } = renderMessage();
    fireEvent.click(screen.getByAltText('cat.png'));
    expect(useUIStore.getState().activeModal).toBe('imagePreview');

    unmount();

    expect(useUIStore.getState()).toMatchObject({ activeModal: null, imagePreviewMenuSource: null });
  });

  it('leaves alone a preview another message opened', () => {
    const { unmount } = renderMessage();
    const otherOwner = {};
    useUIStore.getState().openImagePreview('/other.png', { owner: otherOwner, buildItems: () => [] });

    unmount();

    expect(useUIStore.getState()).toMatchObject({ activeModal: 'imagePreview', imagePreviewUrl: '/other.png' });
  });
});
