import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FOCUSED_STREAM_CLICK_DELAY_MS, VoiceGrid } from './VoiceGrid';
import { useVoiceStore } from '../../stores/voiceStore';
import { useUIStore } from '../../stores/uiStore';
import { toggleStreamFullscreen } from '../../utils/voiceActions';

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

    // The corner actions (Grid button) clear the h-12 fullscreen voice header overlay and use focus-within reveal
    const gridBtn = screen.getByRole('button', { name: /grid/i });
    const cornerActions = screen.getByTestId('focused-tile-actions');
    expect(cornerActions).toContainElement(gridBtn);
    expect(cornerActions.className).toContain('top-14');
    expect(cornerActions.className).toContain('z-30');
    expect(cornerActions.className).toContain('focus-within:opacity-100');
    expect(cornerActions).toHaveAttribute('data-voice-chrome');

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

describe('VoiceGrid per-stream fullscreen', () => {
  const enterLabel = /^fullscreen$/i;
  const exitLabel = /exit fullscreen/i;

  beforeEach(() => {
    useVoiceStore.setState({ focusedParticipantId: null, watchingStreams: new Set(['bob']) });
    useUIStore.setState({ voiceFullscreen: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function gridCell(name: RegExp) {
    // The cell is the clickable wrapper around the tile that carries the button.
    return screen.getByRole('button', { name }).parentElement as HTMLElement;
  }

  it('offers the corner button only on a watched remote stream, and only when enabled', () => {
    const { rerender } = render(
      <VoiceGrid participants={[streamer('ada', true), streamer('bob', false), streamer('cy', false)]} streamFullscreen />,
    );
    // bob is watched and remote; ada is our own stream; cy is not watched yet.
    expect(screen.getAllByRole('button', { name: enterLabel })).toHaveLength(1);
    // The watched stream's badges clear the button; the other streams' keep the corner.
    expect(within(gridCell(enterLabel)).getByTestId('stream-tile-status').className).toContain('right-10');
    const statuses = screen.getAllByTestId('stream-tile-status');
    expect(statuses).toHaveLength(3);
    expect(statuses.filter((el) => el.className.includes('right-2'))).toHaveLength(2);

    // Mobile renders VoiceGrid without the option: no button at all.
    rerender(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false), streamer('cy', false)]} />);
    expect(screen.queryByRole('button', { name: enterLabel })).not.toBeInTheDocument();
  });

  it('hides the button once the stream video has ended', () => {
    const bob = streamer('bob', false);
    bob.screenTrack.readyState = 'ended';
    render(<VoiceGrid participants={[bob]} streamFullscreen />);
    expect(screen.queryByRole('button', { name: enterLabel })).not.toBeInTheDocument();
  });

  it('focuses the stream and enters fullscreen from the grid button', () => {
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    fireEvent.click(screen.getByRole('button', { name: enterLabel }), { detail: 1 });

    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(useUIStore.getState().voiceFullscreen).toBe(true);
  });

  it('enters fullscreen on a double-click in the grid', () => {
    const { rerender } = render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    // First click: the existing single-click focus, immediately.
    fireEvent.click(gridCell(enterLabel), { detail: 1 });
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(useUIStore.getState().voiceFullscreen).toBe(false);

    // Second click lands on the focused view the first one opened.
    fireEvent.click(screen.getByTestId('focused-tile-container'), { detail: 2 });
    expect(useUIStore.getState().voiceFullscreen).toBe(true);
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');

    rerender(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen fullscreen />);
    expect(screen.getByRole('button', { name: exitLabel })).toBeInTheDocument();
  });

  it('leaves fullscreen on a double-click and keeps the stream focused, without returning to the grid', () => {
    vi.useFakeTimers();
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    useUIStore.setState({ voiceFullscreen: true });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen fullscreen />);

    const focused = screen.getByTestId('focused-tile-container');
    fireEvent.click(focused, { detail: 1 });
    fireEvent.click(focused, { detail: 2 });
    act(() => { vi.advanceTimersByTime(FOCUSED_STREAM_CLICK_DELAY_MS * 2); });

    expect(useUIStore.getState().voiceFullscreen).toBe(false);
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
  });

  it('returns to the grid after the double-click window on a single click', () => {
    vi.useFakeTimers();
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    fireEvent.click(screen.getByTestId('focused-tile-container'), { detail: 1 });
    act(() => { vi.advanceTimersByTime(FOCUSED_STREAM_CLICK_DELAY_MS - 1); });
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');

    act(() => { vi.advanceTimersByTime(1); });
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
    expect(useUIStore.getState().voiceFullscreen).toBe(false);
  });

  it('drops a pending return to the grid when the focus changes first', () => {
    vi.useFakeTimers();
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    fireEvent.click(screen.getByTestId('focused-tile-container'), { detail: 1 });
    act(() => { useVoiceStore.getState().setFocusedParticipant('ada'); });
    act(() => { vi.advanceTimersByTime(FOCUSED_STREAM_CLICK_DELAY_MS * 2); });

    expect(useVoiceStore.getState().focusedParticipantId).toBe('ada');
  });

  it('does not toggle back when a button press is followed by a second click on the tile', () => {
    vi.useFakeTimers();
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    fireEvent.click(screen.getByRole('button', { name: enterLabel }), { detail: 1 });
    expect(useUIStore.getState().voiceFullscreen).toBe(true);

    fireEvent.click(screen.getByTestId('focused-tile-container'), { detail: 2 });
    act(() => { vi.advanceTimersByTime(FOCUSED_STREAM_CLICK_DELAY_MS * 2); });

    expect(useUIStore.getState().voiceFullscreen).toBe(true);
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
  });

  it('ignores the second click of a double-click on the button itself', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    const button = screen.getByRole('button', { name: enterLabel });
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 2 });

    expect(useUIStore.getState().voiceFullscreen).toBe(true);
  });

  it('places the focused-view button beside Grid and clears the status badges from both', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    const actions = screen.getByTestId('focused-tile-actions');
    expect(within(actions).getByRole('button', { name: enterLabel })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: /grid/i })).toBeInTheDocument();
    const focused = screen.getByTestId('focused-tile-container');
    expect(within(focused).getAllByTestId('stream-tile-status')[0].className).toContain('right-36');
  });

  it('keeps the immediate return to the grid for tiles that cannot go fullscreen', () => {
    useVoiceStore.setState({ focusedParticipantId: 'ada:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} streamFullscreen />);

    expect(within(screen.getByTestId('focused-tile-actions')).queryByRole('button', { name: enterLabel })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('focused-tile-container'), { detail: 1 });
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
  });

  it('keeps the immediate return to the grid when the option is off', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    render(<VoiceGrid participants={[streamer('ada', true), streamer('bob', false)]} />);

    fireEvent.click(screen.getByTestId('focused-tile-container'), { detail: 2 });
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
    expect(useUIStore.getState().voiceFullscreen).toBe(false);
  });
});

describe('toggleStreamFullscreen', () => {
  beforeEach(() => {
    useVoiceStore.setState({ focusedParticipantId: null });
    useUIStore.setState({ voiceFullscreen: false });
  });

  it('focuses the tile and enters fullscreen', () => {
    toggleStreamFullscreen('bob:stream');
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(useUIStore.getState().voiceFullscreen).toBe(true);
  });

  it('moves the fullscreen view to another stream instead of leaving it', () => {
    useVoiceStore.setState({ focusedParticipantId: 'ada:stream' });
    useUIStore.setState({ voiceFullscreen: true });
    toggleStreamFullscreen('bob:stream');
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(useUIStore.getState().voiceFullscreen).toBe(true);
  });

  it('leaves fullscreen on the fullscreen stream and keeps it focused', () => {
    useVoiceStore.setState({ focusedParticipantId: 'bob:stream' });
    useUIStore.setState({ voiceFullscreen: true });
    toggleStreamFullscreen('bob:stream');
    expect(useVoiceStore.getState().focusedParticipantId).toBe('bob:stream');
    expect(useUIStore.getState().voiceFullscreen).toBe(false);
  });
});
