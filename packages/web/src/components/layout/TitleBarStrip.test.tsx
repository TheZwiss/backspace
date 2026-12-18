import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TitleBarStrip } from './TitleBarStrip';

function setFullscreenElement(element: Element | null): void {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
  document.dispatchEvent(new Event('fullscreenchange'));
}

afterEach(() => {
  setFullscreenElement(null);
});

describe('TitleBarStrip', () => {
  it('drags the window outside fullscreen', () => {
    render(<TitleBarStrip />);
    expect(screen.getByTestId('titlebar-strip')).toHaveClass('titlebar-drag');
  });

  it('stops being a drag region while an element is fullscreen, so clicks reach its buttons', () => {
    render(<TitleBarStrip />);
    const call = document.createElement('div');
    act(() => setFullscreenElement(call));
    expect(screen.getByTestId('titlebar-strip')).toHaveClass('titlebar-no-drag');
    expect(screen.getByTestId('titlebar-strip')).not.toHaveClass('titlebar-drag');
    act(() => setFullscreenElement(null));
    expect(screen.getByTestId('titlebar-strip')).toHaveClass('titlebar-drag');
  });
});
