import { useEffect, useMemo, useRef } from 'react';
import type { MemberWithUser } from '@backspace/shared';
import { useSpaceStore } from '../stores/spaceStore';
import { useChatStore } from '../stores/chatStore';
import { useChannelViewerIds } from './useChannelViewerIds';

export interface ChannelMemberList {
  /** The members to list, in roster order. */
  members: MemberWithUser[];
  /** No list is known yet for the focused channel, nor an earlier one of this space to show meanwhile. */
  pending: boolean;
}

/**
 * The loaded roster of `spaceId` narrowed to the members who can see the
 * focused channel, when that channel belongs to the space; the whole roster
 * when no channel of the space is focused or its host gives no list. While the
 * first list of a channel is on its way, the list of the channel focused
 * before it in the same space stays on screen, so switching channels does not
 * blank the member list.
 */
export function useChannelMemberList(spaceId: string | null | undefined): ChannelMemberList {
  const members = useSpaceStore((s) => s.members);
  const currentChannelId = useChatStore((s) => s.currentChannelId);
  const channelInSpace = useSpaceStore((s) => (
    currentChannelId && spaceId && s.channelToSpaceMap.get(currentChannelId) === spaceId ? currentChannelId : null
  ));
  const viewerIds = useChannelViewerIds(channelInSpace);

  const shown = useRef<{ spaceId: string; ids: ReadonlySet<string> | null } | null>(null);
  const previous = shown.current;
  const ids = viewerIds === undefined && previous && previous.spaceId === spaceId ? previous.ids : viewerIds;
  useEffect(() => {
    if (spaceId && viewerIds !== undefined) shown.current = { spaceId, ids: viewerIds };
  }, [spaceId, viewerIds]);

  return useMemo(() => {
    if (ids === undefined) return { members: [], pending: true };
    if (ids === null) return { members, pending: false };
    return { members: members.filter((m) => ids.has(m.userId)), pending: false };
  }, [members, ids]);
}
