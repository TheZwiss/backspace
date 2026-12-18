import type { DmChannel } from '@backspace/shared';

/**
 * The number on the app icon (taskbar, dock, installed web app): what waits
 * for the user, not everything unread (docs/systems/sounds.md, "App badge").
 *
 * - Unread DM messages, as each conversation's instance counted them. A
 *   conversation mirrored on several instances is counted once, by the copy
 *   the sidebar shows (`channelOriginMap`).
 * - Unread mentions in space channels, as each space's instance counted
 *   them: the numbers on the space badges. Unread messages that mention no
 *   one add nothing.
 * - Friend requests waiting for an answer.
 */
export interface AppBadgeInput {
  dmChannels: readonly Pick<DmChannel, 'id'>[];
  channelOriginMap: ReadonlyMap<string, string>;
  unreadChannels: ReadonlySet<string>;
  /** origin → channel id → unread messages (`unreadCountStore.counts`). */
  unreadCounts: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** origin → space channel id → unread mentions (`unreadCountStore.mentions`). */
  mentionCounts: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** Friend requests waiting for the user's answer. */
  pendingIncomingRequests: number;
}

export function appBadgeCount(input: AppBadgeInput): number {
  let total = 0;
  for (const dm of input.dmChannels) {
    if (!input.unreadChannels.has(dm.id)) continue;
    // An instance that sends no counts still has an unread conversation: one.
    const counted = input.unreadCounts[input.channelOriginMap.get(dm.id) ?? '']?.[dm.id];
    total += counted ?? 1;
  }
  for (const mentions of Object.values(input.mentionCounts)) {
    for (const [channelId, count] of Object.entries(mentions)) {
      if (input.unreadChannels.has(channelId)) total += count;
    }
  }
  return total + input.pendingIncomingRequests;
}
