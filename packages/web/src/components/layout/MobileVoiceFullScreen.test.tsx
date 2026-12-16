/**
 * Verifies the mobile voice fullscreen renders the same VoiceGrid pipeline
 * as desktop, so cameras (local + remote) and screen-share tiles appear in
 * the participant grid.
 *
 * jsdom can't host a real LiveKit Room, so we test at the rendering layer:
 * - Seed `voiceStore.participants` with synthetic ParticipantInfo entries.
 * - Mount MobileVoiceFullScreen.
 * - Assert the DOM contains the right number of <video> elements (one per
 *   user-tile-with-camera + one per stream-tile).
 *
 * If anyone re-introduces the avatar-only mobile grid, this test fails.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DmChannel } from '@backspace/shared';
import { MemoryRouter } from 'react-router-dom';

// jsdom doesn't ship ResizeObserver; useGridLayout needs it.
if (typeof globalThis.ResizeObserver === 'undefined') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
import { MobileVoiceFullScreen } from './MobileVoiceFullScreen';
import { useVoiceStore } from '../../stores/voiceStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { useAuthStore } from '../../stores/authStore';

// LiveKit client imports drag in heavy stuff; track.attach on a dead track
// throws in jsdom, so stub the parts that touch DOM.
vi.mock('../../hooks/useWebSocket', () => ({
  wsSend: vi.fn(),
  useWebSocket: vi.fn(),
}));

vi.mock('../../hooks/useLiveKit', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    getActiveRoom: () => null,
    setStreamSubscription: vi.fn(),
    setCameraSubscription: vi.fn(),
  };
});

// AudioManager is a singleton with browser-only deps.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({ resumeContext: vi.fn() }) },
}));

vi.mock('../../utils/voiceActions', async () => ({
  handleCameraAction: vi.fn(),
  handleDisconnectAction: vi.fn(),
  handleScreenShareAction: vi.fn(),
  toggleMuteFromControl: vi.fn(),
  toggleDeafenFromControl: vi.fn(),
}));

function makeFakeMediaStreamTrack(
  kind: 'video' | 'audio',
  settings: MediaTrackSettings = { height: 720, frameRate: 30 },
): MediaStreamTrack {
  // Minimal stand-in. VoiceGrid's deriveGridTiles only inspects
  // p.videoTrack?.readyState; VoiceUser/StreamTile attach via
  // lkVideoTrack/lkScreenTrack which we mock as null below.
  const t = {
    kind,
    readyState: 'live',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getSettings: () => settings,
    stop: vi.fn(),
  } as unknown as MediaStreamTrack;
  return t;
}

function makeParticipant(overrides: Partial<any>): any {
  return {
    identity: '1:alice',
    userId: '1',
    username: 'alice',
    homeUserId: null,
    isMuted: false,
    isDeafened: false,
    isCameraOn: false,
    isScreenSharing: false,
    isLocal: false,
    audioTrack: null,
    videoTrack: null,
    screenTrack: null,
    screenAudioTrack: null,
    lkVideoTrack: null,
    lkScreenTrack: null,
    cachedUser: null,
    ...overrides,
  };
}

beforeEach(() => {
  // Reset relevant store slices.
  useVoiceStore.setState({
    currentVoiceChannelId: 'channel-A',
    isMuted: false,
    isDeafened: false,
    isCameraOn: false,
    isScreenSharing: false,
    participants: [],
    voiceUsers: new Map(),
    voiceUserStates: new Map(),
    spaceMutedUserIds: new Set(),
    spaceDeafenedUserIds: new Set(),
    permissionMutedUserIds: new Set(),
    speakingParticipantIds: new Set(),
    focusedParticipantId: null,
    activeDmCall: null,
    participantMutes: new Map(),
    streamMutes: new Map(),
    watchingStreams: new Set(),
    unwatchedCameras: new Set(),
  });
  useSpaceStore.setState({
    channels: [{ id: 'channel-A', name: 'general', type: 'voice' } as any],
    dmChannels: [],
    spaces: [],
    channelToSpaceMap: new Map([['channel-A', 'space-A']]),
    members: [],
  } as any);
  useAuthStore.setState({
    user: { id: '1', username: 'alice', displayName: 'Alice' },
    myRowIds: new Map(),
  } as any);
});

function renderScreen() {
  return render(
    <MemoryRouter>
      <MobileVoiceFullScreen />
    </MemoryRouter>,
  );
}

describe('MobileVoiceFullScreen', () => {
  it('renders the VoiceGrid waiting state when no participants', () => {
    const { container } = renderScreen();
    // No <video> until participants exist.
    expect(container.querySelectorAll('video').length).toBe(0);
    // Waiting copy or "0 connected".
    expect(container.textContent).toMatch(/0 connected/);
  });

  it('renders a video element for the local user when their camera is on', () => {
    useVoiceStore.setState({
      participants: [
        makeParticipant({
          identity: '1:alice',
          userId: '1',
          username: 'alice',
          isLocal: true,
          isCameraOn: true,
          videoTrack: makeFakeMediaStreamTrack('video'),
        }),
      ],
    });

    const { container } = renderScreen();
    // One user-tile, one <video> for the local camera.
    const videos = container.querySelectorAll('video');
    expect(videos.length).toBe(1);
    // Local video must be muted to prevent echo.
    expect(videos[0]).toHaveAttribute('autoplay');
    expect((videos[0] as HTMLVideoElement).muted).toBe(true);
  });

  it('renders a video element for a remote user with camera on', () => {
    useVoiceStore.setState({
      participants: [
        makeParticipant({
          identity: '1:alice',
          userId: '1',
          username: 'alice',
          isLocal: true,
        }),
        makeParticipant({
          identity: '2:bob',
          userId: '2',
          username: 'bob',
          isLocal: false,
          isCameraOn: true,
          videoTrack: makeFakeMediaStreamTrack('video'),
        }),
      ],
    });

    const { container } = renderScreen();
    // Alice (no camera) → avatar tile with no <video>.
    // Bob (camera on) → <video> tile.
    expect(container.querySelectorAll('video').length).toBe(1);
    expect(container.textContent).toMatch(/2 connected/);
  });

  it('renders a StreamTile in place of the user tile when a participant shares with the camera off', () => {
    useVoiceStore.setState({
      participants: [
        makeParticipant({
          identity: '1:alice',
          userId: '1',
          username: 'alice',
          isLocal: true,
        }),
        makeParticipant({
          identity: '2:bob',
          userId: '2',
          username: 'bob',
          isLocal: false,
          isScreenSharing: true,
          screenTrack: makeFakeMediaStreamTrack('video'),
        }),
      ],
    });

    const { container } = renderScreen();
    // Bob's camera is off, so his StreamTile stands for him (avatar
    // placeholder until Watch Stream is tapped): Alice's tile + Bob's stream.
    expect(container.querySelectorAll('[data-context-menu]').length).toBe(2);
    expect(container.textContent).toMatch(/LIVE/);
    expect(container.textContent).toMatch(/is streaming/i);
    expect(container.querySelector('[data-testid="stream-tile-placeholder"]')).toBeInTheDocument();
    expect(container.querySelector('button[aria-label="Watch Stream"]')).toHaveClass('whitespace-nowrap');
    // The placeholder already names the streamer; the normal bottom video
    // caption must not cover its Watch button before subscription starts.
    expect(container.querySelector('[data-testid="stream-tile-caption"]')).toBeNull();
  });

  it('never renders an infinite frame rate reported by the browser', () => {
    useVoiceStore.setState({
      watchingStreams: new Set(['2']),
      participants: [
        makeParticipant({
          identity: '2:bob',
          userId: '2',
          username: 'bob',
          isLocal: false,
          isScreenSharing: true,
          screenTrack: makeFakeMediaStreamTrack('video', { height: 1438, frameRate: Infinity }),
        }),
      ],
    });

    const { container } = renderScreen();

    expect(container.querySelector('[data-testid="stream-quality-badge"]')).toHaveTextContent('1438p');
    expect(container.textContent).not.toMatch(/infinity/i);
  });

  it('auto-focuses the first live screen-share publication on mount', async () => {
    useVoiceStore.setState({
      participants: [
        makeParticipant({
          identity: '1:alice',
          userId: '1',
          username: 'alice',
          isLocal: true,
        }),
        makeParticipant({
          identity: '2:bob',
          userId: '2',
          username: 'bob',
          isLocal: false,
          isScreenSharing: true,
          screenTrack: makeFakeMediaStreamTrack('video'),
        }),
      ],
    });

    renderScreen();

    // Auto-focus runs in a useEffect. Flush.
    await new Promise((r) => setTimeout(r, 0));
    expect(useVoiceStore.getState().focusedParticipantId).toBe('2:bob:stream');
  });

  it('clears focus on unmount so re-entering the screen is a clean slate', async () => {
    useVoiceStore.setState({
      participants: [
        makeParticipant({
          identity: '2:bob',
          userId: '2',
          username: 'bob',
          isLocal: false,
          isScreenSharing: true,
          screenTrack: makeFakeMediaStreamTrack('video'),
        }),
      ],
    });

    const { unmount } = renderScreen();
    await new Promise((r) => setTimeout(r, 0));
    expect(useVoiceStore.getState().focusedParticipantId).toBe('2:bob:stream');

    unmount();
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
  });

  it('renders a screen-share button that calls the canonical handler', async () => {
    const { handleScreenShareAction } = await import('../../utils/voiceActions');
    useVoiceStore.setState({
      participants: [
        makeParticipant({
          identity: '1:alice',
          userId: '1',
          username: 'alice',
          isLocal: true,
        }),
      ],
    });

    const { container } = renderScreen();
    const btn = container.querySelector(
      'button[aria-label="Share screen"], button[aria-label="Stop sharing screen"]',
    ) as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    btn?.click();
    expect(handleScreenShareAction).toHaveBeenCalled();
  });
});

describe('MobileVoiceFullScreen mute and deafen', () => {
  // The same path as the desktop controls, which broadcasts the change
  // (voiceActions.toggleMuteFromControl and its tests in MobileVoiceMiniBar).
  it('mutes and deafens through the shared voice actions', async () => {
    const { toggleMuteFromControl, toggleDeafenFromControl } = await import('../../utils/voiceActions');
    renderScreen();
    screen.getByRole('button', { name: 'Mute' }).click();
    screen.getByRole('button', { name: 'Deafen' }).click();
    expect(toggleMuteFromControl).toHaveBeenCalledTimes(1);
    expect(toggleDeafenFromControl).toHaveBeenCalledTimes(1);
  });
});

describe('MobileVoiceFullScreen DM call title', () => {
  const ORBIT = 'https://orbit.example';

  function inDmCall(members: { id: string; username: string; displayName: string; homeInstance?: string; homeUserId?: string }[], origin: string) {
    // A DM call has no voice channel: the call is the client's activeDmCall.
    useVoiceStore.setState({
      currentVoiceChannelId: null,
      activeDmCall: { dmChannelId: 'dm-1', federatedCallId: null, callOrigin: null, livekit: null },
    });
    useSpaceStore.setState({
      dmChannels: [{ id: 'dm-1', ownerId: null, members } as unknown as DmChannel],
      channelOriginMap: new Map([['dm-1', origin]]),
    });
  }

  it('names the other members of a DM pinned to another instance, not the user', () => {
    // orbit knows the user as o-7; orbit's own Bob has the id the session row has.
    useAuthStore.setState({ myRowIds: new Map([[ORBIT, 'o-7']]) });
    inDmCall([
      { id: 'o-7', username: 'alice@nova.example', displayName: 'Alice', homeInstance: 'nova.example', homeUserId: '1' },
      { id: '1', username: 'bob', displayName: 'Bob' },
    ], ORBIT);
    renderScreen();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.queryByText('Alice')).not.toBeInTheDocument();
  });

  it('names a call by its conversation when the instance that rang it has no copy', () => {
    useVoiceStore.setState({
      currentVoiceChannelId: null,
      activeDmCall: { dmChannelId: null, federatedCallId: 'key-1', callOrigin: ORBIT, livekit: null },
    });
    useSpaceStore.setState({
      dmChannels: [{ id: 'dm-copy', federatedId: 'key-1', ownerId: null, members: [
        { id: '1', username: 'alice', displayName: 'Alice' },
        { id: '2', username: 'bob', displayName: 'Bob' },
      ] } as unknown as DmChannel],
      channelOriginMap: new Map([['dm-copy', '']]),
    });
    renderScreen();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('names the other member of a DM on the page instance', () => {
    inDmCall([
      { id: '1', username: 'alice', displayName: 'Alice' },
      { id: '2', username: 'bob', displayName: 'Bob' },
    ], '');
    renderScreen();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.queryByText('Alice')).not.toBeInTheDocument();
  });
});
