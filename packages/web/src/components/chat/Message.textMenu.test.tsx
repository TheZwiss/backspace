import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DmChannel, MessageWithUser, User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useContextMenuStore } from '../../stores/contextMenuStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { ContextMenuRenderer } from '../ui/ContextMenuRenderer';
import { Message } from './Message';

vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn(() => true), wsSendAll: vi.fn() }));
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

/**
 * A right click in the edit field of a message is the platform's: the
 * browser's text menu, or the native one the desktop app builds. The message
 * menu around the field must neither open nor cancel the event, or there is
 * no way to paste with the mouse while editing.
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
  content: 'hello',
  editedAt: null,
  createdAt: 1,
  user: me,
  attachments: [],
  embeds: [],
  reactions: [],
} as MessageWithUser;

function rightClick(target: Element): boolean {
  // fireEvent returns false when a handler called preventDefault.
  return fireEvent.contextMenu(target);
}

beforeEach(() => {
  useAuthStore.setState({ user: me, myRowIds: new Map() });
  useSpaceStore.setState({ dmChannels: [dm], channelOriginMap: new Map([[dm.id, '']]) });
  useChatStore.setState({ messages: new Map([[dm.id, [message]]]), detachedChannels: new Map(), reactionAddsInFlight: new Map() });
  render(
    <>
      <Message message={message} isCompact={false} isFirstInGroup previousMessageId={null} />
      <ContextMenuRenderer />
    </>,
  );
});

afterEach(() => {
  act(() => useContextMenuStore.getState().close());
  useAuthStore.setState({ user: null, myRowIds: new Map() });
  useSpaceStore.setState({ dmChannels: [], channelOriginMap: new Map() });
  useChatStore.setState({ messages: new Map(), reactionAddsInFlight: new Map() });
});

describe('a right click on a message', () => {
  it('opens the message menu on the message body', () => {
    expect(rightClick(document.getElementById(`msg-${message.id}`)!)).toBe(false);
    expect(useContextMenuStore.getState().menu).not.toBeNull();
  });

  it('leaves the edit field to the platform text menu', () => {
    rightClick(document.getElementById(`msg-${message.id}`)!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit Message' }));
    expect(useContextMenuStore.getState().menu).toBeNull();

    const field = screen.getByDisplayValue('hello');
    expect(rightClick(field)).toBe(true);
    expect(useContextMenuStore.getState().menu).toBeNull();
  });
});
