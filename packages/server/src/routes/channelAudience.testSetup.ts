import { beforeAll, beforeEach, afterEach, vi } from 'vitest';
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
export let sqlite: Database.Database;
export let testDb: TestDb;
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

export const NOW = 1_700_000_000_000;

export const SPACE = 'space-audience';
export const OPEN = 'chan-open';
export const RESTRICTED = 'chan-restricted';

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

export function eventsOfType(socket: FakeSocket, type: string): ServerEvent[] {
  return socket.received.filter(e => e.type === type);
}

export const sockets: Record<'owner' | 'author' | 'viewer' | 'denied', FakeSocket> = {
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
  const { searchRoutes } = await import('./search.js');
  await app.register(searchRoutes);
  await app.register(webhookRoutes);
  await app.register(messageRoutes);
  await app.register(channelRoutes);
  await app.ready();
  return app;
}

export let app: FastifyInstance;
export let openMessageId: string;
export let restrictedMessageId: string;
export function setCurrentUser(id: string): void { currentUserId = id; }

export function setupChannelAudience(): void {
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

  afterEach(async () => {
    await app.close();
    sqlite.close();
  });
}
