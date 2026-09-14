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

  const uaPublicKey = crypto.createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: '', y: '' },
    format: 'jwk',
  });
  void uaPublicKey;

  // The receiver's own public point is recovered from its private scalar so
  // the key_info binding can be rebuilt exactly as the sender computed it.
  const uaKey = crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: uaPrivate.toString('base64url'), x: '', y: '' },
    format: 'jwk',
  });
  void uaKey;

  const uaPublic = publicPointFromScalar(uaPrivate);
  const shared = sharedSecretFrom(
    { kty: 'EC', crv: 'P-256', d: uaPrivate.toString('base64url'), x: uaPublic.subarray(1, 33).toString('base64url'), y: uaPublic.subarray(33, 65).toString('base64url') },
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
  // Strip the padding delimiter and any padding after it.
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

Remove the two `void` placeholders shown above before committing: they are there to name the two wrong ways of recovering the receiver's public point (a JWK needs `x` and `y`, which is exactly what is being recovered), and `publicPointFromScalar` is the one that works. The committed file contains only the `publicPointFromScalar` path.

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
