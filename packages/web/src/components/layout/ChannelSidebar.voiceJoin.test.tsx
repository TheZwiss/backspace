import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via the voice components and stores.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({
      setOutputDevice: vi.fn(),
      setVolume: vi.fn(),
    }),
  },
}));

// The join itself (LiveKit, WebSocket) has its own tests; here only whether
// and when the sidebar calls it matters.
const voiceMocks = vi.hoisted(() => ({ joinVoiceChannel: vi.fn() }));
vi.mock('../../utils/voice', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/voice')>()),
  joinVoiceChannel: voiceMocks.joinVoiceChannel,
}));

import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ALL_PERMISSIONS, PermissionBits, permissionsToString } from '../../utils/permissions';
import { useChatStore } from '../../stores/chatStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useUIStore } from '../../stores/uiStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { ChannelSidebar } from './ChannelSidebar';

const ALL = permissionsToString(ALL_PERMISSIONS);
// Without ADMINISTRATOR, which would grant CONNECT anyway.
const NO_CONNECT = permissionsToString(PermissionBits.VIEW_CHANNEL);

function channel(id: string, name: string, position: number) {
  return { id, spaceId: 'space-1', name, type: 'voice', categoryId: null, position, topic: null };
}

beforeEach(() => {
  vi.useFakeTimers();
  voiceMocks.joinVoiceChannel.mockReset();
  useChatStore.setState({ currentChannelId: null });
  useUIStore.setState({ showDms: false });
  useSpaceStore.setState({
    spaces: [{ id: 'space-1', name: 'Space', ownerId: 'owner' }],
    currentSpaceId: 'space-1',
    categories: [],
    channels: [channel('voice-1', 'Lounge', 0), channel('voice-locked', 'Locked', 1)],
    spacePermissions: new Map([['space-1', ALL]]),
    channelPermissions: new Map([['voice-1', ALL], ['voice-locked', NO_CONNECT]]),
  } as never);
  useVoiceStore.setState({
    currentVoiceChannelId: null,
    voiceConnectionStatus: 'disconnected',
    voiceJoinConfirmEnabled: true,
    voiceJoinClickDelayMs: 250,
  });
});

afterEach(() => {
  vi.useRealTimers();
  useSpaceStore.setState(useSpaceStore.getInitialState(), true);
  useVoiceStore.setState(useVoiceStore.getInitialState(), true);
});

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/channels/space-1']}>
      <ChannelSidebar />
    </MemoryRouter>,
  );
}

function row(name: string): HTMLElement {
  return screen.getByText(name).closest('button') as HTMLElement;
}

describe('ChannelSidebar voice channel clicks', () => {
  it('asks before joining on a single click, then joins on confirm', () => {
    renderSidebar();

    fireEvent.click(row('Lounge'), { detail: 1 });
    expect(screen.queryByText('Join Lounge?')).toBeNull();
    act(() => { vi.advanceTimersByTime(250); });

    expect(screen.getByText('Join Lounge?')).toBeTruthy();
    expect(voiceMocks.joinVoiceChannel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(voiceMocks.joinVoiceChannel).toHaveBeenCalledTimes(1);
    expect(voiceMocks.joinVoiceChannel.mock.calls[0][0]).toBe('voice-1');
    expect(screen.queryByText('Join Lounge?')).toBeNull();
  });

  it('joins at once on a double click', () => {
    renderSidebar();

    fireEvent.click(row('Lounge'), { detail: 1 });
    fireEvent.click(row('Lounge'), { detail: 2 });
    act(() => { vi.advanceTimersByTime(1000); });

    expect(voiceMocks.joinVoiceChannel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Join Lounge?')).toBeNull();
  });

  it('joins on a single click when the setting is off', () => {
    useVoiceStore.setState({ voiceJoinConfirmEnabled: false });
    renderSidebar();

    fireEvent.click(row('Lounge'), { detail: 1 });

    expect(voiceMocks.joinVoiceChannel).toHaveBeenCalledTimes(1);
  });

  it('ignores clicks on a channel without CONNECT', () => {
    renderSidebar();

    fireEvent.click(row('Locked'), { detail: 1 });
    act(() => { vi.advanceTimersByTime(1000); });

    expect(screen.queryByText('Join Locked?')).toBeNull();
    expect(voiceMocks.joinVoiceChannel).not.toHaveBeenCalled();
  });
});
