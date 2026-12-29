import { useCallback, useEffect, useRef, useState } from 'react';
import { useUIStore } from '../stores/uiStore';
import { layoutPixels } from '../platform/interfaceScale';
import { usePanelBudget } from './usePanelBudget';
import {
  RIGHT_PANEL_DEFAULT_WIDTH,
  RIGHT_PANEL_KEYBOARD_STEP,
  RIGHT_PANEL_MIN_WIDTH,
} from '../utils/rightPanelResize';

/** One live drag: its pointer, its start state, and every listener it owns. */
interface ActiveDrag {
  pointerId: number;
  startWidth: number;
  startX: number;
  /** The budget maximum captured when the drag started (the window can change mid-drag). */
  max: number;
  element: HTMLElement;
  move: (ev: PointerEvent) => void;
  finish: (ev: PointerEvent) => void;
  blur: () => void;
  lostCapture: () => void;
}

/**
 * Drag-to-resize for the app-shell right column: the space member list, the
 * group-DM roster, and the friends activity list all share one persisted
 * width (uiStore.rightPanelWidth), so the gesture feels identical wherever
 * the column is on screen.
 *
 * The handle sits on the column's left border: dragging left widens it,
 * dragging right narrows it. The width itself lives in uiStore, so the
 * gesture only computes a delta — startWidth + (startX − currentX).
 *
 * Width budget (hooks/usePanelBudget, utils/panelBudget): the rendered width
 * and the maximum come from the shared budget of both columns, so the chat
 * keeps its minimum at every window width. A saved preference wider than the
 * window renders shrunk and is kept for wider windows; the drag starts from
 * the rendered width, and drag steps and keyboard steps clamp to the live
 * maximum, never the static one.
 *
 * Interface scale: the app zooms `document.documentElement` with CSS zoom, so
 * DOM pointers report visual pixels while the panel width is layout pixels.
 * Both coordinates go through layoutPixels() before subtraction, exactly like
 * the PictureInPicture drag (see platform/interfaceScale).
 *
 * Event plumbing: pointerdown takes pointer capture on the handle where the
 * API exists (real browsers) so the drag keeps flowing over iframes, and also
 * hangs move/up listeners on window. The window path is what jsdom tests drive
 * (jsdom has no setPointerCapture). Both paths carry the same pointerId, and
 * the move handler ignores non-matching pointers, so a stray second finger or
 * pen never corrupts an active drag.
 *
 * Every way a drag can end — pointerup, pointercancel, the window losing
 * focus, the pointer capture being lost, or the component unmounting (a panel
 * swap mid-drag) — goes through the single `endDrag` cleanup path, so the
 * window listeners, the body cursor and selection locks, and the width
 * writes can never outlive the gesture, and a new drag can always start.
 */
export function useRightPanelResize() {
  const { effectiveRightWidth: width, rightMax: max } = usePanelBudget();
  const setRightPanelWidth = useUIStore((s) => s.setRightPanelWidth);
  const [isResizing, setIsResizing] = useState(false);
  const drag = useRef<ActiveDrag | null>(null);

  /**
   * The one cleanup path: drop the drag state, remove every listener the drag
   * added, release the pointer capture, and clear the page-wide cursor and
   * selection locks. Idempotent and safe to call from any end route.
   */
  const endDrag = useCallback(() => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    window.removeEventListener('pointermove', d.move);
    window.removeEventListener('pointerup', d.finish);
    window.removeEventListener('pointercancel', d.finish);
    window.removeEventListener('blur', d.blur);
    d.element.removeEventListener('lostpointercapture', d.lostCapture);
    if (typeof d.element.releasePointerCapture === 'function') {
      try { d.element.releasePointerCapture(d.pointerId); } catch { /* the element may have dropped capture itself */ }
    }
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    setIsResizing(false);
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // Primary button only; a second pointer while one drag runs is ignored.
    if (e.button !== 0 || drag.current) return;
    const element = e.currentTarget;
    // The drag starts from the width the column renders at (the budget's
    // effective width, the saved one shrunk by the window when it cannot
    // show it whole), so the column does not jump on the first move.
    const d: ActiveDrag = {
      pointerId: e.pointerId,
      startWidth: width,
      startX: e.clientX,
      max,
      element,
      move: (ev) => {
        if (drag.current !== d || d.pointerId !== ev.pointerId) return;
        // clientX is visual pixels (CSS zoom); convert both ends before the
        // subtraction so the delta lands in the same unit as the panel width.
        const proposed = d.startWidth + (layoutPixels(d.startX) - layoutPixels(ev.clientX));
        setRightPanelWidth(Math.max(RIGHT_PANEL_MIN_WIDTH, Math.min(d.max, proposed)));
      },
      finish: (ev) => {
        if (drag.current === d && d.pointerId === ev.pointerId) endDrag();
      },
      blur: () => {
        // The window lost focus mid-drag (alt-tab, devtools): the pointerup
        // may never arrive, so end the gesture here instead of leaving the
        // locks and listeners behind.
        if (drag.current === d) endDrag();
      },
      lostCapture: () => {
        // The browser cancelled the pointer capture mid-drag: same risk as a
        // missing pointerup.
        if (drag.current === d) endDrag();
      },
    };
    drag.current = d;

    // jsdom (tests) has no pointer capture — the window listeners below carry
    // the drag there. Capture here is best-effort, never fatal.
    if (typeof element.setPointerCapture === 'function') {
      try { element.setPointerCapture(e.pointerId); } catch { /* capture is best-effort */ }
    }

    window.addEventListener('pointermove', d.move);
    window.addEventListener('pointerup', d.finish);
    window.addEventListener('pointercancel', d.finish);
    window.addEventListener('blur', d.blur);
    element.addEventListener('lostpointercapture', d.lostCapture);

    // Lock the page cursor and kill text selection while dragging: the pointer
    // sweeps across arbitrary content, and the col-resize affordance must
    // follow it instead of flickering over whatever is underneath.
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    setIsResizing(true);
  }, [width, max, setRightPanelWidth, endDrag]);

  // The component can go away mid-drag (panel swap, route change, unmount):
  // never leave listeners, body locks, or width writes behind.
  useEffect(() => endDrag, [endDrag]);

  /** Double-click restores the shipped default width. */
  const onDoubleClick = useCallback(() => {
    setRightPanelWidth(RIGHT_PANEL_DEFAULT_WIDTH);
  }, [setRightPanelWidth]);

  /**
   * Keyboard resize, per the ARIA window-separator pattern: ArrowLeft moves
   * the border left (wider), ArrowRight moves it right (narrower), Shift
   * multiplies the step for large adjustments, and Home restores the shipped
   * default — the keyboard user's equivalent of the double-click reset. Steps
   * clamp to the budget's live maximum, so keyboard users cannot squeeze the
   * chat below its minimum either.
   */
  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = (e.shiftKey ? 4 : 1) * RIGHT_PANEL_KEYBOARD_STEP;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setRightPanelWidth(Math.min(max, width + step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setRightPanelWidth(Math.max(RIGHT_PANEL_MIN_WIDTH, width - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setRightPanelWidth(RIGHT_PANEL_DEFAULT_WIDTH);
    }
  }, [width, max, setRightPanelWidth]);

  return {
    width,
    isResizing,
    min: RIGHT_PANEL_MIN_WIDTH,
    max,
    handleProps: {
      onPointerDown,
      onDoubleClick,
      onKeyDown,
    },
  };
}