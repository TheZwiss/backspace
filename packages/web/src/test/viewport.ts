import { act } from '@testing-library/react';

/**
 * Sets jsdom's `window.innerWidth` and fires the `resize` event the panel
 * budget listens to (hooks/usePanelBudget), so a test can render the app at
 * an arbitrary window width. jsdom starts at 1024; restore it with
 * `resetViewportWidth()` in `afterEach` so tests do not leak into each other.
 *
 * The budget reads the width in layout pixels (visual pixels through
 * layoutPixels); jsdom runs at scale 100, so the two are equal here.
 */
export function setViewportWidth(px: number): void {
  Object.defineProperty(window, 'innerWidth', { value: px, configurable: true, writable: true });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

/** Restores jsdom's default 1024px viewport width. */
export function resetViewportWidth(): void {
  setViewportWidth(1024);
}