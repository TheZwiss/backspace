import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MouseEvent } from 'react';
import type { DmChannel, MemberWithUser, User } from '@backspace/shared';
import { filterMenuItems, type ContextMenuItem } from '../../stores/contextMenuStore';
const mocks = vi.hoisted(() => ({ open: vi.fn(), send: vi.fn(), toast: vi.fn(), profile: vi.fn() }));
vi.mock('../../stores/contextMenuStore', async importOriginal => ({
  ...await importOriginal<typeof import('../../stores/contextMenuStore')>(),
  useContextMenuStore: { getState: () => ({ open: mocks.open }) },
}));
vi.mock('../../stores/uiStore', () => ({ useUIStore: { getState: () => ({ addToast: mocks.toast, openUserProfile: mocks.profile }) } }));
vi.mock('../../hooks/useWebSocket', () => ({ wsSend: mocks.send }));
vi.mock('../../audio/AudioManager', () => ({ AudioManager: { getInstance: vi.fn() } }));
import { useChannelPokeStore } from '../../stores/channelPokeStore';
import { useComposerStore } from '../../stores/composerStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useAuthorMenu } from './useAuthorMenu';

const HOST = 'https://host.test';

function makeUser(id: string, username: string, displayName: string | null): User {
  return {
    id, username, displayName, avatar: null, banner: null, accentColor: null, avatarColor: null,
    bio: null, status: 'online', customStatus: null, isAdmin: false, createdAt: 1,
    homeInstance: null, homeUserId: null, replicatedInstances: [],
  };
}

// Ids on the hosting instance: the ids its channels' messages carry.
const target = makeUser('target-host', 'target@home.example', 'Target');
const stranger = makeUser('stranger-host', 'stranger', 'Stranger');
const targetMember: MemberWithUser = { spaceId: 'space-1', userId: target.id, nickname: 'Tee', joinedAt: 1, user: target, roles: [] };
const dm = { id: 'dm-1', ownerId: null, createdAt: 1, members: [target], lastMessage: null } as unknown as DmChannel;

const space = { channelId: 'chat', authorId: target.id, author: target as User | null, origin: HOST, isDm: false, canSend: true, isAuthor: false };
const inDm = { ...space, channelId: dm.id, isDm: true };

const RECT = { top: 1, left: 2, right: 3, bottom: 4, width: 1, height: 3 };

function rightClick(options: typeof space) {
  const { result } = renderHook(() => useAuthorMenu(options), { wrapper: MemoryRouter });
  const event = {
    preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 5, clientY: 6,
    currentTarget: { getBoundingClientRect: () => RECT },
  };
  result.current(event as unknown as MouseEvent);
  return event;
}

function openedItems(): ContextMenuItem[] {
  expect(mocks.open).toHaveBeenCalledTimes(1);
  return mocks.open.mock.calls[0]![1] as ContextMenuItem[];
}

/** The keys of the items the menu shows. */
const shownKeys = () => filterMenuItems(openedItems()).map((i) => i.key);

function action(key: string) {
  const item = openedItems().find((i) => i.key === key);
  if (item?.type !== 'action') throw Error(`Expected action ${key}`);
  return item;
}

beforeEach(() => {
  vi.clearAllMocks();
  useChannelPokeStore.getState().reset();
  useComposerStore.setState({ states: new Map() });
  useSpaceStore.setState({
    dmChannels: [dm],
    members: [targetMember],
    channelToSpaceMap: new Map([['chat', 'space-1']]),
    channelOriginMap: new Map([['chat', HOST], [dm.id, HOST]]),
  });
});

afterEach(() => {
  useSpaceStore.setState({ dmChannels: [], members: [], channelToSpaceMap: new Map(), channelOriginMap: new Map() });
});

describe('the author menu', () => {
  it('offers the profile and a message, then Mention by the space nickname, and Poke where the host offers pokes', () => {
    useChannelPokeStore.getState().setHost(HOST, true);
    const event = rightClick(space);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(shownKeys()).toEqual(['profile', 'message', 'person-sep', 'mention-author', 'poke-author']);
    expect(action('mention-author').label).toBe('@Tee');
  });

  it('offers the profile and Mention by account name in a 1-on-1 DM, not a message to the DM it is in', () => {
    useChannelPokeStore.getState().setHost(HOST, true);
    rightClick(inDm);
    expect(shownKeys()).toEqual(['profile', 'person-sep', 'mention-author']);
    expect(action('mention-author').label).toBe('@Target');
  });

  it("adds the author's id on the channel's origin to that channel's draft", () => {
    useComposerStore.getState().setDraft('chat', 'hi');
    rightClick(space);
    action('mention-author').onClick();
    expect(useComposerStore.getState().get('chat').draftText).toBe('hi <@target-host> ');
    expect(useComposerStore.getState().get(dm.id).draftText).toBe('');
  });

  it('offers a message to the author in a group DM', () => {
    useSpaceStore.setState({ dmChannels: [{ ...dm, ownerId: target.id }] });
    rightClick(inDm);
    expect(shownKeys()).toEqual(['profile', 'message', 'person-sep', 'mention-author']);
  });

  it('keeps the profile and the message where the viewer cannot write in the channel', () => {
    useChannelPokeStore.getState().setHost(HOST, true);
    const event = rightClick({ ...space, canSend: false });
    expect(event.preventDefault).toHaveBeenCalled();
    expect(shownKeys()).toEqual(['profile', 'message']);
  });

  it('offers no message to a deleted account', () => {
    rightClick({ ...space, canSend: false, authorId: stranger.id, author: { ...stranger, isDeleted: true } });
    expect(shownKeys()).toEqual(['profile']);
  });

  it('opens the profile beside the author, with their membership', () => {
    rightClick(space);
    action('profile').onClick();
    expect(mocks.profile).toHaveBeenCalledWith(
      expect.objectContaining({ id: target.id }), HOST, RECT, 'right', { spaceId: 'space-1', userId: target.id });
  });

  it("offers nothing on the viewer's own message and leaves it to the message menu", () => {
    useChannelPokeStore.getState().setHost(HOST, true);
    for (const options of [{ ...inDm, isAuthor: true }, { ...space, isAuthor: true }]) {
      const event = rightClick(options);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(event.stopPropagation).not.toHaveBeenCalled();
    }
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it('offers no Mention for an author who left, whom the message still names', () => {
    // The composer and the sent message could not name them.
    rightClick({ ...space, authorId: stranger.id, author: stranger });
    expect(shownKeys()).toEqual(['profile', 'message']);
  });

  it('leaves the right click to the message menu when nothing names the author', () => {
    const event = rightClick({ ...space, authorId: stranger.id, author: null });
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopPropagation).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it('sends a poke to the instance hosting the space and says so when the socket is closed', () => {
    useChannelPokeStore.getState().setHost(HOST, true);
    rightClick(space);
    mocks.send.mockReturnValue(false);
    action('poke-author').onClick();
    expect(mocks.send).toHaveBeenCalledWith({ type: 'channel_poke', channelId: 'chat', targetUserId: target.id }, HOST);
    expect(mocks.toast).toHaveBeenCalledWith(expect.any(String), 'warning');
  });
});
