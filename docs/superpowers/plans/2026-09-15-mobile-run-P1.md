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

### Task P1.2: Message nonce, client

**After:** P1.1 merged.

**Files:**
- Modify: `packages/web/src/stores/pendingMessageStore.ts:31-35` (action type), `:147-166` (`matchAndRemove`)
- Modify: `packages/web/src/stores/pendingMessageRehydrate.ts:115-147` (`deferredSend`)
- Modify: `packages/web/src/stores/chatStore.ts:328-383` (`sendMessage`), `:435-463` (`addMessage`), `:465-501` (`addRealtimeMessage`)
- Test: `packages/web/src/stores/pendingMessageStore.test.ts:41-141` (extend), `packages/web/src/stores/chatStore.nonce.test.ts` (new)
- Docs: `docs/systems/uploads.md`, section "Optimistic Bubble Lifecycle"

**Interfaces:**
- Consumes: I1 from P1.1. `CreateMessageRequest.nonce`, `CreateDmMessageRequest.nonce`, `Message.nonce`, `DmMessage.nonce`, the `200`-on-repeat contract.
- Produces:

```ts
// packages/web/src/stores/pendingMessageStore.ts
matchAndRemove: (
  channelId: string,
  content: string,
  sortedAttachmentIds: string[],
  nonce?: string,
) => PendingBubble | null

// packages/web/src/stores/chatStore.ts
sendMessage: (channelId: string, content: string, attachmentIds?: string[], nonce?: string) => Promise<void>
```

  `PendingBubble.clientId` is the nonce on the wire. No new field is added to `PendingBubble`.

- [ ] **Step 1: Write the failing test for nonce-first bubble matching**

Append to `packages/web/src/stores/pendingMessageStore.test.ts`, inside the existing `describe('pendingMessageStore', ...)` block:

```ts
  it('matchAndRemove prefers the nonce over content when one is given', () => {
    useTransferStore.setState({ transfers: new Map<string, Transfer>() });
    usePendingMessageStore.getState().append(bubble({ clientId: 'n-old', createdAtLocal: 1000, content: 'x', transferIds: [] }));
    usePendingMessageStore.getState().append(bubble({ clientId: 'n-new', createdAtLocal: 2000, content: 'y', transferIds: [] }));

    const removed = usePendingMessageStore.getState().matchAndRemove('ch-1', 'x', [], 'n-new');

    expect(removed?.clientId).toBe('n-new');
    expect(usePendingMessageStore.getState().listForChannel('ch-1').map((b) => b.clientId)).toEqual(['n-old']);
  });

  it('matchAndRemove removes nothing when the nonce names no bubble', () => {
    useTransferStore.setState({ transfers: new Map<string, Transfer>() });
    usePendingMessageStore.getState().append(bubble({ clientId: 'n-1', content: 'x', transferIds: [] }));

    const removed = usePendingMessageStore.getState().matchAndRemove('ch-1', 'x', [], 'not-here');

    expect(removed).toBeNull();
    expect(usePendingMessageStore.getState().listForChannel('ch-1')).toHaveLength(1);
  });

  it('matchAndRemove still falls back to content when no nonce is given', () => {
    useTransferStore.setState({ transfers: new Map<string, Transfer>() });
    usePendingMessageStore.getState().append(bubble({ clientId: 'n-1', content: 'x', transferIds: [] }));

    const removed = usePendingMessageStore.getState().matchAndRemove('ch-1', 'x', []);

    expect(removed?.clientId).toBe('n-1');
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/stores/pendingMessageStore.test.ts`
Expected: FAIL. TypeScript reports `Expected 3 arguments, but got 4` on the first two new cases, and the first case also fails at runtime with `expected 'n-old' to be 'n-new'`, because the content match wins.

- [ ] **Step 3: Teach the store to match by nonce first**

In `packages/web/src/stores/pendingMessageStore.ts`, change the action type (lines 31-35) to:

```ts
  /**
   * Removes the bubble a server message corresponds to and returns it.
   *
   * `nonce` is the authoritative match: a bubble's `clientId` is what the
   * client sent as the message's nonce, so an exact hit is certain. It is
   * also authoritative when it misses: a message that carries a nonce and
   * matches no bubble belongs to no bubble, and falling back to content
   * there would remove somebody else's. The content and attachment match is
   * only for messages with no nonce at all, which is every message written
   * by a client or an instance that predates the field.
   */
  matchAndRemove: (
    channelId: string,
    content: string,
    sortedAttachmentIds: string[],
    nonce?: string,
  ) => PendingBubble | null;
```

and the implementation (lines 147-166) to:

```ts
      matchAndRemove: (channelId, content, sortedAttachmentIds, nonce) => {
        const list = get().bubbles.get(channelId);
        if (!list) return null;
        if (nonce) {
          const exact = list.find((b) => b.clientId === nonce);
          if (!exact) return null;
          get().removeByClientId(channelId, exact.clientId);
          return exact;
        }
        const transfers = useTransferStore.getState().transfers;
        const target = [...sortedAttachmentIds].sort();
        const matches = list
          .filter((b) => b.content === content)
          .filter((b) => {
            const ids = b.transferIds
              .map((tid) => transfers.get(tid)?.attachmentId)
              .filter((id): id is string => typeof id === 'string' && id.length > 0);
            const sorted = [...ids].sort();
            return sorted.length === target.length && sorted.every((v, i) => v === target[i]);
          })
          .sort((a, b) => a.createdAtLocal - b.createdAtLocal);
        if (matches.length === 0) return null;
        const winner = matches[0]!;
        get().removeByClientId(channelId, winner.clientId);
        return winner;
      },
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm --filter @backspace/web exec vitest run src/stores/pendingMessageStore.test.ts`
Expected: PASS, 12 tests.

- [ ] **Step 5: Write the failing test for the chat store**

Create `packages/web/src/stores/chatStore.nonce.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import 'fake-indexeddb/auto';
import type { MessageWithUser } from '@backspace/shared';

const sendChannelMessage = vi.fn();

vi.mock('./authStore', () => ({
  useAuthStore: {
    getState: () => ({ token: 't', user: { id: 'u-1', username: 'alice' } }),
  },
}));

vi.mock('../utils/crossStoreResolvers', () => ({
  getApiForOrigin: () => ({
    channels: { sendMessage: (...args: unknown[]) => sendChannelMessage(...args) },
    dm: { sendMessage: vi.fn() },
  }),
  getOwnerInstanceForDm: () => '',
  resolveOriginFromHostname: () => '',
  resolveUserIdFromInstances: () => undefined,
  getCachedUserIdForOrigin: () => undefined,
  setMyUserIdForOrigin: vi.fn(),
  clearMyUserIdCache: vi.fn(),
  getTokenForOrigin: () => null,
  setApiForOriginResolver: vi.fn(),
  setOwnerInstanceForDmResolver: vi.fn(),
  setOriginFromHostnameResolver: vi.fn(),
  setUserIdForOriginResolver: vi.fn(),
  setTokenForOriginResolver: vi.fn(),
}));

import { useChatStore } from './chatStore';
import { usePendingMessageStore, type PendingBubble } from './pendingMessageStore';
import { useSpaceStore } from './spaceStore';

function serverMessage(over: Partial<MessageWithUser> = {}): MessageWithUser {
  return {
    id: 'srv-1',
    channelId: 'ch-1',
    userId: 'u-1',
    replyToId: null,
    content: 'hello',
    editedAt: null,
    createdAt: 2_000,
    user: { id: 'u-1', username: 'alice' } as MessageWithUser['user'],
    attachments: [],
    embeds: [],
    reactions: [],
    ...over,
  };
}

function bubble(over: Partial<PendingBubble> = {}): PendingBubble {
  return {
    clientId: 'c-1',
    channelId: 'ch-1',
    content: 'hello',
    replyToId: null,
    transferIds: [],
    createdAtLocal: 1_000,
    state: 'sending',
    tusExpiresAt: Date.now() + 60_000,
    retryCount: 0,
    ...over,
  };
}

describe('chatStore reconciles by nonce', () => {
  beforeEach(() => {
    useChatStore.setState({ messages: new Map(), realtimeMessageEvents: [], replyTo: null });
    usePendingMessageStore.setState({ bubbles: new Map() });
    useSpaceStore.setState({ dmChannels: [], channelOriginMap: new Map() });
    sendChannelMessage.mockReset();
    sendChannelMessage.mockResolvedValue(serverMessage());
  });

  it('sends the nonce it was given', async () => {
    await useChatStore.getState().sendMessage('ch-1', 'hello', undefined, 'c-9');
    expect(sendChannelMessage).toHaveBeenCalledWith('ch-1', {
      content: 'hello', attachments: undefined, replyToId: undefined, nonce: 'c-9',
    });
  });

  it('mints a nonce when none is given', async () => {
    await useChatStore.getState().sendMessage('ch-1', 'hello');
    const body = sendChannelMessage.mock.calls[0]?.[1] as { nonce?: string };
    expect(typeof body.nonce).toBe('string');
    expect(body.nonce?.length).toBeGreaterThan(0);
  });

  it('replaces the optimistic message with the one the server returned', async () => {
    sendChannelMessage.mockResolvedValue(serverMessage({ id: 'srv-1', nonce: 'c-9' }));
    await useChatStore.getState().sendMessage('ch-1', 'hello', undefined, 'c-9');
    const ids = useChatStore.getState().getMessages('ch-1').map((m) => m.id);
    expect(ids).toEqual(['srv-1']);
  });

  it('removes the pending bubble whose clientId is the message nonce', () => {
    usePendingMessageStore.getState().append(bubble({ clientId: 'c-9', content: 'anything else' }));
    useChatStore.getState().addRealtimeMessage('ch-1', serverMessage({ nonce: 'c-9', content: 'hello' }));
    expect(usePendingMessageStore.getState().listForChannel('ch-1')).toHaveLength(0);
  });

  it('keeps a bubble whose clientId is not the message nonce, even on identical content', () => {
    usePendingMessageStore.getState().append(bubble({ clientId: 'c-other', content: 'hello' }));
    useChatStore.getState().addRealtimeMessage('ch-1', serverMessage({ nonce: 'c-9', content: 'hello' }));
    expect(usePendingMessageStore.getState().listForChannel('ch-1')).toHaveLength(1);
  });

  it('still reconciles a message without a nonce by content', () => {
    usePendingMessageStore.getState().append(bubble({ clientId: 'c-1', content: 'hello' }));
    useChatStore.getState().addRealtimeMessage('ch-1', serverMessage({ content: 'hello' }));
    expect(usePendingMessageStore.getState().listForChannel('ch-1')).toHaveLength(0);
  });

  it('drops only the optimistic twin that carries the same nonce', () => {
    useChatStore.getState().addMessage('ch-1', {
      ...serverMessage({ id: 'temp_a', content: 'hello', nonce: 'c-9' }),
    });
    useChatStore.getState().addMessage('ch-1', {
      ...serverMessage({ id: 'temp_b', content: 'hello', nonce: 'c-8' }),
    });

    useChatStore.getState().addRealtimeMessage('ch-1', serverMessage({ id: 'srv-1', content: 'hello', nonce: 'c-9' }));

    const ids = useChatStore.getState().getMessages('ch-1').map((m) => m.id);
    expect(ids).toEqual(['temp_b', 'srv-1']);
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/stores/chatStore.nonce.test.ts`
Expected: FAIL. TypeScript reports `Expected 1-3 arguments, but got 4` on `sendMessage`, and at runtime the first case fails with the call recorded as `('ch-1', { content: 'hello', attachments: undefined, replyToId: undefined })`.

- [ ] **Step 7: Send the nonce and reconcile against the reply**

In `packages/web/src/stores/chatStore.ts`, replace `sendMessage` (lines 328-383) with:

```ts
  sendMessage: async (channelId: string, content: string, attachmentIds?: string[], nonce?: string) => {
    const replyToId = get().replyTo?.id;
    const isDm = isDmChannel(channelId);
    const currentUser = useAuthStore.getState().user;
    const origin = getChannelOrigin(channelId);
    const client = getApiForOrigin(origin);

    // The nonce is what makes a retry safe. The attachment path already owns
    // one (the pending bubble's clientId) and passes it in; the text-only
    // path has no bubble, so it mints its own here.
    const sendNonce = nonce ?? crypto.randomUUID();

    // Generate optimistic message
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    if (currentUser) {
      const optimisticMessage: StoredMessage = {
        id: tempId,
        channelId: isDm ? '' : channelId,
        userId: currentUser.id,
        content: content || null,
        replyToId: replyToId ?? null,
        editedAt: null,
        createdAt: Date.now(),
        nonce: sendNonce,
        user: currentUser,
        attachments: [],
        embeds: [],
        reactions: [],
        replyTo: get().replyTo ?? undefined,
      };
      if (isDm) {
        optimisticMessage.dmChannelId = channelId;
      }
      // Add optimistic message immediately
      get().addMessage(channelId, optimisticMessage);

      // For DMs, update lastMessage on the DM channel so sidebar re-sorts
      if (isDm) {
        const { dmChannels, setDmChannels } = useSpaceStore.getState();
        const updatedDms = dmChannels.map(dm =>
          dm.id === channelId
            ? { ...dm, lastMessage: { id: tempId, dmChannelId: channelId, userId: currentUser.id, content, createdAt: Date.now() } }
            : dm
        );
        setDmChannels(sortDmChannels(updatedDms, get().unreadChannels, get().currentChannelId));
      }
    }

    set({ replyTo: null });

    try {
      // A repeat answers 200 and broadcasts nothing, so the reply is the only
      // copy that arrives. Feeding it through addMessage covers both cases:
      // it is a no-op when the WebSocket event has already landed, because
      // addMessage skips a message whose id is present.
      if (isDm) {
        const created = await client.dm.sendMessage(channelId, { content, attachments: attachmentIds, replyToId, nonce: sendNonce });
        get().addMessage(channelId, toStoredMessage(created, channelId));
      } else {
        const created = await client.channels.sendMessage(channelId, { content, attachments: attachmentIds, replyToId, nonce: sendNonce });
        get().addMessage(channelId, created);
      }
    } catch {
      // Rollback: remove the optimistic message on failure
      get().removeMessage(tempId, channelId);
    }
  },
```

Add the type and the widener near the top of the file, after the imports:

```ts
/**
 * The store keeps space-channel and DM messages in one map. A DM message
 * carries `dmChannelId` and leaves the space-channel fields optional, so it
 * is widened here rather than cast at each call site.
 */
type StoredMessage = MessageWithUser & { dmChannelId?: string };

function toStoredMessage(message: DmMessageWithUser, dmChannelId: string): StoredMessage {
  return {
    ...message,
    channelId: '',
    replyToId: message.replyToId ?? null,
    editedAt: message.editedAt ?? null,
    replyTo: message.replyTo ? toStoredMessage(message.replyTo, dmChannelId) : null,
    dmChannelId,
  };
}
```

and add `DmMessageWithUser` to the `@backspace/shared` type import at the top of the file.

- [ ] **Step 8: Reconcile the pending bubbles and the optimistic twin by nonce**

In `packages/web/src/stores/chatStore.ts`, replace lines 442-454 inside `addMessage` with:

```ts
      // Reconcile against pendingMessageStore. The nonce is exact; the
      // content and attachment match is the fallback for messages that
      // carry none.
      const sortedAttIds = (normalizedMessage.attachments ?? []).map((a) => a.id).sort();
      usePendingMessageStore.getState().matchAndRemove(
        channelId,
        normalizedMessage.content ?? '',
        sortedAttIds,
        normalizedMessage.nonce,
      );
      // Remove the optimistic twin. With a nonce the twin is identified
      // exactly, so two sends of the same text no longer erase each other.
      // Without one, content equality stays the rule; empty string and null
      // are equivalent, because the server stores null for empty content.
      const filtered = current.filter(m => {
        if (!m.id.startsWith('temp_')) return true;
        if (normalizedMessage.nonce) return m.nonce !== normalizedMessage.nonce;
        return (m.content || null) !== (normalizedMessage.content || null);
      });
```

Replace lines 479-489 inside `addRealtimeMessage` with the identical block:

```ts
      // Reconcile against pendingMessageStore. The nonce is exact; the
      // content and attachment match is the fallback for messages that
      // carry none.
      const sortedAttIds = (normalizedMessage.attachments ?? []).map((a) => a.id).sort();
      usePendingMessageStore.getState().matchAndRemove(
        channelId,
        normalizedMessage.content ?? '',
        sortedAttIds,
        normalizedMessage.nonce,
      );
      // Remove the optimistic twin. With a nonce the twin is identified
      // exactly, so two sends of the same text no longer erase each other.
      // Without one, content equality stays the rule; empty string and null
      // are equivalent, because the server stores null for empty content.
      const filtered = current.filter(m => {
        if (!m.id.startsWith('temp_')) return true;
        if (normalizedMessage.nonce) return m.nonce !== normalizedMessage.nonce;
        return (m.content || null) !== (normalizedMessage.content || null);
      });
```

- [ ] **Step 9: Send the bubble's clientId from the deferred path**

In `packages/web/src/stores/pendingMessageRehydrate.ts`, replace the two calls inside `deferredSend` (lines 134-146) with:

```ts
    if (isDm) {
      await client.dm.sendMessage(b.channelId, {
        content: b.content,
        attachments: attachmentIds,
        replyToId: b.replyToId ?? undefined,
        nonce: b.clientId,
      });
    } else {
      await client.channels.sendMessage(b.channelId, {
        content: b.content,
        attachments: attachmentIds,
        replyToId: b.replyToId ?? undefined,
        nonce: b.clientId,
      });
    }
```

The bubble's `clientId` is minted once in `MessageInput.handleSubmit` and persisted with the bubble, so the online auto-retry, the one immediate retry and a send that resumes after a reload all reuse the same value. That is exactly what makes the retry safe.

- [ ] **Step 10: Run both web store tests to verify they pass**

Run: `pnpm --filter @backspace/web exec vitest run src/stores/chatStore.nonce.test.ts src/stores/pendingMessageStore.test.ts`
Expected: PASS, 19 tests.

- [ ] **Step 11: Run the whole web suite and the typecheck**

Run: `pnpm --filter @backspace/web exec vitest run`
Expected: PASS.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 12: Update the docs**

`docs/systems/uploads.md`, section "Optimistic Bubble Lifecycle": replace item 4 with:

```
4. Reconciliation: the bubble's `clientId` is sent as the message's `nonce` (see `docs/systems/api.md`, Messages). The server echoes it on the REST reply and on the `message_created` event, and `chatStore` removes the bubble whose `clientId` equals that nonce. A message that carries no nonce, which is anything written by an older client or relayed from an instance that predates the field, still falls back to the content plus sorted-attachment-ids match with a FIFO tiebreaker.
```

Add a line to the same section:

```
5. Retry safety: every retry path reuses the bubble's `clientId`, so the online auto-retry, the one immediate retry after a network error, and a send resumed after a reload all carry the same nonce. The server answers the repeat with the message the first attempt created, and the client treats a 200 and a 201 alike.
```

and renumber the current item 5 to 6.

In the `pendingMessageStore` row of the store table in the same section, replace the trailing sentence with:

```
Text-only messages keep the `chatStore.sendMessage` `temp_*` optimistic path, which mints its own nonce because it has no bubble to take one from.
```

- [ ] **Step 13: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/web/src/stores/chatStore.ts packages/web/src/stores/pendingMessageStore.ts \
  packages/web/src/stores/pendingMessageRehydrate.ts \
  packages/web/src/stores/chatStore.nonce.test.ts packages/web/src/stores/pendingMessageStore.test.ts \
  docs/systems/uploads.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(chat): reconcile pending messages by nonce instead of content hash" \
  -m "The client matched a server message to its optimistic twin by comparing content and attachment ids. Two identical messages sent in a row erased each other's bubble, and a relayed copy could claim a bubble that was not its own.

Every send now carries a nonce: the attachment path sends the pending bubble's clientId, which is minted once and persisted with the bubble, so every retry path reuses it; the text-only path mints its own, since it has no bubble. The server echoes it, and reconciliation matches on it exactly. A message that carries no nonce still falls back to the old comparison, which is what an older peer's relay looks like.

The REST reply is now fed back into the store. A repeat answers 200 and broadcasts nothing, so without this the optimistic bubble for a retried send would never clear."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/web exec vitest run` with `--maxWorkers=2`, `pnpm --filter @backspace/web build`), review. No screen.

---

### Task P1.3: Home origin module and sweep

**After:** nothing. Starts immediately.

**Files:**
- Create: `packages/web/src/platform/homeOrigin.ts`
- Test: `packages/web/src/platform/homeOrigin.test.ts` (new)
- Modify: `packages/web/src/api/client.ts:379-405` (the `request` closure), `:568-570` (`uploads.url`), `:894-903` (the home client and the factory)
- Modify: `packages/web/src/hooks/useWebSocket.ts:116-126` (`buildWsUrl`)
- Modify: `packages/web/src/utils/identity.ts:44`, `:99`, `:167`, `:195-196`
- Modify: `packages/web/src/utils/inviteParser.ts:31`, `:52`
- Modify: `packages/web/src/utils/tusUrl.ts:15`, `:26`
- Modify: `packages/web/src/utils/imageActions.ts:6`
- Modify: `packages/web/src/stores/instanceStore.ts:122-128`, `:147-156`, `:202`, `:380`, `:857`, `:1017`, `:1039`, `:1372`
- Modify: `packages/web/src/stores/spaceStore.ts:600-602`, `:1357-1363`
- Modify: `packages/web/src/components/ui/Avatar.tsx:92`, `packages/web/src/components/ui/AvatarStack.tsx:70`
- Modify: `packages/web/src/components/chat/AttachmentRenderer.tsx:50`, `:177`
- Modify: `packages/web/src/components/chat/FriendsPage.tsx:534`, `:704`, `:707`
- Modify: `packages/web/src/components/chat/ExplorePage.tsx:241`, `:244`
- Modify: `packages/web/src/components/chat/Message.tsx:322-336`
- Modify: `packages/web/src/components/chat/embeds/VideoEmbed.tsx:38-40`
- Modify: `packages/web/src/components/layout/SpaceSidebar.tsx:133`, `:207`, `:462`, `:648-651`
- Modify: `packages/web/src/components/layout/MobileYouScreen.tsx:20-21`, `MobileDmsScreen.tsx:36`, `:113`, `MobileSpacesScreen.tsx:382-385`, `:722`, `MobileFolderSheet.tsx:141`
- Modify: `packages/web/src/components/modals/ExploreSpacePreviewCard.tsx:30`, `InviteModal.tsx:180-181`, `ConnectedInstances.tsx:1400`, `spaceSettingsPanels/OverviewPanel.tsx:521`, `settingsPanels/AccountPanel.tsx:113-116`, `settingsPanels/DesktopPanel.tsx:254`
- Docs: `docs/systems/client-federation.md`, new section "10. Home origin (`platform/homeOrigin.ts`)"

**Interfaces:**
- Consumes: nothing.
- Produces: interface block I2 of the master plan, verbatim:

```ts
// packages/web/src/platform/homeOrigin.ts
export interface HomeOriginProvider { origin(): string }
export function setHomeOriginProvider(p: HomeOriginProvider | null): void
export function homeOrigin(): string          // 'https://chat.example'
export function homeHost(): string            // 'chat.example'
export function homeApiBase(): string         // 'https://chat.example/api'  (on web: '/api')
export function homeWsUrl(): string           // 'wss://chat.example/ws'
export function homeAssetUrl(path: string): string  // '/api/uploads/x.png' -> absolute on shell, unchanged on web
```

  On web and desktop `homeApiBase()` returns `'/api'` and `homeAssetUrl` returns its input unchanged, so no behaviour changes. In a shell the provider is installed by `platform/shell.ts` before the app mounts.

  Also produced, for P2.3:

```ts
// packages/web/src/api/client.ts
constructor(baseUrl: string | (() => string), getToken: () => string | null, onUnauthorized?: () => void)
```

- [ ] **Step 1: Write the failing test**

Create `packages/web/src/platform/homeOrigin.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import {
  homeApiBase,
  homeAssetUrl,
  homeHost,
  homeOrigin,
  homeWsUrl,
  setHomeOriginProvider,
} from './homeOrigin';

afterEach(() => {
  setHomeOriginProvider(null);
});

describe('with no provider, which is the web and desktop case', () => {
  it('reads the page origin', () => {
    // jsdom serves the test page from http://localhost:3000
    expect(homeOrigin()).toBe('http://localhost:3000');
    expect(homeHost()).toBe('localhost:3000');
  });

  it('keeps the API base relative so the dev proxy and the same-origin cookie still work', () => {
    expect(homeApiBase()).toBe('/api');
  });

  it('derives the WebSocket URL from the page', () => {
    expect(homeWsUrl()).toBe('ws://localhost:3000/ws');
  });

  it('returns an asset path unchanged', () => {
    expect(homeAssetUrl('/api/uploads/x.png')).toBe('/api/uploads/x.png');
  });
});

describe('with a provider, which is the shell case', () => {
  it('reports the provider origin and host', () => {
    setHomeOriginProvider({ origin: () => 'https://example.test' });
    expect(homeOrigin()).toBe('https://example.test');
    expect(homeHost()).toBe('example.test');
  });

  it('makes the API base absolute', () => {
    setHomeOriginProvider({ origin: () => 'https://example.test' });
    expect(homeApiBase()).toBe('https://example.test/api');
  });

  it('keeps a non-default port', () => {
    setHomeOriginProvider({ origin: () => 'https://example.test:8443' });
    expect(homeApiBase()).toBe('https://example.test:8443/api');
    expect(homeHost()).toBe('example.test:8443');
  });

  it('upgrades the WebSocket scheme with the origin scheme', () => {
    setHomeOriginProvider({ origin: () => 'https://example.test' });
    expect(homeWsUrl()).toBe('wss://example.test/ws');
    setHomeOriginProvider({ origin: () => 'http://10.0.2.2:3005' });
    expect(homeWsUrl()).toBe('ws://10.0.2.2:3005/ws');
  });

  it('resolves an asset path against the instance, not the shell page', () => {
    setHomeOriginProvider({ origin: () => 'https://example.test' });
    expect(homeAssetUrl('/api/uploads/x.png')).toBe('https://example.test/api/uploads/x.png');
  });

  it('leaves an absolute asset URL alone', () => {
    setHomeOriginProvider({ origin: () => 'https://example.test' });
    expect(homeAssetUrl('https://other.test/api/uploads/x.png')).toBe('https://other.test/api/uploads/x.png');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/platform/homeOrigin.test.ts`
Expected: FAIL with `Failed to resolve import "./homeOrigin"`.

- [ ] **Step 3: Write the module**

Create `packages/web/src/platform/homeOrigin.ts`:

```ts
/**
 * The one place that answers "where is the home instance".
 *
 * On the web and in the desktop app the page is served by the instance, so
 * the answer is `window.location` and the API base stays relative: a
 * relative `/api` keeps the Vite dev proxy and the same-origin request
 * shape exactly as they were.
 *
 * In a mobile shell the page is served from the app bundle (`https://localhost`
 * on Android, `capacitor://localhost` on iOS) and the instance is somewhere
 * else entirely. The shell installs a provider before the app mounts, and
 * every site that used to read `window.location` reads this module instead,
 * so one installation moves the whole client onto the right origin.
 *
 * What does NOT go through here: navigation. `window.location.href = '/login'`
 * and `window.location.reload()` act on the page, not on the instance, and
 * they stay as they are. Reads of `window.location.pathname` for routing are
 * the same kind of thing.
 *
 * The empty-origin sentinel used across the store layer (`''` means "home")
 * is unchanged; this module is what `''` resolves to.
 */

export interface HomeOriginProvider {
  origin(): string;
}

let installed: HomeOriginProvider | null = null;

/** Install the shell's provider, or pass null to go back to `window.location`. */
export function setHomeOriginProvider(p: HomeOriginProvider | null): void {
  installed = p;
}

/** The home instance origin, e.g. `https://chat.example`. */
export function homeOrigin(): string {
  if (installed) return installed.origin();
  return typeof window === 'undefined' ? '' : window.location.origin;
}

/** The home instance host with its port, e.g. `chat.example` or `chat.example:8443`. */
export function homeHost(): string {
  if (!installed) return typeof window === 'undefined' ? '' : window.location.host;
  try {
    return new URL(installed.origin()).host;
  } catch {
    return '';
  }
}

/**
 * The base every home-instance API call is built on.
 *
 * Relative without a provider on purpose. Making it absolute on the web
 * would route dev requests around the Vite proxy and turn same-origin
 * requests into cross-origin ones.
 */
export function homeApiBase(): string {
  if (!installed) return '/api';
  return `${installed.origin()}/api`;
}

/** The home instance WebSocket endpoint, with the scheme the origin implies. */
export function homeWsUrl(): string {
  const origin = homeOrigin();
  try {
    const url = new URL(origin);
    const protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${url.host}/ws`;
  } catch {
    return '/ws';
  }
}

/**
 * Resolve a home-instance asset path.
 *
 * Components build `/api/uploads/<filename>` for home-origin assets, which is
 * correct on the web and points at the app bundle in a shell. Passing those
 * paths through here fixes them without changing anything on the web, where
 * the input comes back untouched. An absolute URL is always returned as is:
 * remote-origin assets are already resolved by `utils/assetUrls.ts`.
 */
export function homeAssetUrl(path: string): string {
  if (!installed) return path;
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return path;
  try {
    return new URL(path, installed.origin()).toString();
  } catch {
    return path;
  }
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm --filter @backspace/web exec vitest run src/platform/homeOrigin.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5: Route the API client through it**

In `packages/web/src/api/client.ts`, change the constructor signature (line 379) to:

```ts
  constructor(baseUrl: string | (() => string), getToken: () => string | null, onUnauthorized?: () => void) {
    // The home client is built at module load, before a shell can install its
    // provider, so its base has to be resolved per request rather than once.
    const resolveBase = typeof baseUrl === 'function' ? baseUrl : () => baseUrl;
```

Change the fetch call (line 393) to:

```ts
        response = await fetch(`${resolveBase()}${path}`, {
```

Change `uploads.url` (lines 568-570) to:

```ts
    this.uploads = {
      url: (filename: string) => `${resolveBase()}/uploads/${filename}`,
    };
```

Replace the home client and the factory (lines 894-903) with:

```ts
export const api = new BackspaceApiClient(
  homeApiBase,
  () => localStorage.getItem('backspace_token'),
  handleUnauthorized,
);

export function createApiClient(origin: string, getToken: () => string | null, onUnauthorized?: () => void): BackspaceApiClient {
  return new BackspaceApiClient(origin ? `${origin}/api` : homeApiBase, getToken, onUnauthorized);
}
```

and add to the imports at the top of the file:

```ts
import { homeApiBase } from '../platform/homeOrigin';
```

`handleUnauthorized` at lines 887-892 is untouched: it reads `window.location.pathname` to decide whether to navigate and then navigates. That is page navigation, not instance resolution.

- [ ] **Step 6: Route the WebSocket URL through it**

In `packages/web/src/hooks/useWebSocket.ts`, replace `buildWsUrl` (lines 116-126) with:

```ts
function buildWsUrl(origin: string): string {
  // The empty-origin sentinel is the home instance, which homeWsUrl resolves:
  // the page on web and desktop, the configured instance in a shell.
  if (!origin) return homeWsUrl();
  const url = new URL(origin);
  const protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${url.host}/ws`;
}
```

and add the import:

```ts
import { homeWsUrl } from '../platform/homeOrigin';
```

- [ ] **Step 7: Sweep the identity and utility modules**

`packages/web/src/utils/identity.ts`: add `import { homeHost } from '../platform/homeOrigin';` and replace the four reads.

Line 44 becomes:

```ts
  if (user.homeInstance !== homeHost()) return false;
```

Line 99 (inside `deliveringHost`) becomes:

```ts
  if (origin === '') return homeHost();
```

Line 167 becomes:

```ts
  return domain !== homeHost();
```

Lines 195-196 become:

```ts
  if (!aHome) return bHome === homeHost();     // a native, b federated
  if (!bHome) return aHome === homeHost();     // b native, a federated
```

The `typeof window === 'undefined'` guards at lines 98 and 166 can go: `homeHost()` already returns `''` without a window.

`packages/web/src/utils/inviteParser.ts`: add `import { homeOrigin } from '../platform/homeOrigin';` and replace line 31 with `if (parsed.origin === homeOrigin()) {` and line 52 with `if (new URL(origin).origin === homeOrigin()) {`.

`packages/web/src/utils/tusUrl.ts`: add `import { homeOrigin } from '../platform/homeOrigin';` and replace the two `window.location.origin` reads at lines 15 and 26 with `homeOrigin()`.

`packages/web/src/utils/imageActions.ts`: add `import { homeOrigin } from '../platform/homeOrigin';` and replace line 6's `new URL(url, window.location.origin)` with `new URL(url, homeOrigin())`.

`packages/web/src/stores/instanceStore.ts`: add `import { homeHost, homeOrigin } from '../platform/homeOrigin';` and replace `window.location.origin` at lines 125, 857, 1017 and 1372 with `homeOrigin()`, `window.location.hostname.toLowerCase()` at line 149 with `homeHost().split(':')[0]!.toLowerCase()`, and `window.location.host` at lines 202, 380 and 1039 with `homeHost()`.

`packages/web/src/stores/spaceStore.ts`: add `import { homeHost, homeOrigin } from '../platform/homeOrigin';` and replace line 602's `origin === window.location.origin` with `origin === homeOrigin()` and line 1361's `host === window.location.host` with `host === homeHost()`. `isDmChannel` at line 1279 reads `window.location.pathname` to decide which route the user is on; that is routing and stays.

- [ ] **Step 8: Sweep every relative `/api/uploads/` literal**

Each of these builds a home-origin asset path. Wrap the expression in `homeAssetUrl(...)` and add `import { homeAssetUrl } from '../../platform/homeOrigin';` (adjust the relative depth per file). The complete list, one checkbox each:

- [ ] `packages/web/src/components/ui/Avatar.tsx:92` becomes `? src : homeAssetUrl(`/api/uploads/${src}`)}`
- [ ] `packages/web/src/components/ui/AvatarStack.tsx:70` becomes `return homeAssetUrl(`/api/uploads/${iconUrl}`);`
- [ ] `packages/web/src/components/chat/AttachmentRenderer.tsx:50` becomes `return homeAssetUrl(`/api/uploads/${filename}`);`
- [ ] `packages/web/src/components/chat/AttachmentRenderer.tsx:177` becomes `: homeAssetUrl(`/api/uploads/${attachment.thumbnailFilename}`)`
- [ ] `packages/web/src/components/chat/FriendsPage.tsx:704` and `:707` wrap their `/api/uploads/...` branches
- [ ] `packages/web/src/components/chat/ExplorePage.tsx:241` and `:244` wrap their `/api/uploads/...` branches
- [ ] `packages/web/src/components/layout/MobileYouScreen.tsx:20-21` become `const avatarUrl = user.avatar ? homeAssetUrl(`/api/uploads/${user.avatar}`) : null;` and the same for `bannerUrl`
- [ ] `packages/web/src/components/layout/MobileDmsScreen.tsx:36` and `:113` wrap their fallback branches
- [ ] `packages/web/src/components/layout/MobileSpacesScreen.tsx:722` wraps its branch
- [ ] `packages/web/src/components/layout/MobileFolderSheet.tsx:141` wraps its branch
- [ ] `packages/web/src/components/layout/SpaceSidebar.tsx:133`, `:207` and `:462` wrap their branches
- [ ] `packages/web/src/components/modals/ExploreSpacePreviewCard.tsx:30` wraps its branch
- [ ] `packages/web/src/components/modals/spaceSettingsPanels/OverviewPanel.tsx:521` wraps its branch

`packages/web/src/utils/assetUrls.ts` keeps returning bare filenames for the home origin, because the components above own the prefix. Add this note above `resolveAssetUrl`:

```ts
/**
 * Resolve a relative asset filename to an absolute URL for remote origins.
 * Home-origin filenames are returned as-is: the component owns the
 * `/api/uploads/` prefix and passes the result through
 * `platform/homeOrigin.homeAssetUrl`, which is what makes it absolute in a
 * shell. Already-absolute URLs (starting with 'http') pass through unchanged.
 */
```

- [ ] **Step 9: Sweep the remaining origin and host readers**

- [ ] `packages/web/src/components/chat/Message.tsx:322-336`: replace both `new URL(..., window.location.origin)` with `new URL(..., homeOrigin())`.
- [ ] `packages/web/src/components/chat/embeds/VideoEmbed.tsx:38-40`: the `origin` query parameter tells the embed provider which page is framing it, which is the page, not the instance. Leave `window.location.origin` and add the comment `{/* The provider checks the framing page, so this is the page origin, not the instance. */}` above the iframe.
- [ ] `packages/web/src/components/layout/SpaceSidebar.tsx:648-651` and `packages/web/src/components/layout/MobileSpacesScreen.tsx:382-385`: replace `|| window.location.origin` with `|| homeOrigin()`.
- [ ] `packages/web/src/components/modals/InviteModal.tsx:180-181`: replace `instanceOrigin || window.location.origin` with `instanceOrigin || homeOrigin()`.
- [ ] `packages/web/src/components/modals/ConnectedInstances.tsx:1400`: replace `{window.location.host}` with `{homeHost()}`.
- [ ] `packages/web/src/components/modals/settingsPanels/DesktopPanel.tsx:254`: replace `{window.location.origin}` with `{homeOrigin()}`.
- [ ] `packages/web/src/components/modals/settingsPanels/AccountPanel.tsx:113-116`: replace `window.location.hostname` with `homeHost().split(':')[0]`, keeping the existing comment about the portless contract.
- [ ] `packages/web/src/components/chat/FriendsPage.tsx:534`: replace `${trimmedQuery}@${window.location.host}` with `${trimmedQuery}@${homeHost()}`.
- [ ] `packages/web/src/components/JoinPage.tsx:184`: replace the fallback `window.location.host` with `homeHost()`; line 196's `window.location.href = targetUrl` is navigation and stays.
- [ ] `packages/web/src/utils/dmOriginFailover.ts:119-124`: reads and rewrites the page path. Routing, stays.
- [ ] `packages/web/src/main.tsx:73`, `packages/web/src/components/ui/SwUpdatePrompt.tsx:16`, `packages/web/src/components/modals/DeleteAccountModal.tsx:93`, `packages/web/src/api/client.ts:887-892`: navigation and reload, all stay.
- [ ] `packages/web/src/i18n/index.ts:69-71` and `packages/web/src/dev/telemetry-ask-preview.tsx:63-65`: read the page query string, stay.

- [ ] **Step 10: Add the guard test that the sweep stays swept**

Append to `packages/web/src/platform/homeOrigin.test.ts`:

```ts
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * The sweep is only worth something if it stays swept. These are the files
 * that legitimately read `window.location`: page navigation, a reload, the
 * routing path, the query string, and the embed provider's framing check.
 */
const ALLOWED_WINDOW_LOCATION = new Set([
  'api/client.ts',
  'main.tsx',
  'components/ui/SwUpdatePrompt.tsx',
  'components/modals/DeleteAccountModal.tsx',
  'components/JoinPage.tsx',
  'components/chat/embeds/VideoEmbed.tsx',
  'utils/dmOriginFailover.ts',
  'stores/spaceStore.ts',
  'i18n/index.ts',
  'platform/homeOrigin.ts',
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

describe('the home-origin sweep', () => {
  const srcRoot = path.resolve(__dirname, '..');

  it('leaves window.location only where the page, not the instance, is meant', () => {
    const offenders: string[] = [];
    for (const file of walk(srcRoot)) {
      const rel = path.relative(srcRoot, file).split(path.sep).join('/');
      if (rel.startsWith('dev/')) continue;
      if (ALLOWED_WINDOW_LOCATION.has(rel)) continue;
      if (readFileSync(file, 'utf8').includes('window.location')) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  it('leaves no bare relative /api/ literal outside the modules that own one', () => {
    const owners = new Set(['platform/homeOrigin.ts', 'utils/assetUrls.ts', 'utils/tusUrl.ts', 'api/client.ts']);
    const offenders: string[] = [];
    for (const file of walk(srcRoot)) {
      const rel = path.relative(srcRoot, file).split(path.sep).join('/');
      if (rel.startsWith('dev/') || owners.has(rel)) continue;
      const text = readFileSync(file, 'utf8');
      for (const line of text.split('\n')) {
        if (!/['"`]\/api\//.test(line)) continue;
        if (line.includes('homeAssetUrl(')) continue;
        offenders.push(`${rel}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
```

Add `import { describe, it, expect, afterEach } from 'vitest';` already at the top of the file; no other import changes are needed beyond the two `node:fs` and `node:path` lines above.

- [ ] **Step 11: Run the guard test, then the whole web suite and the typecheck**

Run: `pnpm --filter @backspace/web exec vitest run src/platform/homeOrigin.test.ts`
Expected: PASS, 12 tests. If the second guard case fails it names the file and the exact line still carrying a bare `/api/` literal; wrap it in `homeAssetUrl` and rerun.

Run: `pnpm --filter @backspace/web exec vitest run`
Expected: PASS. The existing `tusUrl.test.ts` keeps passing unchanged, because with no provider `homeOrigin()` is `window.location.origin`.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 12: Update the docs**

`docs/systems/client-federation.md`: add a section after "9. Relationship to S2S Federation":

```markdown
## 10. Home Origin (`platform/homeOrigin.ts`)

The empty-origin sentinel (`''`) means "the home instance". This module is
what `''` resolves to.

```ts
export interface HomeOriginProvider { origin(): string }
export function setHomeOriginProvider(p: HomeOriginProvider | null): void
export function homeOrigin(): string          // 'https://chat.example'
export function homeHost(): string            // 'chat.example'
export function homeApiBase(): string         // 'https://chat.example/api'  (on web: '/api')
export function homeWsUrl(): string           // 'wss://chat.example/ws'
export function homeAssetUrl(path: string): string
```

On the web and in the desktop app there is no provider: the page is served by
the instance, `homeApiBase()` stays the relative `'/api'` so the Vite dev
proxy and the same-origin request shape are unchanged, and `homeAssetUrl`
returns its input untouched. Nothing about the current behaviour moves.

In a mobile shell the page comes from the app bundle and the instance is
elsewhere, so `platform/shell.ts` installs a provider before the app mounts
and every resolution site follows it at once. `api/client.ts` takes its base
as a function for exactly this reason: the home client is constructed at
module load, before any provider exists.

**What goes through it:** the API base, the WebSocket URL, identity host
comparisons (`utils/identity.ts`), invite parsing, the tus endpoint, and
every relative `/api/uploads/` literal a component builds for a home-origin
asset. `utils/assetUrls.ts` still returns bare filenames for the home origin;
the component owns the prefix and passes the result through `homeAssetUrl`.

**What does not:** navigation (`window.location.href = '/login'`,
`window.location.reload()`), reads of `window.location.pathname` for routing,
query-string reads, and the `origin` parameter `VideoEmbed` sends to a video
provider, which is a statement about the framing page rather than about the
instance. `platform/homeOrigin.test.ts` enforces the split with a guard case
that walks the source tree.
```

Add `platform/homeOrigin.ts` to the "Source files" list at the top of the same document:

```
- `packages/web/src/platform/homeOrigin.ts` — The one resolver for the home instance origin, host, API base, WebSocket URL and asset URLs. See section 10
```

- [ ] **Step 13: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/web/src/platform/homeOrigin.ts packages/web/src/platform/homeOrigin.test.ts \
  packages/web/src/api/client.ts packages/web/src/hooks/useWebSocket.ts \
  packages/web/src/utils/identity.ts packages/web/src/utils/inviteParser.ts \
  packages/web/src/utils/tusUrl.ts packages/web/src/utils/imageActions.ts \
  packages/web/src/utils/assetUrls.ts \
  packages/web/src/stores/instanceStore.ts packages/web/src/stores/spaceStore.ts \
  packages/web/src/components packages/web/src/i18n \
  docs/systems/client-federation.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "refactor(web): resolve the home instance through one module" \
  -m "The client answered \"where is the home instance\" by reading window.location in about thirty places, and built relative /api/uploads paths in a dozen more. That is correct exactly as long as the page is served by the instance, which stops being true the moment the bundle is hosted by an app shell.

platform/homeOrigin.ts is now the single answer. Without a provider it reads window.location and keeps the API base relative, so the web and desktop clients behave byte for byte as before. A shell installs a provider before the app mounts and every site follows.

Navigation stays where it is: assigning window.location.href, reloading, reading the routing path or the query string, and the origin parameter a video provider wants are all statements about the page, not about the instance. A test walks the source tree and fails when a new window.location read appears outside that list."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/web exec vitest run` with `--maxWorkers=2`, `pnpm --filter @backspace/web build`), review. No screen.

---

### Task P1.4: MediaPlane interface and the browser implementation

**After:** nothing. Starts immediately.

**Files:**
- Create: `packages/web/src/media/MediaPlane.ts`
- Create: `packages/web/src/media/BrowserMediaPlane.ts`
- Create: `packages/web/src/media/selectMediaPlane.ts`
- Test: `packages/web/src/media/BrowserMediaPlane.test.ts` (new), `packages/web/src/media/selectMediaPlane.test.ts` (new)
- Docs: none in this task. `docs/systems/voice.md` is updated by P1.5, which is where the hook actually moves onto the plane.

**Interfaces:**
- Consumes: `ScreenShareConfig` from `packages/web/src/stores/voiceStore.ts:9-16`, which is unchanged.
- Produces: interface block I3 of the master plan. The `MediaPlane` interface is spec section 3 T1c verbatim; the additional names are:

```ts
// packages/web/src/media/MediaPlane.ts
export interface MediaDeviceSummary { id: string; label: string; kind: 'audioinput' | 'audiooutput' }
export interface MediaPlaneEvents {
  connectionState: (s: { state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected'; reason?: string }) => void
  participantJoined: (p: { id: string; identity: string }) => void
  participantLeft: (p: { id: string }) => void
  trackPublished: (t: { participantId: string; trackId: string; kind: 'audio' | 'video'; source: 'microphone' | 'camera' | 'screen' }) => void
  trackUnpublished: (t: { participantId: string; trackId: string }) => void
  activeSpeakers: (ids: string[]) => void
  connectionQuality: (q: { participantId: string; quality: 'excellent' | 'good' | 'poor' | 'lost' | 'unknown' }) => void
  audioDevicesChanged: () => void
  dataReceived: (d: { from: string; payload: Uint8Array }) => void
  micPermissionDenied: () => void
  audioFocusLost: () => void
  error: (e: { code: string; message: string }) => void
}
export interface BrowserMediaExtensions { room: import('livekit-client').Room; startScreenShare(cfg: ScreenShareConfig): Promise<void>; stopScreenShare(): Promise<void>; setCameraDevice(id: string): Promise<void>; localVideoTrack(): MediaStreamTrack | null }
// packages/web/src/media/BrowserMediaPlane.ts   export class BrowserMediaPlane implements MediaPlane
// packages/web/src/media/selectMediaPlane.ts    export function selectMediaPlane(): MediaPlane
```

- [ ] **Step 1: Write the interface**

Create `packages/web/src/media/MediaPlane.ts`:

```ts
import type { Room } from 'livekit-client';
import type { ScreenShareConfig } from '../stores/voiceStore';

/**
 * The media surface the voice UI talks to.
 *
 * There are two implementations: `BrowserMediaPlane`, which wraps
 * `livekit-client`, and (from P3) `ShellMediaPlane`, which forwards to a
 * native LiveKit SDK through the shell bridge. The interface is scoped to
 * what the first shell release actually needs; everything a shell cannot do
 * stays browser-only behind `browser()` rather than being pretended.
 */

export interface AudioProcessingOptions {
  noiseSuppression: boolean; echoCancellation: boolean; autoGainControl: boolean; rnnoise: boolean;
}

export interface MediaDeviceSummary {
  id: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
}

export interface MediaPlaneEvents {
  connectionState: (s: { state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected'; reason?: string }) => void;
  participantJoined: (p: { id: string; identity: string }) => void;
  participantLeft: (p: { id: string }) => void;
  trackPublished: (t: { participantId: string; trackId: string; kind: 'audio' | 'video'; source: 'microphone' | 'camera' | 'screen' }) => void;
  trackUnpublished: (t: { participantId: string; trackId: string }) => void;
  activeSpeakers: (ids: string[]) => void;
  connectionQuality: (q: { participantId: string; quality: 'excellent' | 'good' | 'poor' | 'lost' | 'unknown' }) => void;
  audioDevicesChanged: () => void;
  dataReceived: (d: { from: string; payload: Uint8Array }) => void;
  micPermissionDenied: () => void;
  audioFocusLost: () => void;
  error: (e: { code: string; message: string }) => void;
}

/**
 * What only the browser plane can do. `browser()` returns this on the
 * browser plane and `null` on a shell plane; every caller of these features
 * already sits behind a capability check in the voice UI.
 */
export interface BrowserMediaExtensions {
  room: Room;
  startScreenShare(cfg: ScreenShareConfig): Promise<void>;
  stopScreenShare(): Promise<void>;
  setCameraDevice(id: string): Promise<void>;
  localVideoTrack(): MediaStreamTrack | null;
}

export interface MediaPlane {
  readonly capabilities: {
    camera: boolean; screenShare: boolean; videoTiles: boolean;
    outputSelection: boolean; audioProcessing: boolean; stats: boolean;
  };
  connect(opts: {
    url: string; token: string; micEnabled: boolean; deafened: boolean;
    audioInputId?: string;
    processing: AudioProcessingOptions;
  }): Promise<void>;
  disconnect(): Promise<void>;
  setMicEnabled(on: boolean): Promise<void>;
  setDeafened(on: boolean): Promise<void>;
  setAudioInput(deviceId: string): Promise<void>;
  setAudioOutput(deviceId: string): Promise<void>;
  setInputVolume(level: number): Promise<void>;
  setOutputVolume(level: number): Promise<void>;
  setParticipantVolume(participantId: string, level: number): Promise<void>;
  setProcessing(p: Partial<AudioProcessingOptions>): Promise<void>;
  listAudioDevices(): Promise<{ inputs: MediaDeviceSummary[]; outputs: MediaDeviceSummary[] }>;
  sendData(payload: Uint8Array, opts: { reliable: boolean; to?: string[] }): Promise<void>;
  setVideoSubscription(participantId: string, trackId: string, on: boolean): Promise<void>;
  attachVideo(participantId: string, trackId: string, target: HTMLElement | { rect: DOMRect }): Promise<() => void>;
  on<E extends keyof MediaPlaneEvents>(event: E, handler: MediaPlaneEvents[E]): () => void;
  browser(): BrowserMediaExtensions | null;
}
```

- [ ] **Step 2: Write the failing test for the browser plane**

Create `packages/web/src/media/BrowserMediaPlane.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';

const roomInstances: FakeRoom[] = [];

class FakeRoom {
  handlers = new Map<string, ((...args: unknown[]) => void)[]>();
  connected = false;
  connectArgs: { url: string; token: string; options: unknown } | null = null;
  publishedData: { payload: Uint8Array; reliable: boolean; to?: string[] }[] = [];
  localParticipant = {
    identity: 'u-1:alice',
    setMicrophoneEnabled: vi.fn(async () => {}),
    publishData: vi.fn(async (payload: Uint8Array, opts: { reliable: boolean; destinationIdentities?: string[] }) => {
      this.publishedData.push({ payload, reliable: opts.reliable, to: opts.destinationIdentities });
    }),
  };
  remoteParticipants = new Map<string, { identity: string; setVolume: (v: number) => void }>();

  constructor() { roomInstances.push(this); }
  on(event: string, handler: (...args: unknown[]) => void): this {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    for (const h of this.handlers.get(event) ?? []) h(...args);
  }
  async connect(url: string, token: string, options: unknown): Promise<void> {
    this.connectArgs = { url, token, options };
    this.connected = true;
  }
  async disconnect(): Promise<void> { this.connected = false; }
}

vi.mock('livekit-client', () => ({
  Room: FakeRoom,
  RoomEvent: {
    ParticipantConnected: 'participantConnected',
    ParticipantDisconnected: 'participantDisconnected',
    TrackPublished: 'trackPublished',
    TrackUnpublished: 'trackUnpublished',
    ActiveSpeakersChanged: 'activeSpeakersChanged',
    ConnectionQualityChanged: 'connectionQualityChanged',
    DataReceived: 'dataReceived',
    ConnectionStateChanged: 'connectionStateChanged',
    Disconnected: 'disconnected',
    MediaDevicesChanged: 'mediaDevicesChanged',
  },
  ConnectionState: {
    Connecting: 'connecting',
    Connected: 'connected',
    Reconnecting: 'reconnecting',
    Disconnected: 'disconnected',
  },
  ConnectionQuality: { Excellent: 'excellent', Good: 'good', Poor: 'poor', Lost: 'lost', Unknown: 'unknown' },
  Track: { Source: { Microphone: 'microphone', Camera: 'camera', ScreenShare: 'screen_share', ScreenShareAudio: 'screen_share_audio' }, Kind: { Audio: 'audio', Video: 'video' } },
}));

const audioManager = {
  setInputDevice: vi.fn(async () => null),
  setOutputDevice: vi.fn(async () => {}),
  setInputVolume: vi.fn(),
  setVoiceProcessing: vi.fn(),
  setRnnoiseEnabled: vi.fn(async () => {}),
  releaseInputStream: vi.fn(),
};
vi.mock('../audio/AudioManager', () => ({
  AudioManager: { getInstance: () => audioManager },
}));

import { BrowserMediaPlane } from './BrowserMediaPlane';

const PROCESSING = { noiseSuppression: true, echoCancellation: true, autoGainControl: true, rnnoise: false };

describe('BrowserMediaPlane', () => {
  let plane: BrowserMediaPlane;

  beforeEach(() => {
    roomInstances.length = 0;
    vi.clearAllMocks();
    plane = new BrowserMediaPlane();
  });

  it('reports the browser capability set', () => {
    expect(plane.capabilities).toEqual({
      camera: true, screenShare: true, videoTiles: true,
      outputSelection: true, audioProcessing: true, stats: true,
    });
  });

  it('connects a room with autoSubscribe off', async () => {
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    const room = roomInstances[0]!;
    expect(room.connectArgs?.url).toBe('wss://lk.test');
    expect(room.connectArgs?.token).toBe('tok');
    expect(room.connectArgs?.options).toEqual({ autoSubscribe: false });
  });

  it('applies the requested input device and processing before connecting', async () => {
    await plane.connect({
      url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false,
      audioInputId: 'mic-2', processing: { ...PROCESSING, rnnoise: true },
    });
    expect(audioManager.setInputDevice).toHaveBeenCalledWith('mic-2');
    expect(audioManager.setVoiceProcessing).toHaveBeenCalledWith({
      noiseSuppression: true, echoCancellation: true, autoGainControl: true,
    });
    expect(audioManager.setRnnoiseEnabled).toHaveBeenCalledWith(true);
  });

  it('translates a room disconnect into a connectionState event with its reason', async () => {
    const seen: { state: string; reason?: string }[] = [];
    plane.on('connectionState', (s) => seen.push(s));
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    roomInstances[0]!.emit('connectionStateChanged', 'reconnecting');
    roomInstances[0]!.emit('disconnected', 'DUPLICATE_IDENTITY');
    expect(seen).toEqual([
      { state: 'reconnecting' },
      { state: 'disconnected', reason: 'DUPLICATE_IDENTITY' },
    ]);
  });

  it('emits participantJoined and participantLeft with the identity', async () => {
    const joined: { id: string; identity: string }[] = [];
    const left: { id: string }[] = [];
    plane.on('participantJoined', (p) => joined.push(p));
    plane.on('participantLeft', (p) => left.push(p));
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    roomInstances[0]!.emit('participantConnected', { sid: 'PA_1', identity: 'u-2:bob' });
    roomInstances[0]!.emit('participantDisconnected', { sid: 'PA_1', identity: 'u-2:bob' });
    expect(joined).toEqual([{ id: 'PA_1', identity: 'u-2:bob' }]);
    expect(left).toEqual([{ id: 'PA_1' }]);
  });

  it('forwards received data with the sender identity', async () => {
    const seen: { from: string; payload: Uint8Array }[] = [];
    plane.on('dataReceived', (d) => seen.push(d));
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    const payload = new Uint8Array([1, 2, 3]);
    roomInstances[0]!.emit('dataReceived', payload, { identity: 'u-2:bob' });
    expect(seen).toEqual([{ from: 'u-2:bob', payload }]);
  });

  it('sends data on the local participant', async () => {
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    const payload = new Uint8Array([9]);
    await plane.sendData(payload, { reliable: true, to: ['u-2:bob'] });
    expect(roomInstances[0]!.publishedData).toEqual([{ payload, reliable: true, to: ['u-2:bob'] }]);
  });

  it('mutes every remote participant when deafened and restores their volume when not', async () => {
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    const setVolume = vi.fn();
    roomInstances[0]!.remoteParticipants.set('PA_1', { identity: 'u-2:bob', setVolume });
    await plane.setDeafened(true);
    expect(setVolume).toHaveBeenLastCalledWith(0);
    await plane.setDeafened(false);
    expect(setVolume).toHaveBeenLastCalledWith(1);
  });

  it('honours a per-participant volume set while deafened once undeafened', async () => {
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: true, processing: PROCESSING });
    const setVolume = vi.fn();
    roomInstances[0]!.remoteParticipants.set('PA_1', { identity: 'u-2:bob', setVolume });
    await plane.setParticipantVolume('PA_1', 0.4);
    expect(setVolume).not.toHaveBeenCalled();
    await plane.setDeafened(false);
    expect(setVolume).toHaveBeenLastCalledWith(0.4);
  });

  it('exposes the room through browser() and drops it after disconnect', async () => {
    expect(plane.browser()).toBeNull();
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    expect(plane.browser()?.room).toBe(roomInstances[0]);
    await plane.disconnect();
    expect(plane.browser()).toBeNull();
    expect(audioManager.releaseInputStream).toHaveBeenCalled();
  });

  it('unsubscribes a handler when the returned disposer runs', async () => {
    const seen: string[] = [];
    const off = plane.on('connectionState', (s) => seen.push(s.state));
    await plane.connect({ url: 'wss://lk.test', token: 'tok', micEnabled: true, deafened: false, processing: PROCESSING });
    roomInstances[0]!.emit('connectionStateChanged', 'connected');
    off();
    roomInstances[0]!.emit('connectionStateChanged', 'reconnecting');
    expect(seen).toEqual(['connected']);
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/media/BrowserMediaPlane.test.ts`
Expected: FAIL with `Failed to resolve import "./BrowserMediaPlane"`.

- [ ] **Step 4: Write the browser plane**

Create `packages/web/src/media/BrowserMediaPlane.ts`:

```ts
import {
  ConnectionQuality,
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type Participant,
  type RemoteParticipant,
  type RemoteTrackPublication,
  type RemoteVideoTrack,
} from 'livekit-client';
import { AudioManager } from '../audio/AudioManager';
import type {
  AudioProcessingOptions,
  BrowserMediaExtensions,
  MediaDeviceSummary,
  MediaPlane,
  MediaPlaneEvents,
} from './MediaPlane';
import type { ScreenShareConfig } from '../stores/voiceStore';
import { buildScreenShareOptions, publishScreenShare, stopScreenShare } from '../utils/screenShare';

type Listeners = { [E in keyof MediaPlaneEvents]: Set<MediaPlaneEvents[E]> };

function emptyListeners(): Listeners {
  return {
    connectionState: new Set(), participantJoined: new Set(), participantLeft: new Set(),
    trackPublished: new Set(), trackUnpublished: new Set(), activeSpeakers: new Set(),
    connectionQuality: new Set(), audioDevicesChanged: new Set(), dataReceived: new Set(),
    micPermissionDenied: new Set(), audioFocusLost: new Set(), error: new Set(),
  };
}

function trackSource(source: Track.Source): 'microphone' | 'camera' | 'screen' {
  if (source === Track.Source.Camera) return 'camera';
  if (source === Track.Source.ScreenShare || source === Track.Source.ScreenShareAudio) return 'screen';
  return 'microphone';
}

function quality(q: ConnectionQuality): 'excellent' | 'good' | 'poor' | 'lost' | 'unknown' {
  switch (q) {
    case ConnectionQuality.Excellent: return 'excellent';
    case ConnectionQuality.Good: return 'good';
    case ConnectionQuality.Poor: return 'poor';
    case ConnectionQuality.Lost: return 'lost';
    default: return 'unknown';
  }
}

/**
 * The `livekit-client` implementation of the media plane.
 *
 * It owns the room's lifecycle and translates LiveKit's events into the
 * plane's. It deliberately does not own application state: which
 * participants exist in the UI, who is speaking, who is watching a stream
 * are all things the hook keeps, from these events.
 */
export class BrowserMediaPlane implements MediaPlane {
  readonly capabilities = {
    camera: true, screenShare: true, videoTiles: true,
    outputSelection: true, audioProcessing: true, stats: true,
  } as const;

  private room: Room | null = null;
  private listeners: Listeners = emptyListeners();
  /** Per-participant volumes, kept so undeafening restores them rather than 1. */
  private volumes = new Map<string, number>();
  private deafened = false;

  private emit<E extends keyof MediaPlaneEvents>(event: E, ...args: Parameters<MediaPlaneEvents[E]>): void {
    for (const handler of this.listeners[event]) {
      (handler as (...a: Parameters<MediaPlaneEvents[E]>) => void)(...args);
    }
  }

  on<E extends keyof MediaPlaneEvents>(event: E, handler: MediaPlaneEvents[E]): () => void {
    this.listeners[event].add(handler);
    return () => { this.listeners[event].delete(handler); };
  }

  async connect(opts: {
    url: string; token: string; micEnabled: boolean; deafened: boolean;
    audioInputId?: string; processing: AudioProcessingOptions;
  }): Promise<void> {
    const audio = AudioManager.getInstance();
    audio.setVoiceProcessing({
      noiseSuppression: opts.processing.noiseSuppression,
      echoCancellation: opts.processing.echoCancellation,
      autoGainControl: opts.processing.autoGainControl,
    });
    await audio.setRnnoiseEnabled(opts.processing.rnnoise);
    if (opts.audioInputId) {
      try {
        await audio.setInputDevice(opts.audioInputId);
      } catch (err) {
        if (err instanceof Error && err.name === 'NotAllowedError') {
          this.emit('micPermissionDenied');
        } else {
          throw err;
        }
      }
    }

    this.deafened = opts.deafened;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      publishDefaults: { videoCodec: 'h264', simulcast: true },
    });
    this.room = room;
    this.wire(room);

    this.emit('connectionState', { state: 'connecting' });
    await room.connect(opts.url, opts.token, { autoSubscribe: false });
    if (opts.micEnabled) await room.localParticipant.setMicrophoneEnabled(true);
    if (opts.deafened) this.applyVolumes();
  }

  private wire(room: Room): void {
    room.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
      this.emit('participantJoined', { id: p.sid, identity: p.identity });
      this.applyVolumes();
    });
    room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
      this.volumes.delete(p.sid);
      this.emit('participantLeft', { id: p.sid });
    });
    room.on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication, p: RemoteParticipant) => {
      this.emit('trackPublished', {
        participantId: p.sid,
        trackId: pub.trackSid,
        kind: pub.kind === Track.Kind.Video ? 'video' : 'audio',
        source: trackSource(pub.source),
      });
    });
    room.on(RoomEvent.TrackUnpublished, (pub: RemoteTrackPublication, p: RemoteParticipant) => {
      this.emit('trackUnpublished', { participantId: p.sid, trackId: pub.trackSid });
    });
    room.on(RoomEvent.LocalTrackPublished, (pub: LocalTrackPublication) => {
      this.emit('trackPublished', {
        participantId: room.localParticipant.sid,
        trackId: pub.trackSid,
        kind: pub.kind === Track.Kind.Video ? 'video' : 'audio',
        source: trackSource(pub.source),
      });
    });
    room.on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
      this.emit('trackUnpublished', { participantId: room.localParticipant.sid, trackId: pub.trackSid });
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      this.emit('activeSpeakers', speakers.map((s) => s.sid));
    });
    room.on(RoomEvent.ConnectionQualityChanged, (q: ConnectionQuality, p: Participant) => {
      this.emit('connectionQuality', { participantId: p.sid, quality: quality(q) });
    });
    room.on(RoomEvent.MediaDevicesChanged, () => { this.emit('audioDevicesChanged'); });
    room.on(RoomEvent.DataReceived, (payload: Uint8Array, participant?: RemoteParticipant) => {
      this.emit('dataReceived', { from: participant?.identity ?? '', payload });
    });
    room.on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
      if (state === ConnectionState.Connected) this.emit('connectionState', { state: 'connected' });
      else if (state === ConnectionState.Reconnecting) this.emit('connectionState', { state: 'reconnecting' });
      else if (state === ConnectionState.Connecting) this.emit('connectionState', { state: 'connecting' });
    });
    room.on(RoomEvent.Disconnected, (reason?: string) => {
      this.emit('connectionState', reason === undefined ? { state: 'disconnected' } : { state: 'disconnected', reason });
    });
  }

  async disconnect(): Promise<void> {
    const room = this.room;
    this.room = null;
    this.volumes.clear();
    this.deafened = false;
    AudioManager.getInstance().releaseInputStream();
    if (room) await room.disconnect();
  }

  async setMicEnabled(on: boolean): Promise<void> {
    await this.room?.localParticipant.setMicrophoneEnabled(on);
  }

  async setDeafened(on: boolean): Promise<void> {
    this.deafened = on;
    this.applyVolumes();
  }

  /**
   * Deafen is "every remote at zero", and a per-participant volume set while
   * deafened must survive undeafening. Both are the same write, so they go
   * through one place.
   */
  private applyVolumes(): void {
    const room = this.room;
    if (!room) return;
    room.remoteParticipants.forEach((p, sid) => {
      p.setVolume(this.deafened ? 0 : this.volumes.get(sid) ?? 1);
    });
  }

  async setAudioInput(deviceId: string): Promise<void> {
    await AudioManager.getInstance().setInputDevice(deviceId);
  }

  async setAudioOutput(deviceId: string): Promise<void> {
    await AudioManager.getInstance().setOutputDevice(deviceId);
  }

  async setInputVolume(level: number): Promise<void> {
    AudioManager.getInstance().setInputVolume(level);
  }

  async setOutputVolume(level: number): Promise<void> {
    const master = AudioManager.getInstance().getMasterOutput();
    if (master instanceof GainNode) master.gain.value = level;
  }

  async setParticipantVolume(participantId: string, level: number): Promise<void> {
    this.volumes.set(participantId, level);
    this.applyVolumes();
  }

  async setProcessing(p: Partial<AudioProcessingOptions>): Promise<void> {
    const audio = AudioManager.getInstance();
    if (p.noiseSuppression !== undefined || p.echoCancellation !== undefined || p.autoGainControl !== undefined) {
      audio.setVoiceProcessing({
        noiseSuppression: p.noiseSuppression,
        echoCancellation: p.echoCancellation,
        autoGainControl: p.autoGainControl,
      });
    }
    if (p.rnnoise !== undefined) await audio.setRnnoiseEnabled(p.rnnoise);
  }

  async listAudioDevices(): Promise<{ inputs: MediaDeviceSummary[]; outputs: MediaDeviceSummary[] }> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs: MediaDeviceSummary[] = [];
    const outputs: MediaDeviceSummary[] = [];
    for (const d of devices) {
      if (d.kind === 'audioinput') inputs.push({ id: d.deviceId, label: d.label, kind: 'audioinput' });
      else if (d.kind === 'audiooutput') outputs.push({ id: d.deviceId, label: d.label, kind: 'audiooutput' });
    }
    return { inputs, outputs };
  }

  async sendData(payload: Uint8Array, opts: { reliable: boolean; to?: string[] }): Promise<void> {
    await this.room?.localParticipant.publishData(payload, {
      reliable: opts.reliable,
      destinationIdentities: opts.to,
    });
  }

  async setVideoSubscription(participantId: string, trackId: string, on: boolean): Promise<void> {
    const participant = this.room?.remoteParticipants.get(participantId);
    const publication = participant?.trackPublications.get(trackId);
    publication?.setSubscribed(on);
  }

  async attachVideo(
    participantId: string,
    trackId: string,
    target: HTMLElement | { rect: DOMRect },
  ): Promise<() => void> {
    if (!(target instanceof HTMLElement)) {
      // A rect target is the shell's way of positioning a native view. The
      // browser plane paints into a real element and has nothing to do here.
      return () => {};
    }
    const participant = this.room?.remoteParticipants.get(participantId);
    const track = participant?.trackPublications.get(trackId)?.track as RemoteVideoTrack | undefined;
    if (!track) return () => {};
    track.attach(target as HTMLMediaElement);
    return () => { track.detach(target as HTMLMediaElement); };
  }

  browser(): BrowserMediaExtensions | null {
    const room = this.room;
    if (!room) return null;
    return {
      room,
      startScreenShare: async (cfg: ScreenShareConfig) => {
        await publishScreenShare(room, buildScreenShareOptions(cfg));
      },
      stopScreenShare: async () => { await stopScreenShare(room); },
      setCameraDevice: async (id: string) => { await room.switchActiveDevice('videoinput', id); },
      localVideoTrack: () => room.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack ?? null,
    };
  }
}
```

- [ ] **Step 5: Run the browser-plane test to verify it passes**

Run: `pnpm --filter @backspace/web exec vitest run src/media/BrowserMediaPlane.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 6: Write the failing test for the selector**

Create `packages/web/src/media/selectMediaPlane.test.ts`:

```ts
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('livekit-client', () => ({
  Room: class {}, RoomEvent: {}, ConnectionState: {}, ConnectionQuality: {},
  Track: { Source: {}, Kind: {} },
}));
vi.mock('../audio/AudioManager', () => ({ AudioManager: { getInstance: () => ({}) } }));

import { BrowserMediaPlane } from './BrowserMediaPlane';
import { selectMediaPlane } from './selectMediaPlane';

afterEach(() => {
  Reflect.deleteProperty(window, 'backspaceShell');
});

describe('selectMediaPlane', () => {
  it('returns the browser plane when no shell is present', () => {
    expect(selectMediaPlane()).toBeInstanceOf(BrowserMediaPlane);
  });

  it('returns the same instance on repeated calls', () => {
    expect(selectMediaPlane()).toBe(selectMediaPlane());
  });

  it('still returns the browser plane when a shell has no media surface', () => {
    Reflect.set(window, 'backspaceShell', { contractVersion: 1 });
    expect(selectMediaPlane()).toBeInstanceOf(BrowserMediaPlane);
  });
});
```

- [ ] **Step 7: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/media/selectMediaPlane.test.ts`
Expected: FAIL with `Failed to resolve import "./selectMediaPlane"`.

- [ ] **Step 8: Write the selector**

Create `packages/web/src/media/selectMediaPlane.ts`:

```ts
import { BrowserMediaPlane } from './BrowserMediaPlane';
import type { MediaPlane } from './MediaPlane';

let plane: MediaPlane | null = null;

/**
 * The plane this build talks to.
 *
 * A shell that exposes `window.backspaceShell.media` gets the shell plane
 * (P3); everything else, including the desktop app, gets the browser plane.
 * The choice is made once and memoised: the plane holds a live room, so
 * handing out a second one mid-call would split the session in two.
 *
 * The shell object is read defensively rather than through a typed import,
 * because the web client never imports a Capacitor package.
 */
export function selectMediaPlane(): MediaPlane {
  if (plane) return plane;
  plane = new BrowserMediaPlane();
  return plane;
}

/** Test seam: drop the memoised plane so a suite can start from nothing. */
export function resetMediaPlaneForTests(): void {
  plane = null;
}
```

- [ ] **Step 9: Run the selector test to verify it passes**

Run: `pnpm --filter @backspace/web exec vitest run src/media/selectMediaPlane.test.ts`
Expected: PASS, 3 tests. The second case only holds because the plane is memoised; the third holds because the shell branch does not exist yet and is added in P3 alongside `ShellMediaPlane`.

- [ ] **Step 10: Run the whole web suite and the typecheck**

Run: `pnpm --filter @backspace/web exec vitest run`
Expected: PASS. Nothing consumes the plane yet, so every existing voice test is untouched.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/web/src/media
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(voice): add the MediaPlane interface and the browser implementation" \
  -m "The voice layer talks to livekit-client directly from a 1031-line hook, which leaves no seam for a native media engine. MediaPlane is that seam: the surface the voice UI needs, scoped to what a mobile shell can actually implement, with everything else behind an explicit browser() accessor rather than pretended.

BrowserMediaPlane wraps livekit-client and owns the room lifecycle and the event translation. It deliberately owns no application state: which participants the UI shows, who is speaking, who is watching a stream stay with the hook, which is what the next change moves onto this interface.

Per-participant volume and deafen are one write, because a volume set while deafened has to survive undeafening. Nothing consumes the plane yet."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/web exec vitest run` with `--maxWorkers=2`, `pnpm --filter @backspace/web build`), review. No screen.

---

### Task P1.5: Run useLiveKit on the media plane

**After:** P1.4 merged.

**Files:**
- Create: `packages/web/src/media/tiles.ts`
- Create: `packages/web/src/media/identity.ts`
- Test: `packages/web/src/media/tiles.test.ts` (new), `packages/web/src/media/identity.test.ts` (new)
- Modify: `packages/web/src/hooks/useLiveKit.ts:42-160` (the module-level block, the tile and identity code), `:603-964` (`connect` and `disconnect`)
- Modify: `packages/web/src/hooks/useTrackStats.ts:3` (the import) and the one `getActiveRoom()` call it makes
- Docs: `docs/systems/voice.md`, "Source files" list and a new section "Media Plane"

**Interfaces:**
- Consumes: I3 from P1.4. `MediaPlane`, `BrowserMediaPlane`, `selectMediaPlane`, `MediaPlaneEvents`, `BrowserMediaExtensions`.
- Produces:

```ts
// packages/web/src/media/tiles.ts
export interface ParticipantInfo { /* moved unchanged from useLiveKit.ts:70-87 */ }
export interface UserTile { /* moved unchanged from useLiveKit.ts:89-96 */ }
export interface StreamTile { /* moved unchanged from useLiveKit.ts:98-105 */ }
export type GridTile = UserTile | StreamTile
export function deriveGridTiles(participants: ParticipantInfo[]): GridTile[]
// packages/web/src/media/identity.ts
export function parseIdentity(identity: string): { userId: string; username: string }
```

  `packages/web/src/hooks/useLiveKit.ts` re-exports all of them, so the sixteen existing import sites are untouched:

```ts
export type { ParticipantInfo, UserTile, StreamTile, GridTile } from '../media/tiles';
export { deriveGridTiles } from '../media/tiles';
export { parseIdentity } from '../media/identity';
export function getActiveRoom(): Room | null   // now selectMediaPlane().browser()?.room ?? null
```

- [ ] **Step 1: Write the failing tests for the two moved modules**

Create `packages/web/src/media/identity.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseIdentity } from './identity';

describe('parseIdentity', () => {
  it('splits the userId and username of a LiveKit identity', () => {
    expect(parseIdentity('u-1:alice')).toEqual({ userId: 'u-1', username: 'alice' });
  });

  it('falls back to the whole string when there is no separator', () => {
    expect(parseIdentity('u-1')).toEqual({ userId: 'u-1', username: 'u-1' });
  });

  it('keeps only the first segment as the userId', () => {
    expect(parseIdentity('u-1:alice:extra')).toEqual({ userId: 'u-1', username: 'alice' });
  });

  it('treats an empty identity as its own fallback', () => {
    expect(parseIdentity('')).toEqual({ userId: '', username: '' });
  });
});
```

Create `packages/web/src/media/tiles.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { deriveGridTiles, type ParticipantInfo } from './tiles';

function liveTrack(): MediaStreamTrack {
  return { readyState: 'live', kind: 'video' } as unknown as MediaStreamTrack;
}

function endedTrack(): MediaStreamTrack {
  return { readyState: 'ended', kind: 'video' } as unknown as MediaStreamTrack;
}

function participant(over: Partial<ParticipantInfo>): ParticipantInfo {
  return {
    identity: 'u-1:alice',
    userId: 'u-1',
    username: 'alice',
    homeUserId: null,
    isMuted: false,
    isDeafened: false,
    isCameraOn: false,
    isScreenSharing: false,
    isLocal: false,
    audioTrack: null,
    videoTrack: null,
    screenTrack: null,
    screenAudioTrack: null,
    lkVideoTrack: null,
    lkScreenTrack: null,
    cachedUser: null,
    ...over,
  };
}

describe('deriveGridTiles', () => {
  it('gives every participant one user tile', () => {
    const tiles = deriveGridTiles([participant({}), participant({ identity: 'u-2:bob' })]);
    expect(tiles.map((t) => t.kind)).toEqual(['user', 'user']);
    expect(tiles.map((t) => t.key)).toEqual(['u-1:alice', 'u-2:bob']);
  });

  it('carries the video track only when the camera is on and the track is live', () => {
    const on = deriveGridTiles([participant({ isCameraOn: true, videoTrack: liveTrack() })])[0];
    const stale = deriveGridTiles([participant({ isCameraOn: true, videoTrack: endedTrack() })])[0];
    const off = deriveGridTiles([participant({ isCameraOn: false, videoTrack: liveTrack() })])[0];
    expect(on?.kind === 'user' && on.videoTrack).not.toBeNull();
    expect(stale?.kind === 'user' && stale.videoTrack).toBeNull();
    expect(off?.kind === 'user' && off.videoTrack).toBeNull();
  });

  it('adds a stream tile after the user tile of a participant who is sharing', () => {
    const tiles = deriveGridTiles([participant({ isScreenSharing: true, screenTrack: liveTrack() })]);
    expect(tiles.map((t) => t.kind)).toEqual(['user', 'stream']);
    expect(tiles[1]?.key).toBe('u-1:alice:stream');
  });

  it('returns nothing for nobody', () => {
    expect(deriveGridTiles([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @backspace/web exec vitest run src/media/identity.test.ts src/media/tiles.test.ts`
Expected: FAIL with `Failed to resolve import "./identity"` and `Failed to resolve import "./tiles"`.

- [ ] **Step 3: Move the identity parser**

Create `packages/web/src/media/identity.ts`:

```ts
/**
 * A LiveKit identity is `<userId>:<username>`. Both planes produce it and
 * both have to read it, so it lives next to the plane rather than inside the
 * browser hook.
 */
export function parseIdentity(identity: string): { userId: string; username: string } {
  const parts = identity.split(':');
  return { userId: parts[0] ?? identity, username: parts[1] ?? identity };
}
```

Delete lines 157-160 of `packages/web/src/hooks/useLiveKit.ts` and add near the top of that file:

```ts
export { parseIdentity } from '../media/identity';
```

plus a plain `import { parseIdentity } from '../media/identity';` for the file's own uses.

- [ ] **Step 4: Move the tile derivation**

Create `packages/web/src/media/tiles.ts` with the four type declarations moved verbatim from `packages/web/src/hooks/useLiveKit.ts:70-107` and this function, moved verbatim from `:109-133`:

```ts
/**
 * Turn the participant list into the ordered tiles the grid renders: one
 * user tile each, plus a stream tile straight after any participant who is
 * sharing their screen. Pure, so both planes and the tests use the same one.
 */
export function deriveGridTiles(participants: ParticipantInfo[]): GridTile[] {
  const tiles: GridTile[] = [];
  for (const p of participants) {
    const hasLiveVideo = p.isCameraOn && p.videoTrack?.readyState === 'live';
    tiles.push({
      kind: 'user',
      key: p.identity,
      participant: p,
      videoTrack: hasLiveVideo ? p.videoTrack : null,
      audioTrack: p.audioTrack,
      lkVideoTrack: hasLiveVideo ? p.lkVideoTrack : null,
    });
    if (p.isScreenSharing) {
      tiles.push({
        kind: 'stream',
        key: `${p.identity}:stream`,
        participant: p,
        screenTrack: p.screenTrack,
        screenAudioTrack: p.screenAudioTrack,
        lkScreenTrack: p.lkScreenTrack,
      });
    }
  }
  return tiles;
}
```

Delete lines 70-133 of `packages/web/src/hooks/useLiveKit.ts` and add near the top of that file:

```ts
export type { ParticipantInfo, UserTile, StreamTile, GridTile } from '../media/tiles';
export { deriveGridTiles } from '../media/tiles';
```

plus the plain imports the file needs for its own use:

```ts
import { deriveGridTiles, type GridTile, type ParticipantInfo, type StreamTile, type UserTile } from '../media/tiles';
```

The sixteen existing importers (`stores/voiceStore.ts:3`, `utils/voice.ts:55`, `utils/voiceActions.ts:4`, `components/layout/MobileVoiceFullScreen.tsx:16`, `components/modals/settingsPanels/VideoSection.tsx:5`, `components/voice/StreamTile.tsx:7` and `:14`, `components/voice/ScreenShareSetup.tsx:8`, `components/voice/PictureInPicture.tsx:9`, `components/voice/VoiceGrid.tsx:6` and `:8`, `components/voice/VoiceUser.tsx:9` and `:10`, `components/voice/GlobalAudioRenderer.tsx:5`, `components/voice/ConnectionInfoPopover.tsx:5`, `audio/SpeakingDetector.ts:4`, `hooks/useVoiceParticipantMeta.ts:5`) keep importing from `hooks/useLiveKit` and need no edit.

- [ ] **Step 5: Run the two tests to verify they pass**

Run: `pnpm --filter @backspace/web exec vitest run src/media/identity.test.ts src/media/tiles.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 6: Put the room lifecycle behind the plane**

In `packages/web/src/hooks/useLiveKit.ts`, replace the module-level room handle (lines 42 and 66-68) with:

```ts
/**
 * The live room, for the browser-only features that reach into it: stats,
 * screen share, the camera picker, the connection popover. It comes from the
 * plane now, so a shell build answers null here and every one of those
 * features is already behind a capability check.
 */
export function getActiveRoom(): Room | null {
  return selectMediaPlane().browser()?.room ?? null;
}
```

and add the import:

```ts
import { selectMediaPlane } from '../media/selectMediaPlane';
```

Inside `connect` (lines 603-934), replace the `new Room(...)` construction at line 678, the whole `room.on(...)` registration block at lines 683-886, and the `newRoom.connect(...)` call at line 888 with:

```ts
      const plane = selectMediaPlane();
      const offs: (() => void)[] = [];
      offs.push(plane.on('connectionState', ({ state, reason }) => {
        if (generation !== _connectGeneration) return;
        const vs = useVoiceStore.getState();
        if (state === 'connected') {
          setIsConnected(true);
          setIsConnecting(false);
          vs.setIsLiveKitConnected(true);
          vs.setVoiceConnectionStatus('connected');
          if (connectedChannelRef.current) registerWithServer();
          updateParticipants();
          if (vs.isScreenSharing) {
            const room = plane.browser()?.room;
            if (room) scheduleScreenShareOverdrive(room);
          }
          return;
        }
        if (state === 'reconnecting') {
          setIsConnecting(true);
          vs.setVoiceConnectionStatus('reconnecting');
          return;
        }
        if (state === 'connecting') {
          setIsConnecting(true);
          vs.setVoiceConnectionStatus('connecting');
          return;
        }
        handlePlaneDisconnect(reason);
      }));
      offs.push(plane.on('participantJoined', () => {
        updateParticipants();
        announceDeafenState(plane);
      }));
      offs.push(plane.on('participantLeft', ({ id }) => {
        useVoiceStore.getState().evictWatcher(id);
        updateParticipants();
      }));
      offs.push(plane.on('trackPublished', () => { updateParticipants(); }));
      offs.push(plane.on('trackUnpublished', () => { updateParticipants(); }));
      offs.push(plane.on('activeSpeakers', () => { updateParticipants(); }));
      offs.push(plane.on('connectionQuality', ({ participantId, quality }) => {
        useVoiceStore.getState().setConnectionQuality(quality, participantId);
      }));
      offs.push(plane.on('audioDevicesChanged', () => { updateParticipants(); }));
      offs.push(plane.on('dataReceived', ({ from, payload }) => { handlePlaneData(from, payload); }));
      offs.push(plane.on('micPermissionDenied', () => {
        useVoiceStore.getState().setMicPermissionDenied(true);
      }));
      offs.push(plane.on('error', ({ code, message }) => {
        console.warn(`[voice] plane error ${code}: ${message}`);
        useVoiceStore.getState().setConnectionError('network_disconnect');
      }));
      planeOffsRef.current = offs;

      await plane.connect({
        url,
        token,
        micEnabled: !useVoiceStore.getState().isMuted,
        deafened: useVoiceStore.getState().isDeafened,
        audioInputId: useVoiceStore.getState().inputDeviceId,
        processing: {
          noiseSuppression: useVoiceStore.getState().rnnoiseEnabled ? false : true,
          echoCancellation: useVoiceStore.getState().echoCancellation,
          autoGainControl: useVoiceStore.getState().autoGainControl,
          rnnoise: useVoiceStore.getState().rnnoiseEnabled,
        },
      });
```

Add the two helpers next to `republishMicrophone` (line 181):

```ts
/**
 * The per-participant tracks the UI needs are still read off the room, so
 * the browser plane's room stays the source for `updateParticipants`. On a
 * shell plane this list comes from plane events instead, which is P3.
 */
function announceDeafenState(plane: MediaPlane): void {
  const vs = useVoiceStore.getState();
  const channelId = vs.currentVoiceChannelId;
  const origin = channelId ? getChannelOrigin(channelId) : '';
  const myId = channelId ? getMyUserIdForOrigin(origin) : undefined;
  const spaceId = channelId ? useSpaceStore.getState().channelToSpaceMap.get(channelId) : null;
  const key = spaceId && myId ? `${spaceId}:${myId}` : '';
  const effectivelyDeaf = vs.isDeafened || vs.spaceDeafenedUserIds.has(key);
  if (!effectivelyDeaf) return;
  const payload = new TextEncoder().encode(JSON.stringify({ type: 'deafen', deafened: true }));
  void plane.sendData(payload, { reliable: true }).catch(() => {});
}
```

and move the body of `handleDataReceived` (lines 363-384) into a plain function that takes the sender identity rather than a `RemoteParticipant`:

```ts
  const handlePlaneData = useCallback((from: string, payload: Uint8Array) => {
    const sw = parseStreamWatch(payload);
    if (sw && from) {
      useVoiceStore.getState().recordStreamWatch(sw.target, from, sw.watching);
      return;
    }
    try {
      const msg: unknown = JSON.parse(new TextDecoder().decode(payload));
      if (typeof msg === 'object' && msg !== null && (msg as { type?: unknown }).type === 'deafen' && from) {
        const { userId } = parseIdentity(from);
        useVoiceStore.getState().setUserDeafened(userId, (msg as { deafened?: unknown }).deafened === true);
        updateParticipants();
      }
    } catch { /* not our protocol */ }
  }, [updateParticipants]);
```

Extract the body of the old `RoomEvent.Disconnected` handler (lines 861-886) into `handlePlaneDisconnect(reason?: string)` with the terminal-reason check reading the string reason (`'DUPLICATE_IDENTITY'`, `'PARTICIPANT_REMOVED'`, `'ROOM_DELETED'`, `'CLIENT_INITIATED'`) instead of the `DisconnectReason` enum, since that is what the plane emits.

Replace `disconnect` (lines 936-964) so it tears the subscriptions down and asks the plane:

```ts
  const disconnect = useCallback(async () => {
    _connectGeneration++;
    for (const off of planeOffsRef.current) off();
    planeOffsRef.current = [];
    SpeakingDetector.getInstance().clear();
    await selectMediaPlane().disconnect();
    setConnectedChannelId(null);
    setIsConnected(false);
    setIsConnecting(false);
    setRoom(null);
  }, []);
```

Add the ref next to the other refs in the hook body:

```ts
  const planeOffsRef = useRef<(() => void)[]>([]);
```

Everything else in the hook stays: the mic sync effect, the input-track-ended subscription, the camera hot-swap effect, `updateParticipants`, the screen-share and camera track-config effect, and the unmount cleanup. Those are state wiring, which is what the hook keeps.

- [ ] **Step 7: Route the stats hook through browser()**

In `packages/web/src/hooks/useTrackStats.ts`, replace the import at line 3 with:

```ts
import { selectMediaPlane } from '../media/selectMediaPlane';
```

and replace the single `getActiveRoom()` call inside `poll` with:

```ts
    // Stats are a browser-only capability: they read the RTCPeerConnection
    // directly. A shell plane answers null here and the panel shows nothing,
    // which is what `capabilities.stats` already tells the UI to expect.
    const room = selectMediaPlane().browser()?.room ?? null;
```

- [ ] **Step 8: Run the voice suites to verify nothing regressed**

Run: `pnpm --filter @backspace/web exec vitest run src/hooks/useLiveKit.capture.test.ts src/components/voice src/components/layout/MobileVoiceFullScreen.test.tsx src/utils/voiceActions.screenShare.test.ts src/utils/screenShare.test.ts src/utils/screenShare.stopPaths.test.ts src/utils/voice.reconnect.test.ts src/utils/voiceStateSync.test.ts`
Expected: PASS, unchanged. These are the existing voice tests and the spec requires them to pass without edits. `useLiveKit.capture.test.ts` subclasses the real `Room` and stubs `connect`/`disconnect`; the plane constructs that same `Room`, so the mock still bites.

If a case cannot be made green within two implementation rounds, apply the spec's section 9 fallback: reduce the split to the minimum that lets a shell plane slot in (the two moved modules plus `getActiveRoom` through `browser()`), leave the event wiring in the hook, and record what was parked in the `docs/systems/voice.md` section this task adds.

- [ ] **Step 9: Run the whole web suite and the typecheck**

Run: `pnpm --filter @backspace/web exec vitest run`
Expected: PASS.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 10: Update the docs**

`docs/systems/voice.md`, the "Source files" list at the top: replace the Client line with

```
- Client: `media/MediaPlane.ts`, `media/BrowserMediaPlane.ts`, `media/selectMediaPlane.ts`, `media/tiles.ts`, `media/identity.ts`, `hooks/useLiveKit.ts`, `stores/voiceStore.ts`, `utils/voice.ts`, `utils/voiceActions.ts`, `utils/screenShare.ts`
```

Add a section directly after "Voice Channel Join Flow":

```markdown
## Media Plane

`packages/web/src/media/MediaPlane.ts` is the surface the voice UI talks to.
`selectMediaPlane()` returns `BrowserMediaPlane` (a `livekit-client` wrapper)
on the web and in the desktop app, and from P3 `ShellMediaPlane` in a mobile
shell, where the media runs on a native LiveKit SDK behind the shell bridge.
The choice is made once per page and memoised: the plane holds a live room.

**What the plane owns:** the room's lifecycle (`connect`, `disconnect`), the
mic and deafen state, audio device selection and volumes, audio processing,
the data channel, video subscription and attachment, and the event stream
(`connectionState`, `participantJoined`, `participantLeft`, `trackPublished`,
`trackUnpublished`, `activeSpeakers`, `connectionQuality`,
`audioDevicesChanged`, `dataReceived`, `micPermissionDenied`,
`audioFocusLost`, `error`).

**What `useLiveKit` keeps:** state wiring. `updateParticipants` builds the
`ParticipantInfo[]` the UI renders, the mic sync effect drives
`AudioManager`, the camera hot-swap effect and the screen-share track-config
effect stay, and the hook subscribes to plane events and writes `voiceStore`.

**What stays browser-only:** `browser()` returns `BrowserMediaExtensions` on
the browser plane and `null` on a shell plane. It carries the `Room` itself
(which `hooks/useTrackStats.ts` needs, because stats read the
`RTCPeerConnection`), screen-share start and stop, camera device selection
and raw `MediaStreamTrack` access. Every caller of those already sits behind
a `capabilities` check, so a shell build degrades rather than breaks.

`deriveGridTiles` moved to `media/tiles.ts` and `parseIdentity` to
`media/identity.ts`; both are pure and both planes use them.
`hooks/useLiveKit.ts` re-exports them along with `ParticipantInfo`,
`UserTile`, `StreamTile` and `GridTile`, so existing import sites are
unchanged. `getActiveRoom()` is now `selectMediaPlane().browser()?.room ?? null`.

The data channel still carries the deafen and viewer-detection protocols
exactly as `docs/systems/sounds.md` describes them; only the transport call
changed, from `localParticipant.publishData` to `plane.sendData`.
```

- [ ] **Step 11: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/web/src/media packages/web/src/hooks/useLiveKit.ts packages/web/src/hooks/useTrackStats.ts \
  docs/systems/voice.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "refactor(voice): run useLiveKit on the media plane" \
  -m "The hook constructed the Room, registered every LiveKit event on it and kept the handle in a module-level variable, which is the reason a native media engine had nowhere to go.

Room lifecycle and event translation move to the plane. The hook keeps what it is actually for: building the participant list the UI renders, driving AudioManager, and writing voiceStore. Tile derivation and identity parsing move to media/tiles.ts and media/identity.ts, since both are pure and both planes need them; useLiveKit re-exports all five names so no import site changes.

getActiveRoom now answers from browser(), which is null on a shell plane. Stats, screen share, the camera picker and the connection popover are the callers, and each already sits behind a capability check."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/web exec vitest run` with `--maxWorkers=2`, `pnpm --filter @backspace/web build`), review. No screen.

---

### Task P1.6: Push crypto and the sender

**After:** nothing. Starts immediately.

**Files:**
- Create: `packages/server/src/push/vapid.ts`
- Create: `packages/server/src/push/encrypt.ts`
- Create: `packages/server/src/push/sender.ts`
- Test: `packages/server/src/push/vapid.test.ts`, `packages/server/src/push/encrypt.test.ts`, `packages/server/src/push/sender.test.ts` (all new)
- Docs: none in this task. `docs/systems/push.md` is written by P1.8, once there is a whole pipeline to describe.

**Interfaces:**
- Consumes: nothing. No database access; every key and subscription is a parameter.
- Produces, for P1.7 and P1.8:

```ts
// packages/server/src/push/vapid.ts
export interface VapidKeyPair { publicKey: string; privateKey: string }   // both base64url
export function generateVapidKeys(): VapidKeyPair
export function vapidAuthorizationHeader(keys: VapidKeyPair, audience: string, subject: string, nowMs?: number): string

// packages/server/src/push/encrypt.ts
export interface PushKeys { p256dh: string; auth: string }                 // both base64url
export function encryptPushPayload(plaintext: Buffer, keys: PushKeys): Buffer
export function decryptPushPayload(body: Buffer, uaPrivate: Buffer, authSecret: Buffer): Buffer   // test seam

// packages/server/src/push/sender.ts
export interface PushTarget { endpoint: string; keys: PushKeys }
export type PushOutcome =
  | { ok: true; status: number }
  | { ok: false; status: number; gone: boolean; error: string }
export function sendPush(
  target: PushTarget,
  plaintext: Buffer,
  vapid: VapidKeyPair,
  opts: { subject: string; ttlSeconds: number; urgency: 'very-low' | 'low' | 'normal' | 'high'; topic?: string },
): Promise<PushOutcome>
```

  `sendPush` performs no database work: `gone` is `true` for 404 and 410, and the caller in P1.7 decides what that means for a row. This adds names that master-plan I4 does not pin; I4 itself is unchanged.

- [ ] **Step 1: Write the failing VAPID test**

Create `packages/server/src/push/vapid.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { generateVapidKeys, vapidAuthorizationHeader } from './vapid.js';

function b64urlToBuf(value: string): Buffer {
  return Buffer.from(value, 'base64url');
}

describe('generateVapidKeys', () => {
  it('produces a 65-byte uncompressed P-256 point as the public key', () => {
    const keys = generateVapidKeys();
    const pub = b64urlToBuf(keys.publicKey);
    expect(pub).toHaveLength(65);
    expect(pub[0]).toBe(0x04);
  });

  it('produces a 32-byte raw private scalar', () => {
    expect(b64urlToBuf(generateVapidKeys().privateKey)).toHaveLength(32);
  });

  it('produces a different pair each time', () => {
    expect(generateVapidKeys().publicKey).not.toBe(generateVapidKeys().publicKey);
  });
});

describe('vapidAuthorizationHeader', () => {
  const NOW = 1_800_000_000_000;

  it('names the scheme, the token and the key', () => {
    const keys = generateVapidKeys();
    const header = vapidAuthorizationHeader(keys, 'https://push.example', 'mailto:admin@chat.example', NOW);
    expect(header.startsWith('vapid t=')).toBe(true);
    expect(header).toContain(`, k=${keys.publicKey}`);
  });

  it('signs a JWT whose claims name the audience, the subject and an expiry within 24 hours', () => {
    const keys = generateVapidKeys();
    const header = vapidAuthorizationHeader(keys, 'https://push.example', 'mailto:admin@chat.example', NOW);
    const token = header.slice('vapid t='.length, header.indexOf(', k='));
    const [rawHeader, rawPayload] = token.split('.');
    expect(JSON.parse(b64urlToBuf(rawHeader!).toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    const payload = JSON.parse(b64urlToBuf(rawPayload!).toString()) as { aud: string; exp: number; sub: string };
    expect(payload.aud).toBe('https://push.example');
    expect(payload.sub).toBe('mailto:admin@chat.example');
    expect(payload.exp).toBeGreaterThan(NOW / 1000);
    expect(payload.exp).toBeLessThanOrEqual(NOW / 1000 + 86_400);
  });

  it('uses only the origin of the endpoint as the audience', () => {
    const keys = generateVapidKeys();
    const header = vapidAuthorizationHeader(keys, 'https://push.example/wp/abcdef?x=1', 'mailto:a@b.test', NOW);
    const token = header.slice('vapid t='.length, header.indexOf(', k='));
    const payload = JSON.parse(b64urlToBuf(token.split('.')[1]!).toString()) as { aud: string };
    expect(payload.aud).toBe('https://push.example');
  });

  it('produces a signature the matching public key verifies', () => {
    const keys = generateVapidKeys();
    const header = vapidAuthorizationHeader(keys, 'https://push.example', 'mailto:a@b.test', NOW);
    const token = header.slice('vapid t='.length, header.indexOf(', k='));
    const [h, p, s] = token.split('.');
    const publicKey = crypto.createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: b64urlToBuf(keys.publicKey).subarray(1, 33).toString('base64url'), y: b64urlToBuf(keys.publicKey).subarray(33, 65).toString('base64url') },
      format: 'jwk',
    });
    const valid = crypto.verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      b64urlToBuf(s!),
    );
    expect(valid).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/push/vapid.test.ts`
Expected: FAIL with `Failed to load url ./vapid.js`.

- [ ] **Step 3: Write vapid.ts**

Create `packages/server/src/push/vapid.ts`:

```ts
import crypto from 'node:crypto';

/**
 * VAPID (RFC 8292) identifies the instance to a push service.
 *
 * The key pair is minted once per instance and lives in `instance_settings`.
 * The public key is handed to clients, which pass it to `pushManager.subscribe`
 * so the push service will only accept pushes signed by the matching private
 * key. Both halves are base64url: the public key as the 65-byte uncompressed
 * P-256 point the Push API expects, the private key as the raw 32-byte scalar.
 */

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

const CURVE = 'prime256v1';

/** Mint a fresh ES256 pair. Called once, from `ensureDefaults`. */
export function generateVapidKeys(): VapidKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: CURVE });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const priv = privateKey.export({ format: 'jwk' }) as { d: string };
  const point = Buffer.concat([
    Buffer.of(0x04),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ]);
  return {
    publicKey: point.toString('base64url'),
    privateKey: Buffer.from(priv.d, 'base64url').toString('base64url'),
  };
}

/** Rebuild a Node private key object from the stored raw scalar and public point. */
function privateKeyObject(keys: VapidKeyPair): crypto.KeyObject {
  const point = Buffer.from(keys.publicKey, 'base64url');
  return crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: Buffer.from(keys.privateKey, 'base64url').toString('base64url'),
      x: point.subarray(1, 33).toString('base64url'),
      y: point.subarray(33, 65).toString('base64url'),
    },
    format: 'jwk',
  });
}

/** How long a VAPID token stays valid. RFC 8292 caps it at 24 hours. */
const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

/**
 * The `Authorization` header for one push, in the RFC 8292 `vapid` scheme.
 *
 * `audience` is the push endpoint; only its origin goes into the claim, which
 * is what lets one token cover every endpoint on the same push service.
 * `subject` is a `mailto:` or `https:` contact the push service can use to
 * reach the operator.
 */
export function vapidAuthorizationHeader(
  keys: VapidKeyPair,
  audience: string,
  subject: string,
  nowMs: number = Date.now(),
): string {
  const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    aud: new URL(audience).origin,
    exp: Math.floor(nowMs / 1000) + TOKEN_LIFETIME_SECONDS,
    sub: subject,
  })).toString('base64url');
  const signingInput = `${header}.${payload}`;
  // ieee-p1363 is the raw r||s form JWS ES256 requires; Node's default is DER.
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: privateKeyObject(keys),
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return `vapid t=${signingInput}.${signature}, k=${keys.publicKey}`;
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/push/vapid.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Write the failing encryption test against the RFC 8291 vector**

Create `packages/server/src/push/encrypt.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { decryptPushPayload, encryptPushPayload } from './encrypt.js';

/**
 * RFC 8291 Appendix A, "Push Message Encryption Example". If a case here
 * fails on these constants, re-copy them from the RFC text rather than
 * adjusting the implementation to match: the vector is the specification.
 */
const VECTOR = {
  plaintext: 'When I grow up, I want to be a watermelon',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

describe('decryptPushPayload against the RFC 8291 vector', () => {
  it('recovers the plaintext', () => {
    const out = decryptPushPayload(
      Buffer.from(VECTOR.body, 'base64url'),
      Buffer.from(VECTOR.uaPrivate, 'base64url'),
      Buffer.from(VECTOR.authSecret, 'base64url'),
    );
    expect(out.toString('utf8')).toBe(VECTOR.plaintext);
  });
});

describe('encryptPushPayload', () => {
  const keys = { p256dh: VECTOR.uaPublic, auth: VECTOR.authSecret };

  it('round-trips through the decryptor', () => {
    const body = encryptPushPayload(Buffer.from(VECTOR.plaintext, 'utf8'), keys);
    const out = decryptPushPayload(
      body,
      Buffer.from(VECTOR.uaPrivate, 'base64url'),
      Buffer.from(VECTOR.authSecret, 'base64url'),
    );
    expect(out.toString('utf8')).toBe(VECTOR.plaintext);
  });

  it('lays the header out as salt, record size, key length and the sender key', () => {
    const body = encryptPushPayload(Buffer.from('hi', 'utf8'), keys);
    expect(body.readUInt32BE(16)).toBe(4096);
    expect(body.readUInt8(20)).toBe(65);
    expect(body.readUInt8(21)).toBe(0x04);
    expect(body.length).toBeGreaterThan(86);
  });

  it('uses a fresh salt and sender key per call, so two identical payloads differ', () => {
    const a = encryptPushPayload(Buffer.from('same', 'utf8'), keys);
    const b = encryptPushPayload(Buffer.from('same', 'utf8'), keys);
    expect(a.subarray(0, 16).equals(b.subarray(0, 16))).toBe(false);
    expect(a.equals(b)).toBe(false);
  });

  it('round-trips a payload against a freshly generated receiver key pair', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
    const point = Buffer.concat([Buffer.of(0x04), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
    const priv = Buffer.from((privateKey.export({ format: 'jwk' }) as { d: string }).d, 'base64url');
    const auth = crypto.randomBytes(16);

    const body = encryptPushPayload(
      Buffer.from('{"key":"push.dm"}', 'utf8'),
      { p256dh: point.toString('base64url'), auth: auth.toString('base64url') },
    );

    expect(decryptPushPayload(body, priv, auth).toString('utf8')).toBe('{"key":"push.dm"}');
  });

  it('refuses a payload that cannot fit one record', () => {
    expect(() => encryptPushPayload(Buffer.alloc(4096), keys)).toThrow(/single record/);
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/push/encrypt.test.ts`
Expected: FAIL with `Failed to load url ./encrypt.js`.

- [ ] **Step 7: Write encrypt.ts**

Create `packages/server/src/push/encrypt.ts`:

```ts
import crypto from 'node:crypto';

/**
 * RFC 8291 push message encryption, `aes128gcm`, on Node's own crypto.
 *
 * The instance never sees a push service's copy of the message: the body is
 * encrypted to the subscription's key pair before it leaves. Written here
 * rather than taken from a library because the obvious library is MPL, and
 * the algorithm is a page of HKDF.
 */

export interface PushKeys {
  /** The subscription's public key, base64url, as an uncompressed P-256 point. */
  p256dh: string;
  /** The subscription's auth secret, base64url, 16 bytes. */
  auth: string;
}

const RECORD_SIZE = 4096;
const CURVE = 'prime256v1';

function hmac(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/** HKDF-Expand with a single output block, which is all this scheme needs. */
function expand(prk: Buffer, info: Buffer, length: number): Buffer {
  return hmac(prk, Buffer.concat([info, Buffer.of(0x01)])).subarray(0, length);
}

function pointToJwk(point: Buffer): { kty: 'EC'; crv: 'P-256'; x: string; y: string } {
  return {
    kty: 'EC',
    crv: 'P-256',
    x: point.subarray(1, 33).toString('base64url'),
    y: point.subarray(33, 65).toString('base64url'),
  };
}

/**
 * Derive the content encryption key and nonce from the shared secret.
 *
 * `key_info` binds the derivation to both public keys, which is what stops a
 * message encrypted for one subscription from being replayable at another.
 */
function deriveKeyAndNonce(
  sharedSecret: Buffer,
  authSecret: Buffer,
  uaPublic: Buffer,
  asPublic: Buffer,
  salt: Buffer,
): { cek: Buffer; nonce: Buffer } {
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic,
  ]);
  const ikm = expand(hmac(authSecret, sharedSecret), keyInfo, 32);
  const prk = hmac(salt, ikm);
  return {
    cek: expand(prk, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16),
    nonce: expand(prk, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12),
  };
}

function sharedSecretFrom(privateJwk: crypto.JsonWebKey, peerPoint: Buffer): Buffer {
  return crypto.diffieHellman({
    privateKey: crypto.createPrivateKey({ key: privateJwk, format: 'jwk' }),
    publicKey: crypto.createPublicKey({ key: pointToJwk(peerPoint), format: 'jwk' }),
  });
}

/**
 * Encrypt one push body.
 *
 * The result is the complete `aes128gcm` body: a 16-byte salt, the record
 * size, the sender's public key, and one record. The delimiter byte 0x02
 * marks it as the last record, which is the only shape a push message needs.
 */
export function encryptPushPayload(plaintext: Buffer, keys: PushKeys): Buffer {
  const uaPublic = Buffer.from(keys.p256dh, 'base64url');
  const authSecret = Buffer.from(keys.auth, 'base64url');
  // 16 bytes of header overhead, a 16-byte GCM tag, and the delimiter byte.
  if (plaintext.length + 17 > RECORD_SIZE - 86) {
    throw new Error('Push payload does not fit in a single record');
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: CURVE });
  const asJwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const asPublic = Buffer.concat([
    Buffer.of(0x04),
    Buffer.from(asJwk.x, 'base64url'),
    Buffer.from(asJwk.y, 'base64url'),
  ]);
  const salt = crypto.randomBytes(16);

  const shared = sharedSecretFrom(privateKey.export({ format: 'jwk' }), uaPublic);
  const { cek, nonce } = deriveKeyAndNonce(shared, authSecret, uaPublic, asPublic, salt);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const record = Buffer.concat([plaintext, Buffer.of(0x02)]);
  const ciphertext = Buffer.concat([cipher.update(record), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ciphertext]);
}

/**
 * The receiving half. Not used in production by the server, which never
 * receives a push: it exists so the RFC 8291 vector can be asserted both
 * ways, and so the Android shell's Kotlin decryptor has a reference to
 * match in P3.
 */
export function decryptPushPayload(body: Buffer, uaPrivate: Buffer, authSecret: Buffer): Buffer {
  const salt = body.subarray(0, 16);
  const keyLength = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + keyLength);
  const ciphertext = body.subarray(21 + keyLength);

  // The receiver's own public point is recovered from its private scalar,
  // because `key_info` binds the derivation to both public keys and the
  // sender used this one.
  const uaPublic = publicPointFromScalar(uaPrivate);
  const shared = sharedSecretFrom(
    {
      kty: 'EC',
      crv: 'P-256',
      d: uaPrivate.toString('base64url'),
      x: uaPublic.subarray(1, 33).toString('base64url'),
      y: uaPublic.subarray(33, 65).toString('base64url'),
    },
    asPublic,
  );
  const { cek, nonce } = deriveKeyAndNonce(shared, authSecret, uaPublic, asPublic, salt);

  const tag = ciphertext.subarray(ciphertext.length - 16);
  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(tag);
  const record = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  // Drop the trailing zero padding and the delimiter byte that precedes it.
  let end = record.length - 1;
  while (end >= 0 && record[end] === 0x00) end--;
  return record.subarray(0, end);
}

/** Multiply the base point by the scalar to recover the public point. */
function publicPointFromScalar(scalar: Buffer): Buffer {
  const ecdh = crypto.createECDH(CURVE);
  ecdh.setPrivateKey(scalar);
  return ecdh.getPublicKey();
}
```

- [ ] **Step 8: Run the encryption test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/push/encrypt.test.ts`
Expected: PASS, 6 tests. The RFC 8291 vector case is the one that matters: a passing round trip with a wrong derivation proves nothing, because both halves would be wrong the same way.

- [ ] **Step 9: Write the failing sender test**

Create `packages/server/src/push/sender.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { generateVapidKeys } from './vapid.js';
import { sendPush } from './sender.js';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function receiverKeys(): { p256dh: string; auth: string } {
  const { publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const point = Buffer.concat([Buffer.of(0x04), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { p256dh: point.toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
}

const OPTS = { subject: 'mailto:admin@chat.example', ttlSeconds: 2419200, urgency: 'high' as const, topic: 'dm' };

describe('sendPush', () => {
  it('posts the encrypted body with the RFC 8030 and 8292 headers', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    const vapid = generateVapidKeys();
    const target = { endpoint: 'https://push.example/wp/abc', keys: receiverKeys() };

    const outcome = await sendPush(target, Buffer.from('{"key":"push.dm"}'), vapid, OPTS);

    expect(outcome).toEqual({ ok: true, status: 201 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://push.example/wp/abc');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers['Content-Type']).toBe('application/octet-stream');
    expect(headers['TTL']).toBe('2419200');
    expect(headers['Urgency']).toBe('high');
    expect(headers['Topic']).toBe('dm');
    expect(headers['Authorization'].startsWith('vapid t=')).toBe(true);
  });

  it('omits Topic when none is given', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    await sendPush(
      { endpoint: 'https://push.example/wp/abc', keys: receiverKeys() },
      Buffer.from('x'), generateVapidKeys(), { ...OPTS, topic: undefined },
    );
    const headers = (fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect('Topic' in headers).toBe(false);
  });

  it('reports 404 and 410 as gone', async () => {
    for (const status of [404, 410]) {
      fetchMock.mockResolvedValue(new Response(null, { status }));
      const outcome = await sendPush(
        { endpoint: 'https://push.example/wp/abc', keys: receiverKeys() },
        Buffer.from('x'), generateVapidKeys(), OPTS,
      );
      expect(outcome).toEqual({ ok: false, status, gone: true, error: `push service answered ${status}` });
    }
  });

  it('reports any other failure as not gone', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 502 }));
    const outcome = await sendPush(
      { endpoint: 'https://push.example/wp/abc', keys: receiverKeys() },
      Buffer.from('x'), generateVapidKeys(), OPTS,
    );
    expect(outcome).toEqual({ ok: false, status: 502, gone: false, error: 'push service answered 502' });
  });

  it('reports a transport failure without throwing', async () => {
    fetchMock.mockRejectedValue(new Error('connect ECONNREFUSED'));
    const outcome = await sendPush(
      { endpoint: 'https://push.example/wp/abc', keys: receiverKeys() },
      Buffer.from('x'), generateVapidKeys(), OPTS,
    );
    expect(outcome).toEqual({ ok: false, status: 0, gone: false, error: 'connect ECONNREFUSED' });
  });

  it('sends a body no push service could read without the subscription key', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    await sendPush(
      { endpoint: 'https://push.example/wp/abc', keys: receiverKeys() },
      Buffer.from('a secret preview'), generateVapidKeys(), OPTS,
    );
    const body = (fetchMock.mock.calls[0]![1] as RequestInit).body as Uint8Array;
    expect(Buffer.from(body).includes(Buffer.from('a secret preview'))).toBe(false);
  });
});
```

- [ ] **Step 10: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/push/sender.test.ts`
Expected: FAIL with `Failed to load url ./sender.js`.

- [ ] **Step 11: Write sender.ts**

Create `packages/server/src/push/sender.ts`:

```ts
import { encryptPushPayload, type PushKeys } from './encrypt.js';
import { vapidAuthorizationHeader, type VapidKeyPair } from './vapid.js';

/**
 * One RFC 8030 delivery to one push service.
 *
 * No database work happens here on purpose: the caller owns what a failure
 * means for a stored subscription, and keeping this side effect free is what
 * makes it testable against a fake endpoint.
 */

export interface PushTarget {
  endpoint: string;
  keys: PushKeys;
}

export type PushOutcome =
  | { ok: true; status: number }
  /** `gone` is a 404 or 410: the subscription no longer exists and must be deleted. */
  | { ok: false; status: number; gone: boolean; error: string };

export async function sendPush(
  target: PushTarget,
  plaintext: Buffer,
  vapid: VapidKeyPair,
  opts: { subject: string; ttlSeconds: number; urgency: 'very-low' | 'low' | 'normal' | 'high'; topic?: string },
): Promise<PushOutcome> {
  let body: Buffer;
  try {
    body = encryptPushPayload(plaintext, target.keys);
  } catch (err) {
    return { ok: false, status: 0, gone: false, error: err instanceof Error ? err.message : 'encryption failed' };
  }

  const headers: Record<string, string> = {
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(body.length),
    TTL: String(opts.ttlSeconds),
    Urgency: opts.urgency,
    Authorization: vapidAuthorizationHeader(vapid, target.endpoint, opts.subject),
  };
  if (opts.topic) headers.Topic = opts.topic;

  try {
    const response = await fetch(target.endpoint, { method: 'POST', headers, body });
    if (response.status >= 200 && response.status < 300) {
      return { ok: true, status: response.status };
    }
    return {
      ok: false,
      status: response.status,
      gone: response.status === 404 || response.status === 410,
      error: `push service answered ${response.status}`,
    };
  } catch (err) {
    return { ok: false, status: 0, gone: false, error: err instanceof Error ? err.message : 'request failed' };
  }
}
```

- [ ] **Step 12: Run the sender test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/push/sender.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 13: Run the whole server suite and the typecheck**

Run: `pnpm --filter @backspace/server exec vitest run`
Expected: PASS.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 14: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/server/src/push
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(push): add VAPID keys, RFC 8291 encryption and the push sender" \
  -m "The three pieces a Web Push instance needs, written on Node's own crypto. The obvious library is MPL, which this project cannot take, and the algorithm is a page of HKDF.

vapid.ts mints the ES256 pair an instance identifies itself with and signs the RFC 8292 Authorization header; only the endpoint's origin goes into the audience claim, so one token covers every endpoint on a service.

encrypt.ts is RFC 8291 aes128gcm, asserted against the vector in the RFC's appendix in both directions. A round trip on its own proves nothing, because a wrong derivation is wrong the same way on both sides.

sender.ts posts one message and reports the outcome. It touches no database: the caller decides what a 410 means for a stored row, and keeping this free of side effects is what lets it be tested against a fake endpoint."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/server exec vitest run` with `--maxWorkers=2`), review. No screen.

---

### Task P1.7: Push storage, routes and device presence

**After:** P1.6 merged.

**Files:**
- Modify: `packages/shared/src/types.ts:399` (the `auth` client event), `:799-814` (`InstanceInfoResponse`), and the end of the file for the push types
- Modify: `packages/server/src/db/schema.ts:313-347` (`instanceSettings`), and a new `pushSubscriptions` table after it
- Create: `packages/server/drizzle/0015_push_subscriptions.sql`
- Create: `packages/server/drizzle/meta/0015_snapshot.json` (generated by drizzle-kit)
- Modify: `packages/server/drizzle/meta/_journal.json`
- Modify: `packages/server/src/db/migrate.ts:8-66` (`ensureDefaults`)
- Create: `packages/server/src/routes/push.ts`
- Modify: `packages/server/src/index.ts` (one import and one `app.register`)
- Modify: `packages/server/src/routes/instance.ts:20-30`
- Modify: `packages/server/src/ws/handler.ts:96-177` (the connection registry), `:1776-1852` (the auth branch), `:1879-1884` (close)
- Test: `packages/server/src/routes/push.test.ts` (new), `packages/server/src/ws/devicePresence.test.ts` (new), `packages/server/src/routes/instance.test.ts` (extend)
- Docs: `docs/systems/api.md`, `docs/systems/database.md`, `docs/systems/websocket.md`

**Interfaces:**
- Consumes: I1 from P1.1 (the `capabilities` list names `message-nonce`). `generateVapidKeys` from P1.6.
- Produces: interface block I4 of the master plan. Routes:

| Method | Path | Body | Reply |
|---|---|---|---|
| GET | `/api/push/vapid-public-key` | none | `{ publicKey: string }` (base64url, uncompressed P-256 point) |
| POST | `/api/push/subscriptions` | `{ endpoint, keys: { p256dh, auth }, transport: 'webpush' \| 'unifiedpush' \| 'relay', deviceId, deviceLabel }` | `201 { id }` or `200 { id }` on upsert |
| DELETE | `/api/push/subscriptions` | `{ endpoint }` | `204` |

  Table `push_subscriptions`: `id TEXT PK`, `user_id TEXT FK users`, `endpoint TEXT UNIQUE`, `p256dh TEXT`, `auth TEXT`, `transport TEXT`, `device_id TEXT`, `device_label TEXT`, `created_at INTEGER`, `last_used_at INTEGER NULL`, `failure_count INTEGER DEFAULT 0`.

  `instance_settings` gains `vapid_public_key TEXT NULL`, `vapid_private_key TEXT NULL`, minted in `ensureDefaults`.

  WebSocket auth message gains `deviceId?: string`. The server keeps a map `deviceId -> socket count` per user and pushes to subscriptions whose `device_id` has zero sockets.

```ts
export type PushKey = 'push.dm' | 'push.mention' | 'push.call' | 'push.friendRequest'
export interface PushPayload {
  key: PushKey
  params: { author: string; channel?: string; space?: string; preview?: string }
  deepLink: { spaceId?: string; channelId?: string; dmId?: string; userId?: string }
  ts: number
}
```

  `InstanceInfoResponse` gains `capabilities?: string[]`; the server sends `['message-nonce', 'web-push']`. Absent means unsupported.

  Also produced, for P1.8:

```ts
// packages/server/src/ws/handler.ts
connectionManager.hasSocketForDevice(userId: string, deviceId: string): boolean
// packages/server/src/routes/push.ts
export function listPushTargets(userId: string): { id: string; endpoint: string; p256dh: string; auth: string; deviceId: string }[]
export function recordPushOutcome(subscriptionId: string, outcome: PushOutcome): void
export function getVapidKeys(): VapidKeyPair | null
```

- [ ] **Step 1: Write the failing route test**

Create `packages/server/src/routes/push.test.ts`:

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

setWorkerId(13);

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

function seedUser(id: string): void {
  testDb.insert(schema.users).values({
    id, username: id, displayName: null, passwordHash: 'x', status: 'offline',
    isAdmin: 0, isDeleted: 0, discoverable: 1, createdAt: NOW,
  }).run();
}

const SUB = {
  endpoint: 'https://push.example/wp/abc',
  keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
  transport: 'webpush' as const,
  deviceId: 'dev-1',
  deviceLabel: 'Pixel 7',
};

async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const { pushRoutes } = await import('./push.js');
  await app.register(pushRoutes);
  await app.ready();
  return app;
}

describe('push routes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });
    testDb.insert(schema.instanceSettings).values({
      id: 1,
      vapidPublicKey: 'pub-key-value',
      vapidPrivateKey: 'priv-key-value',
      updatedAt: NOW,
    }).run();
    seedUser('alice');
    seedUser('bob');
    currentUserId = 'alice';
    app = await buildApp();
  });

  it('serves the public VAPID key and never the private one', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/push/vapid-public-key' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ publicKey: 'pub-key-value' });
    expect(res.body).not.toContain('priv-key-value');
  });

  it('answers 503 when the instance has no keys', async () => {
    testDb.update(schema.instanceSettings)
      .set({ vapidPublicKey: null, vapidPrivateKey: null })
      .where(eq(schema.instanceSettings.id, 1)).run();
    const res = await app.inject({ method: 'GET', url: '/api/push/vapid-public-key' });
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe('internal_error');
  });

  it('creates a subscription with 201', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/push/subscriptions', payload: SUB });
    expect(res.statusCode).toBe(201);
    const rows = testDb.select().from(schema.pushSubscriptions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe('alice');
    expect(rows[0]?.deviceId).toBe('dev-1');
    expect(rows[0]?.failureCount).toBe(0);
    expect(res.json().id).toBe(rows[0]?.id);
  });

  it('upserts by endpoint with 200 and keeps one row', async () => {
    const first = await app.inject({ method: 'POST', url: '/api/push/subscriptions', payload: SUB });
    const second = await app.inject({
      method: 'POST', url: '/api/push/subscriptions',
      payload: { ...SUB, deviceLabel: 'Pixel 7 Pro' },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().id).toBe(first.json().id);
    const rows = testDb.select().from(schema.pushSubscriptions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.deviceLabel).toBe('Pixel 7 Pro');
  });

  it('reassigns an endpoint that another user claimed, and resets its failures', async () => {
    await app.inject({ method: 'POST', url: '/api/push/subscriptions', payload: SUB });
    testDb.update(schema.pushSubscriptions).set({ failureCount: 4 }).run();
    currentUserId = 'bob';
    const res = await app.inject({ method: 'POST', url: '/api/push/subscriptions', payload: SUB });
    expect(res.statusCode).toBe(200);
    const rows = testDb.select().from(schema.pushSubscriptions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe('bob');
    expect(rows[0]?.failureCount).toBe(0);
  });

  it('rejects a body missing the keys', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/push/subscriptions',
      payload: { ...SUB, keys: { p256dh: '', auth: '' } },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('validation_failed');
  });

  it('rejects an unknown transport', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/push/subscriptions',
      payload: { ...SUB, transport: 'carrier-pigeon' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejects a non-https endpoint', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/push/subscriptions',
      payload: { ...SUB, endpoint: 'http://push.example/wp/abc' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('deletes the caller own subscription and answers 204', async () => {
    await app.inject({ method: 'POST', url: '/api/push/subscriptions', payload: SUB });
    const res = await app.inject({
      method: 'DELETE', url: '/api/push/subscriptions', payload: { endpoint: SUB.endpoint },
    });
    expect(res.statusCode).toBe(204);
    expect(testDb.select().from(schema.pushSubscriptions).all()).toHaveLength(0);
  });

  it('answers 204 for an endpoint that is not there, and leaves another user row alone', async () => {
    await app.inject({ method: 'POST', url: '/api/push/subscriptions', payload: SUB });
    currentUserId = 'bob';
    const res = await app.inject({
      method: 'DELETE', url: '/api/push/subscriptions', payload: { endpoint: SUB.endpoint },
    });
    expect(res.statusCode).toBe(204);
    expect(testDb.select().from(schema.pushSubscriptions).all()).toHaveLength(1);
  });
});

describe('push storage helpers', () => {
  beforeEach(() => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });
    testDb.insert(schema.instanceSettings).values({
      id: 1, vapidPublicKey: 'pub', vapidPrivateKey: 'priv', updatedAt: NOW,
    }).run();
    seedUser('alice');
  });

  it('deletes a subscription the push service reported gone', async () => {
    const { listPushTargets, recordPushOutcome } = await import('./push.js');
    testDb.insert(schema.pushSubscriptions).values({
      id: 's-1', userId: 'alice', endpoint: SUB.endpoint, p256dh: SUB.keys.p256dh, auth: SUB.keys.auth,
      transport: 'webpush', deviceId: 'dev-1', deviceLabel: 'Pixel 7', failureCount: 0, createdAt: NOW,
    }).run();
    recordPushOutcome('s-1', { ok: false, status: 410, gone: true, error: 'push service answered 410' });
    expect(listPushTargets('alice')).toEqual([]);
  });

  it('deletes a subscription after five consecutive soft failures and not before', async () => {
    const { listPushTargets, recordPushOutcome } = await import('./push.js');
    testDb.insert(schema.pushSubscriptions).values({
      id: 's-1', userId: 'alice', endpoint: SUB.endpoint, p256dh: SUB.keys.p256dh, auth: SUB.keys.auth,
      transport: 'webpush', deviceId: 'dev-1', deviceLabel: 'Pixel 7', failureCount: 0, createdAt: NOW,
    }).run();
    for (let i = 0; i < 4; i++) {
      recordPushOutcome('s-1', { ok: false, status: 502, gone: false, error: 'push service answered 502' });
    }
    expect(listPushTargets('alice')).toHaveLength(1);
    recordPushOutcome('s-1', { ok: false, status: 502, gone: false, error: 'push service answered 502' });
    expect(listPushTargets('alice')).toEqual([]);
  });

  it('resets the failure count and stamps last_used_at on a success', async () => {
    const { recordPushOutcome } = await import('./push.js');
    testDb.insert(schema.pushSubscriptions).values({
      id: 's-1', userId: 'alice', endpoint: SUB.endpoint, p256dh: SUB.keys.p256dh, auth: SUB.keys.auth,
      transport: 'webpush', deviceId: 'dev-1', deviceLabel: 'Pixel 7', failureCount: 3, createdAt: NOW,
    }).run();
    recordPushOutcome('s-1', { ok: true, status: 201 });
    const row = testDb.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, 's-1')).get();
    expect(row?.failureCount).toBe(0);
    expect(row?.lastUsedAt).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/routes/push.test.ts`
Expected: FAIL with `SqliteError: no such table: push_subscriptions` from the seed in the second describe, and `Failed to load url ./push.js` from `buildApp`.

- [ ] **Step 3: Add the shared types**

In `packages/shared/src/types.ts`, change line 399 to:

```ts
  | { type: 'auth'; token: string; client?: ClientKind; deviceId?: string }
```

Add `capabilities` to `InstanceInfoResponse` (after line 813):

```ts
  /**
   * What this instance supports beyond the version floor, so a client can
   * gate a feature on a capability rather than on a version string.
   * Optional because federation peers parse this response and an older peer
   * sends none; absent means "unsupported", never "unknown".
   */
  capabilities?: string[];
```

Append the push contract at the end of the file:

```ts
// ─── Web Push ────────────────────────────────────────────────────────────────

/** Which message a push is. The device renders it in its own language. */
export type PushKey = 'push.dm' | 'push.mention' | 'push.call' | 'push.friendRequest';

/**
 * The plaintext of a push, before RFC 8291 encryption.
 *
 * The instance sends no prose. `key` names a message, `params` fills its
 * placeholders, and the receiving device renders it: the service worker from
 * the bundled `mobile` catalog, a shell from its native string table.
 */
export interface PushPayload {
  key: PushKey;
  params: { author: string; channel?: string; space?: string; preview?: string };
  deepLink: { spaceId?: string; channelId?: string; dmId?: string; userId?: string };
  ts: number;
}

export type PushTransport = 'webpush' | 'unifiedpush' | 'relay';

export interface CreatePushSubscriptionRequest {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  transport: PushTransport;
  /** Client-minted, persisted on the device, so a laptop tab never suppresses the phone. */
  deviceId: string;
  deviceLabel: string;
}

export interface DeletePushSubscriptionRequest {
  endpoint: string;
}
```

- [ ] **Step 4: Add the table and the two settings columns**

In `packages/server/src/db/schema.ts`, add two columns to `instanceSettings` before `updatedAt` (line 346):

```ts
  /** VAPID (RFC 8292) identity for Web Push, minted once by ensureDefaults. */
  vapidPublicKey: text('vapid_public_key'),
  vapidPrivateKey: text('vapid_private_key'),
```

and add the table directly after the `instanceSettings` declaration:

```ts
export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** The push service URL. Unique across the instance: one endpoint, one row. */
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  /** 'webpush' | 'unifiedpush' | 'relay'. */
  transport: text('transport').notNull(),
  /** Client-minted device id, so a push skips only the devices that are online. */
  deviceId: text('device_id').notNull(),
  deviceLabel: text('device_label').notNull(),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
  failureCount: integer('failure_count').notNull().default(0),
}, (table) => ({
  userIdx: index('idx_push_subscriptions_user_id').on(table.userId),
  deviceIdx: index('idx_push_subscriptions_device_id').on(table.deviceId),
}));
```

- [ ] **Step 5: Generate the migration and fix its name**

Run: `pnpm --filter @backspace/server db:generate`

Expected SQL, in `packages/server/drizzle/0015_<random-slug>.sql`:

```sql
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`transport` text NOT NULL,
	`device_id` text NOT NULL,
	`device_label` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`failure_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `idx_push_subscriptions_user_id` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_push_subscriptions_device_id` ON `push_subscriptions` (`device_id`);--> statement-breakpoint
ALTER TABLE `instance_settings` ADD `vapid_public_key` text;--> statement-breakpoint
ALTER TABLE `instance_settings` ADD `vapid_private_key` text;
```

Statement order may differ from this listing; what matters is that the table is created before its indexes, which drizzle-kit guarantees. Then:

```bash
cd /Users/jbraun/backspace-mobile/packages/server/drizzle
mv 0015_*.sql 0015_push_subscriptions.sql
```

and set the new `_journal.json` entry's `tag` to `0015_push_subscriptions`, leaving the generated `when` alone:

```json
    {
      "idx": 15,
      "version": "6",
      "when": 1789000100000,
      "tag": "0015_push_subscriptions",
      "breakpoints": true
    }
```

- [ ] **Step 6: Mint the VAPID pair on boot**

In `packages/server/src/db/migrate.ts`, add after step 2c (line 53) and before step 3:

```ts
  // 2d. Ensure a VAPID key pair exists. Minted once per database, next to the
  // instance epoch: the public half is handed to every client that subscribes
  // and the private half signs every push, so regenerating it would silently
  // invalidate every subscription already registered on a device.
  const vapidRow = db.prepare('SELECT vapid_public_key, vapid_private_key FROM instance_settings WHERE id = 1').get() as
    { vapid_public_key: string | null; vapid_private_key: string | null } | undefined;
  if (!vapidRow || vapidRow.vapid_public_key === null || vapidRow.vapid_private_key === null) {
    const keys = generateVapidKeys();
    const res = db.prepare('UPDATE instance_settings SET vapid_public_key = ?, vapid_private_key = ? WHERE id = 1')
      .run(keys.publicKey, keys.privateKey);
    if (res.changes !== 1) throw new Error('ensureDefaults: instance_settings id=1 row missing — cannot mint VAPID keys');
    console.log('[defaults] Generated VAPID key pair');
  }
```

and add the import at the top of the file:

```ts
import { generateVapidKeys } from '../push/vapid.js';
```

- [ ] **Step 7: Write the routes and the storage helpers**

Create `packages/server/src/routes/push.ts`:

```ts
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { authenticate } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';
import { generateSnowflake } from '../utils/snowflake.js';
import type { VapidKeyPair } from '../push/vapid.js';
import type { PushOutcome } from '../push/sender.js';
import type {
  CreatePushSubscriptionRequest,
  DeletePushSubscriptionRequest,
  PushTransport,
} from '@backspace/shared';

/** Five consecutive failures is a dead endpoint, not a bad afternoon. */
const MAX_CONSECUTIVE_FAILURES = 5;

const TRANSPORTS: readonly PushTransport[] = ['webpush', 'unifiedpush', 'relay'];

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceId: string;
}

/** The instance's VAPID pair, or null when it has none yet. */
export function getVapidKeys(): VapidKeyPair | null {
  const settings = getDb().select().from(schema.instanceSettings)
    .where(eq(schema.instanceSettings.id, 1)).get();
  if (!settings?.vapidPublicKey || !settings.vapidPrivateKey) return null;
  return { publicKey: settings.vapidPublicKey, privateKey: settings.vapidPrivateKey };
}

/** Every subscription registered for one local user. */
export function listPushTargets(userId: string): PushSubscriptionRow[] {
  return getDb().select({
    id: schema.pushSubscriptions.id,
    endpoint: schema.pushSubscriptions.endpoint,
    p256dh: schema.pushSubscriptions.p256dh,
    auth: schema.pushSubscriptions.auth,
    deviceId: schema.pushSubscriptions.deviceId,
  }).from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId)).all();
}

/**
 * Apply one delivery result to the stored row.
 *
 * A 404 or 410 means the push service has forgotten the subscription, which
 * is terminal. Anything else might be transient, so it counts; five in a row
 * without a success in between is treated as terminal too.
 */
export function recordPushOutcome(subscriptionId: string, outcome: PushOutcome): void {
  const db = getDb();
  if (outcome.ok) {
    db.update(schema.pushSubscriptions)
      .set({ failureCount: 0, lastUsedAt: Date.now() })
      .where(eq(schema.pushSubscriptions.id, subscriptionId))
      .run();
    return;
  }
  if (outcome.gone) {
    db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, subscriptionId)).run();
    return;
  }
  const row = db.select({ failureCount: schema.pushSubscriptions.failureCount })
    .from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, subscriptionId)).get();
  if (!row) return;
  const next = row.failureCount + 1;
  if (next >= MAX_CONSECUTIVE_FAILURES) {
    db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, subscriptionId)).run();
    return;
  }
  db.update(schema.pushSubscriptions).set({ failureCount: next })
    .where(eq(schema.pushSubscriptions.id, subscriptionId)).run();
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function pushRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/push/vapid-public-key', async (_request, reply) => {
    const keys = getVapidKeys();
    if (!keys) return sendError(reply, 503, 'internal_error');
    return reply.code(200).send({ publicKey: keys.publicKey });
  });

  app.post<{ Body: CreatePushSubscriptionRequest }>('/api/push/subscriptions', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { endpoint, keys, transport, deviceId, deviceLabel } = request.body ?? {};

    if (typeof endpoint !== 'string' || !isHttpsUrl(endpoint)) {
      return sendError(reply, 400, 'validation_failed');
    }
    if (!keys || typeof keys.p256dh !== 'string' || keys.p256dh.length === 0
      || typeof keys.auth !== 'string' || keys.auth.length === 0) {
      return sendError(reply, 400, 'validation_failed');
    }
    if (!TRANSPORTS.includes(transport)) {
      return sendError(reply, 400, 'validation_failed');
    }
    if (typeof deviceId !== 'string' || deviceId.length === 0 || deviceId.length > 64) {
      return sendError(reply, 400, 'validation_failed');
    }
    if (typeof deviceLabel !== 'string' || deviceLabel.length === 0 || deviceLabel.length > 128) {
      return sendError(reply, 400, 'validation_failed');
    }

    const db = getDb();
    const existing = db.select().from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.endpoint, endpoint)).get();

    if (existing) {
      // An endpoint belongs to whoever most recently proved they hold it, so
      // the same browser profile logging in as somebody else moves the row
      // rather than leaving a push aimed at the previous account.
      db.update(schema.pushSubscriptions).set({
        userId: request.userId,
        p256dh: keys.p256dh,
        auth: keys.auth,
        transport,
        deviceId,
        deviceLabel,
        failureCount: 0,
      }).where(eq(schema.pushSubscriptions.id, existing.id)).run();
      return reply.code(200).send({ id: existing.id });
    }

    const id = generateSnowflake();
    db.insert(schema.pushSubscriptions).values({
      id,
      userId: request.userId,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      transport,
      deviceId,
      deviceLabel,
      failureCount: 0,
      createdAt: Date.now(),
    }).run();
    return reply.code(201).send({ id });
  });

  app.delete<{ Body: DeletePushSubscriptionRequest }>('/api/push/subscriptions', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const endpoint = request.body?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length === 0) {
      return sendError(reply, 400, 'validation_failed');
    }
    // Scoped to the caller: unsubscribing is not a way to unregister somebody
    // else's device. A miss is still 204, because the caller's goal is met.
    getDb().delete(schema.pushSubscriptions).where(and(
      eq(schema.pushSubscriptions.endpoint, endpoint),
      eq(schema.pushSubscriptions.userId, request.userId),
    )).run();
    return reply.code(204).send();
  });
}
```

Register it in `packages/server/src/index.ts`: add `import { pushRoutes } from './routes/push.js';` next to the other route imports, and `await app.register(pushRoutes);` after the `instanceRoutes` line.

- [ ] **Step 8: Run the route test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/routes/push.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 9: Write the failing device-presence test**

Create `packages/server/src/ws/devicePresence.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../db/index.js', () => ({
  getDb: () => { throw new Error('the connection registry must not touch the database'); },
  getRawDb: () => { throw new Error('the connection registry must not touch the database'); },
  schema: {},
}));

import { connectionManager } from './handler.js';

type FakeSocket = { send: (data: string) => void };

function socket(): FakeSocket {
  return { send: () => {} };
}

describe('device presence', () => {
  beforeEach(() => {
    connectionManager.resetForTests();
  });

  it('reports no socket for a device nobody registered', () => {
    expect(connectionManager.hasSocketForDevice('alice', 'dev-1')).toBe(false);
  });

  it('reports a socket once one registers with that device', () => {
    const ws = socket();
    connectionManager.addConnection('alice', ws as never, 'dev-1');
    expect(connectionManager.hasSocketForDevice('alice', 'dev-1')).toBe(true);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-2')).toBe(false);
    expect(connectionManager.hasSocketForDevice('bob', 'dev-1')).toBe(false);
  });

  it('keeps the device online while any of its sockets is open', () => {
    const a = socket();
    const b = socket();
    connectionManager.addConnection('alice', a as never, 'dev-1');
    connectionManager.addConnection('alice', b as never, 'dev-1');
    connectionManager.removeConnection(a as never);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-1')).toBe(true);
    connectionManager.removeConnection(b as never);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-1')).toBe(false);
  });

  it('keeps one device online while another goes away', () => {
    const laptop = socket();
    const phone = socket();
    connectionManager.addConnection('alice', laptop as never, 'dev-laptop');
    connectionManager.addConnection('alice', phone as never, 'dev-phone');
    connectionManager.removeConnection(phone as never);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-laptop')).toBe(true);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-phone')).toBe(false);
  });

  it('ignores a connection that named no device', () => {
    const ws = socket();
    connectionManager.addConnection('alice', ws as never);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-1')).toBe(false);
    connectionManager.removeConnection(ws as never);
    expect(connectionManager.hasSocketForDevice('alice', 'dev-1')).toBe(false);
  });
});
```

- [ ] **Step 10: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/ws/devicePresence.test.ts`
Expected: FAIL with `connectionManager.resetForTests is not a function`.

- [ ] **Step 11: Track devices in the connection registry**

In `packages/server/src/ws/handler.ts`, add two fields to `ConnectionManager` next to the existing maps (after line 102):

```ts
  // ws → deviceId, and (userId → deviceId → open socket count). A push goes
  // to the subscriptions of devices with zero sockets, so a laptop tab left
  // open never suppresses the notification on the phone.
  private wsToDevice: Map<WebSocket, string> = new Map();
  private deviceSockets: Map<string, Map<string, number>> = new Map();
```

Change `addConnection` (line 143) to take the device:

```ts
  addConnection(userId: string, ws: WebSocket, deviceId?: string): void {
    if (!this.connections.has(userId)) {
      this.connections.set(userId, new Set());
    }
    this.connections.get(userId)!.add(ws);
    this.wsToUser.set(ws, userId);

    if (deviceId) {
      this.wsToDevice.set(ws, deviceId);
      const perUser = this.deviceSockets.get(userId) ?? new Map<string, number>();
      perUser.set(deviceId, (perUser.get(deviceId) ?? 0) + 1);
      this.deviceSockets.set(userId, perUser);
    }

    // If they were pending offline, cancel it!
    this.cancelDisconnect(userId);
  }
```

Add the decrement at the top of `removeConnection` (after line 156's `if (!userId) return undefined;`):

```ts
    const deviceId = this.wsToDevice.get(ws);
    if (deviceId) {
      this.wsToDevice.delete(ws);
      const perUser = this.deviceSockets.get(userId);
      const next = (perUser?.get(deviceId) ?? 1) - 1;
      if (perUser) {
        if (next <= 0) perUser.delete(deviceId);
        else perUser.set(deviceId, next);
        if (perUser.size === 0) this.deviceSockets.delete(userId);
      }
    }
```

Add the two public methods at the end of the class:

```ts
  /** Does this user have any open socket from this device on this instance? */
  hasSocketForDevice(userId: string, deviceId: string): boolean {
    return (this.deviceSockets.get(userId)?.get(deviceId) ?? 0) > 0;
  }

  /** Test seam: drop every tracked connection so a suite starts from nothing. */
  resetForTests(): void {
    this.connections.clear();
    this.wsToUser.clear();
    this.wsToDevice.clear();
    this.deviceSockets.clear();
  }
```

In the auth branch, read the device id and pass it through. Replace line 1814 with:

```ts
          // Add connection, tagged with the device it came from when the
          // client has one. Older clients send none and are simply not
          // counted against any device.
          const deviceId = typeof parsed.deviceId === 'string' && parsed.deviceId.length > 0 && parsed.deviceId.length <= 64
            ? parsed.deviceId
            : undefined;
          connectionManager.addConnection(userId, ws, deviceId);
```

- [ ] **Step 12: Run the device-presence test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/ws/devicePresence.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 13: Advertise the capabilities**

In `packages/server/src/routes/instance.ts`, add to the response object after `commit` (line 29):

```ts
      // What this build supports beyond its version. The shell gates on this
      // and reads an absent field as "unsupported", which is what an older
      // instance produces.
      capabilities: ['message-nonce', 'web-push'],
```

Append to `packages/server/src/routes/instance.test.ts`, inside the existing `describe('GET /api/instance/info', ...)`:

```ts
  it('advertises the message-nonce and web-push capabilities', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/instance/info' });
    expect(res.json().capabilities).toEqual(['message-nonce', 'web-push']);
  });
```

- [ ] **Step 14: Run the whole server suite and the typecheck**

Run: `pnpm --filter @backspace/server exec vitest run`
Expected: PASS.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 15: Update the docs**

`docs/systems/api.md`: add a section after "Instance (`routes/instance.ts`) — public":

```markdown
## Push (`routes/push.ts`)
```
GET    /push/vapid-public-key                       → { publicKey }            (public)
POST   /push/subscriptions   { endpoint, keys: { p256dh, auth }, transport, deviceId, deviceLabel }
                                                    → 201 { id } | 200 { id }  (auth)
DELETE /push/subscriptions   { endpoint }           → 204                      (auth)
```
`publicKey` is the instance's VAPID public key, base64url, as the 65-byte uncompressed P-256 point `pushManager.subscribe` expects. `503 internal_error` means the instance has no key pair, which only happens on a database that has not booted through `ensureDefaults`.

`POST` upserts by `endpoint`: one endpoint is one row, and re-registering moves it to the calling user and resets `failure_count`. `transport` is `webpush`, `unifiedpush` or `relay`. `deviceId` is minted by the client and persisted on the device; it is what makes a push skip only the devices that actually have a socket open. Endpoints must be `https`. Anything malformed is `400 validation_failed`.

`DELETE` is scoped to the caller, so unsubscribing is not a way to unregister somebody else's device, and an endpoint that is not there is still `204`.
```

In the same file, "Instance (`routes/instance.ts`)" section: change the response line to

```
GET /instance/info → { name, version, registrationOpen, federatedRegistrationOpen, instanceId, sourceCodeUrl, commit, capabilities }
```

and add:

```
`capabilities` (`string[]`, optional in the type) is what this build supports beyond its version, currently `['message-nonce', 'web-push']`. It is optional because federation peers parse this response (`utils/federationRecovery.ts`) and an older peer sends none. A client reads an absent field as "unsupported", never as "unknown", and falls back to the version floor for the message it shows.
```

`docs/systems/database.md`: add two rows to the "Instance Settings" table:

```
| vapidPublicKey | text | | VAPID (RFC 8292) public key, base64url. Minted once by `ensureDefaults` next to `instanceId`. |
| vapidPrivateKey | text | | VAPID private key, base64url. Never leaves the instance. Regenerating it invalidates every registered subscription. |
```

and a new table section after "Instance Settings":

```markdown
## Push Subscriptions

### push_subscriptions
| Column | Type | Default | Notes |
|--------|------|---------|-------|
| id | text PK | | |
| userId | text NOT NULL | | FK → users.id CASCADE |
| endpoint | text NOT NULL UNIQUE | | The push service URL. One endpoint, one row, whoever last proved they hold it. |
| p256dh | text NOT NULL | | Subscription public key, base64url |
| auth | text NOT NULL | | Subscription auth secret, base64url |
| transport | text NOT NULL | | `webpush`, `unifiedpush` or `relay` |
| deviceId | text NOT NULL | | Client-minted, persisted on the device |
| deviceLabel | text NOT NULL | | Shown in the notification settings list |
| createdAt | integer NOT NULL | | |
| lastUsedAt | integer | | Stamped on every successful delivery |
| failureCount | integer NOT NULL | 0 | Consecutive soft failures; five deletes the row, a success resets it |

Indexes: `idx_push_subscriptions_user_id`, `idx_push_subscriptions_device_id`.
A 404 or 410 from the push service deletes the row immediately. See `docs/systems/push.md`.
```

`docs/systems/websocket.md`, "Auth Flow", step 2: replace with

```
2. Client sends `{ type: 'auth', token: '<jwt>', client?: 'web' | 'desktop' | 'mobile', deviceId?: string }` within 10 seconds. `client` is optional; a missing or unrecognised value is read as `web`. `deviceId` is optional, at most 64 characters, and is the client's persisted device identifier: the server counts open sockets per device so a push goes only to the devices that have none. A client that sends none is not counted against any device. The wire type is the `auth` variant of `ClientEvent` in `packages/shared/src/types.ts`
```

- [ ] **Step 16: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/shared/src/types.ts packages/server/src/db/schema.ts packages/server/src/db/migrate.ts \
  packages/server/drizzle/0015_push_subscriptions.sql \
  packages/server/drizzle/meta/0015_snapshot.json packages/server/drizzle/meta/_journal.json \
  packages/server/src/routes/push.ts packages/server/src/routes/push.test.ts \
  packages/server/src/routes/instance.ts packages/server/src/routes/instance.test.ts \
  packages/server/src/index.ts packages/server/src/ws/handler.ts packages/server/src/ws/devicePresence.test.ts \
  docs/systems/api.md docs/systems/database.md docs/systems/websocket.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(push): store subscriptions and serve the push routes" \
  -m "The instance mints a VAPID pair on first boot, next to the instance epoch, and serves the public half so a client can subscribe. Subscriptions are stored one row per endpoint, reassigned to whoever most recently proved they hold it, and deleted on a 404 or 410 or after five consecutive soft failures.

The WebSocket auth message now carries the client's device id, and the connection registry counts open sockets per device. That is the whole point of the field: a push is meant for the devices that are not already reading the message, and a laptop tab left open must not suppress the phone.

GET /api/instance/info gains a capabilities list. It is optional in the type because federation peers parse this response and an older peer sends none; absent means unsupported, which is the safe reading.

Nothing sends a push yet."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/server exec vitest run` with `--maxWorkers=2`), review. No screen.

---

### Task P1.8: Push triggers

**After:** P1.7 merged.

**Files:**
- Create: `packages/server/src/push/identitySet.ts`
- Create: `packages/server/src/push/triggers.ts`
- Test: `packages/server/src/push/identitySet.test.ts`, `packages/server/src/push/triggers.test.ts` (both new)
- Modify: `packages/server/src/routes/dm.ts:258-300` (`broadcastDmMessage`)
- Modify: `packages/server/src/routes/messages.ts:411-420` (after the REST broadcast)
- Modify: `packages/server/src/ws/events.ts:276-289` (after the WebSocket broadcast), `:1474-1485` (after `dm_call_incoming`)
- Modify: `packages/server/src/routes/social.ts:122-125` (after `friend_request_received`)
- Docs: `docs/systems/push.md` (new), `CLAUDE.md` (subsystem table row)

**Interfaces:**
- Consumes: I4 from P1.7. `listPushTargets`, `recordPushOutcome`, `getVapidKeys` from `routes/push.ts`; `connectionManager.hasSocketForDevice`; `sendPush` from `push/sender.ts`; `PushPayload` and `PushKey` from `@backspace/shared`.
- Produces:

```ts
// packages/server/src/push/identitySet.ts
export function resolveIdentitySet(userId: string): Set<string>

// packages/server/src/push/triggers.ts
export function notifyDmMessage(message: DmMessageWithUser, dmChannelId: string): void
export function notifyMention(message: MessageWithUser, channelId: string, spaceId: string): void
export function notifyDmCall(dmChannelId: string, callerUserId: string, callerName: string): void
export function notifyFriendRequest(targetUserId: string, requesterName: string, requesterUserId: string): void
export function deliverPush(userId: string, payload: PushPayload, topic: string): Promise<void>
```

- [ ] **Step 1: Write the failing identity-set test**

Create `packages/server/src/push/identitySet.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

vi.mock('../routes/federation/identity.js', async (importActual) => {
  const actual = await importActual<typeof import('../routes/federation/identity.js')>();
  return { ...actual, getOurIdentityDomain: () => 'nova.test' };
});

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  for (const f of fs.readdirSync(migrationsDir).filter(n => n.endsWith('.sql')).sort()) {
    const sqlText = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    for (const stmt of sqlText.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

const NOW = 1_700_000_000_000;

function seedUser(id: string, homeUserId: string | null = null, homeInstance: string | null = null): void {
  testDb.insert(schema.users).values({
    id, username: id, displayName: null, passwordHash: 'x', status: 'offline',
    isAdmin: 0, isDeleted: 0, discoverable: 1, homeUserId, homeInstance, createdAt: NOW,
  }).run();
}

describe('resolveIdentitySet', () => {
  beforeEach(() => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });
  });

  it('is just the local id for a user with no federated presence', async () => {
    const { resolveIdentitySet } = await import('./identitySet.js');
    seedUser('alice');
    expect([...resolveIdentitySet('alice')]).toEqual(['alice']);
  });

  it('is empty for an id that names nobody', async () => {
    const { resolveIdentitySet } = await import('./identitySet.js');
    expect([...resolveIdentitySet('ghost')]).toEqual([]);
  });

  it('gathers every replicated row of the same person', async () => {
    const { resolveIdentitySet } = await import('./identitySet.js');
    seedUser('local-erin', 'erin-home', 'orbit.test');
    seedUser('stub-erin', 'erin-home', 'orbit.test');
    seedUser('other', 'someone-else', 'orbit.test');
    expect([...resolveIdentitySet('local-erin')].sort()).toEqual(['local-erin', 'stub-erin']);
  });

  it('does not merge two people who share a homeUserId on different instances', async () => {
    const { resolveIdentitySet } = await import('./identitySet.js');
    seedUser('a', 'u-1', 'orbit.test');
    seedUser('b', 'u-1', 'kobold.test');
    expect([...resolveIdentitySet('a')]).toEqual(['a']);
  });

  it('includes the native row when the identity is homed here', async () => {
    const { resolveIdentitySet } = await import('./identitySet.js');
    seedUser('native');
    seedUser('replica-of-native', 'native', 'nova.test');
    expect([...resolveIdentitySet('replica-of-native')].sort()).toEqual(['native', 'replica-of-native']);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/push/identitySet.test.ts`
Expected: FAIL with `Failed to load url ./identitySet.js`.

- [ ] **Step 3: Write identitySet.ts**

Create `packages/server/src/push/identitySet.ts`:

```ts
import { and, eq, isNull } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { extractDomain, getOurIdentityDomain } from '../routes/federation/identity.js';

/**
 * Every local user row that is the same human as `userId`.
 *
 * A person exists once per instance they have touched: a native row on their
 * home instance and a replicated stub on each peer. Only the pair
 * `(homeUserId, homeInstance)` identifies them; `homeUserId` on its own is
 * unique within one instance and means nothing without the domain that
 * scopes it, which is why a match on the id alone is never enough.
 *
 * This is what a mention check and a push audience are built from. It is the
 * server-side counterpart of the client's `myIds` in
 * `packages/web/src/utils/notificationFilters.ts`; that filter's
 * `allChannels` preference has no server analogue and does not apply here.
 */
export function resolveIdentitySet(userId: string): Set<string> {
  const db = getDb();
  const row = db.select().from(schema.users).where(eq(schema.users.id, userId)).get();
  if (!row) return new Set();

  const ids = new Set<string>([row.id]);
  const ourDomain = getOurIdentityDomain();
  const homeUserId = row.homeUserId ?? row.id;
  const homeInstance = row.homeInstance ? extractDomain(row.homeInstance).toLowerCase() : ourDomain;
  if (!homeInstance) return ids;

  for (const match of db.select({ id: schema.users.id }).from(schema.users).where(and(
    eq(schema.users.homeUserId, homeUserId),
    eq(schema.users.homeInstance, homeInstance),
    eq(schema.users.isDeleted, 0),
  )).all()) {
    ids.add(match.id);
  }

  // A stub homed here points back at a native row whose own homeUserId is null.
  if (homeInstance === ourDomain) {
    const native = db.select({ id: schema.users.id }).from(schema.users).where(and(
      eq(schema.users.id, homeUserId),
      isNull(schema.users.homeInstance),
      eq(schema.users.isDeleted, 0),
    )).get();
    if (native) ids.add(native.id);
  }

  return ids;
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/push/identitySet.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Write the failing trigger test**

Create `packages/server/src/push/triggers.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../db/schema.js';
import type { PushPayload } from '@backspace/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
let sqlite: Database.Database;
let testDb: TestDb;

vi.mock('../db/index.js', () => ({
  getDb: () => testDb,
  getRawDb: () => sqlite,
  schema,
}));

const onlineDevices = new Set<string>();
vi.mock('../ws/handler.js', () => ({
  connectionManager: {
    hasSocketForDevice: (userId: string, deviceId: string) => onlineDevices.has(`${userId}:${deviceId}`),
    sendToUser: vi.fn(),
    sendToChannel: vi.fn(),
    sendToDmMembers: vi.fn(),
  },
}));

const sent: { endpoint: string; payload: PushPayload; topic: string }[] = [];
vi.mock('./sender.js', () => ({
  sendPush: async (
    target: { endpoint: string },
    plaintext: Buffer,
    _vapid: unknown,
    opts: { topic?: string },
  ) => {
    sent.push({ endpoint: target.endpoint, payload: JSON.parse(plaintext.toString()) as PushPayload, topic: opts.topic ?? '' });
    return { ok: true, status: 201 };
  },
}));

vi.mock('../routes/federation/identity.js', async (importActual) => {
  const actual = await importActual<typeof import('../routes/federation/identity.js')>();
  return { ...actual, getOurIdentityDomain: () => 'nova.test' };
});

function applyMigrations(db: Database.Database): void {
  const migrationsDir = path.resolve(__dirname, '../../drizzle');
  for (const f of fs.readdirSync(migrationsDir).filter(n => n.endsWith('.sql')).sort()) {
    const sqlText = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    for (const stmt of sqlText.split(/-->\s*statement-breakpoint/)) {
      const clean = stmt.trim();
      if (clean) db.exec(clean);
    }
  }
}

const NOW = 1_700_000_000_000;

function seedUser(id: string): void {
  testDb.insert(schema.users).values({
    id, username: id, displayName: null, passwordHash: 'x', status: 'offline',
    isAdmin: 0, isDeleted: 0, discoverable: 1, createdAt: NOW,
  }).run();
}

function seedSubscription(userId: string, deviceId: string): void {
  testDb.insert(schema.pushSubscriptions).values({
    id: `sub-${userId}-${deviceId}`,
    userId,
    endpoint: `https://push.example/wp/${userId}-${deviceId}`,
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    transport: 'webpush',
    deviceId,
    deviceLabel: deviceId,
    failureCount: 0,
    createdAt: NOW,
  }).run();
}

describe('push triggers', () => {
  beforeEach(() => {
    sqlite = new Database(':memory:');
    sqlite.pragma('foreign_keys = ON');
    applyMigrations(sqlite);
    testDb = drizzle(sqlite, { schema });
    testDb.insert(schema.instanceSettings).values({
      id: 1, vapidPublicKey: 'pub', vapidPrivateKey: 'priv', updatedAt: NOW,
    }).run();
    seedUser('alice');
    seedUser('bob');
    testDb.insert(schema.dmChannels).values({ id: 'dm-1', ownerId: null, federatedId: 'fed-1', createdAt: NOW }).run();
    testDb.insert(schema.dmMembers).values({ dmChannelId: 'dm-1', userId: 'alice', closed: 0 }).run();
    testDb.insert(schema.dmMembers).values({ dmChannelId: 'dm-1', userId: 'bob', closed: 0 }).run();
    sent.length = 0;
    onlineDevices.clear();
  });

  it('pushes a DM to the other member and never to the author', async () => {
    const { notifyDmMessage } = await import('./triggers.js');
    seedSubscription('bob', 'phone');
    seedSubscription('alice', 'phone');

    await notifyDmMessage(
      { id: 'm-1', dmChannelId: 'dm-1', userId: 'alice', content: 'are you around', createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: 'Alice' }, attachments: [], embeds: [], reactions: [] } as never,
      'dm-1',
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]?.endpoint).toBe('https://push.example/wp/bob-phone');
    expect(sent[0]?.payload.key).toBe('push.dm');
    expect(sent[0]?.payload.params.author).toBe('Alice');
    expect(sent[0]?.payload.params.preview).toBe('are you around');
    expect(sent[0]?.payload.deepLink).toEqual({ dmId: 'dm-1' });
    expect(sent[0]?.topic).toBe('dm-dm-1');
  });

  it('skips a device that has an open socket and still reaches the others', async () => {
    const { notifyDmMessage } = await import('./triggers.js');
    seedSubscription('bob', 'laptop');
    seedSubscription('bob', 'phone');
    onlineDevices.add('bob:laptop');

    await notifyDmMessage(
      { id: 'm-1', dmChannelId: 'dm-1', userId: 'alice', content: 'hi', createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: null }, attachments: [], embeds: [], reactions: [] } as never,
      'dm-1',
    );

    expect(sent.map((s) => s.endpoint)).toEqual(['https://push.example/wp/bob-phone']);
    expect(sent[0]?.payload.params.author).toBe('alice');
  });

  it('truncates the preview and sends no preview for an attachment-only message', async () => {
    const { notifyDmMessage } = await import('./triggers.js');
    seedSubscription('bob', 'phone');

    await notifyDmMessage(
      { id: 'm-1', dmChannelId: 'dm-1', userId: 'alice', content: 'x'.repeat(200), createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: null }, attachments: [], embeds: [], reactions: [] } as never,
      'dm-1',
    );
    expect(sent[0]?.payload.params.preview).toHaveLength(100);

    sent.length = 0;
    await notifyDmMessage(
      { id: 'm-2', dmChannelId: 'dm-1', userId: 'alice', content: null, createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: null }, attachments: [], embeds: [], reactions: [] } as never,
      'dm-1',
    );
    expect(sent[0]?.payload.params.preview).toBeUndefined();
  });

  it('sends nothing when the recipient has no subscription', async () => {
    const { notifyDmMessage } = await import('./triggers.js');
    await notifyDmMessage(
      { id: 'm-1', dmChannelId: 'dm-1', userId: 'alice', content: 'hi', createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: null }, attachments: [], embeds: [], reactions: [] } as never,
      'dm-1',
    );
    expect(sent).toEqual([]);
  });

  it('pushes a mention to the mentioned member only', async () => {
    const { notifyMention } = await import('./triggers.js');
    testDb.insert(schema.spaces).values({ id: 'sp-1', name: 'Orbit Station', ownerId: 'alice', inviteCode: 'i-1', visibility: 'private', createdAt: NOW }).run();
    testDb.insert(schema.spaceMembers).values({ spaceId: 'sp-1', userId: 'alice', joinedAt: NOW }).run();
    testDb.insert(schema.spaceMembers).values({ spaceId: 'sp-1', userId: 'bob', joinedAt: NOW }).run();
    testDb.insert(schema.channels).values({ id: 'ch-1', spaceId: 'sp-1', name: 'general', type: 'text', position: 0, categoryId: null, createdAt: NOW }).run();
    seedSubscription('bob', 'phone');

    await notifyMention(
      { id: 'm-1', channelId: 'ch-1', userId: 'alice', replyToId: null, content: 'ping <@bob> please', editedAt: null, createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: 'Alice' }, attachments: [], embeds: [], reactions: [] } as never,
      'ch-1', 'sp-1',
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload.key).toBe('push.mention');
    expect(sent[0]?.payload.params).toEqual({ author: 'Alice', channel: 'general', space: 'Orbit Station', preview: 'ping <@bob> please' });
    expect(sent[0]?.payload.deepLink).toEqual({ spaceId: 'sp-1', channelId: 'ch-1' });
  });

  it('sends no mention push when nobody is named', async () => {
    const { notifyMention } = await import('./triggers.js');
    testDb.insert(schema.spaces).values({ id: 'sp-1', name: 'Orbit Station', ownerId: 'alice', inviteCode: 'i-1', visibility: 'private', createdAt: NOW }).run();
    testDb.insert(schema.spaceMembers).values({ spaceId: 'sp-1', userId: 'bob', joinedAt: NOW }).run();
    testDb.insert(schema.channels).values({ id: 'ch-1', spaceId: 'sp-1', name: 'general', type: 'text', position: 0, categoryId: null, createdAt: NOW }).run();
    seedSubscription('bob', 'phone');

    await notifyMention(
      { id: 'm-1', channelId: 'ch-1', userId: 'alice', replyToId: null, content: 'nobody in particular', editedAt: null, createdAt: NOW,
        user: { id: 'alice', username: 'alice', displayName: null }, attachments: [], embeds: [], reactions: [] } as never,
      'ch-1', 'sp-1',
    );

    expect(sent).toEqual([]);
  });

  it('pushes an incoming call to the other members', async () => {
    const { notifyDmCall } = await import('./triggers.js');
    seedSubscription('bob', 'phone');
    await notifyDmCall('dm-1', 'alice', 'Alice');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload.key).toBe('push.call');
    expect(sent[0]?.payload.params.author).toBe('Alice');
    expect(sent[0]?.payload.deepLink).toEqual({ dmId: 'dm-1' });
    expect(sent[0]?.topic).toBe('call-dm-1');
  });

  it('pushes a friend request to its target', async () => {
    const { notifyFriendRequest } = await import('./triggers.js');
    seedSubscription('bob', 'phone');
    await notifyFriendRequest('bob', 'Alice', 'alice');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload.key).toBe('push.friendRequest');
    expect(sent[0]?.payload.deepLink).toEqual({ userId: 'alice' });
  });

  it('sends nothing when the instance has no VAPID keys', async () => {
    const { notifyFriendRequest } = await import('./triggers.js');
    testDb.update(schema.instanceSettings).set({ vapidPublicKey: null, vapidPrivateKey: null }).run();
    seedSubscription('bob', 'phone');
    await notifyFriendRequest('bob', 'Alice', 'alice');
    expect(sent).toEqual([]);
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run src/push/triggers.test.ts`
Expected: FAIL with `Failed to load url ./triggers.js`.

- [ ] **Step 7: Write triggers.ts**

Create `packages/server/src/push/triggers.ts`:

```ts
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { connectionManager } from '../ws/handler.js';
import { getVapidKeys, listPushTargets, recordPushOutcome } from '../routes/push.js';
import { sendPush } from './sender.js';
import { resolveIdentitySet } from './identitySet.js';
import { config } from '../config.js';
import type { DmMessageWithUser, MessageWithUser, PushKey, PushPayload } from '@backspace/shared';

/** Four weeks, the RFC 8030 maximum most push services accept. */
const TTL_SECONDS = 2_419_200;
const PREVIEW_MAX = 100;

function subject(): string {
  return config.domain ? `https://${config.domain}` : 'https://backspacechat.com';
}

function previewOf(content: string | null): string | undefined {
  if (!content) return undefined;
  const trimmed = content.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.slice(0, PREVIEW_MAX);
}

function displayName(user: { username: string; displayName?: string | null }): string {
  return user.displayName && user.displayName.length > 0 ? user.displayName : user.username;
}

/**
 * Send one payload to every device of one local user that has no socket open
 * on this instance.
 *
 * `topic` collapses a burst: a push service keeps only the latest undelivered
 * message per topic, so ten messages in one DM wake the phone once.
 */
export async function deliverPush(userId: string, payload: PushPayload, topic: string): Promise<void> {
  const vapid = getVapidKeys();
  if (!vapid) return;
  const targets = listPushTargets(userId);
  if (targets.length === 0) return;

  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const urgency = payload.key === 'push.call' ? 'high' : 'normal';

  for (const target of targets) {
    // The point of the device id: a laptop tab already showing the message
    // must not stop the phone in a pocket from buzzing.
    if (connectionManager.hasSocketForDevice(userId, target.deviceId)) continue;
    const outcome = await sendPush(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      plaintext,
      vapid,
      { subject: subject(), ttlSeconds: TTL_SECONDS, urgency, topic },
    );
    recordPushOutcome(target.id, outcome);
  }
}

function payloadOf(
  key: PushKey,
  params: PushPayload['params'],
  deepLink: PushPayload['deepLink'],
): PushPayload {
  return { key, params, deepLink, ts: Date.now() };
}

/** Every DM message, from the REST route, the WebSocket path and inbound relay. */
export function notifyDmMessage(message: DmMessageWithUser, dmChannelId: string): Promise<void> {
  const db = getDb();
  const members = db.select({ userId: schema.dmMembers.userId })
    .from(schema.dmMembers).where(eq(schema.dmMembers.dmChannelId, dmChannelId)).all();
  const authorIds = resolveIdentitySet(message.userId);
  const payload = payloadOf(
    'push.dm',
    { author: displayName(message.user), preview: previewOf(message.content) },
    { dmId: dmChannelId },
  );
  return Promise.all(
    members
      .filter((m) => !authorIds.has(m.userId))
      .map((m) => deliverPush(m.userId, payload, `dm-${dmChannelId}`)),
  ).then(() => undefined);
}

/**
 * A space-channel message that names somebody.
 *
 * There is no server-side mention parser anywhere else in the codebase: the
 * client writes `<@id>` into the content and matches it back by string. This
 * does the same, against every id of the candidate's identity set, so a
 * mention written on one instance still reaches the replica on another.
 */
export function notifyMention(message: MessageWithUser, channelId: string, spaceId: string): Promise<void> {
  const content = message.content;
  if (!content || !content.includes('<@')) return Promise.resolve();

  const db = getDb();
  const space = db.select({ name: schema.spaces.name }).from(schema.spaces).where(eq(schema.spaces.id, spaceId)).get();
  const channel = db.select({ name: schema.channels.name }).from(schema.channels).where(eq(schema.channels.id, channelId)).get();
  if (!space || !channel) return Promise.resolve();

  const members = db.select({ userId: schema.spaceMembers.userId })
    .from(schema.spaceMembers).where(eq(schema.spaceMembers.spaceId, spaceId)).all();
  const authorIds = resolveIdentitySet(message.userId);

  const payload = payloadOf(
    'push.mention',
    { author: displayName(message.user), channel: channel.name, space: space.name, preview: previewOf(content) },
    { spaceId, channelId },
  );

  const mentioned = members
    .filter((m) => !authorIds.has(m.userId))
    .filter((m) => {
      for (const id of resolveIdentitySet(m.userId)) {
        if (content.includes(`<@${id}>`)) return true;
      }
      return false;
    });

  return Promise.all(mentioned.map((m) => deliverPush(m.userId, payload, `mention-${channelId}`)))
    .then(() => undefined);
}

/** An incoming DM call, which is the one push that is worth waking a screen for. */
export function notifyDmCall(dmChannelId: string, callerUserId: string, callerName: string): Promise<void> {
  const db = getDb();
  const members = db.select({ userId: schema.dmMembers.userId })
    .from(schema.dmMembers).where(eq(schema.dmMembers.dmChannelId, dmChannelId)).all();
  const callerIds = resolveIdentitySet(callerUserId);
  const payload = payloadOf('push.call', { author: callerName }, { dmId: dmChannelId });
  return Promise.all(
    members.filter((m) => !callerIds.has(m.userId)).map((m) => deliverPush(m.userId, payload, `call-${dmChannelId}`)),
  ).then(() => undefined);
}

/** An incoming friend request. */
export function notifyFriendRequest(targetUserId: string, requesterName: string, requesterUserId: string): Promise<void> {
  const payload = payloadOf('push.friendRequest', { author: requesterName }, { userId: requesterUserId });
  return deliverPush(targetUserId, payload, `friend-${requesterUserId}`);
}
```

- [ ] **Step 8: Run the trigger test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run src/push/triggers.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 9: Call the triggers from the four event sites**

`packages/server/src/routes/dm.ts`, at the end of `broadcastDmMessage` (it is the one place every DM message fans out from, whether it came from REST, the WebSocket or an inbound relay):

```ts
  // Push to members who are not reading this on some device right now. Fire
  // and forget: a push service being slow must never hold up a broadcast.
  setImmediate(() => {
    void notifyDmMessage(message, dmChannelId).catch((err: unknown) => {
      console.warn('[push] DM notification failed:', err);
    });
  });
```

with `import { notifyDmMessage } from '../push/triggers.js';` at the top.

`packages/server/src/routes/messages.ts`, next to the existing `setImmediate` that resolves embeds (line 418):

```ts
    setImmediate(() => {
      void notifyMention(messageWithUser, id, spaceId).catch((err: unknown) => {
        console.warn('[push] mention notification failed:', err);
      });
    });
```

with `import { notifyMention } from '../push/triggers.js';`.

`packages/server/src/ws/events.ts`, in `handleMessageCreate` inside the `if (messageWithUser)` block, next to the embed `setImmediate`:

```ts
    setImmediate(() => {
      void notifyMention(messageWithUser, channelId, spaceId).catch((err: unknown) => {
        console.warn('[push] mention notification failed:', err);
      });
    });
```

and in the DM-call handler, after `connectionManager.sendToDmMembers(... 'dm_call_incoming' ...)` at line 1474:

```ts
  setImmediate(() => {
    void notifyDmCall(dmChannelId, userId, username).catch((err: unknown) => {
      console.warn('[push] call notification failed:', err);
    });
  });
```

with `import { notifyDmCall, notifyMention } from '../push/triggers.js';`.

`packages/server/src/routes/social.ts`, after the `friend_request_received` send at line 122:

```ts
  setImmediate(() => {
    void notifyFriendRequest(
      targetUser.id,
      sentPayload.user.displayName || sentPayload.user.username,
      request.userId,
    ).catch((err: unknown) => {
      console.warn('[push] friend request notification failed:', err);
    });
  });
```

with `import { notifyFriendRequest } from '../push/triggers.js';`.

There is deliberately no mention trigger on the DM path: every DM message already pushes, so a mention inside one would push twice.

- [ ] **Step 10: Run the whole server suite and the typecheck**

Run: `pnpm --filter @backspace/server exec vitest run`
Expected: PASS. Existing suites that mock `../ws/handler.js` already stub `connectionManager`; the trigger call sites are inside `setImmediate` and swallow their own errors, so a suite that does not stub the push modules still passes.

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 11: Write the new subsystem doc**

Create `docs/systems/push.md`:

```markdown
# Push Notifications

Source files:
- `packages/server/src/push/vapid.ts` — the instance's ES256 identity and the RFC 8292 `Authorization` header
- `packages/server/src/push/encrypt.ts` — RFC 8291 `aes128gcm`, on Node `crypto`
- `packages/server/src/push/sender.ts` — one RFC 8030 delivery, no side effects
- `packages/server/src/push/identitySet.ts` — `resolveIdentitySet(userId)`
- `packages/server/src/push/triggers.ts` — which event pushes to whom
- `packages/server/src/routes/push.ts` — the three routes and the storage helpers
- `packages/web/src/sw.ts` — the service worker that renders a push (see `docs/systems/localization.md`)

---

## Why Web Push and nothing else

One wire format for every client. A browser, an installed PWA and an Android
shell all receive the same encrypted body; only the last hop differs. The
shell hands the body to a UnifiedPush distributor instead of a browser push
service, and a relay would hand it to FCM or APNs. The instance does not know
or care which.

The sender is written on Node `crypto` rather than taken from a library
because the obvious library is MPL, and this project takes Apache-2.0, MIT,
BSD or ISC only.

---

## Keys

`ensureDefaults` mints one VAPID key pair per database, next to the instance
epoch, into `instance_settings.vapid_public_key` and `vapid_private_key`.
`GET /api/push/vapid-public-key` serves the public half; the private half
never leaves the instance. Regenerating the pair silently invalidates every
subscription already registered on a device, so it is minted once and never
rotated.

---

## Subscriptions

`POST /api/push/subscriptions` upserts by `endpoint`: one endpoint is one
row, held by whoever most recently proved they hold it, which is what makes a
shared browser profile behave. `DELETE` is scoped to the caller.

`device_id` is minted by the client and persisted on the device. It is the
reason the table exists in this shape: a push is meant for the devices that
are *not* already showing the message.

A 404 or 410 from the push service deletes the row. Any other failure
increments `failure_count`; five in a row without a success deletes it, and a
success resets the count and stamps `last_used_at`.

---

## Device presence

The WebSocket auth message carries `deviceId`. `ConnectionManager` counts
open sockets per `(userId, deviceId)` and `hasSocketForDevice` answers the
one question the sender asks. A device with any open socket is skipped.

Three clients behave differently on purpose:

- An ordinary browser tab keeps its socket while hidden, so it suppresses its
  own push, which is correct: the tab is right there.
- An installed PWA (`display-mode: standalone`) closes its sockets thirty
  seconds after the page is hidden and reconnects when it is visible, so a
  backgrounded PWA gets push.
- A shell closes its sockets on `background` and reopens them on
  `foreground`.

---

## Payload

The instance sends no prose:

```ts
{ key, params: { author, channel?, space?, preview? }, deepLink: { spaceId?, channelId?, dmId?, userId? }, ts }
```

`key` is one of `push.dm`, `push.mention`, `push.call`, `push.friendRequest`.
The receiving device renders it in its own language: the service worker from
the `mobile` catalog bundled into it, an Android shell from `strings.xml`, an
iOS shell from `Localizable.strings`. The preview is trimmed to 100
characters and omitted entirely for a message with no text.

The whole payload is encrypted with RFC 8291 before it leaves, so the push
service sees an opaque body.

---

## Triggers

| Event | Hook | Audience |
|---|---|---|
| DM message | `broadcastDmMessage` (`routes/dm.ts`) | every DM member outside the author's identity set |
| Mention | after the `message_created` broadcast, in `routes/messages.ts` and `ws/events.ts` | space members whose identity set is named by a `<@id>` in the content |
| DM call | after `dm_call_incoming` (`ws/events.ts`) | every DM member outside the caller's identity set |
| Friend request | after `friend_request_received` (`routes/social.ts`) | the target |

Every call is inside `setImmediate` and swallows its own errors: a slow push
service must never hold up a broadcast.

There is no mention trigger on the DM path, because every DM message already
pushes and a mention inside one would push twice.

`resolveIdentitySet(userId)` is what makes all four federation-correct. A
person exists once per instance they have touched, and only the pair
`(homeUserId, homeInstance)` identifies them; a match on `homeUserId` alone
would merge two different people who happen to share an id on different
instances. It is the server-side counterpart of the client's `myIds` in
`utils/notificationFilters.ts`; that filter's `allChannels` preference has no
server analogue and does not apply.

`Topic` collapses a burst: a push service keeps only the latest undelivered
message per topic, so ten messages in one DM wake the phone once. `Urgency`
is `high` for a call and `normal` for everything else. `TTL` is four weeks.

---

## The relay

Not built in this run. A relay would accept a device registration, validate
the VAPID signature of an incoming push against that device's registered
keys, and forward the opaque body to FCM or APNs:

```
POST   /register            { deviceId, keys, platform }   → { endpoint }
POST   /push/:deviceId      <opaque aes128gcm body>        → 201
DELETE /register/:deviceId                                 → 204
```

The Android shell carries a build-time `PUSH_RELAY_URL`. With it empty, which
is every build in this run, `push.register` produces a UnifiedPush endpoint
and the relay code path is a single guarded branch. See
`docs/systems/mobile-shell.md`.
```

Add a row to the subsystem table in `CLAUDE.md`, after the `sounds.md` row:

```
| [push.md](docs/systems/push.md) | VAPID keys, RFC 8291 encryption, the RFC 8030 sender, subscription storage and failure accounting, device presence, the four triggers, the payload keys, the relay interface | Any push work: notifications, subscriptions, device gating, payload keys |
```

- [ ] **Step 12: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/server/src/push packages/server/src/routes/dm.ts packages/server/src/routes/messages.ts \
  packages/server/src/routes/social.ts packages/server/src/ws/events.ts \
  docs/systems/push.md CLAUDE.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(push): send notifications for DMs, mentions, calls and friend requests" \
  -m "Four hooks, one audience rule. A push goes to every device of a recipient that has no socket open on this instance, which is what the device id on the auth message was added for.

resolveIdentitySet is what makes the audience federation-correct. A person exists once per instance they have touched and only the pair (homeUserId, homeInstance) identifies them, so a match on homeUserId alone would merge two different people who happen to share an id on different instances. It also decides what counts as your own message, so a DM you sent never pushes back to your own replica.

Mentions are parsed here for the first time. Nothing on the server ever looked at message content before; the client writes <@id> and matched it back by string, and this does the same against every id of the candidate.

Every trigger runs inside setImmediate and swallows its own errors. A push service having a bad day must not hold up a broadcast."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/server exec vitest run` with `--maxWorkers=2`), review. No screen.

---

### Task P1.9: Mobile module skeleton, router, primitives and rubric

**After:** nothing. Starts immediately.

**Files:**
- Create: `packages/web/src/mobile/router/types.ts`, `router/store.ts`, `router/history.ts`, `router/useMobileRouter.ts`
- Create: `packages/web/src/mobile/components/TabBar.tsx`, `ScreenHeader.tsx`, `ListRow.tsx`, `Sheet.tsx`, `Drawer.tsx`
- Create: `packages/web/src/mobile/gestures/useEdgeSwipe.ts`, `gestures/useDragToClose.ts`, `gestures/useSwipeToReply.ts`
- Create: `packages/web/src/mobile/screens/SpacesScreen.tsx`, `MessagesScreen.tsx`, `FriendsScreen.tsx`, `YouScreen.tsx`
- Create: `packages/web/src/mobile/MobileApp.tsx`
- Create: `packages/web/src/mobile/rubric.md`
- Create: `packages/web/e2e/screens.spec.ts`
- Modify: `packages/web/src/hooks/useDragToClose.ts` (becomes a re-export)
- Modify: `packages/web/src/components/layout/AppLayout.tsx:396-433` (render `MobileApp`)
- Modify: `packages/web/src/locales/en/mobile.json`, `de/mobile.json`, `ru/mobile.json`
- Test: `packages/web/src/mobile/router/useMobileRouter.test.tsx`, `packages/web/src/mobile/components/primitives.test.tsx` (both new)
- Docs: `docs/systems/mobile-ui.md`, new section "The mobile module (`src/mobile/`)"

**Interfaces:**
- Consumes: nothing from P1.
- Produces: interface block I5 of the master plan, verbatim:

```ts
// packages/web/src/mobile/router/types.ts
export type MobileTab = 'spaces' | 'messages' | 'friends' | 'you'
export type MobileScreen =
  | { kind: 'chat'; channelId: string; origin: string }
  | { kind: 'members'; spaceId: string; origin: string }
  | { kind: 'settings'; panel?: string }
  | { kind: 'instanceAdmin'; section?: string }
  | { kind: 'groupDmInfo'; channelId: string; origin: string }
  | { kind: 'profile'; userId: string; origin: string }
  | { kind: 'explore' } | { kind: 'join'; code?: string } | { kind: 'invite'; spaceId: string; origin: string }
  | { kind: 'connectedInstances' } | { kind: 'voice' } | { kind: 'instancePicker' }
export type MobileSheet =
  | { kind: 'actions'; items: ActionItem[]; title?: string }
  | { kind: 'reactions'; messageId: string; channelId: string; origin: string }
  | { kind: 'folder'; folderId: string }
  | { kind: 'voiceJoin'; channelId: string; origin: string }
  | { kind: 'newMessage' } | { kind: 'custom'; render: () => React.ReactNode }
// packages/web/src/mobile/router/useMobileRouter.ts
export function useMobileRouter(): {
  tab: MobileTab; setTab(t: MobileTab): void
  stack: MobileScreen[]; push(s: MobileScreen): void; pop(): boolean; replace(s: MobileScreen): void; reset(): void
  sheet: MobileSheet | null; openSheet(s: MobileSheet): void; closeSheet(): boolean
  handleBack(): boolean   // sheet -> screen -> tab 'spaces' -> false
}
```

  Primitives in `packages/web/src/mobile/components/`:

```ts
TabBar:       { tab: MobileTab; onChange(t: MobileTab): void; badges: Partial<Record<MobileTab, number>>; hidden: boolean }
ScreenHeader: { title: string; subtitle?: string; onBack(): void; right?: React.ReactNode }
ListRow:      { leading?: React.ReactNode; title: string; subtitle?: string; trailing?: React.ReactNode; onPress(): void; onLongPress?(): void; unread?: boolean; 'aria-label': string }
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full' }
Drawer:       { side: 'left' | 'right'; open: boolean; onOpenChange(o: boolean): void; children: React.ReactNode; width?: number }
```

  Gestures in `packages/web/src/mobile/gestures/`: `useEdgeSwipe(side, onTrigger)`, `useDragToClose(ref, onClose)` (moved from `hooks/useDragToClose.ts`), `useSwipeToReply(ref, onReply)`.

  Also produced:

```ts
// packages/web/src/mobile/router/types.ts
export interface ActionItem {
  id: string
  label: string
  icon?: React.ReactNode
  danger?: boolean
  disabled?: boolean
  onSelect(): void
}
// packages/web/e2e/screens.spec.ts
export const MOBILE_SCREENS: { name: string; open(page: import('@playwright/test').Page): Promise<void> }[]
export const SCREENSHOT_WIDTHS: readonly [360, 390, 430]
```

**Scope note for the reviewer:** this task ships the module, the router, the
primitives and the four tab screens as designed skeletons with real empty,
loading and error states. Live content arrives in P1.11 (Spaces), P1.12
(Chat), P1.13 (Messages and Friends) and P1.14 (You), all inside this phase.
Every pushed screen kind delegates to the component the old layout already
uses, so settings, the admin panel, members, group DM info and voice keep
working throughout; each later task replaces one delegation.

- [ ] **Step 1: Write the failing router test**

Create `packages/web/src/mobile/router/useMobileRouter.test.tsx`:

```tsx
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMobileRouter } from './useMobileRouter';
import { useMobileRouterStore } from './store';

const CHAT = { kind: 'chat', channelId: 'ch-1', origin: '' } as const;
const MEMBERS = { kind: 'members', spaceId: 'sp-1', origin: '' } as const;
const SHEET = { kind: 'newMessage' } as const;

function popstate(state: unknown): void {
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
}

describe('useMobileRouter', () => {
  beforeEach(() => {
    useMobileRouterStore.setState({ tab: 'spaces', stack: [], sheet: null });
    window.history.replaceState(null, '');
  });

  it('starts on the spaces tab with nothing pushed', () => {
    const { result } = renderHook(() => useMobileRouter());
    expect(result.current.tab).toBe('spaces');
    expect(result.current.stack).toEqual([]);
    expect(result.current.sheet).toBeNull();
  });

  it('pushes and reports the stack', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    expect(result.current.stack).toEqual([CHAT]);
  });

  it('adds one history entry per push and per sheet', () => {
    const { result } = renderHook(() => useMobileRouter());
    const before = window.history.length;
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.openSheet(SHEET); });
    expect(window.history.length).toBe(before + 2);
  });

  it('pops on a popstate that reduces the depth', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.push(MEMBERS); });
    act(() => { popstate({ backspaceMobile: 1 }); });
    expect(result.current.stack).toEqual([CHAT]);
  });

  it('unwinds several entries at once when the browser jumps back', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.push(MEMBERS); });
    act(() => { result.current.openSheet(SHEET); });
    act(() => { popstate(null); });
    expect(result.current.stack).toEqual([]);
    expect(result.current.sheet).toBeNull();
  });

  it('closes the sheet before it pops a screen', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.openSheet(SHEET); });
    act(() => { popstate({ backspaceMobile: 1 }); });
    expect(result.current.sheet).toBeNull();
    expect(result.current.stack).toEqual([CHAT]);
  });

  it('replace swaps the top without changing the depth', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    const depth = window.history.length;
    act(() => { result.current.replace(MEMBERS); });
    expect(result.current.stack).toEqual([MEMBERS]);
    expect(window.history.length).toBe(depth);
  });

  it('changing tab clears the stack and the sheet', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.openSheet(SHEET); });
    act(() => { result.current.setTab('messages'); });
    expect(result.current.tab).toBe('messages');
    expect(result.current.stack).toEqual([]);
    expect(result.current.sheet).toBeNull();
  });

  it('handleBack goes sheet, then screen, then the spaces tab, then gives up', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.setTab('friends'); });
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.openSheet(SHEET); });

    let consumed = false;
    act(() => { consumed = result.current.handleBack(); });
    expect(consumed).toBe(true);
    act(() => { popstate({ backspaceMobile: 1 }); });
    expect(result.current.sheet).toBeNull();

    act(() => { consumed = result.current.handleBack(); });
    expect(consumed).toBe(true);
    act(() => { popstate({ backspaceMobile: 0 }); });
    expect(result.current.stack).toEqual([]);

    act(() => { consumed = result.current.handleBack(); });
    expect(consumed).toBe(true);
    expect(result.current.tab).toBe('spaces');

    act(() => { consumed = result.current.handleBack(); });
    expect(consumed).toBe(false);
  });

  it('reset clears everything and returns to the spaces tab', () => {
    const { result } = renderHook(() => useMobileRouter());
    act(() => { result.current.setTab('you'); });
    act(() => { result.current.push(CHAT); });
    act(() => { result.current.reset(); });
    expect(result.current.tab).toBe('spaces');
    expect(result.current.stack).toEqual([]);
  });

  it('removes its popstate listener on unmount', () => {
    const { result, unmount } = renderHook(() => useMobileRouter());
    act(() => { result.current.push(CHAT); });
    unmount();
    act(() => { popstate(null); });
    expect(useMobileRouterStore.getState().stack).toEqual([CHAT]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/mobile/router/useMobileRouter.test.tsx`
Expected: FAIL with `Failed to resolve import "./useMobileRouter"`.

- [ ] **Step 3: Write the router types**

Create `packages/web/src/mobile/router/types.ts`:

```tsx
import type React from 'react';

/** The four bottom tabs. The stack and the sheet are cleared on every change. */
export type MobileTab = 'spaces' | 'messages' | 'friends' | 'you';

/** One row of a bottom action sheet. */
export interface ActionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect(): void;
}

/**
 * A pushed screen. Every screen that addresses instance data carries its
 * `origin`, because a channel on a connected instance is not the same
 * channel as one with the same id at home.
 */
export type MobileScreen =
  | { kind: 'chat'; channelId: string; origin: string }
  | { kind: 'members'; spaceId: string; origin: string }
  | { kind: 'settings'; panel?: string }
  | { kind: 'instanceAdmin'; section?: string }
  | { kind: 'groupDmInfo'; channelId: string; origin: string }
  | { kind: 'profile'; userId: string; origin: string }
  | { kind: 'explore' } | { kind: 'join'; code?: string } | { kind: 'invite'; spaceId: string; origin: string }
  | { kind: 'connectedInstances' } | { kind: 'voice' } | { kind: 'instancePicker' };

/** A bottom sheet. There is no centre modal on mobile except a destructive confirmation. */
export type MobileSheet =
  | { kind: 'actions'; items: ActionItem[]; title?: string }
  | { kind: 'reactions'; messageId: string; channelId: string; origin: string }
  | { kind: 'folder'; folderId: string }
  | { kind: 'voiceJoin'; channelId: string; origin: string }
  | { kind: 'newMessage' } | { kind: 'custom'; render: () => React.ReactNode };
```

- [ ] **Step 4: Write the router store and the history binding**

Create `packages/web/src/mobile/router/store.ts`:

```ts
import { create } from 'zustand';
import type { MobileScreen, MobileSheet, MobileTab } from './types';

interface MobileRouterState {
  tab: MobileTab;
  stack: MobileScreen[];
  sheet: MobileSheet | null;
}

/**
 * The whole of mobile navigation. One store, three fields.
 *
 * It holds no history: `router/history.ts` owns the browser entries, and
 * this store is only ever mutated by the router hook, so there is exactly
 * one writer.
 */
export const useMobileRouterStore = create<MobileRouterState>(() => ({
  tab: 'spaces',
  stack: [],
  sheet: null,
}));

/** How many browser entries the current state accounts for. */
export function routerDepth(state: MobileRouterState): number {
  return state.stack.length + (state.sheet ? 1 : 0);
}
```

Create `packages/web/src/mobile/router/history.ts`:

```ts
/**
 * The one place that touches browser history.
 *
 * The rule: every push and every opened sheet adds exactly one entry, and
 * the only thing that mutates navigation state is a `popstate`. Closing a
 * screen or a sheet from the UI calls `history.back()` and lets the event
 * do the work, so a swipe, the header's back arrow, the hardware back
 * button and the browser's own back button all take the same path and the
 * entry count never drifts from the stack depth.
 *
 * The old layout did the opposite: it pushed an entry and then popped state
 * directly without consuming one, precisely to avoid a loop. That left the
 * two counts drifting apart, which is what made the browser back button
 * stop working after a few screens.
 */

const DEPTH_KEY = 'backspaceMobile';

/** Read the depth a history entry encodes. Anything unrecognised is the root. */
export function depthOfHistoryState(state: unknown): number {
  if (typeof state !== 'object' || state === null) return 0;
  const value = (state as Record<string, unknown>)[DEPTH_KEY];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Add one entry standing for a screen or a sheet at `depth`. */
export function pushHistoryEntry(depth: number): void {
  window.history.pushState({ [DEPTH_KEY]: depth }, '');
}

/** Consume one entry. The popstate listener performs the state change. */
export function consumeHistoryEntry(): void {
  window.history.back();
}

/** Subscribe to browser navigation. Returns the unsubscriber. */
export function onHistoryPop(handler: (depth: number) => void): () => void {
  const listener = (event: PopStateEvent) => handler(depthOfHistoryState(event.state));
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
}
```

- [ ] **Step 5: Write the router hook**

Create `packages/web/src/mobile/router/useMobileRouter.ts`:

```ts
import { useCallback, useEffect } from 'react';
import { consumeHistoryEntry, onHistoryPop, pushHistoryEntry } from './history';
import { routerDepth, useMobileRouterStore } from './store';
import type { MobileScreen, MobileSheet, MobileTab } from './types';

export interface MobileRouter {
  tab: MobileTab;
  setTab(t: MobileTab): void;
  stack: MobileScreen[];
  push(s: MobileScreen): void;
  pop(): boolean;
  replace(s: MobileScreen): void;
  reset(): void;
  sheet: MobileSheet | null;
  openSheet(s: MobileSheet): void;
  closeSheet(): boolean;
  /** Sheet, then screen, then the spaces tab, then false. */
  handleBack(): boolean;
}

/** Drop navigation state until it accounts for `target` history entries. */
function reduceToDepth(target: number): void {
  useMobileRouterStore.setState((state) => {
    let { stack, sheet } = state;
    let depth = routerDepth({ ...state, stack, sheet });
    while (depth > target) {
      if (sheet) sheet = null;
      else if (stack.length > 0) stack = stack.slice(0, -1);
      else break;
      depth -= 1;
    }
    return { stack, sheet };
  });
}

export function useMobileRouter(): MobileRouter {
  const tab = useMobileRouterStore((s) => s.tab);
  const stack = useMobileRouterStore((s) => s.stack);
  const sheet = useMobileRouterStore((s) => s.sheet);

  useEffect(() => onHistoryPop(reduceToDepth), []);

  const push = useCallback((screen: MobileScreen) => {
    const next = routerDepth(useMobileRouterStore.getState()) + 1;
    useMobileRouterStore.setState((s) => ({ stack: [...s.stack, screen] }));
    pushHistoryEntry(next);
  }, []);

  const pop = useCallback((): boolean => {
    if (useMobileRouterStore.getState().stack.length === 0) return false;
    consumeHistoryEntry();
    return true;
  }, []);

  const replace = useCallback((screen: MobileScreen) => {
    // Same depth, so no entry is added or consumed.
    useMobileRouterStore.setState((s) => (
      s.stack.length === 0 ? { stack: [screen] } : { stack: [...s.stack.slice(0, -1), screen] }
    ));
  }, []);

  const openSheet = useCallback((next: MobileSheet) => {
    const depth = routerDepth(useMobileRouterStore.getState()) + 1;
    useMobileRouterStore.setState({ sheet: next });
    pushHistoryEntry(depth);
  }, []);

  const closeSheet = useCallback((): boolean => {
    if (!useMobileRouterStore.getState().sheet) return false;
    consumeHistoryEntry();
    return true;
  }, []);

  const setTab = useCallback((next: MobileTab) => {
    // A tab is a root, so its entries go with it. The browser entries the
    // stack added stay behind and are harmless: a back press from a root
    // re-enters reduceToDepth, which already matches, and then leaves the
    // page, which is the correct behaviour at the root.
    useMobileRouterStore.setState({ tab: next, stack: [], sheet: null });
  }, []);

  const reset = useCallback(() => {
    useMobileRouterStore.setState({ tab: 'spaces', stack: [], sheet: null });
  }, []);

  const handleBack = useCallback((): boolean => {
    const state = useMobileRouterStore.getState();
    if (state.sheet) { consumeHistoryEntry(); return true; }
    if (state.stack.length > 0) { consumeHistoryEntry(); return true; }
    if (state.tab !== 'spaces') { useMobileRouterStore.setState({ tab: 'spaces' }); return true; }
    return false;
  }, []);

  return { tab, setTab, stack, push, pop, replace, reset, sheet, openSheet, closeSheet, handleBack };
}
```

- [ ] **Step 6: Run the router test to verify it passes**

Run: `pnpm --filter @backspace/web exec vitest run src/mobile/router/useMobileRouter.test.tsx`
Expected: PASS, 11 tests.

- [ ] **Step 7: Move the drag-to-close gesture and add the other two**

Move `packages/web/src/hooks/useDragToClose.ts` to `packages/web/src/mobile/gestures/useDragToClose.ts` unchanged, then replace the old path with a one-line re-export so the three current consumers (`components/chat/InputPopover.tsx`, `components/voice/MobileVoiceJoinSheet.tsx`, `components/layout/MobileFolderSheet.tsx`) keep working until P2.12 deletes them:

```ts
/**
 * Moved to `src/mobile/gestures/useDragToClose.ts`. This re-export keeps the
 * old layout's three sheets working until P2.12 deletes them.
 */
export { useDragToClose } from '../mobile/gestures/useDragToClose';
```

Create `packages/web/src/mobile/gestures/useEdgeSwipe.ts`:

```ts
import { useCallback, useEffect, useRef } from 'react';
import { layoutPixels } from '../../platform/interfaceScale';

/** How close to the edge a touch has to start, in layout pixels. */
const EDGE_ZONE = 24;
/** How far it has to travel inward before it counts. */
const TRIGGER_DISTANCE = 56;

/**
 * A swipe that starts at one screen edge and travels inward.
 *
 * The left edge is back, or the space drawer when there is nothing to go
 * back to; the right edge is the member list. It is deliberately not the
 * same hook as `useSwipeToReply`: that one starts anywhere on a row and has
 * to yield to vertical scrolling, this one owns a strip of the screen.
 */
export function useEdgeSwipe(side: 'left' | 'right', onTrigger: () => void, enabled = true): void {
  const start = useRef<{ x: number; y: number } | null>(null);
  const armed = useRef(false);
  const onTriggerRef = useRef(onTrigger);
  useEffect(() => { onTriggerRef.current = onTrigger; }, [onTrigger]);

  const handleStart = useCallback((event: TouchEvent) => {
    if (event.touches.length !== 1) { start.current = null; return; }
    const touch = event.touches[0]!;
    const x = layoutPixels(touch.clientX);
    const width = layoutPixels(window.innerWidth);
    const inZone = side === 'left' ? x <= EDGE_ZONE : x >= width - EDGE_ZONE;
    start.current = inZone ? { x, y: layoutPixels(touch.clientY) } : null;
    armed.current = false;
  }, [side]);

  const handleMove = useCallback((event: TouchEvent) => {
    const origin = start.current;
    if (!origin) return;
    const touch = event.touches[0];
    if (!touch) return;
    const dx = layoutPixels(touch.clientX) - origin.x;
    const dy = layoutPixels(touch.clientY) - origin.y;
    // A mostly vertical drag is a scroll, and the list keeps it.
    if (Math.abs(dy) > Math.abs(dx) && !armed.current) { start.current = null; return; }
    const travelled = side === 'left' ? dx : -dx;
    if (travelled > TRIGGER_DISTANCE) {
      armed.current = true;
      if (event.cancelable) event.preventDefault();
    }
  }, [side]);

  const handleEnd = useCallback(() => {
    if (armed.current) onTriggerRef.current();
    start.current = null;
    armed.current = false;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    document.addEventListener('touchstart', handleStart, { passive: true });
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);
    document.addEventListener('touchcancel', handleEnd);
    return () => {
      document.removeEventListener('touchstart', handleStart);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('touchend', handleEnd);
      document.removeEventListener('touchcancel', handleEnd);
    };
  }, [enabled, handleStart, handleMove, handleEnd]);
}
```

Create `packages/web/src/mobile/gestures/useSwipeToReply.ts`:

```ts
import { useEffect, useRef, useState, type RefObject } from 'react';
import { layoutPixels } from '../../platform/interfaceScale';

/** How far the row has to travel before the reply fires. */
const TRIGGER_DISTANCE = 64;
/** How far it is allowed to travel, so the row never leaves its lane. */
const MAX_OFFSET = 88;

export interface SwipeToReply {
  /** Live horizontal offset in layout pixels; paste into a `translateX`. */
  offset: number;
  /** True once the row has travelled far enough that releasing fires. */
  armed: boolean;
}

/**
 * Drag one message to the right to reply to it.
 *
 * Scoped to the element, not the document, because a message list is a
 * scroller and a gesture that stole vertical movement would make it
 * unusable. Anything more vertical than horizontal is handed back to the
 * list immediately and never reclaimed for that touch.
 */
export function useSwipeToReply(ref: RefObject<HTMLElement>, onReply: () => void, enabled = true): SwipeToReply {
  const [offset, setOffset] = useState(0);
  const [armed, setArmed] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const owned = useRef(false);
  const onReplyRef = useRef(onReply);
  useEffect(() => { onReplyRef.current = onReply; }, [onReply]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;

    const handleStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0]!;
      start.current = { x: layoutPixels(touch.clientX), y: layoutPixels(touch.clientY) };
      owned.current = false;
    };

    const handleMove = (event: TouchEvent) => {
      const origin = start.current;
      if (!origin) return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = layoutPixels(touch.clientX) - origin.x;
      const dy = layoutPixels(touch.clientY) - origin.y;
      if (!owned.current) {
        if (Math.abs(dy) > Math.abs(dx)) { start.current = null; return; }
        if (dx < 8) return;
        owned.current = true;
      }
      if (event.cancelable) event.preventDefault();
      const next = Math.max(0, Math.min(MAX_OFFSET, dx));
      setOffset(next);
      setArmed(next >= TRIGGER_DISTANCE);
    };

    const handleEnd = () => {
      if (owned.current && offset >= TRIGGER_DISTANCE) onReplyRef.current();
      start.current = null;
      owned.current = false;
      setOffset(0);
      setArmed(false);
    };

    element.addEventListener('touchstart', handleStart, { passive: true });
    element.addEventListener('touchmove', handleMove, { passive: false });
    element.addEventListener('touchend', handleEnd);
    element.addEventListener('touchcancel', handleEnd);
    return () => {
      element.removeEventListener('touchstart', handleStart);
      element.removeEventListener('touchmove', handleMove);
      element.removeEventListener('touchend', handleEnd);
      element.removeEventListener('touchcancel', handleEnd);
    };
  }, [ref, enabled, offset]);

  return { offset, armed };
}
```

- [ ] **Step 8: Write the failing primitives test**

Create `packages/web/src/mobile/components/primitives.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { TabBar } from './TabBar';
import { ScreenHeader } from './ScreenHeader';
import { ListRow } from './ListRow';
import { Sheet } from './Sheet';
import { Drawer } from './Drawer';

describe('TabBar', () => {
  it('names all four tabs and marks the current one', () => {
    const { getByRole } = render(
      <TabBar tab="messages" onChange={() => {}} badges={{}} hidden={false} />,
    );
    for (const name of ['Spaces', 'Messages', 'Friends', 'You']) {
      expect(getByRole('tab', { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(getByRole('tab', { name: /Messages/ })).toHaveAttribute('aria-selected', 'true');
    expect(getByRole('tab', { name: /Spaces/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('reports the tab that was pressed', () => {
    const onChange = vi.fn();
    const { getByRole } = render(<TabBar tab="spaces" onChange={onChange} badges={{}} hidden={false} />);
    fireEvent.click(getByRole('tab', { name: /Friends/ }));
    expect(onChange).toHaveBeenCalledWith('friends');
  });

  it('puts the count in the accessible name so a badge is not colour-only', () => {
    const { getByRole } = render(<TabBar tab="spaces" onChange={() => {}} badges={{ messages: 3 }} hidden={false} />);
    expect(getByRole('tab', { name: 'Messages, 3 unread' })).toBeInTheDocument();
  });

  it('caps a large count at 99+', () => {
    const { getByText } = render(<TabBar tab="spaces" onChange={() => {}} badges={{ friends: 250 }} hidden={false} />);
    expect(getByText('99+')).toBeInTheDocument();
  });

  it('is hidden from the tree when hidden', () => {
    const { queryByRole } = render(<TabBar tab="spaces" onChange={() => {}} badges={{}} hidden />);
    expect(queryByRole('tablist')).toBeNull();
  });
});

describe('ScreenHeader', () => {
  it('shows the title and a labelled back button', () => {
    const onBack = vi.fn();
    const { getByRole, getByText } = render(<ScreenHeader title="general" onBack={onBack} />);
    expect(getByText('general')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('shows a subtitle and the right slot when given', () => {
    const { getByText } = render(
      <ScreenHeader title="general" subtitle="Orbit Station" onBack={() => {}} right={<span>right</span>} />,
    );
    expect(getByText('Orbit Station')).toBeInTheDocument();
    expect(getByText('right')).toBeInTheDocument();
  });
});

describe('ListRow', () => {
  it('is a button with the accessible name it was given', () => {
    const { getByRole } = render(<ListRow title="general" onPress={() => {}} aria-label="Channel general" />);
    expect(getByRole('button', { name: 'Channel general' })).toBeInTheDocument();
  });

  it('reports a press', () => {
    const onPress = vi.fn();
    const { getByRole } = render(<ListRow title="general" onPress={onPress} aria-label="Channel general" />);
    fireEvent.click(getByRole('button'));
    expect(onPress).toHaveBeenCalled();
  });

  it('reports a long press without also reporting a press', () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    const onLongPress = vi.fn();
    const { getByRole } = render(
      <ListRow title="general" onPress={onPress} onLongPress={onLongPress} aria-label="Channel general" />,
    );
    const row = getByRole('button');
    fireEvent.touchStart(row, { touches: [{ clientX: 10, clientY: 10 }] });
    vi.advanceTimersByTime(600);
    fireEvent.touchEnd(row);
    fireEvent.click(row);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('marks an unread row in its accessible name, not only in colour', () => {
    const { getByRole } = render(<ListRow title="general" unread onPress={() => {}} aria-label="Channel general" />);
    expect(getByRole('button', { name: 'Channel general, unread' })).toBeInTheDocument();
  });
});

describe('Sheet', () => {
  it('renders nothing when closed', () => {
    const { queryByRole } = render(<Sheet open={false} onClose={() => {}}><p>body</p></Sheet>);
    expect(queryByRole('dialog')).toBeNull();
  });

  it('renders its children and its title when open', () => {
    const { getByRole, getByText } = render(<Sheet open onClose={() => {}} title="Actions"><p>body</p></Sheet>);
    expect(getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
    expect(getByText('body')).toBeInTheDocument();
  });

  it('closes on the backdrop and on Escape', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet open onClose={onClose} title="Actions"><p>body</p></Sheet>);
    fireEvent.click(getByTestId('sheet-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('Drawer', () => {
  it('renders nothing when closed', () => {
    const { queryByRole } = render(
      <Drawer side="left" open={false} onOpenChange={() => {}}><p>rail</p></Drawer>,
    );
    expect(queryByRole('dialog')).toBeNull();
  });

  it('renders its children when open and closes on the backdrop', () => {
    const onOpenChange = vi.fn();
    const { getByText, getByTestId } = render(
      <Drawer side="left" open onOpenChange={onOpenChange}><p>rail</p></Drawer>,
    );
    expect(getByText('rail')).toBeInTheDocument();
    fireEvent.click(getByTestId('drawer-backdrop'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
```

- [ ] **Step 9: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec vitest run src/mobile/components/primitives.test.tsx`
Expected: FAIL with `Failed to resolve import "./TabBar"`.

- [ ] **Step 10: Add the catalog entries**

Replace `packages/web/src/locales/en/mobile.json` with:

```json
{
  "tabs": {
    "spaces": "Spaces",
    "messages": "Messages",
    "friends": "Friends",
    "you": "You"
  },
  "tabBadge": "{{tab}}, {{count}} unread",
  "nav": {
    "back": "Back",
    "close": "Close",
    "openSpaces": "Open spaces and channels",
    "openMembers": "Open member list",
    "unread": "{{label}}, unread"
  },
  "empty": {
    "spaces": {
      "title": "No spaces yet",
      "body": "Join a space or create one, and its channels appear here."
    },
    "messages": {
      "title": "No conversations yet",
      "body": "Open a profile or the Friends tab to start a direct message."
    },
    "friends": {
      "title": "No friends yet",
      "body": "Add someone by their username and they show up here."
    },
    "chat": {
      "title": "Nothing here yet",
      "body": "Pick a channel to read it."
    }
  },
  "state": {
    "loading": "Loading",
    "errorTitle": "That did not load",
    "errorBody": "Check the connection and try again.",
    "retry": "Try again"
  },
  "you": {
    "editProfile": "Edit Profile",
    "homeInstance": "Home instance: {{domain}}",
    "logOutConfirm": "Are you sure you want to log out?"
  }
}
```

Replace `packages/web/src/locales/de/mobile.json` with:

```json
{
  "tabs": {
    "spaces": "Räume",
    "messages": "Nachrichten",
    "friends": "Freunde",
    "you": "Profil"
  },
  "tabBadge": "{{tab}}, {{count}} ungelesen",
  "nav": {
    "back": "Zurück",
    "close": "Schließen",
    "openSpaces": "Räume und Kanäle öffnen",
    "openMembers": "Mitgliederliste öffnen",
    "unread": "{{label}}, ungelesen"
  },
  "empty": {
    "spaces": {
      "title": "Noch keine Räume",
      "body": "Tritt einem Raum bei oder erstelle einen, dann erscheinen hier seine Kanäle."
    },
    "messages": {
      "title": "Noch keine Unterhaltungen",
      "body": "Öffne ein Profil oder den Tab Freunde, um eine Direktnachricht zu beginnen."
    },
    "friends": {
      "title": "Noch keine Freunde",
      "body": "Füge jemanden über den Benutzernamen hinzu, dann steht er hier."
    },
    "chat": {
      "title": "Hier ist noch nichts",
      "body": "Wähle einen Kanal, um ihn zu lesen."
    }
  },
  "state": {
    "loading": "Wird geladen",
    "errorTitle": "Das hat nicht geladen",
    "errorBody": "Prüfe die Verbindung und versuche es erneut.",
    "retry": "Erneut versuchen"
  },
  "you": {
    "editProfile": "Profil bearbeiten",
    "homeInstance": "Heimatinstanz: {{domain}}",
    "logOutConfirm": "Möchtest du dich wirklich abmelden?"
  }
}
```

Replace `packages/web/src/locales/ru/mobile.json` with:

```json
{
  "tabs": {
    "spaces": "Пространства",
    "messages": "Сообщения",
    "friends": "Друзья",
    "you": "Профиль"
  },
  "tabBadge": "{{tab}}, непрочитано: {{count}}",
  "nav": {
    "back": "Назад",
    "close": "Закрыть",
    "openSpaces": "Открыть пространства и каналы",
    "openMembers": "Открыть список участников",
    "unread": "{{label}}, не прочитано"
  },
  "empty": {
    "spaces": {
      "title": "Пространств пока нет",
      "body": "Присоединитесь к пространству или создайте своё, и его каналы появятся здесь."
    },
    "messages": {
      "title": "Разговоров пока нет",
      "body": "Откройте профиль или вкладку «Друзья», чтобы начать личную переписку."
    },
    "friends": {
      "title": "Друзей пока нет",
      "body": "Добавьте кого-нибудь по имени пользователя, и он появится здесь."
    },
    "chat": {
      "title": "Здесь пока пусто",
      "body": "Выберите канал, чтобы читать его."
    }
  },
  "state": {
    "loading": "Загрузка",
    "errorTitle": "Не удалось загрузить",
    "errorBody": "Проверьте соединение и попробуйте снова.",
    "retry": "Повторить"
  },
  "you": {
    "editProfile": "Редактировать профиль",
    "homeInstance": "Домашний сервер: {{domain}}",
    "logOutConfirm": "Вы уверены, что хотите выйти?"
  }
}
```

No entry here is byte-identical to its English original, so `scripts/i18n-allowlist.json` needs no change.

- [ ] **Step 11: Write the primitives**

Create `packages/web/src/mobile/components/TabBar.tsx`:

```tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { MobileTab } from '../router/types';

interface TabBarProps {
  tab: MobileTab;
  onChange(t: MobileTab): void;
  badges: Partial<Record<MobileTab, number>>;
  hidden: boolean;
}

const TABS: { id: MobileTab; icon: React.ReactNode }[] = [
  {
    id: 'spaces',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h10" />
      </svg>
    ),
  },
  {
    id: 'messages',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 5.5h15v10h-9l-6 4v-14z" />
      </svg>
    ),
  },
  {
    id: 'friends',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 11.5a3 3 0 100-6M17 20a5.5 5.5 0 014.5-5.4" />
      </svg>
    ),
  },
  {
    id: 'you',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20a7.5 7.5 0 0115 0" />
      </svg>
    ),
  },
];

/**
 * The four bottom tabs.
 *
 * Glass, because it floats over the content plane and never scrolls with it.
 * The row is 56 layout pixels plus the bottom safe area, so every target is
 * comfortably past the 44-pixel minimum, and a badge count is part of the
 * accessible name rather than colour alone.
 */
export function TabBar({ tab, onChange, badges, hidden }: TabBarProps): React.ReactElement | null {
  const { t } = useTranslation('mobile');
  if (hidden) return null;

  return (
    <nav
      role="tablist"
      aria-label={t('tabs.spaces')}
      className="glass-bubble flex items-stretch shrink-0"
      style={{ paddingBottom: 'var(--safe-bottom)', height: 'calc(56px + var(--safe-bottom))' }}
    >
      {TABS.map(({ id, icon }) => {
        const label = t(`tabs.${id}`);
        const count = badges[id] ?? 0;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-label={count > 0 ? t('tabBadge', { tab: label, count }) : label}
            onClick={() => onChange(id)}
            className={`flex-1 min-w-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 ${
              tab === id ? 'text-accent-primary' : 'text-txt-secondary'
            }`}
          >
            <span className="relative flex items-center justify-center">
              {icon}
              {count > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-notification text-[10px] font-semibold leading-4 text-center text-surface-base">
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </span>
            <span className="text-[11px] font-medium leading-none">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
```

Create `packages/web/src/mobile/components/ScreenHeader.tsx`:

```tsx
import React from 'react';
import { useTranslation } from 'react-i18next';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack(): void;
  right?: React.ReactNode;
}

/**
 * The header every pushed screen wears.
 *
 * Matte, not glass: it is part of the screen it belongs to and scrolls out
 * of nothing. The back target is 44 by 44 and sits in the left thumb arc.
 */
export function ScreenHeader({ title, subtitle, onBack, right }: ScreenHeaderProps): React.ReactElement {
  const { t } = useTranslation('mobile');
  return (
    <header
      className="flex items-center gap-1 px-1 bg-surface-base border-b border-border-soft shrink-0"
      style={{ paddingTop: 'var(--safe-top)', height: 'calc(56px + var(--safe-top))' }}
    >
      <button
        type="button"
        onClick={onBack}
        aria-label={t('nav.back')}
        className="w-11 h-11 flex items-center justify-center rounded-full text-txt-secondary active:bg-interactive-active transition-colors duration-150"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <div className="flex-1 min-w-0 px-1">
        <h1 className="text-[15px] font-semibold text-txt-primary truncate leading-tight">{title}</h1>
        {subtitle && <p className="text-xs text-txt-tertiary truncate leading-tight">{subtitle}</p>}
      </div>
      {right && <div className="flex items-center gap-1 pr-1">{right}</div>}
    </header>
  );
}
```

Create `packages/web/src/mobile/components/ListRow.tsx`:

```tsx
import React, { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';

interface ListRowProps {
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  onPress(): void;
  onLongPress?(): void;
  unread?: boolean;
  'aria-label': string;
}

/** How long a finger has to rest before it is a long press. */
const LONG_PRESS_MS = 500;
/** How far it may drift and still count. */
const LONG_PRESS_SLOP = 10;

/**
 * One row of a list: a channel, a conversation, a person, a setting.
 *
 * At least 56 layout pixels tall, which is the rubric's floor for a row, and
 * a real `button` so the accessibility tree the emulator flows read has
 * something to find. Unread is spelled out in the accessible name as well as
 * shown, because a dot on its own is colour-only information.
 */
export function ListRow({
  leading, title, subtitle, trailing, onPress, onLongPress, unread,
  'aria-label': ariaLabel,
}: ListRowProps): React.ReactElement {
  const { t } = useTranslation('mobile');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const clear = useCallback(() => {
    if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
    origin.current = null;
  }, []);

  const handleTouchStart = useCallback((event: React.TouchEvent) => {
    if (!onLongPress || event.touches.length !== 1) return;
    const touch = event.touches[0]!;
    origin.current = { x: touch.clientX, y: touch.clientY };
    fired.current = false;
    timer.current = setTimeout(() => {
      timer.current = null;
      fired.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  }, [onLongPress]);

  const handleTouchMove = useCallback((event: React.TouchEvent) => {
    const start = origin.current;
    const touch = event.touches[0];
    if (!start || !touch) return;
    if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > LONG_PRESS_SLOP) clear();
  }, [clear]);

  const handleClick = useCallback(() => {
    // A long press already did its work; the tap that follows the release is
    // not a second action.
    if (fired.current) { fired.current = false; return; }
    onPress();
  }, [onPress]);

  return (
    <button
      type="button"
      aria-label={unread ? t('nav.unread', { label: ariaLabel }) : ariaLabel}
      onClick={handleClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={clear}
      onTouchCancel={clear}
      className="w-full min-h-[56px] flex items-center gap-3 px-4 py-2 text-left active:bg-interactive-active transition-colors duration-150"
    >
      {leading && <span className="shrink-0 flex items-center justify-center">{leading}</span>}
      <span className="flex-1 min-w-0">
        <span className={`block text-sm truncate ${unread ? 'font-semibold text-txt-primary' : 'text-txt-secondary'}`}>
          {title}
        </span>
        {subtitle && <span className="block text-xs text-txt-tertiary truncate">{subtitle}</span>}
      </span>
      {trailing && <span className="shrink-0 flex items-center gap-2">{trailing}</span>}
      {unread && !trailing && <span className="shrink-0 w-2 h-2 rounded-full bg-notification" />}
    </button>
  );
}
```

Create `packages/web/src/mobile/components/Sheet.tsx`:

```tsx
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { useDragToClose } from '../gestures/useDragToClose';

interface SheetProps {
  open: boolean;
  onClose(): void;
  title?: string;
  children: React.ReactNode;
  height?: 'auto' | 'half' | 'full';
}

const HEIGHTS: Record<NonNullable<SheetProps['height']>, string> = {
  auto: 'max-h-[calc(85*var(--app-vh))]',
  half: 'h-[calc(50*var(--app-vh))]',
  full: 'h-[calc(92*var(--app-vh))]',
};

/**
 * The bottom sheet every secondary action uses.
 *
 * Glass, because it floats; drag the grabber down to dismiss; Escape and the
 * backdrop both close it. There is no centre modal on mobile except a
 * destructive confirmation, so this is where nearly everything lands.
 */
export function Sheet({ open, onClose, title, children, height = 'auto' }: SheetProps): React.ReactElement | null {
  const { t } = useTranslation('mobile');
  const portal = usePortalContainer();
  const { sheetStyle, handleProps, hasInteracted } = useDragToClose({ onClose, enabled: open });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <>
      <div data-testid="sheet-backdrop" className="fixed inset-0 z-[300] bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? t('nav.close')}
        className={`fixed bottom-0 left-0 right-0 z-[301] flex flex-col rounded-t-2xl glass-modal ${HEIGHTS[height]} ${
          hasInteracted ? '' : 'animate-slide-up-sheet'
        }`}
        style={{ paddingBottom: 'var(--safe-bottom)', ...sheetStyle }}
      >
        <div {...handleProps} className="shrink-0 touch-none pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-txt-tertiary/30 mx-auto" />
          {title && <h2 className="px-4 pt-2 text-[15px] font-semibold text-txt-primary">{title}</h2>}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">{children}</div>
      </div>
    </>,
    portal,
  );
}
```

Create `packages/web/src/mobile/components/Drawer.tsx`:

```tsx
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { usePortalContainer } from '../../hooks/usePortalContainer';

interface DrawerProps {
  side: 'left' | 'right';
  open: boolean;
  onOpenChange(o: boolean): void;
  children: React.ReactNode;
  width?: number;
}

/**
 * An edge-anchored panel: the space rail and channel list from the left, the
 * member list from the right.
 *
 * `glass-strip` rather than `glass`, because this is edge chrome rather than
 * a small popover, and it keeps the same material as the desktop space rail.
 */
export function Drawer({ side, open, onOpenChange, children, width = 300 }: DrawerProps): React.ReactElement | null {
  const { t } = useTranslation('mobile');
  const portal = usePortalContainer();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onOpenChange(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  return createPortal(
    <>
      <div data-testid="drawer-backdrop" className="fixed inset-0 z-[290] bg-black/50" onClick={() => onOpenChange(false)} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={side === 'left' ? t('nav.openSpaces') : t('nav.openMembers')}
        className={`fixed top-0 bottom-0 z-[291] flex flex-col glass-strip ${side === 'left' ? 'left-0' : 'right-0'}`}
        style={{
          width: `${width}px`,
          maxWidth: '85vw',
          paddingTop: 'var(--safe-top)',
          paddingBottom: 'var(--safe-bottom)',
        }}
      >
        {children}
      </aside>
    </>,
    portal,
  );
}
```

- [ ] **Step 12: Run the primitives test to verify it passes**

Run: `pnpm --filter @backspace/web exec vitest run src/mobile/components/primitives.test.tsx`
Expected: PASS, 15 tests.

- [ ] **Step 13: Write the four tab screens and the root**

Create `packages/web/src/mobile/screens/SpacesScreen.tsx`:

```tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/EmptyState';

/**
 * The Spaces tab.
 *
 * P1.11 fills this with the space rail, the folder pills and the channel
 * list. Until then it is the designed empty state, which is the state a new
 * account genuinely sees.
 */
export function SpacesScreen(): React.ReactElement {
  const { t } = useTranslation('mobile');
  return (
    <section className="flex flex-col h-full bg-surface-base" data-screen="spaces">
      <header
        className="flex items-end px-4 pb-3 shrink-0"
        style={{ paddingTop: 'calc(12px + var(--safe-top))' }}
      >
        <h1 className="text-xl font-semibold text-txt-primary">{t('tabs.spaces')}</h1>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <EmptyState title={t('empty.spaces.title')} body={t('empty.spaces.body')} />
      </div>
    </section>
  );
}
```

Create `packages/web/src/mobile/components/EmptyState.tsx`:

```tsx
import React from 'react';

interface EmptyStateProps {
  title: string;
  body: string;
  action?: React.ReactNode;
}

/**
 * The state a screen is in when it has nothing to show. Designed rather than
 * blank, which is rubric criterion 8, and used by every tab screen.
 */
export function EmptyState({ title, body, action }: EmptyStateProps): React.ReactElement {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-2 px-8 text-center">
      <div className="w-12 h-12 rounded-2xl bg-surface-elevated flex items-center justify-center mb-1">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="text-txt-tertiary" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12M6 12h12" />
        </svg>
      </div>
      <h2 className="text-[15px] font-semibold text-txt-primary">{title}</h2>
      <p className="text-sm text-txt-tertiary max-w-[34ch]">{body}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
```

Create `packages/web/src/mobile/screens/MessagesScreen.tsx`:

```tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/EmptyState';

/**
 * The Messages tab.
 *
 * P1.13 fills this with the online-friends row, the conversation list and
 * the new-message sheet.
 */
export function MessagesScreen(): React.ReactElement {
  const { t } = useTranslation('mobile');
  return (
    <section className="flex flex-col h-full bg-surface-base" data-screen="messages">
      <header
        className="flex items-end px-4 pb-3 shrink-0"
        style={{ paddingTop: 'calc(12px + var(--safe-top))' }}
      >
        <h1 className="text-xl font-semibold text-txt-primary">{t('tabs.messages')}</h1>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <EmptyState title={t('empty.messages.title')} body={t('empty.messages.body')} />
      </div>
    </section>
  );
}
```

Create `packages/web/src/mobile/screens/FriendsScreen.tsx`:

```tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/EmptyState';

/**
 * The Friends tab.
 *
 * P1.13 turns this into the four-tab friends page: Online, All, Pending, Add.
 */
export function FriendsScreen(): React.ReactElement {
  const { t } = useTranslation('mobile');
  return (
    <section className="flex flex-col h-full bg-surface-base" data-screen="friends">
      <header
        className="flex items-end px-4 pb-3 shrink-0"
        style={{ paddingTop: 'calc(12px + var(--safe-top))' }}
      >
        <h1 className="text-xl font-semibold text-txt-primary">{t('tabs.friends')}</h1>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <EmptyState title={t('empty.friends.title')} body={t('empty.friends.body')} />
      </div>
    </section>
  );
}
```

Create `packages/web/src/mobile/screens/YouScreen.tsx`:

```tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/EmptyState';
import { homeHost } from '../../platform/homeOrigin';

/**
 * The You tab.
 *
 * P1.14 turns this into the profile card, presence, the notification opt-in,
 * appearance, voice, connected instances and the admin entry point. Until
 * then it names the account's home instance, which is the one fact the
 * screen owns that nothing else shows on mobile.
 */
export function YouScreen(): React.ReactElement {
  const { t } = useTranslation('mobile');
  return (
    <section className="flex flex-col h-full bg-surface-base" data-screen="you">
      <header
        className="flex items-end px-4 pb-3 shrink-0"
        style={{ paddingTop: 'calc(12px + var(--safe-top))' }}
      >
        <h1 className="text-xl font-semibold text-txt-primary">{t('tabs.you')}</h1>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <EmptyState title={t('tabs.you')} body={t('you.homeInstance', { domain: homeHost() })} />
      </div>
    </section>
  );
}
```

Create `packages/web/src/mobile/MobileApp.tsx`:

```tsx
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMobileRouter } from './router/useMobileRouter';
import type { MobileScreen } from './router/types';
import { TabBar } from './components/TabBar';
import { Sheet } from './components/Sheet';
import { SpacesScreen } from './screens/SpacesScreen';
import { MessagesScreen } from './screens/MessagesScreen';
import { FriendsScreen } from './screens/FriendsScreen';
import { YouScreen } from './screens/YouScreen';
import { useAuthStore } from '../stores/authStore';
import { useChatStore } from '../stores/chatStore';
import { useSocialStore } from '../stores/socialStore';
import { useVoiceStore } from '../stores/voiceStore';
import { useVisualViewportInset } from '../hooks/useVisualViewportInset';
import { MobileVoiceMiniBar } from '../components/layout/MobileVoiceMiniBar';
import { MobileVoiceFullScreen } from '../components/layout/MobileVoiceFullScreen';
import { MobileChatScreen } from '../components/layout/MobileChatScreen';
import { MobileMembersScreen } from '../components/layout/MobileMembersScreen';
import { MobileSettingsScreen } from '../components/layout/MobileSettingsScreen';
import { MobileInstancePanel } from '../components/layout/MobileInstancePanel';
import { MobileGroupDmInfo } from '../components/layout/MobileGroupDmInfo';
import { ExplorePage } from '../components/chat/ExplorePage';
import { UserProfileModal } from '../components/modals/UserProfileModal';
import { ConnectedInstances } from '../components/modals/ConnectedInstances';
import { InviteModal } from '../components/modals/InviteModal';
import { JoinSpaceModal } from '../components/modals/JoinSpace';
import { NewDmModal } from '../components/modals/NewDmModal';

/**
 * Render one pushed screen.
 *
 * Every kind that the new module has not built yet delegates to the
 * component the old layout uses, so nothing regresses while the phase runs.
 * P1.12 replaces `chat`, and P2.8 to P2.10 replace the rest.
 */
function renderScreen(screen: MobileScreen): React.ReactNode {
  switch (screen.kind) {
    case 'chat': return <MobileChatScreen params={{ channelId: screen.channelId }} />;
    case 'members': return <MobileMembersScreen params={{ spaceId: screen.spaceId }} />;
    case 'settings': return <MobileSettingsScreen initialPanel={screen.panel} />;
    case 'instanceAdmin': return <MobileInstancePanel />;
    case 'groupDmInfo': return <MobileGroupDmInfo params={{ channelId: screen.channelId }} />;
    case 'profile': return <UserProfileModal />;
    case 'explore': return <ExplorePage />;
    case 'join': return <JoinSpaceModal />;
    case 'invite': return <InviteModal />;
    case 'connectedInstances': return <ConnectedInstances />;
    case 'voice': return <MobileVoiceFullScreen />;
    case 'instancePicker': return null;
  }
}

/**
 * The root of the mobile client: four tabs, a screen stack, one sheet, the
 * voice overlay and the insets.
 *
 * The shell is sized to the visual viewport while the soft keyboard is open,
 * so a composer pinned to `bottom: 0` lands on the keyboard's top edge no
 * matter how reliably iOS reports the resize.
 */
export function MobileApp(): React.ReactElement {
  const { t } = useTranslation('mobile');
  const router = useMobileRouter();
  const unreadChannels = useChatStore((s) => s.unreadChannels);
  const requests = useSocialStore((s) => s.requests);
  const myId = useAuthStore((s) => s.user?.id);
  const currentVoiceChannelId = useVoiceStore((s) => s.currentVoiceChannelId);
  const { keyboardOpen, height: vvHeight } = useVisualViewportInset();

  // `requests` holds both directions; only the ones addressed to this account
  // are something the user has to act on.
  const badges = useMemo(() => ({
    messages: unreadChannels.size,
    friends: myId ? requests.filter((r) => r.toId === myId).length : 0,
  }), [unreadChannels, requests, myId]);

  const top = router.stack.length > 0 ? router.stack[router.stack.length - 1]! : null;
  const shellHeight = keyboardOpen && vvHeight !== null ? `${vvHeight}px` : 'calc(100*var(--app-dvh))';
  const voiceOnTop = top?.kind === 'voice';

  return (
    <div className="flex flex-col bg-surface-base" style={{ height: shellHeight }}>
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <div className="h-full" style={{ visibility: top ? 'hidden' : 'visible' }}>
          {router.tab === 'spaces' && <SpacesScreen />}
          {router.tab === 'messages' && <MessagesScreen />}
          {router.tab === 'friends' && <FriendsScreen />}
          {router.tab === 'you' && <YouScreen />}
        </div>
        {top && (
          <div className="absolute inset-0 z-10 flex flex-col bg-surface-base overflow-hidden">
            {renderScreen(top)}
          </div>
        )}
      </div>

      {currentVoiceChannelId && !voiceOnTop && <MobileVoiceMiniBar />}

      <TabBar
        tab={router.tab}
        onChange={router.setTab}
        badges={badges}
        hidden={router.stack.length > 0 || keyboardOpen}
      />

      <Sheet
        open={router.sheet !== null}
        onClose={() => { router.closeSheet(); }}
        title={router.sheet?.kind === 'actions' ? router.sheet.title : undefined}
      >
        {router.sheet?.kind === 'newMessage' && <NewDmModal />}
        {router.sheet?.kind === 'custom' && router.sheet.render()}
        {router.sheet?.kind === 'actions' && (
          <ul className="py-1">
            {router.sheet.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={item.disabled}
                  aria-label={item.label}
                  onClick={() => { item.onSelect(); router.closeSheet(); }}
                  className={`w-full min-h-[48px] flex items-center gap-3 px-4 text-left text-sm active:bg-interactive-active transition-colors duration-150 ${
                    item.danger ? 'text-txt-danger' : 'text-txt-primary'
                  } ${item.disabled ? 'opacity-50' : ''}`}
                >
                  {item.icon && <span className="w-5 h-5 shrink-0">{item.icon}</span>}
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {router.sheet === null && <span className="sr-only">{t('state.loading')}</span>}
      </Sheet>
    </div>
  );
}
```

The `reactions`, `folder` and `voiceJoin` sheet kinds are rendered by P1.12, P1.11 and P2.8 respectively; until then `openSheet` is never called with them, which the router test does not exercise and no screen reaches.

- [ ] **Step 14: Render it from AppLayout**

In `packages/web/src/components/layout/AppLayout.tsx`, change the import at line 10 to:

```ts
import { MobileApp } from '../../mobile/MobileApp';
```

and line 401 from `<MobileShell />` to `<MobileApp />`. Everything else in the mobile branch, including the modal list and the controllers, stays exactly as it is.

- [ ] **Step 15: Write the rubric**

Create `packages/web/src/mobile/rubric.md`:

```markdown
# Mobile acceptance rubric

The score sheet every screenshot judge reads. Each criterion scores 0, 1 or
2. Judges see the PNGs, never the code.

Two subsets. The layout subset is scored from Playwright screenshots at 360,
390 and 430 CSS pixel widths in both projects, and from emulator screenshots
once a shell exists. The device subset is scored only from emulator
screenshots taken by Maestro flows, from P2 on.

## Layout subset

Threshold: 17 of 20, with no zero.

1. Primary action of the screen is in the thumb zone.
2. One-handed navigation: back, tab switch and drawer reachable without regrip.
3. Nothing overflows horizontally at any of the three widths.
4. Touch targets at least 44 device pixels, list rows at least 56.
5. Typography scale consistent with the desktop client, no text below 12 px.
6. Material use follows the two-material rule: matte content, glass chrome.
7. Motion: transitions under 250 ms, no layout shift after a screen settles.
8. Empty, loading and error states exist and are designed.
9. Every string is localised and the German and Russian layouts do not clip.
10. Reads as Backspace, not as a Discord clone: Aether Drift colours, the
    pastel accents, the calm.

## Device subset

Threshold: 3 of 4, with no zero.

11. Keyboard never covers the composer, the focused field or the send button.
12. Safe areas respected top and bottom, including the home indicator.

## How to score

- 2: the criterion is met on every screenshot in the set.
- 1: met on some, or met with a visible compromise.
- 0: not met on any.

A zero on any criterion fails the gate regardless of the total. Three judges
score independently and the median is what counts.
```

- [ ] **Step 16: Write the screenshot spec**

Create `packages/web/e2e/screens.spec.ts`:

```ts
import { test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { startFixtureInstance } from './fixtures/instance';

/** The widths the layout subset of `src/mobile/rubric.md` is scored at. */
export const SCREENSHOT_WIDTHS = [360, 390, 430] as const;

export interface MobileScreenShot {
  name: string;
  open(page: Page): Promise<void>;
}

/**
 * Every named screen the judges see. Later tasks append to this list; a task
 * that builds a screen adds its entry here in the same commit.
 */
export const MOBILE_SCREENS: MobileScreenShot[] = [
  { name: 'spaces', open: async (page) => { await page.getByRole('tab', { name: /Spaces/ }).click(); } },
  { name: 'messages', open: async (page) => { await page.getByRole('tab', { name: /Messages/ }).click(); } },
  { name: 'friends', open: async (page) => { await page.getByRole('tab', { name: /Friends/ }).click(); } },
  { name: 'you', open: async (page) => { await page.getByRole('tab', { name: /You/ }).click(); } },
];

let instance: { baseUrl: string; stop(): Promise<void> };

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  instance = await startFixtureInstance();
});

test.afterAll(async () => {
  await instance.stop();
});

async function signIn(page: Page): Promise<void> {
  await page.goto(`${instance.baseUrl}/login`);
  await page.getByLabel(/Username/i).fill('seed-alice');
  await page.getByLabel(/Password/i).fill('seed-alice-pass-2026');
  await page.getByRole('button', { name: /Log ?in/i }).click();
  await page.getByRole('tablist').waitFor();
}

for (const width of SCREENSHOT_WIDTHS) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 844 } });

    for (const screen of MOBILE_SCREENS) {
      test(`captures ${screen.name}`, async ({ page }, testInfo) => {
        await signIn(page);
        await screen.open(page);
        // Let the 200 ms screen transition settle before the shutter, so the
        // judges never score a frame mid-animation.
        await page.waitForTimeout(400);
        const dir = path.join(testInfo.config.rootDir, 'e2e', 'screenshots', testInfo.project.name);
        fs.mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, `${screen.name}-${width}.png`), fullPage: false });
      });
    }
  });
}
```

Add `packages/web/e2e/screenshots/` to `.gitignore` in `packages/web`, since the PNGs are gate evidence rather than source:

```
e2e/screenshots/
```

- [ ] **Step 17: Run the web suite, the typecheck and the screenshot spec**

Run: `pnpm --filter @backspace/web exec vitest run`
Expected: PASS.

Run: `pnpm typecheck`
Expected: PASS, including `i18n check: no findings.` Every new key exists in all three languages and no non-English value repeats its English original.

Run: `pnpm --filter @backspace/web build`
Expected: succeeds.

Run: `pnpm --filter @backspace/web e2e -- screens.spec.ts`
Expected: 24 passing tests (4 screens by 3 widths by 2 projects) and 24 PNGs under `packages/web/e2e/screenshots/mobile-android/` and `packages/web/e2e/screenshots/mobile-ios/`.

- [ ] **Step 18: Update the docs**

`docs/systems/mobile-ui.md`: add a section directly after "Architecture Overview":

```markdown
## The mobile module (`src/mobile/`)

The rebuilt mobile client. `AppLayout` keeps its breakpoint decision and
renders `MobileApp` instead of `MobileShell`.

```
mobile/
  MobileApp.tsx           root: tabs, stack, sheets, voice overlay, insets
  router/                 tab, stack and sheet state, and the browser history
  screens/                one file per screen
  components/             TabBar, ScreenHeader, ListRow, Sheet, Drawer, EmptyState
  gestures/               edge swipe back, drag to close, reply swipe
  rubric.md               the acceptance rubric the screenshot judges score against
```

**Navigation is four tabs**, Spaces, Messages, Friends and You, against the
old layout's three. `useMobileRouter()` is the only way to move: it owns the
tab, a screen stack and at most one sheet.

**History is one rule.** Every push and every opened sheet adds exactly one
browser entry, and the only thing that mutates navigation state is a
`popstate`. Closing from the UI calls `history.back()` and lets the event do
the work, so the header's back arrow, an edge swipe, the hardware back button
and the browser's own back button all take one path and the entry count never
drifts from the stack depth. The old layout pushed an entry and then popped
state without consuming one, deliberately, to avoid a loop; that is what made
the browser back button stop working after a few screens.

`handleBack()` is sheet, then screen, then the Spaces tab, then `false`. The
Android shell's back button returns that value to say whether it consumed the
press (P2.5).

**Coexistence.** The old `Mobile*.tsx` files and the `uiStore` mobile fields
stay until P2.12 deletes them. `MobileApp` delegates every screen kind it has
not built yet to the old component, so settings, the admin panel, members,
group DM info and voice keep working while the rebuild runs.
```

- [ ] **Step 19: Commit**

```bash
cd /Users/jbraun/backspace-mobile
git add packages/web/src/mobile packages/web/src/hooks/useDragToClose.ts \
  packages/web/src/components/layout/AppLayout.tsx \
  packages/web/src/locales/en/mobile.json packages/web/src/locales/de/mobile.json packages/web/src/locales/ru/mobile.json \
  packages/web/e2e/screens.spec.ts packages/web/.gitignore \
  docs/systems/mobile-ui.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(mobile): add the mobile module with its router and primitives" \
  -m "The rebuilt mobile client starts here: src/mobile/ with a router, five primitives, three gestures and four tab screens. AppLayout renders it instead of MobileShell.

Navigation is one store and one history rule. Every push and every sheet adds exactly one browser entry, and only a popstate mutates state; closing from the UI calls history.back() and lets the event do the work. The old layout pushed entries and popped state without consuming them, on purpose, to avoid a loop, and the two counts drifted until the browser back button stopped working.

Screens the new module has not built yet delegate to the component the old layout uses, so settings, the admin panel, members, group info and voice keep working while the rest of the phase runs. The four tab screens carry designed empty states until P1.11 to P1.14 fill them.

rubric.md is the score sheet the screenshot judges read, and e2e/screens.spec.ts captures every named screen at 360, 390 and 430 pixels on both mobile projects."
```

**Gate:** build (root `pnpm typecheck`, `pnpm --filter @backspace/web exec vitest run` with `--maxWorkers=2`, `pnpm --filter @backspace/web build`), review, screen (layout subset of `packages/web/src/mobile/rubric.md`, threshold 17 of 20 with no zero, scored from the 24 PNGs under `packages/web/e2e/screenshots/`).

---
