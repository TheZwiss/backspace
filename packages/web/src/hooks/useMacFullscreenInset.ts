import { isElectronMac } from '../platform/platform';
import { useFullscreenElement } from './usePortalContainer';

/**
 * Whether the top of the screen belongs to macOS right now: the desktop app
 * on macOS with an element in fullscreen (a call or a stream). macOS then
 * slides its menu bar and the window's title bar down over the top of the
 * screen as soon as the pointer comes near, and they cover anything placed
 * there, so clicks never reach it. While this is true the fullscreen call
 * leaves that band empty (`MAC_FULLSCREEN_TOP_PADDING`) and shows its header
 * as a row under it, above the tiles, instead of floating over them.
 *
 * The band is the menu bar (about 37px on a Mac with a notch) plus the title
 * bar (about 33px), measured on a MacBook in fullscreen. It is drawn by macOS,
 * so it does not grow with the interface scale (`zoom` on the page): the
 * padding is divided by `--interface-scale` to stay that size on screen, as
 * `--titlebar-inset` does.
 */
export function useMacFullscreenInset(): boolean {
  const fullscreenElement = useFullscreenElement();
  return fullscreenElement !== null && isElectronMac();
}

/** The empty band the fullscreen call leaves at the top of the screen while `useMacFullscreenInset()` holds. */
export const MAC_FULLSCREEN_TOP_PADDING = 'pt-[calc(70px/var(--interface-scale))]';
/**
 * Top offset of the fullscreen corner actions while it holds: the header is a
 * row above the grid then, so they sit at the grid's own top, not below a
 * floating header.
 */
export const MAC_FULLSCREEN_CORNER_TOP = 'top-3';
