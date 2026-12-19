import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DmChannel, MemberWithUser, Role, User } from '@backspace/shared';
import { useSpaceStore } from '../stores/spaceStore';
import { notificationMessageText } from './notificationText';

vi.mock('../audio/AudioManager', () => ({ AudioManager: { getInstance: () => ({}) } }));

const ada = { id: 'ada', username: 'ada', displayName: 'Ada Lovelace' } as User;
const bob = { id: 'bob', username: 'bob', displayName: 'Bob' } as User;

beforeEach(() => {
  useSpaceStore.setState({
    spaces: [{ id: 'space', ownerId: 'owner', _instanceOrigin: '' } as never],
    channelToSpaceMap: new Map([['general', 'space']]),
    channelOriginMap: new Map(),
    members: [
      { spaceId: 'space', userId: 'ada', nickname: 'Countess', user: ada, roles: [] } as unknown as MemberWithUser,
      { spaceId: 'space', userId: 'bob', nickname: null, user: bob, roles: [] } as unknown as MemberWithUser,
    ],
    roles: [{ id: 'mods', spaceId: 'space', name: 'Mods' } as Role, { id: 'space', spaceId: 'space', name: '@everyone' } as Role],
    dmChannels: [{ id: 'dm', members: [ada, bob] } as unknown as DmChannel],
  });
});

describe('notificationMessageText', () => {
  it('names mentioned members and roles of the channel\'s space, nickname first', () => {
    expect(notificationMessageText('hi <@ada> and <@bob>, <@&mods>!', 'general')).toBe('hi @Countess and @Bob, @Mods!');
  });

  it('names a DM\'s members by their display name', () => {
    expect(notificationMessageText('look <@ada>', 'dm')).toBe('look @Ada Lovelace');
  });

  it('labels someone or a role it cannot place, and keeps @everyone and @here', () => {
    expect(notificationMessageText('<@ghost> <@&gone> @everyone @here', 'general')).toBe('@Unknown User @Unknown Role @everyone @here');
  });

  it('drops Markdown marks and keeps names with dashes intact', () => {
    useSpaceStore.setState({ members: [{ spaceId: 'space', userId: 'ada', nickname: 'Jean-Pierre', user: ada, roles: [] } as unknown as MemberWithUser] });
    expect(notificationMessageText('**bold** to <@ada>', 'general')).toBe('bold to @Jean-Pierre');
  });

  it('cuts the text at 100 characters', () => {
    expect(notificationMessageText('x'.repeat(150), 'general')).toHaveLength(100);
  });
});
