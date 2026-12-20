import { create } from 'zustand';
import type { MessageWithUser, PinState } from '@backspace/shared';

/**
 * Pinned messages, per space channel or DM (docs/systems/websocket.md,
 * "Pinned messages"). Ids are the channel's origin's, like every other
 * channel state in the client. State only: the requests and the updates
 * that also touch the message cache are `utils/pinActions.ts`.
 *
 * - `hosts`: which instances handle pins (`ready.supportsPins`), by origin.
 *   The client offers pinning, and the pin button, only for channels whose
 *   origin said so; an instance from before pins sends no flag.
 * - `states`: each channel's newest pin and when the user last opened its
 *   pins, for the dot on the pin button. A channel without an entry has
 *   nothing pinned.
 * - `lists`: the pinned messages of channels whose pins were opened this
 *   session, newest pin first. Kept up to date from `message_pin_updated`
 *   while loaded; marked stale when a pin arrives whose message the client
 *   does not hold, and loaded again when the panel shows it.
 * - `openChannelId`: the channel whose pinned messages panel is open.
 */

export type PinList =
  | { status: 'loading'; messages: MessageWithUser[] }
  | { status: 'loaded'; messages: MessageWithUser[]; stale: boolean }
  | { status: 'failed'; messages: MessageWithUser[] };

interface PinStoreState {
  hosts: Record<string, boolean>;
  states: Record<string, PinState>;
  lists: Record<string, PinList>;
  openChannelId: string | null;
  setHost: (origin: string, supported: boolean) => void;
  /**
   * Replace the pin states of `channelIds` (one origin's channels) with what
   * its `ready` said, and drop their lists: a new session may have missed
   * pin changes.
   */
  hydrate: (channelIds: ReadonlySet<string>, states: Record<string, PinState> | undefined) => void;
  setList: (channelId: string, list: PinList) => void;
  /**
   * A message was pinned (`pinnedAt`) or unpinned (null); `lastPinAt` is the
   * channel's newest pin after it. `message` is the message when the client
   * holds it, to add it to a loaded list. Returns whether a loaded list could
   * not follow (a pin of a message the client does not hold) and is stale.
   */
  applyPinUpdate: (channelId: string, messageId: string, pinnedAt: number | null, lastPinAt: number | null, message: MessageWithUser | null) => boolean;
  /** The user has seen the channel's pins up to `seenAt`; only moves forward. */
  markSeen: (channelId: string, seenAt: number) => void;
  onMessageDeleted: (channelId: string, messageId: string) => void;
  openPanel: (channelId: string | null) => void;
  togglePanel: (channelId: string) => void;
  reset: () => void;
}

/** Whether `state` has a pin newer than the user last saw. */
export function hasUnseenPins(state: PinState | undefined): boolean {
  if (!state || state.lastPinAt === null) return false;
  return state.seenAt === null || state.lastPinAt > state.seenAt;
}

/** `messages` sorted newest pin first, ties by id, newest first (the server's order). */
export function byPinTime(messages: readonly MessageWithUser[]): MessageWithUser[] {
  return [...messages].sort((a, b) => {
    const pa = a.pinnedAt ?? 0;
    const pb = b.pinnedAt ?? 0;
    if (pa !== pb) return pb - pa;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

export const usePinStore = create<PinStoreState>((set) => ({
  hosts: {},
  states: {},
  lists: {},
  openChannelId: null,

  setHost: (origin, supported) => set((s) => ({ hosts: { ...s.hosts, [origin]: supported } })),

  hydrate: (channelIds, states) => set((s) => {
    const next: Record<string, PinState> = {};
    for (const [channelId, state] of Object.entries(s.states)) {
      if (!channelIds.has(channelId)) next[channelId] = state;
    }
    for (const [channelId, state] of Object.entries(states ?? {})) next[channelId] = state;
    const lists: Record<string, PinList> = {};
    for (const [channelId, list] of Object.entries(s.lists)) {
      if (!channelIds.has(channelId)) lists[channelId] = list;
    }
    return { states: next, lists };
  }),

  setList: (channelId, list) => set((s) => ({ lists: { ...s.lists, [channelId]: list } })),

  applyPinUpdate: (channelId, messageId, pinnedAt, lastPinAt, message) => {
    let stale = false;
    set((s) => {
      const states = { ...s.states };
      if (lastPinAt === null) delete states[channelId];
      else states[channelId] = { lastPinAt, seenAt: s.states[channelId]?.seenAt ?? null };

      const list = s.lists[channelId];
      if (!list || list.status !== 'loaded') return { states };
      const rest = list.messages.filter((m) => m.id !== messageId);
      if (pinnedAt === null) {
        return { states, lists: { ...s.lists, [channelId]: { ...list, messages: rest } } };
      }
      const held = list.messages.find((m) => m.id === messageId) ?? message;
      if (!held) {
        stale = true;
        return { states, lists: { ...s.lists, [channelId]: { ...list, stale: true } } };
      }
      const messages = byPinTime([...rest, { ...held, pinnedAt }]);
      return { states, lists: { ...s.lists, [channelId]: { ...list, messages } } };
    });
    return stale;
  },

  markSeen: (channelId, seenAt) => set((s) => {
    const state = s.states[channelId];
    if (!state) return s;
    if (state.seenAt !== null && state.seenAt >= seenAt) return s;
    return { states: { ...s.states, [channelId]: { ...state, seenAt } } };
  }),

  onMessageDeleted: (channelId, messageId) => set((s) => {
    const list = s.lists[channelId];
    if (!list || !list.messages.some((m) => m.id === messageId)) return s;
    const messages = list.messages.filter((m) => m.id !== messageId);
    const lists = { ...s.lists, [channelId]: { ...list, messages } };
    // A loaded list holds every pin: the newest one left is the channel's newest pin.
    if (list.status !== 'loaded' || list.stale) return { lists };
    const states = { ...s.states };
    const newest = messages[0]?.pinnedAt ?? null;
    if (newest === null) delete states[channelId];
    else if (states[channelId]) states[channelId] = { ...states[channelId]!, lastPinAt: newest };
    return { lists, states };
  }),

  openPanel: (channelId) => set({ openChannelId: channelId }),

  togglePanel: (channelId) => set((s) => ({ openChannelId: s.openChannelId === channelId ? null : channelId })),

  reset: () => set({ hosts: {}, states: {}, lists: {}, openChannelId: null }),
}));
