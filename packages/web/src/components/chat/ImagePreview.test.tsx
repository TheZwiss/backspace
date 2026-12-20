import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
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
    const { container } = render(<ImagePreview />);

    expect(container.firstElementChild).toHaveClass('top-0');
    expect(container.firstElementChild).not.toHaveClass('top-[var(--titlebar-inset)]');
  });

  it('stays below the native window controls in Electron', () => {
    vi.mocked(isElectron).mockReturnValue(true);

    const { container } = render(<ImagePreview />);

    expect(container.firstElementChild).toHaveClass('top-[var(--titlebar-inset)]');
    expect(container.firstElementChild).not.toHaveClass('top-0');
  });

  it('closes on Escape', () => {
    const { container } = render(<ImagePreview />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(useUIStore.getState().activeModal).toBeNull();
    expect(useUIStore.getState().imagePreviewUrl).toBeNull();
    expect(container.firstElementChild).toBeNull();
  });

  it('ignores other keys', () => {
    render(<ImagePreview />);

    fireEvent.keyDown(document, { key: 'Enter' });

    expect(useUIStore.getState().activeModal).toBe('imagePreview');
  });

  it('leaves an Escape already handled by a layer above it (a context menu)', () => {
    render(<ImagePreview />);
    const menuHandler = (e: KeyboardEvent) => e.preventDefault();
    document.body.addEventListener('keydown', menuHandler);

    fireEvent.keyDown(document.body, { key: 'Escape' });
    document.body.removeEventListener('keydown', menuHandler);

    expect(useUIStore.getState().activeModal).toBe('imagePreview');
  });

  it('stops listening once closed', () => {
    render(<ImagePreview />);
    fireEvent.keyDown(document, { key: 'Escape' });
    useUIStore.setState({ activeModal: 'createSpace' });

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(useUIStore.getState().activeModal).toBe('createSpace');
  });
});
