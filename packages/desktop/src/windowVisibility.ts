import type { BrowserWindow } from 'electron';

/**
 * Hiding and revealing the main window. The window is never destroyed on
 * close (the renderer keeps voice and the WebSocket alive), so every "close"
 * path ends here instead of in BrowserWindow.close().
 */

export type HideableWindow = Pick<BrowserWindow, 'isFullScreen' | 'setFullScreen' | 'once' | 'hide' | 'isDestroyed'>;

export type RevealableWindow = Pick<BrowserWindow, 'isMinimized' | 'restore' | 'show' | 'focus'>;

/**
 * Hide the window without leaving an empty Space behind.
 *
 * On macOS a native-fullscreen window owns a Space of its own. Ordering it
 * out while it is still fullscreen leaves that Space black until the user
 * swipes away from it. Leave fullscreen first and hide once the transition
 * has finished, which is what a real close looks like in other macOS apps.
 */
export function hideWindow(win: HideableWindow, platform: NodeJS.Platform = process.platform): void {
  if (platform === 'darwin' && win.isFullScreen()) {
    win.once('leave-full-screen', () => {
      if (!win.isDestroyed()) win.hide();
    });
    win.setFullScreen(false);
    return;
  }
  win.hide();
}

/**
 * Bring the window back from hidden or minimized. show() alone does not
 * deminiaturize a window sitting in the macOS Dock, so restore it first.
 */
export function revealWindow(win: RevealableWindow): void {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
