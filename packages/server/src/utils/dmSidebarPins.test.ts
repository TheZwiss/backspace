import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DM_SIDEBAR_PIN_LIMIT } from '@backspace/shared';
import * as schema from '../db/schema.js';
import { parseDmSidebarPins, readDmSidebarPins, writeDmSidebarPins } from './dmSidebarPins.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let testDb: ReturnType<typeof drizzle<typeof schema>>;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  schema,
}));

beforeEach(() => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of fs.readFileSync(path.join(migrationsDir, file), 'utf8').split(/-->\s*statement-breakpoint/)) {
      if (stmt.trim()) sqlite.exec(stmt.trim());
    }
  }
  testDb = drizzle(sqlite, { schema });
  testDb.insert(schema.users).values({ id: 'alice', username: 'alice', passwordHash: 'x', createdAt: 1 }).run();
});

describe('parseDmSidebarPins', () => {
  it('trims, drops repeats and keeps the order', () => {
    expect(parseDmSidebarPins([' a ', 'channel:1', 'a'])).toEqual(['a', 'channel:1']);
  });

  it('refuses a non-array, a non-string, an empty key and a list past the limit', () => {
    expect(parseDmSidebarPins('a')).toBeNull();
    expect(parseDmSidebarPins([1])).toBeNull();
    expect(parseDmSidebarPins(['  '])).toBeNull();
    expect(parseDmSidebarPins(Array.from({ length: DM_SIDEBAR_PIN_LIMIT + 1 }, (_, i) => `k${i}`))).toBeNull();
  });
});

describe('writeDmSidebarPins', () => {
  it('stores the first write and reads it back', () => {
    expect(readDmSidebarPins('alice')).toBeNull();
    const { state, applied } = writeDmSidebarPins('alice', ['x'], 100);
    expect(applied).toBe(true);
    expect(state).toEqual({ pins: ['x'], updatedAt: 100 });
    expect(readDmSidebarPins('alice')).toEqual({ pins: ['x'], updatedAt: 100 });
  });

  it('keeps the newer write when an older one arrives (last writer wins)', () => {
    writeDmSidebarPins('alice', ['new'], 200);
    const { state, applied } = writeDmSidebarPins('alice', ['old'], 100);
    expect(applied).toBe(false);
    expect(state).toEqual({ pins: ['new'], updatedAt: 200 });
    expect(writeDmSidebarPins('alice', ['newer'], 300).state).toEqual({ pins: ['newer'], updatedAt: 300 });
  });
});
