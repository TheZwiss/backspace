import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { MemberWithUser, User } from '@backspace/shared';

// Reached transitively via spaceStore -> chatStore -> useWebSocket -> voiceStore.
vi.mock('../../audio/AudioManager', () => ({
  AudioManager: {
    getInstance: vi.fn().mockReturnValue({ setOutputDevice: vi.fn(), setVolume: vi.fn() }),
  },
}));

import { MemberSidebar } from './MemberSidebar';
import { useSpaceStore, type TaggedSpace } from '../../stores/spaceStore';
import { useAuthStore } from '../../stores/authStore';
import { useUIStore } from '../../stores/uiStore';
import {
  RIGHT_PANEL_DEFAULT_WIDTH,
  RIGHT_PANEL_MAX_WIDTH,
  RIGHT_PANEL_MIN_WIDTH,
} from '../../utils/rightPanelResize';
import { rightPanelMaxFor } from '../../utils/panelBudget';
import { layoutPixels } from '../../platform/interfaceScale';
import { firePointer, dragBorder } from '../../test/pointerDrag';
import { setViewportWidth, resetViewportWidth } from '../../test/viewport';

// The left border of the member list is a drag handle: dragging it left widens
// the panel, dragging right narrows it, double-click restores the default,
// and the arrow keys resize it for keyboard users (Home restores the default).
// Width lives in uiStore; the rendered width and the live maximum come from
// the shared panel budget (utils/panelBudget), so the chat keeps its minimum
// at every window width.

/** The budget maximum the right column gets at the current window width. */
function expectedMax(): number {
  return rightPanelMaxFor(layoutPixels(window.innerWidth), useUIStore.getState().leftPanelWidth);
}

const SPACE_ID = 'space-1';

const SPACE: TaggedSpace = {
  id: SPACE_ID, name: 'Space', icon: null, banner: null, avatarColor: null, ownerId: 'owner',
  inviteCode: null, visibility: 'public', directoryListed: false, description: null, createdAt: 1, _instanceOrigin: '',
};

function user(id: string, name: string): User {
  return {
    id, username: name.toLowerCase(), displayName: name, avatar: null, banner: null, accentColor: null, avatarColor: null,
    bio: null, status: 'online', customStatus: null, isAdmin: false, createdAt: 1, homeInstance: null, homeUserId: null,
    replicatedInstances: [],
  };
}

function member(id: string, name: string): MemberWithUser {
  return { spaceId: SPACE_ID, userId: id, nickname: null, joinedAt: 1, user: user(id, name), roles: [] };
}

function seed(): void {
  useSpaceStore.setState({
    spaces: [SPACE],
    currentSpaceId: SPACE_ID,
    loadingSpaceId: null,
    roles: [],
    members: [member('owner', 'Olga'), member('lead', 'Lena')],
    spacePermissions: new Map(),
  });
}

beforeEach(() => {
  useAuthStore.setState({ user: user('lead', 'Lena') });
  useUIStore.setState({
    isMobile: false,
    memberListOpen: true,
    rightPanelWidth: RIGHT_PANEL_DEFAULT_WIDTH,
    activeModal: null,
    modalData: {},
    userProfilePopout: { user: null, origin: '', anchor: null, placement: 'right', member: null },
  });
  seed();
});

afterEach(() => {
  resetViewportWidth();
});

describe('MemberSidebar: drag-to-resize', () => {
  it('renders the resize handle as a labelled separator carrying the width range', () => {
    // At the 768px+ desktop widths the budget is generous: the range the
    // handle exposes is the full configured one.
    setViewportWidth(2560);
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator', { name: 'Resize member list' });
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-valuemin', String(RIGHT_PANEL_MIN_WIDTH));
    expect(handle).toHaveAttribute('aria-valuemax', String(RIGHT_PANEL_MAX_WIDTH));
    expect(handle).toHaveAttribute('aria-valuenow', String(RIGHT_PANEL_DEFAULT_WIDTH));
  });

  it('applies the stored width to the panel container', () => {
    useUIStore.setState({ rightPanelWidth: 300 });
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    expect(handle.parentElement).toHaveStyle({ width: '300px' });
  });

  it('widens the panel while the border is dragged left, accumulating moves', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 500 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 470 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 440 });
    firePointer(window, 'pointerup', { pointerId: 7 });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 60);
  });

  it('narrows the panel while the border is dragged right', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    dragBorder(500, 540);
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH - 40);
  });

  it('locks the cursor for the drag and releases it on pointerup', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 500 });
    expect(document.body.style.cursor).toBe('col-resize');
    expect(document.body.style.userSelect).toBe('none');
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 460 });
    firePointer(window, 'pointerup', { pointerId: 7 });
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 40);
  });

  it('clamps the drag at the budget maximum and the column minimum', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    dragBorder(500, -4000);
    // The window budget (not the static maximum) caps the column: at the
    // 1024px default jsdom width with the left column saved, 392px is all
    // the window leaves for the right column plus the chat minimum.
    expect(useUIStore.getState().rightPanelWidth).toBe(expectedMax());
    dragBorder(500, 4000);
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_MIN_WIDTH);
  });

  it('shrinks the rendered width to the window budget without rewriting the saved preference', () => {
    useUIStore.setState({ rightPanelWidth: RIGHT_PANEL_MAX_WIDTH });
    // 900 - 312 (left column) - 320 (chat minimum) = 268 < the saved 420.
    setViewportWidth(900);
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    // The saved preference stays in the store...
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_MAX_WIDTH);
    // ...but the panel renders shrunk, with aria-valuenow and the drag bounds
    // following the budget.
    expect(handle.parentElement).toHaveStyle({ width: `${expectedMax()}px` });
    expect(handle).toHaveAttribute('aria-valuenow', String(expectedMax()));
    expect(handle).toHaveAttribute('aria-valuemax', String(expectedMax()));
    // Widening the window restores the saved preference whole.
    setViewportWidth(2560);
    expect(handle.parentElement).toHaveStyle({ width: `${RIGHT_PANEL_MAX_WIDTH}px` });
    expect(handle).toHaveAttribute('aria-valuenow', String(RIGHT_PANEL_MAX_WIDTH));
  });

  it('starts a drag from the rendered width, so the column does not jump', () => {
    useUIStore.setState({ rightPanelWidth: RIGHT_PANEL_MAX_WIDTH });
    setViewportWidth(900);
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    // Rendered at the budget maximum (268px here), not the saved 420: a drag
    // that narrows by 16 lands one step below what is on screen.
    dragBorder(500, 516);
    expect(useUIStore.getState().rightPanelWidth).toBe(expectedMax() - 16);
  });

  it('ends the drag, releases the locks and keeps later drags working when the window blurs mid-drag', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 500 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 460 });
    // Alt-tab mid-drag: no pointerup is coming.
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 40);
    // Moves after the blur must not write widths...
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 100 });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 40);
    // ...and a new drag can start and finish normally.
    dragBorder(500, 460);
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 80);
  });

  it('ends the drag when the component unmounts mid-drag', () => {
    const view = render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 500 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 460 });
    // The panel swaps out (route change, member list toggled off) mid-drag.
    view.unmount();
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
    // Stray pointer events after the unmount must not write widths.
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 100 });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 40);
  });

  it('ignores move events from a pointer that did not start the drag', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 1, clientX: 500 });
    // A second finger sweeping across the panel must not move the border.
    firePointer(window, 'pointermove', { pointerId: 99, clientX: 300 });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
    firePointer(window, 'pointerup', { pointerId: 1 });
    expect(document.body.style.cursor).toBe('');
  });

  it('ignores non-primary-button presses', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    firePointer(handle, 'pointerdown', { pointerId: 7, clientX: 500, button: 2 });
    firePointer(window, 'pointermove', { pointerId: 7, clientX: 300 });
    firePointer(window, 'pointerup', { pointerId: 7 });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
  });

  it('restores the default width on double-click', () => {
    useUIStore.setState({ rightPanelWidth: 333 });
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    fireEvent.dblClick(screen.getByRole('separator'));
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
  });

  it('resizes by keyboard steps, with Shift for a bigger step, clamped at the floor', () => {
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 16);
    fireEvent.keyDown(handle, { key: 'ArrowRight', shiftKey: true });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH + 16 - 64);
    // The panel is mounted: route the direct store write through act so the
    // re-render it triggers is part of this test's act scope.
    act(() => {
      useUIStore.setState({ rightPanelWidth: RIGHT_PANEL_MIN_WIDTH });
    });
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_MIN_WIDTH);
  });

  it('restores the default width from the keyboard with Home', () => {
    useUIStore.setState({ rightPanelWidth: 333 });
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    const handle = screen.getByRole('separator');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(useUIStore.getState().rightPanelWidth).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
    expect(handle).toHaveAttribute('aria-keyshortcuts', expect.stringContaining('Home'));
  });

  it('renders no handle when the member list is toggled off', () => {
    useUIStore.setState({ memberListOpen: false });
    render(<MemoryRouter><MemberSidebar /></MemoryRouter>);
    expect(screen.queryByRole('separator')).toBeNull();
  });
});
