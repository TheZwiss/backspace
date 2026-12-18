import { create } from 'zustand';

/**
 * Exact unread counts, per origin and then per channel or DM id, as the
 * instance at that origin counted them (websocket.md, "Unread counts"):
 *
 * - `counts`: unread messages, for space channels and DMs. The DM bubbles of
 *   the space sidebar show them.
 * - `mentions`: unread messages that mention the user, for space channels
 *   only. The space badges show them; a space with unread messages and no
 *   mention keeps only its unread dot.
 *
 * The instance stops counting at 100, which reads "100 or more"; the badges
 * show anything above 99 as "99+".
 *
 * An origin is absent from a map when its instance sends no such counts (a
 * release before they existed): its badges stay hidden and its unread dots
 * work as before. Within a present origin, a missing id means the instance
 * has not counted that channel yet (it was created or became visible after
 * `ready`).
 */
type CountsByOrigin = Record<string, Record<string, number>>;

interface UnreadCountState {
  counts: CountsByOrigin;
  mentions: CountsByOrigin;
  /** Replace an origin's counts with its `ready` snapshot, or drop them when the snapshot has none. */
  hydrate: (origin: string, counts: Record<string, number> | undefined, mentions?: Record<string, number>) => void;
  /** Apply a `channel_unread_count` from `origin`. */
  updateCounts: (origin: string, counts: Record<string, number>, mentions?: Record<string, number>) => void;
  reset: () => void;
}

function replaceOrigin(current: CountsByOrigin, origin: string, next: Record<string, number> | undefined): CountsByOrigin {
  const copy = { ...current };
  if (next) copy[origin] = next;
  else delete copy[origin];
  return copy;
}

export const useUnreadCountStore = create<UnreadCountState>(set => ({
  counts: {},
  mentions: {},
  hydrate: (origin, counts, mentions) => set(s => ({
    counts: replaceOrigin(s.counts, origin, counts),
    mentions: replaceOrigin(s.mentions, origin, mentions),
  })),
  updateCounts: (origin, counts, mentions) => set(s => ({
    counts: { ...s.counts, [origin]: { ...s.counts[origin], ...counts } },
    ...(mentions ? { mentions: { ...s.mentions, [origin]: { ...s.mentions[origin], ...mentions } } } : {}),
  })),
  reset: () => set({ counts: {}, mentions: {} }),
}));
