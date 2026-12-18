import { create } from 'zustand';
import { DM_SIDEBAR_PIN_LIMIT, dmSidebarPinKey, type DmChannel, type DmSidebarPinsState } from '@backspace/shared';
import { api, type BackspaceApiClient } from '../api/client';

/**
 * The DM conversations pinned to the space sidebar (dm-system.md, "Sidebar
 * pins"). Each pin is a conversation key (`dmSidebarPinKey`), so a
 * conversation mirrored on several instances is pinned once whichever copy
 * the client shows.
 *
 * Replicated like the space layout: every change is written to every
 * instance the client is connected to, and each `ready` and
 * `dm_pins_updated` is merged last-writer-wins on `updatedAt`. An instance
 * whose copy is older than ours is sent ours back.
 */

type DmKeyFields = Pick<DmChannel, 'id' | 'federatedId'>;

interface DmSidebarPinState {
  /** Pinned conversation keys, in pin order. */
  pins: string[];
  /** When `pins` was last changed by any session; 0 until a value is known. */
  updatedAt: number;
  /**
   * Take an instance's copy if it is at least as new as ours. When ours is
   * newer and `pushBack` is set (a `ready`), send ours to that instance.
   */
  merge: (origin: string, incoming: { pins?: string[]; updatedAt?: number }, pushBack: boolean) => void;
  /** Pin or unpin a conversation. Resolves false when pinning is refused because the limit is reached. */
  setPinned: (dm: DmKeyFields, pinned: boolean) => Promise<boolean>;
  reset: () => void;
}

/** Whether `dm`'s conversation is pinned. */
export function isDmPinned(pins: readonly string[], dm: DmKeyFields): boolean {
  return pins.includes(dmSidebarPinKey(dm));
}

interface PinTarget { origin: string; apiClient: BackspaceApiClient }

/** The browsing instance and every connected remote: where a change is written. */
async function pinTargets(): Promise<PinTarget[]> {
  const targets: PinTarget[] = [{ origin: '', apiClient: api }];
  try {
    // Dynamic: instanceStore imports stores that import this one.
    const { useInstanceStore } = await import('./instanceStore');
    for (const inst of useInstanceStore.getState().instances) {
      if (inst.status === 'connected') targets.push({ origin: inst.origin, apiClient: inst.api });
    }
  } catch {
    // instanceStore not loaded yet: the browsing instance alone.
  }
  return targets;
}

async function pushTo(apiClient: BackspaceApiClient, state: DmSidebarPinsState): Promise<void> {
  try {
    await apiClient.dmPins.update(state);
  } catch (err) {
    // An instance from before sidebar pins answers 404; any failure leaves the
    // pins to the next ready, which sends ours back if they are newer.
    console.warn('[DmSidebarPins] could not store pins:', err);
  }
}

export const useDmSidebarPinStore = create<DmSidebarPinState>((set, get) => ({
  pins: [],
  updatedAt: 0,

  merge: (origin, incoming, pushBack) => {
    const current = get();
    const incomingTs = incoming.updatedAt ?? 0;
    if (incoming.pins && incomingTs >= current.updatedAt) {
      set({ pins: incoming.pins, updatedAt: incomingTs });
      return;
    }
    if (pushBack && current.updatedAt > incomingTs) {
      void (async () => {
        const target = (await pinTargets()).find((t) => t.origin === origin);
        if (target) await pushTo(target.apiClient, { pins: current.pins, updatedAt: current.updatedAt });
      })();
    }
  },

  setPinned: async (dm, pinned) => {
    const key = dmSidebarPinKey(dm);
    const { pins } = get();
    const without = pins.filter((pin) => pin !== key);
    if (pinned && without.length >= DM_SIDEBAR_PIN_LIMIT) return false;
    const next = pinned ? [...without, key] : without;
    if (next.length === pins.length && next.every((pin, i) => pin === pins[i])) return true;
    const state: DmSidebarPinsState = { pins: next, updatedAt: Date.now() };
    set(state);
    const targets = await pinTargets();
    await Promise.all(targets.map((target) => pushTo(target.apiClient, state)));
    return true;
  },

  reset: () => set({ pins: [], updatedAt: 0 }),
}));
