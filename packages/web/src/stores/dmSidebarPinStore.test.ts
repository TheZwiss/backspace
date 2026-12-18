import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DM_SIDEBAR_PIN_LIMIT } from '@backspace/shared';

const update = vi.fn();

vi.mock('../api/client', () => ({
  api: { dmPins: { update: (...args: unknown[]) => update(...args) } },
}));
vi.mock('./instanceStore', () => ({
  useInstanceStore: { getState: () => ({ instances: [] }) },
}));

const { useDmSidebarPinStore, isDmPinned } = await import('./dmSidebarPinStore');

beforeEach(() => {
  update.mockReset();
  update.mockImplementation(async (state: unknown) => state);
  useDmSidebarPinStore.getState().reset();
});

describe('dmSidebarPinStore', () => {
  it('pins by conversation key and writes the list with its timestamp', async () => {
    await useDmSidebarPinStore.getState().setPinned({ id: 'dm-1', federatedId: 'conv' }, true);
    await useDmSidebarPinStore.getState().setPinned({ id: 'dm-2', federatedId: null }, true);
    const { pins, updatedAt } = useDmSidebarPinStore.getState();
    expect(pins).toEqual(['conv', 'channel:dm-2']);
    expect(update).toHaveBeenLastCalledWith({ pins, updatedAt });
    expect(isDmPinned(pins, { id: 'other-copy-id', federatedId: 'conv' })).toBe(true);
  });

  it('unpins', async () => {
    await useDmSidebarPinStore.getState().setPinned({ id: 'dm-1', federatedId: 'conv' }, true);
    await useDmSidebarPinStore.getState().setPinned({ id: 'dm-1', federatedId: 'conv' }, false);
    expect(useDmSidebarPinStore.getState().pins).toEqual([]);
  });

  it('refuses a pin past the limit', async () => {
    useDmSidebarPinStore.setState({ pins: Array.from({ length: DM_SIDEBAR_PIN_LIMIT }, (_, i) => `k${i}`), updatedAt: 1 });
    expect(await useDmSidebarPinStore.getState().setPinned({ id: 'x', federatedId: 'new' }, true)).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it('merges last-writer-wins and sends a newer list back to an instance holding an older one', async () => {
    useDmSidebarPinStore.getState().merge('', { pins: ['a'], updatedAt: 10 }, true);
    expect(useDmSidebarPinStore.getState().pins).toEqual(['a']);
    useDmSidebarPinStore.getState().merge('', { pins: ['old'], updatedAt: 5 }, true);
    expect(useDmSidebarPinStore.getState().pins).toEqual(['a']);
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith({ pins: ['a'], updatedAt: 10 }));
    useDmSidebarPinStore.getState().merge('', { pins: ['new'], updatedAt: 20 }, false);
    expect(useDmSidebarPinStore.getState().pins).toEqual(['new']);
  });
});
