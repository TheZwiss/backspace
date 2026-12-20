import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { and, eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_PINS_PER_CHANNEL } from '@backspace/shared';
import * as schema from '../db/schema.js';
import { setWorkerId, generateSnowflake } from '../utils/snowflake.js';
import {
  DEFAULT_EVERYONE_PERMISSIONS,
  PermissionBits,
  permissionsToString,
} from '@backspace/shared/src/permissions.js';
import { parseChannelSystemEvent } from '@backspace/shared/src/channelSystemEvents.js';
import { parseDmSystemEvent } from '@backspace/shared/src/dmSystemEvents.js';

setWorkerId(5);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let currentUserId = 'pinner';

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

const sendToUser = vi.fn();
const sendToChannel = vi.fn();
const sendToDmMembers = vi.fn();
vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    sendToUser: (...args: unknown[]) => sendToUser(...args),
    sendToChannel: (...args: unknown[]) => sendToChannel(...args),
    sendToSpace: vi.fn(),
    sendToDmMembers: (...args: unknown[]) => sendToDmMembers(...args),
    sendToRoom: vi.fn(),
    sendToAdmins: vi.fn(),
    getUserRoom: () => undefined,
    getRoom: () => undefined,
    getAllRooms: () => new Map(),
    getAllOnlineUserIds: () => [],
  },
}));

vi.mock('../utils/federationAuth.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/federationAuth.js')>();
  return { ...actual, getOurOrigin: () => 'https://local.test' };
});

let app: FastifyInstance;
const SPACE = 'space';
const CHANNEL = 'channel';
const OTHER_CHANNEL = 'other';
const PRIVATE_CHANNEL = 'private';
const PINNERS_ROLE = 'role-pinners';
const DM = 'dm-1';
const NOW = 1_800_000_000_000;

function applyMigrations(db: Database.Database): void {
  const dir = path.resolve(__dirname, '../../drizzle');
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    for (const sql of fs.readFileSync(path.join(dir, file), 'utf8').split(/-->\s*statement-breakpoint/)) {
      if (sql.trim()) sqlite.exec(sql);
    }
  }
  void db;
}

beforeEach(async () => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  applyMigrations(sqlite);
  testDb = drizzle(sqlite, { schema });
  for (const id of ['owner', 'pinner', 'reader', 'outsider']) {
    testDb.insert(schema.users).values({ id, username: id, passwordHash: 'test', createdAt: NOW }).run();
  }
  testDb.insert(schema.users).values({
    id: 'bob-replica', username: 'bob@peer.test', passwordHash: '!federation-replicated',
    homeUserId: 'bob', homeInstance: 'peer.test', createdAt: NOW,
  }).run();
  testDb.insert(schema.spaces).values({ id: SPACE, name: SPACE, ownerId: 'owner', createdAt: NOW }).run();
  testDb.insert(schema.roles).values({ id: SPACE, spaceId: SPACE, name: '@everyone', permissions: permissionsToString(DEFAULT_EVERYONE_PERMISSIONS), createdAt: NOW }).run();
  testDb.insert(schema.roles).values({ id: PINNERS_ROLE, spaceId: SPACE, name: 'Pinners', position: 1, permissions: permissionsToString(PermissionBits.PIN_MESSAGES), createdAt: NOW }).run();
  for (const userId of ['pinner', 'reader']) {
    testDb.insert(schema.spaceMembers).values({ spaceId: SPACE, userId, joinedAt: NOW }).run();
  }
  testDb.insert(schema.memberRoles).values({ spaceId: SPACE, userId: 'pinner', roleId: PINNERS_ROLE }).run();
  for (const id of [CHANNEL, OTHER_CHANNEL, PRIVATE_CHANNEL]) {
    testDb.insert(schema.channels).values({ id, spaceId: SPACE, name: id, type: 'text', createdAt: NOW }).run();
  }
  testDb.insert(schema.channelOverrides).values({
    channelId: PRIVATE_CHANNEL, targetType: 'role', targetId: SPACE, allow: '0', deny: permissionsToString(PermissionBits.VIEW_CHANNEL),
  }).run();

  testDb.insert(schema.dmChannels).values({ id: DM, federatedId: 'fed-dm-1', createdAt: NOW }).run();
  for (const userId of ['pinner', 'bob-replica']) {
    testDb.insert(schema.dmMembers).values({ dmChannelId: DM, userId }).run();
  }

  // The DM's other member is homed on a peer: pin changes are logged and queued for it.
  testDb.insert(schema.instanceSettings).values({ id: 1, federationRelayEnabled: 1, updatedAt: NOW }).run();
  testDb.insert(schema.federationPeers).values({ id: 'peer-1', origin: 'https://peer.test', status: 'active', hmacSecret: 'x', createdAt: NOW }).run();

  currentUserId = 'pinner';
  sendToUser.mockClear(); sendToChannel.mockClear(); sendToDmMembers.mockClear();
  app = Fastify();
  const { pinRoutes } = await import('./pins.js');
  await app.register(pinRoutes);
  await app.ready();
});
afterEach(async () => { await app.close(); sqlite.close(); });

function seedChannelMessage(channelId = CHANNEL, type: 'user' | 'system' = 'user', pinnedAt: number | null = null): string {
  const id = generateSnowflake();
  testDb.insert(schema.messages).values({ id, channelId, userId: 'reader', type, content: type === 'system' ? '{}' : 'hello', createdAt: NOW, pinnedAt }).run();
  return id;
}

function seedDmMessage(type: 'user' | 'system' = 'user'): string {
  const id = generateSnowflake();
  testDb.insert(schema.dmMessages).values({ id, dmChannelId: DM, userId: 'bob-replica', type, content: type === 'system' ? '{}' : 'hi there', createdAt: NOW, sourceInstance: 'https://peer.test', sourceMessageId: `src-${id}` }).run();
  return id;
}

function channelRow(id: string) {
  return testDb.select().from(schema.messages).where(eq(schema.messages.id, id)).get()!;
}

function systemRows(channelId: string) {
  return testDb.select().from(schema.messages)
    .where(and(eq(schema.messages.channelId, channelId), eq(schema.messages.type, 'system'))).all();
}

describe('pinning in a space channel', () => {
  it('refuses a member without PIN_MESSAGES and changes nothing', async () => {
    currentUserId = 'reader';
    const id = seedChannelMessage();
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'missing_permission' });
    expect(channelRow(id).pinnedAt).toBeNull();
    expect(sendToChannel).not.toHaveBeenCalled();
  });

  it('answers a channel the member cannot see as one that does not exist', async () => {
    const id = seedChannelMessage(PRIVATE_CHANNEL);
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${PRIVATE_CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'channel_not_found' });
  });

  it('refuses a message of another channel', async () => {
    const id = seedChannelMessage(OTHER_CHANNEL);
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'message_not_found' });
  });

  it('pins, writes the system row, announces both and marks the pin seen by its author', async () => {
    const id = seedChannelMessage();
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { messageId: string; pinnedAt: number; lastPinAt: number };
    expect(body.messageId).toBe(id);
    expect(body.lastPinAt).toBe(body.pinnedAt);
    expect(channelRow(id).pinnedAt).toBe(body.pinnedAt);

    const system = systemRows(CHANNEL);
    expect(system).toHaveLength(1);
    expect(system[0]!.userId).toBe('pinner');
    expect(parseChannelSystemEvent(system[0]!.content)).toEqual({ event: 'message_pinned', messageId: id });

    expect(sendToChannel).toHaveBeenCalledWith(SPACE, CHANNEL, expect.objectContaining({
      type: 'message_pin_updated', channelId: CHANNEL, messageId: id, pinnedAt: body.pinnedAt, lastPinAt: body.pinnedAt,
      systemMessage: expect.objectContaining({ id: system[0]!.id, type: 'system' }),
    }));
    const seen = testDb.select().from(schema.pinReadStates).where(eq(schema.pinReadStates.userId, 'pinner')).get();
    expect(seen?.seenAt).toBe(body.pinnedAt);
    expect(sendToUser).toHaveBeenCalledWith('pinner', { type: 'pins_ack', channelId: CHANNEL, seenAt: body.pinnedAt });
  });

  it('pinning a pinned message changes nothing', async () => {
    const id = seedChannelMessage(CHANNEL, 'user', NOW);
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ pinnedAt: NOW });
    expect(systemRows(CHANNEL)).toHaveLength(0);
    expect(sendToChannel).not.toHaveBeenCalled();
  });

  it('refuses to pin a system message', async () => {
    const id = seedChannelMessage(CHANNEL, 'system');
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'message_not_pinnable' });
  });

  it(`refuses a pin past ${MAX_PINS_PER_CHANNEL}`, async () => {
    for (let i = 0; i < MAX_PINS_PER_CHANNEL; i++) seedChannelMessage(CHANNEL, 'user', NOW + i);
    const id = seedChannelMessage();
    const res = await app.inject({ method: 'PUT', url: `/api/channels/${CHANNEL}/pins/${id}` });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'pin_limit_reached', details: { max: MAX_PINS_PER_CHANNEL } });
    expect(channelRow(id).pinnedAt).toBeNull();
  });

  it('lists pins newest first to readers, and unpins without a system row', async () => {
    const older = seedChannelMessage(CHANNEL, 'user', NOW);
    const newer = seedChannelMessage(CHANNEL, 'user', NOW + 10);
    seedChannelMessage();

    currentUserId = 'reader';
    const list = await app.inject({ method: 'GET', url: `/api/channels/${CHANNEL}/pins` });
    expect(list.statusCode).toBe(200);
    expect((list.json() as Array<{ id: string; pinnedAt: number }>).map(m => [m.id, m.pinnedAt])).toEqual([[newer, NOW + 10], [older, NOW]]);

    currentUserId = 'pinner';
    const res = await app.inject({ method: 'DELETE', url: `/api/channels/${CHANNEL}/pins/${newer}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ messageId: newer, pinnedAt: null, lastPinAt: NOW });
    expect(channelRow(newer).pinnedAt).toBeNull();
    expect(systemRows(CHANNEL)).toHaveLength(0);
    expect(sendToChannel).toHaveBeenCalledWith(SPACE, CHANNEL, {
      type: 'message_pin_updated', channelId: CHANNEL, messageId: newer, pinnedAt: null, lastPinAt: NOW,
    });
  });

  it('records the pins seen up to the newest pin on ack', async () => {
    seedChannelMessage(CHANNEL, 'user', NOW + 5_000_000_000);
    currentUserId = 'reader';
    const res = await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/pins/ack` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ seenAt: NOW + 5_000_000_000 });

    const { pinStatesForUser } = await import('../utils/pinStates.js');
    expect(pinStatesForUser('reader', [CHANNEL, OTHER_CHANNEL], [])).toEqual({
      [CHANNEL]: { lastPinAt: NOW + 5_000_000_000, seenAt: NOW + 5_000_000_000 },
    });
  });
});

describe('pinning in a DM', () => {
  it('lets any member pin, writes the system row and relays the pin in shared coordinates', async () => {
    const id = seedDmMessage();
    const res = await app.inject({ method: 'PUT', url: `/api/dm/${DM}/pins/${id}` });
    expect(res.statusCode).toBe(200);
    const { pinnedAt } = res.json() as { pinnedAt: number };

    const row = testDb.select().from(schema.dmMessages).where(eq(schema.dmMessages.id, id)).get()!;
    expect(row.pinnedAt).toBe(pinnedAt);
    expect(row.pinChangedAt).toBe(pinnedAt);
    const system = testDb.select().from(schema.dmMessages)
      .where(and(eq(schema.dmMessages.dmChannelId, DM), eq(schema.dmMessages.type, 'system'))).all();
    expect(system).toHaveLength(1);
    expect(parseDmSystemEvent(system[0]!.content)).toEqual({ event: 'message_pinned', messageId: id });

    expect(sendToDmMembers).toHaveBeenCalledWith(DM, expect.objectContaining({ type: 'message_pin_updated', messageId: id, pinnedAt }));
    expect(sendToDmMembers).toHaveBeenCalledWith(DM, expect.objectContaining({ type: 'dm_message_created' }));

    const pin = { messageId: `src-${id}`, messageHomeInstance: 'https://peer.test', homeUserId: 'pinner', homeInstance: 'https://local.test', at: pinnedAt };
    const logged = testDb.select().from(schema.federationMutationLog).all();
    expect(logged.map(r => [r.entityId, r.contextId, r.mutationType])).toEqual([[id, DM, 'pin_add']]);
    expect(JSON.parse(logged[0]!.payload!)).toEqual({ pin });
    const queued = testDb.select().from(schema.federationOutbox).all();
    expect(queued.map(r => [r.entityId, r.eventType])).toEqual([[`${id}:pin:${pinnedAt}`, 'pin_add']]);
    expect(JSON.parse(queued[0]!.payload)).toEqual({ pin });
  });

  it('refuses someone outside the conversation', async () => {
    currentUserId = 'outsider';
    const id = seedDmMessage();
    const res = await app.inject({ method: 'PUT', url: `/api/dm/${DM}/pins/${id}` });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'not_dm_member' });
  });

  it('unpins and relays the unpin, stamped after the pin', async () => {
    const id = seedDmMessage();
    const pinned = await app.inject({ method: 'PUT', url: `/api/dm/${DM}/pins/${id}` });
    const { pinnedAt } = pinned.json() as { pinnedAt: number };
    const res = await app.inject({ method: 'DELETE', url: `/api/dm/${DM}/pins/${id}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ messageId: id, pinnedAt: null, lastPinAt: null });
    const row = testDb.select().from(schema.dmMessages).where(eq(schema.dmMessages.id, id)).get()!;
    expect(row.pinnedAt).toBeNull();
    expect(row.pinChangedAt).toBeGreaterThan(pinnedAt);
    // One queue per message: the unpin replaces the pin not yet sent.
    const queued = testDb.select().from(schema.federationOutbox).all();
    expect(queued.map(r => [r.entityId, r.eventType])).toEqual([[`${id}:pin:${row.pinChangedAt}`, 'pin_remove']]);
  });

  it('refuses to pin a system message', async () => {
    const id = seedDmMessage('system');
    const res = await app.inject({ method: 'PUT', url: `/api/dm/${DM}/pins/${id}` });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'message_not_pinnable' });
  });
});
