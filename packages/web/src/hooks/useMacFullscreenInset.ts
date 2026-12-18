import { isElectronMac } from '../platform/platform';
import { useFullscreenElement } from './usePortalContainer';

/**
 * Whether the top of the screen belongs to macOS right now: the desktop app
 * on macOS with an element in fullscreen (a call or a stream). macOS then
 * slides its menu bar and the window's title bar down over the top of the
 * screen as soon as the pointer comes near, and they cover anything placed
 * there, so clicks never reach it. The fullscreen call chrome moves below
 * that band while this is true.
 *
 * The band is the menu bar (taller on a Mac with a notch) plus the title bar:
 * `MAC_FULLSCREEN_TOP_INSET` leaves room for both.
 */
export function useMacFullscreenInset(): boolean {
  const fullscreenElement = useFullscreenElement();
  return fullscreenElement !== null && isElectronMac();
}

/** Top offset of the fullscreen call header while `useMacFullscreenInset()` holds. */
export const MAC_FULLSCREEN_HEADER_TOP = 'top-[72px]';
/** Top offset of the fullscreen corner actions (just under the 48px header) while it holds. */
export const MAC_FULLSCREEN_CORNER_TOP = 'top-[128px]';
