import { describe, it, expect } from 'vitest';
import type { DmChannel } from '@backspace/shared';
import { sidebarDmBubbleList } from './sidebarDmBubbles';

const dm = (id: string, federatedId: string | null = null) => ({ id, federatedId }) as DmChannel;

describe('sidebarDmBubbleList', () => {
  const channels = [dm('a', 'key-a'), dm('b', 'key-b'), dm('c'), dm('d', 'key-d')];

  it('lists pinned conversations in pin order, then unread ones in list order', () => {
    const list = sidebarDmBubbleList(channels, ['key-d', 'channel:c'], new Set(['b', 'a']));
    expect(list.map(({ dm: { id }, pinned }) => [id, pinned])).toEqual([
      ['d', true], ['c', true], ['a', false], ['b', false],
    ]);
  });

  it('shows a pinned unread conversation once, as pinned', () => {
    const list = sidebarDmBubbleList(channels, ['key-a'], new Set(['a']));
    expect(list.map(({ dm: { id }, pinned }) => [id, pinned])).toEqual([['a', true]]);
  });

  it('skips a pin whose conversation is not in the list', () => {
    expect(sidebarDmBubbleList(channels, ['key-gone'], new Set())).toEqual([]);
  });
});
