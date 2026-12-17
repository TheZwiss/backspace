import { describe, it, expect, vi, beforeEach } from 'vitest';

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
// The header is under test; the call grid and message surfaces have their own tests.
vi.mock('../voice/VoiceGrid', () => ({ VoiceGrid: () => null }));
vi.mock('../chat/MessageList', () => ({ MessageList: () => null }));
vi.mock('../chat/MessageInput', () => ({ MessageInput: () => null }));

import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Channel, User } from '@backspace/shared';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { MainContent } from './MainContent';

const voiceChannel = { id: 'voice-1', spaceId: 'space-1', name: 'Lounge', type: 'voice' } as Channel;

function renderVoiceChannel() {
  return render(
    <MemoryRouter initialEntries={[`/channels/${voiceChannel.spaceId}/${voiceChannel.id}`]}>
      <MainContent />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'self', username: 'self' } as User });
  useChatStore.setState({ currentChannelId: voiceChannel.id });
  useSpaceStore.setState({ currentSpaceId: voiceChannel.spaceId, channels: [voiceChannel], dmChannels: [], channelOriginMap: new Map() });
  useUIStore.setState({ showDms: false, voiceChatOpen: false, voiceFullscreen: false, memberListOpen: true });
  useVoiceStore.setState({ currentVoiceChannelId: null, activeDmCall: null, participants: [], connectFn: null });
});

describe('voice channel header chat toggle', () => {
  it('sits between the transfer indicator and the member list toggle once in the call', () => {
    useVoiceStore.setState({ currentVoiceChannelId: voiceChannel.id });
    renderVoiceChannel();
    const header = screen.getByTestId('voice-header-overlay');
    const chatToggle = within(header).getByTestId('voice-header-chat-toggle');
    const memberToggle = within(header).getByRole('button', { name: 'Toggle Member List' });
    expect(chatToggle.nextElementSibling).toBe(memberToggle);
  });

  it('opens and closes the call chat panel, in step with the control bar state', () => {
    useVoiceStore.setState({ currentVoiceChannelId: voiceChannel.id });
    renderVoiceChannel();
    const chatToggle = screen.getByTestId('voice-header-chat-toggle');
    expect(chatToggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('voice-chat-panel')).toBeNull();

    fireEvent.click(chatToggle);
    expect(useUIStore.getState().voiceChatOpen).toBe(true);
    expect(chatToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('voice-chat-panel')).toBeInTheDocument();

    fireEvent.click(chatToggle);
    expect(useUIStore.getState().voiceChatOpen).toBe(false);
    expect(screen.queryByTestId('voice-chat-panel')).toBeNull();
  });

  it('is not offered before joining the channel', () => {
    renderVoiceChannel();
    expect(screen.queryByTestId('voice-header-chat-toggle')).toBeNull();
  });
});
