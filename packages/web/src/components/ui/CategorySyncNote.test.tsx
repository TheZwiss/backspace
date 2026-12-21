import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CategorySyncNote } from './CategorySyncNote';

// The note above a channel's overrides (permissions.md, "Channels synced with
// their category").
describe('CategorySyncNote', () => {
  it('offers no sync while synced', () => {
    render(<CategorySyncNote categoryName="Staff" synced blocked={false} onSync={vi.fn()} />);
    expect(screen.getByText(/Synced with/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
  });

  it('asks before syncing and runs the sync once confirmed', async () => {
    const onSync = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<CategorySyncNote categoryName="Staff" synced={false} blocked={false} onSync={onSync} />);
    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(onSync).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Sync' }));
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it('keeps the sync off while unsaved changes are staged', () => {
    render(<CategorySyncNote categoryName="Staff" synced={false} blocked onSync={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Sync now' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
