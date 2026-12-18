import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useUIStore } from '../../stores/uiStore';
import { isElectron } from '../../platform/platform';
import { ImagePreview } from './ImagePreview';

vi.mock('../../platform/platform', () => ({
  isElectron: vi.fn(),
}));

vi.mock('../../utils/imageActions', () => ({
  saveImage: vi.fn(),
  copyImageToClipboard: vi.fn(),
}));

describe('ImagePreview', () => {
  beforeEach(() => {
    vi.mocked(isElectron).mockReturnValue(false);
    useUIStore.setState({
      activeModal: 'imagePreview',
      imagePreviewUrl: '/test-image.png',
    });
  });

  afterEach(() => {
    useUIStore.getState().closeImagePreview();
  });

  it('covers the complete browser viewport', () => {
    render(<ImagePreview />);

    expect(overlay()).toHaveClass('top-0');
    expect(overlay()).not.toHaveClass('top-[var(--titlebar-inset)]');
  });

  it('stays below the native window controls in Electron', () => {
    vi.mocked(isElectron).mockReturnValue(true);

    render(<ImagePreview />);

    expect(overlay()).toHaveClass('top-[var(--titlebar-inset)]');
    expect(overlay()).not.toHaveClass('top-0');
  });

  it('renders at the document body, not inside the element that mounts it', () => {
    const { container } = render(<ImagePreview />);

    expect(container).not.toContainElement(overlay());
    expect(overlay().parentElement).toBe(document.body);
  });

  it('renders into the fullscreen element while one is active', () => {
    // Images open from the call chat panel, which also shows in the
    // fullscreen voice call, where only the fullscreen element renders.
    const stage = document.createElement('div');
    document.body.appendChild(stage);
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => stage });
    try {
      render(<ImagePreview />);
      expect(overlay().parentElement).toBe(stage);
    } finally {
      Reflect.deleteProperty(document, 'fullscreenElement');
      stage.remove();
    }
  });
});

/** The preview's full-window overlay, wherever it was portaled. */
function overlay(): HTMLElement {
  const overlayEl = screen.getByRole('img').closest('.fixed');
  if (!(overlayEl instanceof HTMLElement)) throw new Error('preview overlay not rendered');
  return overlayEl;
}
