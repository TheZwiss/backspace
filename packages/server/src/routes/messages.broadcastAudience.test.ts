import { createHash, randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import type { WebSocket } from 'ws';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId, generateSnowflake } from '../utils/snowflake.js';
import type { ServerEvent } from '@backspace/shared';
import {
  PermissionBits,
  DEFAULT_EVERYONE_PERMISSIONS,
  permissionsToString,
} from '@backspace/shared/src/permissions.js';

setWorkerId(3);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;
let currentUserId = 'author';

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

vi.mock('../utils/auth.js', () => ({
  authenticate: async (req: { userId?: string }) => {
    req.userId = currentUserId;
  },
  verifyJwt: vi.fn(),
}));

// Embed resolution performs network work and is unrelated to broadcast audience.
vi.mock('../utils/embedResolver.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/embedResolver.js')>();
  return {
    ...actual,
    resolveEmbeds: vi.fn(async () => {}),
    reResolveEmbeds: vi.fn(async () => {}),
  };
});

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sqlText = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    const statements = sqlText.split(/-->\s*statement-breakpoint/);
    for (const stmt of statements) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

const NOW = 1_700_000_000_000;

const SPACE = 'space-audience';
const OPEN = 'chan-open';
const RESTRICTED = 'chan-restricted';

function seedUser(id: string): void {
  testDb.insert(schema.users).values({
    id,
    username: id,
    displayName: null,
    passwordHash: 'x',
    status: 'offline',
    isAdmin: 0,
    isDeleted: 0,
    discoverable: 1,
    homeInstance: null,
    homeUserId: null,
    createdAt: NOW,
  }).run();
}

function seedSpace(spaceId: string, ownerId: string, memberIds: string[]): void {
  testDb.insert(schema.spaces).values({
    id: spaceId,
    name: spaceId,
    ownerId,
    inviteCode: `invite-${spaceId}`,
    visibility: 'private',
    createdAt: NOW,
  }).run();
  // @everyone role carries the default member permissions, VIEW_CHANNEL included.
  testDb.insert(schema.roles).values({
    id: spaceId,
    spaceId,
    name: '@everyone',
    permissions: permissionsToString(DEFAULT_EVERYONE_PERMISSIONS),
    createdAt: NOW,
  }).run();
  for (const userId of memberIds) {
    testDb.insert(schema.spaceMembers).values({ spaceId, userId, joinedAt: NOW }).run();
  }
}

function seedChannel(channelId: string, spaceId: string): void {
  testDb.insert(schema.channels).values({
    id: channelId,
    spaceId,
    name: channelId,
    type: 'text',
    position: 0,
    categoryId: null,
    createdAt: NOW,
  }).run();
}

/** Deny one member VIEW_CHANNEL on one channel, leaving the rest of the space untouched. */
function denyMemberRead(channelId: string, userId: string): void {
  testDb.insert(schema.channelOverrides).values({
    channelId,
    targetType: 'member',
    targetId: userId,
    allow: '0',
    deny: permissionsToString(PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY),
  }).run();
}

function seedMessage(channelId: string, userId: string, content: string): string {
  const id = generateSnowflake();
  testDb.insert(schema.messages).values({
    id,
    channelId,
    userId,
    replyToId: null,
    content,
    createdAt: Date.now(),
  }).run();
  return id;
}

/**
 * Minimal stand-in for a live client socket. The real connectionManager is used
 * throughout this file, so what lands here is what a real client would receive.
 */
interface FakeSocket {
  readyState: number;
  send: (raw: string) => void;
  received: ServerEvent[];
}

function fakeSocket(): FakeSocket {
  const socket: FakeSocket = {
    readyState: 1,
    send: (raw: string) => { socket.received.push(JSON.parse(raw) as ServerEvent); },
    received: [],
  };
  return socket;
}

function eventsOfType(socket: FakeSocket, type: string): ServerEvent[] {
  return socket.received.filter(e => e.type === type);
}

const sockets: Record<'owner' | 'author' | 'viewer' | 'denied', FakeSocket> = {
  owner: fakeSocket(),
  author: fakeSocket(),
  viewer: fakeSocket(),
  denied: fakeSocket(),
};

async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const { messageRoutes } = await import('./messages.js');
  const { channelRoutes } = await import('./channels.js');
  const { webhookRoutes } = await import('./webhooks.js');
  await app.register(webhookRoutes);
  await app.register(messageRoutes);
  await app.register(channelRoutes);
  await app.ready();
  return app;
}

describe('channel message events reach only the channel audience', () => {
  let app: FastifyInstance;
  let openMessageId: string;
  let restrictedMessageId: string;

  beforeAll(async () => {
    const { connectionManager } = await import('../ws/handler.js');
    // Registered once: connectionManager state is process-wide and independent of
    // the per-test database, and tearing sockets down would run the disconnect
    // timers this file has no use for.
    for (const [userId, socket] of Object.entries(sockets)) {
      connectionManager.addConnection(userId, socket as unknown as WebSocket);
      connectionManager.setUserSpaces(userId, [SPACE]);
    }
  });

  beforeEach(async () => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });

    seedUser('owner');
    seedUser('author');
    seedUser('viewer');
    seedUser('denied');

    seedSpace(SPACE, 'owner', ['author', 'viewer', 'denied']);
    seedChannel(OPEN, SPACE);
    seedChannel(RESTRICTED, SPACE);
    // Only `denied` loses read access, and only on the restricted channel.
    denyMemberRead(RESTRICTED, 'denied');

    openMessageId = seedMessage(OPEN, 'author', 'open channel content');
    restrictedMessageId = seedMessage(RESTRICTED, 'author', 'restricted channel content');

    for (const socket of Object.values(sockets)) {
      socket.received.length = 0;
    }

    currentUserId = 'author';
    app = await buildApp();
  });

  describe('fixture controls', () => {
    it('the denied member can read the open channel', async () => {
      currentUserId = 'denied';
      const res = await app.inject({ method: 'GET', url: `/api/channels/${OPEN}/messages` });
      expect(res.statusCode).toBe(200);
    });

    it('the denied member cannot read the restricted channel', async () => {
      currentUserId = 'denied';
      const res = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
      expect(res.statusCode).toBe(403);
    });

    it('the viewer can read the restricted channel', async () => {
      currentUserId = 'viewer';
      const res = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('positive controls: the harness observes events it should observe', () => {
    it('an edit in a channel everyone can read reaches the denied member too', async () => {
      currentUserId = 'author';
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/messages/${openMessageId}`,
        payload: { content: 'edited in the open channel' },
      });

      expect(res.statusCode).toBe(200);
      const delivered = eventsOfType(sockets.denied, 'message_updated');
      expect(delivered).toHaveLength(1);
      expect(delivered[0]).toMatchObject({
        message: { id: openMessageId, content: 'edited in the open channel' },
      });
      expect(eventsOfType(sockets.viewer, 'message_updated')).toHaveLength(1);
    });

    it('a delete in a channel everyone can read reaches the denied member too', async () => {
      currentUserId = 'author';
      const res = await app.inject({ method: 'DELETE', url: `/api/messages/${openMessageId}` });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.denied, 'message_deleted')).toEqual([
        { type: 'message_deleted', messageId: openMessageId, channelId: OPEN },
      ]);
      expect(eventsOfType(sockets.viewer, 'message_deleted')).toHaveLength(1);
    });

    it('a genuinely space-wide event still reaches a member denied one channel', async () => {
      // category_created is space furniture, not channel content. It must keep
      // going to every member, so this proves the fix does not over-suppress.
      currentUserId = 'owner';
      const res = await app.inject({
        method: 'POST',
        url: `/api/spaces/${SPACE}/categories`,
        payload: { name: 'General' },
      });

      expect(res.statusCode).toBe(201);
      expect(eventsOfType(sockets.denied, 'category_created')).toHaveLength(1);
      expect(eventsOfType(sockets.viewer, 'category_created')).toHaveLength(1);
    });
  });

  describe('PATCH /api/messages/:id', () => {
    it('does not send message_updated to a member denied VIEW_CHANNEL', async () => {
      currentUserId = 'author';
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/messages/${restrictedMessageId}`,
        payload: { content: 'edited in the restricted channel' },
      });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.denied, 'message_updated')).toEqual([]);
      // The denied member must not learn the content by any route.
      const raw = JSON.stringify(sockets.denied.received);
      expect(raw).not.toContain('edited in the restricted channel');
    });

    it('still sends message_updated to members who can read the channel', async () => {
      currentUserId = 'author';
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/messages/${restrictedMessageId}`,
        payload: { content: 'edited in the restricted channel' },
      });

      expect(res.statusCode).toBe(200);
      const delivered = eventsOfType(sockets.viewer, 'message_updated');
      expect(delivered).toHaveLength(1);
      expect(delivered[0]).toMatchObject({
        message: { id: restrictedMessageId, content: 'edited in the restricted channel' },
      });
      expect(eventsOfType(sockets.owner, 'message_updated')).toHaveLength(1);
      expect(eventsOfType(sockets.author, 'message_updated')).toHaveLength(1);
    });
  });

  describe('DELETE /api/messages/:id', () => {
    it('does not send message_deleted to a member denied VIEW_CHANNEL', async () => {
      currentUserId = 'author';
      const res = await app.inject({ method: 'DELETE', url: `/api/messages/${restrictedMessageId}` });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.denied, 'message_deleted')).toEqual([]);
      const raw = JSON.stringify(sockets.denied.received);
      expect(raw).not.toContain(restrictedMessageId);
    });

    it('still sends message_deleted to members who can read the channel', async () => {
      currentUserId = 'author';
      const res = await app.inject({ method: 'DELETE', url: `/api/messages/${restrictedMessageId}` });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.viewer, 'message_deleted')).toEqual([
        { type: 'message_deleted', messageId: restrictedMessageId, channelId: RESTRICTED },
      ]);
      expect(eventsOfType(sockets.owner, 'message_deleted')).toHaveLength(1);
      expect(eventsOfType(sockets.author, 'message_deleted')).toHaveLength(1);
    });
  });

  describe('incoming webhooks', () => {
    const collection = `/api/channels/${RESTRICTED}/webhooks`;
    async function create() {
      currentUserId = 'owner';
      const result = await app.inject({ method: 'POST', url: collection, payload: { name: 'Builds' } });
      expect(result.statusCode).toBe(201);
      expect(result.headers['cache-control']).toBe('no-store');
      const { id, token } = result.json<{ id: string; token: string }>();
      return { id, token, url: `/api/webhooks/${id}/${token}`, item: `${collection}/${id}` };
    }

    it('requires channel permissions, hides secrets, and scopes edits to the channel', async () => {
      const { item, id, token } = await create();
      const list = await app.inject({ method: 'GET', url: collection });
      expect(list.json()).toEqual([{ id, channelId: RESTRICTED, name: 'Builds', avatarUrl: null, createdAt: expect.any(Number) }]);
      expect(testDb.select().from(schema.webhooks).get()?.tokenHash).not.toBe(token);
      expect((await app.inject({ method: 'DELETE', url: item.replace(RESTRICTED, OPEN) })).statusCode).toBe(404);
      currentUserId = 'author';
      for (const [method, url] of [['GET', collection], ['POST', collection], ['PATCH', item], ['POST', item + '/rotate'], ['POST', item + '/token'], ['DELETE', item]] as const) {
        expect((await app.inject({ method, url })).statusCode).toBe(403);
      }
    });

    it('copies a stable URL and keeps pre-existing integrations valid until reset', async () => {
      const { item, id, token } = await create();
      const copy = () => app.inject({ method: 'POST', url: item + '/token' });
      const fresh = await copy();
      expect(fresh.json()).toEqual({ token });
      expect(fresh.headers['cache-control']).toBe('no-store');

      const original = randomBytes(32).toString('base64url');
      sqlite.prepare('UPDATE webhooks SET token_hash = ? WHERE id = ?')
        .run(createHash('sha256').update(original).digest('hex'), id);
      const copied = (await copy()).json().token;
      expect((await copy()).json().token).toBe(copied);
      const post = (value: string) => app.inject({
        method: 'POST', url: `/api/webhooks/${id}/${value}`, payload: { content: 'hello' },
      });
      for (const value of [original, copied]) expect((await post(value)).statusCode).toBe(204);
      expect((await app.inject({ method: 'POST', url: item + '/rotate' })).statusCode).toBe(200);
      for (const value of [original, copied]) expect((await post(value)).statusCode).toBe(404);
    });

    it('claims an avatar upload and preserves historical avatars after removal', async () => {
      const { item, url } = await create();
      testDb.insert(schema.attachments).values({
        id: 'avatar', uploaderId: 'owner', filename: '123.png', originalName: 'avatar.png',
        mimetype: 'image/png', size: 100, createdAt: NOW,
      }).run();
      const avatarUrl = '/api/uploads/123.png';
      const saved = await app.inject({ method: 'PATCH', url: item, payload: { avatarUrl } });
      expect(saved.statusCode).toBe(200);
      expect(testDb.select().from(schema.attachments).all()).toHaveLength(0);
      expect((await app.inject({ method: 'PATCH', url: item, payload: { name: 'Renamed' } })).json().avatarUrl).toBe(avatarUrl);
      expect((await app.inject({ method: 'POST', url, payload: { content: 'with avatar' } })).statusCode).toBe(204);
      expect(eventsOfType(sockets.viewer, 'message_created')[0]).toMatchObject({ message: { user: { avatar: avatarUrl } } });
      expect((await app.inject({ method: 'PATCH', url: item, payload: { avatarUrl: null } })).statusCode).toBe(200);
      const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
      expect(history.json()).toContainEqual(expect.objectContaining({ content: 'with avatar', user: expect.objectContaining({ avatar: avatarUrl }) }));
    });

    it.each([
      { uploaderId: 'author', mimetype: 'image/png', size: 100, status: 403 },
      { uploaderId: 'owner', mimetype: 'text/plain', size: 100, status: 400 },
      { uploaderId: 'owner', mimetype: 'image/png', size: 1024 * 1024 + 1, status: 400 },
    ])('rejects invalid avatar uploads ($uploaderId, $mimetype, $size)', async ({ status, ...attachment }) => {
      const { item } = await create();
      testDb.insert(schema.attachments).values({
        id: 'avatar', filename: '123.png', originalName: 'avatar.png', createdAt: NOW, ...attachment,
      }).run();
      expect((await app.inject({ method: 'PATCH', url: item, payload: { avatarUrl: '/api/uploads/123.png' } })).statusCode).toBe(status);
      expect(testDb.select().from(schema.attachments).all()).toHaveLength(1);
      expect((await app.inject({ method: 'GET', url: collection })).json()[0].avatarUrl).toBeNull();
    });

    it('posts Discord JSON only to the channel audience and preserves the snapshot after deletion', async () => {
      const { url, item, id } = await create();
      currentUserId = 'denied';
      const payload = {
        content: 'Build finished', username: 'Worker', avatar_url: 'https://example.org/avatar.png',
        embeds: [{ title: 'Result', color: 255, fields: [{ name: 'Status', value: 'OK' }] }],
      };
      const post = await app.inject({ method: 'POST', url: url + '?wait=true', payload });
      expect(post.statusCode).toBe(200);
      expect(post.json()).toMatchObject({ channel_id: RESTRICTED, webhook_id: id, author: { username: 'Worker', bot: true }, embeds: payload.embeds });
      const [event] = eventsOfType(sockets.viewer, 'message_created');
      expect(event).toMatchObject({ message: {
        webhookId: id, content: payload.content, user: { displayName: 'Worker', avatar: payload.avatar_url },
        embeds: [{ title: 'Result', color: '#0000ff' }],
      } });
      expect(eventsOfType(sockets.denied, 'message_created')).toHaveLength(0);
      currentUserId = 'owner';
      expect((await app.inject({ method: 'PATCH', url: item, payload: { name: 'New' } })).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url, payload: { content: 'updated' } })).statusCode).toBe(204);
      expect(eventsOfType(sockets.viewer, 'message_created')[1]).toMatchObject({ message: { user: { displayName: 'New' } } });
      expect((await app.inject({ method: 'DELETE', url: item })).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(404);
      const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
      expect(history.json()).toContainEqual(event?.type === 'message_created' && event.message);
      const reply = await app.inject({ method: 'POST', url: `/api/channels/${RESTRICTED}/messages`,
        payload: { content: 'great', replyToId: post.json().id } });
      expect(reply.json().replyTo).toMatchObject({ webhookId: id, user: { displayName: 'Worker' } });
    });

    it('accepts embed-only messages and respects disabled Discord mentions', async () => {
      const { url } = await create();
      const embedOnly = { embeds: [{ description: 'Build started' }] };
      expect((await app.inject({ method: 'POST', url, payload: embedOnly })).statusCode).toBe(204);
      const payload = { content: '<@viewer> @here <@&role>', allowed_mentions: { parse: [] } };
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(204);
      const events = eventsOfType(sockets.viewer, 'message_created');
      expect(events[0]).toMatchObject({ message: { content: null, embeds: embedOnly.embeds } });
      expect(events[1]).toMatchObject({ message: {
        content: '<@\u200bviewer> @\u200bhere <@\u200b&role>', mentionEveryone: false, mentionRoleIds: [],
      } });
    });

    it('accepts Slack text, blocks, legacy attachments and form payloads only at /slack', async () => {
      const { url } = await create();
      const payload = { text: 'Done', username: 'CI', channel: OPEN, icon_url: 'https://example.org/icon.png',
        attachments: [{ title: 'Report', color: 'good', fields: [{ title: 'Run', value: '123', short: true }] }] };
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(400);
      const slack = url + '/slack';
      const post = await app.inject({ method: 'POST', url: slack, payload });
      expect(post.statusCode).toBe(200);
      expect(post.body).toBe('ok');
      expect(eventsOfType(sockets.viewer, 'message_created')[0]).toMatchObject({ message: {
        content: 'Done', channelId: RESTRICTED, user: { displayName: 'CI', avatar: payload.icon_url },
        embeds: [{ title: 'Report', color: '#2eb886', fields: [{ name: 'Run', value: '123', inline: true }] }],
      } });
      const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: 'Section' } }];
      const form = await app.inject({ method: 'POST', url: slack, headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams({ payload: JSON.stringify({ blocks }) }).toString() });
      expect(form.body).toBe('ok');
      expect(eventsOfType(sockets.viewer, 'message_created')[1]).toMatchObject({ message: { content: 'Section' } });
      expect(eventsOfType(sockets.denied, 'message_created')).toHaveLength(0);
    });

    it('rotates both URLs and pauses delivery when the issuer loses permission', async () => {
      const { item, url, id } = await create();
      currentUserId = 'viewer';
      sqlite.prepare("INSERT INTO channel_overrides (channel_id, target_type, target_id, allow, deny) VALUES (?, 'member', 'viewer', ?, '0')")
        .run(RESTRICTED, PermissionBits.MANAGE_WEBHOOKS.toString());
      const rotated = await app.inject({ method: 'POST', url: item + '/rotate' });
      expect(rotated.statusCode).toBe(200);
      const next = `/api/webhooks/${id}/${rotated.json().token}`;
      for (const suffix of ['', '/slack']) {
        const payload = suffix ? { text: 'hello' } : { content: 'hello' };
        expect((await app.inject({ method: 'POST', url: url + suffix, payload })).statusCode).toBe(404);
        expect((await app.inject({ method: 'POST', url: next + suffix, payload })).statusCode).toBe(suffix ? 200 : 204);
      }
      sqlite.prepare("DELETE FROM channel_overrides WHERE target_id = 'viewer'").run();
      expect((await app.inject({ method: 'POST', url: next, payload: { content: 'no' } })).statusCode).toBe(403);
    });

    it('rejects invalid payloads, mass mentions and unsafe embed URLs before delivery', async () => {
      const { url } = await create();
      for (const payload of [{}, { content: 3 }, { content: 'x'.repeat(4001) }, { embeds: [{}] },
        { embeds: [{ title: 'x', url: 'javascript:alert(1)' }] }, { content: 'x', avatar_url: 'data:text/plain,x' },
        { embeds: [{ description: 'x'.repeat(3500) }, { description: 'x'.repeat(3500) }] }]) {
        expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(400);
      }
      expect((await app.inject({ method: 'POST', url, payload: { content: '@everyone' } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: url + '/slack', payload: { text: '<@&role>' } })).statusCode).toBe(403);
      expect(eventsOfType(sockets.viewer, 'message_created')).toHaveLength(0);
    });
  });
});
