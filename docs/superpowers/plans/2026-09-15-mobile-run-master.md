# Mobile App Run: Master Plan

> **For agentic workers:** This is the coordination plan for the whole run. Each phase has its own detailed plan (`2026-09-15-mobile-run-P<n>.md`) written in the superpowers:writing-plans format; P0 and P1 exist from the start, P2 to P4 are written by the first stage of their phase workflow from this document and the previous phase's report. Task implementers work from the detailed plan of their phase and from the interface blocks below. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce the Backspace mobile apps described in the spec, unattended, in five phases, with every task gated before merge.

**Architecture:** One fresh headless Claude Code process per phase runs one Workflow whose pipeline takes each task through implement, build gate, review panel, screen gate and merge. Tracks code against the interfaces pinned here before their neighbours exist. State lives on disk in the integration worktree.

**Tech Stack:** pnpm monorepo, TypeScript strict, Fastify, Drizzle, SQLite, React 18, Vite, Zustand, vitest, Playwright, Capacitor 8.5, Kotlin with LiveKit Android, Swift with LiveKit Swift, Maestro, Android emulator, iOS simulator.

**Spec:** `docs/superpowers/specs/2026-09-15-mobile-app-run-design.md`

## Global Constraints

- Local only: no `git push`, no PR, no GitHub comment, no deploy. `~/backspace-public` is never touched.
- Commit author `Jannis Braun <151788261+TheZwiss@users.noreply.github.com>`; conventional-commit subject; prose body; no session links, no co-author trailers, no em dashes.
- User-facing strings in `packages/web` go through i18next, namespace `mobile` for the rebuilt layout, with `en`, `de`, `ru` entries; native strings in `strings.xml` and `Localizable.strings` in the same three languages.
- `pnpm typecheck` at the repository root is the typecheck (it builds `@backspace/shared` and runs `check:i18n`).
- `pnpm dev` must start server and web without errors after every merge.
- TypeScript strict, no `any`, no placeholders, no TODO comments, complete implementations.
- Docs in `docs/systems/*.md` updated in the same task that changes the structure they describe.
- New dependencies: one-line justification, licence Apache-2.0, MIT, BSD or ISC only; a lockfile change regenerates `flatpak/node-sources.json` in the same task.
- Android and iOS versions are expectations, not pins: Capacitor 8.5 with the AGP, JDK and SDK levels its own `variables.gradle` template names (expected AGP 8.13, JDK 21, API 24 to 36). iOS 15 and later, Swift Package Manager. When the template and this line disagree, the template wins and the task result says so.
- Every emulator or simulator use goes through `scripts/mobile/with-device.sh`.
- Task worktrees run `pnpm install --offline`, online retry once, never a symlinked `node_modules`.

---

## Phase map

| Phase | Detailed plan | Tasks | Concurrency | Device-gated tasks |
|---|---|---|---|---|
| P0 | written now | P0.1 to P0.7 | 3 | P0.7 |
| P1 | written now | P1.1 to P1.14 | 3 | none (Playwright only) |
| P2 | written at phase start | P2.1 to P2.14 | 3 | P2.5, P2.6, P2.9, P2.10 |
| P3 | written at phase start | P3.1 to P3.7 | 3 | P3.2, P3.5, P3.6 |
| P4 | written at phase start | P4.1 to P4.8 | 3 | P4.3, P4.4 |

Concurrency is the number of task pipelines running at once. The Workflow runtime caps all concurrent agents at eight on this machine; reviewers and judges queue behind that cap, which is acceptable because they run no builds.

Dependency rule, expressed as levels so it is implementable with `pipeline()` and `parallel()`: every phase is an outer `pipeline()` over its dependency levels, each level a `parallel()` over that level's tasks (queued to the concurrency figure above), and every task in a level is merged before the next level starts. The level boundary is the barrier; nothing waits on a stage inside another task's pipeline. Device-gated tasks are placed last within their level.

| Phase | L0 | L1 | L2 |
|---|---|---|---|
| P0 | P0.1, P0.2, P0.3, P0.5 | P0.4, P0.6, P0.7 | |
| P1 | P1.1, P1.3, P1.4, P1.6, P1.9 | P1.2, P1.5, P1.7, P1.10, P1.11, P1.12, P1.13 | P1.8, P1.14 |

P2 to P4 levels are derived the same way by the phase's plan-writing stage from the "After" columns below.

---

## Interfaces pinned for the whole run

Implementers see only their own task. These blocks are how they learn the exact names their neighbours use. A task that needs to change one of these blocks changes this file in the same commit and says so in its result, and the phase report lists the change.

### I1. Message nonce (T1a)

```ts
// packages/shared/src/types.ts
export interface CreateMessageRequest { content: string; attachments?: string[]; replyToId?: string; nonce?: string }
export interface CreateDmMessageRequest { content?: string; attachments?: string[]; replyToId?: string; nonce?: string }
// Message and DmMessage payloads gain: nonce?: string
```

- Columns: `messages.client_nonce TEXT NULL`, `dm_messages.client_nonce TEXT NULL`; unique indexes `messages_user_nonce_idx (user_id, client_nonce)` and `dm_messages_user_nonce_idx (user_id, client_nonce)`. Migration generated with `pnpm --filter @backspace/server db:generate`; it is ordinal `0014` (the last one on `main` is `0013_lucky_mysterio.sql`). The push migration in I4 is `0015` and its task waits for this one.
- Server: on unique violation, select the existing row and reply `200` with it; first creation stays `201`. Attachment ids on a repeat that are not on the existing message are ignored.
- WebSocket `message_create` payload and the DM relay event carry `nonce`.
- Client: `chatStore.sendMessage` passes `pendingBubble.clientId` as `nonce`; reconciliation of incoming messages uses `nonce` first and falls back to the content hash only for messages without one.

### I2. Home origin (T1b)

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

On web and desktop `homeApiBase()` returns `'/api'` and `homeAssetUrl` returns its input unchanged, so no behaviour changes. In a shell the provider is installed by `platform/shell.ts` before the app mounts.

### I3. MediaPlane (T1c)

The interface is in spec section 3 T1c and is copied verbatim into `packages/web/src/media/MediaPlane.ts`. Additional names:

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
// packages/web/src/media/ShellMediaPlane.ts     export class ShellMediaPlane implements MediaPlane   (P3)
// packages/web/src/media/selectMediaPlane.ts    export function selectMediaPlane(): MediaPlane
// packages/web/src/media/tiles.ts               ParticipantInfo, UserTile, StreamTile, GridTile, deriveGridTiles, setStreamSubscription, setCameraSubscription moved here, same signatures as today
// packages/web/src/media/identity.ts            parseIdentity moved here, same signature as today
```

Naming rules that keep P1.4 and P1.5 compatible:

- `participantId` in every MediaPlane method and event is the LiveKit identity string (`participant.identity`), the same key `setStreamSubscription` and the deafen and viewer-detection protocols use today; `trackId` is the track sid. `dataReceived` therefore carries `fromIdentity`, and discrimination between the deafen and viewer-detection payloads stays by parsing, since neither uses a topic today.
- The `capabilities` flags `camera`, `screenShare`, `videoTiles` and `stats` describe what is reachable through `browser()`; the shell plane reports them `false`. Screen share keeps the existing API in `utils/screenShare.ts` (`publishScreenShare(room, stream)`, `stopScreenShare(room)`, `republishScreenShare`, `changeScreenShare` and the rest), called with `browser().room`. Camera selection and the local video track stay on the existing code paths in `useLiveKit.ts`, guarded by `capabilities.camera`.
- `hooks/useLiveKit.ts` keeps re-exporting `getActiveRoom`, `ParticipantInfo`, `UserTile`, `StreamTile`, `GridTile`, `deriveGridTiles`, `setStreamSubscription`, `setCameraSubscription` and `parseIdentity` from their new modules so `hooks/useTrackStats.ts`, `utils/voice.ts` and `components/voice/StreamTile.tsx` do not change in P1.5.

### I4. Push (T1d, T2, T4)

Routes:

| Method | Path | Body | Reply |
|---|---|---|---|
| GET | `/api/push/vapid-public-key` | none | `{ publicKey: string }` (base64url, uncompressed P-256 point) |
| POST | `/api/push/subscriptions` | `{ endpoint, keys: { p256dh, auth }, transport: 'webpush' \| 'unifiedpush' \| 'relay', deviceId, deviceLabel }` | `201 { id }` or `200 { id }` on upsert |
| DELETE | `/api/push/subscriptions` | `{ endpoint }` | `204` |

Table `push_subscriptions`: `id TEXT PK`, `user_id TEXT FK users`, `endpoint TEXT UNIQUE`, `p256dh TEXT`, `auth TEXT`, `transport TEXT`, `device_id TEXT`, `device_label TEXT`, `created_at INTEGER`, `last_used_at INTEGER NULL`, `failure_count INTEGER DEFAULT 0`.

`instance_settings` gains `vapid_public_key TEXT NULL`, `vapid_private_key TEXT NULL`, minted in `ensureDefaults`. Migration ordinal `0015`, generated after I1's `0014` has merged.

WebSocket auth message gains `deviceId?: string`. The server keeps a map `deviceId -> socket count` per user and pushes to subscriptions whose `device_id` has zero sockets.

Payload (plaintext before RFC 8291 encryption):

```ts
export type PushKey = 'push.dm' | 'push.mention' | 'push.call' | 'push.friendRequest'
export interface PushPayload {
  key: PushKey
  params: { author: string; channel?: string; space?: string; preview?: string }
  deepLink: { origin: string; spaceId?: string; channelId?: string; dmId?: string; userId?: string }
  ts: number
}
```

`deepLink.origin` is the origin of the instance that sent the push; the client maps it to the empty home sentinel when it equals `homeOrigin()`, and to the connected instance otherwise, so a push about a connected instance routes correctly.

The service worker's language: the client writes `{ language }` to the IndexedDB database `backspace-sw`, store `settings`, key `language`, on every language change and at subscribe time; the worker reads it on `push` and falls back to `en`.

`resolveIdentitySet` lives in `packages/server/src/utils/identitySet.ts`: `export function resolveIdentitySet(userId: string): string[]` (synchronous, better-sqlite3), returning the home id and every replicated id for that user.

Catalog keys in `packages/web/src/locales/<lang>/mobile.json` under `push`: `dm`, `mention`, `call`, `friendRequest`, each with `title` and `body` using `{{author}}`, `{{channel}}`, `{{space}}`, `{{preview}}`.

Client device id: `localStorage['backspace.deviceId']` on web, `getDeviceId()` from the shell bridge in a shell; a UUID minted once.

`InstanceInfoResponse` gains `capabilities?: string[]`. The server builds the list from a registry in `packages/server/src/utils/capabilities.ts` (`registerCapability(name)`, `listCapabilities()`); P1.1 registers `message-nonce`, P1.7 registers `web-push`, so no task advertises another task's work. Absent means unsupported.

### I5. Mobile router and primitives (T2)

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
export interface ActionItem { id: string; label: string; icon?: React.ReactNode; destructive?: boolean; disabled?: boolean; onPress(): void; 'aria-label'?: string }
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

The router owns browser history: one `pushState` per push and per sheet, one `popstate` listener, in `router/history.ts`. `uiStore` loses `mobileScreen`, `mobileStack`, `pushMobileScreen`, `popMobileScreen`, `setMobileTab` once the old layout is deleted (P2.12); until then both coexist and `AppLayout` renders `MobileApp`.

Primitives in `packages/web/src/mobile/components/`:

```ts
TabBar:       { tab: MobileTab; onChange(t: MobileTab): void; badges: Partial<Record<MobileTab, number>>; hidden: boolean }
ScreenHeader: { title: string; subtitle?: string; onBack(): void; right?: React.ReactNode }
ListRow:      { leading?: React.ReactNode; title: string; subtitle?: string; trailing?: React.ReactNode; onPress(): void; onLongPress?(): void; unread?: boolean; 'aria-label': string }
Sheet:        { open: boolean; onClose(): void; title?: string; children: React.ReactNode; height?: 'auto' | 'half' | 'full' }
Drawer:       { side: 'left' | 'right'; open: boolean; onOpenChange(o: boolean): void; children: React.ReactNode; width?: number }
```

Gestures in `packages/web/src/mobile/gestures/`: `useEdgeSwipe(side: 'left' | 'right', onTrigger: () => void): void`; `useDragToClose(options: DragToCloseOptions): DragToCloseResult`, the existing hook moved from `hooks/useDragToClose.ts` with its signature unchanged and its current callers (`InputPopover.MobileSheet`, `MobileVoiceJoinSheet`, `MobileFolderSheet`) updated to the new import path until they are replaced; `useSwipeToReply(ref: React.RefObject<HTMLElement>, onReply: () => void): { offset: number }`.

### I6. Shell bridge contract v1 (T3, T5, T6)

```ts
// packages/web/src/platform/shellContract.ts  (byte-identical copy at packages/mobile/src/contract.ts)
export interface ShellInsets { top: number; bottom: number; left: number; right: number }
export interface ShellPushSubscription { endpoint: string; keys: { p256dh: string; auth: string }; transport: 'unifiedpush' | 'relay' }
export interface ShellMediaBridge {
  connect(opts: { url: string; token: string; micEnabled: boolean; deafened: boolean; audioInputId?: string; processing: { noiseSuppression: boolean; echoCancellation: boolean; autoGainControl: boolean; rnnoise: boolean } }): Promise<void>
  disconnect(): Promise<void>
  setMicEnabled(on: boolean): Promise<void>
  setDeafened(on: boolean): Promise<void>
  setAudioInput(deviceId: string): Promise<void>
  setAudioOutput(deviceId: string): Promise<void>
  setInputVolume(level: number): Promise<void>
  setOutputVolume(level: number): Promise<void>
  setParticipantVolume(participantId: string, level: number): Promise<void>
  setProcessing(p: { noiseSuppression?: boolean; echoCancellation?: boolean; autoGainControl?: boolean; rnnoise?: boolean }): Promise<void>
  listAudioDevices(): Promise<{ inputs: { id: string; label: string; kind: 'audioinput' }[]; outputs: { id: string; label: string; kind: 'audiooutput' }[] }>
  sendData(payloadBase64: string, opts: { reliable: boolean; to?: string[] }): Promise<void>
  setVideoSubscription(participantId: string, trackId: string, on: boolean): Promise<void>
  attachVideo(participantId: string, trackId: string, rect: { x: number; y: number; width: number; height: number }): Promise<string>  // returns a view handle
  detachVideo(handle: string): Promise<void>
  onEvent(handler: (e: { name: string; data: unknown }) => void): () => void   // names mirror MediaPlaneEvents; payload bytes base64
}
export interface BackspaceShell {
  contractVersion: 1
  platform: 'android' | 'ios'
  appVersion: string
  getHomeOrigin(): Promise<string | null>
  setHomeOrigin(origin: string): Promise<void>
  clearHomeOrigin(): Promise<void>
  getDeviceId(): Promise<string>
  getLanguage(): Promise<string>   // BCP 47 tag of the device language, for the web client to follow if the user has not chosen one
  onLifecycle(cb: (state: 'foreground' | 'background') => void): () => void
  onDeepLink(cb: (url: string) => void): () => void
  onBackButton(cb: () => boolean): () => void
  getInsets(): Promise<ShellInsets>
  onKeyboard(cb: (height: number) => void): () => void
  share(payload: { title?: string; text?: string; url?: string }): Promise<void>
  openExternal(url: string): Promise<void>
  push: {
    register(instanceOrigin: string, vapidPublicKey: string): Promise<ShellPushSubscription | null>
    unregister(instanceOrigin: string): Promise<void>
    onNotificationOpened(cb: (deepLink: { origin: string; spaceId?: string; channelId?: string; dmId?: string; userId?: string }) => void): () => void
  }
  media: ShellMediaBridge
}
declare global { interface Window { backspaceShell?: BackspaceShell } }
```

`packages/web/src/platform/shell.ts` exports `getShell(): BackspaceShell | null` (returns the global only when `contractVersion === 1`) and `installShellProviders()` which sets the home origin provider, the device id source and the inset source when a shell is present. The web client never imports a Capacitor package.

### I7. Seed fixture (T0)

Users and passwords are fixed so flows can log in without parsing output; the seed also prints them.

| Username | Password | Role |
|---|---|---|
| `seed-admin` | `seed-admin-pass-2026` | instance admin, owner of both spaces |
| `seed-alice` | `seed-alice-pass-2026` | member of both spaces, friend of bob |
| `seed-bob` | `seed-bob-pass-2026` | member of space one, friend of alice, pending request to carol |
| `seed-carol` | `seed-carol-pass-2026` | member of space two only |

Role semantics for the seed: `Crew` may view and send everywhere; `Guest` may view everywhere and send nowhere, and a channel override on `#build-log` denies `Guest` view, so the channel is hidden from Guests. The seed task maps these to the bit names in `packages/shared/src/permissions.ts`.

Spaces: `Orbit Station` (categories `general`, `projects`, `voice`; text channels `#welcome`, `#general`, `#random`, `#build-log`; voice channels `Lounge`, `Focus Room`; roles `Crew` with send permission, `Guest` read-only with a channel override on `#build-log`) and `Kobold Guild` (channels `#tavern`, `#quests`; voice `Campfire`). Messages: about two hundred across the text channels with replies, reactions from every user, four image attachments from `packages/server/scripts/seed-assets/`, three link embeds inserted as rows. DMs: alice with bob, alice with admin; group DM `Weekend Plans` with alice, bob, admin. Friend requests: bob to carol pending.

Command: `pnpm --filter @backspace/server seed` with `DB_PATH` pointing at the target database. Refuses to run on a database with users.

### I8. Device lock and environment (T0)

```
scripts/mobile/env.sh            exports JAVA_HOME, ANDROID_HOME, PATH additions, LIVEKIT_* dev values
scripts/mobile/devices.env       AVD_NAME=backspace-pixel, IOS_UDID=<pinned>
scripts/mobile/with-device.sh    usage: with-device.sh android|ios <command...>; exit 75 on busy timeout
scripts/mobile/livekit-dev.sh    starts livekit-server --dev in the background, prints its pid file
scripts/mobile/boot-android.sh   boots the AVD headless with -no-window -gpu swiftshader_indirect, waits for sys.boot_completed
scripts/mobile/boot-ios.sh       boots IOS_UDID, waits for the springboard
```

Lock directory: `/tmp/backspace-device-<name>.lock/` containing `pid` and `started`. Reclaim when `kill -0 $pid` fails or `started` is older than twenty minutes; wait at most thirty minutes.

### I9. Phase process and reports

```
OVERSEER.md          handover for the next phase; must contain a line exactly `Phase: P<n>` or the launcher refuses
RUN.md               journal, appended only
HANDOFF.md           the current handoff checklist or "no handoff possible yet"
reports/P<n>.md      phase report, at most 300 lines
reports/P<n>.json    raw JSON result of the phase process, written by the launcher
scripts/mobile/run-phase.sh <n>   the only way a phase is launched (background, caffeinate, pid file, RUN.md stamp)
```

Fixed facts every handover repeats so a memoryless process needs nothing else: integration worktree `/Users/jbraun/backspace-mobile`, branch `feat/mobile-app`, base commit `64fdfe11` on `origin/main`; the ADR at `docs/decisions/0001-mobile-client-architecture.md` (copied onto this branch from `docs/mobile-client-adr`); detailed plans at `docs/superpowers/plans/2026-09-15-mobile-run-P<n>.md`, and for P2 to P4 the phase's first workflow stage writes that file in the superpowers:writing-plans format from this document, the spec and the previous report before any task starts; the Workflow run id and transcript directory of every workflow launched, recorded in `RUN.md` so a relaunch can pass `resumeFromRunId`.

Report sections in order: merged tasks (id, commit, one line), parked tasks (id, reason, what was tried, whether the next phase should retry), gate statistics (tasks, review rounds, screen scores), interface changes to this document, open findings from the completeness critic, environment state a later phase must not redo (AVD name and image, simulator UDID, Playwright browsers installed, seeded database path, LiveKit dev server pid file, tool versions), handoff status and any handoff results the overseer recorded in `RUN.md` since the last phase, usage (`total_cost_usd` and tokens from the JSON result).

Handoff results: Jannis writes the outcome into `HANDOFF.md` under the checklist. The overseer copies it into `RUN.md` and the next `OVERSEER.md` lists it as rework input for that phase's plan-writing stage.

Workflow result schema every phase returns:

```ts
{ tasks: { id: string; status: 'merged' | 'parked' | 'skipped'; commit?: string; rounds: number; screenScore?: number; notes: string }[]; interfaceChanges: string[]; critic: string[] }
```

---

## Phase workflow shape

Every phase workflow is the same pipeline over its task list, in dependency order, with `agent()` calls for each stage. Stage prompts carry the task's block from the detailed plan, the interface blocks it names, and the gate text from spec section 5.

1. **Implement** (worktree isolation): follow the task's steps test-first; commit on the task branch; return `{ branch, filesTouched, testsAdded, docsTouched, notes }`.
2. **Build gate** (same worktree, separate agent): run `pnpm typecheck`, the touched packages' tests with `--maxWorkers=2`, `pnpm --filter @backspace/web build` if web was touched; return `{ pass, failures }`. On fail, one implement round with the failures, then re-gate; two fails park.
3. **Review panel** (three agents in parallel, each with a lens, each told to refute; a finding survives with two confirmations): return `{ findings: { file, line, claim, severity }[] }`. Surviving findings go back to implement, at most two rounds.
4. **Screen gate** (only for tasks with a screen; three judge agents read PNGs): the task's Playwright screenshot spec is run in the worktree, and from P2 the Maestro flow under the device lock; return `{ median, scores }`. Below threshold goes back to implement, at most two rounds.
5. **Merge** (single merge agent, serialised by the merge lock): fetch the task branch into `~/backspace-mobile`, rebase onto `feat/mobile-app`, run `pnpm typecheck`, the vitest suites of the packages the task touched with `--maxWorkers=2`, and `scripts/mobile/dev-smoke.sh` when it exists, squash into one commit with the task's subject, delete the task branch, append to `RUN.md`; return `{ commit }`. A conflict goes to a fix-up agent with both diffs, once; a second conflict parks the task and releases the lock. The merge lock is `/tmp/backspace-merge.lock/` holding `pid` and `started`, released by a `trap ... EXIT`, reclaimed by the next waiter when the pid is dead or `started` is older than twenty minutes, with the reclaim logged to `RUN.md`. A gate script that does not exist yet (`scripts/mobile/dev-smoke.sh` before P0.5, the `e2e` script before P0.4) is skipped and the skip is logged, which is how P0 bootstraps them.
6. **Level gate** after every level's merges and again at phase end: `pnpm -r test`, `pnpm --filter @backspace/web build`, `pnpm --filter @backspace/web e2e` on both projects. A failure here goes to a fix-up agent against the integration branch and blocks the next level until green.
7. **Completeness critic** at the end of the phase with all results.

Implementation note for the phase process: the Workflow tool's per-agent worktree isolation creates the worktree; the implement prompt's first step is `pnpm install --offline || pnpm install`.

---

## P0 tasks (detailed plan: `2026-09-15-mobile-run-P0.md`)

| Id | Task | Files | After | Gate |
|---|---|---|---|---|
| P0.1 | Toolchain: Temurin 21, Android command-line tools, platform tools, SDK components from the Capacitor 8.5 template, AVD, Maestro, livekit; `scripts/mobile/env.sh`, `devices.env`, `boot-android.sh`, `boot-ios.sh`, `livekit-dev.sh`; `caffeinate` | `scripts/mobile/*` | none | `emulator -list-avds` shows the AVD, `xcrun simctl list` shows the pinned UDID booted, `maestro --version`, `livekit-server --version` |
| P0.2 | Device lock `with-device.sh` with PID and age reclaim, busy exit 75; shell test `scripts/mobile/with-device.test.sh` | `scripts/mobile/with-device.sh`, test | none | test passes: two concurrent holders serialise, a dead-PID lock is reclaimed, a live lock times out with 75 |
| P0.3 | Seed script and assets per I7; vitest `packages/server/scripts/seed-dev.test.ts` seeds a temp DB and asserts counts and the refusal on a populated DB | `packages/server/scripts/seed-dev.ts`, `seed-assets/`, `package.json` script | none | test passes; `pnpm typecheck` |
| P0.4 | Playwright: add `@playwright/test` (dependency warming, lockfile, `node-sources.json`), `playwright.config.ts` with `mobile-android` and `mobile-ios`, fixture `e2e/fixtures/instance.ts` booting a seeded server that serves the built bundle, `e2e/smoke.spec.ts` logging in as alice on both projects, `pnpm --filter @backspace/web e2e`; the dead `e2e:identity-deletion` script is removed | `packages/web/playwright.config.ts`, `packages/web/e2e/**`, `packages/web/package.json`, lockfile, `flatpak/node-sources.json` | P0.3 | smoke passes on both projects |
| P0.5 | Dev smoke `scripts/mobile/dev-smoke.sh`: starts `pnpm dev`, waits for `/api/health` on 3005 and `index.html` on 5173, exits clean; documented in `docs/systems/deployment.md` | `scripts/mobile/dev-smoke.sh` | none | runs green on the integration branch |
| P0.6 | LiveKit dev check: a Node script `scripts/mobile/livekit-check.mjs` that mints a token with `livekit-server-sdk` against the dev keys, connects with `livekit-client` in Node (or verifies the `/rtc/validate` endpoint) and exits 0; the env block in `docs/systems/voice.md` | `scripts/mobile/livekit-check.mjs`, `docs/systems/voice.md` | P0.1 | exits 0 |
| P0.7 | Emulator smoke: a throwaway Capacitor hello app in the scratchpad (not committed), installed on the AVD and the simulator through the lock, one Maestro flow per platform with `takeScreenshot`, a PNG header check; writes `reports/P0-smoke/` | scratchpad, `reports/` | P0.1, P0.2 | two readable PNGs |

`RUN.md`, `HANDOFF.md`, `OVERSEER.md` and `reports/` already exist in the integration worktree and are listed in the repository's `info/exclude`; P0 does not create them.

---

## P1 tasks (detailed plan: `2026-09-15-mobile-run-P1.md`)

| Id | Task | Interfaces | After | Gate |
|---|---|---|---|---|
| P1.1 | Nonce, server and shared: types, migration `0014`, both message routes, WS payload, DM relay event, the capability registry with `message-nonce` registered, `api.md`, `database.md`, `websocket.md`, `dm-system.md`, `federation.md` | I1, I4 (registry only) | none | build, review |
| P1.2 | Nonce, client: `chatStore.sendMessage` sends the pending bubble's `clientId`, reconciliation by nonce with content-hash fallback | I1 | P1.1 | build, review |
| P1.3 | Home origin module and sweep, `client-federation.md` | I2 | none | build, review |
| P1.4 | MediaPlane interface, `BrowserMediaPlane`, `selectMediaPlane`, tests with a mocked Room; no consumer yet | I3 | none | build, review |
| P1.5 | `useLiveKit` onto the plane: `tiles.ts`, `identity.ts`, hook keeps state wiring, `useTrackStats` through `browser()`, `voice.md` | I3 | P1.4 | build, review |
| P1.6 | Push crypto: `vapid.ts`, `encrypt.ts` with the RFC 8291 vector, `sender.ts` with a fake endpoint | I4 | none | build, review |
| P1.7 | Push storage and routes: migration `0015`, `ensureDefaults` keys, three routes, `deviceId` on WS auth and the presence map, the capability registry with `web-push` registered, `api.md`, `database.md`, `websocket.md` | I4 | P1.1, P1.6 | build, review |
| P1.8 | Push triggers: `resolveIdentitySet`, DM, mention, call, friend request hooks into the existing handlers, `push.md` (new) | I4 | P1.7 | build, review |
| P1.9 | Mobile module skeleton: router with history, primitives, gestures, `MobileApp` with the four tabs and empty-state screens, `AppLayout` renders it, `mobile` catalog entries, `rubric.md`, Playwright screenshot spec `e2e/screens.spec.ts` capturing every named screen at 360, 390, 430 on both projects into `e2e/screenshots/` | I5 | none | build, review, screen (layout subset) |
| P1.10 | Service worker conversion: `injectManifest`, `sw.ts` with precache, `push` rendering `PushPayload` from the bundled `mobile` catalog, `notificationclick`, badge; `SwUpdatePrompt` Playwright test | I4 | P1.9 | build, review |
| P1.11 | Spaces screen: rail, folders, channel list, categories, voice rows, left drawer from chat, action sheets | I5 | P1.9 | build, review, screen |
| P1.12 | Chat screen: header, right members drawer, composer bubble hosting `MessageInput`, swipe to reply, message action sheet with reaction row, jump pill, typing indicator | I5 | P1.9 | build, review, screen |
| P1.13 | Messages and Friends screens: DM list with online row and new-message sheet, friends page as four tabs | I5 | P1.9 | build, review, screen |
| P1.14 | You screen with push opt-in (VAPID fetch, `pushManager.subscribe`, register, capability gating, device id) and the desktop notification panel opt-in; PWA closes sockets thirty seconds after hidden in standalone mode | I4, I5 | P1.7, P1.9, P1.10 | build, review, screen |

---

## P2 tasks (detailed plan written at phase start)

| Id | Task | Interfaces | After |
|---|---|---|---|
| P2.1 | Dependency warming: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `packages/mobile/package.json`, lockfile, `node-sources.json` | | none |
| P2.2 | `packages/mobile` project: `capacitor.config.ts` (debug `androidScheme: 'http'`), build script copying the web bundle, `gradlew assembleDebug` green, `network_security_config` for debug | I6 | P2.1 |
| P2.3 | Bridge plugin Kotlin plus JS shim installing `window.backspaceShell`; `shellContract.ts`, `contract.ts`, byte-identity test; `platform/shell.ts` with `installShellProviders()` | I6, I2 | P2.2 |
| P2.4 | Instance picker screen, capability check, switch-home flow on the You screen | I5, I6, I4 | P2.3, P1.14 |
| P2.5 | Lifecycle sockets, back button through `handleBack`, deep links, keyboard and insets from the bridge, share and open-external; first Maestro flows (first run, pick, login, spaces, chat, DM, back at every depth, deep link, keyboard, rotation) | I5, I6 | P2.4, P1.11, P1.12, P1.13 |
| P2.6 | CSP generation from the server policy builder (`buildCspHeaderValue` in `packages/server/src/utils/csp.ts`) into the shell `index.html`, debug additions, violation-reporter test on the emulator; top-level navigation restricted to the bundled app with every other URL opened in the system browser, the analogue of the desktop `will-navigate` policy in `docs/systems/desktop-security.md`, with a Maestro flow that taps an external link | | P2.5 |
| P2.7 | Accessibility-name sweep of every interactive mobile element; rubric criterion check | I5 | P1.11, P1.12, P1.13, P1.14 |
| P2.8 | Voice screens: join sheet, mini bar, full-screen voice, DM call ringing screen | I5, I3 | P1.5, P1.9 |
| P2.9 | Settings drill-down component replacing the three `mobileView` machines; settings hub and every panel; instance admin panel and sections | I5 | P1.9 |
| P2.10 | Remaining screens: members, group DM info, folder sheet, explore, join, invite, profile, connected instances; `ContextMenuRenderer` mobile path replaced by the action sheet; `Modal` sheet and fullscreen routed through `Sheet` | I5 | P2.9 |
| P2.11 | Mobile CI workflow file `.github/workflows/mobile.yml` (debug APK on PRs), left unpushed; `mobile-shell.md` (new) | | P2.6 |
| P2.12 | Delete the old layout (the sixteen `Mobile*.tsx` files, `MobileVoiceJoinSheet.tsx`, `MobileGroupDmInfo.test.tsx`, `MobileVoiceFullScreen.test.tsx`, `useSwipeGesture.ts`, `useMobileRouteSync.ts`) and the `uiStore` mobile fields; rewrite `mobile-ui.md`; `design-system.md` primitives section | I5 | P2.8, P2.9, P2.10 |
| P2.13 | Completeness critic over T1 and T2 | | all above |
| P2.14 | Rework tasks the critic and the judges produced, if any | | P2.13 |

## P3 tasks

| Id | Task | Interfaces | After |
|---|---|---|---|
| P3.1 | UnifiedPush dependency warming and connector wiring, key generation, `push.register` returning a subscription, `strings.xml` in three languages; the You screen's shell-only copy (what a distributor is, link to ntfy) in the `mobile` catalog, shown when `getShell()` is present and `register` returned `null` | I6, I4, I5 | none |
| P3.2 | Push receipt: decrypt against the RFC 8291 vector, render from `strings.xml`, notification channel, tap to deep link; emulator flow with ntfy's distributor APK if installable, otherwise a local test distributor | I6 | P3.1 |
| P3.3 | `push.md` relay interface section and the `PUSH_RELAY_URL` guarded branch | I4 | P3.1 |
| P3.4 | LiveKit Android dependency, `ShellMediaPlane` adapter in web, Kotlin plane implementing every `ShellMediaBridge` method and event | I3, I6 | none |
| P3.5 | Foreground service with API-level branch, audio routing and focus, emulator verification script with a Node publisher | I6 | P3.4 |
| P3.6 | End-to-end voice flow on the emulator through the web UI (join sheet to connected, mute, background five minutes) | | P3.5, P2.8 |
| P3.7 | `HANDOFF.md` for H1 and H2 with exact commands; T2 rework from P2 | | P3.2, P3.6 |

## P4 tasks

| Id | Task | Interfaces | After |
|---|---|---|---|
| P4.1 | `cap add ios --packagemanager SPM`, LiveKit Swift via SPM, background modes, ATS debug exception, Swift bridge plugin, `Localizable.strings`, `push.register` returns `null`; the You screen's iOS copy explaining why push is unavailable in the app, in the `mobile` catalog | I6, I5 | none |
| P4.2 | `SwiftMediaPlane` | I6 | P4.1 |
| P4.3 | Simulator build and `flows/ios/` mirroring Android; CSP violation test on the simulator | | P4.1 |
| P4.4 | Device build recipe with a free Apple ID; `HANDOFF.md` H3 | | P4.2, P4.3 |
| P4.5 | Full verification: `pnpm build`, `pnpm typecheck`, `pnpm -r test`, e2e, both flow suites, dev smoke, and a fresh bare-clone build, which is the one step that installs online | | P4.3 |
| P4.6 | Documentation pass per spec T7, `README.md`, `CLAUDE.md` | | P4.5 |
| P4.7 | Final completeness pass and rework | | P4.6 |
| P4.8 | `RUN.md` summary and `reports/P4.md` | | P4.7 |

---

## Self-review against the spec

- Spec T0 to T7: every bullet maps to a task above (T0 to P0.1 to P0.7 and P0.4's dependency warming; T1a to P1.1 and P1.2; T1b to P1.3; T1c to P1.4 and P1.5; T1d to P1.6 to P1.8 and P1.14's PWA socket rule; T2 to P1.9 to P1.14, P2.7 to P2.10, P2.12; T3 to P2.1 to P2.6, P2.11; T4 to P3.1 to P3.3; T5 to P3.4 to P3.6; T6 to P4.1 to P4.4; T7 to P4.5 to P4.8).
- Spec section 4.4 rubric subsets: layout subset from P1.9 on, device subset from P2.5 on.
- Spec section 5 gates: the phase workflow shape implements all four plus the critic.
- Spec section 6.4: I9 and `run-phase.sh`.
- Spec section 7: HANDOFF tasks P3.7 and P4.4.
- Spec section 9 fallbacks: carried into the phase prompts verbatim by the phase process.
