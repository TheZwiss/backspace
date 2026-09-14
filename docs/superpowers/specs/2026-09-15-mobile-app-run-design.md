# Mobile app run: design

| | |
|---|---|
| Date | 2026-09-15 |
| Decision record | `docs/decisions/0001-mobile-client-architecture.md` (draft PR #125), which this design implements and does not reopen |
| Integration branch | `feat/mobile-app`, local only, worktree `~/backspace-mobile` |
| Finish line | The Android app on Jannis's phone with the rebuilt mobile UX, the four protocol prerequisites, push over UnifiedPush and native voice that survives a locked screen. iOS as a simulator build plus a sideload attempt of the same code. |

## 1. Summary

A three-day unattended run produces the Backspace mobile apps from the
architecture decision record: Capacitor shells hosting the bundled web client,
a native LiveKit media plane in the shells, Web Push as the only push wire
format. Before any shell exists, the mobile layout inside the web package is
rebuilt from scratch, because the current layout is judged unfit as a
foundation. The run is a sequence of deterministic workflows, one per phase,
driven by a standing coordinator session. Every task is built test-first in
its own worktree, reviewed by an adversarial panel and, where it has a screen,
judged from emulator screenshots against a written rubric before it is merged
into the integration branch. Nothing is pushed. Jannis is needed for three
device handoffs and nothing else.

## 2. Inputs and constraints

Fixed by the decision record: D1 to D13. Where this document refines a
decision it says so in place. It never contradicts one.

Fixed by Jannis on 2026-09-15:

- The ADR stands. One UI codebase; the rework happens inside `packages/web`.
- Available hardware: one Android phone, one iPhone. No paid Apple or Google
  developer account. A free Apple ID can sideload a build for seven days.
- Finish line: Android full stack (ADR steps 1 to 7). iOS simulator build and
  sideload attempt. Video tiles, screen share in the shells, CallKit and
  ConnectionService, store signing, Play and App Store, F-Droid stay out.
- UX bar: Discord mobile ergonomics rendered in the Aether Drift language.
  Deep dark space, crisp stars, calm motion, no forced 3D, no gloss or rims.
- Checkpoints: the spec and the plan now; afterwards only device handoffs.
  Everything else the coordinator decides and logs.

Standing rules that apply to every agent in the run:

- Local only. No `git push`, no PR, no comment on GitHub, no deploy to a live
  instance. The current checkout at `~/backspace-public` on
  `feat/telemetry-reask` is not touched.
- Commits are authored as `Jannis Braun <151788261+TheZwiss@users.noreply.github.com>`,
  conventional-commit subjects, plain prose bodies, no session links, no
  co-author trailers, no em dashes, no buzzword register.
- Every user-facing string goes through i18next with `en`, `de` and `ru`
  catalog entries; `pnpm check-i18n` passes at every merge.
- TypeScript strict, no `any`, no placeholders, no TODO comments. Full
  implementations only.
- `docs/systems/*.md` are updated in the same task that changes the structure
  they describe.
- New dependencies need a one-line justification in the task result and must
  be Apache-2.0, MIT, BSD or ISC. MPL and LGPL are rejected (this is why the
  push sender is written on Node `crypto` and why the UnifiedPush embedded
  FCM distributor is not used).

## 3. Tracks

Tracks are units of parallelism. Each has a contract that the others code
against before it is finished, so a track never waits for another's
implementation, only for its interface.

### T0 Tooling

Produces the environment every later track assumes. All installs are user
level, no sudo.

- `brew install --cask temurin@17 android-commandlinetools android-platform-tools`;
  `sdkmanager` accepts licences and installs `platforms;android-36`,
  `build-tools;36.0.0`, `platform-tools`, `emulator`,
  `system-images;android-36;google_apis;arm64-v8a`. One AVD `backspace-pixel`
  (Pixel 7 profile). `JAVA_HOME` for Gradle points at Temurin 17; Java 25 on
  the path is left alone.
- `brew install maestro livekit`. Maestro drives the Android emulator and the
  iOS simulator; `livekit-server --dev` gives voice a local media server
  without Docker (keys `devkey`/`secret`, the documented dev defaults).
- iOS: Xcode is present with iPhone 16 simulators. One simulator is booted
  and pinned by UDID in `scripts/mobile/devices.env`.
- Device lock: `scripts/mobile/with-device.sh <android|ios> <command>`
  serialises every emulator use across agents with a `mkdir` lock and a
  timeout, so screenshots are never taken from a device another task is
  installing on. Every Maestro or `simctl` invocation in the run goes through it.
- Playwright: `@playwright/test` as a `packages/web` devDependency,
  `packages/web/playwright.config.ts` with projects `mobile-android` (Pixel 7
  descriptor, Chromium) and `mobile-ios` (iPhone 15 descriptor, WebKit),
  browsers installed with `playwright install chromium webkit`. The dead
  `e2e:identity-deletion` script is replaced by a real `e2e` script.
- Fixture instance: `packages/web/e2e/fixtures/instance.ts` boots one server
  on an ephemeral port with an isolated SQLite file, using the child-process
  pattern of `packages/server/test/helpers/twoInstanceHarness.ts`, and seeds
  it. It also serves the built web bundle from the server so the fixture is
  the real production shape.
- Seed: `packages/server/scripts/seed-dev.ts`, runnable against any empty
  database (`pnpm --filter @backspace/server seed`). Creates an admin and
  three users, two spaces with categories, text and voice channels, roles
  with overrides, about two hundred messages with replies, reactions,
  attachments and link embeds, two one-on-one DMs, one group DM, pending
  friend requests. Passwords are printed once. This is what every screenshot
  in the run shows and what the phone handoffs sign into.
- Verification: a smoke flow that boots both emulators, installs a stock
  Capacitor hello app, takes a screenshot on each and confirms the file is a
  readable PNG. The run does not proceed past T0 until this passes.

### T1 Protocol

Four independent tasks in `packages/shared`, `packages/server` and
`packages/web`. Each ships value to web and desktop on its own.

**T1a Message nonce (D7).** `CreateMessageRequest` and
`CreateDmMessageRequest` gain `nonce?: string` (UUID, at most 64 characters).
Both message tables gain a nullable `client_nonce` column with a unique index
on `(author_id, client_nonce)`; a repeat inside the unique index returns the
existing message with status 200 instead of creating another. The message
payload on REST and on the `message_create` WebSocket event carries `nonce`.
The DM relay event carries it so a replica stores it too. On the client,
`chatStore.sendMessage` sends `PendingBubble.clientId` as the nonce and the
content-hash reconciliation at `chatStore.ts:442` and `:479` is replaced by
nonce matching. Tests: unique-index retry returns the same id; broadcast
carries the nonce; the pending store reconciles by nonce with identical
content sent twice.

**T1b Home origin module (D2).** `packages/web/src/platform/homeOrigin.ts`
exports `homeOrigin(): string`, `homeHost(): string`, `homeApiBase(): string`,
`homeWsUrl(): string` and `setHomeOriginProvider(p)`. The default provider
reads `window.location`. Every site listed in the audit (`utils/identity.ts`,
`stores/instanceStore.ts`, `hooks/useWebSocket.ts`, `api/client.ts`,
`utils/inviteParser.ts`, `utils/tusUrl.ts`, the remaining files that touch
`window.location` for the home instance) resolves through it. The empty-origin
sentinel stays. Redirects that navigate the page (`window.location.href =
'/login'`) stay as navigation and are not part of this. A test boots the
client with a provider returning `https://example.test` and asserts that the
API base, the WebSocket URL, identity resolution and asset URLs all use it.

**T1c MediaPlane (D4, first half).** `packages/web/src/media/MediaPlane.ts`
defines the interface:

```ts
interface MediaPlane {
  readonly capabilities: { camera: boolean; screenShare: boolean; videoTiles: boolean; outputSelection: boolean };
  connect(opts: { url: string; token: string; micEnabled: boolean; audioInputId?: string }): Promise<void>;
  disconnect(): Promise<void>;
  setMicEnabled(on: boolean): Promise<void>;
  setDeafened(on: boolean): Promise<void>;
  setCameraEnabled(on: boolean): Promise<void>;
  setAudioInput(deviceId: string): Promise<void>;
  setAudioOutput(deviceId: string): Promise<void>;
  listAudioDevices(): Promise<{ inputs: MediaDeviceSummary[]; outputs: MediaDeviceSummary[] }>;
  setVideoSubscription(participantId: string, trackId: string, on: boolean): Promise<void>;
  on<E extends keyof MediaPlaneEvents>(event: E, handler: MediaPlaneEvents[E]): () => void;
}
```

Events: `connectionState`, `participantJoined`, `participantLeft`,
`trackPublished`, `trackUnpublished`, `activeSpeakers`, `connectionQuality`,
`audioDevicesChanged`, `error`. `BrowserMediaPlane` wraps `livekit-client`
and is what web, desktop and the PWA use; screen share and video stay on it
through the same interface. `hooks/useLiveKit.ts` (1031 lines) is split: the
room lifecycle moves into the plane, tile derivation into
`media/tiles.ts`, identity parsing into `media/identity.ts`, and the hook keeps
state wiring. `selectMediaPlane()` returns the shell plane when
`window.backspaceShell?.media` exists, the browser plane otherwise. Existing
voice tests must pass unchanged; new tests cover the browser plane with a
mocked `Room` and the selector.

**T1d Web Push, server side (D6).** `packages/server/src/push/`:

- `vapid.ts`: ES256 key pair minted in `ensureDefaults` and stored in two new
  `instance_settings` columns, `vapid_public_key` and `vapid_private_key`.
  `GET /api/push/vapid-public-key` returns the public key.
- `encrypt.ts`: RFC 8291 `aes128gcm` on Node `crypto`, tested against the
  RFC 8291 appendix A vector.
- `sender.ts`: RFC 8030 POST with `TTL`, `Urgency`, `Topic` and RFC 8292
  `Authorization: vapid`. A 404 or 410 deletes the subscription. Any other
  failure increments `failure_count`; five consecutive failures delete it. A
  success resets the count and stamps `last_used_at`.
- `push_subscriptions` table exactly as D6 lists it. `POST
  /api/push/subscriptions` upserts by endpoint for the authenticated user;
  `DELETE /api/push/subscriptions` with an endpoint in the body removes it.
- `triggers.ts`: DM message, `<@id>` mention where the id is any id in the
  recipient's identity set (home id plus replicated ids, the same rule as
  `utils/notificationFilters.ts`), incoming DM call, friend request. A push is
  sent only to users with no open WebSocket session on this instance, which
  is exactly "app not in the foreground" because the shell closes its
  sockets in the background (D5). The plaintext payload is
  `{ type, title, body, author, deepLink: { spaceId?, channelId?, dmId?, userId? }, ts }`
  and is encrypted before it leaves the instance.
- `GET /api/instance/info` gains `capabilities: string[]`, initially
  `['message-nonce', 'web-push']`. This refines D13: the shell gates on
  capabilities rather than on a version number, so no version dance is needed
  on the integration branch and a fork that backports a capability is not
  refused. The version floor constant from D13 still exists in the shell for
  the docs and the error message.

### T2 UX rebuild

A new mobile client inside `packages/web`, replacing the sixteen `Mobile*.tsx`
files, `MobileVoiceJoinSheet.tsx` and the three copies of the settings
drill-down state machine. Section 4 is the design. The old files are deleted
in the last T2 task, after the new layout carries every screen the old one
had. The PWA half of Web Push belongs to this track: the service worker
strategy moves from `generateSW` to `injectManifest` with
`packages/web/src/sw.ts` carrying the precache manifest, a `push` handler
that shows the decrypted notification, a `notificationclick` handler that
focuses or opens the deep link, and the badge count through
`navigator.setAppBadge` where available. The opt-in lives on the You screen
and in the desktop notification settings panel; the subscription is created
with the instance's VAPID key and registered through the T1d routes.

### T3 Android shell

`packages/mobile`, a Capacitor 8.5 project whose `webDir` is the build output
of `packages/web`. Android API 24 to 36. Contents:

- The bridge as a Capacitor plugin `BackspaceShell` (Kotlin, later Swift)
  plus a JavaScript shim loaded before the app bundle that installs
  `window.backspaceShell`. The web client never imports Capacitor packages
  (D3). The contract is `packages/web/src/platform/shellContract.ts`,
  mirrored as `packages/mobile/src/contract.ts`, and a test asserts the two
  files are byte-identical.
- Bridge surface v1: `contractVersion`, `platform`, `appVersion`,
  `getHomeOrigin`, `setHomeOrigin`, `clearHomeOrigin`, `onLifecycle`
  (`foreground`/`background`), `onDeepLink`, `onBackButton` (handler returns
  whether it consumed the press; unconsumed presses at the root minimise the
  app), `getInsets`, `onKeyboard(height)`, `share`, `openExternal`, `push`
  (`register(instanceOrigin, vapidPublicKey)` returning a Web Push
  subscription JSON or `null`, `unregister(instanceOrigin)`,
  `onNotificationOpened`), and `media` mirroring `MediaPlane`.
- Instance picker: a web screen shown when the shell reports no home origin.
  It takes a hostname, fetches `/api/instance/info`, checks `capabilities`
  for `message-nonce` and `web-push`, shows the instance name and
  registration state, and hands off to the existing login and register
  screens. A wrong or old instance produces a specific message with the
  minimum version. The picker is also reachable from the You screen to switch
  home instance, which clears sessions.
- Lifecycle: on `background` the client closes every instance WebSocket; on
  `foreground` it reconnects and takes the fresh `ready` (D5).
- Back button drives the mobile router: pop a screen, close a sheet, switch
  to the Spaces tab, then minimise.
- Deep links: `backspace://` registered in the manifest and delivered through
  `onDeepLink`; pasted `https://instance/join/code` links open the join flow
  inside the app.
- Security: `index.html` in the shell carries its own Content Security Policy
  (`default-src 'self'`, `connect-src https: wss:`, `img-src https: data: blob:`,
  `media-src https: blob:`; debug builds add `http: ws:` to `connect-src`,
  `img-src` and `media-src` so the emulator and a LAN instance work).
  Top-level navigation is restricted to the bundled app; every other URL goes
  to the system browser. Debug builds allow cleartext to private ranges
  through a `network_security_config` that release builds do not include.
  Session tokens stay in WebView storage (D12).
- Build: `pnpm --filter @backspace/mobile build` runs the web build, copies it,
  `cap sync android`, `gradlew assembleDebug`. A `.github/workflows/mobile.yml`
  that builds the debug APK on pull requests is written and left unpushed.
- Verification: Maestro flows under `packages/mobile/flows/android/` cover
  first run, instance pick, login, spaces, chat send and receive (receive
  through a second seeded user posting over REST), DM, back button at every
  depth, deep link, keyboard over the composer, rotation. Screenshots from
  each flow go to the judge panel.

### T4 Push on Android

- UnifiedPush through the `org.unifiedpush.android:connector` library
  (Apache-2.0). The shell registers one UnifiedPush instance per home or
  connected Backspace instance, generates the Web Push key pair for it, and
  returns the distributor endpoint plus keys as a subscription JSON through
  `push.register`. If no distributor is installed the shell returns `null`
  and the You screen explains what a distributor is and links to ntfy.
- Received messages are the encrypted Web Push body; the shell decrypts with
  the registration's keys and posts a notification with the payload's title
  and body, tapping which delivers the deep link through
  `onNotificationOpened`.
- The relay: `packages/push-relay`, a Fastify service in the monorepo for the
  run, to be split into its own repository afterwards. Endpoints:
  `POST /register` (app-signed device registration returning a per-device
  RFC 8030 endpoint), `POST /push/:deviceId` (validates the VAPID signature
  against the keys registered for the device, forwards the opaque body as an
  FCM data message or an APNs background push), `DELETE /register/:deviceId`.
  Stateless beyond a key-value map of device to vendor token that the
  deployment may back with Redis or SQLite; the run uses SQLite. The FCM and
  APNs vendor clients are implemented against fakes and stay unverified on
  real vendors, which is listed in section 8. The store-build path in the
  Android shell targets the relay only when the build is configured with a
  relay URL; the debug build on Jannis's phone uses UnifiedPush.

### T5 Native media plane on Android

- `io.livekit:livekit-android` behind the bridge's `media` surface. Every
  `MediaPlane` method maps to one plugin call; every event is emitted with
  `notifyListeners`. `ShellMediaPlane` in the web package is the adapter.
- A foreground service with `foregroundServiceType="microphone"` (and
  `mediaPlayback`) starts on `connect` and stops on `disconnect`, with a
  persistent notification showing the channel name and a leave action.
- Audio: `AudioManager` in communication mode, earpiece, speaker and
  Bluetooth routing exposed through `listAudioDevices` and `setAudioOutput`,
  audio-focus handling that mutes the mic on focus loss and reports it as an
  event.
- Verification on the emulator: connect to the local `livekit-server --dev`
  with a token from the seeded instance, publish the virtual microphone,
  receive a second participant published by a Node script using
  `livekit-server-sdk`, mute and unmute, background the app and confirm the
  service and connection survive for five minutes. The locked-screen test on
  the real phone is handoff H1.

### T6 iOS

- `npx cap add ios --packagemanager SPM`, LiveKit Swift SDK via SPM, `audio`
  and `voip` background modes declared, the same bridge plugin in Swift, the
  same contract file, the same Maestro flows under `flows/ios/`.
- `SwiftMediaPlane` mirrors the Kotlin plane. Audio session category
  `playAndRecord` with `voiceChat` mode.
- Push: APNs delivery through the relay is written, including the
  Notification Service Extension that decrypts the Web Push body, and stays
  unverified without a paid account. The PWA path on iOS is verifiable and
  is handoff H3's optional step.
- Builds: an unsigned simulator build for the Maestro flows; a device build
  signed with a free Apple ID once Jannis has signed in to Xcode (handoff H3).

### T7 Integration and documentation

- Full monorepo `pnpm build`, `pnpm -r test`, `pnpm check-i18n`, Playwright
  on both mobile projects, both emulator flow suites, a fresh-clone build of
  the integration branch from a bare clone.
- Documentation: new `docs/systems/mobile-shell.md` (bridge contract, build,
  security posture, lifecycle, deep links) and `docs/systems/push.md` (sender,
  subscriptions, triggers, delivery paths, the relay); a rewritten
  `docs/systems/mobile-ui.md`; updates to `voice.md` (MediaPlane),
  `api.md` (push routes, nonce, capabilities), `database.md` (columns and
  table), `websocket.md` (nonce on events), `client-federation.md` (home
  origin module), `dm-system.md` (nonce on relay), `federation.md` (nonce on
  relay events), `localization.md` (the `mobile` namespace), `README.md`
  (how to build the apps), `CLAUDE.md` (monorepo structure, subsystem table).
- A `HANDOFF.md` and `RUN.md` at the worktree root, ignored through
  `.git/info/exclude`, carry the handoff checklists and the run journal.

## 4. UX design

### 4.1 Structure

The new mobile client lives in `packages/web/src/mobile/` as its own module:

```
mobile/
  MobileApp.tsx           root: tabs, stack, sheets, voice overlay, insets
  router/                 one place for tab, stack and browser-history state
  screens/                one file per screen
  sheets/                 bottom sheets and the action sheet
  components/             mobile-only primitives (TabBar, ScreenHeader, ListRow, Sheet, Drawer)
  gestures/               edge swipe back, drag to close, reply swipe
  rubric.md               the acceptance rubric the judges score against
```

`AppLayout.tsx` keeps its breakpoint decision and renders `MobileApp` instead
of `MobileShell`. The three history-sync sites (`uiStore.ts:141`, `:190`,
`MobileShell.tsx:151`) collapse into `router/history.ts`. The `mobileView`
state machine duplicated in `UserSettings.tsx`, `SpaceSettings.tsx` and
`GroupDmSettings.tsx` is replaced by one `SettingsDrilldown` component. The
mobile render path of `ContextMenuRenderer.tsx` is replaced by the action
sheet; `Modal.tsx` keeps `mobileStyle` but routes `sheet` and `fullscreen`
through the new `Sheet` primitive. `MessageList.tsx` is not touched.

### 4.2 Navigation grammar

Discord mobile's grammar, because that is where the users come from:

- Four bottom tabs in a glass strip: Spaces, Messages, Friends, You.
  Badges for unread and pending requests. The tab bar hides under pushed
  screens and under the keyboard.
- Spaces tab: a space rail on the left (instance badge on top, folders as
  stacked pills, unread dots, voice-active dots) and the channel list of the
  selected space on the right, categories collapsible, voice channels showing
  who is in them. Tapping a channel pushes the chat screen. Long press on a
  space or channel opens the action sheet. The rail is reachable while in
  chat through an edge swipe from the left, which reveals rail plus channel
  list as a drawer.
- Chat screen: header with channel name, topic line, members button; edge
  swipe from the right opens the members panel as a drawer; the composer is a
  glass bubble pinned above the keyboard with attach, emoji, GIF and send;
  reply by swiping a message to the right; long press opens the message
  action sheet with a reaction row, reply, copy text, edit and delete
  according to permissions; a jump-to-present pill when scrolled up; typing
  indicator above the composer; reply and mention previews inside the
  composer.
- Messages tab: DM and group DM list, online friends row, search, a new
  message button. A DM opens the same chat screen with DM affordances (call
  button, group info).
- Friends tab: the friends page as a screen with tabs Online, All, Pending,
  Add.
- You tab: profile card, presence and status, notifications with the push
  opt-in, appearance, voice and video, connected instances, switch home
  instance (shell only), admin panel for admins, log out.
- Voice: tapping a voice channel opens the join sheet (device choice, mute
  state, who is there); connected state shows a mini bar above the tab bar
  on every screen and expands into the full-screen voice view with the
  participant grid and the control bar; a call ringing screen for DM calls.
- Sheets: every secondary action is a bottom sheet with drag to close; there
  is no centre modal on mobile except destructive confirmations.
- Screens the current layout has that the new one must also carry: settings
  hub and every settings panel, instance admin panel with every section,
  members list grouped by role, group DM info, folder sheet, explore and
  join space, invite, user profile, connected instances.

### 4.3 Design rules

From `docs/systems/design-system.md` and Jannis's verdict on the first soul
pass: solid matte surfaces for content, glass for the tab bar, the composer,
the mini bar and sheets; the shared `StarField` behind the space rail and the
You screen; motion is short and eased, never bouncy; no gloss, no rims, no
grain, no 3D. Touch targets at least 44 by 44 device pixels. Safe areas and
the keyboard inset come from the shell bridge when present and from
`useVisualViewportInset` otherwise. Everything renders in the dark palette
only, as the rest of the client does.

### 4.4 Rubric

`mobile/rubric.md` is written in the first T2 task and is the score sheet for
every screenshot judge. Twelve criteria, each scored 0 to 2, threshold 20 of
24 with no zero:

1. Primary action of the screen is in the thumb zone.
2. One-handed navigation: back, tab switch and drawer reachable without regrip.
3. Nothing overflows horizontally at 360, 390 and 430 CSS pixel widths.
4. Keyboard never covers the composer, the focused field or the send button.
5. Safe areas respected top and bottom, including the home indicator.
6. Touch targets at least 44 device pixels, list rows at least 56.
7. Typography scale consistent with the desktop client, no text below 12 px.
8. Material use follows the two-material rule: matte content, glass chrome.
9. Motion: transitions under 250 ms, no layout shift after a screen settles.
10. Empty states, loading states and error states exist and are designed.
11. Every string is localised and the German and Russian layouts do not clip.
12. Reads as Backspace, not as a Discord clone: Aether Drift colours, the
    star field, the pastel accents, the calm.

### 4.5 What stays

`isMobileViewport()` and its zoom-aware breakpoint stay. `MessageList.tsx`
stays. `pendingMessageStore` stays and gains nonce reconciliation from T1a.
The desktop layout is not touched.

## 5. Quality gates

Every task passes through the same four gates before the coordinator merges
it. A task that fails a gate goes back to an implementer with the findings;
after two rounds without passing, the task is parked with a written reason in
`RUN.md` and the run continues around it.

1. **Build gate.** In the task's worktree: `pnpm -r typecheck` for the
   touched packages, their vitest suites, `pnpm check-i18n`, `pnpm build` of
   the web package when it is touched. The implementer works test-first and
   the result lists the tests it added.
2. **Review gate.** Three reviewers with distinct lenses, each told to refute
   the task's correctness: correctness and edge cases; security and
   federation (identity resolution, permission checks, the CSP, the bridge as
   the only privileged surface); design system and localisation for anything
   with a screen. A finding survives if at least two reviewers confirm it.
   Surviving findings go back to the implementer.
3. **Screen gate.** For tasks with a screen: Playwright screenshots on both
   mobile projects and, once a shell exists, Maestro screenshots on the
   emulator. Three judges score the screenshots against the rubric
   independently; the median score must reach the threshold. Judges see the
   PNGs, not the code.
4. **Merge gate.** The coordinator rebases the task branch on the integration
   branch, runs the full monorepo suite and Playwright, and squashes the task
   into one commit. A conflict goes to a fix-up agent with both diffs.

A completeness critic runs at the end of every phase with the phase's results
and the track contracts, and answers one question: what is missing or
unverified. Its findings become tasks in the next phase.

## 6. Orchestration

### 6.1 Phases

Each phase is one workflow script. The coordinator reads every result
between phases and writes the next script from what actually happened.

| Phase | Content | Concurrency |
|---|---|---|
| P0 | T0 tooling, sequential where installs conflict, the smoke flow at the end | 3 |
| P1 | T1a to T1d and the first six T2 tasks (module skeleton and router, rubric, tab bar and Spaces screen, chat screen, Messages and Friends screens, You screen with push opt-in) | 8 |
| P2 | T3 in full, the remaining T2 tasks (voice screens, settings drill-down, admin panel, sheets, deletion of the old layout, service worker), completeness critic for T1 and T2 | 8 |
| P3 | T4 and T5, T2 rework from P2 judges, handoff H1 and H2 written | 8 |
| P4 | T6, T7, handoff H3 written, final completeness pass, `RUN.md` summary | 8 |

The concurrency cap is a machine limit: ten cores and one Android emulator.
Emulator tasks are serialised by the device lock, so a phase schedules at
most two screen-gated tasks at a time and fills the remaining slots with
tasks that need no device.

### 6.2 Agents

Three levels. The coordinator (this session) writes the workflow scripts,
merges, and decides. Track leads are workflow agents given a task brief, the
track contract and the gates; they may spawn helpers for scaffolding,
catalog translation and test writing. Helpers do one thing and return.
Reviewers and judges are separate agents that never see the implementer's
reasoning, only the diff or the screenshots.

Every task brief carries: the spec section, the contract it codes against,
the files it may touch, the tests it must add, the docs it must update, the
commit subject to use, and the gate it will be scored by.

### 6.3 Worktrees and branches

- `~/backspace-mobile` is the integration worktree on `feat/mobile-app`, cut
  from `origin/main` at `64fdfe11`. The coordinator is the only writer to it.
- Task worktrees are created by the workflow runtime with worktree isolation
  and carry their own `pnpm install --offline`, never a symlinked
  `node_modules`, because `@backspace/shared` resolves to source through the
  workspace link and a symlink would typecheck against the wrong branch.
- Task branches are named `mobile/<track>-<slug>` and are deleted after the
  squash merge. The integration branch is never rebased.
- Disk: about two gigabytes per worktree, at most ten alive at once, on a
  disk with 245 GB free.

### 6.4 Run mechanics

- The session stays open for the whole run; `caffeinate -dims` keeps the
  Mac awake. The workflow size guideline in `/config` is set to dynamic
  before P1.
- `RUN.md` is appended after every merge, every parked task, every phase
  boundary and every decision the coordinator takes on its own. It is the
  single place to read what happened.
- `HANDOFF.md` is rewritten whenever a handoff becomes possible. The run
  never blocks on a handoff; it continues on tracks that do not need the
  device and folds the handoff result in when it arrives.
- Timestamps come from the shell, never from inside a workflow script.
- A phase that ends with more than a third of its tasks parked stops the run
  and the coordinator reports instead of starting the next phase.

## 7. Device handoffs

Each handoff is a checklist in `HANDOFF.md` with exact commands, expected
results and where to write the outcome. The instance for all handoffs is the
seeded dev server on the Mac, reachable on the LAN over plain HTTP, with
`livekit-server --dev` next to it. Phones and Mac must share a network.

**H1, Android, expected day two.** Install the debug APK over USB (`adb
install`) or from a file, pick the Mac's LAN address as the instance, sign in
as a seeded user, send and receive messages, open a DM, join a voice channel
while a second seeded user is connected from the Mac, lock the phone, wait
five minutes, unlock: the channel must still be connected with audio both
ways, and the foreground notification must have been visible the whole time.
Report: pass or the step that failed, plus `adb logcat` saved by the
checklist's command.

**H2, Android push, expected day two.** Install ntfy from F-Droid or Play,
enable notifications on the You screen, confirm the app shows the ntfy
endpoint registered, lock the phone, have the checklist's command post a DM
from a seeded user over REST: a notification must arrive within thirty
seconds and tapping it must open that DM.

**H3, iPhone, expected day three.** Sign in to Xcode with the free Apple ID
once (Xcode, Settings, Accounts). Plug in the iPhone, trust the Mac, run the
checklist's build command, trust the developer profile on the phone. Then the
same steps as H1. Optional: add the seeded instance as a home-screen web app
and repeat H2 through the PWA; this needs an HTTPS instance, so it runs
only if Jannis deploys the integration branch to his own live test instance
himself, which is his call at the time and not part of the run.

## 8. What ends unverified

Listed here so nobody reads silence as success:

- FCM and APNs forwarding in the relay, tested against fakes only.
- APNs delivery and the Notification Service Extension on iOS.
- Release signing, Play closed testing, TestFlight, App Store, F-Droid.
- iOS voice with the screen locked, unless H3 is completed.
- Behaviour on Android versions below the emulator's image; the emulator
  runs API 36, the phone whatever it runs.
- Bluetooth audio routing on real hardware beyond what H1 exercises.

## 9. Risks and pre-decided fallbacks

Decided now so no agent stalls on them at three in the morning:

- The Android emulator fails to boot: retry with a `google_apis` API 35
  image; if still failing, T3 to T5 verify on the iOS simulator through the
  shared contract and Android verification moves entirely to H1, logged as
  such.
- Maestro cannot select elements inside the WebView: flows fall back to
  coordinate taps derived from Playwright's element bounds at the same
  viewport, and every screen carries `data-testid` attributes that Maestro
  can read through the accessibility tree.
- The `useLiveKit.ts` split breaks a voice test that cannot be fixed within
  two rounds: the split is reduced to the minimum that lets the shell plane
  slot in, the rest is parked, and `voice.md` records it.
- `injectManifest` changes the PWA update behaviour: `SwUpdatePrompt` is kept
  working by registering the same `virtual:pwa-register/react` hook, tested
  in Playwright with a rebuilt bundle.
- UnifiedPush connector lacks Web Push key generation in the installed
  version: keys are generated in Kotlin with `java.security` ECDH on P-256
  and the decryption is implemented in the shell against the RFC 8291
  vector, the same vector the server uses.
- The gates park more than a third of a phase: the run stops and reports.
