import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useFullscreenElement, usePortalContainer } from './usePortalContainer';

function setFullscreenElement(el: Element | null) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el });
  document.dispatchEvent(new Event('fullscreenchange'));
}

afterEach(() => {
  Reflect.deleteProperty(document, 'fullscreenElement');
});

describe('useFullscreenElement', () => {
  it('is null outside browser fullscreen', () => {
    const { result } = renderHook(() => useFullscreenElement());
    expect(result.current).toBeNull();
  });

  it('follows the element entering and leaving browser fullscreen', () => {
    const stage = document.createElement('div');
    const { result } = renderHook(() => useFullscreenElement());
    act(() => setFullscreenElement(stage));
    expect(result.current).toBe(stage);
    act(() => setFullscreenElement(null));
    expect(result.current).toBeNull();
  });
});

describe('usePortalContainer', () => {
  it('targets the fullscreen element while one is active, the body otherwise', () => {
    const stage = document.createElement('div');
    const { result } = renderHook(() => usePortalContainer());
    expect(result.current).toBe(document.body);
    act(() => setFullscreenElement(stage));
    expect(result.current).toBe(stage);
  });
});
