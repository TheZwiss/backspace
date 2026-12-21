import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChannelViewersResponse } from '@backspace/shared';

// Each fetch hands its promise's controls to the test, so it decides when and
// how every answer lands. A fetch starts a microtask after `ensure`, hence the
// `flush()` before reading `pending`.
interface Pending {
  origin: string;
  channelId: string;
  resolve: (body: ChannelViewersResponse) => void;
  reject: (err: unknown) => void;
}
const pending: Pending[] = [];

vi.mock('../utils/crossStoreResolvers', () => ({
  getApiForOrigin: (origin: string) => ({
    channels: {
      viewers: (channelId: string) => new Promise<ChannelViewersResponse>((resolve, reject) => {
        pending.push({ origin, channelId, resolve, reject });
      }),
    },
  }),
}));

import { useChannelViewersStore, channelViewersKey } from './channelViewersStore';

const ORBIT = 'https://orbit.example';
const store = () => useChannelViewersStore.getState();
const entry = (origin: string, channelId: string) => store().entries[channelViewersKey(origin, channelId)];
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

beforeEach(() => {
  pending.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  store().reset();
  vi.restoreAllMocks();
});

describe('channelViewersStore', () => {
  it('fetches a channel once and holds its list', async () => {
    store().ensure('', 'space-1', 'chan-1');
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    expect(pending).toHaveLength(1);
    pending[0].resolve({ channelId: 'chan-1', userIds: ['a', 'b'] });
    await flush();
    expect(entry('', 'chan-1')).toMatchObject({ spaceId: 'space-1', status: 'ready', stale: false });
    expect([...entry('', 'chan-1').userIds ?? []]).toEqual(['a', 'b']);
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    expect(pending).toHaveLength(1);
  });

  it('fetches again after an invalidation, keeping the stale list meanwhile', async () => {
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    pending[0].resolve({ channelId: 'chan-1', userIds: ['a'] });
    await flush();
    store().invalidateChannel('', 'chan-1');
    expect(entry('', 'chan-1')).toMatchObject({ stale: true, status: 'ready' });
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    expect(pending).toHaveLength(2);
    pending[1].resolve({ channelId: 'chan-1', userIds: ['a', 'c'] });
    await flush();
    expect(entry('', 'chan-1').stale).toBe(false);
    expect([...entry('', 'chan-1').userIds ?? []]).toEqual(['a', 'c']);
  });

  it('does not trust an answer that was on its way when the list was invalidated', async () => {
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    store().invalidateSpace('', 'space-1');
    pending[0].resolve({ channelId: 'chan-1', userIds: ['old'] });
    await flush();
    // The early answer is shown, but a new fetch is already on its way.
    expect(entry('', 'chan-1')).toMatchObject({ stale: true });
    expect(pending).toHaveLength(2);
    pending[1].resolve({ channelId: 'chan-1', userIds: ['new'] });
    await flush();
    expect(entry('', 'chan-1').stale).toBe(false);
    expect([...entry('', 'chan-1').userIds ?? []]).toEqual(['new']);
  });

  it('invalidates a space only on its own origin, and an origin as a whole', async () => {
    store().ensure('', 'space-1', 'chan-1');
    store().ensure(ORBIT, 'space-1', 'chan-1');
    store().ensure('', 'space-2', 'chan-2');
    await flush();
    for (const p of pending) p.resolve({ channelId: p.channelId, userIds: [] });
    await flush();

    store().invalidateSpace('', 'space-1');
    expect(entry('', 'chan-1').stale).toBe(true);
    expect(entry(ORBIT, 'chan-1').stale).toBe(false);
    expect(entry('', 'chan-2').stale).toBe(false);

    store().invalidateOrigin(ORBIT);
    expect(entry(ORBIT, 'chan-1').stale).toBe(true);
    expect(entry('', 'chan-2').stale).toBe(false);
  });

  it('falls back to no list when the host gives none', async () => {
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    pending[0].reject(Object.assign(new Error('Not Found'), { status: 404 }));
    await flush();
    expect(entry('', 'chan-1')).toMatchObject({ status: 'unavailable', userIds: null, stale: false });
  });

  it('drops the answer for a channel removed meanwhile, and answers from before a reset', async () => {
    store().ensure('', 'space-1', 'chan-1');
    await flush();
    store().remove('', 'chan-1');
    pending[0].resolve({ channelId: 'chan-1', userIds: ['a'] });
    await flush();
    expect(entry('', 'chan-1')).toBeUndefined();

    store().ensure('', 'space-1', 'chan-2');
    await flush();
    store().reset();
    pending[1].resolve({ channelId: 'chan-2', userIds: ['a'] });
    await flush();
    expect(entry('', 'chan-2')).toBeUndefined();
    expect(pending).toHaveLength(2);
  });
});
