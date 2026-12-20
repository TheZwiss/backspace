import { DEFAULT_OWNER_DISPLAY } from '@backspace/shared';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Fastify, { type FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../db/schema.js';
import { PermissionBits } from '../utils/permissions.js';
import { setWorkerId } from '../utils/snowflake.js';

setWorkerId(1);
let sqlite: Database.Database;
let testDb: ReturnType<typeof drizzle<typeof schema>>;
let app: FastifyInstance;
let currentUserId = 'owner';
const sendToSpace = vi.fn();
vi.mock('../db/index.js', () => ({ getDb: () => testDb, getRawDb: () => sqlite, schema }));
vi.mock('../utils/auth.js', () => ({ authenticate: async (req: { userId?: string }) => { req.userId = currentUserId; } }));
vi.mock('../ws/handler.js', () => ({ connectionManager: { announceSpaceAccessChange: vi.fn(), sendToSpace: (...args: unknown[]) => sendToSpace(...args) } }));

beforeEach(async () => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle');
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
  }
  testDb = drizzle(sqlite, { schema });
  currentUserId = 'owner';
  sendToSpace.mockClear();
  for (const id of ['owner', 'manager', 'member', 'outsider']) {
    testDb.insert(schema.users).values({ id, username: id, passwordHash: 'x', createdAt: 1 }).run();
  }
  for (const id of ['space', 'other-space']) {
    testDb.insert(schema.spaces).values({ id, name: id, ownerId: 'owner', createdAt: 1 }).run();
    for (const userId of ['owner', 'manager', 'member']) {
      testDb.insert(schema.spaceMembers).values({ spaceId: id, userId, joinedAt: 1 }).run();
    }
  }
  testDb.insert(schema.roles).values({ id: 'manager-role', spaceId: 'space', name: 'Manager', permissions: PermissionBits.MANAGE_SPACE.toString(), position: 1, createdAt: 1 }).run();
  testDb.insert(schema.memberRoles).values({ spaceId: 'space', userId: 'manager', roleId: 'manager-role' }).run();
  testDb.insert(schema.roles).values({ id: 'space', spaceId: 'space', name: '@everyone', permissions: '0', position: 0, createdAt: 1 }).run();
  const { spaceRoutes } = await import('./spaces.js');
  app = Fastify();
  await app.register(spaceRoutes);
});

afterEach(async () => {
  await app.close();
  sqlite.close();
});

const update = (ownerDisplay: unknown) => app.inject({ method: 'PATCH', url: '/api/spaces/space', payload: { ownerDisplay } });
const stored = () => testDb.select().from(schema.spaces).where(eq(schema.spaces.id, 'space')).get()!;

describe('space owner display', () => {
  it('serves the defaults until the owner changes them', async () => {
    currentUserId = 'member';
    expect((await app.inject('/api/spaces/space')).json().ownerDisplay).toEqual(DEFAULT_OWNER_DISPLAY);
  });

  it('stores a partial change, keeps the other fields, and broadcasts it', async () => {
    const response = await update({ hoisted: false, color: '#A1B2C3' });
    expect(response.statusCode).toBe(200);
    const expected = { ...DEFAULT_OWNER_DISPLAY, hoisted: false, color: '#a1b2c3' };
    expect(response.json().ownerDisplay).toEqual(expected);
    expect(sendToSpace).toHaveBeenCalledWith('space', { type: 'space_updated', space: expect.objectContaining({ ownerDisplay: expected }) });
    expect((await update({ crown: true, mentionable: true, colorOverridesRoles: true })).json().ownerDisplay)
      .toEqual({ hoisted: false, color: '#a1b2c3', colorOverridesRoles: true, crown: true, mentionable: true });
    expect((await update({ color: null })).json().ownerDisplay.color).toBeNull();
  });

  it('is the owner\'s alone, even for MANAGE_SPACE holders', async () => {
    currentUserId = 'manager';
    const response = await update({ crown: true });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('space_owner_only');
    expect(stored().ownerCrown).toBe(0);
  });

  it.each([
    ['an empty object', {}],
    ['an unknown field', { hoist: false }],
    ['a non-boolean switch', { crown: 'yes' }],
    ['a colour that is not #rrggbb', { color: 'red' }],
    ['a short colour', { color: '#abc' }],
    ['an array', []],
    ['a string', 'hoisted'],
  ])('refuses %s without writing', async (_label, value) => {
    const response = await update(value);
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe('space_owner_display_invalid');
    expect(stored()).toMatchObject({ ownerHoisted: 1, ownerColor: null, ownerCrown: 0 });
  });

  it('resets on an ownership transfer, like the owner title', async () => {
    await update({ hoisted: false, color: '#123456', crown: true, mentionable: true, colorOverridesRoles: true });
    const response = await app.inject({ method: 'PATCH', url: '/api/spaces/space/transfer-ownership', payload: { newOwnerId: 'member' } });
    expect(response.statusCode).toBe(200);
    currentUserId = 'member';
    expect((await app.inject('/api/spaces/space')).json().ownerDisplay).toEqual(DEFAULT_OWNER_DISPLAY);
  });
});

describe('mentionable roles', () => {
  const createRole = (payload: object) => app.inject({ method: 'POST', url: '/api/spaces/space/roles', payload });
  const patchRole = (roleId: string, payload: object) => app.inject({ method: 'PATCH', url: '/api/spaces/space/roles/' + roleId, payload });

  it('creates a role mentionable or not, and serves the flag to every member', async () => {
    const open = await createRole({ name: 'Open', mentionable: true });
    expect(open.statusCode).toBe(201);
    expect(open.json().mentionable).toBe(true);
    expect((await createRole({ name: 'Closed' })).json().mentionable).toBe(false);
    currentUserId = 'member';
    const roles = (await app.inject('/api/spaces/space')).json().roles as { name: string; mentionable: boolean }[];
    expect(roles.find((r) => r.name === 'Open')?.mentionable).toBe(true);
    expect(roles.find((r) => r.name === 'Closed')?.mentionable).toBe(false);
  });

  it('switches the flag on an existing role', async () => {
    const response = await patchRole('manager-role', { mentionable: true });
    expect(response.statusCode).toBe(200);
    expect(response.json().mentionable).toBe(true);
    expect((await patchRole('manager-role', { mentionable: false })).json().mentionable).toBe(false);
  });

  it('refuses a non-boolean flag and a mentionable @everyone', async () => {
    expect((await createRole({ name: 'Bad', mentionable: 1 })).json().code).toBe('field_not_boolean');
    expect((await patchRole('manager-role', { mentionable: 'yes' })).json().code).toBe('field_not_boolean');
    const everyone = await patchRole('space', { mentionable: true });
    expect(everyone.statusCode).toBe(400);
    expect(everyone.json().code).toBe('everyone_role_not_mentionable');
  });

  it('needs MANAGE_ROLES like any other role edit', async () => {
    currentUserId = 'manager';
    const response = await patchRole('manager-role', { mentionable: true });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('missing_permission');
  });
});

describe('roles shown apart in the member list', () => {
  const createRole = (payload: object) => app.inject({ method: 'POST', url: '/api/spaces/space/roles', payload });
  const patchRole = (roleId: string, payload: object) => app.inject({ method: 'PATCH', url: '/api/spaces/space/roles/' + roleId, payload });

  it('keeps a role from before the setting shown, and starts a new one hidden unless asked', async () => {
    // manager-role is inserted without the column, as the migration leaves existing rows.
    currentUserId = 'member';
    const roles = (await app.inject('/api/spaces/space')).json().roles as { id: string; hoisted: boolean }[];
    expect(roles.find((r) => r.id === 'manager-role')?.hoisted).toBe(true);
    expect(roles.find((r) => r.id === 'space')?.hoisted).toBe(false);
    currentUserId = 'owner';
    expect((await createRole({ name: 'Quiet' })).json().hoisted).toBe(false);
    expect((await createRole({ name: 'Loud', hoisted: true })).json().hoisted).toBe(true);
  });

  it('serves the flag on member rows, which the member list groups by', async () => {
    currentUserId = 'member';
    const members = (await app.inject('/api/spaces/space/members')).json() as { userId: string; roles: { hoisted: boolean }[] }[];
    expect(members.find((m) => m.userId === 'manager')?.roles[0]?.hoisted).toBe(true);
  });

  it('switches the flag, and refuses a non-boolean and a shown @everyone', async () => {
    expect((await patchRole('manager-role', { hoisted: false })).json().hoisted).toBe(false);
    expect((await patchRole('manager-role', { hoisted: 'no' })).json().code).toBe('field_not_boolean');
    expect((await createRole({ name: 'Bad', hoisted: 1 })).json().code).toBe('field_not_boolean');
    const everyone = await patchRole('space', { hoisted: true });
    expect(everyone.statusCode).toBe(400);
    expect(everyone.json().code).toBe('everyone_role_not_hoistable');
  });
});

vi.mock('../ws/events.js', () => ({ checkVoicePermissions: vi.fn() }));
