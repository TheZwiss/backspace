import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
      clearInputDenial: vi.fn(),
      resumeContext: vi.fn(() => Promise.resolve()),
      setInputDevice: vi.fn(() => Promise.resolve(null)),
    }),
  },
}));
vi.mock('../../hooks/useWebSocket', () => ({ wsSend: vi.fn() }));
// The desktop app on macOS, where the top of a fullscreen screen belongs to macOS.
vi.mock('../../platform/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../platform/platform')>()),
  isElectronMac: () => true,
}));
// The header and the chat panel placement are under test; the call grid and
// message surfaces have their own tests.
vi.mock('../voice/VoiceGrid', () => ({ VoiceGrid: () => null }));
vi.mock('../chat/MessageList', () => ({ MessageList: () => null }));
vi.mock('../chat/MessageInput', () => ({ MessageInput: () => null }));
// Which right panel shows (members, group DM roster, activity) is RightPanel's
// own business; here only where the call mounts it matters.
vi.mock('./RightPanel', () => ({ RightPanel: () => <aside data-testid="right-panel" /> }));

import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Channel, DmChannel, User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { MainContent } from './MainContent';

const voiceChannel = { id: 'voice-1', spaceId: 'space-1', name: 'Lounge', type: 'voice' } as Channel;
const partner = { id: 'partner', username: 'alice' } as User;
const dm = { id: 'dm-1', members: [partner], ownerId: null } as DmChannel;

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MainContent />
    </MemoryRouter>,
  );
}

function renderVoiceChannel() {
  return renderAt(`/channels/${voiceChannel.spaceId}/${voiceChannel.id}`);
}

function joinVoiceChannel() {
  useVoiceStore.setState({ currentVoiceChannelId: voiceChannel.id });
}

function joinDmCall() {
  useChatStore.setState({ currentChannelId: dm.id });
  useSpaceStore.setState({ currentSpaceId: null, channels: [], dmChannels: [dm] });
  useUIStore.setState({ showDms: true });
  useVoiceStore.setState({
    currentVoiceChannelId: dm.id,
    activeDmCall: { dmChannelId: dm.id, federatedCallId: null, callOrigin: null, livekit: null },
  });
}



/** Puts `el` in browser fullscreen, as the Fullscreen API reports it. */
function enterBrowserFullscreen(el: Element) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
  document.dispatchEvent(new Event('fullscreenchange'));
}

afterEach(() => {
  Reflect.deleteProperty(document, 'fullscreenElement');
});

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'self', username: 'self' } as User });
  useChatStore.setState({ currentChannelId: voiceChannel.id });
  useSpaceStore.setState({ currentSpaceId: voiceChannel.spaceId, channels: [voiceChannel], dmChannels: [], channelOriginMap: new Map() });
  useUIStore.setState({ showDms: false, voiceChatOpen: true, voiceFullscreen: true, memberListOpen: true });
  useVoiceStore.setState({ currentVoiceChannelId: null, activeDmCall: null, outgoingCall: null, incomingCall: null, participants: [], connectFn: null });
});

describe('fullscreen call on macOS', () => {
  it('leaves the top band to macOS and shows the header as a row above the tiles, not over them', () => {
    joinVoiceChannel();
    enterBrowserFullscreen(document.createElement('div'));
    renderVoiceChannel();
    const header = screen.getByTestId('voice-header-overlay');
    expect(header).not.toHaveClass('absolute');
    // A row above the call and its chat panel, as when docked.
    expect(header.nextElementSibling?.contains(screen.getByTestId('voice-chat-panel'))).toBe(true);
    expect(header.parentElement).toHaveClass('pt-[calc(70px/var(--interface-scale))]');
  });

  it('does the same in a fullscreen DM call', () => {
    joinDmCall();
    enterBrowserFullscreen(document.createElement('div'));
    renderAt(`/channels/@me/${dm.id}`);
    const header = screen.getByTestId('voice-header-overlay');
    expect(header).not.toHaveClass('absolute');
    expect(header.parentElement).toHaveClass('pt-[calc(70px/var(--interface-scale))]');
  });

  it('keeps the floating header in the in-page maximize fallback, where macOS takes nothing', () => {
    joinVoiceChannel();
    renderVoiceChannel();
    expect(screen.getByTestId('voice-header-overlay')).toHaveClass('absolute');
  });
});
