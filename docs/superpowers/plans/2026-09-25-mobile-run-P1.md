# Mobile App Run: Phase P1 Plan

> **For agentic workers:** This plan is a set of briefs, not code. Each stage agent receives its task's brief, this plan's Conventions section, the full interface blocks the brief names from `docs/superpowers/plans/2026-09-15-mobile-run-master.md`, the gate text of spec section 5, the master plan's global constraints and the fallbacks of spec section 9. The stage agents of P1.9 also receive this plan's Screen ownership table, because P1.9 writes a rubric row for every capture in it. The master plan's interface blocks are authoritative wherever a quote in a brief and the block differ. Tasks are built test-first in their own worktree and merged as one squash commit each.
>
> In every brief, "Interfaces consumed" lists only blocks that exist, or bind, when the task's level starts. A block that a later level builds, and that the task only has to leave room for, is listed under "Interfaces referenced (built later)". In the Files lists, "Modify" names only files that are in the repository today; files that an earlier P1 task creates are listed under "Change (earlier P1 files)" or "Replace content".

**Goal:** P1 delivers spec tracks T1a to T1e (message nonce, home origin, media plane, push, mentions) and the first T2 tasks listed in spec section 6.1's P1 row: the shared chat hooks, the mobile module skeleton and router, the rubric, the service worker conversion, home with the rail, space panel and messages panel, Friends, the chat pane with its message list, the composer and message actions, the user bar with the own profile, the settings hub and the Notifications page with the push opt-in, and the inbox. It also carries the two P0 critic tasks P1.19 (merge tooling) and P1.20 (test harness hardening).

**Architecture:** The phase workflow is an outer pipeline over four dependency levels. Each level runs its tasks three pipelines at a time, and every task passes through implement, build gate, review panel, the screen gate where its row says screen, and merge. The merge is serialised by the merge lock, and a level gate runs after every level's merges and again at phase end (master plan, "Phase workflow shape").

**Spec:** `docs/superpowers/specs/2026-09-15-mobile-app-run-design.md`

**Master plan:** `docs/superpowers/plans/2026-09-15-mobile-run-master.md`

**P0 report:** `reports/P0.md` in the integration worktree `/Users/jbraun/backspace-mobile` (git-excluded)

## Levels

| Level | Tasks |
|---|---|
| L0 | P1.1, P1.3, P1.4, P1.6, P1.9, P1.15, P1.19, P1.20 |
| L1 | P1.2, P1.5, P1.7, P1.10, P1.11, P1.12, P1.13 |
| L2 | P1.14, P1.16, P1.17 |
| L3 | P1.8, P1.18 |

Every task of a level is merged before the next level starts.

## Task index

| Id | Title | Level | After | Gate | Branch | Commit subject |
|---|---|---|---|---|---|---|
| P1.1 | Message nonce, server and shared | L0 | none | build, review | `mobile/t1-nonce-server` | `feat(server): make message creation idempotent with a client nonce` |
| P1.3 | Home origin module and sweep | L0 | none | build, review | `mobile/t1-home-origin` | `refactor(web): resolve the home instance through one origin module` |
| P1.4 | MediaPlane interface and BrowserMediaPlane | L0 | none | build, review | `mobile/t1-media-plane` | `feat(web): add the media plane interface and its browser implementation` |
| P1.6 | Push crypto, VAPID and sender | L0 | none | build, review | `mobile/t1-push-crypto` | `feat(server): add web push encryption, vapid signing and a sender` |
| P1.9 | Mobile module skeleton, router, primitives and rubric | L0 | none | build, review, screen (layout subset) | `mobile/t2-skeleton` | `feat(web): add the mobile client skeleton with router, primitives and sheet stack` |
| P1.15 | Shared chat hooks useMessageFeed and useComposer | L0 | none | build, review | `mobile/t2-chat-hooks` | `refactor(web): move chat list and composer behaviour into shared hooks` |
| P1.19 | Merge tooling | L0 | none | build, review | `mobile/t0-merge-tooling` | `chore(mobile): add the merge lock script and harden the dev smoke` |
| P1.20 | Test harness hardening | L0 | none | build, review | `mobile/t0-harness-hardening` | `test(e2e): reap orphaned seed processes and document the mobile tooling` |
| P1.2 | Nonce, client | L1 | P1.1 | build, review | `mobile/t1-nonce-client` | `feat(web): send a message nonce and reconcile pending messages by it` |
| P1.5 | useLiveKit onto the media plane | L1 | P1.4 | build, review | `mobile/t1-livekit-split` | `refactor(web): run useLiveKit on the media plane` |
| P1.7 | Push storage and routes | L1 | P1.1, P1.6 | build, review | `mobile/t1-push-routes` | `feat(server): store push subscriptions and count sockets per device` |
| P1.10 | Service worker conversion | L1 | P1.9 | build, review | `mobile/t2-service-worker` | `feat(web): build the service worker from source with push and badge handling` |
| P1.11 | Rail and space panel | L1 | P1.9 | build, review, screen (layout subset) | `mobile/t2-rail-space-panel` | `feat(mobile): add the space rail and the space panel` |
| P1.12 | Chat pane | L1 | P1.9, P1.15 | build, review, screen (layout subset) | `mobile/t2-chat-pane` | `feat(mobile): add the chat pane with the mobile message list` |
| P1.13 | Messages panel and Friends | L1 | P1.9 | build, review, screen (layout subset) | `mobile/t2-messages-friends` | `feat(mobile): add the messages panel and the friends screen` |
| P1.14 | User bar, status and own-profile sheets, settings hub, Notifications page with push opt-in | L2 | P1.7, P1.9, P1.10 | build, review, screen (layout subset) | `mobile/t2-profile-settings` | `feat(mobile): add the profile and settings sheets with the push opt-in` |
| P1.16 | Mentions, server and store | L2 | P1.7 | build, review | `mobile/t1-mentions` | `feat(mentions): record mentions per instance and count them on the client` |
| P1.17 | Composer pill and message actions | L2 | P1.12 | build, review, screen (layout subset) | `mobile/t2-composer-actions` | `feat(mobile): add the composer pill and the message action sheet` |
| P1.8 | Push triggers | L3 | P1.7, P1.16 | build, review | `mobile/t1-push-triggers` | `feat(push): send pushes for direct messages, mentions, calls and friend requests` |
| P1.18 | Inbox and mention badges | L3 | P1.11, P1.13, P1.14, P1.16 | build, review, screen (layout subset) | `mobile/t2-inbox-badges` | `feat(mobile): add the inbox sheet and mention badges` |

Screen tasks and their one screen spec each: P1.9 `packages/web/e2e/screens/skeleton.spec.ts`, P1.11 `packages/web/e2e/screens/space-panel.spec.ts`, P1.12 `packages/web/e2e/screens/chat.spec.ts`, P1.13 `packages/web/e2e/screens/messages.spec.ts`, P1.14 `packages/web/e2e/screens/profile-settings.spec.ts`, P1.17 `packages/web/e2e/screens/composer.spec.ts`, P1.18 `packages/web/e2e/screens/inbox.spec.ts`.

## Conventions

The plan states these conventions once. Every brief refers to them and none contradicts them.

**Screenshot helper.** P1.9 produces it, and every screen task uses it. `packages/web/e2e/screens/capture.ts` exports `SCREEN_WIDTHS = [360, 390, 430]` and `captureScreen(page, testInfo, area, screen, opts?: { locales?: ('de' | 'ru')[] })`. For each of the three widths, `captureScreen` sets the viewport width (the height comes from the project's device descriptor), waits for the screen to settle (fonts loaded, no running animation) and writes `packages/web/e2e/screenshots/<project>/<area>/<screen>@<width>.png`. It then switches the UI language to each locale in `opts.locales` (default both `'de'` and `'ru'`), writes `<screen>@360-<lang>.png` for each, and restores English. P1.9 adds `packages/web/e2e/screenshots/` to `.gitignore`. Screen names are kebab-case and are exactly the names the rubric maps. They are the names in the Screen ownership table below, and each name is unique across the phase; a screen name carries no required area prefix. The `area` argument of `captureScreen` is the base name of the task's spec file (`skeleton`, `space-panel`, `chat`, `messages`, `profile-settings`, `composer`, `inbox`). The fixture of P0.4 (`e2e/fixtures/instance.ts`) boots the seeded instance, and screen specs log in as `seed_alice` (I7) unless the brief says otherwise. One spec file is run with `pnpm --filter @backspace/web e2e e2e/screens/<name>.spec.ts`.

**Screen specs and the rubric.** Every screen task owns exactly one spec, named in the task index above, and adds its screens to the screen-to-reference map in `packages/web/src/mobile/rubric.md`. P1.9 writes the rubric with every capture of the Screen ownership table already mapped; a later task only corrects its own rows.

**Shared seeded instance.** `packages/web/playwright.config.ts` runs `workers: 1` and the fixture boots one seeded instance per worker, so every spec file of a project shares one database, in file order (`chat`, `composer`, `inbox`, `messages`, `profile-settings`, `skeleton`, `space-panel`). Three rules follow, and every screen brief applies them:
- A spec restores in `finally` everything it writes: it deletes the messages it posts, removes the reactions, friendships, requests, statuses and layout changes it makes, and ends every voice session and presence socket it opens.
- Opening a channel acknowledges it. Before a spec opens a channel it records `seed_alice`'s read state for it from the `readStates` of her `ready` payload, and in `finally` it restores that state with the WebSocket `mark_unread` event (`{ type: 'mark_unread', channelId, messageId }`), sending the recorded id, or `'0'` to delete a state the seed did not have. A spec that needs an unread state the seed lacks creates it the same way and removes it afterwards.
- Seeded state that another spec reads is never consumed. The bob-to-carol request is the only pending request and stays pending; a spec that accepts or declines creates its own request first. A fresh account has a username starting with `e2e_fresh_` plus the run id, is registered only after the spec's own discovery captures, and is deleted in `finally` through `DELETE /api/users/@me` (rate limited to three per fifteen minutes, so one fresh account per spec file). Discovery captures type a query (`seed`) that such names never match.

Seed facts every fixture relies on (I7, `packages/server/scripts/seed-dev.ts`): `seed_admin` owns both spaces and holds every bit, so fixtures that post, react or join voice use him. `seed_bob` is a Guest in Orbit Station: `@everyone` there grants only `VIEW_CHANNEL` and `READ_MESSAGE_HISTORY`, and `SEND_MESSAGES` and `CONNECT` come only from Crew, so he can read but not send or join voice there. Kobold Guild keeps the product-default `@everyone`, and its members are seed_admin, seed_alice and seed_carol. Alice has read states only for `#welcome` and `#general`, both at the last message.

**Shared files touched by several tasks.**
- `packages/web/src/locales/{en,de,ru}/mobile.json`: P1.9 creates one top-level subtree per area (`app`, `rail`, `spacePanel`, `messages`, `friends`, `chat`, `composer`, `messageActions`, `userBar`, `status`, `profile`, `settings`, `notifications`, `inbox`, `newMessage`, `spaceMenu`, `voice`, `search`) and keeps the existing `"you"` subtree for the old layout. Each later task adds keys only inside its own area's subtrees. I4 pins the `push` subtree (`push.dm`, `push.mention`, `push.call`, `push.friendRequest`, each with `title` and `body`), which P1.10 adds.
- `packages/web/src/components/ui/icons.tsx` (I5): a new glyph is inserted at the alphabetical position of its export name, never appended at the end, so parallel additions do not collide.
- `docs/systems/*.md`: a task adds or rewrites its own section and does not reflow paragraphs it does not own.

**Migrations.** `0014` is P1.1 (I1), `0015` is P1.7 (I4) and `0016` is P1.16 (I11). Each is generated with `pnpm --filter @backspace/server db:generate` after the previous one has merged. The last migration on the branch today is `0013_lucky_mysterio.sql` (verify before generating).

**Capability registry (I4).** P1.1 creates `packages/server/src/utils/capabilities.ts` and registers `message-nonce`; P1.7 registers `web-push`; P1.16 registers `mentions`. No task advertises another task's work.

**Placeholder component files.** P1.9 creates placeholder files for later areas (`home/Rail.tsx`, `home/SpacePanel.tsx`, `home/MessagesPanel.tsx`, `chat/ChatPane.tsx`, `chat/Composer.tsx`, `sheets/OwnProfileSheet.tsx`, `sheets/SettingsSheet.tsx`, `sheets/InboxSheet.tsx`, `screens/FriendsScreen.tsx`, and one per remaining `MobileScreen` and `MobileSheet` kind). They are complete, localised, designed empty-state components with their final export names and props, never TODO stubs. The owning later task replaces the file's content without touching `MobileApp.tsx`.

**Reference screenshots.** The reference screenshots in `/Users/jbraun/backspace-mobile/reports/design-reference/discord-2026-09` are private. A brief refers to them by file name only (`01-messages-home.png` and so on), never quotes any text visible in them, and never tells anyone to copy them.

**Desktop boundary.** Nothing under `packages/web/src/mobile/` is imported by desktop code (spec 4.5). The desktop layout does not change visibly.

## Screen ownership

Every named screen of spec 4.3 that P1 owns, with its owning task, its reference and the captures its screen spec writes. The capture names are the screen names of the Conventions; the area of each capture is its spec file's base name. P1.9 writes one `rubric.md` row per capture listed here; each owner corrects its own rows.

| Spec 4.3 screen | Owner | Reference | Captures (spec: screens) |
|---|---|---|---|
| Home frame: rail and panel layout, chat pager, floating user bar, pushed-screen and sheet stacks (placeholders) | P1.9 | `01-messages-home.png`, `03-space-channels-userbar.png`, `02-chat-dm.png`, `06-own-profile.png`, `07-settings-hub.png`; 4.3 Home, Chat, User bar, Inbox and Friends bullets | `skeleton.spec.ts`: `home-messages`, `home-space`, `home-space-unavailable`, `chat-pane`, `chat-members-placeholder`, `sheet-own-profile`, `sheet-settings-stacked`, `sheet-status`, `sheet-inbox`, `screen-friends` |
| Home: space rail (Messages button, instance groups, folders, add-space, explore, space long-press sheet) | P1.11 | 4.3 Home bullet; `03-space-channels-userbar.png` | `space-panel.spec.ts`: `rail-folder-collapsed`, `rail-folder-expanded`, `rail-no-spaces`, `space-action-sheet`, `add-space-sheet` |
| Space panel (header, search field, invite, categories, channel and voice rows, channel long-press sheet) | P1.11 | `03-space-channels-userbar.png`; 4.3 Space panel bullet | `space-panel.spec.ts`: `home-space-panel`, `home-space-panel-voice`, `home-space-panel-collapsed`, `home-space-panel-loading`, `home-space-panel-error`, `home-space-panel-empty`, `channel-action-sheet` |
| Space sheet | P1.11 | 4.3 Space panel bullet | `space-panel.spec.ts`: `space-sheet` |
| Messages panel (online-friends row, DM rows, DM long-press sheet) | P1.13 | `01-messages-home.png`; 4.3 Messages panel and Sheets bullets | `messages.spec.ts`: `messages-panel`, `messages-panel-empty`, `messages-panel-loading`, `messages-panel-error`, `dm-action-sheet` |
| Messages panel local filter | P1.13 | 4.3 Search bullet | `messages.spec.ts`: `messages-panel-filter` |
| New-message sheet | P1.13 | 4.3 Messages panel bullet | `messages.spec.ts`: `new-message-sheet`, `new-message-sheet-search`, `new-message-sheet-empty` |
| Friends screen (Online, All, Pending, Add) | P1.13 | 4.3 Friends bullet | `messages.spec.ts`: `friends-online`, `friends-online-empty`, `friends-all`, `friends-pending`, `friends-add`, `friends-add-results`, `friends-loading`, `friends-error` |
| User bar | P1.14 (frame P1.9, badge P1.18) | `03-space-channels-userbar.png` | `profile-settings.spec.ts`: `user-bar` |
| Status sheet | P1.14 | 4.3 User bar bullet | `profile-settings.spec.ts`: `status-sheet`, `status-sheet-error` |
| Own profile sheet | P1.14 | `06-own-profile.png` | `profile-settings.spec.ts`: `own-profile`, `own-profile-empty` |
| Settings sheet hub with search | P1.14 | `07-settings-hub.png`; 4.3 Settings bullet | `profile-settings.spec.ts`: `settings-hub`, `settings-hub-admin`, `settings-search`, `settings-search-empty` |
| Settings: Notifications page (message sounds, push opt-in) | P1.14 | `08-settings-account.png` | `profile-settings.spec.ts`: `settings-notifications`, `settings-notifications-on`, `settings-notifications-denied`, `settings-notifications-unsupported`, `settings-notifications-error` |
| Settings: hosted pages (interim until P2.9), About, Licences | P1.14 | `08-settings-account.png`; 4.3 Settings bullet | `profile-settings.spec.ts`: `settings-hosted-page`, `settings-about`, `settings-licences` |
| Log-out confirmation | P1.14 | 4.3 Sheets bullet | `profile-settings.spec.ts`: `logout-confirm` |
| Chat pane (header variants, message list, dividers, jump pill, states) | P1.12 | `02-chat-dm.png`; 4.3 Chat bullet | `chat.spec.ts`: `chat-dm`, `chat-group-dm`, `chat-channel`, `chat-channel-unread`, `chat-mention`, `chat-jump-pill`, `chat-loading`, `chat-error`, `chat-empty` |
| Members pane (members grouped by role) | P1.12 | 4.3 Chat bullet | `chat.spec.ts`: `chat-members`, `chat-members-group-dm`, `chat-members-loading` |
| Composer pill (reply and edit bars, mention, attach, emoji and GIF sheets, typing indicator) | P1.17 | `02-chat-dm.png`; 4.3 Chat bullet | `composer.spec.ts`: `composer-dm`, `composer-text`, `composer-channel`, `composer-reply`, `composer-edit`, `composer-mention`, `composer-mention-empty`, `composer-attach-sheet`, `composer-staged`, `composer-upload-error`, `composer-emoji-sheet`, `composer-gif-sheet`, `composer-gif-loading`, `composer-gif-error`, `composer-no-permission`, `composer-typing` |
| Message action sheet, swipe to reply, delete confirmation | P1.17 | 4.3 Chat and Sheets bullets | `composer.spec.ts`: `message-actions`, `message-actions-other`, `message-delete-confirm`, `message-swipe-reply` |
| Inbox sheet (Mentions, Requests) | P1.18 | 4.3 Inbox bullet | `inbox.spec.ts`: `inbox-mentions`, `inbox-mentions-empty`, `inbox-mentions-loading`, `inbox-mentions-error`, `inbox-requests`, `inbox-requests-empty`, `inbox-requests-loading`, `inbox-request-error`, `inbox-no-mentions-capability` |
| Badges (bell, rail, channel rows, chat back arrow, settings close) | P1.18 | `03-space-channels-userbar.png`, `02-chat-dm.png`, `07-settings-hub.png` | `inbox.spec.ts`: `user-bar-badge`, `rail-badges`, `space-panel-badges`, `chat-back-badge`, `settings-close-badge` |

The spec 4.3 screens that belong to P2 are the voice sheet and full-screen voice, the native settings pages other than Notifications and the hosted admin surfaces, search, channel info, the members screen, group DM info, the folder sheet, explore, join, invite, other users' profile sheet, connected instances, the instance picker and the call ringing screen. Until then P1.9's placeholders stand for them.

---

## P1.1: Message nonce, server and shared

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | mobile/t1-nonce-server |
| Commit subject | feat(server): make message creation idempotent with a client nonce |
| Packages touched | `packages/shared`, `packages/server` |

**Goal.** A repeated `POST` of a space or DM message carrying the same client nonce returns the message the first attempt created (200) instead of creating a second one (201 stays for the first creation), and the nonce travels on every message payload, on the `message_created` and `dm_message_created` broadcasts and on the DM relay event so a replica stores it too. The task also creates the capability registry and advertises `message-nonce` on `GET /api/instance/info`. It implements spec section 3 T1a (server half) and the I4 registry, master plan row P1.1; the client half is P1.2.

**Files.**
- Create: `packages/server/src/utils/capabilities.ts`; `packages/server/drizzle/0014_<generated>.sql` plus `packages/server/drizzle/meta/0014_snapshot.json` and the `_journal.json` entry, all from `pnpm --filter @backspace/server db:generate` (never hand-written); the test files listed below.
- Modify (verified on the branch): `packages/shared/src/types.ts` (`Message` :206, `DmMessage` :329, `CreateMessageRequest` :586, `CreateDmMessageRequest` :649, `InstanceInfoResponse` :799, `FederationRelayEvent.message` :1002); `packages/server/src/db/schema.ts` (`messages` :81, `dmMessages` :170); `packages/server/src/routes/messages.ts` (`buildMessageWithUser` :173, POST handler :304, `201` at :422, `messageRoutes` :212); `packages/server/src/routes/dm.ts` (`buildDmMessageWithUser` :176, POST `/api/dm/:id/messages` :2478, `201` at :2568); `packages/server/src/ws/events.ts` (`getMessageWithUser` :54, which builds its own payload); `packages/server/src/utils/federationOutbox.ts` (`queueDmRelay` :448, `buildRelayPayload` :548); `packages/server/src/routes/federation/events/dmMessages.ts` (`processCreateEvent` :15, insert :127); `packages/server/src/routes/instance.ts` (:9); `packages/server/src/routes/instance.test.ts`; `docs/systems/api.md`, `database.md`, `websocket.md`, `dm-system.md`, `federation.md`.
- Delete: none.

**Interfaces consumed.** none

**Interfaces produced.** I1, all of it:

```ts
// packages/shared/src/types.ts
export interface CreateMessageRequest { content: string; attachments?: string[]; replyToId?: string; nonce?: string }
export interface CreateDmMessageRequest { content?: string; attachments?: string[]; replyToId?: string; nonce?: string }
// Message and DmMessage payloads gain: nonce?: string
```

```text
- Columns: `messages.client_nonce TEXT NULL`, `dm_messages.client_nonce TEXT NULL`; unique indexes `messages_user_nonce_idx (user_id, client_nonce)` and `dm_messages_user_nonce_idx (user_id, client_nonce)`. Migration generated with `pnpm --filter @backspace/server db:generate`; it is ordinal `0014` (the last one on `main` is `0013_lucky_mysterio.sql`). The push migration in I4 is `0015` and its task waits for this one.
- Server: on unique violation, select the existing row and reply `200` with it; first creation stays `201`. Attachment ids on a repeat that are not on the existing message are ignored.
- WebSocket `message_create` payload and the DM relay event carry `nonce`.
```

I4, the registry line only (P1.7 registers `web-push`, P1.16 `mentions`):

```text
`InstanceInfoResponse` gains `capabilities?: string[]`. The server builds the list from a registry in `packages/server/src/utils/capabilities.ts` (`registerCapability(name)`, `listCapabilities()`); P1.1 registers `message-nonce`, P1.7 registers `web-push`, so no task advertises another task's work. Absent means unsupported.
```

The I1 client bullet (`chatStore.sendMessage`, reconciliation) belongs to P1.2 and is not built here.

**Tests to add** (test-first; server tests are colocated in `src/` except the two-instance suite):
- `packages/server/src/routes/messages.nonce.test.ts`: first POST with a nonce answers 201; a second POST with the same nonce answers 200 with the same `id`, creates no second row, emits no second `message_created`, queues no second embed resolution; the repeat succeeds although its attachment ids were already linked by the first attempt, and extra attachment ids on the repeat stay unlinked; the 201 body and the `message_created` broadcast (spy on `connectionManager.sendToChannel`, as `messages.broadcastAudience.test.ts` does) carry `nonce`; two different users may use the same nonce; a nonce over 64 characters or outside the accepted alphabet answers 400 `validation_failed` and inserts nothing; a repeat whose earlier message sits in a different channel answers 400 `validation_failed`; a POST without a nonce behaves exactly as today; the unique index rejects a raw duplicate `(user_id, client_nonce)` insert and accepts any number of NULL nonces.
- `packages/server/src/routes/dm.nonce.test.ts`: the same matrix for `POST /api/dm/:id/messages`, the `dm_message_created` broadcast, and exactly one relay queued on a repeat.
- `packages/server/src/utils/federationOutbox.nonce.test.ts`: `buildRelayPayload` carries `nonce` when the message has one and omits the key when it has none (pattern of `federationOutbox.systemType.test.ts`).
- `packages/server/src/routes/federation/events/dmMessages.nonce.test.ts`: `processCreateEvent` stores a valid relayed nonce in `client_nonce`; stores NULL for a malformed nonce; stores NULL when the replicated author already holds that nonce on a different source message; an old peer's event without the field still inserts.
- `packages/server/test/federation-e2e-nonce.test.ts`: two-instance round trip with `bootTwoInstances()` from `test/helpers/twoInstanceHarness.ts`: a DM sent on A with a nonce arrives on B with the same `nonce` in B's REST history and in B's `dm_message_created`.
- `packages/server/src/utils/capabilities.test.ts`: registration is idempotent, `listCapabilities()` returns a sorted copy the caller cannot mutate.
- `packages/server/src/routes/instance.test.ts`: `capabilities` is an array and contains `message-nonce` once `messageRoutes` is registered.

**Docs to update.**
- `database.md`, sections `messages` and `dm_messages`: the `client_nonce` column, the unique index, migration `0014`.
- `api.md`, sections Messages, DMs and Instance: `nonce?` on both POST bodies, the 200-on-repeat rule, the `validation_failed` cases, `capabilities` on `/instance/info` and what "absent" means.
- `websocket.md`, Server to Client Messages and DM Messages tables: `nonce` on the payloads; a note that the client-to-server `message_create` and `dm_message_create` events take no nonce and REST is the idempotent path.
- `dm-system.md`, Message Operations, Send Message: request field and repeat semantics.
- `federation.md`, section 4 DM Message Relay (next to "Optional `message.type` field"): the optional `message.nonce` field, how a replica stores it, collision handling, old-peer compatibility.

**Acceptance criteria.**
- [ ] `pnpm typecheck` at the root exits 0; `pnpm --filter @backspace/server test -- --maxWorkers=2` exits 0 (read the exit code, not the list).
- [ ] `ls packages/server/drizzle` shows exactly one new migration, ordinal `0014`, adding two nullable columns and the two indexes named as in I1, and nothing else.
- [ ] `curl -s localhost:3005/api/instance/info` under `pnpm dev` shows `"capabilities":["message-nonce"]`.
- [ ] A repeated POST returns the first message's `id` with status 200 and `SELECT count(*)` on the table rises by one, not two.
- [ ] No `message_created`, `dm_message_created`, relay or embed work runs for a repeat.
- [ ] Existing server suites pass unchanged, including `messages.replyAuthorization.test.ts` and the federation e2e suites.
- [ ] Nothing in `packages/web` changes.

**Notes.**
- Order inside both POST handlers is the main pitfall: the attachment check (messages.ts :351-363, dm.ts :2518-2529) rejects attachments already linked to a message, so a retry after a successful first attempt would fail with `attachment_invalid`. Decision: validate the nonce, then look up `(user_id, client_nonce)` right after the channel resolves and the caller is still allowed to see it (`VIEW_CHANNEL` for a space channel, `isDmMember` for a DM), before the `SEND_MESSAGES`, content and attachment checks. A found row in the same channel is hydrated and returned with 200. The unique index is the backstop: a `SQLITE_CONSTRAINT_UNIQUE` on the nonce index inside the insert transaction rolls back the attachment links and falls through to the same lookup and 200.
- Decisions recorded: the accepted nonce is 1 to 64 characters of `[A-Za-z0-9_-]` (a UUID fits); a bad nonce or a cross-channel collision is 400 `validation_failed`, an existing code, so no new `ErrorCode` or catalog entry is needed; a repeat with different content still returns the stored message (idempotency key semantics); `nonce` is present on a payload only when the row has one.
- Index form: the existing `idx_dm_messages_source_unique` (schema.ts :189) is a partial unique index with `.where(...)`. Use the same form with `client_nonce IS NOT NULL`. The names are the I1 names, not the repository's usual `idx_` prefix, because the master plan wins on contracts.
- The repository's broadcast events are `message_created` and `dm_message_created` (messages.ts :413, dm.ts `broadcastDmMessage` :258). I1 and spec T1a say `message_create`, which in the repository is the client-to-server event (types.ts :400, handled in `ws/events.ts` :138 and :227). The web client never sends it (no hit in `packages/web/src`). I1's bullet is read as the broadcast payload. The client-to-server create events stay without a nonce and insert NULL.
- `ws/events.ts` `getMessageWithUser` (:54) builds a payload without `buildMessageWithUser`. Route it through `buildMessageWithUser` so one builder carries `nonce`.
- Relay: add `nonce?: string` to `FederationRelayEvent['message']` and to `buildRelayPayload`'s input. The update event (`queueDmRelay(..., 'update')`) carries it harmlessly, and the receiver's update path never rewrites `client_nonce`.
- Registry: `registerCapability('message-nonce')` is called from the `messageRoutes` plugin body, so an instance advertises it exactly when the idempotent routes are mounted. `capabilities` is always present in this server's reply (an empty array when nothing registered). `utils/federationRecovery.ts` reads only `instanceId`, so peers are unaffected.
- Migration 0014 is generated after rebasing on the integration branch; P1.7 generates 0015 only after this task has merged.

---

## P1.3: Home origin module and sweep

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | mobile/t1-home-origin |
| Commit subject | refactor(web): resolve the home instance through one origin module |
| Packages touched | `packages/web` |

**Goal.** Every place the web client resolves the home instance (the empty-origin sentinel, the API base, the WebSocket URL, identity host checks, invite links and home-origin asset URLs) goes through `packages/web/src/platform/homeOrigin.ts`, so a shell can later install a provider that points the client at an instance other than the page's own origin. On web and desktop nothing changes. It implements spec section 3 T1b and ADR D2, master plan row P1.3.

**Files.**
- Create: `packages/web/src/platform/homeOrigin.ts`; the test files below.
- Modify (all under `packages/web/src/`, all verified on the branch; each listed `window.location` line is a home-origin read and is swept):
  - `utils/`: `assetUrls.ts` (first), `identity.ts` (:44, :99, :167, :195, :196, doc comments :79, :95, :133), `inviteParser.ts` (:31, :52), `tusUrl.ts` (:15, :26), `imageActions.ts` (:6).
  - `api/client.ts` (:895 the `api` singleton's `'/api'`, :901 `createApiClient`); `hooks/useWebSocket.ts` (:116-120 `buildWsUrl('')`).
  - `stores/`: `instanceStore.ts` (:124, :149, :202, :380, :857, :1017, :1369), `spaceStore.ts` (:600, :1362).
  - `components/`: `JoinPage.tsx` :184, `chat/FriendsPage.tsx` :537, `chat/Message.tsx` :327 and :333, `layout/SpaceSidebar.tsx` :650, `layout/MobileSpacesScreen.tsx` :384, `modals/InviteModal.tsx` :181, `modals/ConnectedInstances.tsx` :1400, `modals/settingsPanels/AccountPanel.tsx` :116, `modals/settingsPanels/DesktopPanel.tsx` :254.
  - Relative `/api/uploads/` literals in `components/`: `ui/Avatar.tsx` :92, `ui/AvatarStack.tsx` :70, `chat/AttachmentRenderer.tsx` :50 and :177, `chat/ExplorePage.tsx` :241 and :244, `chat/FriendsPage.tsx` :704 and :707, `layout/SpaceSidebar.tsx` :133, :207 and :462, `layout/MobileSpacesScreen.tsx` :722, `layout/MobileYouScreen.tsx` :20 and :21, `layout/MobileDmsScreen.tsx` :36 and :113, `layout/MobileFolderSheet.tsx` :141, `modals/ExploreSpacePreviewCard.tsx` :30, `modals/spaceSettingsPanels/OverviewPanel.tsx` :521.
  - Outside `src/`: `docs/systems/client-federation.md`; `docs/superpowers/plans/2026-09-15-mobile-run-master.md` (the one I2 prose sentence named in Notes, nothing else).
- Delete: none.

**Interfaces consumed.** none

**Interfaces produced.** I2, all of it:

```ts
// packages/web/src/platform/homeOrigin.ts
export interface HomeOriginProvider { origin(): string }
export function setHomeOriginProvider(p: HomeOriginProvider | null): void
export function homeOrigin(): string          // 'https://chat.example'
export function homeHost(): string            // 'chat.example'
export function homeApiBase(): string         // 'https://chat.example/api'  (on web: '/api')
export function homeWsUrl(): string           // 'wss://chat.example/ws'
export function homeAssetUrl(pathOrFilename: string): string  // a bare filename becomes '/api/uploads/<name>'; a path starting with '/' is kept; on a shell the result is made absolute against homeOrigin(); on web it is returned as the relative path
```

```text
On web and desktop `homeApiBase()` returns `'/api'` and `homeAssetUrl` returns its input unchanged, so no behaviour changes. In a shell the provider is installed by `platform/shell.ts` before the app mounts.
```

I2 contradicts itself, and the signature comment is authoritative: a bare filename becomes `/api/uploads/<name>` on web too. "Returns its input unchanged" means no behaviour change at today's render sites, which already add that prefix themselves. In the same commit this task rewrites that prose sentence of the I2 block in the master plan to say so, and changes nothing else in the block.

One name this plan pins beyond the master plan, for P1.11 to P1.14: `utils/assetUrls.ts` exports `assetSrc(value: string, origin?: string): string`, the render-side helper. Absolute `http(s):`, `blob:` and `data:` values pass through. With origin `''` (the default) it returns `homeAssetUrl(value)`; for any other origin it returns `resolveAssetUrl(value, origin)`. Every render site that builds an upload URL goes through it or through a shared component (`Avatar`, `AvatarStack`) that does.

**Tests to add** (test-first):
- `packages/web/src/platform/homeOrigin.test.ts`: with no provider, every function mirrors `window.location` on each call (not cached at import): `homeApiBase()` is `'/api'`, `homeWsUrl()` picks `ws:` or `wss:` from the page protocol, `homeAssetUrl` maps a bare filename to `/api/uploads/<name>` and keeps `/`-paths, `http(s):`, `blob:` and `data:` URLs unchanged. With a provider returning `https://example.test/` (trailing slash): `homeOrigin()` is `https://example.test`, `homeHost()` `example.test`, `homeApiBase()` `https://example.test/api`, `homeWsUrl()` `wss://example.test/ws`, and `homeAssetUrl('a.png')` `https://example.test/api/uploads/a.png`. A provider with a port keeps the port in `homeHost()`. `setHomeOriginProvider(null)` restores the default.
- `packages/web/src/platform/homeOrigin.shell.test.tsx`: boots the client pieces with the provider set to `https://example.test` and asserts:
  - the home `api` singleton requests `https://example.test/api/...` (mocked `fetch`), even though the provider was installed after `api/client.ts` was imported;
  - the home WebSocket connection opens `wss://example.test/ws` (mocked `WebSocket`);
  - `isSelf` and `canonicalUserMatch` treat `homeInstance: 'example.test'` as home, and `resolveUserOrigin` returns `''` for it;
  - `Avatar` renders `src="https://example.test/api/uploads/a.png"` for `src="a.png"`, and `attUrlOf` does the same for an attachment.
- `packages/web/src/platform/homeOrigin.sweep.test.ts`: a guard that reads every non-test file under `src/` and fails on `window.location.(origin|host|hostname|protocol)` outside `platform/homeOrigin.ts` and an explicit allow-list (the `VideoEmbed.tsx` page-origin parameter), and on a relative `'/api/'` string or template literal outside `platform/homeOrigin.ts`, `api/client.ts` and `utils/tusUrl.ts` (whose `/api/files/` path is always resolved against an explicit origin); comment lines are ignored.
- Extend `utils/tusUrl.test.ts` and `utils/inviteParser.joinUrl.test.ts` with a provider case. Every existing web test passes unchanged.

**Docs to update.** `docs/systems/client-federation.md`, section 3 Origin-Aware Routing: a new subsection "Home origin resolution" after "Origin String Convention" covering the module and its provider, that `''` still means home and only its resolution moved, relative forms on web and absolute ones under a provider, the lazy API base, and what deliberately stays on `window.location`.
Also correct the attach-proof sentence at :522, which says `window.location.host` while the code passes a hostname.

**Acceptance criteria.**
- [ ] `pnpm typecheck` exits 0; `pnpm --filter @backspace/web test -- --maxWorkers=2` exits 0; `pnpm --filter @backspace/web build` exits 0.
- [ ] `grep -rnE "window\.location\.(origin|host|hostname|protocol)" packages/web/src --include='*.ts' --include='*.tsx' | grep -v '\.test\.' | grep -vE ':[0-9]+:[[:space:]]*(//|\*|/\*)'` lists only `platform/homeOrigin.ts` and `components/chat/embeds/VideoEmbed.tsx`. Comment lines are excluded, as the sweep test excludes them. A comment that names `window.location` (`utils/crossStoreResolvers.ts:79`, `components/chat/SpaceInviteCard.tsx:75`, `stores/instanceStore.ts:379`) is reworded only where the sweep changes the code it describes.
- [ ] `homeOrigin.sweep.test.ts` passes, and a hand-reviewed `grep -rn "/api/" packages/web/src` (tests excluded) shows only `platform/homeOrigin.ts`, `api/client.ts`, `utils/tusUrl.ts` and comments.
- [ ] Under `pnpm dev` the web client logs in, loads avatars, attachments and space icons, and opens its WebSocket exactly as before; the Network panel shows the same relative `/api/...` requests.
- [ ] The Playwright smoke (`pnpm --filter @backspace/web e2e`) passes on both projects.
- [ ] No file under `packages/web/src/mobile/` is created or imported.

**Notes.**
- Stays on `window.location`, by decision:
  - navigation (`window.location.href = '/login'` in `api/client.ts` :890 and `DeleteAccountModal.tsx` :93, `JoinPage.tsx` :196);
  - `pathname`, `search` and history reads (`api/client.ts` :887, `spaceStore.ts` :1277, `dmOriginFailover.ts` :119-124, `i18n/index.ts` :71, `dev/telemetry-ask-preview.tsx`);
  - reloads (`main.tsx` :73, `SwUpdatePrompt.tsx` :16);
  - `VideoEmbed.tsx` :40, because YouTube's `origin=` parameter must name the embedding page, not the instance.
- Bundled static assets stay relative because they ship inside a shell's `webDir`: `/sounds/` in `audio/AudioManager.ts` :174, `/icons/` in `platform/notifications.ts` :26 and `SpaceSidebar.tsx` :116, and `/fonts/` in `globals.css`.
- The `api` singleton is constructed at module load with `'/api'` (client.ts :894), before a shell could install its provider. Make the base a resolver read per request, with the home singleton and `createApiClient('')` both reading `homeApiBase()`. `uploads.url` (:569) then follows automatically.
- `utils/assetUrls.ts`: the stores call `resolveAssetUrl` with `''` and keep bare filenames in state, which the edit panels send back to the server. Leave that data path and the early returns of `normalizeUserAssets` and `normalizeMessageAssets` unchanged. Add the render-side rule here: `assetSrc` (pinned under Interfaces produced), which `AvatarStack.resolveIconSrc`, `Avatar`, `attUrlOf` and the other copies of the `startsWith('http') || startsWith('/') ? x : '/api/uploads/' + x` pattern delegate to, built on `homeAssetUrl`. I2 does not mention absolute, `blob:` or `data:` inputs. They pass through unchanged, because `Avatar.tsx` :91 relies on that for crop previews.
- Hostname versus host: `AccountPanel.tsx` :116 and `instanceStore.ts` :149 read `hostname` (no port). Keep that semantics by taking the hostname of `homeOrigin()`, not `homeHost()`.
- Mode rule: "on a shell" means a provider is installed. The default provider gives relative `/api` forms; an installed provider gives absolute ones. The provider's value is reduced to its URL `origin`; an unparsable value throws an error naming it (the provider validates first, in P2.3). `platform/shell.ts` is P2.3's file and is not created here.
- ADR D2 says "about forty places". The list above is the verified set on `2316b1c5`. Rebase before starting and rerun both greps, because L0 siblings (P1.9 moves `useDragToClose` imports in `MobileFolderSheet.tsx`, P1.15 edits chat components) may shift line numbers.
- The empty-origin sentinel convention (`''` is home) and `getChannelOrigin` do not change. `utils/originIdentity.ts` is P1.15's new file and is not touched here.

---

## P1.4: MediaPlane interface and BrowserMediaPlane

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | mobile/t1-media-plane |
| Commit subject | feat(web): add the media plane interface and its browser implementation |
| Packages touched | `packages/web` |

**Goal.** Define the `MediaPlane` interface the shells will implement, a complete `BrowserMediaPlane` over `livekit-client`, and `selectMediaPlane()`, with tests against a mocked `Room`. Nothing consumes the plane yet: P1.5 moves `useLiveKit` onto it. It implements the first half of spec section 3 T1c (ADR D4), master plan row P1.4.

**Files.**
- Create: `packages/web/src/media/MediaPlane.ts` (the spec interface plus the I3 names), `BrowserMediaPlane.ts`, `selectMediaPlane.ts`, and `livekitRoom.ts` (the Room helpers moved out of the hook, see Notes), all in `packages/web/src/media/`; the test files below.
- Modify: `packages/web/src/hooks/useLiveKit.ts`, only to import the moved helpers (`destroyRoom` :165, `republishMicrophone` :181, the Room options at :678); `docs/systems/voice.md`.
- Delete: none.

**Interfaces consumed.** none

**Interfaces produced.** I3, the lines this task builds (the `ShellMediaPlane` line is P3, the `tiles.ts` and `identity.ts` lines are P1.5):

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
  dataReceived: (d: { fromIdentity: string; payload: Uint8Array }) => void
  micPermissionDenied: () => void
  audioFocusLost: () => void
  error: (e: { code: string; message: string }) => void
}
export interface BrowserMediaExtensions { room: import('livekit-client').Room }
// packages/web/src/media/BrowserMediaPlane.ts   export class BrowserMediaPlane implements MediaPlane; export function getActiveRoom(): Room | null
// packages/web/src/media/selectMediaPlane.ts    export function selectMediaPlane(): MediaPlane
```

```text
- `participantId` in every MediaPlane method and event is the LiveKit identity string (`participant.identity`), the same key `setStreamSubscription` and the deafen and viewer-detection protocols use today; `trackId` is the track sid. `dataReceived` therefore carries `fromIdentity`, and discrimination between the deafen and viewer-detection payloads stays by parsing, since neither uses a topic today.
- The `capabilities` flags `camera`, `screenShare`, `videoTiles` and `stats` describe what is reachable through `browser()`; the shell plane reports them `false`. Screen share keeps the existing API in `utils/screenShare.ts` (`publishScreenShare(room, stream)`, `stopScreenShare(room)`, `republishScreenShare`, `changeScreenShare` and the rest), called with `browser().room`. Camera selection and the local video track stay on the existing code paths in `useLiveKit.ts`, guarded by `capabilities.camera`.
```

The `MediaPlane` and `AudioProcessingOptions` interfaces themselves are spec section 3 T1c, lines 200-230 of the spec, copied verbatim with `export` added (the spec block declares them without it).

**Tests to add** (test-first; mock `livekit-client`'s `Room` and `../audio/AudioManager` the way `hooks/useLiveKit.capture.test.ts` does):
- `packages/web/src/media/BrowserMediaPlane.test.ts`, asserting:
  - lifecycle: `connect` builds one `Room` with the options `useLiveKit` uses today, connects with the given URL and token, applies `processing` to `AudioManager`, and publishes the microphone only when `micEnabled` and not `deafened`; a second `connect` disconnects the first room; a failed `connect` rejects, emits `connectionState` `disconnected` with a reason and leaves `getActiveRoom()` null; `disconnect` clears `getActiveRoom()` and removes every listener.
  - events: each `RoomEvent` maps to its `MediaPlaneEvents` entry with identities as ids and sids as track ids; `on` returns a working unsubscribe; `sendData` passes `reliable` and `to` as destination identities.
  - devices: `setAudioInput` republishes through the AudioManager pipeline and never calls `switchActiveDevice`; a `NotAllowedError` from `AudioManager.setInputDevice` emits `micPermissionDenied` and leaves the plane connected as a listener.
  - video and extensions: `setVideoSubscription` toggles the named publication; `attachVideo` with an element returns a working detach and with a `{ rect }` target rejects; `browser()` returns the live room.
- `packages/web/src/media/selectMediaPlane.test.ts`: returns a `BrowserMediaPlane`, the same instance on every call.
- A compile-time assignment in the plane test proves `BrowserMediaPlane` satisfies `MediaPlane`.
- `hooks/useLiveKit.capture.test.ts` and every other voice test pass unchanged.

**Docs to update.** `docs/systems/voice.md`: a new section "Media plane" before "Audio Processing" covering the interface and its scope, `participantId` as the identity, the capability flags, `browser()` as the only route to screen share, camera and stats, what each browser-plane method maps to, and that no caller uses the plane until P1.5, which extends the section.

**Acceptance criteria.**
- [ ] `pnpm typecheck` exits 0; `pnpm --filter @backspace/web test -- --maxWorkers=2` exits 0; `pnpm --filter @backspace/web build` exits 0.
- [ ] `grep -rn "media/" packages/web/src --include='*.ts*' | grep -v "src/media/"` shows only `hooks/useLiveKit.ts` importing `media/livekitRoom`; nothing imports `BrowserMediaPlane` or `selectMediaPlane` outside `src/media/` and its tests.
- [ ] `useLiveKit.ts` behaviour is unchanged: the diff there is the import of the moved helpers and the removal of their old bodies, nothing else.
- [ ] Joining a voice channel under `pnpm dev` with the LiveKit dev server (`scripts/mobile/livekit-dev.sh start`) still connects, publishes the microphone, mutes and leaves as before.
- [ ] `MediaPlane.ts` contains the spec interface verbatim apart from `export`, and every I3 name above.

**Notes.**
- The helpers move to `media/livekitRoom.ts` with the same signatures and behaviour so the hook and the plane share one copy. The helpers are `destroyRoom`, `republishMicrophone(r, lastMicGenRef)` and a named constant for the Room options at :678 (`adaptiveStream`, `dynacast`, `publishDefaults` with `h264` and simulcast). The plane keeps its own generation counter object for `republishMicrophone`. `vi.mock('../audio/AudioManager')` in the existing tests still applies, because mocks are keyed by module, not by importer.
- Method mapping, by decision:
  - microphone and devices: `setMicEnabled(false)` keeps the publication and calls `setMicrophoneEnabled(false)`, as the hook does (voice.md "Input pipeline, republish, never `switchActiveDevice`"); `setAudioInput` calls `AudioManager.setInputDevice` and then `republishMicrophone`; `setAudioOutput` calls `AudioManager.setOutputDevice`; `setInputVolume` calls `AudioManager.setInputVolume`; `setProcessing` calls `setVoiceProcessing` and `setRnnoiseEnabled`; `listAudioDevices` filters `navigator.mediaDevices.enumerateDevices()`.
  - events: `audioDevicesChanged` follows `devicechange` while connected; `dataReceived` from the server (no participant) carries `fromIdentity: ''`; `audioFocusLost` is never emitted by the browser plane (a shell concept, and the doc comment says so); `error` codes are `connect_failed`, `publish_failed` and `device_failed`.
- Levels use `voiceStore`'s 0 to 200 scale, where 100 is unity (voiceStore.ts :46-47; `AudioManager.setInputVolume` divides by 100).
- The audible remote mix on the browser is `components/voice/GlobalAudioRenderer.tsx` (Web Audio gain nodes fed from `voiceStore`), and this task does not change it. `setDeafened`, `setOutputVolume` and `setParticipantVolume` apply what the hook applies today: the SDK participant volume, 0 while deafened as at useLiveKit.ts :921, and output times participant level otherwise, plus muting the microphone publication while deafened. They add no second audible path. P1.5 decides how the renderer reads levels.
- Capabilities: `camera`, `videoTiles`, `audioProcessing` and `stats` are true. `screenShare` is `isScreenCaptureSupported()` from `utils/screenShare.ts` :281. `outputSelection` is true when `AudioContext.prototype.setSinkId` exists, the check `AudioManager` uses at :135.
- `getActiveRoom()` in `BrowserMediaPlane.ts` returns the room of the connected browser plane. The hook's own `_activeRoom` (useLiveKit.ts :42, :66) stays until P1.5 re-exports the plane's function (I3 naming rules).
- `selectMediaPlane()` shell branch, where spec and master plan meet the repository: spec T1c says it returns the shell plane when `window.backspaceShell?.media` exists. The shell plane is P3.4 (I3), and `window.backspaceShell` is declared by P2.3's `platform/shellContract.ts`, which must stay byte-identical with the shell copy (I6), so neither can be written here. Decision: the selector memoises one `BrowserMediaPlane` per page and is structured as a single branch point; P3.4 adds the shell branch and its test. A WebView has WebRTC, so the browser plane is a working plane in a shell until then.
- The data channel protocols (deafen, viewer detection, `docs/systems/sounds.md`) pass through `sendData` and `dataReceived` unchanged, with no topic.

---

## P1.6: Push crypto, VAPID and sender

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | mobile/t1-push-crypto |
| Commit subject | feat(server): add web push encryption, vapid signing and a sender |
| Packages touched | `packages/shared`, `packages/server` |

**Goal.** The server can encrypt a push payload per RFC 8291 (`aes128gcm`, proven against the RFC 8291 appendix A vector), sign RFC 8292 VAPID authorisation, and deliver one push per RFC 8030 to a subscription endpoint. It enforces the 4096-byte body cap from spec section 9 and I4, and reports each outcome so the caller can keep subscription health. Storage, routes and key minting are P1.7; triggers are P1.8. It implements the crypto and sender part of spec section 3 T1d, master plan row P1.6, all on Node `crypto` with no new dependency.

**Files.**
- Create: `packages/server/src/push/vapid.ts`, `encrypt.ts`, `payload.ts`, `endpointPolicy.ts` and `sender.ts` with the tests below; `docs/systems/push.md`.
- Modify: `packages/shared/src/types.ts` (a new "Push Types" section appended after `TelemetryStatus`, the last declaration today, so it cannot collide with P1.1's edits); `CLAUDE.md` (one subsystem-table row for `push.md`, inserted directly after the `voice.md` row at line 157).
- Delete: none.

**Interfaces consumed.** none

**Interfaces referenced (built later).** P1.7 (L1) builds the route and the table below. This task leaves room for them: `generateVapidKeys` returns the key in the route's format, and the sender's outcomes map onto `failure_count` and row removal through the ledger, which P1.7 implements on the table.

```text
| GET | `/api/push/vapid-public-key` | none | `{ publicKey: string }` (base64url, uncompressed P-256 point) |
Table `push_subscriptions`: `id TEXT PK`, `user_id TEXT FK users`, `endpoint TEXT UNIQUE`, `p256dh TEXT`, `auth TEXT`, `transport TEXT`, `device_id TEXT`, `device_label TEXT`, `created_at INTEGER`, `last_used_at INTEGER NULL`, `failure_count INTEGER DEFAULT 0`.
```

**Interfaces produced.** I4, the payload and the size cap (the types go into `packages/shared/src/types.ts` so the service worker of P1.10 imports the same shape):

```ts
export type PushKey = 'push.dm' | 'push.mention' | 'push.call' | 'push.friendRequest'
export interface PushPayload {
  key: PushKey
  params: { author: string; channel?: string; space?: string; preview?: string }
  deepLink: { origin: string; spaceId?: string; channelId?: string; dmId?: string; userId?: string }
  ts: number
}
```

```text
Size cap (P0.8 spike): a UnifiedPush distributor cuts any body over 4096 bytes without an error, and a cut `aes128gcm` body no longer decrypts. Every encrypted body is therefore at most 4096 bytes, which is 3993 bytes of plaintext in one record. The payload is built to fit by construction: `params.preview` at most 200 code points, `author`, `channel` and `space` at most 100 code points each, each truncated with an ellipsis; ids are at most 64 characters. `sender.ts` asserts the encrypted length and, if it is ever exceeded, drops that push with a logged error rather than sending it. A test encrypts a payload whose every field is at its limit in four-byte characters and asserts the body is at most 4096 bytes. There is no fetch hint: a service worker holds no auth token, so it could not fetch the content.
```

Names this plan pins beyond the master plan:
- `vapid.ts` exports `generateVapidKeys(): { publicKey: string; privateKey: string }` (base64url: the 65-byte uncompressed point and the 32-byte private scalar, the form P1.7 stores in `vapid_public_key` and `vapid_private_key`) and `buildVapidAuthorization(endpoint: string, keys: { publicKey: string; privateKey: string }, subject: string, nowSeconds: number): string` (the full `vapid t=<jwt>, k=<publicKey>` header value).
- `encrypt.ts` exports `MAX_PUSH_BODY_BYTES = 4096`, `MAX_PUSH_PLAINTEXT_BYTES = 3993` and `encryptPayload(plaintext: Uint8Array, target: { p256dh: string; auth: string }, fixed?: { senderPrivateKey: Uint8Array; salt: Uint8Array }): Buffer`, where `fixed` exists for the RFC vector.
- `payload.ts` exports `PUSH_FIELD_LIMITS` and `fitPushPayload(p: PushPayload): PushPayload`.
- `sender.ts` exports `sendPush(target: PushTarget, payload: PushPayload, opts: PushSendOptions, ledger: PushSubscriptionLedger): Promise<PushSendOutcome>`, with `PushTarget = { id: string; endpoint: string; p256dh: string; auth: string }`, `PushSendOptions = { vapid: { publicKey: string; privateKey: string }; subject: string; ttlSeconds?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string }` and `PushSendOutcome = 'delivered' | 'gone' | 'failed' | 'dropped'`.
- `sender.ts` also exports `PushSubscriptionLedger = { recordSuccess(id: string, at: number): void; recordFailure(id: string): number; remove(id: string): void }`, where `recordFailure` returns the consecutive failure count after the increment; P1.7 implements it on `push_subscriptions`.

**Tests to add** (test-first, all under `packages/server/src/push/`):
- `encrypt.test.ts`:
  - vector: with the RFC 8291 appendix A inputs (application-server key pair, user-agent public key, auth secret, salt, plaintext), `encryptPayload` returns the appendix's final body byte for byte; without `fixed` two calls differ; the header carries `rs` 4096 and a 65-byte key id; a malformed `p256dh` or `auth` throws.
  - size cap: a payload with every field at its limit in four-byte characters encrypts to at most 4096 bytes, and so does one at its limit in control characters, which JSON escapes to six bytes each (the true worst case); a plaintext over 3993 bytes is refused.
- `payload.test.ts`: truncation counts code points and never splits a surrogate pair; a truncated field ends in `…` and stays within its limit; an id over 64 characters throws a `RangeError`.
- `vapid.test.ts`: key lengths and encodings; the JWT header is ES256; `aud` is the endpoint's origin, `exp` is at most 24 hours ahead, `sub` is the given subject; the signature verifies with the public key (`ieee-p1363`).
- `endpointPolicy.test.ts`: `https:` only; loopback, private and link-local targets are refused through `utils/ssrf.ts`.
- `sender.test.ts`, against a fake endpoint (an ephemeral `node:http` server on 127.0.0.1, with `endpointPolicy.js` mocked by `vi.mock` so the loopback target is allowed):
  - the request carries `TTL`, `Urgency`, `Topic`, `Content-Encoding: aes128gcm` and a verifying `Authorization: vapid`, and its body decrypts to the payload with a receiver-side decrypt written in the test;
  - 201 gives `delivered` and `recordSuccess`; 404 or 410 gives `gone` and `remove`; 500, 429, a timeout or a 3xx (never followed) gives `failed` and `recordFailure`, and the fifth consecutive failure also calls `remove`;
  - an oversize body gives `dropped` with no request, no ledger call and one logged error; a policy refusal or an invalid `topic` sends no request.

**Docs to update.**
- `docs/systems/push.md` (new): overview and module map; payload contract and the four keys (pointing to I4); encryption (RFC 8291 steps, record layout, `rs`); VAPID (claims, key encoding, lifetime); the sender (headers, outcome table, ledger rule of five consecutive failures, no redirects, timeout); the size cap (4096 and 3993 bytes, field limits, the JSON-escape worst case, drop-and-log); the endpoint policy. P1.7 and P1.8 add their sections to this page.
- `CLAUDE.md`: the `push.md` row in the subsystem table.

**Acceptance criteria.**
- [ ] `pnpm typecheck` exits 0; `pnpm --filter @backspace/server test -- --maxWorkers=2` exits 0.
- [ ] The RFC vector test compares the complete final body, not a length or prefix.
- [ ] `git diff --stat` shows no change to `package.json` or `pnpm-lock.yaml`; `grep -rn "from 'web-push'\|jose\|http_ece" packages/server/src` finds nothing.
- [ ] No route, table, migration or `ensureDefaults` change is in the diff (those are P1.7).
- [ ] `sendPush` never sends a body over 4096 bytes, never follows a redirect, and never contacts a non-`https:` or private-address endpoint (covered by tests a reviewer can read).
- [ ] `push.md` exists and is linked from the CLAUDE.md table.

**Notes.**
- Node 20 has everything needed: `crypto.createECDH('prime256v1')` with a settable private key (the RFC vector needs a fixed sender key), `crypto.hkdfSync`, `createCipheriv('aes-128-gcm')`, `crypto.createPrivateKey({ format: 'jwk' })` for the VAPID key, and `crypto.sign('sha256', …, { dsaEncoding: 'ieee-p1363' })` for the raw 64-byte ES256 signature.
- Copy the appendix A values from the RFC text (https://www.rfc-editor.org/rfc/rfc8291#appendix-A), never from memory, and cite the section in the test.
- Byte budget: header 86 bytes (16 salt, 4 `rs`, 1 id length, 65 key id), plus plaintext, plus 1 padding delimiter, plus a 16-byte tag, gives 4096 at 3993 bytes of plaintext. `deepLink.origin` has no limit in I4. It is the instance's own origin, and the sender's byte assertion covers it.
- `endpointPolicy.ts` wraps `validateExternalUrl` from `packages/server/src/utils/ssrf.ts` (:19) and adds the `https:` requirement of RFC 8030. The sender uses `fetch` with `redirect: 'manual'` and `AbortSignal.timeout(10_000)`, not `safeFetch`, which follows redirects with the body.
- A policy refusal counts as a failure, not as `gone`, because DNS can be transient. A malformed key on the target is `gone`, because it can never succeed. `dropped` does not touch `failure_count`.
- Defaults: `ttlSeconds` 86400, `urgency` `normal`, no `Topic`. The caller passes a topic of at most 32 URL-safe base64 characters (RFC 8030 section 5.4). The VAPID `subject` is supplied by the caller; P1.7 and P1.8 pass the instance origin (`getOurOrigin()` in `utils/federationAuth.ts`).
- `docs/systems/push.md` is created here, not in P1.8 as the master row says, because this task introduces the module and the cap (spec section 9 names that page). The master row's "(new)" for P1.8 becomes "extends". The CLAUDE.md row sits after `voice.md` so it cannot collide with P1.20's row for `mobile-tooling.md`.
- The P0 spike (`docs/superpowers/specs/2026-09-24-native-feasibility-spike.md`) proposed a fetch hint for oversize payloads. I4 rejects it ("There is no fetch hint"), and this task builds none.

---

## P1.9: Mobile module skeleton, router, primitives and rubric

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review, screen (layout subset) |
| Branch | mobile/t2-skeleton |
| Commit subject | feat(web): add the mobile client skeleton with router, primitives and sheet stack |
| Packages touched | `packages/web`; root `.gitignore`; `docs/systems` |
| e2e screen spec | `packages/web/e2e/screens/skeleton.spec.ts` |

**Goal.** Build the frame every later mobile screen task plugs into: the `packages/web/src/mobile/` module of spec 4.2, the navigation grammar of spec 4.3 for home (rail on the left, panel on the right, floating user bar), the chat pager, pushed screens and stacked sheets, the design rules of 4.4, and the rubric of 4.6. It implements master plan row P1.9 and produces I5 in full, including `router/history.ts`, which replaces the three history-sync sites. From this task on, `AppLayout` renders `MobileApp` on mobile; the old `Mobile*.tsx` files stay in the tree, unrendered, until P2.12.

**Files.** Paths are under `packages/web/src/` unless they start with `packages/` or are the root `.gitignore`.
- Create: `mobile/router/{types.ts,routerStore.ts,useMobileRouter.ts,history.ts,legacyBridge.ts,areaProps.ts}` (`types.ts` holds the I5 types verbatim; `routerStore.ts` holds the Zustand state behind the hook); `mobile/components/{ScreenHeader,ListRow,GroupedList,Sheet,Pager,ControlBar,UserBar,EmptyState,VoicePill,ScreenStack,SheetStack}.tsx`; `mobile/gestures/{usePagerDrag,useSwipeToReply,useLongPress}.ts`; `mobile/MobileApp.tsx`; `mobile/home/Home.tsx` (the rail and panel frame); `mobile/home/useInboxBadge.ts`; `mobile/sheets/ActionSheet.tsx` (complete in this task); `mobile/rubric.md`; `mobile/boundary.test.ts`; `components/ui/icons.tsx`; `packages/web/e2e/screens/{capture.ts,session.ts,skeleton.spec.ts}`.
- Create these placeholders with their final names and with props from `areaProps.ts`: `mobile/home/{Rail,SpacePanel,MessagesPanel}.tsx`; `mobile/chat/{ChatPane,Composer,MembersPane}.tsx`; `mobile/screens/{Friends,Voice,GroupDmInfo,Members,Explore,Join,Invite,ConnectedInstances,InstancePicker,Search,ChannelInfo,CallRinging}Screen.tsx` (one per `MobileScreen` kind); `mobile/sheets/{OwnProfile,Status,Profile,Settings,Inbox,SpaceMenu,Folder,VoiceJoin,NewMessage}Sheet.tsx`; `mobile/sheets/ReactionRow.tsx`.
- Modify (each path and line checked on the branch): `components/layout/AppLayout.tsx` (imports `MobileShell` at line 10 and renders it at 401); `stores/uiStore.ts` (remove `history.pushState` at 141 and 190 and the stale comment at 197-198, keep every action and field); `components/layout/MobileShell.tsx` (remove the popstate effect at 145-153); the import path in `components/chat/InputPopover.tsx:7`, `components/layout/MobileFolderSheet.tsx:6` and `components/voice/MobileVoiceJoinSheet.tsx:7`; `i18n/index.ts`; `locales/{en,de,ru}/mobile.json`; root `.gitignore`; `docs/systems/{mobile-ui,design-system,localization}.md`.
- Delete by moving: `git mv hooks/useDragToClose.ts mobile/gestures/useDragToClose.ts`.

**Interfaces consumed.** I7 and I8a, for the screen spec's login and harness:

```text
| `seed_alice` | `seed-alice-pass-2026` | member of both spaces, friend of bob |
Files outside `src/` (`packages/server/scripts/**`, `packages/web/e2e/**`) are covered by `packages/server/tsconfig.scripts.json` and `packages/web/tsconfig.e2e.json`, chained into each package's `typecheck` script, so `pnpm typecheck` at the root covers them.
- The Playwright fixture spawns the server as `process.execPath --import tsx`; run data lives in `tests/.tmp/e2e-<runId>/` and is removed on teardown.
```

**Interfaces produced.** I5 in full. Every line below is binding:

```ts
// packages/web/src/mobile/router/types.ts
export type HomePanel = { kind: 'messages' } | { kind: 'space'; spaceId: string; origin: string }
export interface ChatTarget { channelId: string; origin: string }
export type ChatPane = 'home' | 'chat' | 'members'
export type MobileScreen =
  | { kind: 'friends'; tab?: 'online' | 'all' | 'pending' | 'add' }
  | { kind: 'voice' }
  | { kind: 'groupDmInfo'; channelId: string; origin: string }
  | { kind: 'members'; spaceId: string; origin: string }
  | { kind: 'explore' } | { kind: 'join'; code?: string } | { kind: 'invite'; spaceId: string; origin: string }
  | { kind: 'connectedInstances' } | { kind: 'instancePicker' }
  | { kind: 'search'; origin: string; spaceId?: string; channelId?: string }
  | { kind: 'channelInfo'; channelId: string; origin: string }
  | { kind: 'callRinging'; channelId: string; origin: string }
export interface ActionItem { id: string; label: string; icon?: React.ReactNode; destructive?: boolean; disabled?: boolean; onPress(): void; 'aria-label'?: string }
export type MobileSheet =
  | { kind: 'actions'; items: ActionItem[]; title?: string; reactionsFor?: { messageId: string; channelId: string; origin: string } }
  | { kind: 'ownProfile' } | { kind: 'status' }
  | { kind: 'profile'; userId: string; origin: string }
  | { kind: 'settings'; path: string[] }        // drill-down inside the sheet; [] is the hub
  | { kind: 'inbox'; tab?: 'mentions' | 'requests' }
  | { kind: 'spaceMenu'; spaceId: string; origin: string }
  | { kind: 'folder'; folderId: string }
  | { kind: 'voiceJoin'; channelId: string; origin: string }
  | { kind: 'newMessage' } | { kind: 'custom'; render: () => React.ReactNode }
// packages/web/src/mobile/router/useMobileRouter.ts
export function useMobileRouter(): {
  home: HomePanel; setHome(p: HomePanel): void
  chat: ChatTarget | null; openChat(t: ChatTarget): void    // sets chat and pane 'chat'
  pane: ChatPane; setPane(p: ChatPane): void
  stack: MobileScreen[]; push(s: MobileScreen): void; pop(): boolean; replace(s: MobileScreen): void; reset(): void
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
  handleBack(): boolean   // settings path pops first, then top sheet, then top screen, then pane members -> chat -> home, then false
}
```

```text
The router owns browser history: one `pushState` per sheet, per settings page, per pushed screen and per pane change away from home, one `popstate` listener, in `router/history.ts`.
Router and URL: the URL stays the source of the current channel, because `AppLayout` derives `currentChannelId` from `useParams` and acks, unread state and sound suppression hang off it. `openChat` navigates with react-router to `/channels/<spaceId>/<channelId>` (DMs `/channels/@me/<channelId>`, the routes in `App.tsx`) and sets `pane` to `chat`; `setHome` for a space navigates to `/channels/<spaceId>` without a channel. In the other direction one effect in `router/history.ts` maps every URL change it did not cause (deep link, `notificationclick`, a jump from search or the inbox, the interface-scale handoff that `useMobileRouteSync` handles today) into `home`, `chat` and `pane`. Remote channels use the same routes with the origin carried as the desktop does (`getChannelOrigin`). `uiStore` loses `mobileScreen`, `mobileStack`, `pushMobileScreen`, `popMobileScreen`, `setMobileTab` once the old layout is deleted (P2.12); until then both coexist and `AppLayout` renders `MobileApp`.
```

```ts
ScreenHeader: { title: string; subtitle?: string; leading?: React.ReactNode; onBack?(): void; backBadge?: number; onTitlePress?(): void; right?: React.ReactNode }
ListRow:      { leading?: React.ReactNode; title: string; subtitle?: string; trailing?: React.ReactNode; value?: string; chevron?: boolean; onPress(): void; onLongPress?(): void; unread?: boolean; 'aria-label': string }
GroupedList:  { title?: string; children: React.ReactNode }          // a rounded matte group of ListRows with inset separators
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full'; stacked?: boolean }
Pager:        { pane: ChatPane; onPaneChange(p: ChatPane): void; home: React.ReactNode; chat: React.ReactNode | null; members: React.ReactNode | null }
ControlBar:   { children: React.ReactNode; onExpand?(): void; expanded?: boolean; expandedContent?: React.ReactNode }   // glass bar with a drag handle
UserBar:      { onOpenProfile(): void; onOpenStatus(): void; onOpenInbox(): void; inboxBadge: number; hidden: boolean }
```

```text
Gestures in `packages/web/src/mobile/gestures/`: `usePagerDrag(ref: React.RefObject<HTMLElement>, opts: { pane: ChatPane; onPaneChange(p: ChatPane): void; hasMembers: boolean }): { offset: number; dragging: boolean }`; `useDragToClose(options: DragToCloseOptions): DragToCloseResult`, the existing hook moved from `hooks/useDragToClose.ts` with its signature unchanged and its current callers (`InputPopover.MobileSheet`, `MobileVoiceJoinSheet`, `MobileFolderSheet`) updated to the new import path until they are replaced; `useSwipeToReply(ref: React.RefObject<HTMLElement>, onReply: () => void): { offset: number }`. A horizontal pager drag never starts inside a horizontally scrolling child (the online-friends row, a code block).
Icons: `packages/web/src/components/ui/icons.tsx` exports the client's inline SVG glyphs as components (`{ size?: number; className?: string }`); P1.9 creates it with the glyphs mobile needs, taken from the desktop components' existing SVGs, and later tasks add to it rather than inlining new SVGs.
```

**Screens.** Area `skeleton`. Every screen is captured logged in as `seed_alice`, with `captureScreen(page, testInfo, 'skeleton', <screen>)`.

| Screen | State shown | Reference |
|---|---|---|
| `home-messages` | `/channels/@me`: rail placeholder (Messages button active, divider), Messages panel placeholder, floating user bar | `01-messages-home.png` |
| `home-space` | `/channels/<Orbit Station id>`: rail, space panel placeholder with the space name header, user bar | `03-space-channels-userbar.png` |
| `home-space-unavailable` | `/channels/<unknown id>`: the `Home` error state (`EmptyState` in its error tone, with a button back to Messages) | 4.3 Home bullet |
| `chat-pane` | `/channels/<Orbit Station id>/<#general id>`: pager on chat, `ChatPane` placeholder showing the `Composer` placeholder, user bar hidden | `02-chat-dm.png` |
| `chat-members-placeholder` | the chat pane after a synthetic left drag on the pager: `MembersPane` placeholder | 4.3 Chat bullet |
| `sheet-own-profile` | user bar name tapped: `OwnProfileSheet` placeholder at full height | `06-own-profile.png` |
| `sheet-settings-stacked` | Settings tapped in the profile placeholder: `SettingsSheet` stacked over the profile | `07-settings-hub.png` |
| `sheet-status` | user bar chevron tapped: `StatusSheet` placeholder at auto height | 4.3 User bar bullet |
| `sheet-inbox` | bell tapped: `InboxSheet` placeholder with its empty state | 4.3 Inbox bullet |
| `screen-friends` | `FriendsScreen` placeholder pushed over home, with a back header | 4.3 Friends bullet |

Spec file: `packages/web/e2e/screens/skeleton.spec.ts`; it restores alice's read state for `#general` after `chat-pane`, as the Conventions' shared-instance rules require. Placeholders show no real data, so criterion 9 is scored on their empty and error states; loading states for real data come with the panel tasks.

**Tests to add.** Write each test before its code. Vitest files sit next to their source.
- `mobile/router/useMobileRouter.test.ts`: every action of the I5 hook works; `openChat` sets `pane` to `chat`; `handleBack` follows the I5 order and returns `false` at the end.
- `mobile/router/history.test.tsx`: there is one history entry per sheet, settings page, pushed screen and pane change away from home; after any mix of UI closes and `popstate` events, the router depth equals the number of entries it owns; `openChat` lands on `/channels/<spaceId>/<channelId>`, or `/channels/@me/<id>` for a DM; a URL change the router did not cause (a deep link, or `/channels/<spaceId>` alone) maps into `home`, `chat` and `pane`; the interface-scale handoff leaves the chat under the settings sheet.
- `mobile/router/legacyBridge.test.ts`: each legacy `uiStore` entry maps to its router call, and the legacy stack ends empty. `mobile/components/*.test.tsx`: `Sheet` has the dialog role, is named by its title, closes on Escape, scrim tap and drag, offsets when `stacked`, and returns focus on close; `ListRow` is at least 56 px tall, requires `aria-label` and handles long press through `useLongPress`; `Pager` marks off-screen panes `aria-hidden` and inert; `UserBar` honours `hidden`, shows its badge and calls its three handlers; `SheetStack` and `ScreenStack` render the right file for every kind.
- `mobile/gestures/*.test.ts`: `usePagerDrag` switches panes on distance and on velocity, never starts inside a horizontally scrollable child, and offers no left pane when `hasMembers` is false; `useSwipeToReply` is tested; `useLongPress` fires after the hold and cancels on a move past its tolerance and on scroll; `useDragToClose` is tested at its new path. `mobile/MobileApp.test.tsx`: the home, space, unavailable-space and chat states from the Screens table, in jsdom.
- `mobile/boundary.test.ts`: no file outside `src/mobile/` imports from it, except `AppLayout.tsx` and the three transitional `useDragToClose` callers. `components/ui/__tests__/icons.test.tsx`: every export renders an `svg` with `aria-hidden`, honours `size` and `className`, and the export names are in alphabetical order. `i18n/index.test.ts`: a `storage` event for `backspace-language` switches the language and does not write storage back.

**Docs to update.** `mobile-ui.md` gets a new section, "Mobile client module", covering MobileApp, router state and `handleBack`, `history.ts` and the URL mapping, the legacy bridge, primitives, gestures, the sheet stack and who owns each placeholder; also update the `useDragToClose` path in the source list and in its own section, and leave the old-layout sections for P2.12. `design-system.md` gets a "Mobile primitives" subsection under Primitives: the material of each primitive, the row and touch-target minimums, `EmptyState`, and `icons.tsx` with its alphabetical rule. `localization.md`: document the `mobile` area subtrees and that a language change in another tab is followed.

**Acceptance criteria.**
- [ ] These pass: `pnpm typecheck`, `pnpm --filter @backspace/web test -- --maxWorkers=2` (the existing `NotificationController`, `JoinSpace`, `InstanceUpdateToast`, `interfaceScale`, `useMobileRouteSync`, `MobileGroupDmInfo` and `MobileVoiceFullScreen` tests unedited) and `pnpm --filter @backspace/web build`.
- [ ] `pnpm --filter @backspace/web e2e` passes on both projects, and `packages/web/e2e/screenshots/<project>/skeleton/` holds 30 width captures and 20 locale captures per project.
- [ ] `git grep -n "pushState\|'popstate'" packages/web/src -- ':!*.test.*'` lists only `mobile/router/history.ts`, and `hooks/useDragToClose.ts` no longer exists.
- [ ] No area file contains literal strings, TODOs or "coming soon" copy. At this task's merge, `mobile.json` in en, de and ru has exactly these top-level keys (a point-in-time check: P1.10 adds `push` later, so no test encodes this list): `you`, `app`, `rail`, `spacePanel`, `messages`, `friends`, `chat`, `composer`, `messageActions`, `userBar`, `status`, `profile`, `settings`, `notifications`, `inbox`, `newMessage`, `spaceMenu`, `voice`, `search`. `node scripts/check-i18n.mjs` reports no findings.
- [ ] `rubric.md` holds criteria 1 to 13 with both thresholds, and every capture name in this plan's Screen ownership table has exactly one map row. On `pnpm dev` at a desktop width, the desktop layout is unchanged.

**Notes.**
- History and legacy navigation. The three history-sync sites are `uiStore.ts:141` (`openUserProfile` on mobile), `uiStore.ts:190` (`pushMobileScreen`) and `MobileShell.tsx:151` (the popstate listener). Shared code still calls the legacy actions: `Message.tsx:300`, `MentionBadge.tsx:46`, `ProfileAvatar.tsx:35`, `NotificationController.tsx:31`, `InstanceUpdateToast.tsx:64`, `SpaceInviteCard.tsx:64`, `JoinSpace.tsx:64`, `ConnectedInstances.tsx:1256`, `InterfaceScaleSection.tsx:17` and `FriendsPage.tsx:297`. Tests assert that these actions fill `uiStore.mobileStack`, so the actions stay. `legacyBridge.ts` is mounted by `MobileApp`, subscribes to `mobileStack` and `mobileScreen`, translates each entry, then empties the stack.
- Legacy entry mapping: `channel-chat` becomes `openChat`, with the origin from `getChannelOrigin`. `user-profile` becomes the `profile` sheet, with the open chat's origin, or `''` when no chat is open. `settings` becomes the settings sheet at path `[]`; `settings-<panel>` becomes `[<panel>]`; `settings-instance-<section>` becomes `['instance', <section>]`. These legacy keys are the settings path segment ids. `explore`, `friends`, `members`, `group-dm-info` and `voice-full` become their screens. `setMobileTab('dms')` becomes `setHome({ kind: 'messages' })`. P1.14 pins the full set of settings segment ids, and a path it does not know (`['keybinds']`, `['desktop']`) opens the hub at `[]`.
- Each router step owns exactly one history entry. `openChat` navigates through react-router and marks that entry as the router's. A close from the UI calls `history.back()` and lets the popstate handler perform the close. `AppLayout` derives `currentChannelId` from `useParams` (line 51), so the URL stays the source of the current channel.
- Placeholder contract. `areaProps.ts` exports the props of every area file: screens get their `MobileScreen` variant and `onBack`; sheets get their `MobileSheet` variant, `onClose` and `stacked`, and render `Sheet` themselves; `SpacePanel` gets `spaceId` and `origin`; `ChatPane`, `Composer` and `MembersPane` get the `ChatTarget`. The stacks map each kind to its file with an exhaustive switch. A later task replaces one file's body and never edits `MobileApp.tsx`, `Home.tsx` or the stacks. Placeholder copy says what the area holds and never claims that real data is empty. `OwnProfileSheet` carries a Settings button, so the stacked flow can be reached. `ChatPane` renders `Composer`. `Rail` renders the Messages button and the divider at the final rail width.
- `useInboxBadge.ts` returns the incoming friend-request count from `socialStore`; P1.18 replaces its content with a re-export of `useInboxBadge` from `mobile/badges.ts`, so `MobileApp.tsx` keeps its import. The members pane exists for space channels and group DMs, never for a one-to-one DM. `VoicePill` shows while `voiceStore.currentVoiceChannelId` is set and opens the `voice` screen. `ActionSheet` renders `items` and `title`, plus `ReactionRow` when `reactionsFor` is set; P1.17 replaces `ReactionRow`.
- `useDragToClose.ts` declares its interfaces without `export` at lines 52 and 74; export them in the move. `InputPopover.tsx` is shared with desktop, and its import is the one desktop exception that I5 names; the exception lasts until P2.12.
- `icons.tsx` starts with the glyphs the frame needs: back, chevrons, bell, search, plus, hash, speaker, messages, add friend, new message, compass, gear, close, members. Copy each one from the existing inline SVGs in `ChannelSidebar.tsx`, `SpaceSidebar.tsx`, `MobileSpacesScreen.tsx`, `MainContent.tsx`, `FriendsPage.tsx` and `messageMenuItems.tsx`, and name it `Icon<Name>`. Desktop components are not switched over in this task.
- Screenshots. `?lang=` works only in development builds, so `initI18n` gains a `storage` listener for `LANGUAGE_STORAGE_KEY` (`i18n/languages.ts:20`); `captureScreen` sets that key and dispatches a `StorageEvent` to switch language. `session.ts` exports `logInAs(page, origin, username)`, using the selectors in `e2e/smoke.spec.ts`. Playwright's `testDir` is `./e2e`, so no helper file may end in `.spec.ts`. `captureScreen` behaves exactly as the plan header pins it; add `packages/web/e2e/screenshots/` to the root `.gitignore`.
- Design (4.4): Surfaces: the rail, panels and chat are matte `bg-surface-*`. The user bar, voice pill, control bar and sheets are glass, and sheets have a `bg-black/50` scrim. Primary actions are flat lavender. Sizes: rows at least 56 px, touch targets at least 44 px, text at least 12 px. Motion stays under 250 ms. Insets: safe areas come from `--safe-top` and `--safe-bottom` (`styles/globals.css:25-26`); the keyboard inset comes from `hooks/useVisualViewportInset.ts`.
- `rubric.md` carries the 4.6 criteria as the spec words them, each scored 0 to 2, and the rule that judges see only PNGs, never code. Its map has one row per capture of this plan's Screen ownership table, plus the old-layout carry list and the P2 screens that table names. Each row gives the screen name exactly as that table lists it, the area (the spec file's base name), the owning task, and the reference file name or the 4.3 bullet. It never quotes text from the reference images.
- `useLongPress(onLongPress: () => void, opts?: { delayMs?: number; moveTolerancePx?: number })` in `mobile/gestures/useLongPress.ts` returns pointer and context-menu handlers to spread on an element (hold 500 ms, cancel past 10 px of movement or on scroll). `ListRow` uses it, and P1.11 (rail entries), P1.13 and P1.17 (message rows) use the same hook rather than writing their own.

---

## P1.15: Shared chat hooks useMessageFeed and useComposer

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | mobile/t2-chat-hooks |
| Commit subject | refactor(web): move chat list and composer behaviour into shared hooks |
| Packages touched | `packages/web`; `docs/systems` |

**Goal.** Move the behaviour of `MessageList.tsx` and `MessageInput.tsx` into `hooks/chat/useMessageFeed.ts` and `hooks/chat/useComposer.ts` exactly as I10 pins them, so the mobile chat pane (P1.12) and composer (P1.17) render on the same logic as desktop. The desktop components render on the hooks with no visible change and their existing tests pass unchanged, which is the proof (spec 4.5, "Logic extracted into shared hooks, once"). It also adds `utils/originIdentity.ts` with `identityIdsForOrigin`, the I10 paragraph, and updates `message-list.md`. Master plan row P1.15.

**Files.** Paths under `packages/web/src/`.
- Create: `hooks/chat/useMessageFeed.ts`, `hooks/chat/useComposer.ts`, `utils/originIdentity.ts`, and tests `hooks/chat/useMessageFeed.test.tsx`, `hooks/chat/useComposer.test.tsx`, `utils/originIdentity.test.ts`, `components/chat/MessageList.characterization.test.tsx`, `components/chat/MessageInput.characterization.test.tsx`.
- Modify (verified): `components/chat/MessageList.tsx` (941 lines), `components/chat/MessageInput.tsx` (1042 lines), `docs/systems/message-list.md`, `docs/systems/client-federation.md` (section 5); `docs/superpowers/plans/2026-09-15-mobile-run-master.md` block I10 only if a field is added.
- Not modified, must pass as they are: `components/chat/MessageInput.test.tsx`, `components/voice/VoiceChatPanel.test.tsx` (it mocks `MessageList`, so it is no proof of the list; the characterisation test below is), `components/chat/messageEditing.test.ts`, `stores/composerStore.test.ts`, `stores/pendingMessageStore.test.ts`, `hooks/__tests__/useDelayedLoading.test.ts`.

**Interfaces consumed.** none

**Interfaces referenced (built later).** P1.2 (L1) builds I1's client line on the send path this task moves, so `send()` keeps calling `chatStore.sendMessage` and the pending-bubble orchestrator where P1.2 can add the nonce. P1.16 (L2) builds `mentionStore` with the key convention below, so `identityIdsForOrigin` takes origin `''` for home, the same form:

```text
- Client: `chatStore.sendMessage` passes `pendingBubble.clientId` as `nonce`; reconciliation of incoming messages uses `nonce` first and falls back to the content hash only for messages without one.
```

```ts
  counts: Record<string, number>            // key `${origin}|${channelId}`, origin '' for home
```

**Interfaces produced.** I10 in full:

```ts
// packages/web/src/hooks/chat/useMessageFeed.ts
export type FeedItem =
  | { kind: 'message'; key: string; message: MessageWithUser; previousMessageId: string | null; groupStart: boolean; mentionsMe: boolean }   // previousMessageId feeds Mark Unread
  | { kind: 'pending'; key: string; bubble: PendingBubble; view: PendingMessageView; groupStart: boolean }   // view: the synthesized message the list renders today
  | { kind: 'system'; key: string; message: MessageWithUser }
  | { kind: 'dateDivider'; key: string; timestamp: number }
  | { kind: 'unreadDivider'; key: string }
export function useMessageFeed(channelId: string, opts?: { jumpToMessageId?: string | null; onJumpComplete?(): void }): {
  items: FeedItem[]
  canReadHistory: boolean
  isLoading: boolean; hasMore: boolean; isLoadingMore: boolean
  loadOlder(): Promise<void>
  jumpTarget: string | null                 // message id the list must bring into view, cleared by onJumpComplete
  firstUnreadMessageId: string | null       // captured when the channel opens, stable until it closes
  onVisibleRangeChange(lastVisibleMessageId: string | null, atBottom: boolean): void   // debounced ack and scroll-position save live here
}
// packages/web/src/hooks/chat/useComposer.ts
export interface MentionCandidate { member: MemberWithUser; label: string }
export function useComposer(channelId: string): {
  text: string; setText(text: string, caret: number): void
  replyTo: MessageWithUser | null; setReplyTo(m: MessageWithUser | null): void
  editingMessageId: string | null; startEditLast(): boolean; cancelEdit(): void
  mention: { query: string; candidates: MentionCandidate[]; selectedIndex: number } | null
  moveMention(delta: 1 | -1): void; acceptMention(candidate?: MentionCandidate): { text: string; caret: number }
  transfers: { transfer: Transfer; previewUrl: string | null }[]   // staged; the preview URLs move out of MessageInput's previewUrlsRef into the hook
  addFiles(files: { file: File; handle?: FileSystemFileHandle }[]): Promise<void>   // the handle keeps resumable uploads working
  removeTransfer(id: string): void; pauseTransfer(id: string): void; resumeTransfer(id: string): Promise<void>
  sendGif(url: string): Promise<void>       // bypasses staging, as today
  canSendPermission: boolean; hasContent: boolean; canAttach: boolean; maxLength: number
  send(): Promise<void>                     // text, staged transfers, reply target, nonce; clears the draft
  notifyTyping(): void
}
```

```text
`mentionsMe` and `mentionStore.increment` use the identity set of the channel's origin, `identityIdsForOrigin(origin: string): Set<string>` in a new file `utils/originIdentity.ts` (a new file so it cannot collide with P1.3's sweep of `utils/identity.ts`), where origin `''` means home, matching `mentionStore`'s keys: the connected instance's `user.id` and `user.homeUserId` from `instanceStore` for a remote origin, plus `authStore.user.id` and `homeUserId`. A mention is written as `<@member.userId>` with the id on the instance hosting the space, so the home user's id alone misses every mention on a connected instance. P1.15 adds the helper; the sound filter keeps its own caller-supplied set.
The lists above are the minimum. An implementer who finds desktop behaviour that needs another field adds it to the hook and to this block in the same commit and says so in its result.
```

**Tests to add** (test-first: the two characterisation tests are written and green against today's components before any code moves, and stay green after):
- `MessageList.characterization.test.tsx`: with seeded `chatStore` and `pendingMessageStore` state, the rendered order of date dividers, grouped (compact) messages across the 5-minute rule, a system message, and a pending bubble with attachments; `previousMessageId` skips pending neighbours; the no-permission view when `READ_MESSAGE_HISTORY` is missing; `ackChannel` fires 200 ms after load while near the bottom; no NEW MESSAGES divider is rendered on desktop.
- `MessageInput.characterization.test.tsx`: Enter sends a text-only message through `chatStore.sendMessage` and clears draft and reply; with a staged transfer it appends a pending bubble with the reply id and clears the composer; `@al` then Enter inserts `<@userId> `; typing sends one `typing_start` (or `dm_typing_start`) per 3 s; a GIF pick sends the URL without staging; the permission-denied view (line 778) renders without `SEND_MESSAGES`.
- `useMessageFeed.test.tsx` (`renderHook`): item kinds and keys (message keys are message ids, pending keys `pending-<clientId>`), `groupStart`, date dividers, `mentionsMe` for an id of a connected instance's identity, `unreadDivider` before `firstUnreadMessageId`, which stays fixed after the ack advances the read state; `loadOlder` guards against a channel switch mid-flight; `jumpTarget` set after `loadMessagesAround` and cleared by `onJumpComplete`; `onVisibleRangeChange` debounces the ack and saves or clears the scroll position of the outgoing channel.
- `useComposer.test.tsx`: `setText` with a caret opens and closes `mention`; `moveMention` clamps; `acceptMention` returns the new text and caret; `startEditLast` returns false with a draft, a reply or staged files; `addFiles` stages and creates a preview URL for images; `removeTransfer` revokes it and aborts or removes by state; `send` refuses over `maxLength` or with a failed transfer; preview URLs are revoked on unmount.
- `originIdentity.test.ts`: `''` gives `authStore.user.id` and `homeUserId`; a connected origin adds that instance's `user.id` and `user.homeUserId`; an unknown origin gives the home set only; no user gives an empty set.

**Docs to update.** `message-list.md`: the Files table gains both hooks; a new section "Shared feed and composer hooks" stating what moved (pagination, jump, ack, first-unread capture, position save, grouping and dividers, pending interleave) and what stays in each list (Effects A to D, `handleScroll` measurement, the reservation slot, the ContainerRef invariant); a History entry. `client-federation.md` section 5: a subsection on `identityIdsForOrigin`, appended after the existing subsections (P1.3 edits other parts of this page).

**Acceptance criteria.**
- [ ] `pnpm typecheck` passes; `pnpm --filter @backspace/web test -- --maxWorkers=2` passes; `git diff feat/mobile-app -- packages/web/src/components/chat/MessageInput.test.tsx packages/web/src/components/voice/VoiceChatPanel.test.tsx` is empty; `pnpm --filter @backspace/web build` passes.
- [ ] Both characterisation tests pass on the commit that adds them before the refactor and on the final commit (the implementer's result names both commits).
- [ ] `MessageList.tsx` no longer calls `loadMessages`, `loadMoreMessages`, `loadMessagesAround`, `ackChannel` or `saveScrollPosition`, and no longer builds the interleaved list; `MessageInput.tsx` no longer calls `sendMessage`, `startUpload`, `wsSend` or `appendBubble`, and has no `previewUrlsRef`.
- [ ] The hooks import nothing from `components/` or `mobile/`; the desktop markup, class names and element ids (`msg-<id>`) are unchanged in the diff.
- [ ] `useMessageFeed` and `useComposer` return every field of I10 with the pinned types; `identityIdsForOrigin` is exported from `utils/originIdentity.ts` and `utils/identity.ts` is untouched.

**Notes.**
- Where the behaviour lives today, verified: `MessageList.tsx` `isSameGroup` 45-50 (5 minutes, system messages break groups), `shouldShowDateDivider` 56-61, `canReadHistory` 215-218, pending interleave 231-282, `loadMessages` effect 284-288 (needed for `VoiceChatPanel`, which has no `AppLayout` chrome), ack effect 290-300, outgoing-channel position save 302-322, jump effect 481-509, position tracking inside `handleScroll` 568-580, render loop 709-755. `MessageInput.tsx`: composer state 52-62, preview URLs 89, permissions 106-111, staged transfers 114-121, `chatStore.replyTo` to `composerStore` mirror 150-185, mention filter 198-209 (max 8, display name or username), typing throttle 211-222, `enqueueFile` 230-272, `removeStagedTransfer` 274-301, `handleSubmit` 312 on, `selectMention` 389-412, ArrowUp edit 446-466, GIF 593-601, `canSend` 617-620.
- Keep in each list what the scroll model needs from the DOM: Effects A to D, the sentinel, smooth-scroll intent, the load-more trigger and `suppressNextLoadMoreRef`. The hook exposes `loadOlder`; the list keeps its prepend compensation and both channel-switch guards (`message-list.md`, 2026-04-27 entry).
- `onVisibleRangeChange(lastVisibleMessageId, atBottom)`: the hook does not measure. The desktop list passes its tracked anchor (today `visibleMsgIdRef`, the topmost visible message, `null` inside the 5000 px band) and its near-bottom flag as `atBottom`, so ack and save fire exactly as today; the hook starts with `atBottom` true, as `isNearBottom` does today. Mobile picks its own thresholds in P1.12.
- `firstUnreadMessageId`: read `chatStore.readStates.get(channelId)` when the channel opens, before the 200 ms ack advances it; the first later message not authored by an id in `identityIdsForOrigin(origin)`; `null` without a read state. This rule stays: P1.12's screen spec creates a mid-history read state with `mark_unread` before it captures the divider, and desktop behaviour is untouched. Ids compare as `BigInt`, as `chatStore.setReadStates` does. The desktop list drops `unreadDivider` items, so it shows no divider.
- `mentionsMe` checks `<@id>` for every id in `identityIdsForOrigin(getChannelOrigin(channelId))` (origin `''` for home, `stores/spaceStore.ts:1286`). `Message.tsx:415` keeps its own home-id check; changing it is not in scope. `SoundController.tsx:41-43` keeps its own set, per I10. `mentionStore` does not exist yet (P1.16); do not create it.
- `send()` calls `chatStore.sendMessage` for text-only and `pendingMessageStore.append` with a fresh `clientId` for attachments, exactly as `handleSubmit` does. It adds no nonce itself: P1.1 and P1.2 put the nonce on these paths, and P1.2 (level 1, after this merges) edits the send path in `useComposer.ts`, not in `MessageInput.tsx`.
- `replyTo` in I10 is `MessageWithUser`, matching `chatStore.replyTo` (`chatStore.ts:49`); the persisted copy in `composerStore` stays `{ id, userId, content }` and the mirror moves into the hook unchanged. `useComposer` owns the draft through `composerStore`; `editingMessageId` stays in `chatStore`.
- UI-only state stays in `MessageInput`: the textarea ref and focus, `activePopover`, drag and paste handlers (they call `addFiles`), the clearance `ResizeObserver`, and the caret restore after `acceptMention`. The file picker keeps its `FileSystemFileHandle` path through `addFiles`.
- A field the desktop needs that I10 lacks is added to the hook and to I10 in the same commit, and the task result says so (I10 last paragraph).

---

## P1.19: Merge tooling

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | `mobile/t0-merge-tooling` |
| Commit subject | `chore(mobile): add the merge lock script and harden the dev smoke` |
| Packages touched | none of the pnpm packages; `scripts/mobile/` and `docs/systems/deployment.md` |

**Goal.** Commits the merge lock that workflow-shape step 5 describes as `scripts/mobile/with-merge-lock.sh <command...>`, so every merge agent after this task takes the lock through one tested script instead of a hand-written `/tmp/backspace-merge-*.sh` (P0 critic finding 3). It hardens `scripts/mobile/dev-smoke.sh`, the merge gate 4 script of spec section 5 (P0 critic finding 6): `EADDRINUSE` counts as an operator condition only on its own ports, timeouts are validated before any arithmetic uses them, the test proves the lock is held for the whole run, and `deployment.md` says `lockf(1)` is macOS only. Implements master plan row P1.19 and spec section 5 gate 4.

**Files.**
- Create: `scripts/mobile/with-merge-lock.sh` (executable), `scripts/mobile/with-merge-lock.test.sh` (executable), `scripts/mobile/lib/dir-lock.sh` (sourced library, not executable; `scripts/mobile/lib/` does not exist yet).
- Modify: `scripts/mobile/with-device.sh` (314 lines: the guard, claim, refresher, reclaim and release functions at lines 64 to 300 move into the library; usage, exit codes and the lock path stay), `scripts/mobile/dev-smoke.sh` (284 lines: settings and validation at 48 to 61, the `EADDRINUSE` grep at 220 to 223), `scripts/mobile/dev-smoke.test.sh` (371 lines, stub `pnpm` modes at 50 to 74), `docs/systems/deployment.md` (section 7, `### Development smoke` at line 440, the last subsection of the file).
- Change (earlier P1 file, only if P1.20 has merged first): `docs/systems/mobile-tooling.md`, as described under Docs.
- Delete: none. `scripts/mobile/with-device.test.sh` is not modified.

**Interfaces consumed.**

I8, the device lock the merge lock copies:
```text
scripts/mobile/with-device.sh    usage: with-device.sh android|ios <command...>; exit 75 on busy timeout
Lock directory: `/tmp/backspace-device-<name>.lock/` containing `pid` and `heartbeat`. The holder refreshes `heartbeat` every sixty seconds from a background refresher that the exit trap kills. A waiter reclaims the lock when `kill -0 $pid` fails, or when `heartbeat` is older than ten minutes (a live holder cannot be that stale), and logs the reclaim. Wait at most thirty minutes, then exit 75. Every boot wait inside the lock has its own deadline; nothing inside the lock may block without one.
```
I8a, P0 as built:
```text
- `with-device.sh` also exits 78 (EX_CONFIG) when the lock root is missing or unwritable or its bookkeeping cannot be written; reclaim is serialised by a guard symlink beside the lock directory.
- Every lock refresher (device lock, merge lock, any future lock) is stopped with SIGKILL: under macOS bash 3.2 a SIGTERM in the refresher's fork-to-exec window is swallowed and hangs the holder.
- `dev-smoke.sh` probes Vite on `localhost` (Vite 8 binds `::1` first), uses a per-run temporary database and uploads directory, exits 0, 1, 2, 130 or 143, and needs `lockf(1)` (macOS).
```
Phase workflow shape, step 5 (the merge lock this script implements):
```text
5. **Merge** (single merge agent, serialised by the merge lock): fetch the task branch into `~/backspace-mobile`, rebase onto `feat/mobile-app`, run `pnpm install --offline || pnpm install` (the integration worktree's `node_modules` must follow the lockfile the task brought), then `pnpm typecheck`, the vitest suites of the packages the task touched with `--maxWorkers=2`, and `scripts/mobile/dev-smoke.sh` when it exists, squash into one commit with the task's subject, delete the task branch, append to `RUN.md`; return `{ commit }`. A conflict goes to a fix-up agent with both diffs, once; a second conflict parks the task and releases the lock. A conflict confined to `packages/web/src/locales/*/mobile.json` is resolved by the merge agent itself as the union of both sides' keys, then validated with the catalog consistency check, and does not count as a conflict round. Once P1.19 has merged, the merge agent takes the lock only through `scripts/mobile/with-merge-lock.sh`; before that it uses a lock of its own as described here. The merge lock is `/tmp/backspace-merge.lock/` holding `pid` and `heartbeat`, refreshed and released exactly like the device lock in I8, with the reclaim logged to `RUN.md`. A gate script that does not exist yet (`scripts/mobile/dev-smoke.sh` before P0.5, the `e2e` script before P0.4) is skipped and the skip is logged, which is how P0 bootstraps them.
```

**Interfaces produced.** None of I1 to I11 changes. The script is the committed form of the step 5 lock quoted above; the merge agent calls it as `scripts/mobile/with-merge-lock.sh <command...>`, and it exits with the command's status.

**Tests to add** (test first; each suite uses a private lock path, private log files and short timings):
- `scripts/mobile/with-merge-lock.test.sh`:
  - Two script holders serialise.
  - A hand-written-protocol holder (the test makes the directory, writes `pid` and `heartbeat` the P0 way, and refreshes them) blocks the script. A script holder blocks a hand-written-protocol waiter's `mkdir` loop.
  - A dead-pid lock is reclaimed, with exactly one line in the private run log naming the old pid.
  - A live pid with a heartbeat eleven minutes old is reclaimed and logged. A live, fresh holder is never reclaimed, and the waiter exits 75 once the wait ends.
  - A directory without `pid` that is younger than the grace is left alone. One older than the grace is reclaimed.
  - The command's status passes through. A failing command still releases. No command exits 2. An invalid setting and an unwritable run log exit 78.
  - The heartbeat advances with a one-second refresh setting. A reclaimed holder neither refreshes nor removes its successor's lock.
  - SIGTERM to the wrapper while it waits exits 143 and leaves no lock.
  - Fast-command release: `with-merge-lock.sh true` runs 20 times in a row. Each run returns within 3 s, the lock directory is gone after each, and no refresher of this suite's lock path survives.
  - The real `RUN.md` of the integration worktree is byte-identical before and after the suite.
- `scripts/mobile/dev-smoke.test.sh`, new cases:
  - New stub modes: `EADDRINUSE` on `0.0.0.0:24678` exits 1 with the tail, on `::1:5173` exits 2, on `127.0.0.1:3005` exits 2, and with no parseable port exits 1.
  - `BACKSPACE_DEV_SMOKE_TIMEOUT=abc`, `=0`, `=08` and a value carrying `$(touch "$work/pwned")` inside an array subscript each exit 1 with a message naming the variable, and `pwned` is never created. The same checks run for `BACKSPACE_DEV_SMOKE_LOCK_TIMEOUT`.
  - Lock held for the whole run: a Python prober tries a non-blocking `fcntl.flock` on the suite's lock file every 0.2 s. It finds the lock held from the script's "starting pnpm dev" log line until the script returns, including a cleanup stretched by a stub that ignores SIGTERM for two seconds, and finds it free right after the script returns.

**Docs to update.**
- `docs/systems/deployment.md` `### Development smoke`: `lockf(1)` ships with macOS and FreeBSD and not with util-linux, so the script exits 1 on Linux, where `flock(1)` would be the replacement. Rewrite the sentence on `EADDRINUSE` for the per-port rule. Add the timeout format rule.
- A new `### Merge lock` subsection right after it covers: path and bookkeeping, the grace rule and why, the `RUN.md` line, exit codes, settings, usage by the merge agent, and the one residual window when a hand-written P0 holder is involved.
- P1.20 writes `docs/systems/mobile-tooling.md` in the same level, and either task may merge first. If the page exists when this task rebases: link its `## Device lock` section for the shared mechanism (guard, refresher, SIGKILL, reclaim) instead of restating it, add `with-merge-lock.sh`, `with-merge-lock.test.sh` and `lib/dir-lock.sh` to its `## File map`, name `lib/dir-lock.sh` as the core in `## Device lock`, and add 130 and 143 to that section's exit codes. If it does not exist yet: describe the shared mechanism in two sentences in `### Merge lock`, and P1.20 documents these files and links back.

**Acceptance criteria.**
- [ ] `scripts/mobile/with-merge-lock.test.sh`, `scripts/mobile/with-device.test.sh` (unchanged file) and `scripts/mobile/dev-smoke.test.sh` each exit 0; the exit code is read, not only the printed lines.
- [ ] `shellcheck -S warning scripts/mobile/with-merge-lock.sh scripts/mobile/with-merge-lock.test.sh scripts/mobile/lib/dir-lock.sh scripts/mobile/with-device.sh scripts/mobile/dev-smoke.sh` prints nothing.
- [ ] `scripts/mobile/with-merge-lock.sh sh -c 'exit 7'` exits 7 and leaves no `/tmp/backspace-merge.lock`; run with no argument it exits 2.
- [ ] `scripts/mobile/dev-smoke.sh` exits 0 on the task branch with 3005 and 5173 free; `BACKSPACE_DEV_SMOKE_TIMEOUT=abc scripts/mobile/dev-smoke.sh` exits 1 without starting `pnpm dev`.
- [ ] `git diff feat/mobile-app -- scripts/mobile/with-device.test.sh` is empty; `pnpm typecheck` passes.
- [ ] `deployment.md` states that `lockf` is macOS only and documents the merge lock; no paragraph outside the two subsections is reflowed.

**Notes.**
- Decisions this brief pins (not in the master plan):
  - Lock core: `scripts/mobile/lib/dir-lock.sh` holds the guard symlink, claim, heartbeat refresher (renamed-into-place writes, one-second tick, SIGKILL on release), reclaim and release that `with-device.sh` has today. Callers set the lock path, the timings, the refresher's process name and a reclaim reporter before calling it. `with-device.sh` sources it and keeps its lock path, its exit codes 75, 78 and 2 and its reclaim log on stderr, and gains the 130 and 143 of the next point.
  - The INT and TERM traps release the lock and then exit 130 or 143 in both scripts. Today the `with-device.sh` trap returns, so a signal that lands between installing the trap and forking the command runs the command unlocked (the trap half of P0 critic finding 4). The guard put-back race in the same finding is out of scope and stays open for P2.
  - Merge lock path `/tmp/backspace-merge.lock/` with `pid` (one decimal pid line) and `heartbeat` (epoch seconds, one line), the format the hand-written P0 merge scripts read and write, so a hand-written holder and a script holder exclude each other: both claim with `mkdir`, and each reads the other's bookkeeping.
  - Reclaim when the pid is dead, or the heartbeat is numeric and at least ten minutes old. Missing or unreadable bookkeeping is reclaimed only when the newest mtime of the lock directory and its `heartbeat` file is at least sixty seconds old. The script's own waiters take the guard, but a hand-written holder writes `pid` after `mkdir` and truncates `heartbeat` on every refresh, both outside any guard. The device lock keeps its current zero-grace rule.
  - Every reclaim appends one line to `RUN.md`: UTC timestamp, `merge lock reclaimed from pid <old>`, the reason, the reclaiming pid, and `BACKSPACE_MERGE_TASK` when set. It also logs to stderr. The log file is `BACKSPACE_MERGE_RUN_LOG` or, by default, `RUN.md` in the worktree that `git worktree list --porcelain` shows on `feat/mobile-app`. The file is resolved and checked for writability before the wait starts.
  - Settings, each validated as a positive whole number before use: `BACKSPACE_MERGE_LOCK` (default `/tmp/backspace-merge.lock`), `BACKSPACE_MERGE_WAIT_SECS` (1800), `BACKSPACE_MERGE_STALE_SECS` (600), `BACKSPACE_MERGE_POLL_SECS` (5), `BACKSPACE_MERGE_HEARTBEAT_SECS` (60).
  - Exit codes: 75 when the lock stays busy past the wait. 78 for an unusable lock root, run log or bookkeeping, or an invalid setting. 2 when no command is given. 130 or 143 when a signal arrives before the command starts. Otherwise the command's own status.
  - `dev-smoke.sh`: `BACKSPACE_DEV_SMOKE_TIMEOUT` and `BACKSPACE_DEV_SMOKE_LOCK_TIMEOUT` must match a positive whole number without a leading zero, and are checked before the default lock timeout is computed. Today line 53 does arithmetic on the raw value before line 57 checks it, and bash arithmetic evaluates a value such as `x[$(cmd)]`. An `EADDRINUSE` line exits 2 only when the port parsed from its address (the digits after the last colon: `0.0.0.0:3005`, `127.0.0.1:3005`, `::1:5173`) is 3005 or 5173. Any other `EADDRINUSE`, including one with no port that parses, exits 1 and prints the log tail. The exit set stays 0, 1, 2, 130, 143 (I8a).
- The hand-written lock the P0 merges used (for example `/tmp/backspace-merge-t0-native-spike.sh`) claims with `mkdir /tmp/backspace-merge.lock` and then writes `echo $$ > pid` and `date +%s > heartbeat`. It refreshes every 60 s in a subshell that it stops with SIGKILL, and reclaims when `pid` is unreadable, the pid is dead, or the heartbeat is 600 s old, logging `"<ts> <task> reclaimed the merge lock from pid <pid> (heartbeat <hb>)"` to `/Users/jbraun/backspace-mobile/RUN.md`. It treats a missing `pid` as dead, so the script must write `pid` and `heartbeat` immediately after its own `mkdir`. The remaining microsecond window only matters while a hand-written merge is still running, that is until P1.19 has merged, and the `### Merge lock` subsection says so.
- This task is itself merged under the hand-written lock (step 5: "before that it uses a lock of its own"); the merge agent switches to the script for every merge after it.
- macOS `/usr/bin/env bash` is 3.2.57: no `flock(1)`, no `mapfile`, no associative arrays; stat is BSD (`stat -f`), which `with-device.sh` already handles with GNU-first fallbacks.
- The test must set `BACKSPACE_MERGE_RUN_LOG` on every call: run from a task worktree, the default resolves to the real `RUN.md` in `/Users/jbraun/backspace-mobile`, which is git-excluded and appended to only by the run.
- `dev-smoke.test.sh` binds the real ports 3005 and 5173 and refuses to start while either is held; run it while no `pnpm dev` is up.
- `shellcheck` is at `/opt/homebrew/bin/shellcheck`. Today it reports only SC2329 notes (functions reached through traps) on `with-device.sh` and `dev-smoke.sh`, and those stay below the `-S warning` level.

---

## P1.20: Test harness hardening

| Field | Value |
|---|---|
| Level | L0 |
| After | none |
| Gate | build, review |
| Branch | `mobile/t0-harness-hardening` |
| Commit subject | `test(e2e): reap orphaned seed processes and document the mobile tooling` |
| Packages touched | `@backspace/web` (`e2e/` only); `scripts/mobile/env.test.sh`; `docs/systems/mobile-tooling.md` (new); `CLAUDE.md` |

**Goal.** Closes P0 critic findings 7, 9, 10 and 11 (master plan row P1.20; spec section 3 T0, the harness every screen gate of spec section 5 depends on). The Playwright fixture kills the seed's process group when its worker dies and keeps the real `EADDRINUSE` tail in a boot error, and `env.test.sh` checks the Playwright browsers. `docs/systems/mobile-tooling.md` documents the P0 tooling, with a row in the CLAUDE.md subsystem table. The seed tests, the `node --test` suites and the e2e are verified under Node 20 and 24, and stale `backspace-seed-*` files are removed from the machine.

**Files.**
- Create: `packages/web/e2e/fixtures/processGroups.ts`, which receives `run()`, `signalCommand()` and `CommandTimeoutError` from `instance.ts` and has no `@playwright/test` import, so a plain Node process can load it. Also create `packages/web/e2e/fixtures/group-reaper.mjs` (the watchdog), `packages/web/e2e/fixtures/worker-stand-in.ts` (a test helper that plays a worker), `packages/web/e2e/harness.spec.ts` and `docs/systems/mobile-tooling.md`.
- Modify: `packages/web/e2e/fixtures/instance.ts` (555 lines: `run()` at 214 to 266 spawns with `detached: USE_PROCESS_GROUPS` at 224; the boot loop at 473 to 526 recreates `instance.log` for every attempt at 495, and the deadline is checked only inside `waitForReady` at 375). Also modify `scripts/mobile/env.test.sh` (103 lines) and `CLAUDE.md` (the subsystem table: insert one row directly after the `deployment.md` row at line 172).
- Delete: none in the repository. Machine cleanup is listed under Notes.

**Interfaces consumed.**

I7, the seed the fixture runs:
```text
Command: `pnpm --filter @backspace/server seed` with `DB_PATH` pointing at the target database and `UPLOAD_DIR` pointing at its uploads directory (`UPLOAD_DIR` is the variable `packages/server/src/config.ts` reads; the harness's `STORAGE_PATH` is read by nothing). Refuses to run on a database with users. Usernames use underscores because the register route accepts only `[a-z0-9_]`.
Files outside `src/` (`packages/server/scripts/**`, `packages/web/e2e/**`) are covered by `packages/server/tsconfig.scripts.json` and `packages/web/tsconfig.e2e.json`, chained into each package's `typecheck` script, so `pnpm typecheck` at the root covers them.
```
I8, the tools the new page documents:
```text
scripts/mobile/env.sh            exports JAVA_HOME, ANDROID_HOME, PATH additions, LIVEKIT_* dev values
scripts/mobile/devices.env       AVD_NAME=backspace-pixel, ANDROID_EMULATOR_PORT=5580, exported ANDROID_SERIAL=emulator-5580, IOS_UDID=<pinned>
scripts/mobile/with-device.sh    usage: with-device.sh android|ios <command...>; exit 75 on busy timeout
scripts/mobile/livekit-dev.sh    start|stop|status; starts livekit-server --dev in the background, prints its pid file; exit 75 when port 7880 stays held by a server it did not start (BACKSPACE_LIVEKIT_BUSY_TIMEOUT, default 60 s) or its flock stays held
scripts/mobile/boot-android.sh   boots the AVD headless with -no-window -gpu swiftshader_indirect, waits for sys.boot_completed
scripts/mobile/boot-ios.sh       boots IOS_UDID, waits for the springboard
Lock directory: `/tmp/backspace-device-<name>.lock/` containing `pid` and `heartbeat`. The holder refreshes `heartbeat` every sixty seconds from a background refresher that the exit trap kills. A waiter reclaims the lock when `kill -0 $pid` fails, or when `heartbeat` is older than ten minutes (a live holder cannot be that stale), and logs the reclaim. Wait at most thirty minutes, then exit 75. Every boot wait inside the lock has its own deadline; nothing inside the lock may block without one.
```
I8a, P0 as built:
```text
- `with-device.sh` also exits 78 (EX_CONFIG) when the lock root is missing or unwritable or its bookkeeping cannot be written; reclaim is serialised by a guard symlink beside the lock directory.
- Every lock refresher (device lock, merge lock, any future lock) is stopped with SIGKILL: under macOS bash 3.2 a SIGTERM in the refresher's fork-to-exec window is swallowed and hangs the holder.
- `livekit-dev.sh` is serialised by `/tmp/backspace-livekit.flock`, adopts a server it already runs, and never kills a foreign listener on 7880.
- The seed also exports `seedLockPath(dbPath)`; it refuses before writing anything; its fixture timestamps are dated yesterday.
- The Playwright fixture spawns the server as `process.execPath --import tsx`; run data lives in `tests/.tmp/e2e-<runId>/` and is removed on teardown.
```

**Interfaces produced.** None. The fixture's exported `test`, `expect` and `SeededInstance` keep their current shape, so every existing and future spec is unaffected. The boot function may gain an optional options parameter (port allocator, ready budget) for the harness spec, and it is not re-exported through the `test` fixture.

**Tests to add** (test first):
- `packages/web/e2e/harness.spec.ts` needs no browser and runs only in the `mobile-android` project, skipping in `mobile-ios` with the reason stated. It has three tests:
  - **Worker death.** Started as `process.execPath --import tsx/esm` from `packages/server` (the way `resolveSeedLockPath` starts its helper today), `worker-stand-in.ts` starts a long-running command group through `processGroups.ts` and prints the group id. The test SIGKILLs the stand-in, and within 5 s `process.kill(-pgid, 0)` reports ESRCH.
  - **Normal exit.** The same check passes when the stand-in exits normally mid-command.
  - **Port collision.** A boot whose port allocator always returns a port the test holds open, with a short ready budget, rejects with an error that contains `EADDRINUSE` and that port. No attempt starts after the deadline, and the run directory is removed.
- `scripts/mobile/env.test.sh` gains checks that read the `Install location:` lines of `packages/web/node_modules/.bin/playwright install --dry-run chromium webkit`. The checks assert that each listed directory exists and holds an `INSTALLATION_COMPLETE` marker (chromium, chromium headless shell, webkit, ffmpeg), and they fail with the `playwright install chromium webkit` command in the message. Revisions are derived, never hard-coded.

**Docs to update.**
- `docs/systems/mobile-tooling.md` (new), with sections:
  - `## File map`: every file in `scripts/mobile/` on the integration branch when this task rebases, one line each. If P1.19 has merged, that includes `with-merge-lock.sh`, `with-merge-lock.test.sh` and `lib/dir-lock.sh`; otherwise they are omitted and P1.19 adds them.
  - `## Device lock`: `with-device.sh`, the lock directory, guard, heartbeat, reclaim rules, SIGKILL refresher, and the exit codes the rebased script has: 75, 78, 2 and pass-through, plus 130 and 143 once P1.19 has merged (P1.19 adds those two if it merges later). If P1.19 has merged, it names `scripts/mobile/lib/dir-lock.sh` as the core shared with the merge lock and links `deployment.md` "Merge lock"; otherwise P1.19 adds that sentence.
  - `## Environment`: `env.sh` and `devices.env`, including `ANDROID_SERIAL` and Maestro's `--device`.
  - `## Boot scripts`.
  - `## LiveKit dev server`: `livekit-dev.sh`, its flock, busy exit 75, and the open caller-ownership finding 5. It links to `voice.md` "Local LiveKit for development and testing" for keys and URLs.
  - `## PNG check`: `check-png.mjs` accepts a blank frame.
  - `## E2E harness`: the projects, the fixture, `tests/.tmp/e2e-<runId>/`, the process-group reaping, port retries, `pnpm --filter @backspace/web e2e`, and `pnpm --filter @backspace/web exec playwright install chromium webkit`.
  - `## Node versions`: the versions verified and how.
  - Pointers, not restatements, to `database.md` "Development seed" and to `deployment.md` "Development smoke" and "Merge lock".
- `CLAUDE.md`: one row for `mobile-tooling.md` after the `deployment.md` row, with the contents and a "Read when..." for device, emulator, Playwright harness or run-script work.

**Acceptance criteria.**
- [ ] `pnpm typecheck` passes (it covers `e2e/**` through `tsconfig.e2e.json`).
- [ ] `pnpm --filter @backspace/web e2e` exits 0 on both projects, the harness spec included.
- [ ] `scripts/mobile/env.test.sh` exits 0 on this machine, and exits non-zero with `PLAYWRIGHT_BROWSERS_PATH` pointed at an empty directory.
- [ ] For Node 20 and for Node 24, the task notes give the exact `node --version` and a 0 exit code for each of `pnpm --filter @backspace/server exec vitest run scripts/seed-dev.test.ts`, `node --test scripts/mobile/*.test.mjs` and `pnpm --filter @backspace/web e2e`. A failure under either version is fixed in this task.
- [ ] The seed test cleans up after itself: with no other suite running, the count from `ls "$TMPDIR" | grep -c backspace-seed-` is the same before and after one run of `pnpm --filter @backspace/server exec vitest run scripts/seed-dev.test.ts`, and the test's own teardown removes every path it records creating. Other suites (P1.1 and P1.6 run the server suite in the same level) can create these entries concurrently, so the global count is not the measure.
- [ ] After the one-time cleanup, `$TMPDIR` holds only `backspace-seed-*` entries that are younger than an hour or held open by a process, and the task notes list what was removed.
- [ ] `docs/systems/mobile-tooling.md` exists, its CLAUDE.md row sits directly below the `deployment.md` row, and no other CLAUDE.md line changes.
- [ ] `git status` in the task worktree is clean after the e2e (no stray `tests/.tmp/e2e-*`).

**Notes.**
- `run()` spawns every command with `detached: true`, so pnpm, tsx and node run in a new session that the worker's death does not reach. The fix is a watchdog outside that group: it holds a pipe from the worker, is told each group id on start and on settle, and on end of file (worker death by any path, SIGKILL included) sends SIGTERM and then SIGKILL to every group still registered. It must not keep the worker's event loop alive (unref the child and its pipe).
- `tsx` is a dependency of `@backspace/server` only; `packages/web/node_modules/.bin` has no `tsx`. So TypeScript run outside Playwright starts from `packages/server` with `--import tsx/esm`, as the fixture already does. The watchdog is plain `.mjs` run with `process.execPath`.
- The lost tail: after a collision the loop allocates a new port even when the deadline has passed. `waitForReady` then throws "did not report listening" at once, and `createWriteStream(logPath)` has already truncated the collided attempt's log. The fix checks the deadline before an attempt, keeps the collided attempt's tail, and keeps `SeededInstance.logPath` pointing at the attempt that booted.
- Node on this Mac: `/opt/homebrew/bin/node` is 25.9.0 and first on `PATH`; `/usr/local/bin/node` is 24.11.1 (universal binary); `.nvmrc` says 24; CI (`.github/workflows/ci.yml` line 31) runs `[20, 24]`, and its `pnpm -r test` already covers the seed test, but not the `node --test` suites or the e2e. Node 20 is `brew install node@20` (keg-only, 20.20.x, leaves `PATH` alone); run each command with the keg's `bin` prefixed to `PATH`. `better-sqlite3` 12.11.1 is a native module built for the installing Node's ABI, and the fixture runs the server with `process.execPath`. So run `pnpm rebuild better-sqlite3` under each version before its checks. Rebuild it again under the default Node afterwards, and confirm `pnpm --filter @backspace/server test` passes, or the build gate runs against a foreign binary. Change no workflow file.
- Machine cleanup (finding 11), with the list removed recorded in the task notes: `$TMPDIR/backspace-seed-*` (about 35 `.lock` files, one `-journal`, and `backspace-seed-*` and `backspace-seed-perm-*` directories from 2026-09-17 to 2026-09-25) and the P0 verification directories under `/tmp` whose names contain `seed` (`seed-race`, `seed-refusal`, `seedv`, `vseed*`, `verify-seed*`, `t0seed-verify` and siblings).
- Keep anything modified in the last hour or held open by a process (`lsof +D`), and keep `/tmp/backspace-merge-*`, `/tmp/backspace-dev-smoke.flock` and `/tmp/backspace-livekit.*`.
- The seed test (`packages/server/scripts/seed-dev.test.ts`) makes `backspace-seed-perm-*` at module load (line 69) and `backspace-seed-*` per test (line 100); record each path it creates and remove them in its teardown, fixing the teardown in this task if it leaks.
- Playwright 1.63.0 uses chromium 1243, chromium-headless-shell 1243, webkit 2359 and ffmpeg 1011 in `~/Library/Caches/ms-playwright`; older builds are also present there and are not a failure.
- P1.9 adds `e2e/screens/` and `e2e/screens/capture.ts` in the same level and does not touch `instance.ts`; keep the fixture's exports stable so its specs rebase cleanly.

---

## P1.2: Nonce, client

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.1 |
| Gate | build, review |
| Branch | `mobile/t1-nonce-client` |
| Commit subject | `feat(web): send a message nonce and reconcile pending messages by it` |
| Packages touched | `@backspace/web` |

**Goal.** Every message the client sends carries a nonce, and incoming messages reconcile the local optimistic entry by that nonce, falling back to the content match only for messages that carry none. That completes spec section 3 T1a on the client and I1's client bullet (master plan row P1.2). Identical content sent twice stays two distinct messages, and a retried attachment send deduplicates on the server (P1.1 answers a repeat with `200`) instead of posting twice. Spec 4.7: `pendingMessageStore` stays and gains nonce reconciliation.

**Files.**
- Modify: `packages/web/src/stores/chatStore.ts` (871 lines: `sendMessage` at 328 to 382, which builds a `temp_*` optimistic message; the content reconciliation in `addMessage` at :445 and in `addRealtimeMessage` at :482, both verified, each followed by a duplicated `temp_` content filter). Also modify `packages/web/src/stores/pendingMessageStore.ts` (`matchAndRemove` at 147 to 166), `packages/web/src/stores/pendingMessageRehydrate.ts` (`deferredSend` at 115 to 166, the two API calls at 135 and 141) and `docs/systems/uploads.md` (section 9: the store table row at line 509 and "Optimistic Bubble Lifecycle" steps 3 and 4 at 514 to 516).
- Change only if needed (earlier P1 file): `packages/web/src/hooks/chat/useComposer.ts` (created by P1.15). Change it only if, after the rebase, its `send()` calls the REST API itself instead of `chatStore.sendMessage` and the pending-bubble orchestrator.
- Create: `packages/web/src/stores/chatStore.nonce.test.ts`, `packages/web/src/stores/pendingMessageStore.nonce.test.ts`, `packages/web/src/stores/pendingMessageRehydrate.nonce.test.ts`.
- Delete: none. Existing test files are not modified.

**Interfaces consumed.** I1 (types and server behaviour from P1.1):
```ts
// packages/shared/src/types.ts
export interface CreateMessageRequest { content: string; attachments?: string[]; replyToId?: string; nonce?: string }
export interface CreateDmMessageRequest { content?: string; attachments?: string[]; replyToId?: string; nonce?: string }
// Message and DmMessage payloads gain: nonce?: string
```
```text
- Server: on unique violation, select the existing row and reply `200` with it; first creation stays `201`. Attachment ids on a repeat that are not on the existing message are ignored.
- WebSocket `message_create` payload and the DM relay event carry `nonce`.
```

**Interfaces produced.** I1, client bullet:
```text
- Client: `chatStore.sendMessage` passes `pendingBubble.clientId` as `nonce`; reconciliation of incoming messages uses `nonce` first and falls back to the content hash only for messages without one.
```
One name this plan pins beyond the master plan: `usePendingMessageStore` gains `takeByNonce(nonce: string): PendingBubble | null`. It removes and returns the bubble whose `clientId` equals the nonce, searching every channel key.

**Tests to add** (test first; mock `getApiForOrigin` as the existing store tests do):
- `chatStore.nonce.test.ts`:
  - `sendMessage` posts a UUID `nonce` equal to the optimistic message's `nonce`, for a space channel and for a DM.
  - The same text is sent twice. The echo carrying the second nonce removes only the second `temp_*` message, and the first stays until its own echo arrives.
  - An echo without a nonce removes the content-equal temp message as today.
  - An echo with an unknown nonce removes nothing.
  - A DM echo delivered through `addRealtimeMessage` under another DM id removes the bubble by nonce.
- `pendingMessageStore.nonce.test.ts`:
  - `takeByNonce` removes exactly one bubble across channels. It returns null for an unknown nonce and leaves content-equal bubbles in place.
  - Two bubbles with identical content and attachments are reconciled by their own nonces in reverse order.
- `pendingMessageRehydrate.nonce.test.ts`:
  - `deferredSend` sends `nonce: b.clientId` on both routes.
  - The attempt-1 retry after a 503 sends the same nonce.
  - A `200` reply removes the bubble like a `201`.

**Docs to update.** `docs/systems/uploads.md` section 9: the store table row (the text path now carries a nonce too) and lifecycle steps 3 and 4. Reconciliation is by `nonce` first and by content and sorted attachment ids only for messages without one. Today's step 4 claims a `userId === currentUser.id` check that the code does not make; the rewrite removes it. The wire contract is documented by P1.1 in `api.md` and `websocket.md` and is not restated here.

**Acceptance criteria.**
- [ ] `pnpm typecheck` passes; `pnpm --filter @backspace/web test -- --maxWorkers=2` exits 0; `pnpm --filter @backspace/web build` passes.
- [ ] `git diff --diff-filter=M --name-only feat/mobile-app...HEAD -- '*.test.ts' '*.test.tsx'` prints nothing.
- [ ] `grep -n matchAndRemove packages/web/src/stores/chatStore.ts` shows one call site, inside the shared helper.
- [ ] Every `sendMessage` call to the REST client in `packages/web/src` passes a `nonce` (reviewer greps `\.sendMessage(`), and no new `any` appears in the diff.
- [ ] With `pnpm dev` and the seed, sending the same text twice quickly in `#general` shows two messages and no leftover pending entry.
- [ ] `docs/systems/uploads.md` lifecycle steps match the code.

**Notes.**
- Decisions this brief pins (not in the master plan):
  - Attachment path: `deferredSend` passes `b.clientId` as `nonce` on both the space and the DM call. Every retry of the same bubble (the immediate retry at attempt 1, the manual retry from `Message.tsx` line 608, rehydrate after reload) reuses that `clientId`, so the server returns the existing message with `200` and the bubble is removed as on `201`.
  - Text path: `chatStore.sendMessage` mints one `crypto.randomUUID()` per call. It sets it as `nonce` on the optimistic `temp_*` message and sends it as `nonce`. The signature `(channelId, content, attachmentIds?)` is unchanged, so `MessageInput.tsx` line 598 (`sendGif`) and `useComposer` need no change.
  - One reconciliation helper, used by both `addMessage` and `addRealtimeMessage`, replaces the two duplicated blocks:
    - When the incoming message has a `nonce`, it calls `takeByNonce` and removes every `temp_*` message with that nonce, and nothing else.
    - When it has none, it runs today's `matchAndRemove` and `temp_` content filter unchanged.
    - A nonce that matches nothing never falls back to content.
  - The nonce match is not scoped to a channel key: a DM echo can land under a different DM id than the one the bubble was stored under (`useWebSocket.ts` reroutes to `primaryId` at 754 and to `existingDm.id` at 781).
- Repository and contract disagree on one fact: I1 says `chatStore.sendMessage` passes `pendingBubble.clientId`, but in the repository `chatStore.sendMessage` handles only the text path, with a `temp_*` message and no `PendingBubble`. Attachment sends are staged as bubbles by `MessageInput.tsx` lines 354 to 375 (moved into `useComposer` by P1.15) and posted by `deferredSend`. The contract holds as "the client-minted id of the optimistic entry is the nonce" on both paths. `uploads.md` line 509 already records that text-only messages are outside `pendingMessageStore`.
- The REST reply is not inserted into the store. The WebSocket echo remains the only insertion path, because DM echoes are rerouted to primary ids in `useWebSocket.ts`, and inserting the reply would bypass that. The nonce makes a late echo safe either way.
- There is no author check on the nonce match. A nonce is a UUID that nobody sees before the server broadcasts it, and a federated echo carries a replicated user id, which is why today's content match skips the author too.
- `crypto.randomUUID()` gives 36 characters, inside T1a's 64-character limit. Bubbles persisted before this task already hold UUID `clientId`s, so their retries carry nonces after the upgrade.
- `MessageWithUser` extends `Message` (`packages/shared/src/types.ts` 206 and 217), so after P1.1 the optional `nonce` field is typed on the temp message without a cast.

---

## P1.5: useLiveKit onto the media plane

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.4 |
| Gate | build, review |
| Branch | `mobile/t1-livekit-split` |
| Commit subject | `refactor(web): run useLiveKit on the media plane` |
| Packages touched | `@backspace/web` |

**Goal.** Splits `hooks/useLiveKit.ts` as spec section 3 T1c describes (master plan row P1.5, I3): Room lifecycle moves into the `BrowserMediaPlane` that P1.4 built, reached through `selectMediaPlane()`; tile derivation moves to `media/tiles.ts` and identity parsing to `media/identity.ts`; the hook keeps the state wiring into `voiceStore` and its return shape. `useTrackStats` reaches the Room through `browser()`. Existing voice tests pass unchanged, and `voice.md` documents the split. If the split breaks a voice test that two rounds cannot fix, the spec section 9 fallback in Notes applies.

**Files.**
- Create: `packages/web/src/media/tiles.ts`, `packages/web/src/media/identity.ts`, `packages/web/src/media/tiles.test.ts`, `packages/web/src/media/identity.test.ts`, `packages/web/src/hooks/useLiveKit.plane.test.ts`.
- Modify: `packages/web/src/hooks/useLiveKit.ts` (1031 lines, verified: `_activeRoom` at 42, `getActiveRoom` at 66, the types at 70 to 107, `deriveGridTiles` at 109, `setStreamSubscription` and `setCameraSubscription` at 135 and 146, `parseIdentity` at 157, `connect` at 603 with `new Room(...)` at 678 and the `RoomEvent` handlers at 683 to 857, the return at 1030).
- Modify: `docs/systems/voice.md` (the client file list at line 5, and the `## Media plane` section that P1.4 creates before `## Audio Processing`, line 435 today).
- Change only where the hook needs something P1.4 left out (earlier P1 files): P1.4's `media/BrowserMediaPlane.ts` and its test, keeping I3's names.
- Delete: none. No existing importer is repointed.

**Interfaces consumed.** I3, from P1.4:
```ts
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
  dataReceived: (d: { fromIdentity: string; payload: Uint8Array }) => void
  micPermissionDenied: () => void
  audioFocusLost: () => void
  error: (e: { code: string; message: string }) => void
}
export interface BrowserMediaExtensions { room: import('livekit-client').Room }
// packages/web/src/media/BrowserMediaPlane.ts   export class BrowserMediaPlane implements MediaPlane; export function getActiveRoom(): Room | null
// packages/web/src/media/selectMediaPlane.ts    export function selectMediaPlane(): MediaPlane
```
```text
The interface is in spec section 3 T1c and is copied verbatim into `packages/web/src/media/MediaPlane.ts`. Additional names:
- `participantId` in every MediaPlane method and event is the LiveKit identity string (`participant.identity`), the same key `setStreamSubscription` and the deafen and viewer-detection protocols use today; `trackId` is the track sid. `dataReceived` therefore carries `fromIdentity`, and discrimination between the deafen and viewer-detection payloads stays by parsing, since neither uses a topic today.
- The `capabilities` flags `camera`, `screenShare`, `videoTiles` and `stats` describe what is reachable through `browser()`; the shell plane reports them `false`. Screen share keeps the existing API in `utils/screenShare.ts` (`publishScreenShare(room, stream)`, `stopScreenShare(room)`, `republishScreenShare`, `changeScreenShare` and the rest), called with `browser().room`. Camera selection and the local video track stay on the existing code paths in `useLiveKit.ts`, guarded by `capabilities.camera`.
```

**Interfaces produced.** I3:
```ts
// packages/web/src/media/tiles.ts               ParticipantInfo, UserTile, StreamTile, GridTile, deriveGridTiles, setStreamSubscription, setCameraSubscription moved here, same signatures as today
// packages/web/src/media/identity.ts            parseIdentity moved here, same signature as today
```
```text
- `hooks/useLiveKit.ts` keeps re-exporting `getActiveRoom`, `ParticipantInfo`, `UserTile`, `StreamTile`, `GridTile`, `deriveGridTiles`, `setStreamSubscription`, `setCameraSubscription` and `parseIdentity` from their new modules so `hooks/useTrackStats.ts`, `utils/voice.ts` and `components/voice/StreamTile.tsx` do not change in P1.5.
```

**Tests to add** (test first):
- `media/tiles.test.ts`: a camera tile only with a live track; a stream tile keyed `${identity}:stream`; the subscription helpers toggle only their sources, and a null room is a no-op.
- `media/identity.test.ts`: `parseIdentity` with and without a colon.
- `hooks/useLiveKit.plane.test.ts` mocks `media/selectMediaPlane` to return a fake plane whose `browser()` is null:
  - `connect` calls `plane.connect` with the token URL and token and the mic and deafen state.
  - `connectionState`, `participantJoined`, `trackPublished`, `activeSpeakers`, `connectionQuality` and a deafen `dataReceived` land in `voiceStore`.
  - `toggleMic` calls `setMicEnabled`, and `disconnect` calls `plane.disconnect` and resets state.
  - No `livekit-client` `Room` is constructed.
  - The hook's exports are the same function objects as the new modules' (`deriveGridTiles`, `getActiveRoom`, `parseIdentity`).

**Docs to update.** `docs/systems/voice.md`:
- Add `media/MediaPlane.ts`, `BrowserMediaPlane.ts`, `selectMediaPlane.ts`, `tiles.ts` and `identity.ts` to the client file list.
- Extend P1.4's `## Media plane` section (before `## Audio Processing`) with which calls go through plane methods and which through `browser()`, the capability flags, the re-export rule and why importers were not repointed, and any reduction taken under the fallback. Do not add a second section before `## Local LiveKit for development and testing`.
- It also records that `utils/voice.ts` `broadcastDeafenViaLiveKit` (line 44) still publishes through `getActiveRoom()`, which returns null under a shell plane, so P3 moves it to `sendData`.

**Acceptance criteria.**
- [ ] `pnpm typecheck` passes; `pnpm --filter @backspace/web test -- --maxWorkers=2` exits 0; `pnpm --filter @backspace/web build` passes.
- [ ] `git diff --diff-filter=M --name-only feat/mobile-app...HEAD -- '*.test.ts' '*.test.tsx'` prints nothing, and in particular these pass unmodified: `hooks/useLiveKit.capture.test.ts`, `hooks/teardownDmCall.test.ts`, `utils/voiceActions.screenShare.test.ts`, `utils/screenShare.test.ts`, `utils/screenShare.stopPaths.test.ts`, `utils/voice.reconnect.test.ts`, `utils/clearSpaceVoiceForDmCall.test.ts`, `utils/requestMicPermission.test.ts`, `utils/voiceStateSync.test.ts`, `components/voice/VoiceGrid.test.tsx`, `VoiceControlBar.test.tsx`, `VoiceChannel.test.tsx` and `components/layout/MobileVoiceFullScreen.test.tsx`.
- [ ] `git diff feat/mobile-app...HEAD --name-only` lists none of the current importers of `hooks/useLiveKit`: `useTrackStats.ts`, `utils/voice.ts`, `StreamTile.tsx` and the 17 others found by `grep -rn "from '.*useLiveKit'" packages/web/src`.
- [ ] `hooks/useLiveKit.ts` constructs no `Room` and subscribes to no `RoomEvent` outside code reached through `browser()`.
- [ ] With `pnpm dev`, `scripts/mobile/livekit-dev.sh start` and seed_alice and seed_admin in `Lounge` (seed_bob, a Guest, lacks `CONNECT` there), both hear each other: mute, deafen, speaking rings, screen share and the stats popover still work.
- [ ] `voice.md` describes the split as built, including any fallback.

**Notes.**
- Decisions this brief pins (not in the master plan):
  - Through plane methods and events (so the P3 shell plane slots in): connect and disconnect; `setMicEnabled`, which the browser plane backs with today's `republishMicrophone` AudioManager-generation semantics; `setDeafened`; `sendData`/`dataReceived` for the deafen and viewer-detection payloads, told apart by parsing as today; participant, speaker and connection-quality events into `voiceStore`.
  - Through `browser()`, guarded by `capabilities`: screen share via `utils/screenShare.ts` with `browser().room`, camera selection and the local video track, `LocalTrackPublished`/`LocalTrackUnpublished` handling, and `MediaStreamTrack` fields of `ParticipantInfo`.
  - With `browser()` returning null, participants are derived from events alone, with null tracks.
  - `getActiveRoom()` is the one in `media/BrowserMediaPlane.ts` (the active browser plane's room) and is re-exported by the hook. `useTrackStats.ts` keeps calling it, which is how it reaches the Room through `browser()` without changing.
  - `_connectGeneration` and `_activeTrackUpdate` stay in the hook. The hook still returns `{ room, isConnected, isConnecting, connectionState, connectedChannelId, connectionError, connect, disconnect, toggleMic }`, with `room` being `browser()?.room ?? null`.
- `useLiveKit.capture.test.ts` constrains the design:
  - It mocks `livekit-client`'s `Room` with a subclass whose `connect` and `disconnect` are mocks, so the plane must construct the Room with `new Room(...)` from `livekit-client`.
  - It reads `result.current.room` and emits `RoomEvent.ConnectionStateChanged`, `LocalTrackPublished` and `Disconnected` on it inside synchronous `act()` calls, so the plane's event translation must be synchronous.
  - It expects `connectionError === 'connect_failed'` after `DisconnectReason.JOIN_FAILURE`, so the disconnect reason must survive the translation.
- `VoiceGrid.test.tsx`, `MobileVoiceFullScreen.test.tsx`, `voiceActions.screenShare.test.ts` and `teardownDmCall.test.ts` mock `hooks/useLiveKit` by path, so the consumers must keep importing from there.
- The Room options today are `{ adaptiveStream: true, dynacast: true, publishDefaults: { videoCodec: 'h264', simulcast: true } }` (line 678). If P1.4's plane builds its Room differently, the hook's options win.
- Spec section 9 fallback: if a voice test cannot be made to pass within two rounds, keep `tiles.ts`, `identity.ts`, `getActiveRoom` in the plane, and Room construction plus connect and disconnect through the plane. Leave mic, deafen, data and participant derivation on `browser().room` in the hook, record the parked remainder in `voice.md` and the task notes, and the phase report lists it for P2.
- `ParticipantInfo` references the `livekit-client` `Track` type (`lkVideoTrack`, `lkScreenTrack`), so `media/tiles.ts` imports that type. That is expected, since tiles are browser-plane data.

---

## P1.7: Push storage and routes

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.1, P1.6 |
| Gate | build, review |
| Branch | mobile/t1-push-routes |
| Commit subject | feat(server): store push subscriptions and count sockets per device |
| Packages touched | `packages/shared`, `packages/server` |

**Goal.** The server gets VAPID keys and a subscription store, and it knows which devices of a user have an open socket. This task adds migration `0015` (`push_subscriptions` plus two `instance_settings` columns), the key minting in `ensureDefaults`, the three `/api/push` routes, `deviceId` on the WebSocket auth message with a per-user device socket count, the database side of P1.6's sender ledger, and the `web-push` capability. It implements the storage, route and device-presence parts of spec section 3 T1d, master plan row P1.7 and the matching lines of I4. The web client half (device id module, `api.push`, the auth frame's `deviceId`, the opt-in) belongs to P1.14, and the triggers belong to P1.8.

**Files.**
- Create: `packages/server/drizzle/0015_<generated>.sql`, `packages/server/drizzle/meta/0015_snapshot.json` and the `_journal.json` entry, all from `pnpm --filter @backspace/server db:generate` after P1.1's `0014` has merged (never hand-written). Also `packages/server/src/push/store.ts` (keys, subscriptions, ledger), `packages/server/src/routes/push.ts` (`pushRoutes`), and the tests below.
- Modify: `packages/server/src/db/schema.ts` (`pushSubscriptions` table at the end of the file; `vapidPublicKey`, `vapidPrivateKey` in `instanceSettings` after `installedAt`, :345), `packages/server/src/db/migrate.ts` (`ensureDefaults` step 2d after the `installed_at` step 2c), `packages/server/src/index.ts` (register `pushRoutes` beside `instanceRoutes`, :199), `packages/server/src/ws/handler.ts` (`ConnectionManager.addConnection` :143 and `removeConnection` :154; auth branch :1778 to :1814), `packages/server/src/utils/userDeletion.ts` (`tombstoneUser` :101, beside the `read_states` delete at :145), `packages/server/src/routes/users.ts` (change-password handler, `passwordChangedAt` write at :120), `packages/shared/src/types.ts` (the `auth` variant of `ClientEvent` at :399; request and response types in P1.6's "Push Types" section), `docs/systems/api.md`, `database.md`, `websocket.md`.
- Change (earlier P1 files): `docs/systems/push.md` (P1.6), a new section only.
- Delete: none.

**Interfaces consumed.** I1, the ordering of the migrations; I4, the registry P1.1 created and the sender contract P1.6 built:

```text
- Columns: `messages.client_nonce TEXT NULL`, `dm_messages.client_nonce TEXT NULL`; unique indexes `messages_user_nonce_idx (user_id, client_nonce)` and `dm_messages_user_nonce_idx (user_id, client_nonce)`. Migration generated with `pnpm --filter @backspace/server db:generate`; it is ordinal `0014` (the last one on `main` is `0013_lucky_mysterio.sql`). The push migration in I4 is `0015` and its task waits for this one.
Size cap (P0.8 spike): a UnifiedPush distributor cuts any body over 4096 bytes without an error, and a cut `aes128gcm` body no longer decrypts. Every encrypted body is therefore at most 4096 bytes, which is 3993 bytes of plaintext in one record. The payload is built to fit by construction: `params.preview` at most 200 code points, `author`, `channel` and `space` at most 100 code points each, each truncated with an ellipsis; ids are at most 64 characters. `sender.ts` asserts the encrypted length and, if it is ever exceeded, drops that push with a logged error rather than sending it. A test encrypts a payload whose every field is at its limit in four-byte characters and asserts the body is at most 4096 bytes. There is no fetch hint: a service worker holds no auth token, so it could not fetch the content.
```

**Interfaces produced.** I4, routes, table, keys, device presence and the capability:

```text
| Method | Path | Body | Reply |
|---|---|---|---|
| GET | `/api/push/vapid-public-key` | none | `{ publicKey: string }` (base64url, uncompressed P-256 point) |
| POST | `/api/push/subscriptions` | `{ endpoint, keys: { p256dh, auth }, transport: 'webpush' \| 'unifiedpush' \| 'relay', deviceId, deviceLabel }` | `201 { id }` or `200 { id }` on upsert |
| DELETE | `/api/push/subscriptions` | `{ endpoint }` | `204` |
Table `push_subscriptions`: `id TEXT PK`, `user_id TEXT FK users`, `endpoint TEXT UNIQUE`, `p256dh TEXT`, `auth TEXT`, `transport TEXT`, `device_id TEXT`, `device_label TEXT`, `created_at INTEGER`, `last_used_at INTEGER NULL`, `failure_count INTEGER DEFAULT 0`.
`instance_settings` gains `vapid_public_key TEXT NULL`, `vapid_private_key TEXT NULL`, minted in `ensureDefaults`. Migration ordinal `0015`, generated after I1's `0014` has merged.
WebSocket auth message gains `deviceId?: string`. The server keeps a map `deviceId -> socket count` per user and pushes to subscriptions whose `device_id` has zero sockets.
`InstanceInfoResponse` gains `capabilities?: string[]`. The server builds the list from a registry in `packages/server/src/utils/capabilities.ts` (`registerCapability(name)`, `listCapabilities()`); P1.1 registers `message-nonce`, P1.7 registers `web-push`, so no task advertises another task's work. Absent means unsupported.
```

Plan-pinned names (P1.8 and P1.14 use them): `ConnectionManager` gains `getConnectedDeviceIds(userId: string): ReadonlySet<string>`, and `addConnection` takes an optional third argument `deviceId: string | null`. `ws/handler.ts` exports `parseDeviceId(value: unknown): string | null`, which accepts `^[A-Za-z0-9-]{8,64}$`. `push/store.ts` exports `getVapidKeys(): { publicKey: string; privateKey: string }`, `listSubscriptionsForUser(userId: string): { id: string; endpoint: string; p256dh: string; auth: string; deviceId: string }[]` and `pushSubscriptionLedger: PushSubscriptionLedger`, which implements P1.6's ledger type. `packages/shared/src/types.ts` gains `PushTransport`, `PushSubscriptionRequest` (`deviceLabel` optional), `PushSubscriptionResponse` and `VapidPublicKeyResponse`, all in P1.6's "Push Types" section.

**Tests to add** (test-first; server tests follow `routes/instance.test.ts`: `vi.mock('../db/index.js')` over an in-memory database with every `drizzle/*.sql` applied):
- `packages/server/src/db/migrate.test.ts` (existing): `ensureDefaults` mints both keys when both are null (public key decodes to 65 bytes starting `0x04`, private key to 32 bytes), keeps them unchanged on a second run, and re-mints both when only one is present.
- `packages/server/src/routes/push.test.ts`:
  - GET returns the stored public key and gives 401 without a token.
  - POST gives 201 with a new id; a repeat of the endpoint gives 200 with the same id. An endpoint registered by another user moves to the caller with the new keys, and its `failure_count` resets.
  - POST gives 400 `validation_failed` for: a non-`https:` endpoint, one refused by P1.6's `endpointPolicy.ts` (mocked), one longer than 2048 characters, `p256dh` not a 65-byte point, `auth` not 16 bytes, an unknown `transport`, a bad `deviceId`, and a `deviceLabel` over 100 characters.
  - A 21st subscription evicts the one least recently used.
  - DELETE gives 204 and removes the caller's row; for another user's endpoint it gives 204 and leaves the row.
  - `tombstoneUser` and a password change both remove the user's rows.
- `packages/server/src/push/store.test.ts`: `recordSuccess` sets `failure_count` 0 and stamps `last_used_at`; `recordFailure` returns the incremented count; `remove` deletes; `listSubscriptionsForUser` returns only that user's rows.
- `packages/server/src/ws/deviceSockets.test.ts`, with fake socket objects on `connectionManager`: two sockets on one device count 2, and closing one keeps the device connected. The last close removes the device. Sockets without a device id count for no device. Users are isolated. `parseDeviceId` rejects non-strings, the empty string, 65 characters and non-matching characters.
- `packages/server/src/routes/instance.test.ts` (existing): `capabilities` contains `web-push` once `pushRoutes` is registered.

**Docs to update.**
- `api.md`: new section "Push (`routes/push.ts`), auth required" with the three routes, validation, the upsert-and-move rule, the cap of 20 and 204 idempotency. In the Instance section, add `web-push` to the capability list.
- `database.md`: `push_subscriptions` under a new "Push Tables" heading, and the two keys under "Instance Settings".
- `websocket.md`: Auth Flow step 2 gains `deviceId`, with the device count and what it gates.
- `push.md`: a "Storage, routes and device presence" section: key minting, the ledger on the table, the eviction and removal rules. It links to `api.md` and `database.md` rather than repeating them.

**Acceptance criteria.**
- [ ] `ls packages/server/drizzle | grep '^0015_'` shows exactly one file, and the journal has one more entry than after P1.1.
- [ ] `pnpm typecheck` exits 0; `pnpm --filter @backspace/server test -- --maxWorkers=2` exits 0.
- [ ] `scripts/mobile/dev-smoke.sh` exits 0.
- [ ] Under `pnpm dev`, `GET /api/instance/info` lists `web-push`. An authenticated `GET /api/push/vapid-public-key` returns the same key across restarts.
- [ ] No route, trigger or client file of P1.8, P1.10 or P1.14 is in the diff; `git diff --stat -- packages/web` is empty.
- [ ] Every rejected POST names the failing field in `details` and writes nothing.

**Notes.**
- Key format and generator come from P1.6: `generateVapidKeys()` in `push/vapid.ts` returns the base64url forms these columns store. `ensureDefaults` (`db/migrate.ts:8`) is synchronous and uses the raw better-sqlite3 handle. Mint both keys and write them in one `UPDATE` inside the existing `id = 1` row.
- The ledger is P1.6's `PushSubscriptionLedger` (`recordSuccess`, `recordFailure` returning the count after the increment, `remove`). The sender itself calls `remove` on the fifth consecutive failure. This task only implements the three methods on the table.
- Endpoint policy: reuse P1.6's `push/endpointPolicy.ts` (it wraps `validateExternalUrl` from `utils/ssrf.ts:19` and requires `https:`). Do not write a second validator. Tests mock it, as P1.6's tests do.
- Upsert: `endpoint` is globally unique. A browser keeps one subscription per service worker, so a second account on the same device re-registers the same endpoint and takes it over. Only the caller's rows are ever deleted.
- Removal: a password change and `tombstoneUser` delete all of the user's subscriptions, because a revoked session must not keep receiving that user's notifications. P1.14 re-registers an existing browser subscription on every start and after every login, so a legitimate device heals itself. The FK cascade covers hard deletes.
- Device presence: `addConnection` is called at `handler.ts:1814`. Every close path, including the heartbeat `terminate` at :1901, reaches `removeConnection`, which must decrement exactly once. An invalid or absent `deviceId` never fails auth; the socket then counts for no device. The master row calls this "the presence map"; it is I4's per-user `deviceId -> socket count`, independent of `isUserOnline` (:319) and the presence grace timers.
- Error codes: use the existing `validation_failed` (with a `details.field`) and `unauthorized`; add no new `ErrorCode`, so `errors.json` does not change.
- GET needs a token, like the other two routes. Its only callers are signed-in clients, and this keeps unauthenticated surface flat. Rate-limit POST and DELETE per user with the route-level `config.rateLimit` pattern (`routes/auth.ts:475`), at 30 per minute.
- Register `web-push` inside the `pushRoutes` plugin body, as P1.1 does for `message-nonce` in `messageRoutes`. P1.1's registry is idempotent.
- `push.md` and its CLAUDE.md row were created by P1.6. Add a section, and do not reflow P1.6's text.

---

## P1.10: Service worker conversion

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.9 |
| Gate | build, review |
| Branch | mobile/t2-service-worker |
| Commit subject | feat(web): build the service worker from source with push and badge handling |
| Packages touched | `packages/web` |

**Goal.** The PWA service worker moves from `generateSW` to `injectManifest`. `packages/web/src/sw.ts` carries:
- the precache;
- a `push` handler that renders a `PushPayload` from the `push` keys of the bundled `mobile` catalog (added here in en, de and ru), in the language stored in IndexedDB;
- a `notificationclick` handler that focuses a window or opens the deep link with I4's origin mapping;
- the app badge through `setAppBadge`.

`SwUpdatePrompt` keeps auto-updating through `virtual:pwa-register/react`, and a Playwright test with a rebuilt bundle proves it. This implements the service-worker paragraph of spec section 3 T2 and master plan row P1.10. The opt-in and the page-side language writer belong to P1.14.

**Files.**
- Create: `packages/web/src/sw.ts`; `packages/web/src/sw/swDb.ts`, `sw/renderPush.ts` and `sw/deepLink.ts` (lib-neutral, shared by the worker and the page); `packages/web/tsconfig.sw.json`; `packages/web/src/platform/pushNavigation.ts`; `packages/web/e2e/sw-update.spec.ts`, `packages/web/e2e/sw-push.spec.ts`; the unit tests below.
- Modify: `packages/web/vite.config.ts` (the `VitePWA` block, :13 to :38); `packages/web/package.json` (devDependencies, `build` and `typecheck` scripts) and `pnpm-lock.yaml`; `packages/web/tsconfig.json` (exclude `src/sw.ts`); `packages/web/src/vite-env.d.ts` (build id constant); `packages/web/src/main.tsx`.
- Modify, continued: `packages/web/src/platform/notifications.ts` (`updateBadgeCount` :41); `packages/web/src/components/NotificationController.tsx` (click effect :21, badge effect :103); `packages/web/src/locales/{en,de,ru}/mobile.json` (new top-level `push`); `docs/systems/localization.md`.
- Change (earlier P1 files): `docs/systems/push.md` (P1.6, extended by P1.7), a new section only. Delete: none.

**Interfaces consumed.** I4, the payload types from P1.6; I2, the home origin from P1.3; I5, the router's URL mapping from P1.9:

```ts
export type PushKey = 'push.dm' | 'push.mention' | 'push.call' | 'push.friendRequest'
export interface PushPayload {
  key: PushKey
  params: { author: string; channel?: string; space?: string; preview?: string }
  deepLink: { origin: string; spaceId?: string; channelId?: string; dmId?: string; userId?: string }
  ts: number
}
export function homeOrigin(): string          // 'https://chat.example'
```

```text
Router and URL: the URL stays the source of the current channel, because `AppLayout` derives `currentChannelId` from `useParams` and acks, unread state and sound suppression hang off it. `openChat` navigates with react-router to `/channels/<spaceId>/<channelId>` (DMs `/channels/@me/<channelId>`, the routes in `App.tsx`) and sets `pane` to `chat`; `setHome` for a space navigates to `/channels/<spaceId>` without a channel. In the other direction one effect in `router/history.ts` maps every URL change it did not cause (deep link, `notificationclick`, a jump from search or the inbox, the interface-scale handoff that `useMobileRouteSync` handles today) into `home`, `chat` and `pane`. Remote channels use the same routes with the origin carried as the desktop does (`getChannelOrigin`). `uiStore` loses `mobileScreen`, `mobileStack`, `pushMobileScreen`, `popMobileScreen`, `setMobileTab` once the old layout is deleted (P2.12); until then both coexist and `AppLayout` renders `MobileApp`.
```

**Interfaces produced.** I4, the catalog keys, the client's origin mapping (`resolvePushOrigin`), and the worker half of the language line (the page-side writer is P1.14's half):

```text
Catalog keys in `packages/web/src/locales/<lang>/mobile.json` under `push`: `dm`, `mention`, `call`, `friendRequest`, each with `title` and `body` using `{{author}}`, `{{channel}}`, `{{space}}`, `{{preview}}`.
`deepLink.origin` is the origin of the instance that sent the push; the client maps it to the empty home sentinel when it equals `homeOrigin()`, and to the connected instance otherwise, so a push about a connected instance routes correctly.
The service worker's language: the client writes `{ language }` to the IndexedDB database `backspace-sw`, store `settings`, key `language`, on every language change and at subscribe time; the worker reads it on `push` and falls back to `en`.
```

Plan-pinned names:
- `sw/swDb.ts` exports `openSwDb()` (database `backspace-sw`, version 1, store `settings` created in the upgrade callback), `readSwLanguage(): Promise<'en' | 'de' | 'ru'>`, `readBadgeCount(): Promise<number>` and `writeBadgeCount(count: number): Promise<void>` (key `badge`, value `{ count }`). `openSwDb` is the only opener of `backspace-sw`: P1.14's `writeSwLanguage` opens the database through it and has no upgrade callback of its own, so a later version bump lives in one place.
- `sw/renderPush.ts` exports `renderPush(payload: unknown, language: string): { title: string; body: string; tag: string; data: PushPayload['deepLink'] } | null`, and `sw/deepLink.ts` exports `pathForDeepLink(deepLink: PushPayload['deepLink']): string`.
- `platform/pushNavigation.ts` exports `resolvePushOrigin(origin: string): string | null` and `onPushNotificationOpen(cb: (target: { origin: string; path: string }) => void): () => void`. The worker posts `{ type: 'backspace:push-open', deepLink }` to the client it focuses.
- The build defines `__BACKSPACE_BUILD_ID__` from the environment variable `BACKSPACE_BUILD_ID` (default `'local'`), and `main.tsx` writes it to `document.documentElement.dataset.build`.

**Tests to add** (test-first):
- `src/sw/renderPush.test.ts`: all four keys render in en, de and ru with their params; an absent param renders empty and the text is trimmed; the tag is `<origin>|<dmId or channelId or userId>|<key>`; an unknown key, a non-string param or a missing `deepLink.origin` gives `null`; an unsupported language falls back to en.
- `src/sw/swDb.test.ts` (fake-indexeddb): `{ language: 'de' }` at key `language` reads as `de`; a missing or unsupported value reads as `en`; the badge count round-trips. `src/sw/deepLink.test.ts`: a channel gives `/channels/<spaceId>/<channelId>`, a DM `/channels/@me/<dmId>`, a user id alone `/channels/@me`; ids are URI-encoded.
- `src/platform/pushNavigation.test.ts`: `homeOrigin()` maps to `''`, a connected instance's origin to itself, and an unknown or disconnected origin to `null` with no navigation; foreign message types are ignored.
- `src/platform/notifications.test.ts`: outside Electron, `updateBadgeCount` calls `navigator.setAppBadge(n)`, or `clearAppBadge()` at 0, and stores the count; it is a no-op without the API; Electron still uses `window.backspace.setBadgeCount`.
- `e2e/sw-update.spec.ts` (both projects; `beforeAll` timeout at least 240 s): `beforeAll` builds bundle B with `vite build --outDir <tmp>` and `BACKSPACE_BUILD_ID=e2e-sw-b`. The test loads the app, waits for an active worker, swaps `packages/web/dist` for B, and calls `registration.update()`. It expects a reload whose `dataset.build` is `e2e-sw-b`, and restores the original `dist` in a `finally`.
- `e2e/sw-push.spec.ts` (Chromium only, skipped elsewhere with a reason): as seed_alice with notifications granted, the test writes `{ language: 'de' }` to IndexedDB. Inside the worker (`context.serviceWorkers()[0].evaluate`) it dispatches a `PushEvent` with a `push.mention` payload for Orbit Station `#general`, and asserts one German notification with the expected tag. It then dispatches `notificationclick` and expects the URL `/channels/<spaceId>/<channelId>`.

**Docs to update.**
- `push.md`: a "Service worker" section covering the `injectManifest` build, precache and navigation fallback, `push` rendering (catalog subset, language source, tag), the badge counter, the click flow with origin mapping, the update path, and the build id.
- `localization.md` "Namespaces": `mobile.push` is also bundled into the service worker, rendered without i18next, and must keep plain `{{name}}` placeholders.

**Acceptance criteria.**
- [ ] `pnpm typecheck` exits 0, including `tsc -p tsconfig.sw.json`; `pnpm check:i18n` reports no findings.
- [ ] `pnpm --filter @backspace/web build` writes `dist/sw.js` with an inlined precache manifest and no `workbox-*.js` sibling. `grep -c "Home instance" packages/web/dist/sw.js` prints 0, which proves the rest of the catalog is not bundled.
- [ ] `pnpm --filter @backspace/web test -- --maxWorkers=2` and `pnpm --filter @backspace/web e2e` pass on both projects. If WebKit cannot register a worker on `http://127.0.0.1`, `sw-update.spec.ts` skips there with that reason, and the task result says so.
- [ ] After the e2e run the original `dist` is back in place, `scripts/mobile/dev-smoke.sh` exits 0, the desktop layout is unchanged, and nothing under `packages/web/src/mobile/` is modified.

**Notes.**
- Today's `VitePWA` config (`vite.config.ts:13`) sets `registerType: 'autoUpdate'` and a `workbox` block: `navigateFallback: '/index.html'`, the denylist `/^\/api/`, `/^\/ws/`, `/^\/uploads/`, `skipWaiting`, `clientsClaim`, `cleanupOutdatedCaches` and a 3 MiB cap. All of it moves into `sw.ts`: `precacheAndRoute`, `cleanupOutdatedCaches`, a `NavigationRoute` over `createHandlerBoundToURL('/index.html')` with the same denylist, `self.skipWaiting()` and `clientsClaim()`. The config gains `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'` and `injectManifest: { maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, rollupFormat: 'iife' }`. `manifest` and `includeAssets` stay. The worker stays off under `vite dev`.
- `components/ui/SwUpdatePrompt.tsx` exports `SwAutoUpdate` (mounted at `App.tsx:59`). It calls `update()` every 60 s and reloads on `controllerchange`, and it stays unchanged; the update spec is the proof.
- Dependencies: `workbox-core`, `workbox-precaching` and `workbox-routing` 7.4.1 (MIT) are already in the lockfile through `vite-plugin-pwa` and in the pnpm store. Add them as direct devDependencies with the justification "`sw.ts` imports them under `injectManifest`". `idb` ^8.0.3 and `fake-indexeddb` are already present.
- Types: `sw.ts` needs the `WebWorker` lib, which conflicts with the DOM lib of `tsconfig.json`. So `sw.ts` is typed only by `tsconfig.sw.json` (`ES2022` and `WebWorker`, including `src/sw.ts` and `src/sw/**`), which is chained into `build` and `typecheck`. The `src/sw/` modules use no DOM or worker global beyond `indexedDB`.
- Catalog: import only the `push` named export of each `mobile.json` so Vite tree-shakes the rest. `check:i18n` enforces parity and placeholders; values made only of placeholders, like `{{author}}`, are exempt from the untranslated rule. This branch has en, de and ru only. The params are:
  - `dm`: `author`, `channel`, `preview`;
  - `mention`: `author`, `channel`, `space`, `preview`;
  - `call` and `friendRequest`: `author`.
  An empty rendered body shows the title alone.
- Click: close the notification, focus a window client (`includeUncontrolled: true`, visible first) and post the open message to it; with no window, call `clients.openWindow(pathForDeepLink(...))`. `NotificationController` maps the origin with `resolvePushOrigin`: `homeOrigin()` becomes `''`, and any other origin must be `status === 'connected'` in `instanceStore`. It then calls `navigate(path)`, and the I5 history effect maps that on mobile. Remote channels resolve through `channelOriginMap` after their `ready`. The local-notification path at `NotificationController.tsx:21` is unchanged.
- Badge: the page writes the count it shows (`unreadChannels.size` today; P1.18 switches the mobile layout's source to the I11 unread total in `NotificationController`'s badge effect), and the worker adds one per push. `navigator.setAppBadge` exists on some platforms only, so every call is guarded.
- The server serves `packages/web/dist` from disk (`server/src/index.ts:167`), so swapping files mid-test is safe, and `pnpm e2e` rebuilds before it runs. The CSP allows `worker-src 'self'` (`server/src/utils/csp.ts:95`). This is not a screen task; it owns no `e2e/screens` spec.

---

## P1.11: Rail and space panel

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.9 |
| Gate | build, review, screen (layout subset) |
| Branch | `mobile/t2-rail-space-panel` |
| Commit subject | `feat(mobile): add the space rail and the space panel` |
| Packages touched | `@backspace/web` |
| e2e screen spec | `packages/web/e2e/screens/space-panel.spec.ts` |

**Goal.** Replace P1.9's placeholder rail and space panel with the real home surfaces of spec 4.3 (the Home and Space panel bullets) against reference `03-space-channels-userbar.png`: the rail with the Messages button, instance groups, folders, unread dots, speaker badges and empty mention-badge slots, the space panel with its header, search field, invite button, collapsible categories, channel and voice rows, the space sheet, and the long-press action sheets. It implements master plan row P1.11; the mention counts that fill the slots arrive in P1.18.

**Files.**
- Create: `packages/web/src/mobile/home/railModel.ts` (pure derivation of the rail: groups, entries, per-space flags) and `railModel.test.ts`; `packages/web/src/mobile/home/folderOps.ts` (pure create-folder, move-to-folder, remove-from-folder, ungroup on `spaceLayout` plus folder data) and `folderOps.test.ts`; `packages/web/src/mobile/home/railBadges.ts` (the interim badge hooks named under Interfaces produced) and `railBadges.test.ts`; `packages/web/src/mobile/home/CountBadge.tsx` (rose count pill, renders nothing at 0); `packages/web/src/mobile/home/spaceActions.ts` (builds the `ActionItem[]` shared by the space long-press sheet and the space sheet, so the two lists cannot drift); `packages/web/src/mobile/home/Rail.test.tsx`, `SpacePanel.test.tsx`; `packages/web/src/stores/chatStore.markSpaceRead.test.ts`; `packages/web/src/stores/spaceStore.detailError.test.ts`; `packages/web/e2e/screens/space-panel.spec.ts`. Row subcomponents (channel row, voice row, rail entry, folder stack) go in `mobile/home/` as the implementer splits them.
- Replace content (P1.9 placeholders, export names and props from P1.9's `areaProps.ts` unchanged, `MobileApp.tsx` untouched): `packages/web/src/mobile/home/Rail.tsx`, `packages/web/src/mobile/home/SpacePanel.tsx` (receives `spaceId` and `origin`), and `packages/web/src/mobile/sheets/SpaceMenuSheet.tsx` (receives its `MobileSheet` variant, `onClose`, `stacked`, renders `Sheet` itself) with its test.
- Modify: `packages/web/src/stores/chatStore.ts` (new `markSpaceRead` beside `ackChannel` at :713; the ack body moves into one private helper both use), `packages/web/src/stores/spaceStore.ts` (new `spaceDetailErrorIds`; `loadSpaceDetail` at :474 swallows errors in its catch at :525 today), `packages/web/src/locales/{en,de,ru}/mobile.json` (subtrees `rail`, `spacePanel`, `spaceMenu` only), `docs/systems/mobile-ui.md`, `docs/systems/design-system.md`. Not touched: `MobileSpacesScreen.tsx` (dies in P2.12) and `SpaceSidebar.tsx`.
- Change (earlier P1 files, from P1.9): `packages/web/src/components/ui/icons.tsx` (missing glyphs at their alphabetical position), `packages/web/src/mobile/rubric.md` (own rows).

**Interfaces consumed.**

I5 (router, sheets, primitives, icons):

```ts
// packages/web/src/mobile/router/types.ts
export type HomePanel = { kind: 'messages' } | { kind: 'space'; spaceId: string; origin: string }
export interface ChatTarget { channelId: string; origin: string }
export type MobileScreen =
  | { kind: 'explore' } | { kind: 'join'; code?: string } | { kind: 'invite'; spaceId: string; origin: string }
  | { kind: 'search'; origin: string; spaceId?: string; channelId?: string }
export interface ActionItem { id: string; label: string; icon?: React.ReactNode; destructive?: boolean; disabled?: boolean; onPress(): void; 'aria-label'?: string }
export type MobileSheet =
  | { kind: 'actions'; items: ActionItem[]; title?: string; reactionsFor?: { messageId: string; channelId: string; origin: string } }
  | { kind: 'spaceMenu'; spaceId: string; origin: string }
  | { kind: 'folder'; folderId: string }
  | { kind: 'voiceJoin'; channelId: string; origin: string }
// packages/web/src/mobile/router/useMobileRouter.ts
export function useMobileRouter(): {
  home: HomePanel; setHome(p: HomePanel): void
  chat: ChatTarget | null; openChat(t: ChatTarget): void    // sets chat and pane 'chat'
  stack: MobileScreen[]; push(s: MobileScreen): void; pop(): boolean; replace(s: MobileScreen): void; reset(): void
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
}
```

```text
Router and URL: the URL stays the source of the current channel, because `AppLayout` derives `currentChannelId` from `useParams` and acks, unread state and sound suppression hang off it. `openChat` navigates with react-router to `/channels/<spaceId>/<channelId>` (DMs `/channels/@me/<channelId>`, the routes in `App.tsx`) and sets `pane` to `chat`; `setHome` for a space navigates to `/channels/<spaceId>` without a channel. In the other direction one effect in `router/history.ts` maps every URL change it did not cause (deep link, `notificationclick`, a jump from search or the inbox, the interface-scale handoff that `useMobileRouteSync` handles today) into `home`, `chat` and `pane`. Remote channels use the same routes with the origin carried as the desktop does (`getChannelOrigin`). `uiStore` loses `mobileScreen`, `mobileStack`, `pushMobileScreen`, `popMobileScreen`, `setMobileTab` once the old layout is deleted (P2.12); until then both coexist and `AppLayout` renders `MobileApp`.
ListRow:      { leading?: React.ReactNode; title: string; subtitle?: string; trailing?: React.ReactNode; value?: string; chevron?: boolean; onPress(): void; onLongPress?(): void; unread?: boolean; 'aria-label': string }
GroupedList:  { title?: string; children: React.ReactNode }          // a rounded matte group of ListRows with inset separators
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full'; stacked?: boolean }
Icons: `packages/web/src/components/ui/icons.tsx` exports the client's inline SVG glyphs as components (`{ size?: number; className?: string }`); P1.9 creates it with the glyphs mobile needs, taken from the desktop components' existing SVGs, and later tasks add to it rather than inlining new SVGs.
```

I11's unread rule, which binds the Messages button count now:

```text
Unread counts: there is no server-side unread count and none is added. The Messages button's badge is the number of DM channels in `chatStore.unreadChannels`; the unread total on the chat header's back arrow and the settings sheet's buttons is `mentionStore.total()` plus that number. DM rows show a dot, not a count.
```

I2 (space icons and avatars on the home origin):

```ts
// packages/web/src/platform/homeOrigin.ts
export function homeAssetUrl(pathOrFilename: string): string  // a bare filename becomes '/api/uploads/<name>'; a path starting with '/' is kept; on a shell the result is made absolute against homeOrigin(); on web it is returned as the relative path
```

**Interfaces referenced (built later).** P1.16 (L2) builds `mentionStore`. This task leaves an empty mention-badge slot on every space and channel for the two counts below, keyed as I11 keys them, and P1.18 fills the slots:

```ts
// packages/web/src/stores/mentionStore.ts
  counts: Record<string, number>            // key `${origin}|${channelId}`, origin '' for home
  totalForSpace(origin: string, spaceId: string): number
```

**Interfaces produced.** No I1 to I11 block. Names this plan pins for later tasks: `chatStore.markSpaceRead(spaceId: string): void`; `spaceStore.spaceDetailErrorIds: Set<string>`; `mobile/home/railBadges.ts` exports `useDmUnreadCount(): number`, `useSpaceMentionCount(origin: string, spaceId: string): number` and `useChannelMentionCount(origin: string, channelId: string): number`, the last two returning 0 in this task because no mention data exists before P1.16. They are interim: P1.18 replaces them with its single derived view in `mobile/badges.ts` (`totalForSpace`, `counts` keyed `${origin}|${channelId}`, hidden without the `mentions` capability), and every badge in this task reads only these hooks so that swap touches one import per call site. P1.18 deletes `railBadges.ts` and its test. Unread dots and bold rows are not badges: `railModel.ts` and the channel rows keep reading `chatStore.unreadChannels` for them.

**Screens.** Area `space-panel`; seed_alice unless noted.

| Screen | State | Reference |
|---|---|---|
| `home-space-panel` | Orbit Station selected; `#random` and `#build-log` bold with dots (seed reads only `#welcome` and `#general`), Kobold Guild dotted, Messages button badged with 3 | `03-space-channels-userbar.png` |
| `home-space-panel-voice` | seed_admin in Lounge (see Notes): participant under Lounge, speaker badge on the Orbit Station entry | `03-space-channels-userbar.png` |
| `home-space-panel-collapsed` | the `voice` category collapsed | `03-space-channels-userbar.png` |
| `home-space-panel-loading` | `GET /api/spaces/:id` held: skeleton rows | 4.3 Space panel |
| `home-space-panel-error` | `GET /api/spaces/:id` answered 500: message and Retry | 4.3 Space panel |
| `home-space-panel-empty` | space detail fulfilled with no channels: designed empty state | 4.3 Space panel |
| `rail-folder-collapsed` | both spaces in one folder, stacked pills | 4.3 Home |
| `rail-folder-expanded` | the same folder expanded in place | 4.3 Home |
| `rail-no-spaces` | a freshly registered account: Messages, divider, add-space, explore | 4.3 Home |
| `space-sheet` | the space sheet for Orbit Station | 4.3 Space panel |
| `space-action-sheet` | long press on Kobold Guild in the rail | 4.3 Home |
| `channel-action-sheet` | long press on `#random` as seed_admin (settings and delete present) | 4.3 Space panel |
| `add-space-sheet` | the add-space entry's action sheet | 4.3 Home |

Spec file: `packages/web/e2e/screens/space-panel.spec.ts`, each screen through `captureScreen(page, testInfo, 'space-panel', <screen>)`.

**Tests to add** (test-first, vitest with the router test harness P1.9 provides or a `MemoryRouter` plus the router provider):
- `railModel.test.ts`: home group first, then `instanceStore.instances` order; layout order with folders, unlisted spaces appended in `spaces` order; a folder follows its spaces' origin and a mixed folder stays home; instance badge only with two or more groups; dimmed flag for `disconnected`/`error`; unread excludes voice channels; speaker flag from `voiceUsers`.
- `folderOps.test.ts`: each operation's layout and folder data, an emptied folder removed from both; `railBadges.test.ts`: `useDmUnreadCount` counts `dmChannels` ids present in `unreadChannels` and ignores space channels; the mention hooks return 0.
- `Rail.test.tsx`: Messages button active and badged; tap calls `setHome`; long press opens `{ kind: 'actions' }` with items by permission and ownership; add-space and explore targets.
- `SpacePanel.test.tsx`: collapse, bold and dot on unread, text tap `openChat`, voice tap `voiceJoin`, header chevron `spaceMenu`, search pushes `search` with `spaceId`, loading, error with Retry, empty, a `CountBadge` given 0 renders nothing; the `SpaceMenuSheet` test: rows by permission, owner has no Leave, Leave confirms first, Mark as read calls `markSpaceRead`.
- `chatStore.markSpaceRead.test.ts`: acks every unread non-voice channel of that space and no other, with the larger of the highest cached non-temp id and `channelLastMessageIds` (BigInt), sent to `getChannelOrigin`; `ackChannel` behaviour unchanged; `spaceStore.detailError.test.ts`: failure adds the id, success and retry clear it.

**Docs to update.** `docs/systems/mobile-ui.md`: a new section "Mobile client: rail and space panel" (grouping rule, badge hooks and their P1.18 hand-off, long-press sheets, mark read, loading and error states). `docs/systems/design-system.md` "Unread and attention indicators": rows for the rail's rose mention count and the speaker badge.

**Acceptance criteria.**
- [ ] `pnpm typecheck` exits 0; `pnpm --filter @backspace/web test -- --maxWorkers=2` exits 0 (read the exit code, not the list); `pnpm --filter @backspace/web build` exits 0.
- [ ] `pnpm --filter @backspace/web e2e e2e/screens/space-panel.spec.ts` passes on both projects and writes all thirteen screens at 360, 390, 430 plus `@360-de` and `@360-ru`.
- [ ] Rail order: Messages button, divider, groups, add-space, explore; the Messages badge equals the number of DMs in `unreadChannels` (I11); space entries show the rail-edge unread dot, the empty mention slot and the speaker badge; long press opens its action sheet (mark read, invite with CREATE_INVITE, folder moves, settings with MANAGE_SPACE, leave unless owner).
- [ ] Folders render as stacked pills, expand in place on tap, and open the `folder` sheet on long press; the space sheet offers invite, mark read (acknowledges every unread channel of the space), settings for those with MANAGE_SPACE, and leave; the header chevron opens it.
- [ ] Voice rows list connected users with mute and deafen state; tapping a voice channel opens `voiceJoin`, a text channel opens the chat pane.
- [ ] Rows at least 56 device pixels, targets at least 44 by 44, every control has an accessible name, all strings in en, de and ru; no file outside `packages/web/src/mobile/` imports from it except `AppLayout.tsx`.

**Notes.**
- `spaceStore.channels`, `categories` and `members` hold only the loaded space (replaced wholesale at spaceStore.ts:516); `channelToSpaceMap`, `voiceChannelIds` and `channelOriginMap` cover every space from `ready`. `setHome` navigates to `/channels/<spaceId>` and AppLayout.tsx:280-292 then calls `setCurrentSpace` and `loadSpaceDetail`; the panel does not load on its own.
- Origins: `TaggedSpace._instanceOrigin` and `channelOriginMap` use `''` for home, the key form of I11. Build icon URLs with P1.3's `assetSrc(value, origin)` from `utils/assetUrls.ts` (home through `homeAssetUrl`, a remote origin through `resolveAssetUrl`), never an inline `/api/uploads/`. Long press on rail entries and folder stacks uses P1.9's `useLongPress`; rows that are `ListRow`s get it through `onLongPress`.
- DM count rule: iterate `spaceStore.dmChannels` (the SpaceSidebar.tsx:769 rule). Do not use `isDmChannel` (it falls back to the URL path while `dmChannels` is empty) or MobileBottomNav.tsx:29 (string comparison of read states).
- `ackChannel` (chatStore.ts:713) needs the channel's messages in the cache; a channel unread from `ready` has none, so `markSpaceRead` also reads `spaceStore.channelLastMessageIds`. Realtime messages are cached for every channel (useWebSocket.ts:537), so the cache covers live unreads. The server keeps the larger id (ws/events.ts:1303).
- Hosted surfaces until P2.9 and P2.10 re-home them: space settings `openModal('spaceSettings', { spaceId })`, channel settings `openModal('channelSettings', { channelId })`, create space `openModal('createSpace')`, create channel `openModal('createChannel')`; AppLayout.tsx:398-416 mounts these modals in the mobile branch. Invite, join, explore and search push their screens; their content is P2.10's. Destructive deletes and leave use `ConfirmDialog`, the one centre modal spec 4.3 allows.
- Folder operations follow MobileSpacesScreen.tsx:252-360 (`updateSpaceLayout` with the full folder map); move them into `folderOps.ts` as pure functions, not a second inline copy.
- Voice fixture without LiveKit: the server records `voice_join` on its own (ws/events.ts:153), but `handleVoiceJoin` refuses a user without `CONNECT` (ws/events.ts:603), which in Orbit Station only Crew and the owner hold, so seed_bob (a Guest) cannot be the participant. The spec logs seed_admin in over REST in a second page, opens a browser WebSocket to `/ws`, sends `{ type: 'auth', token }` then `voice_join` for Lounge, and in `finally` sends `voice_leave` and closes the socket. Log in through P1.9's `logInAs(page, origin, username)` from `e2e/screens/session.ts`.
- Shared instance (Conventions): the folder layout is restored in `finally`, the `rail-no-spaces` account follows the fresh-account rule, and `home-space-panel` relies on the seeded unread state, which holds because every earlier spec restores the read states it touches. A second connected instance cannot be booted by the fixture, so instance groups are proven by `railModel.test.ts` and `Rail.test.tsx`, and the rubric row says so.

---

## P1.12: Chat pane

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.9, P1.15 |
| Gate | build, review, screen (layout subset) |
| Branch | `mobile/t2-chat-pane` |
| Commit subject | `feat(mobile): add the chat pane with the mobile message list` |
| Packages touched | `@backspace/web` |
| e2e screen spec | `packages/web/e2e/screens/chat.spec.ts` |

**Goal.** Build the chat pane of spec 4.3's Chat bullet against reference `02-chat-dm.png`, excluding the composer and message actions (P1.17): its place in the pager, the header variants for DM, group DM and channel with the unread back badge of I11, a mobile message list and message row rendered on `useMessageFeed` (I10) with the shared content renderers of spec 4.5 (grouping, date dividers, NEW MESSAGES divider, reply line, mention tint, jump pill), and the members pane. It implements master plan row P1.12, and `message-list.md` gains the mobile list.

**Files.**
- Create in `packages/web/src/mobile/chat/`: `MobileMessageList.tsx`, `MessageRow.tsx` (message, pending and system rows), `ChatHeader.tsx`, `useUnreadTotal.ts`, `chatJump.ts` (the jump request store under Interfaces produced), each with a `.test.ts(x)`. Create shared, desktop-consumed: `packages/web/src/components/chat/MessageBody.tsx` (the content block of `Message.tsx` from the GIF-only branch through the failed-state retry and discard row, Message.tsx:529-645, with the pending derivations at :160-180 and the helpers at :100-122), `packages/web/src/components/chat/reactionGroups.ts` (the grouping at Message.tsx:237), `packages/web/src/components/chat/inlineMentions.tsx` (`renderInlineWithMentions`, Message.tsx:91), `packages/web/src/utils/memberGroups.ts` (`getMemberGroup` and the grouping of MemberSidebar.tsx:35 and :142), each with a test; `packages/web/src/utils/voiceActions.dmCall.test.ts`; `packages/web/e2e/screens/chat.spec.ts`.
- Replace content (P1.9 placeholders; both receive the `ChatTarget` per `areaProps.ts`; export names, props and `MobileApp.tsx` unchanged): `packages/web/src/mobile/chat/ChatPane.tsx` (keeps rendering P1.9's `Composer`) and `packages/web/src/mobile/chat/MembersPane.tsx`.
- Modify: `packages/web/src/components/chat/Message.tsx` (renders `MessageBody`, `groupReactions`, `renderInlineWithMentions`; no visible change), `packages/web/src/components/layout/MemberSidebar.tsx` (renders on `memberGroups.ts`), `packages/web/src/utils/voiceActions.ts` and `packages/web/src/components/layout/MainContent.tsx` (the call handlers at :221-232 become `startDmCall` and `cancelDmCall`), `packages/web/src/locales/{en,de,ru}/mobile.json` (subtree `chat` only), `docs/systems/message-list.md`, `docs/systems/mobile-ui.md`, `docs/systems/voice.md`.
- Change (earlier P1 files, from P1.9): `packages/web/src/components/ui/icons.tsx` (glyphs at their alphabetical position), `packages/web/src/mobile/rubric.md` (own rows).

**Interfaces consumed.**

I10 (the feed this list renders):

```ts
// packages/web/src/hooks/chat/useMessageFeed.ts
export type FeedItem =
  | { kind: 'message'; key: string; message: MessageWithUser; previousMessageId: string | null; groupStart: boolean; mentionsMe: boolean }   // previousMessageId feeds Mark Unread
  | { kind: 'pending'; key: string; bubble: PendingBubble; view: PendingMessageView; groupStart: boolean }   // view: the synthesized message the list renders today
  | { kind: 'system'; key: string; message: MessageWithUser }
  | { kind: 'dateDivider'; key: string; timestamp: number }
  | { kind: 'unreadDivider'; key: string }
export function useMessageFeed(channelId: string, opts?: { jumpToMessageId?: string | null; onJumpComplete?(): void }): {
  items: FeedItem[]
  canReadHistory: boolean
  isLoading: boolean; hasMore: boolean; isLoadingMore: boolean
  loadOlder(): Promise<void>
  jumpTarget: string | null                 // message id the list must bring into view, cleared by onJumpComplete
  firstUnreadMessageId: string | null       // captured when the channel opens, stable until it closes
  onVisibleRangeChange(lastVisibleMessageId: string | null, atBottom: boolean): void   // debounced ack and scroll-position save live here
}
```

```text
`mentionsMe` and `mentionStore.increment` use the identity set of the channel's origin, `identityIdsForOrigin(origin: string): Set<string>` in a new file `utils/originIdentity.ts` (a new file so it cannot collide with P1.3's sweep of `utils/identity.ts`), where origin `''` means home, matching `mentionStore`'s keys: the connected instance's `user.id` and `user.homeUserId` from `instanceStore` for a remote origin, plus `authStore.user.id` and `homeUserId`. A mention is written as `<@member.userId>` with the id on the instance hosting the space, so the home user's id alone misses every mention on a connected instance. P1.15 adds the helper; the sound filter keeps its own caller-supplied set.
```

I5 (pane, header, targets):

```ts
export interface ChatTarget { channelId: string; origin: string }
export type ChatPane = 'home' | 'chat' | 'members'
  | { kind: 'groupDmInfo'; channelId: string; origin: string }
  | { kind: 'search'; origin: string; spaceId?: string; channelId?: string }
  | { kind: 'channelInfo'; channelId: string; origin: string }
  | { kind: 'profile'; userId: string; origin: string }
  chat: ChatTarget | null; openChat(t: ChatTarget): void    // sets chat and pane 'chat'
  pane: ChatPane; setPane(p: ChatPane): void
  stack: MobileScreen[]; push(s: MobileScreen): void; pop(): boolean; replace(s: MobileScreen): void; reset(): void
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
ScreenHeader: { title: string; subtitle?: string; leading?: React.ReactNode; onBack?(): void; backBadge?: number; onTitlePress?(): void; right?: React.ReactNode }
Pager:        { pane: ChatPane; onPaneChange(p: ChatPane): void; home: React.ReactNode; chat: React.ReactNode | null; members: React.ReactNode | null }
```

```text
Router and URL: the URL stays the source of the current channel, because `AppLayout` derives `currentChannelId` from `useParams` and acks, unread state and sound suppression hang off it. `openChat` navigates with react-router to `/channels/<spaceId>/<channelId>` (DMs `/channels/@me/<channelId>`, the routes in `App.tsx`) and sets `pane` to `chat`; `setHome` for a space navigates to `/channels/<spaceId>` without a channel. In the other direction one effect in `router/history.ts` maps every URL change it did not cause (deep link, `notificationclick`, a jump from search or the inbox, the interface-scale handoff that `useMobileRouteSync` handles today) into `home`, `chat` and `pane`. Remote channels use the same routes with the origin carried as the desktop does (`getChannelOrigin`). `uiStore` loses `mobileScreen`, `mobileStack`, `pushMobileScreen`, `popMobileScreen`, `setMobileTab` once the old layout is deleted (P2.12); until then both coexist and `AppLayout` renders `MobileApp`.
Gestures in `packages/web/src/mobile/gestures/`: `usePagerDrag(ref: React.RefObject<HTMLElement>, opts: { pane: ChatPane; onPaneChange(p: ChatPane): void; hasMembers: boolean }): { offset: number; dragging: boolean }`; `useDragToClose(options: DragToCloseOptions): DragToCloseResult`, the existing hook moved from `hooks/useDragToClose.ts` with its signature unchanged and its current callers (`InputPopover.MobileSheet`, `MobileVoiceJoinSheet`, `MobileFolderSheet`) updated to the new import path until they are replaced; `useSwipeToReply(ref: React.RefObject<HTMLElement>, onReply: () => void): { offset: number }`. A horizontal pager drag never starts inside a horizontally scrolling child (the online-friends row, a code block).
```

I11 (back badge):

```text
Unread counts: there is no server-side unread count and none is added. The Messages button's badge is the number of DM channels in `chatStore.unreadChannels`; the unread total on the chat header's back arrow and the settings sheet's buttons is `mentionStore.total()` plus that number. DM rows show a dot, not a count.
```

**Interfaces produced.** No I1 to I11 block. Names this plan pins: `mobile/chat/chatJump.ts` exports `useChatJumpStore` with state `pending: { channelId: string; messageId: string } | null` and actions `request(channelId: string, messageId: string): void` and `clear(): void`; a caller (search in P2.10, the inbox in P1.18) calls `request` and then `openChat`, and `ChatPane` feeds `pending.messageId` to `useMessageFeed` as `jumpToMessageId` when the channel matches and clears it in `onJumpComplete`. `useUnreadTotal(): number` in `mobile/chat/useUnreadTotal.ts` (DM term now, mention term 0; interim: P1.14 uses it too, and P1.18 moves it into `mobile/badges.ts` and deletes this file). `startDmCall(dmChannelId: string, opts?: { camera?: boolean }): void` and `cancelDmCall(dmChannelId: string): void` in `utils/voiceActions.ts`. `MessageBody`, `groupReactions`, `renderInlineWithMentions` and `groupMembersByRole` as shared presentation helpers.

**Screens.** Area `chat`; seed_alice unless noted.

| Screen | State | Reference |
|---|---|---|
| `chat-dm` | DM with seed_bob opened from home: header with avatar, presence, name and chevron, call, video, search; NEW MESSAGES divider at a mid-history read state the spec creates (see Notes); back badge | `02-chat-dm.png` |
| `chat-group-dm` | Weekend Plans: group header variant | `02-chat-dm.png` |
| `chat-channel` | `#general` at the bottom: author groups, date dividers, replies, reactions, attachments, embeds | `02-chat-dm.png` |
| `chat-channel-unread` | `#random` with a mid-history read state the spec creates: NEW MESSAGES divider at the first unread | `02-chat-dm.png` |
| `chat-mention` | `#general` with a reply from seed_admin that mentions alice (posted by the spec, deleted after): tint and accent bar | `02-chat-dm.png` |
| `chat-jump-pill` | `#general` scrolled up: jump-to-present pill | 4.3 Chat |
| `chat-loading` | messages request held: skeleton overlay | 4.3 Chat |
| `chat-error` | messages request answered 500: error with Retry | 4.3 Chat |
| `chat-empty` | messages fulfilled empty: the channel's empty state | 4.3 Chat |
| `chat-members` | members pane of `#general`, grouped by role | 4.3 Chat |
| `chat-members-group-dm` | members pane of Weekend Plans | 4.3 Chat |
| `chat-members-loading` | `#general` opened by URL with `GET /api/spaces/:id` held: the members pane's skeleton rows | 4.3 Chat |

Spec file: `packages/web/e2e/screens/chat.spec.ts`, each screen through `captureScreen(page, testInfo, 'chat', <screen>)`.

**Tests to add** (test-first):
- `MobileMessageList.test.tsx`: one row per `FeedItem` kind; `groupStart` shows avatar, name and time, a continuation does not; the skeleton is an overlay and the scroll container stays mounted; the pagination slot's height is constant while `hasMore`; the jump pill appears away from the bottom and scrolls down; `onVisibleRangeChange` reports the last visible id; a `jumpTarget` is scrolled to and `onJumpComplete` fires; `canReadHistory: false` shows its state.
- `MessageRow.test.tsx`: reply line above the message with a tap that requests a jump, tint and bar only when `mentionsMe`, sending and failed pending rows with retry and discard, system rows through `SystemMessage`, avatar tap opens `{ kind: 'profile' }`.
- `ChatHeader.test.tsx`: three variants, chevron targets (profile sheet, `groupDmInfo`, `channelInfo`), trailing actions per variant, back calls `setPane('home')` and carries `useUnreadTotal`; `useUnreadTotal.test.ts`: the I11 formula with mentions at 0; `chatJump.test.ts`.
- `MessageBody.test.tsx`, `reactionGroups.test.ts`, `memberGroups.test.ts`, `voiceActions.dmCall.test.ts`: the extracted behaviour, including a federated reaction counted as own through `isSelf`.
- The existing desktop suites (`MessageInput.test.tsx`, `VoiceChatPanel.test.tsx` and every other) pass unchanged.

**Docs to update.** `docs/systems/message-list.md`: a section "Mobile list" (files, which invariants it keeps and how, what the hook does for it, the jump store) and a History line. `docs/systems/mobile-ui.md`: "Mobile client: chat pane" (pager placement, header variants, members pane). `docs/systems/voice.md`: `startDmCall` and `cancelDmCall` in the DM call section.

**Acceptance criteria.**
- [ ] `pnpm typecheck`, `pnpm --filter @backspace/web test -- --maxWorkers=2` and `pnpm --filter @backspace/web build` exit 0.
- [ ] `pnpm --filter @backspace/web e2e e2e/screens/chat.spec.ts` passes on both projects and writes all twelve screens at the three widths plus de and ru.
- [ ] The list keeps the message-list.md invariants: container refs live through loading, constant pagination slot, prepend compensation `prevScrollTop + (scrollHeight - prevScrollHeight)`, at-bottom re-pin on resize and media load, bottom padding from `var(--composer-clearance)`.
- [ ] Header back arrow shows the unread total and returns to home; a right swipe reveals home, a left swipe the members pane where one exists (space channels and group DMs, not one-to-one DMs).
- [ ] DM header: avatar, name, chevron to the profile sheet, call, video, search; channel header: `#` name, chevron to channel info, search, members.
- [ ] A dead one-to-one DM shows `DmDeletedNotice` in place of the composer; otherwise P1.9's `Composer` renders in its slot.
- [ ] The desktop chat looks identical before and after (compare `Message.tsx` output on a message with reply, mention, GIF, image URL, attachments and reactions); desktop code does not import `mobile/`.

**Notes.**
- P1.15 merges before this task and moves `MessageList.tsx` behaviour into `useMessageFeed`; the line numbers above are as of 2316b1c5 and shift. The scroll mechanics are not in the hook (spec 4.5): the mobile list owns its own, following every rule in message-list.md, adapted to touch (no wheel threshold, `overscroll-behavior: contain`).
- Desktop's own mention tint (Message.tsx:415) tests only the home user id; the mobile row uses `mentionsMe`, which I10 computes from the origin's identity set. Keep the desktop colours (`accent-amber` tint and bar) so both clients agree.
- `MessageBody` exists so the mobile row does not fork content logic (spec 4.5); it takes layout props (media max width) and nothing else. `MessageRow` renders the reaction pills from `groupReactions`, read-only in this task (glass pills with an accessible count); P1.17 turns them into toggle buttons in `MessageRow`.
- `AppLayout.tsx:294-304` already sets the current channel and loads messages from the URL in mobile mode; `ChatPane` reads the target from the router and does not load on its own.
- Header names: one-to-one through `useCanonicalUserView` and `parseFederatedUsername`, groups through `formatDmHeaderName` (the MainContent.tsx:202 rule); the members pane reads `spaceStore.members` (only the loaded space) or `dm.members`. Avatars and attachment URLs go through the shared `Avatar` or P1.3's `assetSrc(value, origin)`, never an inline `/api/uploads/`.
- Video starts the same call and then turns the camera on through `handleCameraAction()` once `activeDmCall` names this DM and `isLiveKitConnected` is true, cancelled if the call ends first; a failure leaves an audio call and a toast.
- `useUnreadTotal`'s DM term uses the same rule as P1.11's interim `useDmUnreadCount` (count `dmChannels` ids in `unreadChannels`); the two land in parallel, and P1.18 folds both into its one derived view in `mobile/badges.ts`, keeping the name `useUnreadTotal`.
- The mention fixture posts through `POST /api/channels/:id/messages` as seed_admin with `replyToId` and `<@alice id>` and deletes it in `finally` (log in through P1.9's `logInAs` in `e2e/screens/session.ts`). seed_bob cannot post in Orbit Station (Conventions, seed facts). Loading, error and empty states use `page.route` on `GET /api/channels/:id/messages`.
- NEW MESSAGES divider: P1.15 keeps `firstUnreadMessageId` null for a channel without a read state, and the seed has none for the DMs or `#random`. Before opening the DM with bob and `#random`, the spec sends `mark_unread` for alice with a message id from the middle of each channel's REST history, and restores both with `'0'` in `finally`. Every channel it opens has its read state restored (Conventions), so the Messages badge and the dots later specs expect survive.
- The members pane has no request of its own: members come from the loaded space detail (`spaceStore.members`) or the DM record. While `loadSpaceDetail` runs it shows skeleton rows, which `chat-members-loading` captures; a group DM always has members, so it has no empty state.

---

## P1.13: Messages panel and Friends

| Field | Value |
|---|---|
| Level | L1 |
| After | P1.9 |
| Gate | build, review, screen (layout subset) |
| Branch | `mobile/t2-messages-friends` |
| Commit subject | `feat(mobile): add the messages panel and the friends screen` |
| Packages touched | `@backspace/web`, `@backspace/shared`, `@backspace/server` (one constant import) |
| e2e screen spec | `packages/web/e2e/screens/messages.spec.ts` |

**Goal.** Replace P1.9's placeholder Messages panel, new-message sheet and Friends screen with the surfaces of spec 4.3 (the Messages panel and Friends bullets, and the Search bullet's local filter) against reference `01-messages-home.png`: title, search, Add Friends, new message, the online-friends row with activities, DM rows with avatar and presence, name, author-prefixed preview, relative time and unread dot; the new-message sheet for a DM or group DM; the Friends screen with Online, All, Pending and Add. It implements master plan row P1.13, and moves the Friends page's logic into shared hooks so desktop and mobile run one copy (spec 4.5).

**Files.**
- Create: `packages/web/src/hooks/social/useFriendLists.ts`, `useOpenDm.ts`, `useAddFriendSearch.ts` (signatures under Interfaces produced), each with a test; `packages/web/src/mobile/home/dmRowModel.ts` (pure: row title, preview with author prefix including the self prefix, time through `formatDmTimestamp`, unread, partner presence, local filter match) with `dmRowModel.test.ts`; `packages/web/src/mobile/home/OnlineFriendsRow.tsx`, `DmRow.tsx`; `packages/web/e2e/screens/messages.spec.ts`.
- Replace content (P1.9 placeholders, export names and props unchanged, `MobileApp.tsx` untouched): `packages/web/src/mobile/home/MessagesPanel.tsx`, `packages/web/src/mobile/screens/FriendsScreen.tsx`, and `packages/web/src/mobile/sheets/NewMessageSheet.tsx`, each with a test; props as P1.9's `areaProps.ts` declares them (screens get their variant and `onBack`, sheets their variant, `onClose` and `stacked`).
- Modify: `packages/web/src/components/chat/FriendsPage.tsx` (renders on the three hooks, no visible change: `handleOpenDm` at :154, the request partitions at :151, `AddFriendTab` at :441), `packages/shared/src/constants.ts` (`GROUP_DM_MAX_MEMBERS = 10`), `packages/server/src/routes/dm.ts` (import it instead of the local constant at :29), `packages/web/src/components/modals/AddDmMemberModal.tsx` (import it instead of `maxMembers = 10` at :105), `packages/web/src/locales/{en,de,ru}/mobile.json` (subtrees `messages`, `friends`, `newMessage` only), `docs/systems/social.md`, `docs/systems/dm-system.md`, `docs/systems/mobile-ui.md`.
- Change (earlier P1 files, from P1.9): `packages/web/src/components/ui/icons.tsx` (glyphs at their alphabetical position), `packages/web/src/mobile/rubric.md` (own rows).

**Interfaces consumed.**

I5 (router, targets, primitives):

```ts
export interface ChatTarget { channelId: string; origin: string }
export type MobileScreen =
  | { kind: 'friends'; tab?: 'online' | 'all' | 'pending' | 'add' }
  | { kind: 'groupDmInfo'; channelId: string; origin: string }
export interface ActionItem { id: string; label: string; icon?: React.ReactNode; destructive?: boolean; disabled?: boolean; onPress(): void; 'aria-label'?: string }
  | { kind: 'actions'; items: ActionItem[]; title?: string; reactionsFor?: { messageId: string; channelId: string; origin: string } }
  | { kind: 'profile'; userId: string; origin: string }
  | { kind: 'newMessage' } | { kind: 'custom'; render: () => React.ReactNode }
  chat: ChatTarget | null; openChat(t: ChatTarget): void    // sets chat and pane 'chat'
  stack: MobileScreen[]; push(s: MobileScreen): void; pop(): boolean; replace(s: MobileScreen): void; reset(): void
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
ScreenHeader: { title: string; subtitle?: string; leading?: React.ReactNode; onBack?(): void; backBadge?: number; onTitlePress?(): void; right?: React.ReactNode }
ListRow:      { leading?: React.ReactNode; title: string; subtitle?: string; trailing?: React.ReactNode; value?: string; chevron?: boolean; onPress(): void; onLongPress?(): void; unread?: boolean; 'aria-label': string }
GroupedList:  { title?: string; children: React.ReactNode }          // a rounded matte group of ListRows with inset separators
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full'; stacked?: boolean }
```

```text
Router and URL: the URL stays the source of the current channel, because `AppLayout` derives `currentChannelId` from `useParams` and acks, unread state and sound suppression hang off it. `openChat` navigates with react-router to `/channels/<spaceId>/<channelId>` (DMs `/channels/@me/<channelId>`, the routes in `App.tsx`) and sets `pane` to `chat`; `setHome` for a space navigates to `/channels/<spaceId>` without a channel. In the other direction one effect in `router/history.ts` maps every URL change it did not cause (deep link, `notificationclick`, a jump from search or the inbox, the interface-scale handoff that `useMobileRouteSync` handles today) into `home`, `chat` and `pane`. Remote channels use the same routes with the origin carried as the desktop does (`getChannelOrigin`). `uiStore` loses `mobileScreen`, `mobileStack`, `pushMobileScreen`, `popMobileScreen`, `setMobileTab` once the old layout is deleted (P2.12); until then both coexist and `AppLayout` renders `MobileApp`.
Gestures in `packages/web/src/mobile/gestures/`: `usePagerDrag(ref: React.RefObject<HTMLElement>, opts: { pane: ChatPane; onPaneChange(p: ChatPane): void; hasMembers: boolean }): { offset: number; dragging: boolean }`; `useDragToClose(options: DragToCloseOptions): DragToCloseResult`, the existing hook moved from `hooks/useDragToClose.ts` with its signature unchanged and its current callers (`InputPopover.MobileSheet`, `MobileVoiceJoinSheet`, `MobileFolderSheet`) updated to the new import path until they are replaced; `useSwipeToReply(ref: React.RefObject<HTMLElement>, onReply: () => void): { offset: number }`. A horizontal pager drag never starts inside a horizontally scrolling child (the online-friends row, a code block).
```

I2 (avatars, and the host shown on the direct-add row):

```ts
// packages/web/src/platform/homeOrigin.ts
export function homeHost(): string            // 'chat.example'
export function homeAssetUrl(pathOrFilename: string): string  // a bare filename becomes '/api/uploads/<name>'; a path starting with '/' is kept; on a shell the result is made absolute against homeOrigin(); on web it is returned as the relative path
```

**Interfaces produced.** No I1 to I11 block. Names this plan pins, for P1.14, P1.18 and P2.10: `useFriendLists(): { friends: TaggedFriend[]; online: TaggedFriend[]; pendingIncoming: TaggedFriendRequest[]; pendingOutgoing: TaggedFriendRequest[]; isLoading: boolean; error: string | null; reload(): Promise<void> }`, loading friends and requests on mount; `useOpenDm(): (user: GroupDmUserIdentity) => Promise<{ channelId: string; origin: string }>`, reusing `findExistingDmForUser` before `api.dm.create` and never navigating itself; `useAddFriendSearch()` returning the query, the enriched results, the discover list, the direct-add handle and the send, cancel, accept and decline actions of `AddFriendTab`; `GROUP_DM_MAX_MEMBERS` in `@backspace/shared/src/constants.js`.

**Screens.** Area `messages`; seed_alice unless noted.

| Screen | State | Reference |
|---|---|---|
| `messages-panel` | seeded: seed_bob online with an activity (see Notes), three DM rows with previews, times and unread dots, Messages button active | `01-messages-home.png` |
| `messages-panel-filter` | the search button's local filter with a query narrowing rows | 4.3 Search |
| `messages-panel-empty` | a freshly registered account: no DMs, no friends, Add Friends call to action | 4.3 Messages panel |
| `messages-panel-loading` | fresh account, `GET /api/social/friends` held: skeleton rows | 4.3 Messages panel |
| `messages-panel-error` | `GET /api/social/friends` answered 500: the online row's error with Retry | 4.3 Messages panel |
| `dm-action-sheet` | long press on the Weekend Plans row | 4.3 Sheets |
| `new-message-sheet` | the sheet open: friends list and search field | 4.3 Messages panel |
| `new-message-sheet-search` | a query with results, two users selected, the create-group action | 4.3 Messages panel |
| `new-message-sheet-empty` | fresh account: no friends, a hint to search | 4.3 Messages panel |
| `friends-online` | seed_bob online | 4.3 Friends |
| `friends-online-empty` | fresh account | 4.3 Friends |
| `friends-all` | alice's friends | 4.3 Friends |
| `friends-pending` | as seed_carol: bob's incoming request with accept and decline | 4.3 Friends |
| `friends-add` | Add tab opened from the panel's Add Friends button, empty query | 4.3 Friends |
| `friends-add-results` | the query `seed`: direct-add row and results with relationship actions | 4.3 Friends |
| `friends-loading` | `GET /api/social/friends` held | 4.3 Friends |
| `friends-error` | `GET /api/social/friends` answered 500, with Retry | 4.3 Friends |

Spec file: `packages/web/e2e/screens/messages.spec.ts`, each screen through `captureScreen(page, testInfo, 'messages', <screen>)`.

**Tests to add** (test-first):
- The three hook tests: partitions by the FriendsPage.tsx:151 rule, `useOpenDm` reusing an existing DM on any instance and creating with `userId` only for a local user (the :154 rule), search debounce, enrichment, self-exclusion across connected instances, prefill consumption. `FriendsPage.test.tsx` passes unchanged.
- `dmRowModel.test.ts`: preview from `formatDmSidebarPreview` plus the self prefix, group title from `formatDmHeaderName`, unread from `unreadChannels`, filter by title and member names.
- `MessagesPanel.test.tsx`: row tap `openChat` with `getChannelOrigin`, Add Friends pushes `{ kind: 'friends', tab: 'add' }`, new message opens `{ kind: 'newMessage' }`, online row lists only online friends with their activity, card tap opens the DM, long press opens the action sheet, empty, loading and error.
- `NewMessageSheet` test: one user opens or creates the DM; two to nine create a group through `api.dm.createGroup`; a tenth selection is refused; failures render through `describeError`. `FriendsScreen` test: initial tab from the screen, tab switching, accept, decline, cancel, remove with confirmation, the Add tab's direct-add row. `packages/server/src/routes/dm.errorCodes.test.ts` passes unchanged with the shared constant.

**Docs to update.** `docs/systems/social.md` section 12: the three hooks, both clients rendering on them, and the mobile Friends screen (also correct the stale `utils/friendErrors.ts` reference to `describeError`). `docs/systems/dm-system.md`: the new-message sheet's DM and group DM creation and `GROUP_DM_MAX_MEMBERS`. `docs/systems/mobile-ui.md`: "Mobile client: messages panel and Friends".

**Acceptance criteria.**
- [ ] `pnpm typecheck`, `pnpm --filter @backspace/web test -- --maxWorkers=2`, `pnpm --filter @backspace/server test -- --maxWorkers=2` and `pnpm --filter @backspace/web build` exit 0.
- [ ] `pnpm --filter @backspace/web e2e e2e/screens/messages.spec.ts` passes on both projects and writes all seventeen screens at the three widths plus de and ru.
- [ ] DM rows show avatar with presence (group: stacked avatars or icon), name, author-prefixed preview, relative time, and bold with a dot when unread; rows at least 56 device pixels.
- [ ] The new-message sheet creates a DM for one user and a group DM for two to nine, opens the chat, and the chat is in front with back returning home.
- [ ] Friends tabs Online, All, Pending (incoming count on the tab), Add; accept in mint, decline and remove in rose, primary actions flat lavender; the desktop Friends page looks and behaves as before; no desktop file imports `mobile/`.

**Notes.**
- `formatDmSidebarPreview` (dmFormatters.ts:189) prefixes the author only in groups and never for self; the self prefix is a mobile key in `messages`, applied by `dmRowModel` using `isSelf`, so the shared formatter and desktop do not change.
- Presence: friends carry `status`; DM partners through `useCanonicalUserView`. Avatar URLs go through the shared `Avatar` or P1.3's `assetSrc(value, origin)`. Activities: `useActivityStore.userActivities` keyed by `homeUserId ?? id`, `getPrimaryActivity` from `@backspace/shared/src/activities.js`, rich check `hasRichActivity` (the FriendsPage.tsx:285 pattern).
- Server group rules (dm.ts:1202 and :1211): at least two other users, at most ten members with the creator. Group identities follow AddDmMemberModal.tsx:172 (`id`, `homeUserId`, `homeInstance` per user); create on the home API. Never compare a friend's `id` across instances; use `homeUserId` and `homeInstance`.
- Opening a chat from a pushed screen or a sheet closes it (`reset()` or `closeSheet()`) before `openChat`, so the chat pane is in front. The Add tab's host label uses `homeHost()` (I2), not `window.location.host`, which social.md still describes.
- Fixtures: seed_bob online and with an activity through a browser WebSocket in a second page (`{ type: 'auth', token }` then `activity_update` with one non-custom activity), with the activity cleared and the socket closed in `finally`. `friends-pending` is a read-only capture of the seeded bob-to-carol request: nothing in this spec accepts or declines it. One fresh account serves every empty and loading capture: it is registered through `POST /api/auth/register` after the discovery captures (`friends-add`, `friends-add-results`), entered through P1.9's `logInAs` (`e2e/screens/session.ts`), and deleted in `finally`, as the Conventions' shared-instance rules require.
- A DM row's unread dot and bold title read `chatStore.unreadChannels` through `dmRowModel`; that is a dot, not a badge, and stays when P1.18 moves every badge count into `mobile/badges.ts`. Long press on a DM row goes through `ListRow`'s `onLongPress` (P1.9's `useLongPress`).
- Master plan P2.10 also lists "the Messages panel's local filter"; this task builds it with the panel, and P2.10 treats it as done.

---

## P1.14: User bar, status and own-profile sheets, settings hub, Notifications page with push opt-in

| Field | Value |
|---|---|
| Level | L2 |
| After | P1.7, P1.9, P1.10 |
| Gate | build, review, screen (layout subset) |
| Branch | mobile/t2-profile-settings |
| Commit subject | feat(mobile): add the profile and settings sheets with the push opt-in |
| Packages touched | packages/web (plus docs/systems) |
| e2e screen spec | packages/web/e2e/screens/profile-settings.spec.ts |

**Goal.** Delivers the user-facing half of spec 4.3's User bar, Own profile and Settings bullets (references 03, 06, 07, 08) and the client half of T1d/T2 Web Push (spec 3 T2, last paragraph): the status sheet, the own-profile sheet with its Connections, Backspace and Settings shortcuts, the settings sheet hub with search and every section's entries, and its first native page, Notifications, with the message sounds on a hook extracted from `VoicePanel.tsx` and the push opt-in. On desktop the same opt-in lands as a new Notifications section in `VoicePanel.tsx` next to the message-sound settings. Implements master plan row P1.14.

**Files.**
- Create (shared brain, no mobile imports): `packages/web/src/platform/deviceId.ts`, `packages/web/src/platform/webPush.ts`, `packages/web/src/platform/swLanguage.ts`, `packages/web/src/utils/instanceCapabilities.ts`, `packages/web/src/hooks/useInstanceCapability.ts`, `packages/web/src/hooks/usePushOptIn.ts`, `packages/web/src/components/modals/settingsPanels/useNotificationSettings.ts`, `packages/web/src/components/modals/settingsPanels/NotificationsSection.tsx` (desktop push block), `packages/web/src/components/modals/settingsPanels/VoiceProcessingSection.tsx` (the processing block of `VoicePanel.tsx` lines 66-97 moved verbatim, so the mobile voice page can host it without the sound settings).
- Create (mobile): `packages/web/src/mobile/settings/settingsRegistry.ts`, `searchSettings.ts`, `SettingsHub.tsx`, `NotificationsPage.tsx`, `HostedPanelPage.tsx`, `AboutPage.tsx`, `LicencesPage.tsx`, all under `packages/web/src/mobile/settings/`; `packages/web/e2e/screens/profile-settings.spec.ts`; tests listed below. Replace content (P1.9 placeholders, same export names and props): `packages/web/src/mobile/sheets/OwnProfileSheet.tsx`, `packages/web/src/mobile/sheets/SettingsSheet.tsx`, the status-kind sheet file P1.9 created (expected `packages/web/src/mobile/sheets/StatusSheet.tsx`).
- Modify (verified on the branch): `packages/web/src/components/modals/settingsPanels/VoicePanel.tsx` (98 lines; sound block 30-62), `packages/web/src/api/client.ts` (add a `readonly push` namespace beside `readonly instance` at line 298), `packages/web/src/hooks/useWebSocket.ts:1424` (auth message), `packages/web/src/i18n/index.ts` (the two `notifyDesktop(language)` sites in `initI18n` and `setLanguage`), `packages/web/src/stores/authStore.ts:78` (`logout`), `packages/web/src/main.tsx`, `packages/web/src/locales/{en,de,ru}/mobile.json` (subtrees `userBar`, `status`, `profile`, `settings`, `notifications`), `packages/web/src/locales/{en,de,ru}/settings.json` (desktop section keys), the docs below.
- Change (earlier P1 files): `packages/web/src/mobile/components/UserBar.tsx` (P1.9), `packages/web/src/components/ui/icons.tsx` (P1.9; new glyphs at their alphabetical position), `packages/web/src/mobile/rubric.md` (P1.9; own rows). Read, not changed: `mobile/chat/useUnreadTotal.ts` (P1.12) for the close and back badges.
- Delete: none (the old `MobileYouScreen.tsx` and `MobileSettingsScreen.tsx` go in P2.12).

**Interfaces consumed.**

I4 (routes, capability, device id), then I2's `homeHost` for `username@instance` and I11's badge rule (only its DM half here):
```text
| GET | `/api/push/vapid-public-key` | none | `{ publicKey: string }` (base64url, uncompressed P-256 point) |
| POST | `/api/push/subscriptions` | `{ endpoint, keys: { p256dh, auth }, transport: 'webpush' \| 'unifiedpush' \| 'relay', deviceId, deviceLabel }` | `201 { id }` or `200 { id }` on upsert |
| DELETE | `/api/push/subscriptions` | `{ endpoint }` | `204` |
WebSocket auth message gains `deviceId?: string`. The server keeps a map `deviceId -> socket count` per user and pushes to subscriptions whose `device_id` has zero sockets.
`InstanceInfoResponse` gains `capabilities?: string[]`. The server builds the list from a registry in `packages/server/src/utils/capabilities.ts` (`registerCapability(name)`, `listCapabilities()`); P1.1 registers `message-nonce`, P1.7 registers `web-push`, so no task advertises another task's work. Absent means unsupported.
export function homeHost(): string            // 'chat.example'
Unread counts: there is no server-side unread count and none is added. The Messages button's badge is the number of DM channels in `chatStore.unreadChannels`; the unread total on the chat header's back arrow and the settings sheet's buttons is `mentionStore.total()` plus that number. DM rows show a dot, not a count.
```

I5 (sheets, screens, router, primitives):
```ts
  | { kind: 'friends'; tab?: 'online' | 'all' | 'pending' | 'add' }
  | { kind: 'connectedInstances' } | { kind: 'instancePicker' }
  | { kind: 'ownProfile' } | { kind: 'status' }
  | { kind: 'settings'; path: string[] }        // drill-down inside the sheet; [] is the hub
  stack: MobileScreen[]; push(s: MobileScreen): void; pop(): boolean; replace(s: MobileScreen): void; reset(): void
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
  handleBack(): boolean   // settings path pops first, then top sheet, then top screen, then pane members -> chat -> home, then false
ScreenHeader: { title: string; subtitle?: string; leading?: React.ReactNode; onBack?(): void; backBadge?: number; onTitlePress?(): void; right?: React.ReactNode }
ListRow:      { leading?: React.ReactNode; title: string; subtitle?: string; trailing?: React.ReactNode; value?: string; chevron?: boolean; onPress(): void; onLongPress?(): void; unread?: boolean; 'aria-label': string }
GroupedList:  { title?: string; children: React.ReactNode }          // a rounded matte group of ListRows with inset separators
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full'; stacked?: boolean }
UserBar:      { onOpenProfile(): void; onOpenStatus(): void; onOpenInbox(): void; inboxBadge: number; hidden: boolean }
```

**Interfaces produced.** The client side of these I4 lines:
```text
The service worker's language: the client writes `{ language }` to the IndexedDB database `backspace-sw`, store `settings`, key `language`, on every language change and at subscribe time; the worker reads it on `push` and falls back to `en`.
Client device id: `localStorage['backspace.deviceId']` on web, `getDeviceId()` from the shell bridge in a shell; a UUID minted once.
```
**Plan-pinned names.** Names this plan pins beyond the master plan (one sentence each): `platform/deviceId.ts` exports getDeviceId(): Promise<string>, cachedDeviceId(): string | null and setDeviceIdSource(source: (() => Promise<string>) | null): void, the last for P2.3's `installShellProviders()`. `utils/instanceCapabilities.ts` exports getInstanceCapabilities(origin: string): Promise<ReadonlySet<string>> (cached per origin for the session, dropped on disconnect and logout), and `hooks/useInstanceCapability.ts` exports useInstanceCapability(origin: string, name: string): boolean | null (null while loading); P1.18 consumes both for `mentions`. `platform/swLanguage.ts` exports writeSwLanguage(language: string): Promise<void>, which opens the database through `openSwDb()` from `sw/swDb.ts` (P1.10) and writes `{ language }` at key `language`; it has no upgrade callback of its own. `platform/webPush.ts` exports resyncPushSubscription(): Promise<void>, run once per page load and once after each login (see Notes). The settings path segment ids are: User `account`, `profile`, `privacy`, `connections`; App `appearance`, `language`, `notifications`, `voice`; Administration `instance`, followed by one of the eight section ids of `InstancePanel.tsx:34-46` (`general`, `registration`, `federation`, `streaming`, `storage`, `users`, `updates`, `telemetry`); About `about`, `licences`. Every other path, including the legacy `['keybinds']` and `['desktop']` that P1.9's bridge can emit, opens the hub at `[]`.

**Screens.**

| Screen | State | Reference |
|---|---|---|
| user-bar | home, seed_alice, custom status set | 03-space-channels-userbar.png |
| status-sheet | presence list and custom-status field | 4.3 User bar bullet |
| status-sheet-error | save rejected (route stubbed 500), inline error | 4.3 User bar bullet |
| own-profile | banner, avatar, status bubble, Friends row, shortcut pill | 06-own-profile.png |
| own-profile-empty | no bio and no custom status (bubble shows the add prompt) | 06-own-profile.png |
| settings-hub | User, App, About, log out (seed_alice) | 07-settings-hub.png |
| settings-hub-admin | as seed_admin, Administration section with its badges | 07-settings-hub.png |
| settings-search | query matching rows on several pages | 07-settings-hub.png |
| settings-search-empty | query with no match | 4.3 Settings bullet |
| settings-notifications | sounds and push available, off | 08-settings-account.png |
| settings-notifications-on | push subscribed | 08-settings-account.png |
| settings-notifications-denied | permission denied, how-to-re-enable text | 08-settings-account.png |
| settings-notifications-unsupported | no `web-push` capability: push group replaced by an explanation | 08-settings-account.png |
| settings-notifications-error | registration failed, retry control | 08-settings-account.png |
| settings-hosted-page | Privacy and safety hosted in the page frame | 08-settings-account.png |
| settings-about | version, project page, licences | 08-settings-account.png |
| settings-licences | licences page | 4.3 Settings bullet |
| logout-confirm | destructive confirmation over the hub | 4.3 Sheets bullet |

Own spec: `packages/web/e2e/screens/profile-settings.spec.ts`, each screen through `captureScreen(page, testInfo, 'profile-settings', <screen>)`. Push states come from `page.addInitScript` stubs of `Notification.permission` and `PushManager.prototype.subscribe`, from `page.route` rewriting `capabilities` in `/api/instance/info`, and, for `settings-notifications-on`, from `page.route` answering `POST /api/push/subscriptions` with `201 { id }`: a stubbed endpoint would fail P1.7's endpoint policy (`validateExternalUrl` resolves it through DNS and refuses private addresses), so the spec never reaches the real route. The custom status that `user-bar` shows is set by the spec and cleared in `finally`.

**Tests to add** (test-first; vitest under `packages/web/src`).
- `platform/deviceId.test.ts`: mints one UUID into `localStorage['backspace.deviceId']` and returns it on every call; a set source overrides it; `cachedDeviceId()` is null before warm-up. `platform/swLanguage.test.ts` (fake-indexeddb): writes `{ language: 'de' }` at key `language` in `backspace-sw`/`settings`, and `setLanguage('ru')` in `i18n/index.test.ts` triggers the write. A `useWebSocket` auth test: `deviceId` is sent when cached and omitted otherwise.
- `platform/webPush.test.ts`: support detection (no `PushManager`, Electron, a present `window.backspaceShell`, iOS not standalone). Enable fetches the VAPID key, subscribes with `userVisibleOnly` and the decoded key, and POSTs endpoint, keys, `transport: 'webpush'`, device id and label to the home origin only. An existing subscription under a different key is replaced. Disable unsubscribes and DELETEs. Logout teardown unsubscribes locally and DELETEs with the token captured before the reset. An existing subscription is re-registered on start: with `web-push` reported, permission granted and a subscription for the current VAPID key, `resyncPushSubscription` POSTs it again, and it does nothing in any other state. `Notification.requestPermission` is called inside the toggle's tap handler, and the enable POST body carries the endpoint, both keys, `transport`, the device id and the label.
- `utils/instanceCapabilities.test.ts`: an absent field gives an empty set; the cache is per origin; concurrent callers share one fetch; a failure gives an empty set and is not cached. `hooks/usePushOptIn.test.ts`: the transitions between checking, unsupported, unavailable, off, working, on, denied and error.
- `settingsPanels/useNotificationSettings.test.ts` and an extended `VoicePanel` render test: the sound values are read and written through the hook, and the Notifications section is hidden in Electron and without the capability.
- `mobile/settings/searchSettings.test.ts`: matches localised labels and keywords in en, de and ru, ignoring case and diacritics; admin entries appear only for admins; `mobile/settings/settingsRegistry.test.ts`: every section and entry of the Settings bullet exists under the pinned ids; keybinds, desktop app and interface scale have no entry; every path P1.9's `legacyBridge` can emit resolves to a page or falls back to the hub. `SettingsHub` and `OwnProfileSheet` tests: rows show their current value, and tapping the profile's status bubble opens the status sheet stacked.

**Docs to update.** `docs/systems/mobile-ui.md`: new sections "User bar, status and own profile" and "Settings sheet" (registry, drill-down paths, search, hosted pages until P2.9). `docs/systems/sounds.md` "Settings": the hook, the desktop placement, the mobile page, and the placement note resolved. `docs/systems/client-federation.md`: new section "Push subscription and device id" (home-only registration and why, device id on every socket, capability cache, re-registration on start and login). `docs/systems/localization.md`: the service-worker language mirror next to the desktop `set-language` paragraph. `docs/systems/design-system.md` "Settings organization": where Notifications sits on each client.

**Acceptance criteria.**
- [ ] `pnpm typecheck` passes at the root; `pnpm --filter @backspace/web test -- --maxWorkers=2` passes, existing `VoicePanel`, `AppearancePanel` and `i18n` tests unchanged and green; `pnpm --filter @backspace/web build` succeeds; `pnpm --filter @backspace/web e2e e2e/screens/profile-settings.spec.ts` writes every screen above at 360, 390, 430 plus `@360-de` and `@360-ru` on both projects.
- [ ] Tapping the user bar's name opens `ownProfile` and its chevron opens `status`. Settings in the profile pill opens `settings` with `path: []`, stacked over the profile. Back pops the settings path before the sheet.
- [ ] `webPush.test.ts` shows that `Notification.requestPermission` runs inside the tap handler, that enabling POSTs endpoint, keys, transport and this device id to the home origin, that disabling DELETEs it, and that an existing subscription is re-registered on start; the server side of that row is covered by P1.7's route tests. With `web-push` missing from the home capabilities, or in Electron, the control is not rendered and no VAPID request is made.
- [ ] The WebSocket auth frame carries `deviceId` on the home socket and on every connected-instance socket. Logging out from the hub asks for confirmation, then leaves no browser push subscription.
- [ ] Desktop settings show the new Notifications block under the sound settings in `VoicePanel`, and nothing else in the desktop layout moves. No file outside `src/mobile` imports from `src/mobile`.

**Notes.**
- The master row says `settingsPanels/VoicePanel.tsx`; the file is `packages/web/src/components/modals/settingsPanels/VoicePanel.tsx`. Sound state is `voiceStore.soundEffectVolume` and `messageSoundAllChannels` (`voiceStore.ts:76-79`, persisted at 854-855); the hook wraps them and the desktop markup stays as it is. Web registers with the home instance only: one service-worker registration holds one push subscription bound to one VAPID key, and every instance mints its own. Connected instances still receive the device id on their sockets (for the shells in P3). Record this in the client-federation section; the shell path (`push.register` per instance) and the shell copy belong to P3.1 and P4.1, so the web control is hidden while `window.backspaceShell` exists.
- iOS Safari exposes `PushManager` only in a home-screen web app; show an install hint there instead of the unsupported text. `Notification.requestPermission` runs inside the toggle's tap handler. The language is written at subscribe time as well as from both `notifyDesktop` sites. `authStore.logout` is synchronous and `resetUserStores` drops the instance clients, so capture origins and token first. Local `unsubscribe()` is what stops delivery; the DELETE is best effort, and the sender's 404/410 rule removes a stale row. Status: the presence choices are the three `AccountPanel.tsx:618-625` offers (online, idle, dnd), saved through `authStore.updateProfile`. Custom status is at most 128 characters (`routes/users.ts:331`, error `custom_status_too_long`, shown via `describeError`).
- Own profile: banner and avatar through P1.3's `assetSrc` (home origin); `username@homeHost()`, member since through the `i18n/formatters.ts` date formatter. Tapping the custom-status bubble opens `{ kind: 'status' }` stacked over the profile. The Friends row pushes `{ kind: 'friends' }`. The name chevron pushes `{ kind: 'connectedInstances' }`, the Backspace counterpart of the account switcher. Edit Profile opens `settings` at `['profile']`. The private note and Discord's product tabs are left out (spec 4.3). In the shortcut pill, Connections pushes `connectedInstances` (the switch-home flow is P2.4), Backspace opens `https://backspacechat.com` (`site/CNAME`) with `noopener`, and Settings opens the hub.
- Hub sections (spec 4.3): User (account, profile, privacy and safety, connections), App (appearance, language, notifications, voice and video), Administration for `user.isAdmin` (instance admin with General, Registration, Federation with its approval count, Streaming, Storage, Users, Updates with the update dot, Telemetry, as in `InstancePanel.tsx:34-46`), About (version from `api.instance.info()`, project page, licences), log out. Until P2.9 the pages other than Notifications, About and Licences host the existing panels through `HostedPanelPage` (spec 4.5 hosting): account and profile both host `AccountPanel`, appearance and language both host `LanguageSection` (interface scale is hidden on mobile), voice and video hosts the input, output, video and processing sections without the sound block. Record this interim state in `mobile-ui.md` for P2.9. Rows show their current value on the right through `ListRow.value`: language (the language's own name), notifications (On or Off from `usePushOptIn`) and account (`username@homeHost()`); a row whose page has no single current value shows only its chevron. Licences page: Backspace's AGPL-3.0 notice with `SourceCodeLink` for the running version, and the bundled font licence `public/fonts/OFL.txt`. There is no generated third-party list in the repository, and adding one would need a dependency; the task result says so. Close and back buttons of the settings sheet and the profile close show `useUnreadTotal()` from P1.12's `mobile/chat/useUnreadTotal.ts` (the DM half of the I11 rule until mentions exist); P1.18 re-points them to `mobile/badges.ts`. Re-registration: P1.7 deletes every subscription of a user on a password change or tombstone while the browser keeps its `PushSubscription`, so `resyncPushSubscription` runs from `main.tsx` after the session is restored and again after each login, and re-POSTs the existing subscription (the route answers 200 on upsert); a subscription under another VAPID key is replaced. The capability registry lives in P1.1 and P1.7; this task only reads it. `idb` and `fake-indexeddb` are already dependencies; no new dependency is needed.

---

## P1.16: Mentions, server and store

| Field | Value |
|---|---|
| Level | L2 |
| After | P1.7 |
| Gate | build, review |
| Branch | mobile/t1-mentions |
| Commit subject | feat(mentions): record mentions per instance and count them on the client |
| Packages touched | `packages/shared`, `packages/server`, `packages/web` |

**Goal.** The server keeps mentions, which today are detected only in the client for the message sound. It resolves every identity of a user (`resolveIdentitySet`) and writes `message_mentions` rows (migration `0016`) for every local or federated user row whose identity set a space message mentions, provided that row can read the channel. Rows are rewritten on edit and removed with the message. Counts ship in `ready`, the `channel_ack` echo zeroes them, `GET /api/users/@me/mentions` pages the list, and the `mentions` capability advertises it. On the client, `mentionStore` counts per origin across connected instances. This implements spec section 3 T1e, master plan row P1.16 and I11.

**Files.**
- Create: `packages/server/src/utils/identitySet.ts`, `packages/server/src/utils/mentions.ts`, `packages/server/src/routes/mentions.ts` (`mentionRoutes`); `packages/server/drizzle/0016_<generated>.sql`, `meta/0016_snapshot.json` and the `_journal.json` entry, from `db:generate` after `0015` has merged; `packages/web/src/stores/mentionStore.ts`, `packages/web/src/stores/mentionEvents.ts`; the tests below.
- Modify, server: `db/schema.ts` (`messageMentions`); `routes/messages.ts` (POST :304 with the insert at :367 in its transaction, PATCH :426 with the update at :451, plus the exported hydration helper); `ws/events.ts` (`handleMessageCreate` :227 with the insert at :268, `handleMessageEdit` :292 with the update at :324, the `handleChannelAck` echo at :1351); `ws/handler.ts` (`buildReadyPayload` :1187, return :1744); `routes/search.ts` (channel search hydration :129 to :160 onto the shared helper); `utils/userDeletion.ts` (`tombstoneUser` :101); `index.ts` (register `mentionRoutes`).
- Modify, shared and web: `packages/shared/src/types.ts` (the `ready` variant of `ServerEvent` at :429 and its `channel_ack` variant at :445, not the client one at :413); `packages/web/src/hooks/useWebSocket.ts` (`handleEvent` :168); `packages/web/src/api/client.ts` (`users` group, :151 and :448); `packages/web/src/stores/authStore.ts` (logout reset list :34 to :40); `packages/web/src/stores/instanceStore.ts` (next to every `removeInstanceSpaces(origin)` call: :658, :810, :959, :1305).
- Modify, docs: `docs/systems/api.md`, `database.md`, `websocket.md`, `client-federation.md`. Delete: none.

**Interfaces consumed.** I10, the client identity helper from P1.15; I4, the registry:

```text
`mentionsMe` and `mentionStore.increment` use the identity set of the channel's origin, `identityIdsForOrigin(origin: string): Set<string>` in a new file `utils/originIdentity.ts` (a new file so it cannot collide with P1.3's sweep of `utils/identity.ts`), where origin `''` means home, matching `mentionStore`'s keys: the connected instance's `user.id` and `user.homeUserId` from `instanceStore` for a remote origin, plus `authStore.user.id` and `homeUserId`. A mention is written as `<@member.userId>` with the id on the instance hosting the space, so the home user's id alone misses every mention on a connected instance. P1.15 adds the helper; the sound filter keeps its own caller-supplied set.
`InstanceInfoResponse` gains `capabilities?: string[]`. The server builds the list from a registry in `packages/server/src/utils/capabilities.ts` (`registerCapability(name)`, `listCapabilities()`); P1.1 registers `message-nonce`, P1.7 registers `web-push`, so no task advertises another task's work. Absent means unsupported.
```

**Interfaces produced.** I11 in full, and I4's pointer to it:

```ts
// packages/shared/src/types.ts
// ready event gains: mentionCounts?: Record<string, number>   // channelId -> count, every channel with a nonzero count; absent without the 'mentions' capability
// channel_ack echo gains: mentionCount?: 0
export interface MentionEntry { message: MessageWithUser; channelId: string; channelName: string; spaceId: string; spaceName: string }
export interface MentionsResponse { mentions: MentionEntry[]; hasMore: boolean }
// packages/server/src/utils/identitySet.ts
export function resolveIdentitySet(userId: string): string[]   // synchronous, better-sqlite3; home id plus every replicated id
// packages/web/src/stores/mentionStore.ts
export const useMentionStore: UseBoundStore<StoreApi<{
  counts: Record<string, number>            // key `${origin}|${channelId}`, origin '' for home
  setFromReady(origin: string, mentionCounts: Record<string, number>): void
  increment(origin: string, channelId: string): void
  clear(origin: string, channelId: string): void
  totalForSpace(origin: string, spaceId: string): number
  total(): number
}>>
```

```text
Route: `GET /api/users/@me/mentions?before=<messageId>&limit=<1..50, default 25>` returns `MentionsResponse` for this instance only; the client pages each connected instance separately and merges by `createdAt`. Table `message_mentions (message_id, channel_id, space_id, user_id, created_at)`, primary key `(message_id, user_id)`, index `(user_id, created_at)`, migration `0016`. Rows are written for every user row on the instance, native or federated. P1.16 registers the `mentions` capability.
`resolveIdentitySet` is produced by P1.16 and pinned in I11; P1.8 consumes it.
```

Plan-pinned names:
- Server: `identitySet.ts` also exports `usersWithIdentityIn(ids: string[]): string[]` (the live user rows whose identity set holds any of `ids`). `mentions.ts` exports `extractMentionIds(content: string | null): string[]`, `canReadChannel(userId: string, spaceId: string, channelId: string): boolean`, `syncMessageMentions(messageId: string): { added: string[]; removed: string[] }` (P1.8 pushes to `added` at the create sites) and `computeMentionCounts(userId: string, readableChannelIds: ReadonlySet<string>): Record<string, number>`. `routes/messages.ts` exports `hydrateSpaceMessages`.
- Web: `stores/mentionEvents.ts` exports `handleMentionEvent(origin: string, event: ServerEvent): void` and `dropMentionOrigin(origin: string): void`. `api.users` gains `mentions(params?: { before?: string; limit?: number }): Promise<MentionsResponse>`, which P1.18 calls through `getApiForOrigin`.

**Tests to add** (test-first; server tests use the `vi.mock('../db/index.js')` pattern of `routes/instance.test.ts`):
- `packages/server/src/utils/identitySet.test.ts`: a native user gives its id plus each non-empty `user_federation_registry.remote_user_id`; a federated row gives its id and `home_user_id`; a registry id equal to another local row's `id` or `home_user_id` is excluded; a deleted or unknown user gives `[]`; `usersWithIdentityIn` agrees with `resolveIdentitySet` on the same fixture.
- `packages/server/src/utils/mentions.test.ts` (writes): a mention of a replicated id creates a row for the federated user row; a member without `VIEW_CHANNEL` or `READ_MESSAGE_HISTORY` gets no row, and neither does a non-member instance admin nor the author; repeated tokens count once, and more than 100 distinct ids are capped.
- `packages/server/src/utils/mentions.test.ts` (lifecycle and counts): an edit adds and removes rows and reports both lists; deleting the message or its channel, and `tombstoneUser`, remove the rows; `computeMentionCounts` counts only mentions after the read state, includes a never-opened channel, omits zeros, and compares ids numerically (a 19-digit id after an 18-digit one).
- `packages/server/src/routes/mentions.test.ts`: newest first; `before` pages without overlap; `hasMore` is correct at the boundary; `limit` is clamped to 1..50 with 25 as default; a non-numeric `before` gives 400 `validation_failed`; unreadable channels are filtered and a page still fills; entries carry `channelName`, `spaceId`, `spaceName` and a hydrated message; 401 without a token; `/api/instance/info` lists `mentions`.
- `packages/server/src/ws/mentionCounts.test.ts`: with a fake socket added through `connectionManager.addConnection`, `pushReadyPayload` carries `mentionCounts`, `handleClientEvent` with `channel_ack` echoes `mentionCount: 0`, and the next ready omits that channel.
- `packages/web/src/stores/mentionStore.test.ts`: `setFromReady` replaces only its origin's keys; `increment` and `clear` touch one key; `totalForSpace` reads `spaceStore.channelToSpaceMap` and `channelOriginMap` and never mixes origins; `total()` sums every key.
- `packages/web/src/stores/mentionEvents.test.ts`: `ready` seeds counts. `message_created` increments when the content holds `<@id>` for any id in `identityIdsForOrigin(origin)`, but not for the user's own messages, DM channels, or an origin whose last ready had no `mentionCounts`. A mention on a connected instance increments that origin, not home. `channel_ack` clears, and `dropMentionOrigin` removes that origin. With `dmChannels` empty and the page on a `/channels/@me/` URL, a space-channel mention still increments.

**Docs to update.**
- `database.md`: `message_mentions` under "State Tables". `api.md`: a "Mentions (`routes/mentions.ts`), auth required" section, and `mentions` in the Instance capability list.
- `websocket.md`: `mentionCounts` in the Ready Payload block with its read-state rule, and `mentionCount` on the server-to-client `channel_ack` row under Read State. `client-federation.md` section 3: `mentionStore` keys, the per-origin identity set, the `mentionCounts` gate, and per-instance paging (no shared cursor, no shared user id).

**Acceptance criteria.**
- [ ] `ls packages/server/drizzle | grep '^0016_'` shows one file, and its SQL has the composite primary key, the `(user_id, created_at)` index and `ON DELETE cascade` on `message_id`.
- [ ] `pnpm typecheck` exits 0; the server and web vitest suites pass with `--maxWorkers=2`; `pnpm --filter @backspace/web build` and `scripts/mobile/dev-smoke.sh` exit 0; the existing search tests pass without edits.
- [ ] As seed_admin (seed_bob is a Guest and cannot send in Orbit Station), `POST` a message containing seed_alice's `<@id>` in `#random`. Alice's next `ready` then counts `#random`, her mentions route lists it first, and acknowledging the channel zeroes the count.
- [ ] `packages/shared/src/types.ts` carries both optional fields, and the client-to-server `channel_ack` type is unchanged.

**Notes.**
- The spec and I11 say `message_create`. The server-to-client event in the repository is `message_created` (`useWebSocket.ts:524`); `message_create` is the client-to-server event. The repository wins on the name.
- Identity set: the home id is the row id, since a native user's `home_user_id` is null. The replicated ids are a federated row's `home_user_id`, and for a native user the `remote_user_id`s its client wrote to `user_federation_registry`. That table is client-written (`client-federation.md` section 7), so the exclusion rule stops a user from claiming another local row's id.
- "Can read" means the space's member (or owner) with `VIEW_CHANNEL | READ_MESSAGE_HISTORY` through `hasPermission` (`utils/permissions.ts:159`). Membership is checked explicitly because `computePermissions` grants every bit to a non-member instance admin (:37). The writer, the ready counts and the route all use `canReadChannel`.
- Writes go through `usersWithIdentityIn(extractMentionIds(content))`, which is the inverse of the identity-set rule: one lookup, not one per user. DM messages live in another table and write nothing. Only the first creation writes; P1.1's nonce repeat (200) must not reach `syncMessageMentions`.
- Foreign keys are on (`db/index.ts:32`): cascade `message_id`, `channel_id`, `space_id` and `user_id` to their tables. That covers `messages.ts:538`, `events.ts:383`, `channels.ts:410` and `userDeletion.ts:260`. `tombstoneUser` soft-deletes, so it deletes the rows itself. The stub merge at `federation/handlers/attach.ts:195` needs no change, because a DM or friend replica is never a space member.
- `ready` always sends `mentionCounts` (an empty object when there are none), computed over `visibleChannelIdSet` (`handler.ts:1228`) narrowed by `canReadChannel`. Ids are compared with `BigInt`, as the ack handler does (`events.ts:1331`). The ack echo always carries `mentionCount: 0`, as pinned; after `mark_unread`, counts are recomputed at the next `ready`, and `websocket.md` records this.
- Paging: snowflakes are time-ordered on one instance, so `before` compares message ids numerically. Filter with a readable-channel set computed up front, and fetch `limit + 1` for `hasMore`.
- Client: the store needs no reset member. Logout calls `useMentionStore.setState({ counts: {} })` in the `authStore` reset list, and each instance-removal site calls `dropMentionOrigin`. `handleMentionEvent` runs once at the top of `handleEvent` and counts a channel only when `useSpaceStore.getState().channelToSpaceMap.has(channelId)` (space channels of every origin, filled from `ready`). It never uses `isDmChannel` (`spaceStore.ts:1270`), which falls back to the URL path while `dmChannels` is empty. Its per-origin gate keeps an older peer from producing client-only counts, and P1.18 hides the UI by capability.
- No seed change: P1.18 posts its mentions over REST as seed_admin before capture and deletes them afterwards.

---

## P1.17: Composer pill and message actions

| Field | Value |
|---|---|
| Level | L2 |
| After | P1.12 |
| Gate | build, review, screen (layout subset) |
| Branch | mobile/t2-composer-actions |
| Commit subject | feat(mobile): add the composer pill and the message action sheet |
| Packages touched | packages/web (plus docs/systems and the master plan's I10 block) |
| e2e screen spec | packages/web/e2e/screens/composer.spec.ts |

**Goal.** Delivers the input half of spec 4.3's Chat bullet (reference 02): the glass composer pill on `useComposer` pinned above the keyboard, the reply and edit bars, mention autocomplete as a sheet above the pill, the attach and emoji/GIF sheets, swipe to reply, the long-press action sheet with a reaction row, and the typing indicator. Spec 4.5 governs the split: behaviour lives in the shared hook and the shared content renderers, and presentation lives in `packages/web/src/mobile/chat/`. Implements master plan row P1.17.

**Files.**
- Replace content (P1.9 placeholders, same export and props): `packages/web/src/mobile/chat/Composer.tsx` and `packages/web/src/mobile/sheets/ReactionRow.tsx`. P1.9's `ActionSheet` already renders `ReactionRow` when `reactionsFor` is set, so `ActionSheet.tsx` is not changed.
- Create under `packages/web/src/mobile/chat/`: `ComposerBars.tsx` (reply and edit bars), `MentionSheet.tsx`, `AttachSheet.tsx`, `EmojiGifSheet.tsx`, `StagedAttachments.tsx`, `TypingIndicator.tsx`, `messageActions.ts` (maps the shared menu model to `ActionItem[]`); `packages/web/e2e/screens/composer.spec.ts`; tests below.
- Modify: `packages/web/src/locales/{en,de,ru}/mobile.json` (`composer`, `messageActions`); `docs/superpowers/plans/2026-09-15-mobile-run-master.md` (I10 block, see Interfaces produced); docs below.
- Change (earlier P1 files): `packages/web/src/hooks/chat/useComposer.ts` and `hooks/chat/useComposer.test.tsx` (P1.15); P1.12's `mobile/chat/MessageRow.tsx`, for swipe to reply, long press through P1.9's `useLongPress`, and reaction pills that toggle; P1.12's `mobile/chat/ChatPane.tsx`, only where the composer and typing indicator are placed; `components/ui/icons.tsx` (P1.9; glyphs at their alphabetical position); `mobile/rubric.md` (P1.9; own rows).
- Verified desktop sources reused without modification: `components/chat/messageMenuItems.tsx` (`buildMessageMenuItems`, 328 lines), `components/chat/EmojiPicker.tsx` and `GifPicker.tsx` (both take `mobile`), `components/chat/messageEditing.ts`, `hooks/useVisualViewportInset.ts`, `components/ui/ConfirmDialog.tsx`. Delete: none.

**Interfaces consumed.**

I10:
```ts
export interface MentionCandidate { member: MemberWithUser; label: string }
export function useComposer(channelId: string): {
  text: string; setText(text: string, caret: number): void
  replyTo: MessageWithUser | null; setReplyTo(m: MessageWithUser | null): void
  editingMessageId: string | null; startEditLast(): boolean; cancelEdit(): void
  mention: { query: string; candidates: MentionCandidate[]; selectedIndex: number } | null
  moveMention(delta: 1 | -1): void; acceptMention(candidate?: MentionCandidate): { text: string; caret: number }
  transfers: { transfer: Transfer; previewUrl: string | null }[]   // staged; the preview URLs move out of MessageInput's previewUrlsRef into the hook
  addFiles(files: { file: File; handle?: FileSystemFileHandle }[]): Promise<void>   // the handle keeps resumable uploads working
  removeTransfer(id: string): void; pauseTransfer(id: string): void; resumeTransfer(id: string): Promise<void>
  sendGif(url: string): Promise<void>       // bypasses staging, as today
  canSendPermission: boolean; hasContent: boolean; canAttach: boolean; maxLength: number
  send(): Promise<void>                     // text, staged transfers, reply target, nonce; clears the draft
  notifyTyping(): void
}
```
```text
`mentionsMe` and `mentionStore.increment` use the identity set of the channel's origin, `identityIdsForOrigin(origin: string): Set<string>` in a new file `utils/originIdentity.ts` (a new file so it cannot collide with P1.3's sweep of `utils/identity.ts`), where origin `''` means home, matching `mentionStore`'s keys: the connected instance's `user.id` and `user.homeUserId` from `instanceStore` for a remote origin, plus `authStore.user.id` and `homeUserId`. A mention is written as `<@member.userId>` with the id on the instance hosting the space, so the home user's id alone misses every mention on a connected instance. P1.15 adds the helper; the sound filter keeps its own caller-supplied set.
The lists above are the minimum. An implementer who finds desktop behaviour that needs another field adds it to the hook and to this block in the same commit and says so in its result.
```

I5:
```ts
export interface ChatTarget { channelId: string; origin: string }
export interface ActionItem { id: string; label: string; icon?: React.ReactNode; destructive?: boolean; disabled?: boolean; onPress(): void; 'aria-label'?: string }
  | { kind: 'actions'; items: ActionItem[]; title?: string; reactionsFor?: { messageId: string; channelId: string; origin: string } }
  | { kind: 'newMessage' } | { kind: 'custom'; render: () => React.ReactNode }
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full'; stacked?: boolean }
```
```text
Gestures in `packages/web/src/mobile/gestures/`: `usePagerDrag(ref: React.RefObject<HTMLElement>, opts: { pane: ChatPane; onPaneChange(p: ChatPane): void; hasMembers: boolean }): { offset: number; dragging: boolean }`; `useDragToClose(options: DragToCloseOptions): DragToCloseResult`, the existing hook moved from `hooks/useDragToClose.ts` with its signature unchanged and its current callers (`InputPopover.MobileSheet`, `MobileVoiceJoinSheet`, `MobileFolderSheet`) updated to the new import path until they are replaced; `useSwipeToReply(ref: React.RefObject<HTMLElement>, onReply: () => void): { offset: number }`. A horizontal pager drag never starts inside a horizontally scrolling child (the online-friends row, a code block).
```

**Interfaces produced.** An amendment of I10, made under the rule quoted above: `useComposer` gains startEdit(messageId: string): boolean, which returns false unless the message is the user's own text message and not pending, and submitEdit(content: string): Promise<void>, which edits through `chatStore.editMessage` and then clears `editingMessageId`. Both are added to the I10 fence in the master plan in this commit and named in the task result. The desktop inline editor in `Message.tsx` keeps its own path, and desktop does not change.

**Screens.**

| Screen | State | Reference |
|---|---|---|
| composer-dm | DM alice and bob, empty pill with `Message @name` placeholder | 02-chat-dm.png |
| composer-text | text typed, send button shown | 02-chat-dm.png |
| composer-channel | `#general`, `Message #general` placeholder | 02-chat-dm.png |
| composer-reply | reply bar above the pill | 02-chat-dm.png |
| composer-edit | edit bar, pill holding the message text | 02-chat-dm.png |
| composer-mention | `@` typed in `#general`, candidate sheet above the pill | 02-chat-dm.png |
| composer-mention-empty | query with no member match | 4.3 Chat bullet |
| composer-attach-sheet | attach sheet open | 4.3 Chat bullet |
| composer-staged | one staged image with progress | 4.3 Chat bullet |
| composer-upload-error | a failed transfer with retry and remove | 4.3 Chat bullet |
| composer-emoji-sheet | emoji tab | 4.3 Chat bullet |
| composer-gif-sheet | GIF tab with route-stubbed results pointing at seeded uploads | 4.3 Chat bullet |
| composer-gif-loading | GIF request held open | 4.3 Chat bullet |
| composer-gif-error | GIF request stubbed 500 | 4.3 Chat bullet |
| composer-no-permission | seed_bob (Guest) in Orbit Station `#general`, read-only notice instead of the field | 4.3 Chat bullet |
| composer-typing | typing indicator above the pill (a second context as bob typing) | 02-chat-dm.png |
| message-actions | long-press sheet on own message: reaction row, reply, copy text, edit, delete | 4.3 Chat bullet |
| message-actions-other | long-press on another user's message (no edit, no delete) | 4.3 Chat bullet |
| message-delete-confirm | destructive confirmation | 4.3 Sheets bullet |
| message-swipe-reply | mid-swipe on a message showing the reply affordance | 4.3 Chat bullet |

Own spec: `packages/web/e2e/screens/composer.spec.ts`, each screen through `captureScreen(page, testInfo, 'composer', <screen>)`, seed_alice unless the row names bob. `composer-typing` runs in the alice and bob DM, where bob may send. The spec deletes every message it sends, removes every reaction it adds, reverts every edit and restores the read states of the channels it opens (Conventions, shared seeded instance).

**Tests to add** (test-first).
- `mobile/chat/Composer.test.tsx`: placeholder names the DM partner or `#channel`; send appears only when `hasContent`; send calls `send()` and keeps focus; the reply bar shows the author and clears; the edit bar loads the text, submit calls `submitEdit`, cancel restores the draft untouched; the no-permission state has no field; the mention sheet lists candidates and a tap inserts through `acceptMention`; every control has an accessible name.
- `mobile/chat/messageActions.test.ts`: from `buildMessageMenuItems` output, author gets edit, `MANAGE_MESSAGES` gets delete on others, no reaction row without `ADD_REACTIONS` or on a dead DM thread, the custom quick-reactions item and separators are dropped, delete is marked destructive and routes through the confirmation. `mobile/chat/TypingIndicator.test.tsx`: localised one, two and several forms; ids in `identityIdsForOrigin(origin)` are excluded (a remote-origin self id included); entries older than five seconds are ignored.
- Extend `hooks/chat/useComposer.test.tsx` (P1.15): `startEdit` refuses others' and pending messages; `submitEdit` calls `editMessage` with the channel key and clears the target. The desktop `components/chat/MessageInput.test.tsx` passes unchanged.
- `mobile/chat/MessageRow.test.tsx` (P1.12's file, extended): a reaction pill is a button named by its emoji and count; tapping a pill the user holds calls `removeReaction`, tapping another calls `addReaction` only with `ADD_REACTIONS`; a reaction by the user's federated identity counts as own through `isSelf`; a dead DM thread refuses both; a long press opens the `actions` sheet with `reactionsFor`.
- `mobile/sheets/ReactionRow.test.tsx`: the quick reactions toggle through the same own-reaction rule, and "more" opens the emoji sheet for that message.

**Docs to update.** `docs/systems/mobile-ui.md`: new section "Composer and message actions" (pill, bars, sheets, keyboard inset, swipe and long press, action mapping). `docs/systems/message-list.md`: the mobile row's swipe and long-press gestures beside the mobile list section P1.12 wrote. `docs/systems/design-system.md`: the composer pill as a `.glass-bubble`, the mention sheet and action sheet materials, and the input tier inside the pill (`.input-embedded`).

**Acceptance criteria.**
- [ ] `pnpm typecheck`, `pnpm --filter @backspace/web test -- --maxWorkers=2` and `pnpm --filter @backspace/web build` pass; `MessageInput.test.tsx` and the other chat tests are unchanged and green. `pnpm --filter @backspace/web e2e e2e/screens/composer.spec.ts` writes every screen above at 360, 390 and 430 plus the de and ru captures on both projects.
- [ ] A message sent from the pill appears once, carries a nonce (P1.2), and the draft clears; sending the same text twice gives two messages. With the software keyboard open (a `visualViewport` resize in Playwright), the pill's bottom edge sits at the keyboard's top and the send button stays visible.
- [ ] Swiping a message right past the threshold sets the reply target; a vertical scroll never triggers it, and the pager does not move during the swipe. Long press opens the action sheet; its reaction row toggles a reaction through `chatStore.addReaction`/`removeReaction`, and "more" opens the emoji sheet for that message. Tapping an existing reaction pill under a message toggles it the same way.
- [ ] Choosing an emoji inserts it at the caret; choosing a GIF sends it at once through `sendGif`. The master plan's I10 fence lists `startEdit` and `submitEdit`. Nothing outside `src/mobile` imports from `src/mobile`.

**Notes.**
- `chatStore.editingMessageId` and `setEditingMessage` (`chatStore.ts:50`, `:59`) and `findLastOwnEditableMessage` (`messageEditing.ts`) already exist; the hook wraps them, so there is one edit target for both clients. Action items come from `buildMessageMenuItems` so permission logic is not forked: permissions as in `Message.tsx:207-210` (`MANAGE_MESSAGES`, `SEND_MESSAGES`, `ADD_REACTIONS`, dead DM thread). Action rows keep the shared `chat:menu.*` labels; only mobile-specific strings go into `mobile.json` under `composer` and `messageActions`. Self is decided with `isSelf` or `identityIdsForOrigin`, never `authStore.user.id` alone.
- Delete on mobile confirms first through `ConfirmDialog`, the one centre modal spec 4.3 allows. Desktop deletes without asking; that stays. The desktop `TypingIndicator.tsx` has hard-coded English, uses the bouncing dots and filters only `authStore.user.id`. The mobile indicator is new, localised with plural keys, uses a calm opacity pulse (spec 4.4: no bounce, motion-reduce respected) and reads `chatStore.typingUsers` (`chatStore.ts:45`).
- Existing composer keys to reuse: `chat:composer.placeholder.channel` and `.dm`, `replyingTo`, `cancelReply`, `attachFile`, `emoji`, `gif`, `send`, `noPermission`, `failedCount_*`. The mention sheet is a glass panel anchored above the pill, not a router sheet, so the keyboard stays up. The attach and emoji/GIF sheets open through `openSheet({ kind: 'custom', ... })` at half height so back closes them; focus returns to the field afterwards.
- Attach offers photo library (`accept="image/*,video/*"`), camera (`capture`) and any file, all into `addFiles`; `canAttach` false hides it. `EmojiPicker` and `GifPicker` take `mobile` and must not be forked (spec 4.5). The GIF provider needs a server key; in e2e, stub `/api/gif/*` with `page.route`.
- Keyboard inset: `useVisualViewportInset()` today; the shell inset arrives in P2.5 through the same hook. Seed facts (I7, verified in `seed-dev.ts:801-815`): seed_bob holds the Guest role in Orbit Station and can read but not send, which is why `composer-no-permission` uses him and every other fixture that writes in a space uses seed_admin.
- Reaction pills: P1.12 renders them read-only in `MessageRow` from `groupReactions`. This task makes each pill a button that toggles through `chatStore.addReaction` and `removeReaction`, following `Message.tsx:223-235` (`isOwnReaction` through `isSelf`, `canAddReactions`, dead DM thread). The desktop `Message.tsx` is not changed.
- Long press: one implementation, P1.9's `mobile/gestures/useLongPress.ts`, which `ListRow` already uses. `MessageRow` spreads its handlers and opens `{ kind: 'actions', items, reactionsFor }`; a long press never starts a swipe, and a swipe cancels the hold.
- Swipe to reply uses P1.9's `useSwipeToReply` on the row; it sets `replyTo` through `useComposer` and focuses the field. The pager ignores a drag that starts as a row swipe, as I5's gesture rule requires.

---

## P1.8: Push triggers

| Field | Value |
|---|---|
| Level | L3 |
| After | P1.7, P1.16 |
| Gate | build, review |
| Branch | mobile/t1-push-triggers |
| Commit subject | feat(push): send pushes for direct messages, mentions, calls and friend requests |
| Packages touched | `packages/server`, `packages/web` |

**Goal.** The instance sends a Web Push when a DM message arrives, when someone mentions a user in a space, when a DM call starts, and when a friend request arrives. Each push goes only to that user's devices with no open socket here, and carries an I4 `PushPayload` fitted to the size cap. An installed PWA closes its sockets thirty seconds after it is hidden and reconnects when it becomes visible, so the backgrounded app receives pushes; ordinary tabs keep their sockets. This implements the `triggers.ts` and PWA-socket bullets of spec section 3 T1d, the push-cap entry of section 9, and master plan row P1.8.

**Files.**
- Create: `packages/server/src/push/triggers.ts` (four entry points: build the payload, pick the recipients), `packages/server/src/push/dispatch.ts` (one user and one payload: subscriptions, device filter, send), `packages/web/src/platform/standaloneSockets.ts`, and the tests below.
- Modify, server:
  - `routes/dm.ts`: `broadcastDmMessage` :258, which serves the REST send at :2478, the space-invite DM at :2351 and the WS send at `events.ts:931`.
  - `routes/federation/events/dmMessages.ts` (`processCreateEvent` :15, broadcast :231); `routes/messages.ts` (POST :304); `ws/events.ts` (`handleMessageCreate` :227, `handleDmCallStart` :1430 with the ring at :1474).
  - `routes/federation/events/calls.ts` (`processDmCallStartEvent` :13, offline skips :75 and :162); `routes/social.ts` (`handleLocalFriendRequest` :47, broadcast :122); `routes/federation/events/friends.ts` (`processFriendRequestCreateEvent` :11, broadcast :118).
- Modify, web and docs: `packages/web/src/hooks/useWebSocket.ts` (`onclose` :1443, hook :1536); `docs/systems/client-federation.md`.
- Change (earlier P1 files): `docs/systems/push.md` (P1.6, extended by P1.7 and P1.10), new sections only. Delete: none.

**Interfaces consumed.** I4, device presence, payload, cap and origin; I11, the identity set:

```text
WebSocket auth message gains `deviceId?: string`. The server keeps a map `deviceId -> socket count` per user and pushes to subscriptions whose `device_id` has zero sockets.
Size cap (P0.8 spike): a UnifiedPush distributor cuts any body over 4096 bytes without an error, and a cut `aes128gcm` body no longer decrypts. Every encrypted body is therefore at most 4096 bytes, which is 3993 bytes of plaintext in one record. The payload is built to fit by construction: `params.preview` at most 200 code points, `author`, `channel` and `space` at most 100 code points each, each truncated with an ellipsis; ids are at most 64 characters. `sender.ts` asserts the encrypted length and, if it is ever exceeded, drops that push with a logged error rather than sending it. A test encrypts a payload whose every field is at its limit in four-byte characters and asserts the body is at most 4096 bytes. There is no fetch hint: a service worker holds no auth token, so it could not fetch the content.
`deepLink.origin` is the origin of the instance that sent the push; the client maps it to the empty home sentinel when it equals `homeOrigin()`, and to the connected instance otherwise, so a push about a connected instance routes correctly.
`resolveIdentitySet` is produced by P1.16 and pinned in I11; P1.8 consumes it.
```

```ts
export type PushKey = 'push.dm' | 'push.mention' | 'push.call' | 'push.friendRequest'
export interface PushPayload {
  key: PushKey
  params: { author: string; channel?: string; space?: string; preview?: string }
  deepLink: { origin: string; spaceId?: string; channelId?: string; dmId?: string; userId?: string }
  ts: number
}
export function resolveIdentitySet(userId: string): string[]   // synchronous, better-sqlite3; home id plus every replicated id
```

**Interfaces produced.** None in the master plan's blocks. Plan-pinned names: `hooks/useWebSocket.ts` exports `suspendConnections(): void` and `resumeConnections(): void`, which P2's shell lifecycle reuses on `background` and `foreground`. `push/dispatch.ts` exports `dispatchPush(userId: string, payload: PushPayload, opts: { ttlSeconds: number; urgency: 'normal' | 'high'; topic?: string }): void`.

**Recipients and payloads.** Every `deepLink.origin` is `getOurOrigin()` (`utils/federationAuth.ts:187`).

| Trigger | Recipients | Key and params | deepLink | TTL, urgency, topic |
|---|---|---|---|---|
| DM message (not `type: 'system'`) | DM members except the author, native rows only | `push.dm`: author, channel (group DM name when set), preview | `dmId` | 86400 s, high, none |
| Space mention | `syncMessageMentions(...).added` at the two create sites, native or federated rows | `push.mention`: author, channel, space, preview | `spaceId`, `channelId` | 86400 s, high, none |
| DM call start (local and inbound) | members except the caller, native rows, evaluated before the offline skip | `push.call`: author (caller name) | `dmId`, or `userId` of the caller row when the inbound event has no local channel (:169) | 60 s, high, 32-character base64url digest of the channel id |
| Friend request (local and inbound) | the recipient, native rows only | `push.friendRequest`: author | `userId` of the sender row | 604800 s, normal, none |

**Tests to add** (test-first):
- `packages/server/src/push/triggers.test.ts`, with `push/dispatch.js` mocked to capture `(userId, payload, opts)`, one block per trigger:
  - DM: recipients per the table; no push to the author, including under another identity (the identity sets intersect); none for system messages or to a federated member row; one per group member.
  - Mention: a push to a federated row that got a row; none on an edit that adds a mention, and none on a nonce repeat.
  - Call and friend request: both inbound call paths push to an offline native member and skip the caller; local and inbound friend requests push to a native recipient, never to a federated one.
  - Preview: `<@id>` becomes `@name`, whitespace collapses, and an attachment-only message has no preview.
- `packages/server/src/push/dispatch.test.ts` (P1.6's `sendPush` mocked): only subscriptions whose `deviceId` is not in `getConnectedDeviceIds(userId)` are sent; the ledger is `pushSubscriptionLedger`, with keys and subject from `getVapidKeys()` and `getOurOrigin()`; an over-long id (`fitPushPayload` throws `RangeError`) and a rejected send both log `[push]` and never throw; `dispatchPush` returns before any send settles.
- `packages/web/src/platform/standaloneSockets.test.ts` (fake timers, stubbed `matchMedia`, `navigator.standalone`, `visibilityState`): a non-standalone app never suspends; standalone and hidden for 30 s suspends once; visible before 30 s cancels, and visible after suspension resumes; an active voice channel or DM call (incoming, outgoing or active) blocks suspension, and the timer re-arms when the session ends while still hidden.
- `packages/web/src/hooks/useWebSocket.suspend.test.ts` (fake `WebSocket` global): suspend closes every origin without scheduling a reconnect or marking remote instances disconnected; resume reconnects each suspended origin with its token, and does nothing after logout.

**Docs to update.**
- `push.md` gains three sections:
  - "Triggers and recipients": the table above, and the home-delivery rule. DM, call and friend-request pushes go to native rows only, because those events always reach the user's home instance (`websocket.md` "Federation filtering"). Mention pushes go to any row, because only the space's host sees the mention. This makes delivery free of duplicates.
  - "Payload construction": the preview rules, with the cap left to P1.6's section.
  - "Installed PWA sockets": the 30-second rule, the voice exception, and why tabs keep their sockets.
- `client-federation.md` section 4: one sentence on suspend and resume, linking to `push.md`.

**Acceptance criteria.**
- [ ] `pnpm typecheck` exits 0; the server and web vitest suites pass with `--maxWorkers=2`; `pnpm --filter @backspace/web build` and `scripts/mobile/dev-smoke.sh` exit 0.
- [ ] No handler awaits push I/O. Each call site is one call to a trigger function after its existing broadcast, and `grep -rn "dispatchPush(" packages/server/src` shows only `push/dispatch.ts` (the definition), `push/triggers.ts` and tests.
- [ ] With a subscription whose device has no socket and a mocked `sendPush`, a DM from bob to alice produces exactly one push, and none while that device holds a socket.
- [ ] A hidden desktop browser tab (not standalone) keeps its sockets for a minute.

**Notes.**
- P1.6 provides `fitPushPayload` (truncation by code points with `…`, `RangeError` for ids over 64 characters), `sendPush`, `MAX_PUSH_PLAINTEXT_BYTES` and the cap test. This task builds `params` and calls them. P1.6 also created `push.md`, although the master row says "(new)"; add sections only.
- Author names: `displayName ?? username` (a federated stub's username carries `@domain`). For the preview, strip the markdown markers that `NotificationController.tsx:84` strips, and resolve `<@id>` through local user rows.
- Order at each site: database commit, then the existing broadcast, then the trigger. Nonce repeats (P1.1) return before the broadcast, so they never push; verify this on the merged branch. The `Topic` lets a second ring for the same channel replace a pending one at the push service.
- Calls: the inbound paths skip offline members (`calls.ts:75`, :162) before `dm_call_incoming`, and the push runs before that skip. `dm.ts:2053` (a member added to a ringing call) is not a new call and does not push. The server has no do-not-disturb or mute rule, and none is added.
- A PWA subscribes at its home instance only (P1.14: one worker subscription holds one VAPID key). Mentions in spaces hosted elsewhere therefore reach a PWA as badges, not pushes; shells register per instance (P3). `push.md` records this.
- Standalone means `matchMedia('(display-mode: standalone)').matches || navigator.standalone === true`. The voice state is in `voiceStore.ts` (`currentVoiceChannelId` :31, `incomingCall` :93, `outgoingCall` :94, `activeDmCall` :95). A suspended close must skip the `setInstanceStatus(..., 'disconnected')` at `useWebSocket.ts:1449` and the reconnect branch at :1453. Resume goes through `connectToOrigin`, whose `ready` resyncs every store. The server's 5-second offline grace (`handler.ts:185`) applies as for any disconnect.

---

## P1.18: Inbox and mention badges

| Field | Value |
|---|---|
| Level | L3 |
| After | P1.11, P1.13, P1.14, P1.16 |
| Gate | build, review, screen (layout subset) |
| Branch | mobile/t2-inbox-badges |
| Commit subject | feat(mobile): add the inbox sheet and mention badges |
| Packages touched | packages/web (plus docs/systems) |
| e2e screen spec | packages/web/e2e/screens/inbox.spec.ts |

**Goal.** Delivers spec 4.3's Inbox bullet and the badge parts of the Home, Space panel, Chat and Settings bullets. The bell's sheet has two tabs. Mentions lists messages that mention me across every connected instance, newest first, paged per origin and merged by `createdAt`, and each one opens the chat at that message. Requests lists incoming friend requests with accept and decline. `mentionStore` counts go into the rail's space badges, the channel rows' badge slots, the chat header's back badge and the settings and profile close buttons, all by the I11 unread-total rule, and the bell carries its own badge. Implements master plan row P1.18 on T1e (spec 3) data from P1.16.

**Files.**
- Replace content (P1.9 placeholders, same export and props): `packages/web/src/mobile/sheets/InboxSheet.tsx`, and `packages/web/src/mobile/home/useInboxBadge.ts`, which becomes `export { useInboxBadge } from '../badges'`, so `MobileApp.tsx` keeps its import and is not touched.
- Create: `packages/web/src/utils/unreadTotals.ts` (the non-hook derivation, shared, no `mobile/` import), `packages/web/src/mobile/badges.ts` (the one derived view of every badge count, built on `unreadTotals.ts`), `packages/web/src/mobile/sheets/inbox/MentionsTab.tsx`, `RequestsTab.tsx`, `mergeMentionPages.ts`, `useMentionFeed.ts` (all under `sheets/inbox/`), `packages/web/e2e/screens/inbox.spec.ts`, tests below.
- Modify: `packages/web/src/components/NotificationController.tsx` (the badge effect at :103, see Notes), `packages/web/src/locales/{en,de,ru}/mobile.json` (`inbox` subtree), the docs below.
- Change (earlier P1 files; confirm names with `ls packages/web/src/mobile/*`): P1.11's `mobile/home/Rail.tsx` (Messages button count, space mention badge) and `mobile/home/SpacePanel.tsx` (channel-row badge slot), P1.12's `mobile/chat/ChatHeader.tsx` (back badge), P1.14's `mobile/sheets/SettingsSheet.tsx` and `mobile/sheets/OwnProfileSheet.tsx` (close and back badges), each re-pointed to `mobile/badges.ts`, with the tests of those files that asserted interim values; P1.9's `mobile/rubric.md` (own rows).
- Delete: `mobile/home/railBadges.ts` and `railBadges.test.ts` (P1.11), `mobile/chat/useUnreadTotal.ts` and `useUnreadTotal.test.ts` (P1.12).
- Existing sources used unchanged: `stores/socialStore.ts` (`loadRequests` 142-202, `updateFriendRequest` 222-250), `utils/crossStoreResolvers.ts:37` (`getApiForOrigin`), `stores/instanceStore.ts`, `stores/chatStore.ts:52` (`unreadChannels`), `stores/mentionStore.ts` (P1.16), `utils/instanceCapabilities.ts` and `hooks/useInstanceCapability.ts` (P1.14), `mobile/chat/chatJump.ts` (P1.12). Not changed: `mobile/MobileApp.tsx`, `mobile/router/types.ts`, `mobile/router/useMobileRouter.ts` and the I5 fence.

**Interfaces consumed.**

I11:
```ts
export interface MentionEntry { message: MessageWithUser; channelId: string; channelName: string; spaceId: string; spaceName: string }
export interface MentionsResponse { mentions: MentionEntry[]; hasMore: boolean }
// packages/web/src/stores/mentionStore.ts
export const useMentionStore: UseBoundStore<StoreApi<{
  counts: Record<string, number>            // key `${origin}|${channelId}`, origin '' for home
  clear(origin: string, channelId: string): void
  totalForSpace(origin: string, spaceId: string): number
  total(): number
}>>
```
```text
Route: `GET /api/users/@me/mentions?before=<messageId>&limit=<1..50, default 25>` returns `MentionsResponse` for this instance only; the client pages each connected instance separately and merges by `createdAt`. Table `message_mentions (message_id, channel_id, space_id, user_id, created_at)`, primary key `(message_id, user_id)`, index `(user_id, created_at)`, migration `0016`. Rows are written for every user row on the instance, native or federated. P1.16 registers the `mentions` capability.
Unread counts: there is no server-side unread count and none is added. The Messages button's badge is the number of DM channels in `chatStore.unreadChannels`; the unread total on the chat header's back arrow and the settings sheet's buttons is `mentionStore.total()` plus that number. DM rows show a dot, not a count.
```

I5:
```ts
export interface ChatTarget { channelId: string; origin: string }
  | { kind: 'inbox'; tab?: 'mentions' | 'requests' }
  chat: ChatTarget | null; openChat(t: ChatTarget): void    // sets chat and pane 'chat'
  sheets: MobileSheet[]; openSheet(s: MobileSheet): void; closeSheet(): boolean; updateTopSheet(s: MobileSheet): void
ScreenHeader: { title: string; subtitle?: string; leading?: React.ReactNode; onBack?(): void; backBadge?: number; onTitlePress?(): void; right?: React.ReactNode }
UserBar:      { onOpenProfile(): void; onOpenStatus(): void; onOpenInbox(): void; inboxBadge: number; hidden: boolean }
```

**Interfaces produced.** None in the master plan's blocks. Plan-pinned names (one sentence each): `mobile/badges.ts` exports the hooks useDmUnreadCount(): number, useUnreadTotal(): number, useInboxBadge(): number, useSpaceMentionCount(origin: string, spaceId: string): number and useChannelMentionCount(origin: string, channelId: string): number, and every badge count in the mobile module reads from them. `utils/unreadTotals.ts` exports countDmUnread(unreadChannels: ReadonlySet<string>, dmChannels: readonly { id: string }[]): number and computeUnreadTotal(): number, the store-reading form of the I11 unread total for callers outside React and outside `mobile/`.

**Screens.**

| Screen | State | Reference |
|---|---|---|
| inbox-mentions | three mentions of alice posted by seed_admin over REST before capture (two in `#general`, one in `#random`), newest first | 4.3 Inbox bullet |
| inbox-mentions-empty | no mentions | 4.3 Inbox bullet |
| inbox-mentions-loading | mentions request held open | 4.3 Inbox bullet |
| inbox-mentions-error | mentions request stubbed 500, retry control | 4.3 Inbox bullet |
| inbox-requests | seed_carol with bob's pending request (I7), captured read-only | 4.3 Inbox bullet |
| inbox-requests-empty | seed_alice, no incoming request | 4.3 Inbox bullet |
| inbox-requests-loading | seed_carol, `GET /api/social/requests` held open: skeleton rows | 4.3 Inbox bullet |
| inbox-request-error | accept stubbed 500, row restored with an error line | 4.3 Inbox bullet |
| inbox-no-mentions-capability | `mentions` removed from capabilities: Requests only, no tab strip | 4.3 Inbox bullet |
| user-bar-badge | bell with the inbox count | 03-space-channels-userbar.png |
| rail-badges | Orbit Station with a red mention count, Messages button with the DM count | 03-space-channels-userbar.png |
| space-panel-badges | `#general` row with its mention badge | 03-space-channels-userbar.png |
| chat-back-badge | chat header back arrow with the unread total | 02-chat-dm.png |
| settings-close-badge | settings hub close button with the unread total | 07-settings-hub.png |

Own spec: `packages/web/e2e/screens/inbox.spec.ts`, each screen through `captureScreen(page, testInfo, 'inbox', <screen>)`. The badge captures use the same seed_admin mentions as `inbox-mentions`. In `finally` the spec deletes every message it posted and restores alice's read states for `#general` and `#random` (Conventions, shared seeded instance).

**Tests to add** (test-first).
- `mobile/sheets/inbox/mergeMentionPages.test.ts`: pages from two origins interleave by `createdAt`, and ties are ordered by origin and then message id. An item is released only when every origin that still `hasMore` has loaded past it, so a later page never inserts above a shown row. Cursors stay per origin, and the same message id on two origins stays two rows.
- `mobile/sheets/inbox/useMentionFeed.test.ts`: only home plus connected instances with the `mentions` capability are paged; each origin's request goes through `getApiForOrigin(origin).users.mentions` with its own `before`; a failing origin marks only itself errored and the others still render; refresh on reopen.
- `mobile/badges.test.ts` and `utils/unreadTotals.test.ts`: the DM count counts DM channels only; the unread total is `mentionStore.total()` plus the DM count; the inbox badge is `total()` plus incoming pending requests; the space and channel counts read `origin|channelId` keys; a remote origin's count does not leak into home.
- `mobile/sheets/InboxSheet.test.tsx`: tab switching and the `tab` field of the sheet; accept and decline call `updateFriendRequest` with the right id; a mention tap calls `useChatJumpStore.getState().request(channelId, messageId)`, then `closeSheet()`, then `openChat({ channelId, origin })`; the empty, loading and error states render localised text.
- `components/NotificationController.badge.test.tsx`: on the mobile layout the OS badge is the I11 unread total and follows mention and DM changes; on desktop it stays `unreadChannels.size`. The existing `NotificationController` tests pass unchanged.
- The tests of P1.11, P1.12 and P1.14 that asserted the interim badge values are updated to the new source.

**Docs to update.** `docs/systems/mobile-ui.md`: new section "Inbox and badges" (tabs, per-origin paging and the merge rule, the badge table and its single source, the OS badge on the mobile layout). `docs/systems/design-system.md` "Unread and attention indicators": the red mention count on rail and channel rows, the bell badge, the back and close badges, and the dot versus count rule for DMs. `docs/systems/client-federation.md`: a paragraph in "Origin-Aware Routing" on paging mentions per connected instance, with no shared cursor and no assumed shared user id. `docs/systems/social.md`: the inbox as a second surface for incoming requests.

**Acceptance criteria.**
- [ ] `pnpm typecheck`, `pnpm --filter @backspace/web test -- --maxWorkers=2` and `pnpm --filter @backspace/web build` pass. `pnpm --filter @backspace/web e2e e2e/screens/inbox.spec.ts` writes every screen above at the three widths plus de and ru on both projects.
- [ ] When seed_admin posts a message containing alice's `<@id>` in `#general`, alice's Orbit Station rail entry, the `#general` row, the bell and the chat back arrow each rise by one without a reload. Opening `#general` clears the channel and space badges when the ack echo arrives.
- [ ] Tapping a mention closes the inbox, opens the chat pane on that channel and brings that message into view with the highlight.
- [ ] As seed_carol, accepting a request the spec had seed_admin send removes the row and adds seed_admin to carol's friends; declining a second one removes it without a friendship. The spec removes that friendship in `finally`, and the seeded bob-to-carol request is still pending when the spec ends.
- [ ] With `mentions` absent from an instance's capabilities, that instance is never asked for mentions; with it absent everywhere, the Mentions tab is not rendered.
- [ ] No badge count is computed outside `badges.ts`: `grep -rnE "export function (useDmUnreadCount|useUnreadTotal|useInboxBadge|useSpaceMentionCount|useChannelMentionCount)" packages/web/src/mobile` lists only `badges.ts`, `grep -rln "mentionStore" packages/web/src/mobile | grep -v '\.test\.'` lists only `badges.ts` and files under `sheets/inbox/`, and `railBadges.ts` and `chat/useUnreadTotal.ts` no longer exist. Reads of `unreadChannels` for unread dots and bold rows (P1.11's `railModel.ts` and channel rows, P1.13's `dmRowModel.ts`) stay.

**Notes.**
- Incoming requests are classified as in `FriendsPage.tsx:151` (`status === 'pending'` and `user.id === fromId`), which holds on every origin. `MobileBottomNav.tsx:39` compares `fromId` with `authStore.user.id` and is wrong for requests stored on a connected instance; do not copy it. Accept and decline go through `socialStore.updateFriendRequest`, which already routes by `_instanceOrigin`. Call `loadRequests` when the sheet opens.
- The mentions client method is `api.users.mentions(params?: { before?: string; limit?: number })`, pinned by P1.16. Remote instances are paged through `getApiForOrigin(origin).users.mentions(...)` (`utils/crossStoreResolvers.ts:37`, re-exported by `spaceStore`), and connected origins come from `instanceStore.instances` with `status === 'connected'`.
- Capability gating uses P1.14's `getInstanceCapabilities` and `useInstanceCapability`; do not write a second cache. The web client keeps one push subscription, for the home instance only (P1.14), so badges, not pushes, are how remote mentions reach a PWA user.
- Opening a mention goes through P1.12's jump store: `useChatJumpStore.getState().request(channelId, message.id)`, then `closeSheet()`, then `openChat({ channelId, origin })`. `ChatPane` feeds the pending id to `useMessageFeed` as `jumpToMessageId`, which loads the window around the message (`chatStore.loadMessagesAround`), and clears it in `onJumpComplete`. The router, `ChatTarget` and the I5 fence do not change.
- Mention rows render the message through the shared `MarkdownRenderer` (spec 4.5), show the author, `space › #channel`, and the relative time from `i18n/formatters.ts`. Opening the chat acknowledges the channel; the P1.16 ack echo clears its count, and the row stays in the list.
- One derived view: the bell badge is `mentionStore.total()` plus incoming pending requests; the Messages button badge is the DM count; everything that I11 calls the unread total uses `useUnreadTotal`. P1.11's `railBadges.ts`, P1.12's `useUnreadTotal.ts` (which P1.14 also reads) and P1.9's `useInboxBadge.ts` were interim; this task deletes the first two, re-points every call site to `badges.ts`, and turns the third into a re-export.
- OS badge: P1.10 left the page's `updateBadgeCount` fed by `unreadChannels.size` in `NotificationController`. On the mobile layout (`uiStore.isMobile`) the effect now feeds `computeUnreadTotal()` and subscribes to the chat, space and mention stores, so the app icon matches the in-app badges; on desktop it keeps `unreadChannels.size`, so desktop behaviour is unchanged. The helper lives in `utils/` because desktop code never imports `mobile/`.
- Colours: counts use `accent-rose`/`bg-notification` (design-system "Unread and attention indicators"); amber stays reserved for updates and approvals. DMs write no mention rows (spec T1e); a DM badge comes only from its unread state.
- Fixtures: seed_bob is a Guest in Orbit Station and cannot post there, so seed_admin posts every mention. The accept and decline checks run on requests the spec creates from seed_admin to seed_carol after the `inbox-requests` capture, never on the seeded bob-to-carol request.
