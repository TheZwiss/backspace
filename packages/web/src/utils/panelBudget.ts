/**
 * The shared width budget of the two resizable app-shell columns (the left
 * column — space rail + channel/DM list — and the right column — member list,
 * group-DM roster, friends activity list), in CSS layout pixels.
 *
 * The static maxima alone (492 + 420 = 912px) can squeeze the chat column out
 * of a small desktop window: at the 768px breakpoint the left column could
 * take 492px and leave nothing for a 420px right panel and the chat. The
 * budget keeps the chat at CHAT_MIN_WIDTH at every window width:
 *
 * - a saved width that fits the window is rendered exactly as saved — saved
 *   preferences are never rewritten, they only shrink while the window is
 *   narrow and come back whole on a wider one;
 * - a saved width that does not fit is shrunk to the room the window leaves,
 *   but never below the column's own minimum (utils/leftPanelResize,
 *   utils/rightPanelResize);
 * - the two columns resolve in a fixed order — the right one against the
 *   saved left width, the left one against the resolved right width — so the
 *   result is deterministic for a given window.
 *
 * The minima always fit the desktop layout: LEFT_PANEL_MIN_WIDTH +
 * RIGHT_PANEL_MIN_WIDTH + CHAT_MIN_WIDTH = 252 + 180 + 320 = 752, below the
 * 768px desktop breakpoint (platform/interfaceScale), so a narrow desktop
 * window can always honour both column minima and the chat minimum.
 */
import {
  LEFT_PANEL_MAX_WIDTH,
  LEFT_PANEL_MIN_WIDTH,
  clampLeftPanelWidth,
} from './leftPanelResize';
import {
  RIGHT_PANEL_MAX_WIDTH,
  RIGHT_PANEL_MIN_WIDTH,
  clampRightPanelWidth,
} from './rightPanelResize';

/** The chat column never gets less than this many layout pixels. */
export const CHAT_MIN_WIDTH = 320;

/**
 * The largest the right column can be at `shellWidth` while the left column
 * keeps its saved width and the chat keeps CHAT_MIN_WIDTH; never below the
 * column's own minimum.
 */
export function rightPanelMaxFor(shellWidth: number, savedLeftWidth: number): number {
  const room = shellWidth - savedLeftWidth - CHAT_MIN_WIDTH;
  return Math.min(RIGHT_PANEL_MAX_WIDTH, Math.max(RIGHT_PANEL_MIN_WIDTH, room));
}

/**
 * The largest the left column can be at `shellWidth` while the right column
 * renders at `effectiveRightWidth` and the chat keeps CHAT_MIN_WIDTH; never
 * below the column's own minimum.
 */
export function leftPanelMaxFor(shellWidth: number, effectiveRightWidth: number): number {
  const room = shellWidth - effectiveRightWidth - CHAT_MIN_WIDTH;
  return Math.min(LEFT_PANEL_MAX_WIDTH, Math.max(LEFT_PANEL_MIN_WIDTH, room));
}

/**
 * The width the right column renders at: the saved width when the window
 * leaves room for it, otherwise shrunk to `rightPanelMaxFor`. The stored
 * preference is untouched — this only decides what is drawn.
 */
export function resolveRightPanelWidth(
  shellWidth: number,
  savedLeftWidth: number,
  savedRightWidth: number,
): number {
  return clampRightPanelWidth(Math.min(savedRightWidth, rightPanelMaxFor(shellWidth, savedLeftWidth)));
}

/**
 * The width the left column renders at: the saved width when the window
 * leaves room for it next to the right column's rendered width, otherwise
 * shrunk to `leftPanelMaxFor`. The stored preference is untouched.
 */
export function resolveLeftPanelWidth(
  shellWidth: number,
  effectiveRightWidth: number,
  savedLeftWidth: number,
): number {
  return clampLeftPanelWidth(Math.min(savedLeftWidth, leftPanelMaxFor(shellWidth, effectiveRightWidth)));
}