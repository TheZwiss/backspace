# Mobile app run: design

| | |
|---|---|
| Date | 2026-09-15 |
| Decision record | `docs/decisions/0001-mobile-client-architecture.md` (draft PR #125), which this design implements and does not reopen |
| Integration branch | `feat/mobile-app`, local only, worktree `~/backspace-mobile` |
| Finish line, unattended | The rebuilt mobile UX, the four protocol prerequisites, the Android shell with UnifiedPush and a native media plane as a debug APK that passes the emulator flows, an iOS simulator build of the same code, the docs. |
| Finish line, confirmed by handoffs | H1 proves voice survives a locked screen on the Android phone, H2 proves push arrives, H3 proves the iOS build runs on the iPhone. |

## 1. Summary

A three-day unattended run produces the Backspace mobile apps from the
architecture decision record: Capacitor shells hosting the bundled web client,
a native LiveKit media plane in the shells, Web Push as the only push wire
format. Before any shell exists, the mobile layout inside the web package is
rebuilt from scratch, because the current layout is judged unfit as a
foundation. The run is a sequence of phases, each executed by a fresh
headless Claude Code process that runs one deterministic workflow, driven by a
thin overseer session that only reads phase reports. Every task is built
test-first in its own worktree, reviewed by an adversarial panel and, where it
has a screen, judged from screenshots against a written rubric before it is
merged into the integration branch. Nothing is pushed. Jannis is needed for a
pre-run checklist and three device handoffs and nothing else.

## 2. Inputs and constraints

Fixed by the decision record: D1 to D13. Where this document refines a
decision it says so in place. It never contradicts one.

Fixed by Jannis on 2026-09-15:

- The ADR stands. One UI codebase; the rework happens inside `packages/web`.
- Available hardware: one Android phone, one iPhone. No paid Apple or Google
  developer account. A free Apple ID can sideload a build for seven days.
- Finish line as in the header. Video tiles, screen share in the shells,
  CallKit and ConnectionService, store signing, Play and App Store, F-Droid
  and the push relay service stay out (the relay is reduced to a documented
  interface, section 3 T4).
- UX bar: Discord mobile ergonomics rendered in the Aether Drift language.
  Deep dark space, calm motion, no forced 3D, no gloss or rims.
- Checkpoints: the spec and the plan now; afterwards only device handoffs.
  Everything else the coordinator decides and logs.

Standing rules that apply to every agent in the run:

- Local only. No `git push`, no PR, no comment on GitHub, no deploy to a live
  instance. The checkout at `~/backspace-public` on `feat/telemetry-reask` is
  not touched.
- Commits are authored as `Jannis Braun <151788261+TheZwiss@users.noreply.github.com>`,
  conventional-commit subjects, plain prose bodies, no session links, no
  co-author trailers, no em dashes, no buzzword register.
- Every user-facing string in the web package goes through i18next with
  `en`, `de` and `ru` entries. The `mobile` namespace already exists
  (`packages/web/src/locales/en/mobile.json`, registered in
  `i18n/resources.ts`) and is where the rebuilt layout's keys go. Native
  strings in the shells (Kotlin `strings.xml`, Swift `Localizable.strings`)
  carry the same three languages and are listed in `docs/systems/localization.md`
  as a surface the consistency check does not cover.
- `pnpm typecheck` at the repository root is the typecheck command. It builds
  the shared package first and runs `check:i18n`; nothing else counts.
- `pnpm dev` must start server and web without errors after every merge;
  a smoke script asserts it (section 5, gate 4).
- TypeScript strict, no `any`, no placeholders, no TODO comments. Full
  implementations only.
- `docs/systems/*.md` are updated in the same task that changes the structure
  they describe, including `design-system.md` for new primitives and
  material use.
- New dependencies need a one-line justification in the task result and must
  be Apache-2.0, MIT, BSD or ISC. MPL and LGPL are rejected (this is why the
  push sender is written on Node `crypto` and why the UnifiedPush embedded
  FCM distributor is not used). A lockfile change also regenerates
  `flatpak/node-sources.json` in the same task, or the Flatpak CI job dies
  on a missing offline tarball.

Pre-run checklist for Jannis, before phase 0 is launched:

1. Set the workflow size guideline to dynamic in `/config`.
2. Keep the Mac on power and the overseer terminal open. The run starts
   `caffeinate -dims` itself.
3. Sign in to Xcode with the free Apple ID (Xcode, Settings, Accounts). This
   can also wait until H3.

## 3. Tracks

Tracks are units of parallelism. Each has a contract that the others code
against before it is finished, so a track never waits for another's
implementation, only for its interface.

### T0 Tooling

Produces the environment every later track assumes. All installs are user
level, no sudo.

- `brew install --cask temurin@21 android-commandlinetools android-platform-tools`.
  Capacitor 8 uses Android Gradle Plugin 8.13, `minSdkVersion 24`,
  `compileSdkVersion 36`, `targetSdkVersion 36`; the first T0 task reads the
  installed Capacitor version's `variables.gradle` template and installs the
  SDK components it names (`platforms;android-36`, `build-tools;36.0.0`,
  `platform-tools`, `emulator`, `system-images;android-36;google_apis;arm64-v8a`).
  One AVD `backspace-pixel` (Pixel 7 profile). `JAVA_HOME` for Gradle points
  at Temurin 21; Java 25 on the path is left alone.
- `brew install maestro livekit`. Maestro drives the Android emulator and the
  iOS simulator; `livekit-server --dev` gives voice a local media server
  without Docker. Every instance the run boots for voice, including the
  fixture and the handoff instance, is started with
  `LIVEKIT_URL=ws://<host>:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret`,
  where `<host>` is `127.0.0.1` for Playwright, `10.0.2.2` for the Android
  emulator, `localhost` for the iOS simulator and the Mac's LAN address for
  the phones.
- iOS: Xcode is present with iPhone 16 simulators. One simulator is booted
  and pinned by UDID in `scripts/mobile/devices.env`.
- Device lock: `scripts/mobile/with-device.sh <android|ios> <command>`
  serialises every emulator use across agents. The lock is a directory
  holding the owner's PID and start time; a waiter that finds a lock whose
  PID is dead, or older than twenty minutes, reclaims it and logs that it did.
  Waiting times out after thirty minutes with a distinct exit code the caller
  reports as "device busy", never as a test failure. Every Maestro or
  `simctl` invocation in the run goes through it.
- Playwright: `@playwright/test` as a `packages/web` devDependency,
  `packages/web/playwright.config.ts` with projects `mobile-android` (Pixel 7
  descriptor, Chromium) and `mobile-ios` (iPhone 15 descriptor, WebKit),
  browsers installed with `playwright install chromium webkit`. The WebKit
  project is a layout proxy only: it does not reproduce WKWebView's keyboard
  behaviour, safe-area insets, Push API absence or autoplay gating, and the
  rubric is split accordingly (section 4.4). The dead `e2e:identity-deletion`
  script is replaced by a real `e2e` script.
- Fixture instance: `packages/web/e2e/fixtures/instance.ts` boots one server
  on an ephemeral port with an isolated SQLite file, using the child-process
  pattern of `packages/server/test/helpers/twoInstanceHarness.ts`, the
  LiveKit environment above, and seeds it. The server already serves the
  built web bundle (`packages/server/src/index.ts`), so the fixture is the
  real production shape.
- Seed: `packages/server/scripts/seed-dev.ts` and a `seed` script in
  `packages/server/package.json`, both new, runnable against any empty
  database. Creates an admin and three users, two spaces with categories,
  text and voice channels, roles with overrides, about two hundred messages
  with replies, reactions, attachments (fixture images copied into the
  uploads directory with thumbnails generated through the existing
  pipeline) and link embeds inserted as rows from fixed fixtures, never
  scraped, so every run seeds identical content. Two one-on-one DMs, one
  group DM, pending friend requests. Passwords are printed once. This is what
  every screenshot in the run shows and what the phone handoffs sign into.
- Dependency warming: the dependencies a phase adds (`@playwright/test` in
  T0, Capacitor in T3, the UnifiedPush connector in T4) are added in a
  dedicated first task of that phase in the integration worktree, with the
  lockfile and `node-sources.json` committed, so every later task worktree
  can `pnpm install --offline`. A task worktree whose offline install fails
  retries online once and reports it.
- Verification: a smoke flow that boots both emulators, installs a stock
  Capacitor hello app, takes a screenshot on each and confirms the file is a
  readable PNG. The run does not proceed past T0 until this passes.

### T1 Protocol

Four independent tasks in `packages/shared`, `packages/server` and
`packages/web`. Each ships value to web and desktop on its own.

**T1a Message nonce (D7).** `CreateMessageRequest` and
`CreateDmMessageRequest` gain `nonce?: string` (UUID, at most 64 characters).
`messages` and `dm_messages` gain a nullable `client_nonce` column with a
unique index on `(user_id, client_nonce)` (both tables key the author as
`user_id`). A repeat that hits the unique index returns the existing message
with status 200; the first creation keeps 201 and the client accepts both.
Attachment ids on a repeat that are not already on the existing message are
ignored and left to the storage janitor. The message payload on REST and on
the `message_create` WebSocket event carries `nonce`. The DM relay event
carries it so a replica stores it too. On the client, `chatStore.sendMessage`
sends `PendingBubble.clientId` as the nonce and the content-hash
reconciliation at `chatStore.ts:445` and `:482` is replaced by nonce
matching. Tests: unique-index retry returns the same id with 200; broadcast
carries the nonce; the pending store reconciles by nonce with identical
content sent twice; the relay round trip preserves it.

**T1b Home origin module (D2).** `packages/web/src/platform/homeOrigin.ts`
exports `homeOrigin(): string`, `homeHost(): string`, `homeApiBase(): string`,
`homeWsUrl(): string`, `homeAssetUrl(path): string` and
`setHomeOriginProvider(p)`. The default provider reads `window.location`.
Every site that resolves the home instance goes through it: the
`window.location` sites in `utils/identity.ts`, `stores/instanceStore.ts`,
`hooks/useWebSocket.ts`, `api/client.ts`, `utils/inviteParser.ts`,
`utils/tusUrl.ts` and the other files the audit lists, and also every
relative `/api/...` literal that components build for home-instance assets,
starting with `utils/assetUrls.ts`, which returns bare filenames for the home
origin today and would resolve them against the shell's own origin. The task
sweeps for relative `/api/` literals, not only for `window.location`. The
empty-origin sentinel stays. Redirects that navigate the page
(`window.location.href = '/login'`) stay as navigation. A test boots the
client with a provider returning `https://example.test` and asserts that the
API base, the WebSocket URL, identity resolution, and a home-origin avatar
(`https://example.test/api/uploads/...`) all use it.

**T1c MediaPlane (D4, first half).** `packages/web/src/media/MediaPlane.ts`
defines the interface the shells will implement. It is scoped to what the
first release needs in a shell, and everything else stays browser-only
behind an explicit accessor rather than being pretended:

```ts
interface AudioProcessingOptions {
  noiseSuppression: boolean; echoCancellation: boolean; autoGainControl: boolean; rnnoise: boolean;
}

interface MediaPlane {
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

Events: `connectionState` (`connecting`, `connected`, `reconnecting`,
`disconnected`, with a reason), `participantJoined`, `participantLeft`,
`trackPublished`, `trackUnpublished`, `activeSpeakers`, `connectionQuality`,
`audioDevicesChanged`, `dataReceived`, `micPermissionDenied`, `audioFocusLost`,
`error`. `browser()` returns the browser-only extensions on the browser plane
(the `Room` for `hooks/useTrackStats.ts`, screen share start and stop and
its config, camera selection, raw `MediaStreamTrack` access) and `null` on the
shell plane; every caller of those features already sits behind a
capability check in the voice UI. The data channel carries the existing
deafen and viewer-detection protocols (`docs/systems/sounds.md`) unchanged.
`BrowserMediaPlane` wraps `livekit-client`. `hooks/useLiveKit.ts` is split:
room lifecycle into the plane, tile derivation into `media/tiles.ts`,
identity parsing into `media/identity.ts`, with the hook keeping state
wiring. `selectMediaPlane()` returns the shell plane when
`window.backspaceShell?.media` exists, the browser plane otherwise. Existing
voice tests must pass unchanged; new tests cover the browser plane with a
mocked `Room` and the selector.

**T1d Web Push, server side (D6).** `packages/server/src/push/`:

- `vapid.ts`: ES256 key pair minted in `ensureDefaults`
  (`packages/server/src/db/migrate.ts`) next to `instanceId` and stored in
  two new `instance_settings` columns, `vapid_public_key` and
  `vapid_private_key`. `GET /api/push/vapid-public-key` returns the public key.
- `encrypt.ts`: RFC 8291 `aes128gcm` on Node `crypto`, tested against the
  RFC 8291 appendix A vector.
- `sender.ts`: RFC 8030 POST with `TTL`, `Urgency`, `Topic` and RFC 8292
  `Authorization: vapid`. A 404 or 410 deletes the subscription. Any other
  failure increments `failure_count`; five consecutive failures delete it. A
  success resets the count and stamps `last_used_at`.
- `push_subscriptions` table as D6 lists it plus `device_id` (client-minted
  UUID, persisted on the device). `POST /api/push/subscriptions` upserts by
  endpoint for the authenticated user; `DELETE /api/push/subscriptions`
  with an endpoint in the body removes it.
- Device presence: the WebSocket auth message carries the same `device_id`
  when the client has one. A push for a user goes to every subscription
  whose device has no open socket on this instance, so a laptop tab never
  suppresses the phone. An installed PWA (`display-mode: standalone`) closes
  its sockets thirty seconds after the page is hidden and reconnects when
  visible, so a backgrounded PWA gets push too; ordinary browser tabs keep
  their sockets. The shell closes sockets on `background` (D5).
- `triggers.ts`: DM message, `<@id>` mention where the id is any id in the
  recipient's identity set, incoming DM call, friend request. The identity
  set is built by a new server helper `resolveIdentitySet(userId)` from
  `users.homeUserId`, `homeInstance` and the replicated ids, the same
  membership rule as the client's sound filter in
  `utils/notificationFilters.ts`; that filter's `allChannels` preference has
  no server analogue and does not apply.
- Payload: the instance sends no prose. The plaintext is
  `{ key, params, deepLink: { spaceId?, channelId?, dmId?, userId? }, ts }`
  where `key` names a push message (`push.dm`, `push.mention`,
  `push.call`, `push.friendRequest`) and `params` carries author name,
  channel name and a preview. The receiving device renders it in its own
  language: the service worker from the `mobile` namespace bundled into it,
  the shells from their native string tables. Encrypted before it leaves the
  instance.
- `GET /api/instance/info` gains `capabilities?: string[]`, optional in
  `InstanceInfoResponse` because federation peers parse this response
  (`utils/federationRecovery.ts`). Initial value
  `['message-nonce', 'web-push']`. This refines D13: the shell gates on
  capabilities; an absent field means "unsupported" and falls back to the
  D13 version floor, which stays as a constant for the message the picker
  shows.

### T2 UX rebuild

A new mobile client inside `packages/web`, replacing the sixteen `Mobile*.tsx`
files, `MobileVoiceJoinSheet.tsx` and the three copies of the settings
drill-down state machine. Section 4 is the design. The old files are deleted
in the last T2 task, after the new layout carries every screen the old one
had. The PWA half of Web Push belongs to this track and its service worker
lands in the same phase as the opt-in: the strategy moves from `generateSW`
to `injectManifest` with `packages/web/src/sw.ts` carrying the precache
manifest, a `push` handler that renders the payload key through the bundled
catalog and shows it, a `notificationclick` handler that focuses or opens the
deep link, and the badge count through `navigator.setAppBadge` where
available. `SwUpdatePrompt` keeps working through the same
`virtual:pwa-register/react` hook and a Playwright test with a rebuilt bundle
proves it. The opt-in lives on the You screen and in the desktop notification
settings panel; the subscription is created with the instance's VAPID key and
registered through the T1d routes, and the control is hidden when the
instance reports no `web-push` capability.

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
  `getHomeOrigin`, `setHomeOrigin`, `clearHomeOrigin`, `getDeviceId`,
  `onLifecycle` (`foreground`/`background`), `onDeepLink`, `onBackButton`
  (handler returns whether it consumed the press; unconsumed presses at the
  root minimise the app), `getInsets`, `onKeyboard(height)`, `share`,
  `openExternal`, `push` (`register(instanceOrigin, vapidPublicKey)`
  returning a Web Push subscription JSON or `null`,
  `unregister(instanceOrigin)`, `onNotificationOpened`), and `media`
  mirroring `MediaPlane` minus `browser()`.
- Instance picker: a web screen shown when the shell reports no home origin.
  It takes a hostname, fetches `/api/instance/info`, checks `capabilities`
  for `message-nonce` and `web-push` (absent counts as unsupported), shows
  the instance name and registration state, and hands off to the existing
  login and register screens. A wrong or old instance produces a specific
  message with the minimum version. The picker is also reachable from the
  You screen to switch home instance, which clears sessions.
- Lifecycle: on `background` the client closes every instance WebSocket; on
  `foreground` it reconnects and takes the fresh `ready` (D5).
- Back button drives the mobile router: pop a screen, close a sheet, switch
  to the Spaces tab, then minimise.
- Deep links: `backspace://` registered in the manifest and delivered through
  `onDeepLink`; pasted `https://instance/join/code` links open the join flow
  inside the app.
- Origins and transport. Release builds keep Capacitor's defaults
  (`https://localhost` on Android, `capacitor://localhost` on iOS) and talk
  only to HTTPS instances. Debug builds set `server.androidScheme: 'http'`
  so the emulator and the LAN handoff instance are not blocked as mixed
  content, add a `network_security_config` that permits cleartext to private
  ranges, and on iOS add the `NSAllowsLocalNetworking` App Transport Security
  exception. The scheme difference between debug and release is acceptable
  because debug builds never carry user data forward.
- Content Security Policy: the shell's `index.html` does not invent a policy.
  It is generated at build time from the server's policy builder
  (`docs/systems/web-security.md`, section on construction) with the shell
  origin scheme added to `connect-src`, `img-src`, `media-src` and
  `worker-src`, so the blob heartbeat worker, the RNNoise wasm
  (`'wasm-unsafe-eval'`), inline styles and the embed `frame-src` list stay
  exactly as on the web. Debug builds add `http:` and `ws:` to the network
  directives. A test loads the built bundle in the emulator with a
  violation reporter and asserts zero reports across the Maestro smoke flow.
- Top-level navigation is restricted to the bundled app; every other URL
  goes to the system browser. Session tokens stay in WebView storage (D12).
- Accessibility names: every interactive element the flows target carries
  an `aria-label` or a stable `id`, which is what Maestro reads from the
  WebView's accessibility tree; `data-testid` is not visible there.
- Build: `pnpm --filter @backspace/mobile build` runs the web build, copies it,
  `cap sync android`, `gradlew assembleDebug`. A `.github/workflows/mobile.yml`
  that builds the debug APK on pull requests is written and left unpushed.
- Verification: Maestro flows under `packages/mobile/flows/android/` cover
  first run, instance pick, login, spaces, chat send and receive (receive
  through a second seeded user posting over REST), DM, back button at every
  depth, deep link, keyboard over the composer, rotation. Screenshots from
  each flow go to the judge panel with the device-only rubric subset.

### T4 Push on Android

- UnifiedPush through the `org.unifiedpush.android:connector` library
  (Apache-2.0). The shell registers one UnifiedPush instance per home or
  connected Backspace instance, generates the Web Push key pair for it (the
  connector's Web Push support if the installed version has it, otherwise
  P-256 ECDH through `java.security`), and returns the distributor endpoint
  plus keys as a subscription JSON through `push.register`. If no distributor
  is installed the shell returns `null` and the You screen explains what a
  distributor is and links to ntfy.
- Received messages are the encrypted Web Push body; the shell decrypts with
  the registration's keys (implemented against the RFC 8291 vector, the same
  one the server uses), renders the payload key from `strings.xml` in the
  device language, posts a notification, and delivers the deep link through
  `onNotificationOpened` on tap. The notification channel name and the
  distributor-missing copy are in `strings.xml` for `en`, `de`, `ru`.
- The relay is not built in this run. `docs/systems/push.md` documents its
  interface (`POST /register`, `POST /push/:deviceId` validating the VAPID
  signature against the device's registered keys and forwarding the opaque
  body to FCM or APNs, `DELETE /register/:deviceId`) and the shell carries a
  build-time `PUSH_RELAY_URL` setting that, when set, makes `push.register`
  produce a relay endpoint instead of a UnifiedPush one. With the setting
  empty, which is the case for every build in this run, the relay code path
  is a single guarded branch and nothing else.

### T5 Native media plane on Android

- `io.livekit:livekit-android` behind the bridge's `media` surface. Every
  `MediaPlane` method maps to one plugin call; every event is emitted with
  `notifyListeners`. `ShellMediaPlane` in the web package is the adapter.
- A foreground service starts on `connect` and stops on `disconnect`, with a
  persistent notification (localised through `strings.xml`) showing the
  channel name and a leave action. On API 30 and above it declares
  `foregroundServiceType="microphone|mediaPlayback"` and the Android 14
  `FOREGROUND_SERVICE_MICROPHONE` permission; on API 24 to 29 it is a plain
  foreground service, and the code branches on the runtime API level.
- Audio: `AudioManager` in communication mode, earpiece, speaker and
  Bluetooth routing exposed through `listAudioDevices` and `setAudioOutput`,
  audio-focus handling that mutes the mic on focus loss and reports
  `audioFocusLost`.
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
  `playAndRecord` with `voiceChat` mode. Native strings in
  `Localizable.strings` for `en`, `de`, `ru`.
- Push on iOS needs the relay and a paid account and is out of this run. The
  `push.register` call returns `null` on iOS and the You screen says why. The
  PWA path on iOS is verifiable and is handoff H3's optional step.
- Builds: an unsigned simulator build for the Maestro flows; a device build
  signed with a free Apple ID once Jannis has signed in to Xcode (handoff H3).

### T7 Integration and documentation

- Full monorepo `pnpm build`, `pnpm typecheck`, `pnpm -r test`, Playwright
  on both mobile projects, both emulator flow suites, the `pnpm dev` smoke
  script, a fresh-clone build of the integration branch from a bare clone.
- Documentation: new `docs/systems/mobile-shell.md` (bridge contract, build,
  origins and transport, CSP generation, lifecycle, deep links) and
  `docs/systems/push.md` (sender, subscriptions, device presence, triggers,
  payload keys, delivery paths, the relay interface); a rewritten
  `docs/systems/mobile-ui.md`; updates to `design-system.md` (mobile
  primitives and material use), `voice.md` (MediaPlane), `api.md` (push
  routes, nonce, capabilities), `database.md` (columns and table),
  `websocket.md` (nonce on events, device id on auth), `client-federation.md`
  (home origin module), `dm-system.md` and `federation.md` (nonce on relay),
  `localization.md` (push keys, native string tables), `README.md` (how to
  build the apps), `CLAUDE.md` (monorepo structure, subsystem table).
- `HANDOFF.md`, `RUN.md` and `OVERSEER.md` at the worktree root, ignored
  through `.git/info/exclude`, carry the handoff checklists, the run journal
  and the phase handover.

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
the mini bar and sheets; motion is short and eased, never bouncy; no gloss,
no rims, no grain, no 3D. The shared star-field background from the pending
UI soul pass (PR #180) is not on `main` and is not recreated here; adding it
to the space rail and the You screen is a follow-up once that PR merges.
Touch targets at least 44 by 44 device pixels. Safe areas and the keyboard
inset come from the shell bridge when present and from
`useVisualViewportInset` otherwise. Everything renders in the dark palette
only, as the rest of the client does. Every interactive element has an
accessible name.

### 4.4 Rubric

`mobile/rubric.md` is written in the first T2 task and is the score sheet for
every screenshot judge. Each criterion scores 0 to 2. Two subsets:

Layout subset, scored from Playwright screenshots at 360, 390 and 430 CSS
pixel widths in both projects and from emulator screenshots once a shell
exists. Threshold 17 of 20 with no zero:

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

Device subset, scored only from emulator screenshots taken by Maestro flows
in P2 and later. Threshold 3 of 4 with no zero:

11. Keyboard never covers the composer, the focused field or the send button.
12. Safe areas respected top and bottom, including the home indicator.

### 4.5 What stays

`isMobileViewport()` and its zoom-aware breakpoint stay. `MessageList.tsx`
stays. `pendingMessageStore` stays and gains nonce reconciliation from T1a.
The desktop layout is not touched.

## 5. Quality gates

Every task passes through the same four gates before it is merged. A task
that fails a gate goes back to an implementer with the findings; after two
rounds without passing, the task is parked with a written reason in `RUN.md`
and the run continues around it.

1. **Build gate.** In the task's worktree: `pnpm typecheck` at the root, the
   vitest suites of the touched packages with `--maxWorkers=2`, `pnpm build`
   of the web package when it is touched. The implementer works test-first
   and the result lists the tests it added.
2. **Review gate.** Three reviewers with distinct lenses, each told to refute
   the task's correctness: correctness and edge cases; security and
   federation (identity resolution, permission checks, the CSP, the bridge as
   the only privileged surface); design system and localisation for anything
   with a screen. A finding survives if at least two reviewers confirm it.
   Surviving findings go back to the implementer.
3. **Screen gate.** For tasks with a screen: Playwright screenshots on both
   mobile projects scored against the layout subset and, once a shell exists,
   Maestro screenshots scored against both subsets. Three judges score
   independently; the median must reach the thresholds. Judges see the PNGs,
   not the code.
4. **Merge gate.** A merge agent, serialised by a lock on the integration
   worktree (pid and age, reclaimed when dead or stale), rebases the task
   branch on the integration branch, runs `pnpm typecheck`, the touched
   packages' tests, and the `pnpm dev` smoke script (server and web start,
   `/api/health` answers, the Vite dev server serves `index.html`, both exit
   clean), then squashes the task into one commit. A conflict goes to a
   fix-up agent with both diffs, once; a second conflict parks the task.
   After every dependency level and at phase end a level gate runs the full
   monorepo suite, the web build and Playwright on both projects.

A completeness critic runs at the end of every phase with the phase's results
and the track contracts, and answers one question: what is missing or
unverified. Its findings become tasks in the next phase.

## 6. Orchestration

### 6.1 Phases

Each phase is one workflow script run by a fresh phase process (6.4). The
overseer reads every phase report and writes the next handover from what
actually happened.

| Phase | Content | Concurrency |
|---|---|---|
| P0 | T0 tooling, sequential where installs conflict, the smoke flow at the end | 3 |
| P1 | T1a to T1d and the first T2 tasks: module skeleton and router, rubric, service worker conversion, tab bar and Spaces screen, chat screen, Messages and Friends screens, You screen with push opt-in | 3 |
| P2 | T3 in full, the remaining T2 tasks (voice screens, settings drill-down, admin panel, sheets, deletion of the old layout), completeness critic for T1 and T2 | 3 |
| P3 | T4 and T5, T2 rework from P2 judges | 3 |
| P4 | T6, T7, final completeness pass, `RUN.md` summary | 3 |

Concurrency counts task pipelines, each of which fans out to three
reviewers and, for screens, three judges. The Workflow runtime caps all
concurrent agents at eight on this machine (ten cores, 32 GB, one Android
emulator and one iOS simulator at two to four gigabytes each, the federation
harness spawning several server processes per suite), so three task
pipelines keep the machine busy without starving the panels. Vitest runs at
two workers per task, and exactly one device-gated task runs at a time
through the device lock; device-gated tasks are placed last in their level.
Tasks are grouped into dependency levels; every task of a level is merged
before the next level starts (master plan, phase map).

### 6.2 Agents

Three levels. The overseer (the interactive session) launches phase
processes, reads their reports and rewrites the handover. The phase process
writes and runs its workflow: track leads are workflow agents given a task
brief, the track contract and the gates; they may spawn helpers for
scaffolding, catalog translation and test writing. Reviewers, judges and the
merge agent are separate agents that never see the implementer's reasoning,
only the diff, the screenshots or the branch.

Every task brief carries: the spec section, the contract it codes against,
the files it may touch, the tests it must add, the docs it must update, the
commit subject to use, and the gate it will be scored by.

### 6.3 Worktrees and branches

- `~/backspace-mobile` is the integration worktree on `feat/mobile-app`, cut
  from `origin/main` at `64fdfe11`. The merge agent is the only writer to it.
- Task worktrees are created by the workflow runtime with worktree isolation
  and carry their own `pnpm install --offline` (online retry once, reported),
  never a symlinked `node_modules`, because `@backspace/shared` resolves to
  source through the workspace link and a symlink would typecheck against
  the wrong branch.
- Task branches are named `mobile/<track>-<slug>` and are deleted after the
  squash merge. The integration branch is never rebased.
- Disk: about two gigabytes per worktree, at most six alive at once, on a
  disk with 245 GB free.

### 6.4 Run mechanics and context

The interactive session cannot compact its own context, so the run does not
live in it.

- **One fresh process per phase.** The overseer launches
  `claude -p` in the background with `OVERSEER.md` as the prompt, in the
  integration worktree, with permissions bypassed and a JSON result. That
  process starts with an empty context, runs the phase's workflow, drives
  the merges through the workflow's merge stage, appends to `RUN.md`, writes
  `reports/P<n>.md` (at most three hundred lines: merged tasks with commit
  ids, parked tasks with reasons, gate statistics, open findings, its own
  token usage) and exits. A headless process has the Workflow and Agent tools;
  this was verified before the run.
- **The overseer reads reports, never sources.** It reads `reports/P<n>.md`,
  rewrites `OVERSEER.md` for the next phase and launches it. A few thousand
  tokens per phase.
- **State is on disk only.** The spec, the plan, `RUN.md`, `HANDOFF.md`,
  `OVERSEER.md`, the reports and each workflow's `journal.jsonl`. A phase
  process that dies is relaunched from the same handover and resumes its
  workflow from the last completed agent.
- **Bounded phase context.** The phase process makes one Workflow call with
  schema-typed returns and reads nothing large itself. Its report records
  its total usage so the next handover can shorten the phase if the number
  grew.
- `caffeinate -dims` runs for the duration. Timestamps come from the shell,
  never from inside a workflow script.
- `HANDOFF.md` is rewritten whenever a handoff becomes possible. The run
  never blocks on a handoff; it continues on tracks that do not need the
  device and folds the handoff result in when it arrives.
- A phase that ends with more than a third of its tasks parked stops the run
  and the overseer reports instead of starting the next phase.

## 7. Device handoffs

Each handoff is a checklist in `HANDOFF.md` with exact commands, expected
results and where to write the outcome. The instance for all handoffs is the
seeded dev server on the Mac, reachable on the LAN over plain HTTP from a
debug build, with `livekit-server --dev` next to it and the environment
block from T0. Phones and Mac must share a network.

**H1, Android voice, after P3.** Install the debug APK over USB (`adb
install`) or from a file, pick the Mac's LAN address as the instance, sign in
as a seeded user, send and receive messages, open a DM, join a voice channel
while a second seeded user is connected from the Mac, lock the phone, wait
five minutes, unlock: the channel must still be connected with audio both
ways, and the foreground notification must have been visible the whole time.
Report: pass or the step that failed, plus `adb logcat` saved by the
checklist's command.

**H2, Android push, after P3.** Install ntfy from F-Droid or Play, enable
notifications on the You screen, confirm the app shows the ntfy endpoint
registered, lock the phone, have the checklist's command post a DM from a
seeded user over REST: a notification must arrive within thirty seconds and
tapping it must open that DM.

**H3, iPhone, after P4.** Sign in to Xcode with the free Apple ID once
(Xcode, Settings, Accounts). Plug in the iPhone, trust the Mac, run the
checklist's build command, trust the developer profile on the phone. Then the
same steps as H1. Optional: add the seeded instance as a home-screen web app
and repeat H2 through the PWA; this needs an HTTPS instance, so it runs only
if Jannis deploys the integration branch to his own live test instance
himself, which is his call at the time and not part of the run.

## 8. What ends unverified

Listed here so nobody reads silence as success:

- The push relay, which is documented and not built. FCM and APNs delivery.
- Push on iOS in the app. Only the PWA path is verifiable there.
- Release signing, Play closed testing, TestFlight, App Store, F-Droid.
- iOS voice with the screen locked, unless H3 is completed.
- Android voice with the screen locked, unless H1 is completed; the emulator
  proves backgrounding, not a locked screen on real hardware.
- Behaviour on Android versions below the emulator's image; the emulator
  runs API 36, the phone whatever it runs.
- Bluetooth audio routing on real hardware beyond what H1 exercises.

## 9. Risks and pre-decided fallbacks

Decided now so no agent stalls on them at three in the morning:

- The Android emulator fails to boot: retry with a `google_apis` API 35
  image; if still failing, T3's flows run on the iOS simulator through the
  shared contract, T5's verification moves wholly to H1, T4's on-device
  verification moves to H2, and `RUN.md` says so.
- Maestro cannot select an element inside the WebView: the element gets an
  `aria-label` or `id` (section 3 T3); if the accessibility tree still does
  not expose it, the flow taps coordinates derived from Playwright's element
  bounds at the same viewport and the flow file records why.
- The `useLiveKit.ts` split breaks a voice test that cannot be fixed within
  two rounds: the split is reduced to the minimum that lets the shell plane
  slot in, the rest is parked, and `voice.md` records it.
- Capacitor's Android template wants a newer JDK or SDK component than T0
  installed: the T0 task reads the template's `variables.gradle` and
  installs what it names; the spec's version numbers are expectations, not
  pins.
- The UnifiedPush connector lacks Web Push key generation in the installed
  version: keys are generated in Kotlin with `java.security` ECDH on P-256.
- The gates park more than a third of a phase: the run stops and reports.
- The device lock is held by a dead process: reclaimed after twenty minutes
  by the next waiter, logged.
