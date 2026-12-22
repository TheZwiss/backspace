import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VoiceGrid } from './VoiceGrid';
import { VoiceLayoutButton } from './VoiceLayoutButton';
import { useVoiceStore } from '../../stores/voiceStore';
import { useContextMenuStore } from '../../stores/contextMenuStore';
import { EMPTY_ARRANGEMENT } from '../../utils/tileArrangement';

vi.mock('../../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => ({ playSound: vi.fn() }) },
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
    voiceLayout: 'grid',
    tileArrangement: EMPTY_ARRANGEMENT,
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

const NAMES = ['ada', 'bob', 'cat', 'dan', 'eve'];
const everyone = NAMES.map((name, index) => participant(name, index === 0));

/** The participants shown inside `root`, in document order. */
function shownIn(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('span'))
    .map((el) => el.textContent ?? '')
    .filter((text) => NAMES.includes(text));
}

function wrapperOf(name: string): HTMLElement {
  const wrapper = screen.getByText(name, { selector: 'span.truncate' }).closest<HTMLElement>('[draggable="true"]');
  if (!wrapper) throw new Error(`${name} has no draggable tile`);
  return wrapper;
}

function dragTo(source: HTMLElement, target: HTMLElement) {
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
  fireEvent.dragStart(source, { dataTransfer });
  // Chromium refuses a drop that follows an unaccepted dragenter.
  const enter = createEvent.dragEnter(target, { dataTransfer });
  fireEvent(target, enter);
  expect(enter.defaultPrevented).toBe(true);
  const over = createEvent.dragOver(target, { dataTransfer });
  fireEvent(target, over);
  expect(over.defaultPrevented).toBe(true);
  fireEvent.drop(target, { dataTransfer });
}

describe('VoiceGrid tile arrangement', () => {
  beforeEach(() => {
    useVoiceStore.setState({ focusedParticipantId: null });
    useContextMenuStore.getState().close();
  });

  it('swaps two tiles of the grid', () => {
    const { container } = render(<VoiceGrid participants={everyone} arrangeable />);
    dragTo(wrapperOf('eve'), wrapperOf('ada'));
    expect(shownIn(container)).toEqual(['eve', 'bob', 'cat', 'dan', 'ada']);
  });

  it('ignores a drag that is not a tile', () => {
    render(<VoiceGrid participants={everyone} arrangeable />);
    const over = createEvent.dragOver(wrapperOf('ada'));
    fireEvent(wrapperOf('ada'), over);
    expect(over.defaultPrevented).toBe(false);
  });

  it('keeps the plain grid and fixed tiles where the layout cannot be chosen', () => {
    useVoiceStore.setState({ voiceLayout: 'stage' });
    const { container } = render(<VoiceGrid participants={everyone} />);
    expect(screen.queryByTestId('voice-stage')).not.toBeInTheDocument();
    expect(container.querySelector('[draggable="true"]')).toBeNull();
  });

  it('hands the large view to a tile dropped on the focused one', () => {
    useVoiceStore.setState({ focusedParticipantId: 'ada' });
    render(<VoiceGrid participants={everyone} arrangeable />);
    dragTo(wrapperOf('cat'), wrapperOf('ada'));
    expect(useVoiceStore.getState().focusedParticipantId).toBe('cat');
    expect(shownIn(screen.getByTestId('members-strip'))).toEqual(['bob', 'ada', 'dan', 'eve']);
  });

  it('moves tiles between the stage and the strip', () => {
    useVoiceStore.setState({ voiceLayout: 'stage' });
    render(<VoiceGrid participants={everyone} arrangeable />);
    expect(shownIn(screen.getByTestId('voice-stage'))).toEqual(['ada', 'bob', 'cat']);

    dragTo(wrapperOf('eve'), screen.getByTestId('voice-stage'));
    expect(shownIn(screen.getByTestId('voice-stage'))).toEqual(['ada', 'bob', 'cat', 'eve']);

    dragTo(wrapperOf('ada'), screen.getByTestId('members-strip'));
    expect(shownIn(screen.getByTestId('voice-stage'))).toEqual(['bob', 'cat', 'eve']);
    expect(shownIn(screen.getByTestId('members-strip'))).toEqual(['dan', 'ada']);

    dragTo(wrapperOf('dan'), wrapperOf('cat'));
    expect(shownIn(screen.getByTestId('voice-stage'))).toEqual(['bob', 'dan', 'eve']);
    expect(shownIn(screen.getByTestId('members-strip'))).toEqual(['cat', 'ada']);
  });

  it("offers the same move in the menu of every tile, the user's own included", () => {
    useVoiceStore.setState({ voiceLayout: 'stage' });
    render(<VoiceGrid participants={everyone} arrangeable />);
    fireEvent.contextMenu(screen.getByText('ada', { selector: 'span.truncate' }));

    const item = useContextMenuStore.getState().menu?.items[0];
    if (item?.type !== 'action') throw new Error('no stage item');
    expect(item.label).toBe('Move to the strip');
    React.act(() => item.onClick());
    expect(shownIn(screen.getByTestId('voice-stage'))).toEqual(['bob', 'cat']);
  });

  it('stays on the stage when a share is watched from it', () => {
    useVoiceStore.setState({ voiceLayout: 'stage', watchingStreams: new Set() });
    render(<VoiceGrid participants={[...everyone, { ...participant('fay', false), isScreenSharing: true }]} arrangeable />);
    fireEvent.click(within(screen.getByTestId('voice-stage')).getByRole('button', { name: 'Watch Stream' }));
    expect(useVoiceStore.getState().watchingStreams.has('fay')).toBe(true);
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
  });

  it('says how to fill a stage the user emptied', () => {
    useVoiceStore.setState({ voiceLayout: 'stage', tileArrangement: { tileOrder: [], stagedTiles: [] } });
    render(<VoiceGrid participants={everyone} arrangeable />);
    expect(within(screen.getByTestId('voice-stage')).getByText(/drag a tile here/i)).toBeInTheDocument();
  });

  it('shows the strip on the right, and hides it from fullscreen until asked', () => {
    useVoiceStore.setState({ voiceLayout: 'stage-side' });
    const { rerender } = render(<VoiceGrid participants={everyone} arrangeable />);
    expect(screen.getByTestId('members-strip').className).toContain('flex-col');

    rerender(<VoiceGrid participants={everyone} arrangeable fullscreen />);
    expect(screen.queryByTestId('members-strip')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /show members/i }));
    expect(screen.getByTestId('members-strip')).toBeInTheDocument();
  });
});

describe('VoiceLayoutButton', () => {
  it('switches layout and leaves the focused view, which would hide the change', async () => {
    render(<VoiceLayoutButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Call layout' }));
    expect(screen.getByRole('menuitemradio', { name: 'Grid' })).toBeChecked();

    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Stage' }));
    expect(useVoiceStore.getState().voiceLayout).toBe('stage');
    expect(useVoiceStore.getState().focusedParticipantId).toBeNull();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the button', async () => {
    render(<VoiceLayoutButton />);
    const button = screen.getByRole('button', { name: 'Call layout' });
    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});
