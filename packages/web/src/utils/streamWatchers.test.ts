import { describe, expect, it } from 'vitest';
import { streamWatchersOf } from './streamWatchers';

const me = { identity: 'me@home', isLocal: true };
const alice = { identity: 'alice@home', isLocal: false };
const bob = { identity: 'bob@remote', isLocal: false };
const carol = { identity: 'carol@home', isLocal: false };

describe('streamWatchersOf', () => {
  it('returns nobody when the sharer has no watcher set', () => {
    expect(streamWatchersOf(me.identity, new Map(), [me, alice])).toEqual([]);
  });

  it('lists the watchers in the room participant order, not ping order', () => {
    const sets = new Map([[me.identity, new Set([carol.identity, alice.identity])]]);
    expect(streamWatchersOf(me.identity, sets, [me, alice, bob, carol])).toEqual([alice, carol]);
  });

  it('skips an identity no participant is listed under yet', () => {
    const sets = new Map([[me.identity, new Set([alice.identity, 'ghost@home'])]]);
    expect(streamWatchersOf(me.identity, sets, [me, alice])).toEqual([alice]);
  });

  it('never lists the sharer itself or the local participant', () => {
    const sets = new Map([[me.identity, new Set([me.identity, alice.identity])]]);
    expect(streamWatchersOf(me.identity, sets, [me, alice])).toEqual([alice]);
  });

  it('reads only the given sharer entry', () => {
    const sets = new Map([
      [me.identity, new Set([alice.identity])],
      [bob.identity, new Set([carol.identity])],
    ]);
    expect(streamWatchersOf(me.identity, sets, [me, alice, bob, carol])).toEqual([alice]);
  });
});
