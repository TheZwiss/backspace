import { describe, expect, it } from 'vitest';
import type { GridTile, ParticipantInfo } from '../hooks/useLiveKit';
import { moveTile, orderTiles, resolveStagedKeys, swapTiles } from './tileArrangement';

function user(identity: string, withCamera = false): GridTile {
  return {
    kind: 'user',
    key: identity,
    participant: { identity } as ParticipantInfo,
    videoTrack: withCamera ? ({} as MediaStreamTrack) : null,
    audioTrack: null,
    lkVideoTrack: null,
  };
}

function stream(identity: string): GridTile {
  return {
    kind: 'stream',
    key: `${identity}:stream`,
    participant: { identity } as ParticipantInfo,
    screenTrack: null,
    screenAudioTrack: null,
    lkScreenTrack: null,
  };
}

const keys = (tiles: GridTile[]) => tiles.map((tile) => tile.key);

describe('orderTiles', () => {
  it('keeps the room order until the user moves something', () => {
    const tiles = [user('ada'), user('bob')];
    expect(orderTiles(tiles, [])).toBe(tiles);
  });

  it('puts a newcomer last', () => {
    expect(keys(orderTiles([user('new'), user('ada'), user('bob')], ['bob', 'ada']))).toEqual(['bob', 'ada', 'new']);
  });

  it('puts a share that just started after its sharer', () => {
    const tiles = [user('ada'), stream('ada'), user('bob'), user('cat')];
    expect(keys(orderTiles(tiles, ['cat', 'ada', 'bob']))).toEqual(['cat', 'ada', 'ada:stream', 'bob']);
  });

  it('gives back their place to someone who dropped out and returned', () => {
    const order = ['cat', 'ada', 'bob'];
    expect(keys(orderTiles([user('ada'), user('bob')], order))).toEqual(['ada', 'bob']);
    expect(keys(orderTiles([user('ada'), user('bob'), user('cat')], order))).toEqual(order);
  });
});

describe('resolveStagedKeys', () => {
  it('starts with shares, then cameras, then the rest, up to three', () => {
    const tiles = [user('ada'), user('bob'), user('cat', true), user('dan'), stream('dan')];
    expect(resolveStagedKeys(tiles, null)).toEqual(new Set(['dan:stream', 'cat', 'ada']));
  });

  it('leaves newcomers in the strip once the user has picked', () => {
    expect(resolveStagedKeys([user('ada'), user('bob'), stream('bob')], ['ada'])).toEqual(new Set(['ada']));
  });

  it('keeps a stage the user emptied empty', () => {
    expect(resolveStagedKeys([user('ada')], [])).toEqual(new Set());
  });

  it('falls back to the default once every picked tile has left', () => {
    expect(resolveStagedKeys([user('ada'), user('bob')], ['gone'])).toEqual(new Set(['ada', 'bob']));
  });

  it('keeps the spot of a sharer whose share ended', () => {
    expect(resolveStagedKeys([user('ada'), user('bob')], ['bob:stream'])).toEqual(new Set(['bob']));
    expect(resolveStagedKeys([user('ada'), user('bob'), stream('bob')], ['bob:stream'])).toEqual(new Set(['bob:stream']));
  });
});

describe('moving tiles', () => {
  const tiles = [user('ada'), user('bob'), user('cat'), user('dan')];

  it('trades size as well as place between the stage and the strip', () => {
    expect(swapTiles(tiles, ['ada', 'bob'], 'dan', 'ada')).toEqual({
      tileOrder: ['dan', 'bob', 'cat', 'ada'],
      stagedTiles: ['dan', 'bob'],
    });
  });

  it('only trades places within the stage', () => {
    expect(swapTiles(tiles, ['ada', 'bob'], 'ada', 'bob')).toEqual({
      tileOrder: ['bob', 'ada', 'cat', 'dan'],
      stagedTiles: ['ada', 'bob'],
    });
  });

  it('adds to the stage, and takes back off it down to none', () => {
    expect(moveTile(tiles, ['ada'], 'cat', 'stage').stagedTiles).toEqual(['ada', 'cat']);
    expect(moveTile(tiles, ['ada'], 'ada', 'strip')).toEqual({
      tileOrder: ['bob', 'cat', 'dan', 'ada'],
      stagedTiles: [],
    });
  });
});
