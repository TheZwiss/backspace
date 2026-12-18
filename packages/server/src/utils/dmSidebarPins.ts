import { eq } from 'drizzle-orm';
import {
  DM_SIDEBAR_PIN_KEY_MAX_LENGTH,
  DM_SIDEBAR_PIN_LIMIT,
  type DmSidebarPinsState,
} from '@backspace/shared';
import { getDb, schema } from '../db/index.js';

/**
 * The DM conversations a user pinned to the space sidebar (dm-system.md,
 * "Sidebar pins"). Stored per account on every instance the client is
 * connected to and merged last-writer-wins on `updatedAt`, the same contract
 * as the space layout: the client pushes its list to each instance, and an
 * instance keeps whichever write is newest.
 */

/**
 * The pin list a request carries, cleaned: strings only, trimmed, non-empty,
 * at most DM_SIDEBAR_PIN_KEY_MAX_LENGTH long, first occurrence kept, at most
 * DM_SIDEBAR_PIN_LIMIT entries. Null when `input` is not an array or holds a
 * value that is not a valid key, so a malformed request is refused rather
 * than silently trimmed.
 */
export function parseDmSidebarPins(input: unknown): string[] | null {
  if (!Array.isArray(input)) return null;
  if (input.length > DM_SIDEBAR_PIN_LIMIT) return null;
  const seen = new Set<string>();
  const pins: string[] = [];
  for (const value of input) {
    if (typeof value !== 'string') return null;
    const key = value.trim();
    if (key.length === 0 || key.length > DM_SIDEBAR_PIN_KEY_MAX_LENGTH) return null;
    if (seen.has(key)) continue;
    seen.add(key);
    pins.push(key);
  }
  return pins;
}

/** A stored row's pins. A row that does not parse reads as no pins. */
function decodeStoredPins(raw: string): string[] {
  try {
    return parseDmSidebarPins(JSON.parse(raw)) ?? [];
  } catch {
    return [];
  }
}

/** The user's stored pins, or null when they never pinned anything here. */
export function readDmSidebarPins(userId: string): DmSidebarPinsState | null {
  const row = getDb().select().from(schema.userDmPins)
    .where(eq(schema.userDmPins.userId, userId)).get();
  if (!row) return null;
  return { pins: decodeStoredPins(row.pins), updatedAt: row.updatedAt };
}

/**
 * Store `pins` unless the row holds a newer write. Returns the state the row
 * ends in and whether this write was applied. A write without a timestamp is
 * stamped now and always applies.
 */
export function writeDmSidebarPins(
  userId: string,
  pins: string[],
  updatedAt: number | undefined,
): { state: DmSidebarPinsState; applied: boolean } {
  const db = getDb();
  return db.transaction((tx) => {
    const existing = tx.select().from(schema.userDmPins)
      .where(eq(schema.userDmPins.userId, userId)).get();
    if (existing && updatedAt !== undefined && updatedAt < existing.updatedAt) {
      return { state: { pins: decodeStoredPins(existing.pins), updatedAt: existing.updatedAt }, applied: false };
    }
    const effective = updatedAt ?? Date.now();
    const stored = JSON.stringify(pins);
    if (existing) {
      tx.update(schema.userDmPins)
        .set({ pins: stored, updatedAt: effective })
        .where(eq(schema.userDmPins.userId, userId))
        .run();
    } else {
      tx.insert(schema.userDmPins).values({ userId, pins: stored, updatedAt: effective }).run();
    }
    return { state: { pins, updatedAt: effective }, applied: true };
  });
}
