import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// Stub AudioManager to avoid AudioWorkletNode reference error in jsdom.
// Reached transitively via the voice components and stores.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }),
  },
}));
vi.mock('../../hooks/useHubUpdateState', () => ({
  useHubUpdateState: () => ({ state: 'current', version: '1.2.0' }),
}));

import { ChannelSidebar } from './ChannelSidebar';
import { useSpaceStore, type TaggedSpace } from '../../stores/spaceStore';
import { useChatStore } from '../../stores/chatStore';
import { useUIStore } from '../../stores/uiStore';
import {
  LEFT_PANEL_DEFAULT_WIDTH,
  LEFT_PANEL_MAX_WIDTH,
  LEFT_PANEL_MIN_WIDTH,
} from '../../utils/leftPanelResize';
import { leftPanelMaxFor, resolveRightPanelWidth } from '../../utils/panelBudget';
import { layoutPixels } from '../../platform/interfaceScale';
import { firePointer, dragBorder } from '../../test/pointerDrag';
import { setViewportWidth, resetViewportWidth } from '../../test/viewport';

// The right border of the left column (space rail + channel/DM list) is a
// drag handle: dragging it right widens the column, dragging left narrows it,
// double-click restores the default, and the arrow keys resize it for
// keyboard users (Home restores the default). Width lives in uiStore and is
// applied by AppLayout's grid track (desktop) and slide-in wrapper (below the
// desktop breakpoint); the rendered width and the live maximum come from the
// shared panel budget (utils/panelBudget).

/**
 * The budget maximum the left column gets at the current window width —
 * resolved against the width the right column actually renders at (which the
 * budget may have shrunk), the same order hooks/usePanelBudget uses.
 */
function expectedMax(): number {
  const s = useUIStore.getState();
  const shellWidth = layoutPixels(window.innerWidth);
  const effRight = resolveRightPanelWidth(shellWidth, s.leftPanelWidth, s.rightPanelWidth);
  return leftPanelMaxFor(shellWidth, effRight);
}

const SPACE_ID = 'space-1';

const SPACE: TaggedSpace = {
  id: SPACE_ID, name: 'Space', icon: null, banner: null, avatarColor: null, ownerId: 'owner',
  inviteCode: null, visibility: 'public', directoryListed: false, description: null, createdAt: 1, _instanceOrigin: '',
};

function renderSidebar(pathname = '/channels/@me') {
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <ChannelSidebar />
    </MemoryRouter>,
  );
}

function seedHome(): void {
  useSpaceStore.setState({ spaces: [], currentSpaceId: null, channels: [], dmChannels: [] });
  useUIStore.setState({ showDms: true });
}

function seedSpace(): void {
  useSpaceStore.setState({
    spaces: [SPACE],
    currentSpaceId: SPACE_ID,
    loadingSpaceId: null,
    channels: [],
    categories: [],
    dmChannels: [],
    roles: [],
    members: [],
    spacePermissions: new Map(),
  });
  useUIStore.setState({ showDms: false });
}

beforeEach(() => {
  useChatStore.setState({ currentChannelId: null });
  useUIStore.setState({
    isMobile: false,
    leftPanelWidth: LEFT_PANEL_DEFAULT_WIDTH,
    activeModal: null,
    modalData: {},
  });
  seedHome();
});

afterEach(() => {
  resetViewportWidth();
});

describe('ChannelSidebar: drag-to-resize (left column)', () => {
  it('renders the resize handle as a labelled separator carrying the width range', () => {
    // At the 768px+ desktop widths the budget is generous: the range the
    // handle exposes is the full configured one.
    setViewportWidth(2560);
    renderSidebar();
    const handle = screen.getByRole('separator', { name: 'Resize direct messages' });
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-valuemin', String(LEFT_PANEL_MIN_WIDTH));
    expect(handle).toHaveAttribute('aria-valuemax', String(LEFT_PANEL_MAX_WIDTH));
    expect(handle).toHaveAttribute('aria-valuenow', String(LEFT_PANEL_DEFAULT_WIDTH));
  });

  it('labels the handle for the channel list while a space is open', () => {
    seedSpace();
    renderSidebar(`/channels/${SPACE_ID}`);
    const handle = screen.getByRole('separator', { name: 'Resize channel list' });
    expect(handle).toHaveAttribute('aria-valuenow', String(LEFT_PANEL_DEFAULT_WIDTH));
  });

  it('carries the stored width on the separator and follows live changes', () => {
    useUIStore.setState({ leftPanelWidth: 400 });
    renderSidebar();
    const handle = screen.getByRole('separator');
    expect(handle).toHaveAttribute('aria-valuenow', '400');
    act(() => {
      useUIStore.setState({ leftPanelWidth: 260 });
    });
    expect(handle).toHaveAttribute('aria-valuenow', '260');
  });

  it('widens the column while the border is dragged right, accumulating moves', () => {
    renderSidebar();
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 300 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 330 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 360 });
    firePointer(window, 'pointerup', { pointerId: 7 });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 60);
  });

  it('narrows the column while the border is dragged left', () => {
    renderSidebar();
    dragBorder(300, 260);
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH - 40);
  });

  it('resizes the space view through the same handle and store', () => {
    seedSpace();
    renderSidebar(`/channels/${SPACE_ID}`);
    dragBorder(300, 340);
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 40);
  });

  it('locks the cursor for the drag and releases it on pointerup', () => {
    renderSidebar();
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 300 });
    expect(document.body.style.cursor).toBe('col-resize');
    expect(document.body.style.userSelect).toBe('none');
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 340 });
    firePointer(window, 'pointerup', { pointerId: 7 });
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 40);
  });

  it('clamps the drag at the budget maximum and the column minimum', () => {
    renderSidebar();
    dragBorder(300, 8000);
    // The window budget (not the static maximum) caps the column: at the
    // 1024px default jsdom width the left column gets 464px next to the
    // right column and the chat minimum.
    expect(useUIStore.getState().leftPanelWidth).toBe(expectedMax());
    dragBorder(300, -8000);
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_MIN_WIDTH);
  });

  it('ignores move events from a pointer that did not start the drag', () => {
    renderSidebar();
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 1, clientX: 300 });
    // A second finger sweeping across the column must not move the border.
    firePointer(window, 'pointermove', { pointerId: 99, clientX: 600 });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH);
    firePointer(window, 'pointerup', { pointerId: 1 });
    expect(document.body.style.cursor).toBe('');
  });

  it('ignores non-primary-button presses', () => {
    renderSidebar();
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 300, button: 2 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 700 });
    firePointer(window, 'pointerup', { pointerId: 7 });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH);
  });

  it('restores the default width on double-click', () => {
    useUIStore.setState({ leftPanelWidth: 444 });
    renderSidebar();
    fireEvent.dblClick(screen.getByRole('separator'));
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH);
  });

  it('resizes by keyboard steps, with Shift for a bigger step, clamped at the floor', () => {
    renderSidebar();
    const handle = screen.getByRole('separator');
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 16);
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 16 - 64);
    // The sidebar is mounted: route the direct store write through act so the
    // re-render it triggers is part of this test's act scope.
    act(() => {
      useUIStore.setState({ leftPanelWidth: LEFT_PANEL_MIN_WIDTH });
    });
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_MIN_WIDTH);
  });

  it('restores the default width from the keyboard with Home', () => {
    useUIStore.setState({ leftPanelWidth: 444 });
    renderSidebar();
    const handle = screen.getByRole('separator');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH);
    expect(handle).toHaveAttribute('aria-keyshortcuts', expect.stringContaining('Home'));
  });

  it('shrinks the rendered width to the window budget without rewriting the saved preference', () => {
    useUIStore.setState({ leftPanelWidth: LEFT_PANEL_MAX_WIDTH });
    // The budget resolves right-first: with the left column saved at 492 the
    // right column shrinks to its minimum (900 - 492 - 320 < 180), and the
    // left column then gets 900 - 180 - 320 = 400 < the saved 492.
    setViewportWidth(900);
    renderSidebar();
    const handle = screen.getByRole('separator');
    // The saved preference stays in the store...
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_MAX_WIDTH);
    // ...but the panel renders shrunk, with aria-valuenow and the drag bounds
    // following the budget.
    expect(handle).toHaveAttribute('aria-valuenow', String(expectedMax()));
    expect(handle).toHaveAttribute('aria-valuemax', String(expectedMax()));
    // Widening the window restores the saved preference whole.
    setViewportWidth(2560);
    expect(handle).toHaveAttribute('aria-valuenow', String(LEFT_PANEL_MAX_WIDTH));
  });

  it('ends the drag, releases the locks and keeps later drags working when the window blurs mid-drag', () => {
    renderSidebar();
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 300 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 340 });
    // Alt-tab mid-drag: no pointerup is coming.
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 40);
    // Moves after the blur must not write widths...
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 900 });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 40);
    // ...and a new drag can start and finish normally.
    dragBorder(300, 340);
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 80);
  });

  it('ends the drag when the component unmounts mid-drag', () => {
    const view = renderSidebar();
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 300 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 340 });
    // The view swaps out (route change, view toggled) mid-drag.
    view.unmount();
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    // Stray pointer events after the unmount must not write widths.
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 900 });
    expect(useUIStore.getState().leftPanelWidth).toBe(LEFT_PANEL_DEFAULT_WIDTH + 40);
  });
});
