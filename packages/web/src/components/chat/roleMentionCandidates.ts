import type { Role } from '@backspace/shared';
import { OWNER_MENTION_ID } from '@backspace/shared/src/mentions';
import type { ChannelUser } from '../../utils/channelUser';

/** A group the composer's picker offers to mention: a role, or the owner group (`OWNER_MENTION_ID`). */
export interface RoleMentionCandidate {
  kind: 'role';
  /** The id the token carries: the role's id, or `OWNER_MENTION_ID`. */
  roleId: string;
  /** The shown name, without the `@`. */
  name: string;
  color: string;
}

/** A row of the mention picker: a member of the channel, or a group. */
export type MentionCandidate = ChannelUser | RoleMentionCandidate;

export function isRoleCandidate(candidate: MentionCandidate): candidate is RoleMentionCandidate {
  return 'kind' in candidate && candidate.kind === 'role';
}

/** The most groups the picker lists under its members. */
export const ROLE_MENTION_CANDIDATE_LIMIT = 5;

/** The owner group as the picker can offer it. */
export interface OwnerGroupMention {
  name: string;
  color: string;
  mentionable: boolean;
}

/**
 * The groups the viewer may mention in a channel of `spaceId` whose name
 * contains `query` (case ignored), highest first, owner group on top: the
 * roles marked mentionable, and every role when the viewer holds
 * MENTION_EVERYONE in the channel (`canMentionAnyRole`), the server's rule
 * (`requiresMentionEveryone`). @everyone is left out: it is typed as a
 * keyword. `owner` is null when the space's host does not keep the owner
 * display, which is also the sign that it would not understand the token.
 */
export function filterRoleMentionCandidates(
  roles: readonly Role[],
  spaceId: string,
  owner: OwnerGroupMention | null,
  canMentionAnyRole: boolean,
  query: string,
  limit: number = ROLE_MENTION_CANDIDATE_LIMIT,
): RoleMentionCandidate[] {
  const q = query.toLowerCase();
  const matches = (name: string): boolean => name.toLowerCase().includes(q);
  const candidates: RoleMentionCandidate[] = [];
  if (owner && (owner.mentionable || canMentionAnyRole) && matches(owner.name)) {
    candidates.push({ kind: 'role', roleId: OWNER_MENTION_ID, name: owner.name, color: owner.color });
  }
  const offered = roles
    .filter((role) => role.spaceId === spaceId && role.id !== spaceId)
    .filter((role) => role.mentionable === true || canMentionAnyRole)
    .filter((role) => matches(role.name))
    .sort((a, b) => b.position - a.position);
  for (const role of offered) {
    candidates.push({ kind: 'role', roleId: role.id, name: role.name, color: role.color });
  }
  return candidates.slice(0, limit);
}
