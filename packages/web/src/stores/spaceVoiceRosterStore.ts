import { create } from 'zustand';
import type { User } from '@backspace/shared';
import { getApiForOrigin } from '../utils/crossStoreResolvers';
import { normalizeUserAssets } from '../utils/assetUrls';
import { useSpaceStore } from './spaceStore';

/**
 * Member rows of spaces that are not open, fetched when the space sidebar's
 * voice hover card needs to show who is in voice there.
 *
 * `spaceStore.members` holds the open space's roster only, and voice presence
 * carries bare user ids (`utils/spaceVoicePresence.ts`), so for any other
 * space the card asks the space's own instance for its member list
 * (`GET /spaces/:id/members`) the first time it opens, and again only when a
 * voice id it cannot name shows up (someone who joined the space since). The
 * rows also go into the `userViews` cache, so the card shows each person's
 * best-known profile like every other surface.
 */

/** One space's fetched rows, keyed by the space origin's user id. */
export interface SpaceVoiceRoster {
  readonly users: ReadonlyMap<string, User>;
  /** When the last fetch finished (success or failure); 0 before the first one. */
  readonly fetchedAt: number;
  readonly loading: boolean;
}

/**
 * Minimum time between two fetches of the same space. A voice id the member
 * list does not hold (a member who left between two events) must not make
 * every hover refetch the list.
 */
export const SPACE_VOICE_ROSTER_REFETCH_MS = 15_000;

/** The cache key: a space id means something only on the instance that issued it. */
export function spaceVoiceRosterKey(spaceId: string, origin: string): string {
  return `${origin}\u0000${spaceId}`;
}

interface SpaceVoiceRosterState {
  rosters: ReadonlyMap<string, SpaceVoiceRoster>;
  /**
   * Fetch the member list of `spaceId` on `origin` when one of `userIds` is
   * not in its cached rows, unless a fetch is running or the last one finished
   * less than `SPACE_VOICE_ROSTER_REFETCH_MS` ago.
   */
  ensureUsers: (spaceId: string, origin: string, userIds: readonly string[]) => void;
  /** Drop every cached roster and orphan fetches in flight (sign-out). */
  reset: () => void;
}

/** Bumped by `reset`: a fetch started before it must not write into the next session. */
let generation = 0;

function withRoster(
  rosters: ReadonlyMap<string, SpaceVoiceRoster>,
  key: string,
  roster: SpaceVoiceRoster,
): Map<string, SpaceVoiceRoster> {
  const next = new Map(rosters);
  next.set(key, roster);
  return next;
}

export const useSpaceVoiceRosterStore = create<SpaceVoiceRosterState>((set, get) => ({
  rosters: new Map(),

  ensureUsers: (spaceId, origin, userIds) => {
    const key = spaceVoiceRosterKey(spaceId, origin);
    const current = get().rosters.get(key);
    if (userIds.length === 0 || current?.loading) return;
    if (current && userIds.every((id) => current.users.has(id))) return;
    if (current && Date.now() - current.fetchedAt < SPACE_VOICE_ROSTER_REFETCH_MS) return;

    const previousUsers = current?.users ?? new Map<string, User>();
    set((state) => ({
      rosters: withRoster(state.rosters, key, { users: previousUsers, fetchedAt: current?.fetchedAt ?? 0, loading: true }),
    }));

    const started = generation;
    void (async () => {
      let users: ReadonlyMap<string, User> = previousUsers;
      try {
        const members = await getApiForOrigin(origin).spaces.members(spaceId);
        if (started !== generation) return;
        const fetched = new Map<string, User>();
        const { upsertUserView } = useSpaceStore.getState();
        for (const member of members) {
          if (origin) normalizeUserAssets(member.user, origin);
          upsertUserView(member.user, origin);
          fetched.set(member.userId, member.user);
        }
        users = fetched;
      } catch {
        // Lost access, space deleted or instance unreachable: keep what was
        // known, and the cooldown keeps hovers from retrying in a loop.
        if (started !== generation) return;
      }
      set((state) => ({
        rosters: withRoster(state.rosters, key, { users, fetchedAt: Date.now(), loading: false }),
      }));
    })();
  },

  reset: () => {
    generation += 1;
    set({ rosters: new Map() });
  },
}));
