import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ mac: true }));
vi.mock('../platform/platform', () => ({ isElectronMac: () => platform.mac }));

const { useMacFullscreenInset } = await import('./useMacFullscreenInset');

function setFullscreenElement(element: Element | null): void {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
  document.dispatchEvent(new Event('fullscreenchange'));
}

afterEach(() => {
  setFullscreenElement(null);
  platform.mac = true;
});

describe('useMacFullscreenInset', () => {
  it('holds in the macOS desktop app while an element is fullscreen, and only then', () => {
    const { result } = renderHook(() => useMacFullscreenInset());
    expect(result.current).toBe(false);
    act(() => setFullscreenElement(document.createElement('div')));
    expect(result.current).toBe(true);
    act(() => setFullscreenElement(null));
    expect(result.current).toBe(false);
  });

  it('never holds elsewhere, where nothing slides over the top of a fullscreen window', () => {
    platform.mac = false;
    const { result } = renderHook(() => useMacFullscreenInset());
    act(() => setFullscreenElement(document.createElement('div')));
    expect(result.current).toBe(false);
  });
});
