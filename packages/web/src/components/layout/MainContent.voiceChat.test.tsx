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
// The header and the chat panel placement are under test; the call grid and
// message surfaces have their own tests.
vi.mock('../voice/VoiceGrid', () => ({ VoiceGrid: () => null }));
vi.mock('../chat/MessageList', () => ({ MessageList: () => null }));
vi.mock('../chat/MessageInput', () => ({ MessageInput: () => null }));
// Which right panel shows (members, group DM roster, activity) is RightPanel's
// own business; here only where the call mounts it matters.
vi.mock('./RightPanel', () => ({ RightPanel: () => <aside data-testid="right-panel" /> }));

import { fireEvent, render, screen, within } from '@testing-library/react';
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

/** The header's chat toggle, as opposed to the one in the bottom control bar. */
function headerChatToggle() {
  return within(screen.getByTestId('voice-header-overlay')).getByTestId('voice-header-chat-toggle');
}

/** The bottom control bar's chat toggle: same label, outside the header. */
function controlBarChatToggle() {
  const header = screen.getByTestId('voice-header-overlay');
  const button = screen.getAllByTitle('Toggle Chat').find((b) => !header.contains(b));
  if (!button) throw new Error('control bar chat toggle not rendered');
  return button;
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
  useUIStore.setState({ showDms: false, voiceChatOpen: false, voiceFullscreen: false, memberListOpen: true });
  useVoiceStore.setState({ currentVoiceChannelId: null, activeDmCall: null, outgoingCall: null, incomingCall: null, participants: [], connectFn: null });
});

describe('voice header chat toggle', () => {
  it('sits between the transfer indicator and the member list toggle once in the call', () => {
    joinVoiceChannel();
    renderVoiceChannel();
    const header = screen.getByTestId('voice-header-overlay');
    const chatToggle = headerChatToggle();
    const memberToggle = within(header).getByRole('button', { name: 'Toggle Member List' });
    expect(chatToggle.nextElementSibling).toBe(memberToggle);
  });

  it('opens and closes the call chat panel', () => {
    joinVoiceChannel();
    renderVoiceChannel();
    const chatToggle = headerChatToggle();
    expect(chatToggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('voice-chat-panel')).toBeNull();

    fireEvent.click(chatToggle);
    expect(chatToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('voice-chat-panel')).toBeInTheDocument();

    fireEvent.click(chatToggle);
    expect(chatToggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('voice-chat-panel')).toBeNull();
  });

  it('follows the control bar chat button, which stays', () => {
    joinVoiceChannel();
    renderVoiceChannel();
    fireEvent.click(controlBarChatToggle());
    expect(headerChatToggle()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('voice-chat-panel')).toBeInTheDocument();
  });

  it('is not offered before joining the channel', () => {
    renderVoiceChannel();
    expect(screen.queryByTestId('voice-header-chat-toggle')).toBeNull();
  });

  it('is offered in a DM call too, and opens its chat panel', () => {
    joinDmCall();
    renderAt(`/channels/@me/${dm.id}`);
    const header = screen.getByTestId('voice-header-overlay');
    const chatToggle = headerChatToggle();
    expect(chatToggle.nextElementSibling).toBe(within(header).getByRole('button', { name: 'Toggle Member List' }));
    fireEvent.click(chatToggle);
    expect(screen.getByTestId('voice-chat-panel')).toBeInTheDocument();
  });
});

describe('call chat panel in fullscreen', () => {
  it('stays open in fullscreen, beside the video and outside the floating header', () => {
    joinVoiceChannel();
    useUIStore.setState({ voiceChatOpen: true, voiceFullscreen: true });
    renderVoiceChannel();
    const panel = screen.getByTestId('voice-chat-panel');
    const header = screen.getByTestId('voice-header-overlay');
    // The fullscreen header floats over the video column only; the panel is
    // that column's sibling, so the header can never cover it.
    expect(header.parentElement?.contains(panel)).toBe(false);
    expect(header.parentElement?.nextElementSibling).toBe(panel);
  });

  it('opens from the header in fullscreen', () => {
    joinVoiceChannel();
    useUIStore.setState({ voiceFullscreen: true });
    renderVoiceChannel();
    fireEvent.click(headerChatToggle());
    expect(screen.getByTestId('voice-chat-panel')).toBeInTheDocument();
  });

  it('stays open in a fullscreen DM call', () => {
    joinDmCall();
    useUIStore.setState({ voiceChatOpen: true, voiceFullscreen: true });
    renderAt(`/channels/@me/${dm.id}`);
    const panel = screen.getByTestId('voice-chat-panel');
    expect(screen.getByTestId('voice-header-overlay').parentElement?.nextElementSibling).toBe(panel);
  });

  it('keeps the docked header as a row above both the call and the panel', () => {
    joinVoiceChannel();
    useUIStore.setState({ voiceChatOpen: true });
    renderVoiceChannel();
    const header = screen.getByTestId('voice-header-overlay');
    expect(header.nextElementSibling?.contains(screen.getByTestId('voice-chat-panel'))).toBe(true);
  });
});

describe('member list in fullscreen', () => {
  it('is hosted by the call in browser fullscreen, after the chat panel', () => {
    joinVoiceChannel();
    useUIStore.setState({ voiceChatOpen: true, voiceFullscreen: true });
    const stage = document.createElement('div');
    enterBrowserFullscreen(stage);
    renderVoiceChannel();
    expect(screen.getByTestId('voice-chat-panel').nextElementSibling).toBe(screen.getByTestId('right-panel'));
  });

  it('is hosted by a fullscreen DM call too', () => {
    joinDmCall();
    useUIStore.setState({ voiceFullscreen: true });
    enterBrowserFullscreen(document.createElement('div'));
    renderAt(`/channels/@me/${dm.id}`);
    expect(screen.getByTestId('right-panel')).toBeInTheDocument();
  });

  it('is left to the layout in the in-page maximize fallback, which keeps it on screen', () => {
    joinVoiceChannel();
    useUIStore.setState({ voiceFullscreen: true });
    renderVoiceChannel();
    expect(screen.queryByTestId('right-panel')).toBeNull();
  });

  it('is left to the layout while docked', () => {
    joinVoiceChannel();
    renderVoiceChannel();
    expect(screen.queryByTestId('right-panel')).toBeNull();
  });
});
