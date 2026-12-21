import { describe, it, expect, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import {
  PermissionBits,
  permissionsToString,
  overrideSetVersion,
  overrideSetsMatch,
} from '@backspace/shared/src/permissions.js';

// A channel made in a category starts with a copy of the category's overrides,
// and `POST /channels/:id/overrides/sync` makes a channel's overrides a copy of
// its category's again (permissions.md, "Channels synced with their
// category"). The copy at creation changes no one's permissions; the sync is
// an override edit and is checked like one.

setWorkerId(1);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let currentUserId = 'owner';

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

vi.mock('../utils/auth.js', () => ({
  authenticate: async (req: { userId?: string }) => {
    req.userId = currentUserId;
  },
}));

interface SentEvent {
  type: string;
  channel?: { id: string; isPrivate?: boolean };
}

const sendToUser = vi.fn<(userId: string, event: SentEvent) => void>();
const checkVoicePermissions = vi.fn<(spaceId: string) => void>();

vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    addUserSpace: vi.fn(),
    announceSpaceAccessChange: vi.fn(),
    sendToSpace: vi.fn(),
    sendToChannel: vi.fn(),
    sendToUser: (userId: string, event: SentEvent) => sendToUser(userId, event),
    pushSpaceVoiceState: vi.fn(),
    getUserSpaceEntries: () => new Map([
      ['owner', new Set([SPACE_ID])],
      ['plain', new Set([SPACE_ID])],
    ]).entries(),
  },
}));

vi.mock('../ws/events.js', () => ({
  checkVoicePermissions: (spaceId: string) => checkVoicePermissions(spaceId),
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
const CATEGORY_ID = 'category-1';
const OTHER_CATEGORY_ID = 'category-2';
const CHANNEL_ID = 'channel-1';
const LOOSE_CHANNEL_ID = 'channel-loose';
const now = 1_700_000_000_000;

const VIEW = PermissionBits.VIEW_CHANNEL;
const SEND = PermissionBits.SEND_MESSAGES;
const EVERYONE_BITS = VIEW | SEND | PermissionBits.READ_MESSAGE_HISTORY;
// The lead manages roles and holds what @everyone holds, not MANAGE_MESSAGES.
const LEAD_BITS = PermissionBits.MANAGE_ROLES | PermissionBits.MANAGE_CHANNELS | EVERYONE_BITS;

let app: FastifyInstance;

function addUser(id: string, roleId?: string): void {
  testDb.insert(schema.users).values({ id, username: id, passwordHash: 'x', createdAt: now }).run();
  testDb.insert(schema.spaceMembers).values({ spaceId: SPACE_ID, userId: id, joinedAt: now }).run();
  if (roleId) testDb.insert(schema.memberRoles).values({ spaceId: SPACE_ID, userId: id, roleId }).run();
}

function as(userId: string): void {
  currentUserId = userId;
}

type Row = { targetType: string; targetId: string; allow: string; deny: string };

function categoryRow(targetType: string, targetId: string, allow: bigint | string, deny: bigint | string, categoryId = CATEGORY_ID): void {
  testDb.insert(schema.categoryOverrides).values({
    categoryId,
    targetType,
    targetId,
    allow: typeof allow === 'string' ? allow : permissionsToString(allow),
    deny: typeof deny === 'string' ? deny : permissionsToString(deny),
  }).run();
}

function channelRow(targetType: string, targetId: string, allow: bigint, deny: bigint, channelId = CHANNEL_ID): void {
  testDb.insert(schema.channelOverrides).values({
    channelId,
    targetType,
    targetId,
    allow: permissionsToString(allow),
    deny: permissionsToString(deny),
  }).run();
}

function channelRows(channelId: string): Row[] {
  return testDb.select().from(schema.channelOverrides)
    .where(eq(schema.channelOverrides.channelId, channelId)).all()
    .map(({ targetType, targetId, allow, deny }) => ({ targetType, targetId, allow, deny }))
    .sort((a, b) => `${a.targetType}:${a.targetId}`.localeCompare(`${b.targetType}:${b.targetId}`));
}

function categoryRows(categoryId: string): Row[] {
  return testDb.select().from(schema.categoryOverrides)
    .where(eq(schema.categoryOverrides.categoryId, categoryId)).all()
    .map(({ targetType, targetId, allow, deny }) => ({ targetType, targetId, allow, deny }));
}

beforeEach(async () => {
  sendToUser.mockClear();
  checkVoicePermissions.mockClear();
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  applyMigrations(sqlite);
  testDb = drizzle(sqlite, { schema });
  currentUserId = 'owner';

  testDb.insert(schema.users).values({ id: 'owner', username: 'owner', passwordHash: 'x', createdAt: now }).run();
  testDb.insert(schema.spaces).values({
    id: SPACE_ID, name: 'Space', ownerId: 'owner', inviteCode: 'code', visibility: 'public', createdAt: now,
  }).run();
  testDb.insert(schema.spaceMembers).values({ spaceId: SPACE_ID, userId: 'owner', joinedAt: now }).run();

  // Highest first: Top 3, Lead 2 (MANAGE_ROLES), Low 1, @everyone 0.
  testDb.insert(schema.roles).values([
    { id: SPACE_ID, spaceId: SPACE_ID, name: '@everyone', position: 0, permissions: permissionsToString(EVERYONE_BITS), createdAt: now },
    { id: 'r-top', spaceId: SPACE_ID, name: 'Top', position: 3, permissions: '0', createdAt: now },
    { id: 'r-lead', spaceId: SPACE_ID, name: 'Lead', position: 2, permissions: permissionsToString(LEAD_BITS), createdAt: now },
    { id: 'r-low', spaceId: SPACE_ID, name: 'Low', position: 1, permissions: '0', createdAt: now },
  ]).run();

  addUser('lead', 'r-lead');
  addUser('low', 'r-low');
  addUser('plain');

  testDb.insert(schema.channelCategories).values([
    { id: CATEGORY_ID, spaceId: SPACE_ID, name: 'staff', position: 0, createdAt: now },
    { id: OTHER_CATEGORY_ID, spaceId: SPACE_ID, name: 'open', position: 1, createdAt: now },
  ]).run();
  testDb.insert(schema.channels).values([
    { id: CHANNEL_ID, spaceId: SPACE_ID, name: 'general', type: 'text', position: 0, categoryId: CATEGORY_ID, createdAt: now },
    { id: LOOSE_CHANNEL_ID, spaceId: SPACE_ID, name: 'loose', type: 'text', position: 1, categoryId: null, createdAt: now },
  ]).run();

  const { channelRoutes } = await import('./channels.js');
  app = Fastify();
  await app.register(channelRoutes);
});

type Res = Awaited<ReturnType<FastifyInstance['inject']>>;

function createChannel(payload: Record<string, unknown>): Promise<Res> {
  return app.inject({ method: 'POST', url: `/api/spaces/${SPACE_ID}/channels`, payload });
}

function sync(channelId: string, payload?: Record<string, unknown>): Promise<Res> {
  return app.inject({
    method: 'POST',
    url: `/api/channels/${channelId}/overrides/sync`,
    payload: payload ?? { version: overrideSetVersion(channelRows(channelId)) },
  });
}

describe('channel created in a category', () => {
  it('starts with a copy of the category overrides', async () => {
    categoryRow('role', SPACE_ID, 0n, VIEW);
    categoryRow('role', 'r-low', VIEW | SEND, 0n);
    categoryRow('member', 'plain', 0n, SEND);

    const res = await createChannel({ name: 'secret', type: 'text', categoryId: CATEGORY_ID });
    expect(res.statusCode).toBe(201);
    const { id } = res.json<{ id: string }>();

    expect(overrideSetsMatch(channelRows(id), categoryRows(CATEGORY_ID))).toBe(true);
    expect(channelRows(id)).toHaveLength(3);
  });

  it('reports the copied privacy in the answer and in channel_created', async () => {
    categoryRow('role', SPACE_ID, 0n, VIEW);

    const res = await createChannel({ name: 'secret', type: 'text', categoryId: CATEGORY_ID });
    const body = res.json<{ id: string; isPrivate: boolean }>();
    expect(body.isPrivate).toBe(true);

    const created = sendToUser.mock.calls.filter(([, event]) => event.type === 'channel_created');
    // Only the owner can see it: @everyone is denied View Channels.
    expect(created.map(([userId]) => userId)).toEqual(['owner']);
    expect(created[0]![1].channel?.isPrivate).toBe(true);
  });

  it('changes no one\'s permissions', async () => {
    categoryRow('role', SPACE_ID, 0n, SEND);
    categoryRow('role', 'r-low', SEND, 0n);
    categoryRow('member', 'plain', PermissionBits.ADD_REACTIONS, VIEW);

    const { computePermissions } = await import('../utils/permissions.js');
    // A channel in the category with no overrides of its own: what the category alone gives.
    const bare = (await createChannel({ name: 'bare', type: 'text', categoryId: OTHER_CATEGORY_ID })).json<{ id: string }>().id;
    testDb.update(schema.channels).set({ categoryId: CATEGORY_ID }).where(eq(schema.channels.id, bare)).run();
    const copied = (await createChannel({ name: 'copied', type: 'text', categoryId: CATEGORY_ID })).json<{ id: string }>().id;

    expect(channelRows(bare)).toEqual([]);
    for (const userId of ['owner', 'lead', 'low', 'plain']) {
      expect(computePermissions(userId, SPACE_ID, copied)).toBe(computePermissions(userId, SPACE_ID, bare));
    }
  });

  it('copies bits in canonical form and leaves out rows that set nothing', async () => {
    categoryRow('role', 'r-low', `00${permissionsToString(SEND)}`, '0');
    categoryRow('role', 'r-lead', '0', '0');

    const { id } = (await createChannel({ name: 'canon', type: 'text', categoryId: CATEGORY_ID })).json<{ id: string }>();

    expect(channelRows(id)).toEqual([
      { targetType: 'role', targetId: 'r-low', allow: permissionsToString(SEND), deny: '0' },
    ]);
  });

  it('starts with no overrides outside a category', async () => {
    categoryRow('role', SPACE_ID, 0n, VIEW);

    const res = await createChannel({ name: 'loose-2', type: 'text' });
    const body = res.json<{ id: string; isPrivate: boolean }>();
    expect(channelRows(body.id)).toEqual([]);
    expect(body.isPrivate).toBe(false);
  });
});

describe('POST /api/channels/:id/overrides/sync', () => {
  it('replaces the channel overrides with a copy of the category ones', async () => {
    categoryRow('role', SPACE_ID, 0n, VIEW);
    categoryRow('role', 'r-low', VIEW, 0n);
    channelRow('role', 'r-low', SEND, 0n);
    channelRow('member', 'plain', VIEW, 0n);

    const res = await sync(CHANNEL_ID);
    expect(res.statusCode).toBe(200);
    expect(overrideSetsMatch(channelRows(CHANNEL_ID), categoryRows(CATEGORY_ID))).toBe(true);
    expect(res.json<{ version: string }>().version).toBe(overrideSetVersion(channelRows(CHANNEL_ID)));
    expect(checkVoicePermissions).toHaveBeenCalledWith(SPACE_ID);
    // `plain` lost the member allow and @everyone is denied: the channel goes away for them.
    expect(sendToUser).toHaveBeenCalledWith('plain', expect.objectContaining({ type: 'channel_deleted' }));
  });

  it('empties the channel overrides when the category has none', async () => {
    channelRow('role', 'r-low', SEND, 0n);

    expect((await sync(CHANNEL_ID)).statusCode).toBe(200);
    expect(channelRows(CHANNEL_ID)).toEqual([]);
  });

  it('refuses a sync made from an outdated copy of the channel overrides', async () => {
    categoryRow('role', 'r-low', VIEW, 0n);
    const stale = overrideSetVersion(channelRows(CHANNEL_ID));
    channelRow('role', 'r-low', SEND, 0n);

    const res = await sync(CHANNEL_ID, { version: stale });
    expect(res.statusCode).toBe(409);
    expect(res.json<{ code: string }>().code).toBe('overrides_conflict');
    expect(channelRows(CHANNEL_ID)).toEqual([
      { targetType: 'role', targetId: 'r-low', allow: permissionsToString(SEND), deny: '0' },
    ]);
  });

  it('needs a version', async () => {
    const res = await sync(CHANNEL_ID, {});
    expect(res.statusCode).toBe(400);
    expect(res.json<{ code: string }>().code).toBe('validation_failed');
  });

  it('refuses a channel that is in no category', async () => {
    const res = await sync(LOOSE_CHANNEL_ID);
    expect(res.statusCode).toBe(400);
    expect(res.json<{ code: string }>().code).toBe('channel_not_in_category');
  });

  it('answers 404 for an unknown channel', async () => {
    const res = await sync('nope', { version: 'x' });
    expect(res.statusCode).toBe(404);
  });

  it('needs MANAGE_ROLES', async () => {
    as('low');
    const res = await sync(CHANNEL_ID);
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('missing_permission');
  });

  it('lets a manager sync rows on roles below them', async () => {
    categoryRow('role', 'r-low', VIEW | SEND, 0n);
    as('lead');

    expect((await sync(CHANNEL_ID)).statusCode).toBe(200);
    expect(overrideSetsMatch(channelRows(CHANNEL_ID), categoryRows(CATEGORY_ID))).toBe(true);
  });

  it('refuses to change a row on a role at or above the manager (role hierarchy)', async () => {
    categoryRow('role', 'r-top', 0n, SEND);
    as('lead');

    const res = await sync(CHANNEL_ID);
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('role_hierarchy');
    expect(channelRows(CHANNEL_ID)).toEqual([]);
  });

  it('leaves alone a row on a higher role that is already the same', async () => {
    categoryRow('role', 'r-top', 0n, SEND);
    categoryRow('role', 'r-low', VIEW, 0n);
    channelRow('role', 'r-top', 0n, SEND);
    as('lead');

    expect((await sync(CHANNEL_ID)).statusCode).toBe(200);
    expect(overrideSetsMatch(channelRows(CHANNEL_ID), categoryRows(CATEGORY_ID))).toBe(true);
  });

  it('refuses to set a bit the manager does not hold (held-bits rule)', async () => {
    categoryRow('role', 'r-low', 0n, PermissionBits.MANAGE_MESSAGES);
    as('lead');

    const res = await sync(CHANNEL_ID);
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('cannot_deny_unowned_permissions');
    expect(channelRows(CHANNEL_ID)).toEqual([]);
  });

  it('refuses to clear a bit the manager does not hold (held-bits rule)', async () => {
    channelRow('role', 'r-low', PermissionBits.MANAGE_MESSAGES, 0n);
    as('lead');

    const res = await sync(CHANNEL_ID);
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('cannot_change_unowned_permissions');
    expect(channelRows(CHANNEL_ID)).toHaveLength(1);
  });
});
