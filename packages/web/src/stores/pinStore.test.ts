import { beforeEach, describe, expect, it } from 'vitest';
import type { MessageWithUser } from '@backspace/shared';
import { hasUnseenPins, usePinStore } from './pinStore';

function message(id: string, pinnedAt: number | null): MessageWithUser {
  return {
    id, channelId: 'chan', userId: 'u', replyToId: null, content: id, editedAt: null, createdAt: 1, pinnedAt,
    user: { id: 'u', username: 'u', createdAt: 0, isAdmin: false } as unknown as MessageWithUser['user'],
    attachments: [], embeds: [], reactions: [],
  };
}

beforeEach(() => usePinStore.getState().reset());

describe('the pin dot', () => {
  it('shows while the newest pin is later than what the user saw', () => {
    expect(hasUnseenPins(undefined)).toBe(false);
    expect(hasUnseenPins({ lastPinAt: 10, seenAt: null })).toBe(true);
    expect(hasUnseenPins({ lastPinAt: 10, seenAt: 10 })).toBe(false);
    expect(hasUnseenPins({ lastPinAt: 11, seenAt: 10 })).toBe(true);
  });

  it('only moves the seen time forward', () => {
    const store = usePinStore.getState();
    store.hydrate(new Set(['chan']), { chan: { lastPinAt: 20, seenAt: 15 } });
    store.markSeen('chan', 10);
    expect(usePinStore.getState().states.chan).toEqual({ lastPinAt: 20, seenAt: 15 });
    store.markSeen('chan', 20);
    expect(hasUnseenPins(usePinStore.getState().states.chan)).toBe(false);
  });

  it('a ready replaces only its own origin\'s channels', () => {
    const store = usePinStore.getState();
    store.hydrate(new Set(['a']), { a: { lastPinAt: 1, seenAt: null } });
    store.hydrate(new Set(['b']), { b: { lastPinAt: 2, seenAt: 2 } });
    store.hydrate(new Set(['a']), {});
    expect(usePinStore.getState().states).toEqual({ b: { lastPinAt: 2, seenAt: 2 } });
  });
});

describe('a loaded pin list follows pin updates', () => {
  beforeEach(() => {
    usePinStore.getState().setList('chan', { status: 'loaded', messages: [message('old', 5)], stale: false });
  });

  it('adds a pinned message it is given, newest pin first', () => {
    const stale = usePinStore.getState().applyPinUpdate('chan', 'new', 9, 9, message('new', null));
    expect(stale).toBe(false);
    const list = usePinStore.getState().lists.chan!;
    expect(list.messages.map((m) => [m.id, m.pinnedAt])).toEqual([['new', 9], ['old', 5]]);
    expect(usePinStore.getState().states.chan).toEqual({ lastPinAt: 9, seenAt: null });
  });

  it('marks itself stale for a pin of a message it is not given', () => {
    expect(usePinStore.getState().applyPinUpdate('chan', 'unknown', 9, 9, null)).toBe(true);
    expect(usePinStore.getState().lists.chan).toMatchObject({ status: 'loaded', stale: true });
  });

  it('drops an unpinned message, and the channel\'s state with its last pin', () => {
    usePinStore.getState().applyPinUpdate('chan', 'old', null, null, null);
    expect(usePinStore.getState().lists.chan!.messages).toEqual([]);
    expect(usePinStore.getState().states.chan).toBeUndefined();
  });

  it('a deleted pinned message leaves the list, and the newest pin left is the channel\'s', () => {
    usePinStore.getState().applyPinUpdate('chan', 'new', 9, 9, message('new', null));
    usePinStore.getState().onMessageDeleted('chan', 'new');
    expect(usePinStore.getState().lists.chan!.messages.map((m) => m.id)).toEqual(['old']);
    expect(usePinStore.getState().states.chan?.lastPinAt).toBe(5);
  });
});
