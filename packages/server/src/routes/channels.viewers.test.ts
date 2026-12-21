import { describe, it, expect, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import { PermissionBits, permissionsToString } from '@backspace/shared/src/permissions.js';

// A channel's member list shows the members who can see it, and for a voice
// channel those who can also join it (permissions.md, "Channel viewers").
// `computeChannelViewers` resolves every member at once through the same
// algorithm as `computePermissions`; these tests hold it to the per-member
// answer on a space that exercises every tier, and check the route's gate.

setWorkerId(1);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let asUser = 'owner';

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

vi.mock('../utils/auth.js', () => ({
  authenticate: async (req: { userId?: string }) => {
    req.userId = asUser;
  },
}));

vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    addUserSpace: vi.fn(),
    announceSpaceAccessChange: vi.fn(),
    sendToSpace: vi.fn(),
    sendToChannel: vi.fn(),
    sendToUser: vi.fn(),
    pushSpaceVoiceState: vi.fn(),
    getUserSpaceEntries: () => new Map<string, Set<string>>().entries(),
  },
}));

vi.mock('../ws/events.js', () => ({
  checkVoicePermissions: vi.fn(),
}));

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sqlText = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    for (const stmt of sqlText.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

const SPACE_ID = 'space-1';
const OTHER_SPACE_ID = 'space-2';
const STAFF_CATEGORY = 'cat-staff';
const PUBLIC_TEXT = 'text-public';
const STAFF_TEXT = 'text-staff';
const STAFF_VOICE = 'voice-staff';
const MUTED_VOICE = 'voice-muted';
const now = 1_700_000_000_000;
const VIEW = PermissionBits.VIEW_CHANNEL;
const CONNECT = PermissionBits.CONNECT;
const str = permissionsToString;

// Members:
// owner       space owner, no role
// staff       role "staff" (allowed in the staff category)
// guest       no role
// invited     no role, member override allowing VIEW on STAFF_TEXT
// banished    role "staff", member override denying VIEW on the staff category
// boss        role "admins" (ADMINISTRATOR)
// instadmin   instance admin, no role
// outsider    not a member (owns another space)
const MEMBERS = ['owner', 'staff', 'guest', 'invited', 'banished', 'boss', 'instadmin'];

let app: FastifyInstance;

beforeEach(async () => {
  asUser = 'owner';
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  applyMigrations(sqlite);
  testDb = drizzle(sqlite, { schema });

  for (const id of [...MEMBERS, 'outsider']) {
    testDb.insert(schema.users).values({
      id, username: id, passwordHash: 'x', isAdmin: id === 'instadmin' ? 1 : 0, createdAt: now,
    }).run();
  }
  testDb.insert(schema.spaces).values([
    { id: SPACE_ID, name: 'Space', ownerId: 'owner', inviteCode: 'code', visibility: 'public', createdAt: now },
    { id: OTHER_SPACE_ID, name: 'Other', ownerId: 'outsider', inviteCode: 'code-2', visibility: 'public', createdAt: now },
  ]).run();
  for (const userId of MEMBERS) {
    testDb.insert(schema.spaceMembers).values({ spaceId: SPACE_ID, userId, joinedAt: now }).run();
  }
  testDb.insert(schema.spaceMembers).values({ spaceId: OTHER_SPACE_ID, userId: 'outsider', joinedAt: now }).run();
  testDb.insert(schema.roles).values([
    { id: SPACE_ID, spaceId: SPACE_ID, name: '@everyone', position: 0, permissions: str(VIEW | CONNECT | PermissionBits.SEND_MESSAGES), createdAt: now },
    { id: 'role-staff', spaceId: SPACE_ID, name: 'staff', position: 1, permissions: '0', createdAt: now },
    { id: 'role-admins', spaceId: SPACE_ID, name: 'admins', position: 2, permissions: str(PermissionBits.ADMINISTRATOR), createdAt: now },
    { id: OTHER_SPACE_ID, spaceId: OTHER_SPACE_ID, name: '@everyone', position: 0, permissions: str(VIEW), createdAt: now },
  ]).run();
  testDb.insert(schema.memberRoles).values([
    { spaceId: SPACE_ID, userId: 'staff', roleId: 'role-staff' },
    { spaceId: SPACE_ID, userId: 'banished', roleId: 'role-staff' },
    { spaceId: SPACE_ID, userId: 'boss', roleId: 'role-admins' },
  ]).run();
  testDb.insert(schema.channelCategories).values(
    { id: STAFF_CATEGORY, spaceId: SPACE_ID, name: 'staff', position: 0, createdAt: now },
  ).run();
  testDb.insert(schema.channels).values([
    { id: PUBLIC_TEXT, spaceId: SPACE_ID, name: 'general', type: 'text', position: 0, categoryId: null, createdAt: now },
    { id: STAFF_TEXT, spaceId: SPACE_ID, name: 'staff-chat', type: 'text', position: 1, categoryId: STAFF_CATEGORY, createdAt: now },
    { id: STAFF_VOICE, spaceId: SPACE_ID, name: 'staff-voice', type: 'voice', position: 2, categoryId: STAFF_CATEGORY, createdAt: now },
    { id: MUTED_VOICE, spaceId: SPACE_ID, name: 'stage', type: 'voice', position: 3, categoryId: null, createdAt: now },
  ]).run();
  // Private staff category: @everyone denied, staff allowed, `banished` denied.
  testDb.insert(schema.categoryOverrides).values([
    { categoryId: STAFF_CATEGORY, targetType: 'role', targetId: SPACE_ID, allow: '0', deny: str(VIEW) },
    { categoryId: STAFF_CATEGORY, targetType: 'role', targetId: 'role-staff', allow: str(VIEW), deny: '0' },
    { categoryId: STAFF_CATEGORY, targetType: 'member', targetId: 'banished', allow: '0', deny: str(VIEW) },
  ]).run();
  testDb.insert(schema.channelOverrides).values([
    // `invited` is let into the staff text channel only.
    { channelId: STAFF_TEXT, targetType: 'member', targetId: 'invited', allow: str(VIEW), deny: '0' },
    // Staff may see the staff voice channel but not join it.
    { channelId: STAFF_VOICE, targetType: 'role', targetId: 'role-staff', allow: '0', deny: str(CONNECT) },
    // Everyone sees the stage, nobody without a grant joins it.
    { channelId: MUTED_VOICE, targetType: 'role', targetId: SPACE_ID, allow: '0', deny: str(CONNECT) },
  ]).run();

  const { channelRoutes } = await import('./channels.js');
  app = Fastify();
  await app.register(channelRoutes);
});

describe('computeChannelViewers', () => {
  it('lists exactly the members computePermissions gives the required bits, on every channel', async () => {
    const { computeChannelViewers, computePermissions, channelViewerRequirement } = await import('../utils/permissions.js');
    for (const [channelId, type] of [[PUBLIC_TEXT, 'text'], [STAFF_TEXT, 'text'], [STAFF_VOICE, 'voice'], [MUTED_VOICE, 'voice']] as const) {
      const required = channelViewerRequirement(type);
      const expected = MEMBERS.filter((userId) => (computePermissions(userId, SPACE_ID, channelId) & required) === required);
      expect(computeChannelViewers(channelId)?.sort()).toEqual(expected.sort());
    }
  });

  it('applies the category, role, member and admin tiers', async () => {
    const { computeChannelViewers } = await import('../utils/permissions.js');
    expect(computeChannelViewers(PUBLIC_TEXT)?.sort()).toEqual([...MEMBERS].sort());
    expect(computeChannelViewers(STAFF_TEXT)?.sort()).toEqual(['boss', 'instadmin', 'invited', 'owner', 'staff']);
    // Staff see the voice channel but are denied CONNECT there.
    expect(computeChannelViewers(STAFF_VOICE)?.sort()).toEqual(['boss', 'instadmin', 'owner']);
    expect(computeChannelViewers(MUTED_VOICE)?.sort()).toEqual(['boss', 'instadmin', 'owner']);
  });

  it('counts an assignment whose role row is gone by its overrides only', async () => {
    const { computeChannelViewers, computePermissions } = await import('../utils/permissions.js');
    sqlite.pragma('foreign_keys = OFF');
    testDb.insert(schema.memberRoles).values({ spaceId: SPACE_ID, userId: 'guest', roleId: 'role-deleted' }).run();
    testDb.insert(schema.channelOverrides).values(
      { channelId: STAFF_TEXT, targetType: 'role', targetId: 'role-deleted', allow: str(VIEW), deny: '0' },
    ).run();
    expect(computeChannelViewers(STAFF_TEXT)).toContain('guest');
    expect(computePermissions('guest', SPACE_ID, STAFF_TEXT) & VIEW).toBe(VIEW);
  });

  it('is null for a channel that does not exist', async () => {
    const { computeChannelViewers } = await import('../utils/permissions.js');
    expect(computeChannelViewers('nope')).toBeNull();
  });
});

describe('GET /api/channels/:id/viewers', () => {
  it('answers the list to a member who can see the channel', async () => {
    asUser = 'staff';
    const res = await app.inject({ method: 'GET', url: `/api/channels/${STAFF_TEXT}/viewers` });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { channelId: string; userIds: string[] };
    expect(body.channelId).toBe(STAFF_TEXT);
    expect(body.userIds.sort()).toEqual(['boss', 'instadmin', 'invited', 'owner', 'staff']);
  });

  it('refuses a member who cannot see the channel', async () => {
    asUser = 'guest';
    const res = await app.inject({ method: 'GET', url: `/api/channels/${STAFF_TEXT}/viewers` });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'missing_permission' });
  });

  it('refuses a user who is not a member of the space', async () => {
    asUser = 'outsider';
    const res = await app.inject({ method: 'GET', url: `/api/channels/${PUBLIC_TEXT}/viewers` });
    expect(res.statusCode).toBe(403);
  });

  it('answers 404 for an unknown channel', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/channels/nope/viewers' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'channel_not_found' });
  });
});
