import { describe, it, expect } from 'vitest';
import type { DmChannel } from '@backspace/shared';
import { appBadgeCount } from './appBadge';

describe('appBadgeCount', () => {
  it('adds unread DM messages, unread space mentions and pending incoming requests', () => {
    const count = appBadgeCount({
      dmChannels: [{ id: 'dm-1' }, { id: 'dm-2' }, { id: 'dm-read' }] as DmChannel[],
      channelOriginMap: new Map([['dm-2', 'https://remote.test']]),
      unreadChannels: new Set(['dm-1', 'dm-2', 'space-chan', 'quiet-chan']),
      unreadCounts: { '': { 'dm-1': 3, 'dm-2': 50 }, 'https://remote.test': { 'dm-2': 2 } },
      mentionCounts: { '': { 'space-chan': 2, 'quiet-chan': 0, 'read-chan': 4 } },
      pendingIncomingRequests: 1,
    });
    // 3 + 2 (dm-2 counted by the origin serving it) + 2 mentions in an unread channel + 1 request
    expect(count).toBe(8);
  });

  it('counts an unread DM from an instance without counts as one', () => {
    expect(appBadgeCount({
      dmChannels: [{ id: 'dm-1' }] as DmChannel[],
      channelOriginMap: new Map(),
      unreadChannels: new Set(['dm-1']),
      unreadCounts: {},
      mentionCounts: {},
      pendingIncomingRequests: 0,
    })).toBe(1);
  });
});
