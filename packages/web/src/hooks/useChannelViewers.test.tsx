import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ChannelViewersResponse, MemberWithUser, User } from '@backspace/shared';

// The store graph reaches the audio engine, which needs Web Audio at import.
vi.mock('../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }),
  },
}));

const pending: { channelId: string; resolve: (body: ChannelViewersResponse) => void }[] = [];
vi.mock('../utils/crossStoreResolvers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/crossStoreResolvers')>()),
  getApiForOrigin: () => ({
    channels: {
      viewers: (channelId: string) => new Promise<ChannelViewersResponse>((resolve) => {
        pending.push({ channelId, resolve });
      }),
    },
  }),
}));

import { useSpaceStore } from '../stores/spaceStore';
import { useChatStore } from '../stores/chatStore';
import { useChannelViewersStore } from '../stores/channelViewersStore';
import { useChannelMemberList } from './useChannelViewers';

function member(userId: string, spaceId = 'space-1'): MemberWithUser {
  return { spaceId, userId, nickname: null, joinedAt: 1, roles: [], user: { id: userId, username: userId } as User };
}

const ROSTER = [member('owner'), member('staff'), member('guest')];
const ids = (list: MemberWithUser[]) => list.map((m) => m.userId);

/** Let the effects' fetches start (one microtask after `ensure`). */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

async function answer(channelId: string, userIds: string[]): Promise<void> {
  await settle();
  const request = pending.find((p) => p.channelId === channelId);
  if (!request) throw new Error(`no fetch for ${channelId}`);
  await act(async () => {
    request.resolve({ channelId, userIds });
    await Promise.resolve();
  });
}

beforeEach(() => {
  pending.length = 0;
  useSpaceStore.setState({
    members: ROSTER,
    channelToSpaceMap: new Map([['general', 'space-1'], ['staff-room', 'space-1'], ['elsewhere', 'space-2']]),
    channelOriginMap: new Map(),
  });
  useChatStore.setState({ currentChannelId: null });
});

afterEach(() => {
  useChannelViewersStore.getState().reset();
  useSpaceStore.setState({ members: [], channelToSpaceMap: new Map(), channelOriginMap: new Map() });
  useChatStore.setState({ currentChannelId: null });
});

describe('useChannelMemberList', () => {
  it('lists the whole roster when no channel of the space is focused', async () => {
    const { result, rerender } = renderHook(() => useChannelMemberList('space-1'));
    expect(ids(result.current.members)).toEqual(['owner', 'staff', 'guest']);
    act(() => useChatStore.setState({ currentChannelId: 'elsewhere' }));
    rerender();
    await settle();
    expect(ids(result.current.members)).toEqual(['owner', 'staff', 'guest']);
    expect(pending).toHaveLength(0);
  });

  it('narrows the roster to the focused channel once its list arrives', async () => {
    useChatStore.setState({ currentChannelId: 'staff-room' });
    const { result } = renderHook(() => useChannelMemberList('space-1'));
    expect(result.current).toEqual({ members: [], pending: true });
    await answer('staff-room', ['owner', 'staff']);
    expect(result.current.pending).toBe(false);
    expect(ids(result.current.members)).toEqual(['owner', 'staff']);
  });

  it("keeps the previous channel's list on screen while the next one loads", async () => {
    useChatStore.setState({ currentChannelId: 'staff-room' });
    const { result } = renderHook(() => useChannelMemberList('space-1'));
    await answer('staff-room', ['owner', 'staff']);

    act(() => useChatStore.setState({ currentChannelId: 'general' }));
    expect(result.current.pending).toBe(false);
    expect(ids(result.current.members)).toEqual(['owner', 'staff']);
    await answer('general', ['owner', 'staff', 'guest']);
    expect(ids(result.current.members)).toEqual(['owner', 'staff', 'guest']);
  });

  it('follows presence and roster changes without fetching again', async () => {
    useChatStore.setState({ currentChannelId: 'staff-room' });
    const { result } = renderHook(() => useChannelMemberList('space-1'));
    await answer('staff-room', ['owner', 'staff']);
    act(() => useSpaceStore.setState({ members: [member('owner'), member('guest')] }));
    await settle();
    expect(ids(result.current.members)).toEqual(['owner']);
    expect(pending).toHaveLength(1);
  });

  it('fetches again when the list is invalidated', async () => {
    useChatStore.setState({ currentChannelId: 'staff-room' });
    const { result } = renderHook(() => useChannelMemberList('space-1'));
    await answer('staff-room', ['owner']);
    act(() => useChannelViewersStore.getState().invalidateSpace('', 'space-1'));
    await settle();
    expect(pending).toHaveLength(2);
    expect(ids(result.current.members)).toEqual(['owner']);
    pending.shift();
    await answer('staff-room', ['owner', 'guest']);
    expect(ids(result.current.members)).toEqual(['owner', 'guest']);
  });
});
