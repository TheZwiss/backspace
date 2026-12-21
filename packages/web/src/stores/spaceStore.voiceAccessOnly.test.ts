import { describe, it, expect, vi } from 'vitest';
import { PermissionBits, permissionsToString } from '../utils/permissions';

vi.mock('../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

import { channelListedInSidebar, channelPermsOpenText } from './spaceStore';

// A channel a voice-move access lists carries `voiceAccessOnly` and no
// VIEW_CHANNEL (permissions.md, "Voice-move access"): the sidebar shows it,
// its text side stays closed.

const VOICE_ONLY = permissionsToString(PermissionBits.CONNECT | PermissionBits.SPEAK);
const VIEWABLE = permissionsToString(PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT);

describe('channelListedInSidebar', () => {
  it('shows a channel listed for its voice only, without VIEW_CHANNEL', () => {
    expect(channelListedInSidebar({ voiceAccessOnly: true }, VOICE_ONLY)).toBe(true);
  });

  it('shows a channel the user can see', () => {
    expect(channelListedInSidebar({}, VIEWABLE)).toBe(true);
  });

  it('hides a channel without VIEW_CHANNEL and without the voice-only mark', () => {
    expect(channelListedInSidebar({}, VOICE_ONLY)).toBe(false);
    expect(channelListedInSidebar({}, undefined)).toBe(false);
  });
});

describe('channelPermsOpenText', () => {
  it('closes the text side of a channel without VIEW_CHANNEL', () => {
    expect(channelPermsOpenText(VOICE_ONLY)).toBe(false);
  });

  it('keeps it open with VIEW_CHANNEL, or with no permission entry (a DM)', () => {
    expect(channelPermsOpenText(VIEWABLE)).toBe(true);
    expect(channelPermsOpenText(undefined)).toBe(true);
  });
});
