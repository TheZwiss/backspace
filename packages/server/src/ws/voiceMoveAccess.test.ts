import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';
import { PermissionBits, permissionsToString, stringToPermissions } from '@backspace/shared/src/permissions.js';
import type { Channel, ServerEvent } from '@backspace/shared';

// A member a moderator moves into a voice channel they cannot see or join
// keeps an access to it while they sit in its room (permissions.md,
// "Voice-move access"): it is listed for them, voice only, and they can
// reconnect to it. Its text side stays closed, and the access ends with their
// presence in the room.

setWorkerId(1);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
type TestDb = ReturnType<typeof drizzle<typeof schema>>;

let testDb: TestDb;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  schema,
}));

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    for (const stmt of sql.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

const SPACE_ID = 'sp-vma';
/** Everyone sees and joins it. */
const OPEN = 'vc-open';
/** @everyone denied VIEW_CHANNEL and CONNECT; the moderators allowed both. */
const STAFF = 'vc-staff';
/** @everyone denied VIEW_CHANNEL only: hidden, but CONNECT stays. */
const HIDDEN = 'vc-hidden';
/** @everyone denied CONNECT only: seen, not joinable. */
const LOCKED = 'vc-locked';

const EVERYONE = PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT | PermissionBits.SPEAK
  | PermissionBits.SEND_MESSAGES | PermissionBits.READ_MESSAGE_HISTORY | PermissionBits.ADD_REACTIONS;
const VOICE_MOD = PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT | PermissionBits.MOVE_MEMBERS
  | PermissionBits.DISCONNECT_MEMBERS;

function seedUser(id: string): void {
  testDb.insert(schema.users).values({ id, username: id, passwordHash: 'x', createdAt: Date.now() }).run();
}

function seedMember(userId: string, roleId?: string): void {
  seedUser(userId);
  testDb.insert(schema.spaceMembers).values({ spaceId: SPACE_ID, userId, joinedAt: Date.now() }).run();
  if (roleId) testDb.insert(schema.memberRoles).values({ spaceId: SPACE_ID, userId, roleId }).run();
}

function seedChannel(id: string, type: 'voice' | 'text' = 'voice'): void {
  testDb.insert(schema.channels).values({ id, spaceId: SPACE_ID, name: id, type, position: 0, createdAt: Date.now() }).run();
}

function override(channelId: string, targetId: string, allow: bigint, deny: bigint): void {
  testDb.insert(schema.channelOverrides).values({
    channelId, targetType: 'role', targetId, allow: permissionsToString(allow), deny: permissionsToString(deny),
  }).run();
}

function fakeWs(): { readyState: number; send: ReturnType<typeof vi.fn> } {
  return { readyState: 1, send: vi.fn() };
}

function sent(ws: ReturnType<typeof fakeWs>): ServerEvent[] {
  return ws.send.mock.calls.map((c) => JSON.parse(c[0] as string) as ServerEvent);
}

/** The channel of the `channel_updated` for `channelId` among `events`, if any. */
function updatedChannel(events: ServerEvent[], channelId: string): Channel | undefined {
  for (const e of events) {
    if (e.type === 'channel_updated' && e.channel.id === channelId) return e.channel;
  }
  return undefined;
}

function permsOf(channel: Channel | undefined): bigint {
  return stringToPermissions(channel?.myPermissions ?? '0');
}

beforeEach(() => {
  // Fresh rooms, connections and accesses for every test.
  vi.resetModules();
  const sqlite = new Database(':memory:');
  testDb = drizzle(sqlite, { schema });
  applyMigrations(sqlite);

  seedUser('owner');
  testDb.insert(schema.spaces).values({ id: SPACE_ID, name: 'Space', ownerId: 'owner', createdAt: Date.now() }).run();
  testDb.insert(schema.spaceMembers).values({ spaceId: SPACE_ID, userId: 'owner', joinedAt: Date.now() }).run();
  testDb.insert(schema.roles).values([
    { id: SPACE_ID, spaceId: SPACE_ID, name: '@everyone', position: 0, permissions: permissionsToString(EVERYONE), createdAt: 1 },
    { id: 'r-mod', spaceId: SPACE_ID, name: 'Moderators', position: 1, permissions: permissionsToString(VOICE_MOD), createdAt: 1 },
  ]).run();
  seedMember('mod', 'r-mod');
  seedMember('member');
  for (const id of [OPEN, STAFF, HIDDEN, LOCKED]) seedChannel(id);
  override(STAFF, SPACE_ID, 0n, PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT);
  override(STAFF, 'r-mod', PermissionBits.VIEW_CHANNEL | PermissionBits.CONNECT, 0n);
  override(HIDDEN, SPACE_ID, 0n, PermissionBits.VIEW_CHANNEL);
  override(LOCKED, SPACE_ID, 0n, PermissionBits.CONNECT);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function setup() {
  const handler = await import('./handler.js');
  const cm = handler.connectionManager;
  const { handleClientEvent } = await import('./events.js');
  const access = await import('../utils/voiceMoveAccess.js');
  const permissions = await import('../utils/permissions.js');
  const memberWs = fakeWs();
  const modWs = fakeWs();
  cm.addConnection('member', memberWs as never);
  cm.addUserSpace('member', SPACE_ID);
  cm.addConnection('mod', modWs as never);
  cm.addUserSpace('mod', SPACE_ID);
  cm.createRoom(OPEN, 'space', { type: 'space', spaceId: SPACE_ID });
  cm.joinRoom(OPEN, 'member');
  cm.joinRoom(OPEN, 'mod');
  const send = (actor: 'mod' | 'member', event: Record<string, unknown>) =>
    handleClientEvent(event, actor, actor, (actor === 'mod' ? modWs : memberWs) as never, false);
  const listedIn = (payload: ReturnType<typeof handler.buildReadyPayload>, channelId: string) =>
    payload.spaces.find((s) => s.id === SPACE_ID)?.channels.find((c) => c.id === channelId);
  return { cm, send, memberWs, modWs, access, permissions, buildReadyPayload: handler.buildReadyPayload, listedIn };
}

describe('voice-move access', () => {
  it('lists a channel the member cannot see, voice only, before telling them they moved', async () => {
    const { cm, send, memberWs, modWs } = await setup();
    memberWs.send.mockClear();

    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: STAFF });

    expect(sent(modWs).some((e) => e.type === 'error')).toBe(false);
    expect(cm.getUserRoom('member')?.roomId).toBe(STAFF);

    const events = sent(memberWs);
    const updateAt = events.findIndex((e) => e.type === 'channel_updated' && e.channel.id === STAFF);
    const movedAt = events.findIndex((e) => e.type === 'voice_moved');
    expect(updateAt).toBeGreaterThanOrEqual(0);
    expect(updateAt).toBeLessThan(movedAt);

    const channel = updatedChannel(events, STAFF);
    expect(channel?.voiceAccessOnly).toBe(true);
    expect(channel?.isPrivate).toBe(true);
    const perms = permsOf(channel);
    expect(perms & PermissionBits.CONNECT).toBe(PermissionBits.CONNECT);
    expect(perms & PermissionBits.SPEAK).toBe(PermissionBits.SPEAK);
    expect(perms & (PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY | PermissionBits.SEND_MESSAGES)).toBe(0n);

    // Who is in it, including the moderator's own presence elsewhere untouched.
    const voiceState = events.find((e) => e.type === 'space_voice_state');
    expect(voiceState?.type === 'space_voice_state' && voiceState.voiceStates[STAFF]).toEqual(['member']);
  });

  it('keeps the text side closed: the stored permissions do not change', async () => {
    const { send, permissions, access } = await setup();
    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: STAFF });

    expect(access.hasVoiceMoveAccess('member', STAFF)).toBe(true);
    expect(permissions.hasPermission('member', SPACE_ID, PermissionBits.VIEW_CHANNEL, STAFF)).toBe(false);
    expect(permissions.hasPermission('member', SPACE_ID, PermissionBits.READ_MESSAGE_HISTORY | PermissionBits.VIEW_CHANNEL, STAFF)).toBe(false);
  });

  it('lists it in ready without a message id, and lets the member re-join after a reconnect', async () => {
    const { cm, send, memberWs, buildReadyPayload, listedIn, access } = await setup();
    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: STAFF });

    const listed = listedIn(buildReadyPayload('member'), STAFF);
    expect(listed?.voiceAccessOnly).toBe(true);
    expect(listed?.lastMessageId).toBeNull();
    expect(access.canConnectToVoice('member', SPACE_ID, STAFF)).toBe(true);

    memberWs.send.mockClear();
    send('member', { type: 'voice_join', channelId: STAFF });
    expect(sent(memberWs).some((e) => e.type === 'voice_disconnected' || e.type === 'error')).toBe(false);
    expect(cm.getUserRoom('member')?.roomId).toBe(STAFF);
  });

  it('ends when the member leaves: the channel is taken out of their sidebar', async () => {
    const { cm, send, memberWs, buildReadyPayload, listedIn, access } = await setup();
    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: STAFF });
    memberWs.send.mockClear();

    send('member', { type: 'voice_leave' });

    expect(cm.getUserRoom('member')).toBeNull();
    expect(sent(memberWs)).toContainEqual(expect.objectContaining({ type: 'channel_deleted', channelId: STAFF }));
    expect(access.hasVoiceMoveAccess('member', STAFF)).toBe(false);
    expect(listedIn(buildReadyPayload('member'), STAFF)).toBeUndefined();

    memberWs.send.mockClear();
    send('member', { type: 'voice_join', channelId: STAFF });
    expect(sent(memberWs)).toContainEqual(expect.objectContaining({ type: 'voice_disconnected', reason: 'rejected' }));
  });

  it('ends when the member is moved on, and the next hidden channel gets its own', async () => {
    const { cm, send, memberWs, access } = await setup();
    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: STAFF });
    memberWs.send.mockClear();

    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: HIDDEN });

    expect(cm.getUserRoom('member')?.roomId).toBe(HIDDEN);
    const events = sent(memberWs);
    expect(events).toContainEqual(expect.objectContaining({ type: 'channel_deleted', channelId: STAFF }));
    expect(events).toContainEqual(expect.objectContaining({
      type: 'channel_updated', channel: expect.objectContaining({ id: HIDDEN, voiceAccessOnly: true }),
    }));
    expect(access.hasVoiceMoveAccess('member', STAFF)).toBe(false);
    expect(access.hasVoiceMoveAccess('member', HIDDEN)).toBe(true);
  });

  it('ends when a moderator disconnects the member', async () => {
    const { send, memberWs, access } = await setup();
    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: STAFF });
    memberWs.send.mockClear();

    send('mod', { type: 'voice_disconnect', userId: 'member' });

    expect(access.hasVoiceMoveAccess('member', STAFF)).toBe(false);
    expect(sent(memberWs)).toContainEqual(expect.objectContaining({ type: 'channel_deleted', channelId: STAFF }));
  });

  it('is never granted by a join of the member\'s own, even where CONNECT is left', async () => {
    const { cm, send, memberWs, buildReadyPayload, listedIn, access } = await setup();
    memberWs.send.mockClear();

    send('member', { type: 'voice_join', channelId: HIDDEN });

    expect(cm.getUserRoom('member')?.roomId).toBe(HIDDEN);
    expect(access.hasVoiceMoveAccess('member', HIDDEN)).toBe(false);
    expect(listedIn(buildReadyPayload('member'), HIDDEN)).toBeUndefined();
    expect(sent(memberWs).some((e) => e.type === 'channel_updated')).toBe(false);
  });

  it('adds only CONNECT to a channel the member sees but cannot join, and takes it back on leave', async () => {
    const { send, memberWs } = await setup();
    memberWs.send.mockClear();

    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: LOCKED });

    const granted = updatedChannel(sent(memberWs), LOCKED);
    expect(granted).toBeDefined();
    expect(granted?.voiceAccessOnly).toBeUndefined();
    const grantedPerms = permsOf(granted);
    expect(grantedPerms & PermissionBits.CONNECT).toBe(PermissionBits.CONNECT);
    expect(grantedPerms & PermissionBits.READ_MESSAGE_HISTORY).toBe(PermissionBits.READ_MESSAGE_HISTORY);

    memberWs.send.mockClear();
    send('member', { type: 'voice_leave' });

    const after = updatedChannel(sent(memberWs), LOCKED);
    expect(after).toBeDefined();
    expect(permsOf(after) & PermissionBits.CONNECT).toBe(0n);
    expect(sent(memberWs).some((e) => e.type === 'channel_deleted')).toBe(false);
  });

  it('grants nothing when the member could already see and join the channel', async () => {
    const { cm, send, memberWs, access } = await setup();
    cm.leaveRoom(OPEN, 'member');
    cm.createRoom(LOCKED, 'space', { type: 'space', spaceId: SPACE_ID });
    cm.joinRoom(LOCKED, 'member');
    memberWs.send.mockClear();

    send('mod', { type: 'voice_move', userId: 'member', targetChannelId: OPEN });

    expect(access.hasVoiceMoveAccess('member', OPEN)).toBe(false);
    expect(sent(memberWs).some((e) => e.type === 'channel_updated')).toBe(false);
  });
});
