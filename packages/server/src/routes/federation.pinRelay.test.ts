import { describe, it, expect, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { and, eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { FederationRelayEvent, FederationSyncResponse } from '@backspace/shared';
import { parseDmSystemEvent } from '@backspace/shared/src/dmSystemEvents.js';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import { signRequest } from '../utils/federationAuth.js';

setWorkerId(6);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * DM pins across instances (federation.md, "Pin Relay"). Two instances in one
 * process, as in federation.syncReactionCoords.test.ts: HOME, where alice is
 * native, and ORBIT, where bob is. The message is bob's, native on ORBIT
 * (`msg-on-orbit`); HOME holds a relayed copy of it (`copy-on-home`).
 *
 * alice pins and unpins on HOME through the real routes. The events HOME
 * queues are delivered to ORBIT the way the outbox worker sends them, and
 * ORBIT also pulls HOME's mutation log through HOME's real sync endpoint.
 */

type TestDb = ReturnType<typeof drizzle<typeof schema>>;

interface Instance {
  origin: string;
  sqlite: Database.Database;
  db: TestDb;
}

const HOME_ORIGIN = 'https://home.test';
const ORBIT_ORIGIN = 'https://orbit.test';
const SECRET = 'c'.repeat(64);

let current: Instance;
let currentUserId = 'alice';

vi.mock('../db/index.js', () => ({
  getDb: () => current.db,
  getRawDb: () => current.sqlite,
  schema,
}));

vi.mock('../utils/federationAuth.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/federationAuth.js')>();
  return { ...actual, getOurOrigin: () => current.origin };
});

vi.mock('../utils/auth.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/auth.js')>();
  return {
    ...actual,
    authenticate: async (req: { userId?: string }) => {
      req.userId = currentUserId;
    },
  };
});

function applyMigrations(db: Database.Database): void {
  const dir = path.resolve(__dirname, '../../drizzle');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    for (const stmt of fs.readFileSync(path.join(dir, f), 'utf8').split(/-->\s*statement-breakpoint/)) {
      if (stmt.trim()) db.exec(stmt);
    }
  }
}

function makeInstance(origin: string, peerOrigin: string): Instance {
  const sqlite = new Database(':memory:');
  const db = drizzle(sqlite, { schema });
  applyMigrations(sqlite);
  db.insert(schema.instanceSettings).values({ id: 1, federationRelayEnabled: 1, updatedAt: 1 }).run();
  db.insert(schema.federationPeers).values({
    id: `peer-${peerOrigin}`, origin: peerOrigin, hmacSecret: SECRET, status: 'active', createdAt: Date.now(),
  }).run();
  return { origin, sqlite, db };
}

function seedUser(db: TestDb, row: Partial<typeof schema.users.$inferInsert> & { id: string; username: string }): void {
  db.insert(schema.users).values({ passwordHash: '!federation-replicated', createdAt: 1, ...row } as typeof schema.users.$inferInsert).run();
}

function seedDm(db: TestDb, channelId: string, memberIds: string[]): void {
  db.insert(schema.dmChannels).values({ id: channelId, federatedId: 'fed-alice-bob', createdAt: 1 }).run();
  for (const userId of memberIds) db.insert(schema.dmMembers).values({ dmChannelId: channelId, userId, closed: 0 }).run();
}

let home: Instance;
let orbit: Instance;
let app: FastifyInstance;

async function buildApp(): Promise<FastifyInstance> {
  const server = Fastify({ logger: false });
  const { _resetLookupRateBuckets, federationRoutes } = await import('./federation.js');
  const { pinRoutes } = await import('./pins.js');
  _resetLookupRateBuckets();
  await server.register(federationRoutes);
  await server.register(pinRoutes);
  await server.ready();
  return server;
}

/** alice pins or unpins HOME's copy through HOME's route. */
async function aliceOnHome(method: 'PUT' | 'DELETE'): Promise<void> {
  current = home;
  currentUserId = 'alice';
  const res = await app.inject({ method, url: '/api/dm/ch-home/pins/copy-on-home' });
  expect(res.statusCode).toBe(200);
}

/** HOME's queued pin events as the outbox worker sends them (`buildRelayEvents`). */
function homeOutbox(): FederationRelayEvent[] {
  return home.db.select().from(schema.federationOutbox).all()
    .filter(row => row.eventType === 'pin_add' || row.eventType === 'pin_remove')
    .map(row => ({
      eventType: row.eventType as FederationRelayEvent['eventType'],
      contextType: 'dm',
      messageId: row.entityId,
      encryptionVersion: 0,
      timestamp: row.createdAt,
      dmChannelId: row.contextId ?? undefined,
      pin: (JSON.parse(row.payload) as Pick<FederationRelayEvent, 'pin'>).pin,
    }));
}

async function orbitApplies(events: FederationRelayEvent[]) {
  current = orbit;
  const { processRelayEvents } = await import('./federation.js');
  return processRelayEvents(events, HOME_ORIGIN, HOME_ORIGIN, orbit.db);
}

async function orbitPullsFromHome(): Promise<FederationRelayEvent[]> {
  current = home;
  const body = JSON.stringify({ sinceTimestamp: 0, limit: 100 });
  const timestamp = Date.now();
  const nonce = randomUUID();
  const res = await app.inject({
    method: 'POST',
    url: '/api/federation/sync',
    headers: {
      'X-Federation-Origin': ORBIT_ORIGIN,
      'X-Federation-Timestamp': String(timestamp),
      'X-Federation-Nonce': nonce,
      'X-Federation-Signature': `sha256=${signRequest(body, SECRET, timestamp, nonce)}`,
      'Content-Type': 'application/json',
    },
    payload: body,
  });
  expect(res.statusCode).toBe(200);
  return (JSON.parse(res.body) as FederationSyncResponse).events.filter(e => e.eventType === 'pin_add' || e.eventType === 'pin_remove');
}

function orbitMessage() {
  return orbit.db.select().from(schema.dmMessages).where(eq(schema.dmMessages.id, 'msg-on-orbit')).get()!;
}

function orbitPinRows() {
  return orbit.db.select().from(schema.dmMessages)
    .where(and(eq(schema.dmMessages.dmChannelId, 'ch-orbit'), eq(schema.dmMessages.type, 'system')))
    .all()
    .map(row => ({ userId: row.userId, event: parseDmSystemEvent(row.content) }));
}

beforeEach(async () => {
  home = makeInstance(HOME_ORIGIN, ORBIT_ORIGIN);
  seedUser(home.db, { id: 'alice', username: 'alice', passwordHash: 'real-hash', homeInstance: null });
  seedUser(home.db, { id: 'carol', username: 'carol', passwordHash: 'real-hash', homeInstance: null });
  seedUser(home.db, { id: 'bob-on-home', username: 'bob@orbit.test', homeInstance: 'orbit.test', homeUserId: 'bob' });
  seedDm(home.db, 'ch-home', ['alice', 'bob-on-home']);
  home.db.insert(schema.dmMessages).values({
    id: 'copy-on-home', dmChannelId: 'ch-home', userId: 'bob-on-home', content: 'worth keeping',
    createdAt: 100, sourceInstance: ORBIT_ORIGIN, sourceMessageId: 'msg-on-orbit',
  }).run();

  orbit = makeInstance(ORBIT_ORIGIN, HOME_ORIGIN);
  seedUser(orbit.db, { id: 'bob', username: 'bob', passwordHash: 'real-hash', homeInstance: null });
  seedUser(orbit.db, { id: 'alice-on-orbit', username: 'alice@home.test', homeInstance: 'home.test', homeUserId: 'alice' });
  seedUser(orbit.db, { id: 'carol-on-orbit', username: 'carol@home.test', homeInstance: 'home.test', homeUserId: 'carol' });
  seedDm(orbit.db, 'ch-orbit', ['bob', 'alice-on-orbit']);
  orbit.db.insert(schema.dmMessages).values({
    id: 'msg-on-orbit', dmChannelId: 'ch-orbit', userId: 'bob', content: 'worth keeping', createdAt: 100,
  }).run();

  current = home;
  app = await buildApp();
});

describe('DM pins over federation', () => {
  it('a pin made on one copy pins the other, which writes its own system message', async () => {
    await aliceOnHome('PUT');
    const events = homeOutbox();
    expect(events).toHaveLength(1);
    expect(events[0]!.pin).toMatchObject({ messageId: 'msg-on-orbit', messageHomeInstance: ORBIT_ORIGIN, homeUserId: 'alice', homeInstance: HOME_ORIGIN });

    const result = await orbitApplies(events);
    expect(result.rejected).toEqual([]);
    expect(orbitMessage().pinnedAt).toBe(events[0]!.pin!.at);
    expect(orbitPinRows()).toEqual([{ userId: 'alice-on-orbit', event: { event: 'message_pinned', messageId: 'msg-on-orbit' } }]);

    // A redelivery changes nothing and writes no second system message.
    const again = await orbitApplies(events);
    expect(again.accepted).toEqual([events[0]!.messageId]);
    expect(orbitPinRows()).toHaveLength(1);
  });

  it('an unpin applies, and the older pin delivered after it changes nothing', async () => {
    await aliceOnHome('PUT');
    const [pin] = homeOutbox();
    await orbitApplies([pin!]);
    // The unpin replaces the pin in HOME's queue (one queue per message).
    await aliceOnHome('DELETE');
    const [unpin] = homeOutbox();
    expect(unpin!.eventType).toBe('pin_remove');
    expect(unpin!.pin!.at).toBeGreaterThan(pin!.pin!.at);

    expect((await orbitApplies([unpin!])).rejected).toEqual([]);
    expect(orbitMessage().pinnedAt).toBeNull();

    expect((await orbitApplies([pin!])).rejected).toEqual([]);
    expect(orbitMessage().pinnedAt).toBeNull();
    expect(orbitPinRows()).toHaveLength(1);
  });

  it('the sync endpoint serves only the latest pin change of a message', async () => {
    await aliceOnHome('PUT');
    await aliceOnHome('DELETE');
    await aliceOnHome('PUT');
    const pulled = await orbitPullsFromHome();
    expect(pulled.map(e => e.eventType)).toEqual(['pin_add']);
    expect(pulled[0]!.pin!.messageId).toBe('msg-on-orbit');

    const result = await orbitApplies(pulled);
    expect(result.rejected).toEqual([]);
    expect(orbitMessage().pinnedAt).toBe(pulled[0]!.pin!.at);
  });

  it('refuses a pin by someone outside the conversation', async () => {
    const event: FederationRelayEvent = {
      eventType: 'pin_add', messageId: 'evt-carol', encryptionVersion: 0, timestamp: 500, dmChannelId: 'ch-home',
      pin: { messageId: 'msg-on-orbit', messageHomeInstance: ORBIT_ORIGIN, homeUserId: 'carol', homeInstance: HOME_ORIGIN, at: 500 },
    };
    const result = await orbitApplies([event]);
    expect(result.rejected).toEqual([{ messageId: 'evt-carol', reason: 'invalid_target' }]);
    expect(orbitMessage().pinnedAt).toBeNull();
  });

  it('waits for a message it does not hold yet, and takes an unpin of one as done', async () => {
    const pin = { messageHomeInstance: HOME_ORIGIN, homeUserId: 'alice', homeInstance: HOME_ORIGIN, at: 500 };
    const result = await orbitApplies([
      { eventType: 'pin_add', messageId: 'evt-add', encryptionVersion: 0, timestamp: 500, pin: { ...pin, messageId: 'not-here' } },
      { eventType: 'pin_remove', messageId: 'evt-remove', encryptionVersion: 0, timestamp: 500, pin: { ...pin, messageId: 'not-here' } },
      { eventType: 'pin_add', messageId: 'evt-bad', encryptionVersion: 0, timestamp: 500 },
    ]);
    expect(result.accepted).toEqual(['evt-remove']);
    expect(result.rejected).toEqual([
      { messageId: 'evt-add', reason: 'unknown_message' },
      { messageId: 'evt-bad', reason: 'missing_pin_payload' },
    ]);
  });
});
