import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VoiceGrid } from './VoiceGrid';
import { useVoiceStore } from '../../stores/voiceStore';
import { useContextMenuStore } from '../../stores/contextMenuStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { deriveGridTiles, findFocusedTile } from '../../hooks/useLiveKit';

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({}) },
}));

vi.mock('../../hooks/useLiveKit', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    getActiveRoom: () => null,
    setCameraSubscription: vi.fn(),
    setStreamSubscription: vi.fn(),
  };
});

function participant(identity: string, isLocal: boolean) {
  return {
    identity,
    userId: identity,
    username: identity,
    homeUserId: null,
    isMuted: false,
    isDeafened: false,
    isCameraOn: false,
    isScreenSharing: false,
    isLocal,
    audioTrack: null,
    videoTrack: null,
    screenTrack: null,
    screenAudioTrack: null,
    lkVideoTrack: null,
    lkScreenTrack: null,
    cachedUser: null,
  } as any;
}

beforeEach(() => {
  useVoiceStore.setState({
    focusedParticipantId: 'ada',
    currentVoiceChannelId: 'voice-1',
    isDeafened: false,
    speakingParticipantIds: new Set(),
    spaceMutedUserIds: new Set(),
    spaceDeafenedUserIds: new Set(),
    permissionMutedUserIds: new Set(),
    unwatchedCameras: new Set(),
    participantMutes: new Map(),
  });
});

describe('VoiceGrid participant strip', () => {
  it('can show the participant strip again after hiding it', async () => {
    render(<VoiceGrid participants={[participant('ada', true), participant('bob', false)]} />);

    await userEvent.click(screen.getByText(/hide members/i));
    expect(screen.getByText(/show members/i)).toBeInTheDocument();

    await userEvent.click(screen.getByText(/show members/i));
    expect(screen.getByText(/hide members/i)).toBeInTheDocument();
  });

  it('uses edge-to-edge layout and floats the members toggle cleanly above the control bar in fullscreen', async () => {
    const { rerender } = render(
      <VoiceGrid
        participants={[participant('ada', true), participant('bob', false)]}
        fullscreen
        chromeRevealed={false}
      />,
    );

    const focusedContainer = screen.getByTestId('focused-tile-container');
    expect(focusedContainer.className).toContain('p-0');
    expect(focusedContainer.className).not.toContain('p-2');
    expect(focusedContainer).not.toHaveAttribute('title');

    // Grid button clears the h-12 fullscreen voice header overlay and uses focus-within reveal
    const gridBtn = screen.getByRole('button', { name: /grid/i });
    expect(gridBtn.className).toContain('top-14');
    expect(gridBtn.className).toContain('z-30');
    expect(gridBtn.className).toContain('focus-within:opacity-100');

    // Entering fullscreen defaults the member strip to hidden and auto-hides the toggle when chrome is idle
    const overlay = screen.getByTestId('fullscreen-members-overlay');
    expect(overlay.className).toContain('bottom-24');
    expect(overlay.className).toContain('opacity-0');
    expect(overlay.className).toContain('focus-within:opacity-100');
    expect(overlay.className).toContain('focus-within:pointer-events-auto');
    expect(screen.getByText(/show members/i)).toBeInTheDocument();

    // Pointer movement reveals the floating toggle
    rerender(
      <VoiceGrid
        participants={[participant('ada', true), participant('bob', false)]}
        fullscreen
        chromeRevealed
      />,
    );
    expect(screen.getByTestId('fullscreen-members-overlay').className).toContain('opacity-100');

    // Expanding the strip moves it into normal flex flow above the floating
    // VoiceControlBar band (`mb-24`) and preserves focus on the toggle button
    const toggleBtn = screen.getByRole('button', { name: /show members/i });
    toggleBtn.focus();
    expect(document.activeElement).toBe(toggleBtn);

    await userEvent.click(toggleBtn);
    expect(screen.getByText(/hide members/i)).toBeInTheDocument();
    expect(screen.queryByTestId('fullscreen-members-overlay')).not.toBeInTheDocument();
    expect(screen.getByTestId('members-toggle-bar')).toBeInTheDocument();
    const strip = screen.getByTestId('members-strip');
    expect(strip).toBeInTheDocument();
    expect(strip.className).toContain('mb-24');
    expect(document.activeElement).toBe(toggleBtn);

    // Collapsing again restores the floating pill above VoiceControlBar while keeping focus
    await userEvent.click(toggleBtn);
    expect(screen.getByText(/show members/i)).toBeInTheDocument();
    expect(screen.getByTestId('fullscreen-members-overlay')).toBeInTheDocument();
    expect(screen.queryByTestId('members-strip')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(toggleBtn);
  });
});

function streamer(identity: string, isLocal: boolean) {
  return {
    ...participant(identity, isLocal),
    isScreenSharing: true,
    screenTrack: {
      readyState: 'live',
      getSettings: () => ({ height: 1080, frameRate: 60 }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
    lkScreenTrack: { attach: vi.fn(), detach: vi.fn() },
  };
}

function liveTrack() {
  return {
    readyState: 'live',
    getSettings: () => ({ height: 720, frameRate: 30 }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

function withCamera<T extends ReturnType<typeof participant>>(p: T): T {
  return { ...p, isCameraOn: true, videoTrack: liveTrack(), lkVideoTrack: { attach: vi.fn(), detach: vi.fn() } };
}

describe('deriveGridTiles', () => {
  it('gives a participant who is not sharing their own tile only', () => {
    const tiles = deriveGridTiles([participant('ada', false)]);
    expect(tiles.map((t) => t.key)).toEqual(['ada']);
  });

  it('merges a sharer with the camera off into their stream tile', () => {
    const tiles = deriveGridTiles([participant('ada', true), streamer('bob', false)]);
    expect(tiles.map((t) => t.key)).toEqual(['ada', 'bob:stream']);
    const stream = tiles[1];
    expect(stream.kind === 'stream' && stream.representsParticipant).toBe(true);
  });

  it('keeps a camera tile beside the stream tile when the camera is on', () => {
    const tiles = deriveGridTiles([withCamera(streamer('bob', false))]);
    expect(tiles.map((t) => t.key)).toEqual(['bob', 'bob:stream']);
    const stream = tiles[1];
    expect(stream.kind === 'stream' && stream.representsParticipant).toBe(false);
  });

  it('keeps two tiles for a camera that is on but not received (unwatched or subscribing)', () => {
    const bob = { ...streamer('bob', false), isCameraOn: true };
    const tiles = deriveGridTiles([bob]);
    expect(tiles.map((t) => t.key)).toEqual(['bob', 'bob:stream']);
    expect(tiles[0].kind === 'user' && tiles[0].videoTrack).toBeNull();
  });
});

describe('findFocusedTile', () => {
  const tiles = deriveGridTiles([participant('ada', true), streamer('bob', false), withCamera(streamer('cy', false))]);

  it('finds a tile by its key', () => {
    expect(findFocusedTile(tiles, 'ada')?.key).toBe('ada');
    expect(findFocusedTile(tiles, 'cy')?.key).toBe('cy');
    expect(findFocusedTile(tiles, 'cy:stream')?.key).toBe('cy:stream');
  });

  it("resolves a participant's key to the stream tile standing for them", () => {
    expect(findFocusedTile(tiles, 'bob')?.key).toBe('bob:stream');
  });

  it('finds nothing for no focus or an unknown key', () => {
    expect(findFocusedTile(tiles, null)).toBeNull();
    expect(findFocusedTile(tiles, 'dee')).toBeNull();
    expect(findFocusedTile(tiles, 'dee:stream')).toBeNull();
  });
});

describe('VoiceGrid merged sharer tile', () => {
  beforeEach(() => {
    useVoiceStore.setState({
      focusedParticipantId: null,
      watchingStreams: new Set(),
      participants: [],
    });
    useContextMenuStore.setState({ menu: null });
  });

  function tileCount(container: HTMLElement) {
    return container.querySelectorAll('[data-context-menu]').length;
  }

  it('shows one tile for a sharer with the camera off, two with it on', () => {
    const { container, rerender } = render(<VoiceGrid participants={[participant('ada', true), streamer('bob', false)]} />);
    expect(tileCount(container)).toBe(2);

    rerender(<VoiceGrid participants={[participant('ada', true), withCamera(streamer('bob', false))]} />);
    expect(tileCount(container)).toBe(3);
  });

  it('rings the merged tile while its sharer speaks, but not a stream beside a camera tile', () => {
    useVoiceStore.setState({ speakingParticipantIds: new Set(['bob', 'cy']), watchingStreams: new Set(['bob', 'cy']) });
    const { container } = render(<VoiceGrid participants={[streamer('bob', false), withCamera(streamer('cy', false))]} />);

    const streamTiles = Array.from(container.querySelectorAll('[data-context-menu]'))
      .filter((el) => el.querySelector('[data-testid="stream-tile-caption"]'));
    expect(streamTiles).toHaveLength(2);
    const [bobStream, cyStream] = streamTiles;
    expect(bobStream.className).toContain('ring-status-online');
    expect(cyStream.className).not.toContain('ring-status-online');
  });

  it('rings the avatar of a merged placeholder while its sharer speaks', () => {
    useVoiceStore.setState({ speakingParticipantIds: new Set(['bob']) });
    render(<VoiceGrid participants={[streamer('bob', false)]} />);
    expect(screen.getByTestId('stream-tile-placeholder')).toBeInTheDocument();
    expect(screen.getByTestId('stream-tile-speaking-ring')).toBeInTheDocument();
  });

  it('shows the voice badges in the status row of the placeholder, and in the caption over the video', () => {
    const bob = { ...streamer('bob', false), isMuted: true, isDeafened: true };
    const { rerender } = render(<VoiceGrid participants={[bob]} />);

    const statusBadges = screen.getByTestId('stream-tile-voice-badges');
    expect(within(statusBadges).getByTestId('voice-badge-muted')).toBeInTheDocument();
    expect(within(statusBadges).getByTestId('voice-badge-deafened')).toBeInTheDocument();
    expect(screen.queryByTestId('stream-tile-caption')).not.toBeInTheDocument();

    act(() => { useVoiceStore.setState({ watchingStreams: new Set(['bob']) }); });
    rerender(<VoiceGrid participants={[bob]} />);
    expect(screen.queryByTestId('stream-tile-voice-badges')).not.toBeInTheDocument();
    const captionBadges = screen.getByTestId('stream-tile-caption-badges');
    expect(within(captionBadges).getByTestId('voice-badge-muted')).toBeInTheDocument();
    expect(within(captionBadges).getByTestId('voice-badge-deafened')).toBeInTheDocument();
  });

  it('shows space-enforced badges in amber and the locally-muted badge', () => {
    useVoiceStore.setState({
      currentVoiceChannelId: 'voice-1',
      spaceMutedUserIds: new Set(['space-1:bob']),
      participantMutes: new Map([['bob', true]]),
    });
    const spaceMap = new Map([['voice-1', 'space-1']]);
    const prevMap = useSpaceStore.getState().channelToSpaceMap;
    useSpaceStore.setState({ channelToSpaceMap: spaceMap });
    try {
      render(<VoiceGrid participants={[streamer('bob', false)]} />);
      const badges = screen.getByTestId('stream-tile-voice-badges');
      expect(within(badges).getByTestId('voice-badge-muted').className).toContain('bg-accent-amber');
      expect(within(badges).getByTestId('voice-badge-locally-muted')).toBeInTheDocument();
    } finally {
      useSpaceStore.setState({ channelToSpaceMap: prevMap });
    }
  });

  it('puts no voice badges on a stream beside a camera tile', () => {
    const bob = { ...withCamera(streamer('bob', false)), isMuted: true };
    render(<VoiceGrid participants={[bob]} />);
    expect(screen.queryByTestId('stream-tile-voice-badges')).not.toBeInTheDocument();
    // The camera tile keeps them.
    expect(screen.getByTestId('voice-badge-muted')).toBeInTheDocument();
  });

  it("opens the participant's menu above the stream items on a remote merged tile", () => {
    render(<VoiceGrid participants={[streamer('bob', false)]} />);
    fireEvent.contextMenu(screen.getByTestId('stream-tile-placeholder'));

    const keys = useContextMenuStore.getState().menu?.items.map((i) => i.key) ?? [];
    expect(keys).toEqual([
      'mute-user', 'vol-sep', 'volume',
      'participant-end-sep',
      'watch-stream', 'watch-sep', 'mute-stream', 'stream-vol-sep', 'stream-volume', 'attenuation-sep', 'stream-attenuation',
    ]);
  });

  it('keeps the stream items only on a stream beside a camera tile', () => {
    const { container } = render(<VoiceGrid participants={[withCamera(streamer('bob', false))]} />);
    fireEvent.contextMenu(container.querySelector('[data-testid="stream-tile-placeholder"]') as HTMLElement);

    const keys = useContextMenuStore.getState().menu?.items.map((i) => i.key) ?? [];
    expect(keys).not.toContain('mute-user');
    expect(keys[0]).toBe('watch-stream');
  });

  it('keeps the own-stream items only on our own merged tile', () => {
    useVoiceStore.setState({ watchingStreams: new Set(['ada']) });
    render(<VoiceGrid participants={[streamer('ada', true)]} />);
    fireEvent.contextMenu(screen.getByTestId('stream-tile-caption'));

    const keys = useContextMenuStore.getState().menu?.items.map((i) => i.key) ?? [];
    expect(keys).toEqual(['stop-streaming', 'change-stream', 'quality-sep', 'stream-quality']);
  });

  it('leaves the participant items out of a merged tile outside a voice channel (DM call)', () => {
    useVoiceStore.setState({ currentVoiceChannelId: null });
    render(<VoiceGrid participants={[streamer('bob', false)]} />);
    fireEvent.contextMenu(screen.getByTestId('stream-tile-placeholder'));

    const keys = useContextMenuStore.getState().menu?.items.map((i) => i.key) ?? [];
    expect(keys).not.toContain('mute-user');
    expect(keys[0]).toBe('watch-stream');
  });

  it('moves the focus to the stream tile when the focused participant starts sharing with the camera off', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob', watchingStreams: new Set(['bob']) });
    const { rerender } = render(<VoiceGrid participants={[participant('ada', true), participant('bob', false)]} />);
    expect(screen.getByTestId('focused-tile-container')).toBeInTheDocument();

    rerender(<VoiceGrid participants={[participant('ada', true), streamer('bob', false)]} />);
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(within(screen.getByTestId('focused-tile-container')).getByTestId('stream-tile-caption')).toBeInTheDocument();
  });

  it('keeps a merged stream focused while it is not watched, showing its placeholder', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    const bob = { ...streamer('bob', false), screenTrack: null, lkScreenTrack: null };
    render(<VoiceGrid participants={[participant('ada', true), bob]} />);

    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(within(screen.getByTestId('focused-tile-container')).getByTestId('stream-tile-placeholder')).toBeInTheDocument();
  });

  it('still drops the focus on a stream beside a camera tile when its video is not live', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    const bob = { ...withCamera(streamer('bob', false)), screenTrack: null, lkScreenTrack: null };
    render(<VoiceGrid participants={[participant('ada', true), bob]} />);

    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
  });

  it('drops the focus when the focused merged share ends', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream', watchingStreams: new Set(['bob']) });
    const { rerender } = render(<VoiceGrid participants={[participant('ada', true), streamer('bob', false)]} />);
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');

    rerender(<VoiceGrid participants={[participant('ada', true), participant('bob', false)]} />);
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
  });
});
