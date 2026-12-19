import { dmSidebarPinKey, type DmChannel } from '@backspace/shared';

/**
 * The DM conversations shown in the space sidebar, between the Backspace
 * button and the spaces (dm-system.md, "Sidebar pins"; design-system.md,
 * "Space sidebar"):
 *
 * - every pinned conversation, in pin order, whether or not it has unread
 *   messages;
 * - then every other conversation with unread messages, most recent first
 *   (the DM list's order), which leaves the strip once read.
 *
 * A pin whose conversation is not in the DM list (closed, or left) shows
 * nothing until the conversation comes back.
 */
export function sidebarDmBubbleList(
  dmChannels: readonly DmChannel[],
  pins: readonly string[],
  unreadChannels: ReadonlySet<string>,
): Array<{ dm: DmChannel; pinned: boolean }> {
  const byKey = new Map<string, DmChannel>();
  for (const dm of dmChannels) byKey.set(dmSidebarPinKey(dm), dm);
  const list: Array<{ dm: DmChannel; pinned: boolean }> = [];
  const shown = new Set<string>();
  for (const pin of pins) {
    const dm = byKey.get(pin);
    if (!dm || shown.has(dm.id)) continue;
    shown.add(dm.id);
    list.push({ dm, pinned: true });
  }
  for (const dm of dmChannels) {
    if (shown.has(dm.id) || !unreadChannels.has(dm.id)) continue;
    shown.add(dm.id);
    list.push({ dm, pinned: false });
  }
  return list;
}
