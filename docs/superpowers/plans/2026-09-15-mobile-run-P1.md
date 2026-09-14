# Mobile Run Phase 1: Protocol Prerequisites and the Mobile Module

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the four protocol prerequisites (message nonce, home origin module, MediaPlane, Web Push server side) and the first half of the rebuilt mobile client (module skeleton, router, primitives, service worker, Spaces, Chat, Messages, Friends and You screens) on the `feat/mobile-app` integration branch.

**Architecture:** Fourteen independently gated tasks. P1.1 to P1.8 are protocol work in `packages/shared`, `packages/server` and `packages/web` that ships value to web and desktop on its own. P1.9 to P1.14 build `packages/web/src/mobile/` as a new module that `AppLayout` renders instead of `MobileShell`; the old mobile layout keeps working beside it and is deleted in P2.12, so nothing in this phase removes a screen the new module does not yet carry.

**Tech Stack:** pnpm workspaces, TypeScript strict, Fastify 4, Drizzle ORM with better-sqlite3, React 18, Vite 8, Tailwind CSS 3, Zustand 5, i18next, vitest with jsdom, Playwright, vite-plugin-pwa, livekit-client, Node `crypto` for VAPID and RFC 8291.

**Spec:** `docs/superpowers/specs/2026-09-15-mobile-app-run-design.md` (sections 2, 3 T1 and T2, 4, 5, 9)

**Master plan:** `docs/superpowers/plans/2026-09-15-mobile-run-master.md` (the P1 task table and interface blocks I1 to I7)

## Global Constraints

- Local only. No `git push`, no pull request, no GitHub comment, no deploy to a live instance. The checkout at `~/backspace-public` is never touched.
- Every commit is authored with `-c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com"`.
- Conventional-commit subject, plain prose body, no session links, no co-author trailers, no em dashes, no buzzword register.
- TypeScript strict. No `any`. No placeholder code, no TODO comments, no partial components.
- `pnpm typecheck` at the repository root is the typecheck. It builds `@backspace/shared` first and then runs `node scripts/check-i18n.mjs`; nothing else counts.
- `pnpm dev` must start server and web without errors after every merge. `scripts/mobile/dev-smoke.sh` (delivered by P0.5) asserts it.
- Every user-facing string in `packages/web` goes through i18next with `en`, `de` and `ru` entries. The rebuilt layout uses the `mobile` namespace, which already exists at `packages/web/src/locales/<lng>/mobile.json` and is registered in `packages/web/src/i18n/resources.ts`.
- `scripts/i18n/check.mjs` rule 5 fails a non-English value that is byte-identical to its English value unless the value is listed in `scripts/i18n-allowlist.json`. Every German and Russian value in this plan is written so it differs from the English one, so no allowlist edit is needed.
- `docs/systems/*.md` are updated in the same task that changes the structure they describe.
- No new dependency is added in this phase. `@playwright/test` arrived with P0.4; nothing else is needed, so no lockfile change and no `flatpak/node-sources.json` regeneration happens here.
- Task worktrees run `pnpm install --offline` first, retrying online once and reporting it. Never a symlinked `node_modules`: `@backspace/shared` resolves to source through the workspace link and a symlink would typecheck against the wrong branch.
- Interface blocks I1 to I5 in the master plan are binding. A task that has to change one changes the master plan in the same commit and says so in its result.
- P0 has already delivered: `@playwright/test` with the projects `mobile-android` and `mobile-ios` in `packages/web/playwright.config.ts`, the seeded fixture `packages/web/e2e/fixtures/instance.ts` exporting `startFixtureInstance(): Promise<{ baseUrl: string; stop(): Promise<void> }>` with the users of master-plan I7, and `scripts/mobile/dev-smoke.sh`. Assume all of it exists.

## File structure

New files this phase creates, and what each owns:

| File | Responsibility |
|---|---|
| `packages/server/drizzle/0014_message_client_nonce.sql` | The `client_nonce` columns and their unique indexes |
| `packages/server/drizzle/0015_push_subscriptions.sql` | The `push_subscriptions` table and the two VAPID columns |
| `packages/web/src/platform/homeOrigin.ts` | The one place that answers "what is the home instance" |
| `packages/web/src/media/MediaPlane.ts` | The interface the shells will implement |
| `packages/web/src/media/BrowserMediaPlane.ts` | The `livekit-client` implementation of it |
| `packages/web/src/media/selectMediaPlane.ts` | Picks the shell plane or the browser plane |
| `packages/web/src/media/tiles.ts` | `deriveGridTiles` and the tile types, moved out of the hook |
| `packages/web/src/media/identity.ts` | `parseIdentity`, moved out of the hook |
| `packages/server/src/push/vapid.ts` | ES256 key pair, JWK handling, RFC 8292 authorization header |
| `packages/server/src/push/encrypt.ts` | RFC 8291 `aes128gcm` body encryption |
| `packages/server/src/push/sender.ts` | RFC 8030 POST, failure accounting, subscription removal |
| `packages/server/src/push/triggers.ts` | Which event pushes to whom |
| `packages/server/src/push/identitySet.ts` | `resolveIdentitySet(userId)` |
| `packages/server/src/routes/push.ts` | The three push routes |
| `packages/web/src/mobile/router/*` | Tab, stack, sheet and browser-history state |
| `packages/web/src/mobile/components/*` | `TabBar`, `ScreenHeader`, `ListRow`, `Sheet`, `Drawer` |
| `packages/web/src/mobile/gestures/*` | Edge swipe back, drag to close, swipe to reply |
| `packages/web/src/mobile/screens/*` | One file per screen |
| `packages/web/src/mobile/MobileApp.tsx` | Root: tabs, stack, sheets, voice overlay, insets |
| `packages/web/src/mobile/rubric.md` | The score sheet the screenshot judges read |
| `packages/web/src/sw.ts` | The injected service worker: precache, push, notificationclick, badge |
| `packages/web/e2e/screens.spec.ts` | The screenshot spec every screen task extends |

---

### Task P1.1: Message nonce, server and shared

**After:** nothing. Starts immediately.

**Files:**
- Modify: `packages/shared/src/types.ts:206-215` (`Message`), `:329-343` (`DmMessage`), `:400` and `:407` (`ClientEvent`), `:586-590` (`CreateMessageRequest`), `:649-653` (`CreateDmMessageRequest`), `:1002-1012` (`FederationRelayEvent.message`)
- Modify: `packages/server/src/db/schema.ts:81-96` (`messages`), `:170-192` (`dmMessages`)
- Create: `packages/server/drizzle/0014_message_client_nonce.sql`
- Create: `packages/server/drizzle/meta/0014_snapshot.json` (generated by drizzle-kit)
- Modify: `packages/server/drizzle/meta/_journal.json` (generated, then the tag is corrected by hand)
- Modify: `packages/server/src/routes/messages.ts:173-215` (`buildMessageWithUser`), `:304-423` (POST handler)
- Modify: `packages/server/src/routes/dm.ts:176-220` (`buildDmMessageWithUser`), `:2478-2569` (POST handler)
- Modify: `packages/server/src/ws/events.ts:227-289` (`handleMessageCreate`), `:853` onward (`handleDmMessageCreate`)
- Modify: `packages/server/src/utils/federationOutbox.ts:548-573` (`buildRelayPayload`)
- Modify: `packages/server/src/routes/federation/events/dmMessages.ts:125-141` (the replica insert)
- Test: `packages/server/src/routes/messages.nonce.test.ts` (new), `packages/server/src/routes/dm.nonce.test.ts` (new), `packages/server/src/utils/federationOutbox.nonce.test.ts` (new)
- Docs: `docs/systems/api.md`, `docs/systems/database.md`, `docs/systems/websocket.md`, `docs/systems/dm-system.md`, `docs/systems/federation.md`

**Interfaces:**
- Consumes: nothing.
- Produces: interface block I1 of the master plan, verbatim:

```ts
// packages/shared/src/types.ts
export interface CreateMessageRequest { content: string; attachments?: string[]; replyToId?: string; nonce?: string }
export interface CreateDmMessageRequest { content?: string; attachments?: string[]; replyToId?: string; nonce?: string }
// Message and DmMessage payloads gain: nonce?: string
```

  Columns `messages.client_nonce TEXT NULL` and `dm_messages.client_nonce TEXT NULL`; unique indexes `messages_user_nonce_idx (user_id, client_nonce)` and `dm_messages_user_nonce_idx (user_id, client_nonce)`. On unique violation the server selects the existing row and replies `200` with it; first creation stays `201`. Attachment ids on a repeat that are not on the existing message are ignored. The WebSocket `message_create` payload and the DM relay event carry `nonce`.

  Also produced, for P1.2 and P1.7:

```ts
// packages/shared/src/types.ts
export interface FederationRelayEvent {
  // ...unchanged fields...
  message?: { /* ...unchanged fields... */; nonce?: string | null }
}
```

- [ ] **Step 1: Write the failing test for the REST space-channel route**

Create `packages/server/src/routes/messages.nonce.test.ts`:

```ts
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
  DEFAULT_EVERYONE_PERMISSIONS,
  permissionsToString,
} from '@backspace/shared/src/permissions.js';

setWorkerId(11);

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

const sendToChannel = vi.fn();
vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    sendToUser: vi.fn(),
    sendToChannel: (...args: unknown[]) => sendToChannel(...args),
    sendToSpace: vi.fn(),
    sendToDmMembers: vi.fn(),
    sendToRoom: vi.fn(),
    sendToAdmins: vi.fn(),
    getUserRoom: () => undefined,
    getRoom: () => undefined,
    getAllRooms: () => new Map(),
    getAllOnlineUserIds: () => [],
  },
}));

vi.mock('../utils/embedResolver.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/embedResolver.js')>();
  return { ...actual, resolveEmbeds: vi.fn(async () => {}), reResolveEmbeds: vi.fn(async () => {}) };
});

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

const NOW = 1_700_000_000_000;
const SPACE = 'space-1';
const CHANNEL = 'chan-general';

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
    createdAt: NOW,
  }).run();
}

async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const { messageRoutes } = await import('./messages.js');
  await app.register(messageRoutes);
  await app.ready();
  return app;
}

describe('POST /api/channels/:id/messages with a nonce', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });

    seedUser('alice');
    testDb.insert(schema.spaces).values({
      id: SPACE, name: SPACE, ownerId: 'alice', inviteCode: 'inv-1',
      visibility: 'private', createdAt: NOW,
    }).run();
    testDb.insert(schema.roles).values({
      id: SPACE, spaceId: SPACE, name: '@everyone',
      permissions: permissionsToString(DEFAULT_EVERYONE_PERMISSIONS), createdAt: NOW,
    }).run();
    testDb.insert(schema.spaceMembers).values({ spaceId: SPACE, userId: 'alice', joinedAt: NOW }).run();
    testDb.insert(schema.channels).values({
      id: CHANNEL, spaceId: SPACE, name: 'general', type: 'text',
      position: 0, categoryId: null, createdAt: NOW,
    }).run();

    currentUserId = 'alice';
    sendToChannel.mockClear();
    app = await buildApp();
  });

  it('creates once and answers 201 with the nonce echoed back', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/channels/${CHANNEL}/messages`,
      payload: { content: 'hello', nonce: 'n-1' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().nonce).toBe('n-1');
  });

  it('answers a repeat with 200 and the same message id, and broadcasts once', async () => {
    const first = await app.inject({
      method: 'POST',
      url: `/api/channels/${CHANNEL}/messages`,
      payload: { content: 'hello', nonce: 'n-1' },
    });
    const second = await app.inject({
      method: 'POST',
      url: `/api/channels/${CHANNEL}/messages`,
      payload: { content: 'hello', nonce: 'n-1' },
    });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json().id).toBe(first.json().id);
    expect(testDb.select().from(schema.messages).all()).toHaveLength(1);
    expect(sendToChannel).toHaveBeenCalledTimes(1);
  });

  it('keeps two different nonces apart', async () => {
    await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/messages`, payload: { content: 'hello', nonce: 'n-1' } });
    const res = await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/messages`, payload: { content: 'hello', nonce: 'n-2' } });
    expect(res.statusCode).toBe(201);
    expect(testDb.select().from(schema.messages).all()).toHaveLength(2);
  });

  it('lets a different author reuse the same nonce', async () => {
    seedUser('bob');
    testDb.insert(schema.spaceMembers).values({ spaceId: SPACE, userId: 'bob', joinedAt: NOW }).run();
    await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/messages`, payload: { content: 'hello', nonce: 'shared' } });
    currentUserId = 'bob';
    const res = await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/messages`, payload: { content: 'hello', nonce: 'shared' } });
    expect(res.statusCode).toBe(201);
    expect(testDb.select().from(schema.messages).all()).toHaveLength(2);
  });

  it('rejects a nonce longer than 64 characters', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/channels/${CHANNEL}/messages`,
      payload: { content: 'hello', nonce: 'x'.repeat(65) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('validation_failed');
  });

  it('stores no nonce when the client sends none, and repeats still create rows', async () => {
    await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/messages`, payload: { content: 'hello' } });
    await app.inject({ method: 'POST', url: `/api/channels/${CHANNEL}/messages`, payload: { content: 'hello' } });
    const rows = testDb.select().from(schema.messages).all();
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.clientNonce === null)).toBe(true);
  });

  it('ignores attachment ids sent on a repeat', async () => {
    testDb.insert(schema.attachments).values({
      id: 'att-1', messageId: null, dmMessageId: null, uploaderId: 'alice',
      filename: 'a.png', originalName: 'a.png', mimetype: 'image/png',
      size: 10, createdAt: NOW,
    }).run();
    testDb.insert(schema.attachments).values({
      id: 'att-2', messageId: null, dmMessageId: null, uploaderId: 'alice',
      filename: 'b.png', originalName: 'b.png', mimetype: 'image/png',
      size: 10, createdAt: NOW,
    }).run();

    await app.inject({
      method: 'POST', url: `/api/channels/${CHANNEL}/messages`,
      payload: { content: 'pic', attachments: ['att-1'], nonce: 'n-att' },
    });
    const res = await app.inject({
      method: 'POST', url: `/api/channels/${CHANNEL}/messages`,
      payload: { content: 'pic', attachments: ['att-1', 'att-2'], nonce: 'n-att' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().attachments).toHaveLength(1);
    const orphan = testDb.select().from(schema.attachments).where(eq(schema.attachments.id, 'att-2')).get();
    expect(orphan?.messageId).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/routes/messages.nonce.test.ts`
Expected: FAIL. The first failure is `SqliteError: table messages has no column named client_nonce` from the seed-free insert path, or `expected undefined to be 'n-1'` on the echoed nonce. Either way the suite is red because neither the column nor the field exists.

- [ ] **Step 3: Add the nonce fields to the shared types**

In `packages/shared/src/types.ts`, change `Message` (currently lines 206-215) to:

```ts
export interface Message {
  id: string;
  channelId: string;
  userId: string;
  replyToId: string | null;
  content: string | null;
  type?: 'user' | 'system';
  editedAt: number | null;
  createdAt: number;
  /**
   * The sender's idempotency key for this message, echoed back so a client
   * can match a server message to the optimistic bubble it created. Absent
   * on messages sent before the nonce existed and on relayed copies whose
   * origin instance predates it.
   */
  nonce?: string;
}
```

Change `DmMessage` (currently lines 329-343) to:

```ts
export interface DmMessage {
  id: string;
  dmChannelId: string;
  userId: string;
  content: string | null;
  type?: 'user' | 'system';
  createdAt: number;
  // Compatibility fields
  channelId?: string;
  replyToId?: string | null;
  editedAt?: number | null;
  // Federation relay identity
  sourceMessageId?: string | null;
  sourceInstance?: string | null;
  /** The sender's idempotency key; see Message.nonce. */
  nonce?: string;
}
```

Change `CreateMessageRequest` (currently lines 586-590) to:

```ts
export interface CreateMessageRequest {
  content: string;
  attachments?: string[];
  replyToId?: string;
  /**
   * Client-minted idempotency key, at most 64 characters. A repeat of a
   * request that already created a message returns that message with status
   * 200 instead of creating a second one.
   */
  nonce?: string;
}
```

Change `CreateDmMessageRequest` (currently lines 649-653) to:

```ts
export interface CreateDmMessageRequest {
  content?: string;
  attachments?: string[];
  replyToId?: string;
  /** Client-minted idempotency key, at most 64 characters. */
  nonce?: string;
}
```

Change the two `ClientEvent` variants (currently lines 400 and 407) to:

```ts
  | { type: 'message_create'; channelId: string; content: string; replyToId?: string; nonce?: string }
```

```ts
  | { type: 'dm_message_create'; dmChannelId: string; content?: string; attachments?: string[]; replyToId?: string; nonce?: string }
```

Change the `message` member of `FederationRelayEvent` (currently lines 1002-1012) to:

```ts
  message?: {
    userId: string;
    homeUserId: string;
    homeInstance: string;
    type?: 'user' | 'system';
    content: string | null;
    replyToId: string | null;
    editedAt: number | null;
    createdAt: number;
    attachments?: FederationRelayAttachment[];
    /**
     * The author's idempotency key. Carried so a replica stores the same
     * value and a client that reaches the replica can still match its own
     * optimistic bubble. Omitted when the origin has none.
     */
    nonce?: string | null;
  };
```

- [ ] **Step 4: Add the columns and indexes to the Drizzle schema**

In `packages/server/src/db/schema.ts`, replace lines 81-96 with:

```ts
export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  channelId: text('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id),
  replyToId: text('reply_to_id'),
  content: text('content'),
  editedAt: integer('edited_at'),
  /** Sender-minted idempotency key. Null for messages sent without one. */
  clientNonce: text('client_nonce'),
  createdAt: integer('created_at').notNull(),
}, (table) => ({
  replyToFk: foreignKey({
    columns: [table.replyToId],
    foreignColumns: [table.id],
  }).onDelete('set null'),
  channelIdx: index('idx_messages_channel_id').on(table.channelId),
  userIdx: index('idx_messages_user_id').on(table.userId),
  // SQLite treats NULLs as distinct in a unique index, so rows without a
  // nonce never collide and no partial predicate is needed.
  userNonceIdx: uniqueIndex('messages_user_nonce_idx').on(table.userId, table.clientNonce),
}));
```

And replace lines 170-192 with:

```ts
export const dmMessages = sqliteTable('dm_messages', {
  id: text('id').primaryKey(),
  dmChannelId: text('dm_channel_id').notNull().references(() => dmChannels.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id),
  replyToId: text('reply_to_id'),
  content: text('content'),
  type: text('type').notNull().default('user'),
  editedAt: integer('edited_at'),
  sourceInstance: text('source_instance'),
  sourceMessageId: text('source_message_id'),
  encryptionVersion: integer('encryption_version').default(0),
  /** Sender-minted idempotency key; on a replica it is the origin author's. */
  clientNonce: text('client_nonce'),
  createdAt: integer('created_at').notNull(),
}, (table) => ({
  replyToFk: foreignKey({
    columns: [table.replyToId],
    foreignColumns: [table.id],
  }).onDelete('set null'),
  channelIdx: index('idx_dm_messages_dm_channel_id').on(table.dmChannelId),
  userIdx: index('idx_dm_messages_user_id').on(table.userId),
  sourceUniqueIdx: uniqueIndex('idx_dm_messages_source_unique')
    .on(table.sourceInstance, table.sourceMessageId)
    .where(sql`source_instance IS NOT NULL`),
  userNonceIdx: uniqueIndex('dm_messages_user_nonce_idx').on(table.userId, table.clientNonce),
}));
```

- [ ] **Step 5: Generate the migration and fix its name**

Run: `pnpm --filter @backspace/server db:generate`

drizzle-kit writes `packages/server/drizzle/0014_<random-slug>.sql`, `packages/server/drizzle/meta/0014_snapshot.json`, and appends an entry to `packages/server/drizzle/meta/_journal.json`. Expected SQL, which must match the generated file exactly apart from the filename:

```sql
ALTER TABLE `messages` ADD `client_nonce` text;--> statement-breakpoint
ALTER TABLE `dm_messages` ADD `client_nonce` text;--> statement-breakpoint
CREATE UNIQUE INDEX `messages_user_nonce_idx` ON `messages` (`user_id`,`client_nonce`);--> statement-breakpoint
CREATE UNIQUE INDEX `dm_messages_user_nonce_idx` ON `dm_messages` (`user_id`,`client_nonce`);
```

Then rename the file to a descriptive name, the way `0002_peer_approval_token.sql` and `0005_group_dm_metadata.sql` already are:

```bash
cd /Users/jbraun/backspace-mobile/packages/server/drizzle
mv 0014_*.sql 0014_message_client_nonce.sql
```

And edit the new entry in `packages/server/drizzle/meta/_journal.json` so its `tag` matches the renamed file. The entry drizzle-kit appended becomes:

```json
    {
      "idx": 14,
      "version": "6",
      "when": 1789000000000,
      "tag": "0014_message_client_nonce",
      "breakpoints": true
    }
```

Leave the `when` value drizzle-kit generated; only the `tag` changes. The migrator reads the journal, so a tag that does not match the file on disk is a boot failure, and the tests that replay `drizzle/*.sql` in filename order would silently skip the migration.

- [ ] **Step 6: Carry the nonce into the hydrated payloads**

In `packages/server/src/routes/messages.ts`, inside `buildMessageWithUser` (line 181 onward), add the field right after `createdAt`:

```ts
    createdAt: message.createdAt,
    ...(message.clientNonce ? { nonce: message.clientNonce } : {}),
    user: sanitizeUser(user),
```

In `packages/server/src/routes/dm.ts`, inside `buildDmMessageWithUser` (line 184 onward), add it after `sourceInstance`:

```ts
    sourceInstance: message.sourceInstance ?? null,
    ...(message.clientNonce ? { nonce: message.clientNonce } : {}),
    user: sanitizeUser(user),
```

The spread form keeps the field off the wire entirely when there is no nonce, which matches how `type` is already handled in `buildRelayPayload`.

- [ ] **Step 7: Make the space-channel POST route idempotent**

In `packages/server/src/routes/messages.ts`, change the destructuring at line 315 to:

```ts
    const { content, attachments: attachmentIds, replyToId, nonce } = request.body;
```

Insert this block immediately after the reply-target check (after line 345, before `const db = getDb();`):

```ts
    // The nonce is the client's idempotency key. It is validated before the
    // lookup so a malformed one is a request error rather than a silent miss.
    if (nonce !== undefined && (typeof nonce !== 'string' || nonce.length === 0 || nonce.length > MAX_NONCE_LENGTH)) {
      return sendError(reply, 400, 'validation_failed');
    }
```

Then, after `const db = getDb();` (line 347) and *before* the attachment-ownership loop, insert:

```ts
    // A repeat answers with the message the first attempt created. This runs
    // before the attachment check on purpose: on a repeat the ids are already
    // linked to that message, so the ownership check would reject them.
    if (nonce) {
      const existing = db.select().from(schema.messages)
        .where(and(eq(schema.messages.userId, request.userId), eq(schema.messages.clientNonce, nonce)))
        .get();
      if (existing) {
        const hydrated = getMessageWithUser(existing.id);
        if (!hydrated) return sendError(reply, 500, 'internal_error');
        return reply.code(200).send(hydrated);
      }
    }
```

Add `clientNonce` to the insert inside the transaction (line 367 onward):

```ts
      tx.insert(schema.messages).values({
        id: messageId,
        channelId: id,
        userId: request.userId,
        replyToId: replyToId || null,
        content: content?.trim() || null,
        clientNonce: nonce ?? null,
        createdAt: now,
      }).run();
```

Wrap the whole `db.transaction(...)` call so a racing duplicate loses cleanly:

```ts
    try {
      db.transaction((tx) => {
        // ...the existing insert and attachment-linking body, unchanged...
      });
    } catch (err) {
      // Two requests with the same nonce can pass the lookup above at the same
      // time; the unique index decides which one creates the row and the loser
      // returns the winner's message.
      if (nonce && isUniqueViolation(err)) {
        const existing = db.select().from(schema.messages)
          .where(and(eq(schema.messages.userId, request.userId), eq(schema.messages.clientNonce, nonce)))
          .get();
        const hydrated = existing ? getMessageWithUser(existing.id) : null;
        if (hydrated) return reply.code(200).send(hydrated);
      }
      throw err;
    }
```

Add the constant and the helper near the top of the file, after the imports:

```ts
/** The nonce is a UUID in practice; the cap bounds what an index has to hold. */
const MAX_NONCE_LENGTH = 64;

/** better-sqlite3 reports a unique-index conflict with this code. */
function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null
    && (err as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE';
}
```

`and` must be in the `drizzle-orm` import at the top of the file if it is not already; `getMessageWithUser` is already exported from this module.

- [ ] **Step 8: Run the space-channel test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/routes/messages.nonce.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 9: Write the failing test for the DM route**

Create `packages/server/src/routes/dm.nonce.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import { setWorkerId } from '../utils/snowflake.js';

setWorkerId(12);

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
  connectionManager: {
    sendToUser: vi.fn(),
    sendToChannel: vi.fn(),
    sendToSpace: vi.fn(),
    sendToDmMembers: vi.fn(),
    sendToRoom: vi.fn(),
    sendToAdmins: vi.fn(),
    getUserRoom: () => undefined,
    getRoom: () => undefined,
    getAllRooms: () => new Map(),
    getAllOnlineUserIds: () => [],
  },
}));

const queueDmRelay = vi.fn();
vi.mock('../utils/federationOutbox.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/federationOutbox.js')>();
  return { ...actual, queueDmRelay: (...args: unknown[]) => queueDmRelay(...args) };
});

vi.mock('../utils/embedResolver.js', async (importActual) => {
  const actual = await importActual<typeof import('../utils/embedResolver.js')>();
  return { ...actual, resolveEmbeds: vi.fn(async () => {}), reResolveEmbeds: vi.fn(async () => {}) };
});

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

const NOW = 1_700_000_000_000;
const DM = 'dm-1';

function seedUser(id: string): void {
  testDb.insert(schema.users).values({
    id, username: id, displayName: null, passwordHash: 'x', status: 'offline',
    isAdmin: 0, isDeleted: 0, discoverable: 1, createdAt: NOW,
  }).run();
}

async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const { dmRoutes } = await import('./dm.js');
  await app.register(dmRoutes);
  await app.ready();
  return app;
}

describe('POST /api/dm/:id/messages with a nonce', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });

    seedUser('alice');
    seedUser('bob');
    testDb.insert(schema.dmChannels).values({
      id: DM, ownerId: null, federatedId: 'fed-1', createdAt: NOW,
    }).run();
    testDb.insert(schema.dmMembers).values({ dmChannelId: DM, userId: 'alice', closed: 0 }).run();
    testDb.insert(schema.dmMembers).values({ dmChannelId: DM, userId: 'bob', closed: 0 }).run();

    currentUserId = 'alice';
    queueDmRelay.mockClear();
    app = await buildApp();
  });

  it('creates once and answers 201 with the nonce echoed back', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/dm/${DM}/messages`,
      payload: { content: 'hi', nonce: 'd-1' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().nonce).toBe('d-1');
  });

  it('answers a repeat with 200, the same id, and relays once', async () => {
    const first = await app.inject({ method: 'POST', url: `/api/dm/${DM}/messages`, payload: { content: 'hi', nonce: 'd-1' } });
    const second = await app.inject({ method: 'POST', url: `/api/dm/${DM}/messages`, payload: { content: 'hi', nonce: 'd-1' } });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json().id).toBe(first.json().id);
    expect(testDb.select().from(schema.dmMessages).all()).toHaveLength(1);
    expect(queueDmRelay).toHaveBeenCalledTimes(1);
  });

  it('rejects a nonce longer than 64 characters', async () => {
    const res = await app.inject({
      method: 'POST', url: `/api/dm/${DM}/messages`,
      payload: { content: 'hi', nonce: 'x'.repeat(65) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('validation_failed');
  });

  it('leaves the column null when no nonce is sent', async () => {
    await app.inject({ method: 'POST', url: `/api/dm/${DM}/messages`, payload: { content: 'hi' } });
    const row = testDb.select().from(schema.dmMessages).all()[0];
    expect(row?.clientNonce).toBeNull();
  });
});
```

- [ ] **Step 10: Run the DM test to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/routes/dm.nonce.test.ts`
Expected: FAIL with `expected undefined to be 'd-1'` on the first case and `expected 2 to be 1` on the repeat case, because the DM route ignores the field.

- [ ] **Step 11: Make the DM POST route idempotent**

In `packages/server/src/routes/dm.ts`, change the destructuring at line 2488 to:

```ts
    const { content, attachments: attachmentIds, replyToId, nonce } = request.body;
```

After the reply-target check (after line 2512), insert:

```ts
    if (nonce !== undefined && (typeof nonce !== 'string' || nonce.length === 0 || nonce.length > MAX_NONCE_LENGTH)) {
      return sendError(reply, 400, 'validation_failed');
    }
```

After `const db = getDb();` (line 2514) and before the attachment-ownership loop, insert:

```ts
    // Same rule as the space-channel route: the repeat is answered before the
    // attachment check, because a repeat's ids are already linked.
    if (nonce) {
      const existing = db.select().from(schema.dmMessages)
        .where(and(eq(schema.dmMessages.userId, request.userId), eq(schema.dmMessages.clientNonce, nonce)))
        .get();
      if (existing) {
        const hydrated = getDmMessageWithUser(existing.id);
        if (!hydrated) return sendError(reply, 500, 'message_create_failed');
        return reply.code(200).send(hydrated);
      }
    }
```

Add `clientNonce` to the insert (line 2533 onward):

```ts
      tx.insert(schema.dmMessages).values({
        id: messageId,
        dmChannelId: id,
        userId: request.userId,
        replyToId: replyToId || null,
        content: content?.trim() || null,
        clientNonce: nonce ?? null,
        createdAt: now,
      }).run();
```

Wrap the transaction the same way:

```ts
    try {
      db.transaction((tx) => {
        // ...the existing insert and attachment-linking body, unchanged...
      });
    } catch (err) {
      if (nonce && isUniqueViolation(err)) {
        const existing = db.select().from(schema.dmMessages)
          .where(and(eq(schema.dmMessages.userId, request.userId), eq(schema.dmMessages.clientNonce, nonce)))
          .get();
        const hydrated = existing ? getDmMessageWithUser(existing.id) : null;
        if (hydrated) return reply.code(200).send(hydrated);
      }
      throw err;
    }
```

Export the two helpers from `messages.ts` rather than duplicating them. At the end of the constant block in `packages/server/src/routes/messages.ts`, change the two declarations added in step 7 to exports:

```ts
/** The nonce is a UUID in practice; the cap bounds what an index has to hold. */
export const MAX_NONCE_LENGTH = 64;

/** better-sqlite3 reports a unique-index conflict with this code. */
export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null
    && (err as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE';
}
```

and import them in `packages/server/src/routes/dm.ts`:

```ts
import { MAX_NONCE_LENGTH, isUniqueViolation } from './messages.js';
```

- [ ] **Step 12: Run the DM test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/routes/dm.nonce.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 13: Make the two WebSocket create handlers idempotent**

In `packages/server/src/ws/events.ts`, `handleMessageCreate` (line 227): add the nonce read after `replyToId` (line 230):

```ts
  const nonce = typeof event.nonce === 'string' ? event.nonce : undefined;
```

After the reply-target check (after line 261), insert:

```ts
  if (nonce !== undefined && (nonce.length === 0 || nonce.length > MAX_NONCE_LENGTH)) {
    connectionManager.sendToUser(userId, { type: 'error', message: 'Invalid nonce' });
    return;
  }
```

After `const db = getDb();` (line 263), insert:

```ts
  // A resend of the same nonce does not create a second message and does not
  // re-broadcast to the channel; the sender alone is told what already exists.
  if (nonce) {
    const existing = db.select().from(schema.messages)
      .where(and(eq(schema.messages.userId, userId), eq(schema.messages.clientNonce, nonce)))
      .get();
    if (existing) {
      const hydrated = getMessageWithUser(existing.id);
      if (hydrated) connectionManager.sendToUser(userId, { type: 'message_created', message: hydrated });
      return;
    }
  }
```

Add `clientNonce: nonce ?? null,` to the insert at line 267, and wrap that insert:

```ts
  try {
    db.insert(schema.messages).values({
      id: messageId,
      channelId,
      userId,
      replyToId: replyToId || null,
      content: content.trim(),
      clientNonce: nonce ?? null,
      createdAt: now,
    }).run();
  } catch (err) {
    if (nonce && isUniqueViolation(err)) {
      const existing = db.select().from(schema.messages)
        .where(and(eq(schema.messages.userId, userId), eq(schema.messages.clientNonce, nonce)))
        .get();
      const hydrated = existing ? getMessageWithUser(existing.id) : null;
      if (hydrated) connectionManager.sendToUser(userId, { type: 'message_created', message: hydrated });
      return;
    }
    throw err;
  }
```

Apply the identical treatment to `handleDmMessageCreate` (line 853), against `schema.dmMessages`, `getDmMessageWithUser` and the `dm_message_created` event type, and leave its `broadcastDmMessage` and `queueDmRelay` calls on the create path only, so a repeat neither rebroadcasts nor re-relays.

Add the imports at the top of `packages/server/src/ws/events.ts`:

```ts
import { MAX_NONCE_LENGTH, isUniqueViolation } from '../routes/messages.js';
```

`and` is already imported from `drizzle-orm` in this file; if it is not, add it.

- [ ] **Step 14: Write the failing test for the relay payload**

Create `packages/server/src/utils/federationOutbox.nonce.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { buildRelayPayload } from './federationOutbox.js';

const USER = { id: 'local-1', homeUserId: 'home-1', homeInstance: 'nova.test' };

describe('buildRelayPayload carries the nonce', () => {
  it('includes the nonce when the message has one', () => {
    const payload = buildRelayPayload(
      { id: 'm-1', content: 'hi', replyToId: null, editedAt: null, createdAt: 1, nonce: 'n-1' },
      USER,
    );
    expect(payload.nonce).toBe('n-1');
  });

  it('omits the field entirely when the message has none', () => {
    const payload = buildRelayPayload(
      { id: 'm-2', content: 'hi', replyToId: null, editedAt: null, createdAt: 1 },
      USER,
    );
    expect('nonce' in payload).toBe(false);
  });
});
```

- [ ] **Step 15: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/utils/federationOutbox.nonce.test.ts`
Expected: FAIL with a TypeScript error on the `nonce` property of the first argument, and `expected undefined to be 'n-1'`.

- [ ] **Step 16: Carry the nonce through the relay, both directions**

In `packages/server/src/utils/federationOutbox.ts`, change `buildRelayPayload` (lines 548-573) to:

```ts
export function buildRelayPayload(
  message: {
    id: string;
    type?: 'user' | 'system' | null;
    content: string | null;
    replyToId?: string | null;
    editedAt?: number | null;
    createdAt: number;
    nonce?: string | null;
  },
  user: {
    id: string;
    homeUserId: string | null;
    homeInstance: string | null;
  },
): NonNullable<FederationRelayEvent['message']> {
  return {
    userId: user.id,
    homeUserId: user.homeUserId || user.id,
    homeInstance: user.homeInstance || getOurOrigin(),
    ...(message.type === 'system' ? { type: 'system' as const } : {}),
    content: message.content,
    replyToId: message.replyToId ?? null,
    editedAt: message.editedAt ?? null,
    createdAt: message.createdAt,
    ...(message.nonce ? { nonce: message.nonce } : {}),
  };
}
```

Callers pass a `DmMessageWithUser`, which now carries `nonce` from step 6, so no call site changes.

In `packages/server/src/routes/federation/events/dmMessages.ts`, change the replica insert (lines 126-141) to:

```ts
  // Insert the message
  const localMessageId = generateSnowflake();
  try {
    db.insert(schema.dmMessages)
      .values({
        id: localMessageId,
        dmChannelId: localDmChannelId,
        userId: authorUser.id,
        content: event.message.content,
        type: event.message.type === 'system' ? 'system' : 'user',
        replyToId: null,
        createdAt: event.message.createdAt,
        editedAt: null,
        sourceInstance,
        sourceMessageId: event.messageId,
        encryptionVersion: 0,
        clientNonce: event.message.nonce ?? null,
      })
      .run();
  } catch (err) {
    // The (user_id, client_nonce) index can also catch a duplicate that the
    // (sourceInstance, sourceMessageId) lookup above missed, for instance the
    // same author's message arriving through two peers. It is the same
    // message either way, so it is reported as a duplicate, not an error.
    if (isUniqueViolation(err)) {
      rejected.push({ messageId: event.messageId, reason: 'duplicate' });
      return;
    }
    throw err;
  }
```

Add the import at the top of that file:

```ts
import { isUniqueViolation } from '../../messages.js';
```

- [ ] **Step 17: Run the relay test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/utils/federationOutbox.nonce.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 18: Run the whole server suite and the typecheck**

Run: `pnpm --filter @backspace/server exec vitest run`
Expected: PASS. The existing suites replay `drizzle/*.sql`, so they pick up the new columns without changes.

Run: `pnpm typecheck`
Expected: PASS with no output beyond `i18n check: no findings.`

- [ ] **Step 19: Update the docs**

`docs/systems/api.md`, section "Messages (`routes/messages.ts`)", replace the POST line and add a paragraph after the existing `replyToId` note:

```
POST   /channels/:id/messages  { content, attachments?, replyToId?, nonce? } → { message }  [SEND_MESSAGES, +ATTACH_FILES]
```

```
`nonce` is a client-minted idempotency key of at most 64 characters. The first request that carries one creates the message and answers `201`; a repeat of the same `(author, nonce)` pair answers `200` with the message that already exists, broadcasts nothing, and ignores any attachment ids that are not already linked to it, leaving them to the storage janitor. A nonce that is empty or longer than 64 characters is `400 validation_failed`. The uniqueness scope is the author, not the channel.
```

Same section for DMs: change the DM POST line to `POST   /dm/:id/messages        { content, attachments?, replyToId?, nonce? } → { message }` and add the sentence `The `nonce` rule is the same as for space channels; a repeat also skips the federation relay.`

`docs/systems/api.md`, section "Instance (`routes/instance.ts`)": no change in this task.

`docs/systems/database.md`, table `messages`: add the row

```
| clientNonce | text | Sender-minted idempotency key; unique per (userId, clientNonce). Null when the client sent none. |
```

and table `dm_messages`: add the row

```
| clientNonce | text | | Sender-minted idempotency key; unique per (userId, clientNonce). On a replica it holds the origin author's value. |
```

Add a sentence under each table: `SQLite treats NULLs as distinct in a unique index, so any number of rows may carry a null nonce.`

`docs/systems/websocket.md`, section "Client → Server / Messages": change the `message_create` row's fields to `channelId, content, replyToId?, nonce?` and add a note under the table:

```
`nonce` is the same idempotency key the REST routes take. A repeat is not
inserted and not broadcast; the sender alone receives `message_created` with
the message that already exists.
```

Do the same for the `dm_message_create` row in "Client → Server / DM Messages". In "Server → Client / Messages", add under the table:

```
`MessageWithUser` and `DmMessageWithUser` carry `nonce` when the author sent
one, so a client can match the event to its own optimistic bubble.
```

`docs/systems/dm-system.md`, section "Send Message": change the Request line to `**Request:** `{ content?: string, attachments?: string[], replyToId?: string, nonce?: string }`` and add a Validation bullet:

```
- `nonce`, when present, must be a non-empty string of at most 64 characters. A repeat of an `(author, nonce)` pair that already exists returns that message with `200` and does not broadcast, relay or link attachments.
```

In section "Outbound: Relay Payload Structure", add `nonce: message.nonce,  // only when set` to the code block and the sentence `The nonce travels so a replica stores the author's key and a client reaching the replica can still reconcile its own bubble.`

In section "Inbound: Message Create", add to the Deduplication line:

```
A unique violation on `(user_id, client_nonce)` is also treated as a duplicate, which covers the same author's message arriving through two peers.
```

`docs/systems/federation.md`, section "Message Deduplication" (line 870): add:

```
Since the message nonce landed, the replica also stores `dm_messages.client_nonce` from `event.message.nonce`. The `(user_id, client_nonce)` unique index is a second dedup net behind `(source_instance, source_message_id)`; a violation is reported as `duplicate`, never as an error.
```

- [ ] **Step 20: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/shared/src/types.ts packages/server/src/db/schema.ts \
  packages/server/drizzle/0014_message_client_nonce.sql \
  packages/server/drizzle/meta/0014_snapshot.json packages/server/drizzle/meta/_journal.json \
  packages/server/src/routes/messages.ts packages/server/src/routes/dm.ts \
  packages/server/src/ws/events.ts packages/server/src/utils/federationOutbox.ts \
  packages/server/src/routes/federation/events/dmMessages.ts \
  packages/server/src/routes/messages.nonce.test.ts packages/server/src/routes/dm.nonce.test.ts \
  packages/server/src/utils/federationOutbox.nonce.test.ts \
  docs/systems/api.md docs/systems/database.md docs/systems/websocket.md \
  docs/systems/dm-system.md docs/systems/federation.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(messages): accept a client nonce so a retried send cannot double-post" \
  -m "A send that times out is indistinguishable from a send that failed, so the client retries and the message is posted twice. Both message tables gain a nullable client_nonce with a unique index on (user_id, client_nonce), and both create paths, REST and WebSocket, answer a repeat with the message the first attempt created instead of making a second one. The first creation keeps 201 and a repeat answers 200, which is the signal the client needs to tell the two apart.

Attachment ids sent again on a repeat are ignored rather than relinked, because they already belong to the existing message; the storage janitor collects any that were never linked.

The DM relay carries the nonce so a replica stores the author's key, and a unique violation on the replica is reported as a duplicate, which also covers the same message reaching an instance through two peers."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/server exec vitest run` with `--maxWorkers=2`), review. No screen.

---
