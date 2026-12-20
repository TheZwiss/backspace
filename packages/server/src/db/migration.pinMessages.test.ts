import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PermissionBits } from '@backspace/shared/src/permissions.js';

/**
 * Migration 0032: pinned messages. Before it, MANAGE_MESSAGES was what let a
 * member pin (as it was on Discord), so PIN_MESSAGES (bit 17) takes the value
 * of MANAGE_MESSAGES (bit 11) in every stored permissions value: roles, and
 * the allow and deny of channel and category overrides. Whoever could pin
 * still can, in the same channels, and nobody else can. Values the migration
 * cannot read as a canonical decimal are left for the boot normalisation.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../drizzle');
const TAG = '0032_pinned_messages';

const MANAGE = PermissionBits.MANAGE_MESSAGES;
const PIN = PermissionBits.PIN_MESSAGES;
const SEND = PermissionBits.SEND_MESSAGES;

function statementsOf(file: string): string[] {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    .split(/-->\s*statement-breakpoint/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

function applyUpTo(db: Database.Database, tag: string): void {
  for (const file of fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort()) {
    if (file.startsWith(tag)) return;
    for (const stmt of statementsOf(file)) db.exec(stmt);
  }
  throw new Error(`migration ${tag} not found`);
}

let db: Database.Database;

beforeEach(() => {
  db = new Database(':memory:');
  applyUpTo(db, TAG);
  db.prepare("INSERT INTO users (id, username, password_hash, created_at) VALUES ('owner', 'owner', 'x', 1)").run();
  db.prepare("INSERT INTO spaces (id, name, owner_id, created_at) VALUES ('space', 'space', 'owner', 1)").run();
  db.prepare("INSERT INTO channels (id, space_id, name, type, created_at) VALUES ('chan', 'space', 'general', 'text', 1)").run();
  db.prepare("INSERT INTO channel_categories (id, space_id, name, created_at) VALUES ('cat', 'space', 'cat', 1)").run();
});

function migrate(): void {
  for (const stmt of statementsOf(`${TAG}.sql`)) db.exec(stmt);
}

function addRole(id: string, permissions: string): void {
  db.prepare("INSERT INTO roles (id, space_id, name, permissions, created_at) VALUES (?, 'space', ?, ?, 1)").run(id, id, permissions);
}

function role(id: string): string {
  return (db.prepare('SELECT permissions FROM roles WHERE id = ?').get(id) as { permissions: string }).permissions;
}

describe('migration 0032 gives PIN_MESSAGES to whoever held MANAGE_MESSAGES', () => {
  it('adds the bit to roles with MANAGE_MESSAGES and leaves the others', () => {
    addRole('mods', String(MANAGE | SEND));
    addRole('members', String(SEND));
    addRole('empty', '0');
    migrate();
    expect(role('mods')).toBe(String(MANAGE | SEND | PIN));
    expect(role('members')).toBe(String(SEND));
    expect(role('empty')).toBe('0');
  });

  it('mirrors overrides in allow and in deny, so every channel answers as before', () => {
    const insert = (table: string, key: string, keyValue: string, targetId: string, allow: bigint, deny: bigint) =>
      db.prepare(`INSERT INTO ${table} (${key}, target_type, target_id, allow, deny) VALUES (?, 'role', ?, ?, ?)`)
        .run(keyValue, targetId, String(allow), String(deny));
    insert('channel_overrides', 'channel_id', 'chan', 'space', 0n, MANAGE);
    insert('channel_overrides', 'channel_id', 'chan', 'mods', MANAGE | SEND, 0n);
    insert('category_overrides', 'category_id', 'cat', 'space', SEND, MANAGE);
    migrate();
    const rows = db.prepare('SELECT target_id AS t, allow, deny FROM channel_overrides ORDER BY target_id').all();
    expect(rows).toEqual([
      { t: 'mods', allow: String(MANAGE | SEND | PIN), deny: '0' },
      { t: 'space', allow: '0', deny: String(MANAGE | PIN) },
    ]);
    expect(db.prepare('SELECT allow, deny FROM category_overrides').get()).toEqual({ allow: String(SEND), deny: String(MANAGE | PIN) });
  });

  it('clears a stray bit 17 without MANAGE_MESSAGES, leaves every other bit, and leaves values it cannot read', () => {
    addRole('stray', String(SEND | PIN));
    addRole('bit16', String(MANAGE | (1n << 16n)));
    addRole('hex', '0x800');
    addRole('legacy', '["MANAGE_MESSAGES"]');
    migrate();
    expect(role('stray')).toBe(String(SEND));
    expect(role('bit16')).toBe(String(MANAGE | (1n << 16n) | PIN));
    expect(role('hex')).toBe('0x800');
    expect(role('legacy')).toBe('["MANAGE_MESSAGES"]');
  });

  it('adds the pin columns, their indexes and the pin read state table', () => {
    migrate();
    const columns = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(c => c.name);
    expect(columns('messages')).toContain('pinned_at');
    expect(columns('dm_messages')).toEqual(expect.arrayContaining(['pinned_at', 'pin_changed_at']));
    expect(columns('pin_read_states')).toEqual(['user_id', 'channel_id', 'seen_at']);
    const indexes = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>).map(r => r.name);
    expect(indexes).toEqual(expect.arrayContaining(['idx_messages_channel_pinned', 'idx_dm_messages_channel_pinned']));
  });
});
