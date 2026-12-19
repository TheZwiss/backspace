import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AttachmentProgress } from './AttachmentProgress';
import { transferProgress } from '../../utils/transferProgress';

describe('attachment upload progress', () => {
  it('distinguishes browser bytes from the parts already confirmed by storage', () => {
    const props = { total: 1000, filename: 'clip.mp4', onAbort: vi.fn(), onPause: vi.fn() };
    const { rerender } = render(<AttachmentProgress {...props} loaded={700} storageLoaded={250} state="active" />);
    expect(screen.getByText('Uploading 70%')).toBeInTheDocument();
    expect(screen.getByText('Processing 25%')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    rerender(<AttachmentProgress {...props} loaded={300} state="processing" />);
    expect(screen.queryByText(/Uploading/)).not.toBeInTheDocument();
    expect(screen.getByText('Processing 30%')).toBeInTheDocument();
  });

  it('only shows 100% once the server has returned the attachment', () => {
    const props = { total: 1000, filename: 'clip.mp4', onAbort: vi.fn(), onPause: vi.fn() };
    const { rerender } = render(<AttachmentProgress {...props} loaded={999} state="active" />);
    expect(screen.getByText('99%')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    rerender(<AttachmentProgress {...props} loaded={1000} state="active" />);
    expect(screen.getByRole('status')).toHaveTextContent('Finalizing…');
    expect(screen.queryByText('100%')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abort' }));
    expect(props.onAbort).toHaveBeenCalledOnce();

    rerender(<AttachmentProgress {...props} loaded={1000} state="completed" />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('does not show finalization for failed uploads or downloads', () => {
    expect(transferProgress('upload', 'failed', 10, 10).finalizing).toBe(false);
    expect(transferProgress('download', 'active', 10, 10)).toEqual({ finalizing: false, percent: 100 });
  });
});
