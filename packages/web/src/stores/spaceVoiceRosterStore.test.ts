import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { MemberWithUser, User } from '@backspace/shared';

// spaceStore pulls in the WebSocket and audio modules; neither runs in jsdom.
vi.mock('../hooks/useWebSocket', () => ({ wsSend: vi.fn(), wsSendAll: vi.fn() }));
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }) },
}));

const membersCall = vi.fn();
const requestedOrigins: string[] = [];
vi.mock('../utils/crossStoreResolvers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/crossStoreResolvers')>()),
  getApiForOrigin: (origin: string) => {
    requestedOrigins.push(origin);
    return {
      spaces: { members: (...args: unknown[]) => membersCall(...args) },
      uploads: { url: (name: string) => `${origin}/u/${name}` },
    };
  },
}));

import {
  SPACE_VOICE_ROSTER_REFETCH_MS,
  spaceVoiceRosterKey,
  useSpaceVoiceRosterStore,
} from './spaceVoiceRosterStore';
import { useSpaceStore } from './spaceStore';

const REMOTE = 'https://remote.example';

function user(id: string, avatar: string | null = null): User {
  return {
    id,
    username: `user-${id}`,
    displayName: null,
    avatar,
    banner: null,
    accentColor: null,
    avatarColor: null,
    bio: null,
    status: 'online',
    customStatus: null,
    isAdmin: false,
    createdAt: 1,
    homeInstance: null,
    homeUserId: null,
    replicatedInstances: [],
  };
}

function member(spaceId: string, id: string, avatar: string | null = null): MemberWithUser {
  return { spaceId, userId: id, nickname: null, joinedAt: 1, user: user(id, avatar), roles: [] } as MemberWithUser;
}

function roster(spaceId: string, origin = '') {
  return useSpaceVoiceRosterStore.getState().rosters.get(spaceVoiceRosterKey(spaceId, origin));
}

/** Lets the store's async fetch settle. */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  membersCall.mockReset();
  requestedOrigins.length = 0;
  useSpaceVoiceRosterStore.getState().reset();
  useSpaceStore.setState({ userViews: new Map() });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('spaceVoiceRosterStore.ensureUsers', () => {
  it('fetches the space member list from the space origin and caches it by user id', async () => {
    membersCall.mockResolvedValue([member('s1', 'a'), member('s1', 'b')]);
    useSpaceVoiceRosterStore.getState().ensureUsers('s1', REMOTE, ['a']);
    expect(roster('s1', REMOTE)?.loading).toBe(true);
    await flush();

    expect(membersCall).toHaveBeenCalledWith('s1');
    expect(requestedOrigins).toEqual([REMOTE]);
    const cached = roster('s1', REMOTE);
    expect(cached?.loading).toBe(false);
    expect([...(cached?.users.keys() ?? [])]).toEqual(['a', 'b']);
    // Same id on the home instance is another space.
    expect(roster('s1', '')).toBeUndefined();
  });

  it('resolves remote avatars against the space origin and feeds the user-view cache', async () => {
    membersCall.mockResolvedValue([member('s1', 'a', 'avatar.png')]);
    useSpaceVoiceRosterStore.getState().ensureUsers('s1', REMOTE, ['a']);
    await flush();

    expect(roster('s1', REMOTE)?.users.get('a')?.avatar).toBe(`${REMOTE}/u/avatar.png`);
    expect(useSpaceStore.getState().userViews.size).toBe(1);
  });

  it('does not refetch while every id is known, nor while a fetch runs', async () => {
    membersCall.mockResolvedValue([member('s1', 'a')]);
    const { ensureUsers } = useSpaceVoiceRosterStore.getState();
    ensureUsers('s1', '', ['a']);
    ensureUsers('s1', '', ['a']);
    await flush();
    ensureUsers('s1', '', ['a']);
    expect(membersCall).toHaveBeenCalledTimes(1);
  });

  it('refetches for an unknown id only after the cooldown', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    membersCall.mockResolvedValue([member('s1', 'a')]);
    const { ensureUsers } = useSpaceVoiceRosterStore.getState();
    ensureUsers('s1', '', ['a']);
    await flush();

    membersCall.mockResolvedValue([member('s1', 'a'), member('s1', 'newcomer')]);
    ensureUsers('s1', '', ['newcomer']);
    expect(membersCall).toHaveBeenCalledTimes(1);

    vi.setSystemTime(1_000_000 + SPACE_VOICE_ROSTER_REFETCH_MS);
    ensureUsers('s1', '', ['newcomer']);
    await flush();
    expect(membersCall).toHaveBeenCalledTimes(2);
    expect(roster('s1')?.users.has('newcomer')).toBe(true);
  });

  it('keeps the known rows when a fetch fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(2_000_000);
    membersCall.mockResolvedValue([member('s1', 'a')]);
    const { ensureUsers } = useSpaceVoiceRosterStore.getState();
    ensureUsers('s1', '', ['a']);
    await flush();

    vi.setSystemTime(2_000_000 + SPACE_VOICE_ROSTER_REFETCH_MS);
    membersCall.mockRejectedValue(new Error('offline'));
    ensureUsers('s1', '', ['b']);
    await flush();
    const cached = roster('s1');
    expect(cached?.loading).toBe(false);
    expect(cached?.users.has('a')).toBe(true);
  });

  it('does nothing for an empty id list', () => {
    useSpaceVoiceRosterStore.getState().ensureUsers('s1', '', []);
    expect(membersCall).not.toHaveBeenCalled();
    expect(roster('s1')).toBeUndefined();
  });

  it('drops a fetch that lands after a reset', async () => {
    let resolveFetch: (members: MemberWithUser[]) => void = () => {};
    membersCall.mockReturnValue(new Promise<MemberWithUser[]>((resolve) => { resolveFetch = resolve; }));
    useSpaceVoiceRosterStore.getState().ensureUsers('s1', '', ['a']);
    useSpaceVoiceRosterStore.getState().reset();
    resolveFetch([member('s1', 'a')]);
    await flush();
    expect(roster('s1')).toBeUndefined();
  });
});
