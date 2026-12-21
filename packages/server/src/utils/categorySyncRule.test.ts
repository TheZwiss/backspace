import { describe, it, expect } from 'vitest';
import {
  PermissionBits,
  permissionsToString,
  canonicalOverrideSet,
  overrideSetsMatch,
  overrideSetVersion,
} from '@backspace/shared/src/permissions.js';

// The category sync rule in @backspace/shared (docs/systems/permissions.md,
// "Channels synced with their category"): a channel is synced when its
// overrides set the same bits on the same targets as its category's. The
// server's sync route and the client's synced indicator both read it, so it
// is tested once here, as pure functions.

const VIEW = permissionsToString(PermissionBits.VIEW_CHANNEL);
const SEND = permissionsToString(PermissionBits.SEND_MESSAGES);
const row = (targetId: string, allow: string, deny: string, targetType = 'role') => ({ targetType, targetId, allow, deny });

describe('canonicalOverrideSet', () => {
  it('keys rows by target and drops rows that set nothing', () => {
    const set = canonicalOverrideSet([row('a', VIEW, '0'), row('b', '0', '0'), row('a', '0', SEND, 'member')]);
    expect([...set.keys()].sort()).toEqual(['member:a', 'role:a']);
  });

  it('reads bits in canonical form', () => {
    expect(canonicalOverrideSet([row('a', `0${VIEW}`, '')]).get('role:a')).toEqual({ allow: VIEW, deny: '0' });
  });
});

describe('overrideSetsMatch', () => {
  it('holds for the same rows in any order', () => {
    expect(overrideSetsMatch(
      [row('a', VIEW, '0'), row('b', '0', SEND)],
      [row('b', '0', SEND), row('a', VIEW, '0')],
    )).toBe(true);
  });

  it('holds when one side only adds rows that set nothing', () => {
    expect(overrideSetsMatch([row('a', VIEW, '0'), row('b', '0', '0')], [row('a', VIEW, '0')])).toBe(true);
    expect(overrideSetsMatch([], [row('b', '0', '0')])).toBe(true);
  });

  it('fails on a different bit, a missing target or another target type', () => {
    expect(overrideSetsMatch([row('a', VIEW, '0')], [row('a', '0', VIEW)])).toBe(false);
    expect(overrideSetsMatch([row('a', VIEW, '0')], [])).toBe(false);
    expect(overrideSetsMatch([row('a', VIEW, '0')], [row('a', VIEW, '0', 'member')])).toBe(false);
  });
});

describe('overrideSetVersion', () => {
  it('is the same for sets that match, whatever the order', () => {
    expect(overrideSetVersion([row('a', VIEW, '0'), row('b', '0', SEND), row('c', '0', '0')]))
      .toBe(overrideSetVersion([row('b', '0', SEND), row('a', `00${VIEW}`, '0')]));
  });

  it('changes when a bit or a target changes', () => {
    const base = overrideSetVersion([row('a', VIEW, '0')]);
    expect(overrideSetVersion([row('a', SEND, '0')])).not.toBe(base);
    expect(overrideSetVersion([row('b', VIEW, '0')])).not.toBe(base);
    expect(overrideSetVersion([])).not.toBe(base);
  });

  it('is 16 hex digits', () => {
    expect(overrideSetVersion([])).toMatch(/^[0-9a-f]{16}$/);
  });
});
