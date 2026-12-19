import { useEffect, useMemo } from 'react';
import type { User } from '@backspace/shared';
import { useVoiceStore } from '../stores/voiceStore';
import { useSpaceStore } from '../stores/spaceStore';
import { spaceVoiceRosterKey, useSpaceVoiceRosterStore } from '../stores/spaceVoiceRosterStore';
import { spaceHasVoiceUsers, spaceVoiceUserIds } from '../utils/spaceVoicePresence';

/** Whether anyone is in a voice channel of `spaceId` as `origin` issued it. */
export function useSpaceHasVoice(spaceId: string, origin: string): boolean {
  const voiceUsers = useVoiceStore((s) => s.voiceUsers);
  const channelToSpaceMap = useSpaceStore((s) => s.channelToSpaceMap);
  const channelOriginMap = useSpaceStore((s) => s.channelOriginMap);
  return useMemo(
    () => spaceHasVoiceUsers(spaceId, origin, voiceUsers, channelToSpaceMap, channelOriginMap),
    [spaceId, origin, voiceUsers, channelToSpaceMap, channelOriginMap],
  );
}

/** Whether anyone is in voice in at least one of `spaces` (a folder's spaces). */
export function useAnySpaceHasVoice(spaces: ReadonlyArray<{ id: string; _instanceOrigin?: string }>): boolean {
  const voiceUsers = useVoiceStore((s) => s.voiceUsers);
  const channelToSpaceMap = useSpaceStore((s) => s.channelToSpaceMap);
  const channelOriginMap = useSpaceStore((s) => s.channelOriginMap);
  return useMemo(
    () => spaces.some((space) =>
      spaceHasVoiceUsers(space.id, space._instanceOrigin ?? '', voiceUsers, channelToSpaceMap, channelOriginMap)),
    [spaces, voiceUsers, channelToSpaceMap, channelOriginMap],
  );
}

export interface SpaceVoiceUsers {
  /** Everyone in voice in the space, in `spaceVoiceUserIds` order. */
  userIds: string[];
  /** The member row for an id, or null while it is unknown (fetch pending or failed). */
  resolve: (userId: string) => User | null;
}

/**
 * Who is in voice in a space, with their member rows. The open space's rows
 * come from `spaceStore.members`; any other space's from its member list,
 * fetched while `active` (the hover card is open) when an id is missing.
 */
export function useSpaceVoiceUsers(spaceId: string, origin: string, active: boolean): SpaceVoiceUsers {
  const voiceUsers = useVoiceStore((s) => s.voiceUsers);
  const channelToSpaceMap = useSpaceStore((s) => s.channelToSpaceMap);
  const channelOriginMap = useSpaceStore((s) => s.channelOriginMap);
  const userIds = useMemo(
    () => spaceVoiceUserIds(spaceId, origin, voiceUsers, channelToSpaceMap, channelOriginMap),
    [spaceId, origin, voiceUsers, channelToSpaceMap, channelOriginMap],
  );

  // `members` is the open space's roster; it is this space's only when the
  // open space is this one on the same instance.
  const isOpenSpace = useSpaceStore((s) =>
    s.currentSpaceId === spaceId
    && (s.spaces.find((space) => space.id === spaceId)?._instanceOrigin ?? '') === origin);
  const members = useSpaceStore((s) => s.members);
  const openRoster = useMemo(() => {
    if (!isOpenSpace) return null;
    const byId = new Map<string, User>();
    for (const member of members) if (member.spaceId === spaceId) byId.set(member.userId, member.user);
    return byId;
  }, [isOpenSpace, members, spaceId]);

  const fetched = useSpaceVoiceRosterStore((s) => s.rosters.get(spaceVoiceRosterKey(spaceId, origin)));
  const ensureUsers = useSpaceVoiceRosterStore((s) => s.ensureUsers);

  const missing = useMemo(
    () => userIds.filter((id) => !openRoster?.has(id) && !fetched?.users.has(id)),
    [userIds, openRoster, fetched],
  );

  useEffect(() => {
    if (!active || missing.length === 0) return;
    ensureUsers(spaceId, origin, missing);
  }, [active, missing, ensureUsers, spaceId, origin]);

  const resolve = useMemo(
    () => (userId: string) => openRoster?.get(userId) ?? fetched?.users.get(userId) ?? null,
    [openRoster, fetched],
  );

  return { userIds, resolve };
}
