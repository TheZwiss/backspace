import { describe, it, expect, vi } from 'vitest';
import { hideWindow, revealWindow, type HideableWindow, type RevealableWindow } from './windowVisibility';

function fakeHideable(fullScreen: boolean) {
  const listeners = new Map<string, () => void>();
  let destroyed = false;
  const win = {
    isFullScreen: vi.fn(() => fullScreen),
    setFullScreen: vi.fn(),
    once: vi.fn((event: string, listener: () => void) => {
      listeners.set(event, listener);
      return win;
    }),
    hide: vi.fn(),
    isDestroyed: vi.fn(() => destroyed),
  };
  return {
    win,
    asWindow: win as unknown as HideableWindow,
    emit: (event: string) => listeners.get(event)?.(),
    destroy: () => { destroyed = true; },
  };
}

describe('hideWindow', () => {
  it('hides a windowed window right away', () => {
    const { win, asWindow } = fakeHideable(false);
    hideWindow(asWindow, 'darwin');
    expect(win.hide).toHaveBeenCalledOnce();
    expect(win.setFullScreen).not.toHaveBeenCalled();
  });

  it('on macOS leaves fullscreen first and hides only once the transition ends', () => {
    const { win, asWindow, emit } = fakeHideable(true);
    hideWindow(asWindow, 'darwin');
    expect(win.setFullScreen).toHaveBeenCalledWith(false);
    expect(win.hide).not.toHaveBeenCalled();

    emit('leave-full-screen');
    expect(win.hide).toHaveBeenCalledOnce();
  });

  it('does not touch a window destroyed during the fullscreen transition', () => {
    const { win, asWindow, emit, destroy } = fakeHideable(true);
    hideWindow(asWindow, 'darwin');
    destroy();
    emit('leave-full-screen');
    expect(win.hide).not.toHaveBeenCalled();
  });

  it('keeps the plain hide on Windows and Linux, fullscreen or not', () => {
    for (const platform of ['win32', 'linux'] as const) {
      const { win, asWindow } = fakeHideable(true);
      hideWindow(asWindow, platform);
      expect(win.hide).toHaveBeenCalledOnce();
      expect(win.setFullScreen).not.toHaveBeenCalled();
    }
  });
});

describe('revealWindow', () => {
  function fakeRevealable(minimized: boolean) {
    const calls: string[] = [];
    const win = {
      isMinimized: () => minimized,
      restore: () => { calls.push('restore'); },
      show: () => { calls.push('show'); },
      focus: () => { calls.push('focus'); },
    };
    return { calls, asWindow: win as unknown as RevealableWindow };
  }

  it('restores a minimized window before showing and focusing it', () => {
    const { calls, asWindow } = fakeRevealable(true);
    revealWindow(asWindow);
    expect(calls).toEqual(['restore', 'show', 'focus']);
  });

  it('shows and focuses a hidden window without restoring it', () => {
    const { calls, asWindow } = fakeRevealable(false);
    revealWindow(asWindow);
    expect(calls).toEqual(['show', 'focus']);
  });
});
