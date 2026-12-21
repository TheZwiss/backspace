import { create } from 'zustand';
import { getApiForOrigin } from '../utils/crossStoreResolvers';

/**
 * Who a space channel's member list shows: the members who can see the
 * channel (and, for a voice channel, join it), as the space's host computes
 * them (`GET /api/channels/:id/viewers`, docs/systems/permissions.md,
 * "Channel viewers"). The client cannot compute it: it is never sent the
 * role bits and override rows of a space it does not manage.
 *
 * One entry per channel, keyed by the channel's origin and id. An entry turns
 * stale when an event says who can see the channel may have changed
 * (`invalidateChannel`, `invalidateSpace`, `invalidateOrigin`); the hooks that
 * read it (`hooks/useChannelViewers.ts`) then fetch it again, showing the
 * stale list meanwhile.
 */

/**
 * - `ready`: `userIds` is the list.
 * - `unavailable`: the host gave no list (a host from before the route, or a
 *   refusal): the member list shows every member, as it did before.
 */
export type ChannelViewersStatus = 'ready' | 'unavailable';

export interface ChannelViewersEntry {
  spaceId: string;
  status: ChannelViewersStatus;
  /** The ids on the space's origin; null when `unavailable`. */
  userIds: ReadonlySet<string> | null;
  /** True once an event may have changed the list; a fetch is then due. */
  stale: boolean;
}

interface ChannelViewersState {
  entries: Record<string, ChannelViewersEntry>;
  /** Fetch the channel's list unless a fresh one is held or a fetch for it is on its way. */
  ensure: (origin: string, spaceId: string, channelId: string) => void;
  /** The channel's overrides or settings changed. */
  invalidateChannel: (origin: string, channelId: string) => void;
  /** Roles, a category's overrides, the layout or the roster of the space changed. */
  invalidateSpace: (origin: string, spaceId: string) => void;
  /** The connection to the origin was (re)established: anything may have changed while it was down. */
  invalidateOrigin: (origin: string) => void;
  /** The channel is gone, or hidden from the user. */
  remove: (origin: string, channelId: string) => void;
  reset: () => void;
}

export function channelViewersKey(origin: string, channelId: string): string {
  return `${origin}\u0000${channelId}`;
}

function originOfKey(key: string): string {
  return key.slice(0, key.indexOf('\u0000'));
}

// Outside the state: bookkeeping no component renders.
// `generations` counts the invalidations of each key; a fetch remembers the
// generation it started at, and its answer is fresh only if no invalidation
// came in between. `inFlight` holds the generation and space of the fetch on
// its way (a first fetch has no entry yet, and an invalidation must reach it).
const generations = new Map<string, number>();
const inFlight = new Map<string, { generation: number; spaceId: string }>();
// Bumped by `reset`: an answer for the previous session is dropped.
let session = 0;

/** Every key with an entry or a fetch on its way, with its space. */
function knownKeys(entries: Record<string, ChannelViewersEntry>): { key: string; spaceId: string }[] {
  const known = new Map<string, string>();
  for (const [key, entry] of Object.entries(entries)) known.set(key, entry.spaceId);
  for (const [key, pending] of inFlight) known.set(key, pending.spaceId);
  return [...known].map(([key, spaceId]) => ({ key, spaceId }));
}

function bump(key: string): void {
  generations.set(key, (generations.get(key) ?? 0) + 1);
}

export const useChannelViewersStore = create<ChannelViewersState>((set, get) => {
  const markStale = (keys: readonly string[]): void => {
    if (keys.length === 0) return;
    for (const key of keys) bump(key);
    set((state) => {
      const entries = { ...state.entries };
      for (const key of keys) {
        const entry = entries[key];
        if (entry && !entry.stale) entries[key] = { ...entry, stale: true };
      }
      return { entries };
    });
  };

  const load = (key: string, origin: string, spaceId: string, channelId: string): void => {
    const generation = generations.get(key) ?? 0;
    const startedIn = session;
    inFlight.set(key, { generation, spaceId });

    const settle = (next: Omit<ChannelViewersEntry, 'stale'>): void => {
      if (startedIn !== session || inFlight.get(key)?.generation !== generation) return;
      inFlight.delete(key);
      const fresh = (generations.get(key) ?? 0) === generation;
      set((state) => ({ entries: { ...state.entries, [key]: { ...next, stale: !fresh } } }));
      // Invalidated while on its way: the answer may predate the change.
      if (!fresh) get().ensure(origin, spaceId, channelId);
    };

    // Through a resolved promise, so a client that throws synchronously
    // settles like a failed request instead of escaping the caller's effect.
    Promise.resolve().then(() => getApiForOrigin(origin).channels.viewers(channelId)).then(
      (response) => settle({ spaceId, status: 'ready', userIds: new Set(response.userIds) }),
      (err: unknown) => {
        // A host from before the route answers 404, as it does for a channel
        // deleted meanwhile; a refusal means the user lost the channel, whose
        // `channel_deleted` is on its way. Neither has a list to show, and a
        // network failure has none either: the member list then shows every
        // member, and the next invalidation tries again.
        console.warn(`[channelViewers] no viewer list for channel ${channelId}:`, err);
        settle({ spaceId, status: 'unavailable', userIds: null });
      },
    );
  };

  return {
    entries: {},

    ensure: (origin, spaceId, channelId) => {
      const key = channelViewersKey(origin, channelId);
      const generation = generations.get(key) ?? 0;
      if (inFlight.get(key)?.generation === generation) return;
      const entry = get().entries[key];
      if (entry && !entry.stale) return;
      load(key, origin, spaceId, channelId);
    },

    invalidateChannel: (origin, channelId) => {
      markStale([channelViewersKey(origin, channelId)]);
    },

    invalidateSpace: (origin, spaceId) => {
      markStale(knownKeys(get().entries).filter((key) => key.spaceId === spaceId && originOfKey(key.key) === origin).map((key) => key.key));
    },

    invalidateOrigin: (origin) => {
      markStale(knownKeys(get().entries).filter((key) => originOfKey(key.key) === origin).map((key) => key.key));
    },

    remove: (origin, channelId) => {
      const key = channelViewersKey(origin, channelId);
      bump(key);
      inFlight.delete(key);
      set((state) => {
        if (!(key in state.entries)) return state;
        const entries = { ...state.entries };
        delete entries[key];
        return { entries };
      });
    },

    reset: () => {
      session += 1;
      generations.clear();
      inFlight.clear();
      set({ entries: {} });
    },
  };
});
