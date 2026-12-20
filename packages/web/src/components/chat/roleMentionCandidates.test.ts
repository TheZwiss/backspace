import { describe, it, expect } from 'vitest';
import type { Role } from '@backspace/shared';
import { filterRoleMentionCandidates, isRoleCandidate, ROLE_MENTION_CANDIDATE_LIMIT } from './roleMentionCandidates';

const SPACE = 'space';
function role(id: string, position: number, mentionable: boolean | undefined, spaceId = SPACE): Role {
  return { id, spaceId, name: id, color: '#abcdef', position, mentionable, createdAt: 1 };
}
const ROLES = [
  role(SPACE, 0, false),
  role('mods', 3, false),
  role('artists', 1, true),
  role('gamers', 2, true),
  role('legacy', 4, undefined),
  role('foreign', 5, true, 'other-space'),
];
const OWNER = { name: 'Captain', color: '#123456', mentionable: false };

describe('filterRoleMentionCandidates', () => {
  it('offers only mentionable roles of the space without MENTION_EVERYONE, highest first', () => {
    expect(filterRoleMentionCandidates(ROLES, SPACE, OWNER, false, '').map((c) => c.roleId)).toEqual(['gamers', 'artists']);
  });

  it('offers every role but @everyone with MENTION_EVERYONE, the owner group first', () => {
    expect(filterRoleMentionCandidates(ROLES, SPACE, OWNER, true, '').map((c) => c.roleId))
      .toEqual(['owner', 'legacy', 'mods', 'gamers', 'artists']);
  });

  it('offers the owner group when it is mentionable, and never from a host without the owner display', () => {
    expect(filterRoleMentionCandidates(ROLES, SPACE, { ...OWNER, mentionable: true }, false, 'cap')).toEqual([
      { kind: 'role', roleId: 'owner', name: 'Captain', color: '#123456' },
    ]);
    expect(filterRoleMentionCandidates(ROLES, SPACE, null, true, 'cap')).toEqual([]);
  });

  it('matches the query anywhere in the name, case ignored, and caps the list', () => {
    expect(filterRoleMentionCandidates(ROLES, SPACE, OWNER, true, 'ART').map((c) => c.roleId)).toEqual(['artists']);
    const many = Array.from({ length: 10 }, (_, i) => role('r' + i, i + 1, true));
    expect(filterRoleMentionCandidates(many, SPACE, null, false, '')).toHaveLength(ROLE_MENTION_CANDIDATE_LIMIT);
  });

  it('tells group rows from member rows', () => {
    const [group] = filterRoleMentionCandidates(ROLES, SPACE, null, false, 'gam');
    expect(group && isRoleCandidate(group)).toBe(true);
  });
});
