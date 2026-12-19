import { describe, it, expect, vi, afterEach } from 'vitest';
import { formatDmTimestamp, formatDmPreview, formatDmSidebarPreview, formatDmHeaderName, formatDmInputLabel, isDeletedPartnerDm, type DmViewer } from './dmFormatters';
import { userKey, type SelfIdentity } from './identity';
import { setLanguage } from '../i18n';
import type { DmChannel, DmLastMessagePreview, User } from '@backspace/shared';

/** Build a local-time Date: new Date(year, month-1, day, hour, minute) as a timestamp. */
function localTs(year: number, month: number, day: number, hour = 12, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

describe('formatDmTimestamp', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows time for today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 16, 0)); // Apr 2 2026, 4:00 PM local

    const twoHoursAgo = localTs(2026, 4, 2, 14, 0); // Apr 2 2026, 2:00 PM local
    const result = formatDmTimestamp(twoHoursAgo);
    // Should be a time string like "2:00 PM" — not "yesterday" or a date
    expect(result).not.toBe('yesterday');
    expect(result).not.toMatch(/\d{4}/); // no year
    expect(result).toMatch(/\d{1,2}/); // has a number (hour)
  });

  it('shows the word for yesterday, from Intl, for yesterday', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 16, 0)); // Apr 2 2026

    const yesterday = localTs(2026, 4, 1, 12, 0); // Apr 1 2026
    expect(formatDmTimestamp(yesterday)).toBe('yesterday');
  });

  it('shows month and day for this year', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 16, 0)); // Apr 2 2026

    const marchDate = localTs(2026, 3, 15, 12, 0); // Mar 15 2026
    const result = formatDmTimestamp(marchDate);
    expect(result).toMatch(/Mar\s+15/);
  });

  it('shows month, day and year for previous years', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 16, 0)); // Apr 2 2026

    const lastYear = localTs(2025, 12, 14, 12, 0); // Dec 14 2025
    const result = formatDmTimestamp(lastYear);
    expect(result).toMatch(/Dec\s+14/);
    expect(result).toMatch(/2025/);
  });

  it('handles midnight boundary correctly', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 0, 5)); // Apr 2 2026, 00:05 local

    const lastNight = localTs(2026, 4, 1, 23, 55); // Apr 1 2026, 23:55 local
    expect(formatDmTimestamp(lastNight)).toBe('yesterday');
  });

  it('follows the selected language, not the browser locale', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 2, 16, 0)); // Apr 2 2026

    await setLanguage('de');
    try {
      expect(formatDmTimestamp(localTs(2026, 3, 15, 12, 0))).toBe('15. März');
      expect(formatDmTimestamp(localTs(2026, 4, 1, 12, 0))).toBe('gestern');
    } finally {
      await setLanguage('en');
    }
  });
});

describe('formatDmPreview', () => {
  it('returns null for null lastMessage', () => {
    expect(formatDmPreview(null)).toBeNull();
  });

  it('returns text content when no attachments', () => {
    expect(formatDmPreview({
      content: 'hello world',
    })).toBe('hello world');
  });

  it('names a sticker instead of showing its token', () => {
    expect(formatDmPreview({ content: `sticker:https://chat.test/api/stickers/assets/${'a'.repeat(64)}.webp` })).toBe('Sticker');
  });

  it('returns text content when attachments array is empty', () => {
    expect(formatDmPreview({
      content: 'hello world', attachments: [],
    })).toBe('hello world');
  });

  it('shows image icon for image-only message', () => {
    expect(formatDmPreview({
      content: null,
      attachments: [{ type: 'image/png', filename: 'photo.png' }],
    })).toBe('📷 Image');
  });

  it('shows video icon for video-only message', () => {
    expect(formatDmPreview({
      content: null,
      attachments: [{ type: 'video/mp4', filename: 'clip.mp4' }],
    })).toBe('🎬 Video');
  });

  it('shows audio icon for audio-only message', () => {
    expect(formatDmPreview({
      content: null,
      attachments: [{ type: 'audio/mpeg', filename: 'song.mp3' }],
    })).toBe('🎵 Audio');
  });

  it('shows file icon with filename for other types', () => {
    expect(formatDmPreview({
      content: null,
      attachments: [{ type: 'application/pdf', filename: 'report.pdf' }],
    })).toBe('📎 report.pdf');
  });

  it('shows count for multiple attachments without text', () => {
    expect(formatDmPreview({
      content: null,
      attachments: [
        { type: 'image/png', filename: 'a.png' },
        { type: 'image/jpeg', filename: 'b.jpg' },
      ],
    })).toBe('📎 2 files');
  });

  it('appends image icon to text when text + image', () => {
    expect(formatDmPreview({
      content: 'check this out',
      attachments: [{ type: 'image/png', filename: 'photo.png' }],
    })).toBe('check this out 📷');
  });

  it('appends video icon to text when text + video', () => {
    expect(formatDmPreview({
      content: 'look at this',
      attachments: [{ type: 'video/webm', filename: 'vid.webm' }],
    })).toBe('look at this 🎬');
  });

  it('appends audio icon to text when text + audio', () => {
    expect(formatDmPreview({
      content: 'listen',
      attachments: [{ type: 'audio/ogg', filename: 'voice.ogg' }],
    })).toBe('listen 🎵');
  });

  it('appends file icon to text when text + file', () => {
    expect(formatDmPreview({
      content: 'here you go',
      attachments: [{ type: 'application/zip', filename: 'archive.zip' }],
    })).toBe('here you go 📎');
  });

  it('uses generic file icon for mixed attachment types with text', () => {
    expect(formatDmPreview({
      content: 'stuff',
      attachments: [
        { type: 'image/png', filename: 'a.png' },
        { type: 'application/pdf', filename: 'b.pdf' },
      ],
    })).toBe('stuff 📎');
  });

  it('returns null for message with no content and no attachments', () => {
    expect(formatDmPreview({
      content: null,
    })).toBeNull();
  });

  it('returns null for empty string content and no attachments', () => {
    expect(formatDmPreview({
      content: '',
    })).toBeNull();
  });

  // Compatibility with Attachment type (mimetype/originalName field names)
  it('works with mimetype and originalName fields (Attachment shape)', () => {
    expect(formatDmPreview({
      content: null,
      attachments: [{ mimetype: 'image/png', originalName: 'photo.png' }],
    })).toBe('📷 Image');
  });

  it('appends icon to text with mimetype/originalName fields', () => {
    expect(formatDmPreview({
      content: 'check this',
      attachments: [{ mimetype: 'video/mp4', originalName: 'clip.mp4' }],
    })).toBe('check this 🎬');
  });
});

/** The DM seen by the user whose row on the page's instance is `id`. */
function viewerAs(id: string): DmViewer {
  const self: SelfIdentity = { key: userKey({ id }, ''), rowIds: new Map([['', id]]) };
  return { self, origin: '' };
}

const OTHER_VIEWER = viewerAs('OTHER');

// ─── System message previews — exercised via formatDmSidebarPreview ──────────

const actor: User = {
  id: 'U1',
  username: 'heidi',
  displayName: 'Heidi',
  avatarColor: 'mint',
  avatar: null,
  bio: null,
  banner: null,
  accentColor: null,
  homeUserId: null,
  homeInstance: null,
  status: 'online',
  customStatus: null,
  isAdmin: false,
  createdAt: 0,
  replicatedInstances: [],
};

function makeGroupDm(lastMessage: DmLastMessagePreview): Pick<DmChannel, 'lastMessage' | 'ownerId' | 'members'> {
  return {
    ownerId: 'U1', // makes it a group DM
    members: [actor],
    lastMessage,
  };
}

describe('formatDmSidebarPreview — name_changed system message', () => {
  it('happy path with newName → "<actor> renamed the group"', () => {
    const dm = makeGroupDm({
      type: 'system',
      userId: 'U1',
      content: JSON.stringify({ event: 'name_changed', oldName: null, newName: 'Cool Group' }),
      createdAt: 1,
    });
    expect(formatDmSidebarPreview(dm, OTHER_VIEWER)).toBe('Heidi renamed the group');
  });

  it('newName=null (cleared) → "<actor> cleared the group name"', () => {
    const dm = makeGroupDm({
      type: 'system',
      userId: 'U1',
      content: JSON.stringify({ event: 'name_changed', oldName: 'Old', newName: null }),
      createdAt: 1,
    });
    expect(formatDmSidebarPreview(dm, OTHER_VIEWER)).toBe('Heidi cleared the group name');
  });

  it('unresolvable actor → "Unknown renamed the group"', () => {
    const dm = makeGroupDm({
      type: 'system',
      userId: 'GHOST', // not in members roster
      content: JSON.stringify({ event: 'name_changed', oldName: null, newName: 'X' }),
      createdAt: 1,
    });
    expect(formatDmSidebarPreview(dm, OTHER_VIEWER)).toBe('Unknown renamed the group');
  });
});

describe('formatDmSidebarPreview: system content it does not know', () => {
  it('an unknown event → the generic label', () => {
    const dm = makeGroupDm({ type: 'system', userId: 'U1', content: JSON.stringify({ event: 'call_started' }), createdAt: 1 });
    expect(formatDmSidebarPreview(dm, { id: 'OTHER', username: 'other' })).toBe('System message');
  });

  it('an event with missing fields → the generic label', () => {
    const dm = makeGroupDm({ type: 'system', userId: 'U1', content: JSON.stringify({ event: 'member_added', targetUserId: 'U2' }), createdAt: 1 });
    expect(formatDmSidebarPreview(dm, { id: 'OTHER', username: 'other' })).toBe('System message');
  });
});

// ─── formatDmHeaderName / formatDmInputLabel ──────────────────────────────────

function makeMember(id: string, fields: Partial<User> = {}): User {
  return {
    id,
    username: id.toLowerCase(),
    displayName: null,
    avatar: null,
    banner: null,
    accentColor: null,
    avatarColor: null,
    bio: null,
    homeInstance: null,
    status: 'offline',
    customStatus: null,
    isAdmin: false,
    createdAt: 0,
    replicatedInstances: [],
    ...fields,
  };
}

function makeGroupDmFull(args: { name: string | null; otherMembers: User[]; ownerId?: string }): DmChannel {
  return {
    id: 'dm-1',
    ownerId: args.ownerId ?? 'OWNER',
    name: args.name,
    icon: null,
    members: [makeMember('SELF', { username: 'self' }), ...args.otherMembers],
    lastMessage: null,
    metadataUpdatedAt: 0,
  } as DmChannel;
}

function make1on1Dm(other: User): DmChannel {
  return {
    id: 'dm-1',
    ownerId: null,
    name: null,
    icon: null,
    members: [makeMember('SELF', { username: 'self' }), other],
    lastMessage: null,
    metadataUpdatedAt: 0,
  } as DmChannel;
}

const SELF = viewerAs('SELF');

describe('formatDmHeaderName', () => {
  it('group with `dm.name` set → returns dm.name verbatim', () => {
    const dm = makeGroupDmFull({
      name: 'Cool Group',
      otherMembers: [makeMember('A', { displayName: 'Alice' })],
    });
    expect(formatDmHeaderName(dm, SELF)).toBe('Cool Group');
  });

  it('group with whitespace-only dm.name → falls back to joined names', () => {
    const dm = makeGroupDmFull({
      name: '   ',
      otherMembers: [makeMember('A', { displayName: 'Alice' }), makeMember('B', { displayName: 'Bob' })],
    });
    expect(formatDmHeaderName(dm, SELF)).toBe('Alice, Bob');
  });

  it('group without a name → comma-joined member display names (self excluded)', () => {
    const dm = makeGroupDmFull({
      name: null,
      otherMembers: [
        makeMember('A', { displayName: 'Alice' }),
        makeMember('B', { displayName: 'Bob' }),
        makeMember('C', { displayName: 'Charlie' }),
      ],
    });
    expect(formatDmHeaderName(dm, SELF)).toBe('Alice, Bob, Charlie');
  });

  it('group with members lacking displayName → falls back to parseFederatedUsername base', () => {
    const dm = makeGroupDmFull({
      name: null,
      otherMembers: [makeMember('A', { username: 'alice@nova.ddns.net' })],
    });
    expect(formatDmHeaderName(dm, SELF)).toBe('alice');
  });

  it('group with only self → returns "Group" placeholder', () => {
    const dm = makeGroupDmFull({ name: null, otherMembers: [] });
    expect(formatDmHeaderName(dm, SELF)).toBe('Group');
  });

  it('1-on-1 → partner display name', () => {
    const dm = make1on1Dm(makeMember('A', { displayName: 'Alice' }));
    expect(formatDmHeaderName(dm, SELF)).toBe('Alice');
  });

  it('1-on-1 without displayName → username base', () => {
    const dm = make1on1Dm(makeMember('A', { username: 'alice@nova.ddns.net' }));
    expect(formatDmHeaderName(dm, SELF)).toBe('alice');
  });

  it('1-on-1 with no resolvable partner → "Direct Message"', () => {
    const dm: DmChannel = {
      id: 'dm-1', ownerId: null, name: null, icon: null,
      members: [makeMember('SELF', { username: 'self' })],
      lastMessage: null, metadataUpdatedAt: 0,
    } as DmChannel;
    expect(formatDmHeaderName(dm, SELF)).toBe('Direct Message');
  });
});

describe('formatDmInputLabel', () => {
  it('group with `dm.name` set → "#<name>"', () => {
    const dm = makeGroupDmFull({ name: 'Cool Group', otherMembers: [makeMember('A')] });
    expect(formatDmInputLabel(dm, SELF)).toBe('#Cool Group');
  });

  it('group without a name → "the group" (collapses joined-names form)', () => {
    // Regression: previously the placeholder showed
    // "Message #Alice, Bob, Charlie, Dave" which overflows the input.
    const dm = makeGroupDmFull({
      name: null,
      otherMembers: [
        makeMember('A', { displayName: 'Alice' }),
        makeMember('B', { displayName: 'Bob' }),
        makeMember('C', { displayName: 'Charlie' }),
        makeMember('D', { displayName: 'Dave' }),
      ],
    });
    expect(formatDmInputLabel(dm, SELF)).toBe('the group');
  });

  it('group with whitespace-only dm.name → "the group"', () => {
    const dm = makeGroupDmFull({ name: '   ', otherMembers: [makeMember('A')] });
    expect(formatDmInputLabel(dm, SELF)).toBe('the group');
  });

  it('1-on-1 → "@<partner>"', () => {
    const dm = make1on1Dm(makeMember('A', { displayName: 'Alice' }));
    expect(formatDmInputLabel(dm, SELF)).toBe('@Alice');
  });
});

describe('deleted 1-on-1 partner', () => {
  const me: User = { id: 'me', username: 'me', displayName: 'Me' } as User;
  const deleted: User = { id: 'x', username: 'Deleted User', displayName: null, isDeleted: true } as User;
  const dm = { id: 'd', ownerId: null, members: [me, deleted], createdAt: 0 } as unknown as DmChannel;

  it('header shows Deleted User', () => {
    expect(formatDmHeaderName(dm, viewerAs('me'))).toBe('Deleted User');
  });
  it('input label points at Deleted User', () => {
    expect(formatDmInputLabel(dm, viewerAs('me'))).toBe('@Deleted User');
  });
});

describe('formatDmSidebarPreview — icon_changed system message', () => {
  it('happy path → "<actor> updated the group icon"', () => {
    const dm = makeGroupDm({
      type: 'system',
      userId: 'U1',
      content: JSON.stringify({ event: 'icon_changed' }),
      createdAt: 1,
    });
    expect(formatDmSidebarPreview(dm, OTHER_VIEWER)).toBe('Heidi updated the group icon');
  });

  it('unresolvable actor → "Unknown updated the group icon"', () => {
    const dm = makeGroupDm({
      type: 'system',
      userId: 'GHOST',
      content: JSON.stringify({ event: 'icon_changed' }),
      createdAt: 1,
    });
    expect(formatDmSidebarPreview(dm, OTHER_VIEWER)).toBe('Unknown updated the group icon');
  });
});

describe('formatDmSidebarPreview: who wrote a user message', () => {
  const partner = { ...actor, id: 'P1', username: 'pia', displayName: 'Pia' };
  const me = { ...actor, id: 'ME', username: 'me', displayName: 'Me' };

  function userMessage(userId: string, content: string | null, attachments?: DmLastMessagePreview['attachments']): DmLastMessagePreview {
    return { id: 'm1', dmChannelId: 'd1', type: 'user', userId, content, createdAt: 1, attachments };
  }

  function oneOnOne(lastMessage: DmLastMessagePreview): Pick<DmChannel, 'lastMessage' | 'ownerId' | 'members'> {
    return { ownerId: null, members: [me, partner], lastMessage };
  }

  function group(lastMessage: DmLastMessagePreview): Pick<DmChannel, 'lastMessage' | 'ownerId' | 'members'> {
    return { ownerId: 'P1', members: [me, partner], lastMessage };
  }

  it("prefixes the viewer's own 1-on-1 message with \"You: \"", () => {
    expect(formatDmSidebarPreview(oneOnOne(userMessage('ME', 'see you')), viewerAs('ME'))).toBe('You: see you');
  });

  it("leaves the partner's 1-on-1 message unprefixed", () => {
    expect(formatDmSidebarPreview(oneOnOne(userMessage('P1', 'hey')), viewerAs('ME'))).toBe('hey');
  });

  it("prefixes the viewer's own group message with \"You: \"", () => {
    expect(formatDmSidebarPreview(group(userMessage('ME', 'hi all')), viewerAs('ME'))).toBe('You: hi all');
  });

  it("names the sender of another member's group message", () => {
    expect(formatDmSidebarPreview(group(userMessage('P1', 'hi all')), viewerAs('ME'))).toBe('Pia: hi all');
  });

  it("prefixes the viewer's own attachment-only message", () => {
    const message = userMessage('ME', null, [{ type: 'image/png', filename: 'a.png' }]);
    expect(formatDmSidebarPreview(oneOnOne(message), viewerAs('ME'))).toBe('You: 📷 Image');
  });

  it("recognises the viewer by an author the roster does not list", () => {
    expect(formatDmSidebarPreview({ ownerId: null, members: [partner], lastMessage: userMessage('ME', 'sent') }, viewerAs('ME'))).toBe('You: sent');
  });

  it("does not prefix the viewer's own system message", () => {
    const message: DmLastMessagePreview = { id: 'm2', dmChannelId: 'd1', type: 'system', userId: 'ME', content: JSON.stringify({ event: 'icon_changed' }), createdAt: 1 };
    expect(formatDmSidebarPreview(group(message), viewerAs('ME'))).toBe('Me updated the group icon');
  });

  it('translates the prefix in the selected language', async () => {
    await setLanguage('de');
    try {
      expect(formatDmSidebarPreview(oneOnOne(userMessage('ME', 'bis später')), viewerAs('ME'))).toBe('Du: bis später');
    } finally {
      await setLanguage('en');
    }
  });
});

describe('isDeletedPartnerDm', () => {
  const me = { id: 'me', username: 'me' } as User;
  it('true for a 1-on-1 whose only other member is deleted', () => {
    const dm = { ownerId: null, members: [me, { id: 'x', username: 'Deleted User', isDeleted: true } as User] };
    expect(isDeletedPartnerDm(dm as any, viewerAs('me'))).toBe(true);
  });
  it('false for a live partner', () => {
    const dm = { ownerId: null, members: [me, { id: 'x', username: 'p', isDeleted: false } as User] };
    expect(isDeletedPartnerDm(dm as any, viewerAs('me'))).toBe(false);
  });
  it('false for a group even with a deleted member', () => {
    const dm = { ownerId: 'me', members: [me, { id: 'x', isDeleted: true } as User] };
    expect(isDeletedPartnerDm(dm as any, viewerAs('me'))).toBe(false);
  });
  it('false when there are zero other members', () => {
    expect(isDeletedPartnerDm({ ownerId: null, members: [me] } as any, viewerAs('me'))).toBe(false);
  });
  it('false when others are mixed (one deleted, one live)', () => {
    const dm = { ownerId: null, members: [me, { id: 'x', isDeleted: true } as User, { id: 'y', isDeleted: false } as User] };
    expect(isDeletedPartnerDm(dm as any, viewerAs('me'))).toBe(false);
  });
});
