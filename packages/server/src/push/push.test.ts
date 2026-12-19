import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import { eq } from 'drizzle-orm';
import type { MessageWithUser, DmMessageWithUser, User } from '@backspace/shared';
import { DEFAULT_EVERYONE_PERMISSIONS, PermissionBits, permissionsToString } from '@backspace/shared/src/permissions.js';
import * as schema from '../db/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let currentUserId = 'alice';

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

vi.mock('../ws/handler.js', () => ({
  connectionManager: { sendToUser: vi.fn() },
}));

// Endpoints on `internal.test` stand for an address inside the instance's network.
vi.mock('../utils/ssrf.js', () => ({
  validateExternalUrl: async (url: string) => {
    if (new URL(url).hostname.endsWith('internal.test')) throw new Error('Private IP not allowed');
  },
  safeFetch: async () => { throw new Error('tests send through the transport'); },
}));

vi.mock('../utils/federationAuth.js', () => ({
  getOurOrigin: () => 'https://home.test',
  normalizeOriginForCompare: (value: string | null | undefined) =>
    value ? value.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase() || null : null,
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

const NOW = 1_800_000_000_000;
const SPACE_ID = 'space-1';
const CHANNEL_ID = 'chan-1';
const HIDDEN_CHANNEL_ID = 'chan-hidden';
const DM_ID = 'dm-1';

/** A browser-side subscription with real P-256 keys, as `PushSubscription.toJSON()` gives it. */
function browserSubscription(endpoint: string) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint,
    keys: {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: crypto.randomBytes(16).toString('base64url'),
    },
  };
}

interface SentRequest { endpoint: string; method: string; headers: Record<string, string>; body: Buffer | null }
let sent: SentRequest[] = [];
let answer: (endpoint: string) => number = () => 201;
let restoreTransport: () => void = () => {};

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
}

function addUser(id: string, extra: Partial<typeof schema.users.$inferInsert> = {}): void {
  testDb.insert(schema.users).values({ id, username: id, displayName: id.toUpperCase(), passwordHash: 'x', createdAt: NOW, ...extra }).run();
}

function subscribe(userId: string, endpoint: string): void {
  const sub = browserSubscription(endpoint);
  testDb.insert(schema.pushSubscriptions).values({
    endpoint: sub.endpoint, userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, createdAt: NOW, lastUsedAt: NOW,
  }).run();
}

function subscriptionRows() {
  return testDb.select().from(schema.pushSubscriptions).all();
}

function userView(id: string): User {
  return { id, username: id, displayName: id.toUpperCase() } as User;
}

function spaceMessage(authorId: string, content: string, extra: Partial<MessageWithUser> = {}): MessageWithUser {
  return {
    id: `m-${Math.random()}`,
    channelId: CHANNEL_ID,
    userId: authorId,
    content,
    createdAt: NOW,
    user: userView(authorId),
    attachments: [],
    embeds: [],
    reactions: [],
    ...extra,
  } as MessageWithUser;
}

function dmMessage(authorId: string, content: string, extra: Partial<DmMessageWithUser> = {}): DmMessageWithUser {
  return {
    id: `dm-m-${Math.random()}`,
    dmChannelId: DM_ID,
    userId: authorId,
    content,
    createdAt: NOW,
    user: userView(authorId),
    attachments: [],
    ...extra,
  } as DmMessageWithUser;
}

let app: FastifyInstance;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  applyMigrations(sqlite);
  testDb = drizzle(sqlite, { schema });
  currentUserId = 'alice';

  const keys = webpush.generateVAPIDKeys();
  testDb.insert(schema.instanceSettings).values({
    id: 1, updatedAt: NOW, pushVapidPublicKey: keys.publicKey, pushVapidPrivateKey: keys.privateKey,
  }).run();

  for (const id of ['alice', 'bob', 'carol', 'dave']) addUser(id);
  testDb.insert(schema.spaces).values({ id: SPACE_ID, name: 'Garden', ownerId: 'alice', createdAt: NOW }).run();
  testDb.insert(schema.roles).values({
    id: SPACE_ID, spaceId: SPACE_ID, name: '@everyone', position: 0,
    permissions: permissionsToString(DEFAULT_EVERYONE_PERMISSIONS), createdAt: NOW,
  }).run();
  for (const id of ['alice', 'bob', 'carol', 'dave']) {
    testDb.insert(schema.spaceMembers).values({ spaceId: SPACE_ID, userId: id, joinedAt: NOW }).run();
  }
  testDb.insert(schema.channels).values({ id: CHANNEL_ID, spaceId: SPACE_ID, name: 'general', type: 'text', createdAt: NOW }).run();
  testDb.insert(schema.channels).values({ id: HIDDEN_CHANNEL_ID, spaceId: SPACE_ID, name: 'staff', type: 'text', createdAt: NOW }).run();
  testDb.insert(schema.channelOverrides).values({
    channelId: HIDDEN_CHANNEL_ID, targetType: 'role', targetId: SPACE_ID, allow: '0', deny: PermissionBits.VIEW_CHANNEL.toString(),
  }).run();

  const sender = await import('./sender.js');
  sender.resetVapidKeyCache();
  sent = [];
  answer = () => 201;
  restoreTransport = sender.setPushTransport({
    async send(request) {
      sent.push(request);
      return { status: answer(request.endpoint) };
    },
  });

  const { pushRoutes } = await import('../routes/push.js');
  app = Fastify();
  await app.register(pushRoutes);
});

afterEach(async () => {
  restoreTransport();
  await app.close();
  vi.useRealTimers();
});

describe('push routes', () => {
  it('serves the VAPID public key', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/push/config' });
    expect(res.statusCode).toBe(200);
    const stored = testDb.select().from(schema.instanceSettings).get();
    expect(res.json()).toEqual({ publicKey: stored?.pushVapidPublicKey });
  });

  it('registers a subscription for the caller', async () => {
    const sub = browserSubscription('https://fcm.googleapis.com/fcm/send/abc');
    const res = await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: sub });
    expect(res.statusCode).toBe(204);
    expect(subscriptionRows()).toEqual([expect.objectContaining({ endpoint: sub.endpoint, userId: 'alice', p256dh: sub.keys.p256dh, auth: sub.keys.auth })]);
  });

  it('moves an endpoint to the account that registers it last', async () => {
    const sub = browserSubscription('https://updates.push.services.mozilla.com/wpush/v2/xyz');
    await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: sub });
    currentUserId = 'bob';
    await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: sub });
    expect(subscriptionRows().map((row) => row.userId)).toEqual(['bob']);
  });

  it('refuses a plain-http endpoint, an internal one and malformed keys', async () => {
    const http = browserSubscription('http://push.example/abc');
    expect((await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: http })).statusCode).toBe(400);
    const internal = browserSubscription('https://push.internal.test/abc');
    expect((await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: internal })).statusCode).toBe(400);
    const shortKey = { ...browserSubscription('https://push.example/abc'), keys: { p256dh: 'AAAA', auth: 'AAAA' } };
    expect((await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: shortKey })).statusCode).toBe(400);
    expect(subscriptionRows()).toHaveLength(0);
  });

  it('keeps at most the per-account limit, dropping the least recently used', async () => {
    const { MAX_PUSH_SUBSCRIPTIONS_PER_USER } = await import('./subscriptions.js');
    for (let i = 0; i <= MAX_PUSH_SUBSCRIPTIONS_PER_USER; i++) {
      vi.setSystemTime(NOW + i);
      const sub = browserSubscription(`https://push.example/${i}`);
      await app.inject({ method: 'PUT', url: '/api/push/subscriptions', payload: sub });
    }
    const endpoints = subscriptionRows().map((row) => row.endpoint);
    expect(endpoints).toHaveLength(MAX_PUSH_SUBSCRIPTIONS_PER_USER);
    expect(endpoints).not.toContain('https://push.example/0');
  });

  it('deletes only the caller\'s own endpoint', async () => {
    subscribe('bob', 'https://push.example/bob');
    const res = await app.inject({ method: 'DELETE', url: '/api/push/subscriptions', payload: { endpoint: 'https://push.example/bob' } });
    expect(res.statusCode).toBe(204);
    expect(subscriptionRows()).toHaveLength(1);
    currentUserId = 'bob';
    await app.inject({ method: 'DELETE', url: '/api/push/subscriptions', payload: { endpoint: 'https://push.example/bob' } });
    expect(subscriptionRows()).toHaveLength(0);
  });
});

describe('sending', () => {
  it('sends an encrypted, VAPID-signed request and forgets an endpoint the push service reports gone', async () => {
    subscribe('bob', 'https://push.example/live');
    subscribe('bob', 'https://push.example/gone');
    answer = (endpoint) => (endpoint.endsWith('/gone') ? 410 : 201);
    const { pushToUsers } = await import('./sender.js');
    await pushToUsers(['bob'], (userId) => ({ v: 1, kind: 'friend_request', tag: 't', userId, fromName: 'ALICE' }), { ttlSeconds: 60, urgency: 'high' });

    expect(sent).toHaveLength(2);
    for (const request of sent) {
      expect(request.method).toBe('POST');
      expect(request.headers['Content-Encoding']).toBe('aes128gcm');
      expect(request.headers.TTL).toBe('60');
      expect(request.headers.Urgency).toBe('high');
      expect(request.headers.Authorization).toMatch(/^vapid t=.+, k=.+$/);
      // Encrypted: the payload's text is not readable on the wire.
      expect(request.body?.toString('utf8')).not.toContain('ALICE');
    }
    expect(subscriptionRows().map((row) => row.endpoint)).toEqual(['https://push.example/live']);
  });
});

describe('who is pushed', () => {
  async function recipientsOf(trigger: () => void): Promise<string[]> {
    sent = [];
    trigger();
    await flush();
    return sent.map((request) => request.endpoint.split('/').pop() ?? '').sort();
  }

  beforeEach(() => {
    for (const id of ['alice', 'bob', 'carol', 'dave']) subscribe(id, `https://push.example/${id}`);
  });

  it('pushes a space message only to the members it mentions, by default settings', async () => {
    const { pushSpaceMessage } = await import('./triggers.js');
    expect(await recipientsOf(() => pushSpaceMessage(SPACE_ID, CHANNEL_ID, spaceMessage('alice', 'hello all')))).toEqual([]);
    expect(await recipientsOf(() => pushSpaceMessage(SPACE_ID, CHANNEL_ID, spaceMessage('alice', 'hi <@bob>')))).toEqual(['bob']);
  });

  it('follows a member\'s "all messages" setting and mute', async () => {
    testDb.insert(schema.notificationSettings).values({ userId: 'carol', spaceId: SPACE_ID, channelId: null, level: 'all', muted: 0, updatedAt: NOW }).run();
    testDb.insert(schema.notificationSettings).values({ userId: 'bob', spaceId: SPACE_ID, channelId: null, level: null, muted: 1, mutedUntil: null, updatedAt: NOW }).run();
    const { pushSpaceMessage } = await import('./triggers.js');
    expect(await recipientsOf(() => pushSpaceMessage(SPACE_ID, CHANNEL_ID, spaceMessage('alice', 'hi <@bob>')))).toEqual(['carol']);
  });

  it('never pushes the author, someone in Do Not Disturb, or a member who cannot see the channel', async () => {
    testDb.update(schema.users).set({ chosenStatus: 'dnd' }).where(eq(schema.users.id, 'dave')).run();
    const { pushSpaceMessage } = await import('./triggers.js');
    expect(await recipientsOf(() => pushSpaceMessage(SPACE_ID, CHANNEL_ID, spaceMessage('alice', '<@alice> <@bob> <@dave>')))).toEqual(['bob']);
    expect(await recipientsOf(() => pushSpaceMessage(SPACE_ID, HIDDEN_CHANNEL_ID, spaceMessage('alice', '<@bob>', { channelId: HIDDEN_CHANNEL_ID })))).toEqual([]);
  });

  it('pushes a DM to its other members, and nothing for a system message', async () => {
    testDb.insert(schema.dmChannels).values({ id: DM_ID, federatedId: 'a'.repeat(32), createdAt: NOW }).run();
    testDb.insert(schema.dmMembers).values({ dmChannelId: DM_ID, userId: 'alice' }).run();
    testDb.insert(schema.dmMembers).values({ dmChannelId: DM_ID, userId: 'bob' }).run();
    const { pushDmMessage } = await import('./triggers.js');
    expect(await recipientsOf(() => pushDmMessage(DM_ID, dmMessage('alice', 'yo')))).toEqual(['bob']);
    expect(await recipientsOf(() => pushDmMessage(DM_ID, dmMessage('alice', 'joined', { type: 'system' })))).toEqual([]);
  });

  it('pushes a friend request and a ring to their recipients', async () => {
    const { pushFriendRequest, pushIncomingCall } = await import('./triggers.js');
    expect(await recipientsOf(() => pushFriendRequest('bob', { id: 'alice', username: 'alice', displayName: 'ALICE', homeUserId: null, homeInstance: null }))).toEqual(['bob']);
    expect(await recipientsOf(() => pushIncomingCall(['bob', 'carol'], { dmChannelId: DM_ID, callerName: 'ALICE', callKey: 'k' }))).toEqual(['bob', 'carol']);
  });
});

describe('pushed text', () => {
  it('writes mention tokens as the names the open client shows, nickname first', async () => {
    testDb.insert(schema.roles).values({ id: 'mods', spaceId: SPACE_ID, name: 'Mods', position: 1, permissions: '0', createdAt: NOW }).run();
    testDb.update(schema.spaceMembers).set({ nickname: 'Bobby' }).where(eq(schema.spaceMembers.userId, 'bob')).run();
    const { renderMentions } = await import('./triggers.js');
    expect(renderMentions('hi <@bob> and <@carol>, <@&mods> `<@bob>` @here <@ghost>', SPACE_ID))
      .toBe('hi @Bobby and @CAROL, @Mods `<@bob>` @here @');
    expect(renderMentions('hi <@bob>', null)).toBe('hi @BOB');
  });
});
