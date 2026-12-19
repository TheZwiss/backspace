import { describe, it, expect } from 'vitest';
import { spaceHasVoiceUsers, spaceVoiceUserIds, splitVoicePreview, SPACE_VOICE_PREVIEW_LIMIT } from './spaceVoicePresence';

const REMOTE = 'https://remote.example';

// Channels: two voice channels of home space s1, one of s2, one of the
// same-id space s1 on a remote instance, and a DM call room (not indexed).
const channelToSpaceMap = new Map([
  ['v1', 's1'],
  ['v2', 's1'],
  ['v3', 's2'],
  ['rv1', 's1'],
]);
const channelOriginMap = new Map([
  ['v1', ''],
  ['v2', ''],
  ['v3', ''],
  ['rv1', REMOTE],
  ['dm1', ''],
]);

describe('spaceVoiceUserIds', () => {
  it('lists the occupants of the space channels in channel then join order, each once', () => {
    const voiceUsers = new Map([
      ['v1', ['a', 'b']],
      ['v3', ['x']],
      ['v2', ['c', 'a']],
    ]);
    expect(spaceVoiceUserIds('s1', '', voiceUsers, channelToSpaceMap, channelOriginMap)).toEqual(['a', 'b', 'c']);
  });

  it('keeps a same-id space on another instance and DM rooms out', () => {
    const voiceUsers = new Map([
      ['rv1', ['remote-user']],
      ['dm1', ['caller']],
      ['v1', ['a']],
    ]);
    expect(spaceVoiceUserIds('s1', '', voiceUsers, channelToSpaceMap, channelOriginMap)).toEqual(['a']);
    expect(spaceVoiceUserIds('s1', REMOTE, voiceUsers, channelToSpaceMap, channelOriginMap)).toEqual(['remote-user']);
  });

  it('is empty when nobody is in voice in the space', () => {
    const voiceUsers = new Map([['v3', ['x']], ['v1', []]]);
    expect(spaceVoiceUserIds('s1', '', voiceUsers, channelToSpaceMap, channelOriginMap)).toEqual([]);
  });
});

describe('spaceHasVoiceUsers', () => {
  it('is true only when a channel of the space on that origin has an occupant', () => {
    const voiceUsers = new Map([['v1', []], ['rv1', ['r']], ['v3', ['x']]]);
    expect(spaceHasVoiceUsers('s1', '', voiceUsers, channelToSpaceMap, channelOriginMap)).toBe(false);
    expect(spaceHasVoiceUsers('s1', REMOTE, voiceUsers, channelToSpaceMap, channelOriginMap)).toBe(true);
    expect(spaceHasVoiceUsers('s2', '', voiceUsers, channelToSpaceMap, channelOriginMap)).toBe(true);
  });
});

describe('splitVoicePreview', () => {
  it('shows everyone when they fit', () => {
    expect(splitVoicePreview(['a', 'b', 'c', 'd', 'e'])).toEqual({ shown: ['a', 'b', 'c', 'd', 'e'], overflow: 0 });
  });

  it('shows the first five and counts the rest', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    expect(SPACE_VOICE_PREVIEW_LIMIT).toBe(5);
    expect(splitVoicePreview(ids)).toEqual({ shown: ['a', 'b', 'c', 'd', 'e'], overflow: 3 });
  });

  it('handles an empty list', () => {
    expect(splitVoicePreview([])).toEqual({ shown: [], overflow: 0 });
  });
});
