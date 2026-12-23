import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { DmChannel, MemberWithUser, User } from '@backspace/shared';
import type { ParticipantInfo, StreamTile as StreamTileType, UserTile } from '../../hooks/useLiveKit';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useContextMenuStore, type ContextMenuAction } from '../../stores/contextMenuStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { openDirectMessage } from '../../utils/openDirectMessage';
import { PermissionBits, permissionsToString } from '../../utils/permissions';
import { MobileSpacesScreen } from '../layout/MobileSpacesScreen';
import { StreamTile } from './StreamTile';
import { VoiceChannel } from './VoiceChannel';
import { VoiceUser } from './VoiceUser';

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));
vi.mock('../../utils/openDirectMessage', () => ({ openDirectMessage: vi.fn() }));

const ORBIT = 'https://orbit.example';

function user(id: string, over: Partial<User> = {}): User {
  return {
    id, username: id, displayName: id, avatar: null, banner: null, accentColor: null, avatarColor: null, bio: null,
    status: 'online', customStatus: null, isAdmin: false, createdAt: 1, homeInstance: null, homeUserId: null,
    replicatedInstances: [], ...over,
  };
}
const member = (row: User): MemberWithUser => ({
  spaceId: 'space-1', userId: row.id, nickname: null, joinedAt: 1, user: row, roles: [],
});
function participant(id: string, over: Partial<ParticipantInfo> = {}): ParticipantInfo {
  return {
    identity: `${id}:${id}`, userId: id, username: id, homeUserId: null, isMuted: false, isDeafened: false,
    isCameraOn: false, isScreenSharing: false, isLocal: false, audioTrack: null, videoTrack: null, screenTrack: null,
    screenAudioTrack: null, lkVideoTrack: null, lkScreenTrack: null, cachedUser: null, ...over,
  } as ParticipantInfo;
}
function dm(id: string, members: User[], ownerId: string | null = null): DmChannel {
  return {
    id, federatedId: `fed-${id}`, ownerId, ownerHomeUserId: null, ownerHomeInstance: null, createdAt: 1, members,
    lastMessage: null, name: null, icon: null, metadataUpdatedAt: 1,
  };
}

const ada = user('ada');
const bob = user('bob');

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}
function show(ui: React.ReactElement): HTMLElement {
  return render(<MemoryRouter initialEntries={['/channels/space-1/voice-1']}><div data-testid="ui">{ui}</div><Path /></MemoryRouter>)
    .getByTestId('ui').firstElementChild as HTMLElement;
}
const userTile = (p: ParticipantInfo) =>
  <VoiceUser tile={{ kind: 'user', key: p.identity, participant: p, videoTrack: null, lkVideoTrack: null } as UserTile} />;
const streamTile = (p: ParticipantInfo) =>
  <StreamTile stats={null} tile={{ kind: 'stream', key: `${p.identity}:stream`, participant: p, screenTrack: null, lkScreenTrack: null } as unknown as StreamTileType} />;

const items = () => useContextMenuStore.getState().menu?.items ?? [];
const keys = () => items().map((i) => i.key);
const click = (key: string) => act(async () => { (items().find((i) => i.key === key) as ContextMenuAction).onClick(); });

/** In the DM call of `channel`, outside any voice channel. */
function inDmCall(channel: DmChannel) {
  useSpaceStore.setState({ members: [], dmChannels: [channel] });
  useVoiceStore.setState({
    currentVoiceChannelId: null,
    activeDmCall: { dmChannelId: channel.id, federatedCallId: channel.federatedId, callOrigin: '' } as never,
  });
}

beforeEach(() => {
  vi.mocked(openDirectMessage).mockReset().mockResolvedValue('dm-bob');
  useAuthStore.setState({ user: ada, myRowIds: new Map([['', 'ada']]) });
  useContextMenuStore.setState({ menu: null });
  useChatStore.setState({ currentChannelId: 'voice-1' });
  useUIStore.setState({
    isMobile: false, mobileStack: [], showDms: false, voiceFullscreen: false, voiceChatOpen: false, toasts: [],
    userProfilePopout: { user: null, origin: '', anchor: null, placement: 'right', member: null },
  });
  useSpaceStore.setState({
    spaces: [{
      id: 'space-1', name: 'Space', icon: null, banner: null, avatarColor: null, ownerId: 'ada', inviteCode: null,
      visibility: 'public', directoryListed: false, description: null, createdAt: 1, _instanceOrigin: '',
    }],
    currentSpaceId: 'space-1',
    lastSelectedSpaceId: 'space-1',
    channels: [{ id: 'voice-1', spaceId: 'space-1', name: 'Lobby', type: 'voice', topic: null, position: 0, categoryId: null, createdAt: 1 }],
    members: [member(ada), member(bob)],
    dmChannels: [],
    userViews: new Map(),
    channelToSpaceMap: new Map([['voice-1', 'space-1']]),
    channelOriginMap: new Map(),
    channelPermissions: new Map([['voice-1', permissionsToString(PermissionBits.VIEW_CHANNEL)]]),
    loadSpaceDetail: vi.fn().mockResolvedValue(undefined),
  });
  useVoiceStore.setState({
    currentVoiceChannelId: 'voice-1', activeDmCall: null, isLiveKitConnected: false, participants: [],
    voiceUsers: new Map([['voice-1', ['ada', 'bob']]]), watchingStreams: new Set(), voiceUserStates: new Map(),
  });
});

describe('voice menus about a person', () => {
  it.each([
    ['sidebar row', () => { show(<VoiceChannel channelId="voice-1" channelName="Lobby" onClick={() => {}} />); return screen.getByText('bob'); }],
    ['mobile row', () => { useUIStore.setState({ isMobile: true }); show(<MobileSpacesScreen />); return screen.getByText('bob'); }],
    ['participant tile', () => show(userTile(participant('bob')))],
    ['stream tile', () => show(streamTile(participant('bob')))],
  ])('the %s starts with the profile and message items and keeps its own', (_name, target) => {
    fireEvent.contextMenu(target());
    expect(keys().slice(0, 3)).toEqual(['profile', 'message', 'person-sep']);
    expect(keys().length).toBeGreaterThan(4);
  });

  it('opens the profile with the membership its roles come from', async () => {
    fireEvent.contextMenu(show(userTile(participant('bob'))), { clientX: 40, clientY: 50 });
    await click('profile');
    expect(useUIStore.getState().userProfilePopout).toMatchObject({
      user: { id: 'bob' }, origin: '', anchor: { left: 40, top: 50 }, member: { spaceId: 'space-1', userId: 'bob' },
    });
  });

  it('opens the conversation out of fullscreen, without touching the voice session', async () => {
    useUIStore.setState({ voiceFullscreen: true });
    fireEvent.contextMenu(show(userTile(participant('bob'))));
    await click('message');
    expect(openDirectMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'bob' }), '');
    expect(screen.getByTestId('path')).toHaveTextContent('/channels/@me/dm-bob');
    expect(useUIStore.getState()).toMatchObject({ voiceFullscreen: false, showDms: true, voiceChatOpen: false });
    expect(useVoiceStore.getState().currentVoiceChannelId).toBe('voice-1');
  });

  it('stays put and says why when the conversation cannot be opened', async () => {
    vi.mocked(openDirectMessage).mockRejectedValue(new Error('refused'));
    useUIStore.setState({ voiceFullscreen: true });
    fireEvent.contextMenu(show(userTile(participant('bob'))));
    await click('message');
    await waitFor(() => expect(useUIStore.getState().toasts).toHaveLength(1));
    expect(screen.getByTestId('path')).toHaveTextContent('/channels/space-1/voice-1');
    expect(useUIStore.getState().voiceFullscreen).toBe(true);
  });

  it("names a remote space's member by that instance's row", async () => {
    useSpaceStore.setState({
      spaces: [{ ...useSpaceStore.getState().spaces[0]!, _instanceOrigin: ORBIT }],
      channelOriginMap: new Map([['voice-1', ORBIT]]),
      members: [member(user('o-bob', { homeUserId: 'bob', homeInstance: 'nova.example' }))],
    });
    fireEvent.contextMenu(show(userTile(participant('o-bob'))));
    await click('message');
    expect(openDirectMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'o-bob', homeUserId: 'bob', homeInstance: 'nova.example' }), ORBIT);
  });

  it('leaves both items out for someone it cannot identify', () => {
    fireEvent.contextMenu(show(userTile(participant('stranger'))));
    expect(keys()).toContain('mute-user');
    expect(keys()).not.toContain('profile');
  });

  it("leaves both items out for the user's own row on another instance", () => {
    // orbit's row for the signed-in user, whose id is not the session row's.
    useAuthStore.setState({ myRowIds: new Map([['', 'ada'], [ORBIT, 'o-ada']]) });
    useSpaceStore.setState({ channelOriginMap: new Map([['voice-1', ORBIT]]), members: [member(user('o-ada'))] });
    fireEvent.contextMenu(show(userTile(participant('o-ada'))));
    expect(keys()).not.toContain('message');
  });

  it("offers neither on the user's own stream", () => {
    fireEvent.contextMenu(show(streamTile(participant('ada', { isLocal: true }))));
    expect(keys()).toContain('stop-streaming');
    expect(keys()).not.toContain('profile');
  });
});

describe('voice menus in a DM call', () => {
  it('a participant tile offers the profile and message items only', () => {
    inDmCall(dm('group', [ada, bob, user('cleo')], 'ada'));
    fireEvent.contextMenu(show(userTile(participant('bob'))));
    expect(keys()).toEqual(['profile', 'message', 'person-sep']);
  });

  it('opens no menu for someone it cannot identify', () => {
    inDmCall(dm('group', [ada, bob], 'ada'));
    fireEvent.contextMenu(show(userTile(participant('stranger'))));
    expect(useContextMenuStore.getState().menu).toBeNull();
  });

  it('opens the chat panel when the conversation is the call itself', async () => {
    inDmCall(dm('dm-bob', [ada, bob]));
    fireEvent.contextMenu(show(userTile(participant('bob'))));
    await click('message');
    expect(useUIStore.getState().voiceChatOpen).toBe(true);
  });

  it('on mobile brings the conversation above the call when the route already names it', async () => {
    inDmCall(dm('dm-bob', [ada, bob]));
    useUIStore.setState({ isMobile: true, mobileStack: [{ screen: 'voice-full' }] });
    useChatStore.setState({ currentChannelId: 'dm-bob' });
    fireEvent.contextMenu(show(userTile(participant('bob'))));
    await click('message');
    expect(useUIStore.getState().mobileStack.at(-1)).toEqual({
      screen: 'channel-chat', params: { channelId: 'dm-bob', spaceId: '@me' },
    });
  });
});
