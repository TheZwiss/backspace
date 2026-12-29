import { useEffect, useState } from 'react';
import { layoutPixels } from '../platform/interfaceScale';
import { useUIStore } from '../stores/uiStore';
import {
  CHAT_MIN_WIDTH,
  leftPanelMaxFor,
  resolveLeftPanelWidth,
  resolveRightPanelWidth,
  rightPanelMaxFor,
} from '../utils/panelBudget';

/**
 * The app shell's width in CSS layout pixels, live. `window.innerWidth` is
 * the visual viewport; `layoutPixels()` converts it into the unit the panel
 * widths are stored in (the interface scale zooms `document.documentElement`,
 * which makes the two differ — the same conversion `isMobileViewport()` uses).
 * `initializeInterfaceScale()` re-dispatches `resize` whenever the zoom
 * changes, so a scale change re-measures too.
 */
function useShellWidth(): number {
  const [shellWidth, setShellWidth] = useState(() => layoutPixels(window.innerWidth));
  useEffect(() => {
    const update = () => setShellWidth(layoutPixels(window.innerWidth));
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return shellWidth;
}

export interface PanelBudget {
  /** The app shell's current width in layout pixels. */
  shellWidth: number;
  /** The widths as the user saved them (uiStore), which may exceed what the window can show. */
  savedLeftWidth: number;
  savedRightWidth: number;
  /** What the two columns render at right now: the saved widths shrunk to the window's budget. */
  effectiveLeftWidth: number;
  effectiveRightWidth: number;
  /** The largest each column can grow to at the current window width (never below its own minimum). */
  leftMax: number;
  rightMax: number;
  /** The chat column's guaranteed minimum (utils/panelBudget). */
  chatMinWidth: number;
}

/**
 * The shared width budget of the two resizable columns (utils/panelBudget.ts),
 * read live. Both resize hooks (useLeftPanelResize, useRightPanelResize) and
 * every surface that renders a column (AppLayout's grid track, MemberSidebar,
 * DmRosterPanel, ActivityPanel) take their rendered widths and live maxima
 * from here, so the panels, the splitter positions, the keyboard bounds and
 * the drag all agree on what the window can actually show.
 */
export function usePanelBudget(): PanelBudget {
  const shellWidth = useShellWidth();
  const savedLeftWidth = useUIStore((s) => s.leftPanelWidth);
  const savedRightWidth = useUIStore((s) => s.rightPanelWidth);
  const effectiveRightWidth = resolveRightPanelWidth(shellWidth, savedLeftWidth, savedRightWidth);
  const effectiveLeftWidth = resolveLeftPanelWidth(shellWidth, effectiveRightWidth, savedLeftWidth);
  return {
    shellWidth,
    savedLeftWidth,
    savedRightWidth,
    effectiveLeftWidth,
    effectiveRightWidth,
    leftMax: leftPanelMaxFor(shellWidth, effectiveRightWidth),
    rightMax: rightPanelMaxFor(shellWidth, savedLeftWidth),
    chatMinWidth: CHAT_MIN_WIDTH,
  };
}