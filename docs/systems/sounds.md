# System Sounds

Single source of truth for the in-app audio cue layer. Files live in
`packages/web/public/sounds/` as **Ogg Vorbis** (`.ogg`). Most cues are wired
to exactly one event; the two `stream_user_*` cues are dual-audience (see
their rows). All cues are self-authored (no third-party/Discord audio).

Source files:
- Controller: `packages/web/src/components/voice/SoundController.tsx`
- Viewer-action cues: `packages/web/src/components/voice/StreamTile.tsx`
  (`handleViewerWatchToggle`)
- Audio engine: `packages/web/src/audio/AudioManager.ts`
- Alert gate (Do Not Disturb): `packages/web/src/utils/alerts.ts`
  (`playAlertSound`, `showAlertNotification`), pure rules `isAlertAllowed` and
  `isMessageAlert` in `packages/shared/src/messageAlerts.ts` (shared with the
  server's Web Push, push.md); OS notifications raised by
  `packages/web/src/components/NotificationController.tsx`
- OS notifications on this device: `packages/web/src/stores/desktopNotificationStore.ts`
  (the setting and the permission),
  `packages/web/src/components/modals/settingsPanels/NotificationsPanel.tsx`;
  Web Push hand-off: `packages/web/src/components/PushController.tsx`,
  `packages/web/src/platform/webPush.ts` (push.md)
- App badge: `packages/web/src/utils/appBadge.ts`
- Pure helpers: `packages/shared/src/messageAlerts.ts`,
  `packages/web/src/utils/streamWatchProtocol.ts`,
  `packages/web/src/utils/voiceSoundTransitions.ts` (mute/deafen cue selection)
- SFX volume: `packages/web/src/utils/sfx.ts` (`getSfxVolume`, `SFX_BASE_VOLUME`)
- Settings: `packages/web/src/stores/voiceStore.ts`
  (`soundEffectVolume`, `messageSoundAllChannels`),
  `packages/web/src/components/modals/settingsPanels/VoicePanel.tsx`
- Per-space and per-channel notification settings:
  `packages/web/src/stores/notificationSettingsStore.ts`,
  `packages/web/src/hooks/useNotificationSettings.ts`,
  `packages/web/src/components/notifications/`, server
  `packages/server/src/routes/notificationSettings.ts`, shared rule
  `resolveChannelNotificationPolicy` in `packages/shared/src/types.ts`

---

## Inventory & Trigger Map

| File | Event | Audience | Trigger |
|---|---|---|---|
| `mute.ogg` | "I am now muted" (any cause) | self | `effectiveMuted` flips true while LK-connected. Effective = self toggle ∪ space-mute ∪ permission-mute. Suppressed when the deafen state also flipped this tick (see Mute/deafen cue selection). |
| `unmute.ogg` | "I am no longer muted" | self | `effectiveMuted` flips false while LK-connected. Suppressed when the deafen state also flipped this tick. |
| `deafen.ogg` | "I am now deafened" | self | `effectiveDeafened` flips true while LK-connected. Takes priority over the coincident mute cue. |
| `undeafen.ogg` | "I am no longer deafened" | self | `effectiveDeafened` flips false while LK-connected. Takes priority over the coincident unmute cue. |
| `camera_on.ogg` | self camera enabled | self | `voiceStore.isCameraOn` flips true. |
| `camera_off.ogg` | self camera disabled | self | `voiceStore.isCameraOn` flips false. |
| `user_join.ogg` | someone (incl. self) joined the voice channel | everyone in call | self `isLiveKitConnected` flips true OR a remote participant appears in `participants[]`. |
| `user_leave.ogg` | a remote participant left voice | everyone in call (excl. the leaver) | a userId disappears from `participants[]`. Suppressed for self (uses `disconnect.ogg`) and during teardown (`justDisconnected` guard). |
| `disconnect.ogg` | self left voice | self | `isLiveKitConnected` flips false. |
| `call_ringing.ogg` | incoming DM call (loop) | callee | `voiceStore.incomingCall !== null`. Loops while ringing; cleaned up on accept/reject/timeout. Alert: withheld on Do Not Disturb (see below). |
| `call_calling.ogg` | outgoing DM call (loop) | caller | `voiceStore.outgoingCall !== null`. |
| `stream_started.ogg` | any participant started a screen share | everyone in call (incl. the streamer) | a userId appears in the `participants[].isScreenSharing` set. |
| `stream_ended.ogg` | any participant stopped a screen share | everyone in call | a userId leaves the `participants[].isScreenSharing` set. |
| `stream_user_joined.ogg` | (a) a viewer started watching **my** stream; (b) **I** started watching someone's stream | streamer **and** the acting viewer | (a) streamer-side: `streamWatchers[own LiveKit identity]` gains a watcher identity. (b) viewer-side: local feedback played by `handleViewerWatchToggle(_, true)` on the explicit "Watch Stream" action. |
| `stream_user_left.ogg` | (a) a viewer stopped watching **my** stream; (b) **I** stopped watching someone's stream | streamer **and** the acting viewer | (a) streamer-side: `streamWatchers[own LiveKit identity]` loses a watcher identity (suppressed for the whole set when self-stream-end fires — see Mechanism Notes). (b) viewer-side: local feedback played by `handleViewerWatchToggle(_, false)` on the explicit "Stop Watching" action. |
| `message.ogg` | new chat message arrived | self | The message is a `message` alert (see "Which messages alert" below). User can flip `messageSoundAllChannels` to fire on every channel. Alert: withheld on Do Not Disturb (see below). |

---

## Which messages alert

One predicate decides whether a newly arrived message alerts the user:
`messageAlertsUser(event, { everyMessage })` in `utils/alerts.ts`, over the pure
rule `isMessageAlert` in `packages/shared/src/messageAlerts.ts`. `SoundController`
calls it before `message.ogg` and `NotificationController` calls it before the
new-message OS notification, so the two outputs cannot drift apart. The server
applies the same `isMessageAlert` to choose who receives a Web Push
(`push/triggers.ts`, push.md "What is pushed"), with the channel settings it
stores itself, so a push and the open client agree.

**Rule.** Never for the user's own message. Otherwise always for a DM. For a
space channel it follows the channel's notification policy (below): never
while the channel or its space is muted, never on `nothing` (mentions
included), always on `all`, and on `mentions` (the default) only for a message
that mentions the user (`messageMentions`): a `<@id>` token for them, a
`@everyone` / `@here` unless the space's `suppressEveryone` is on, or a role
they hold unless `suppressRoles` is on. The switches never hold back a direct
mention, and they do not change `all`, `nothing`, a mute, the every-message
sound or DMs.

| Channel policy | Plain message | Mentions the user | `@everyone` / `@here` | Role the user holds | `messageSoundAllChannels` on (sound only) |
|---|---|---|---|---|---|
| `all` | alerts | alerts | alerts | alerts | alerts |
| `mentions` (default) | no | alerts | alerts unless `suppressEveryone` | alerts unless `suppressRoles` | alerts |
| `nothing` | no | no | no | no | no |
| muted (any level) | no | no | no | no | no |
| DM (any setting) | alerts | alerts | alerts | alerts | alerts |

**Mass mentions come from the stamp.** `@everyone`, `@here` and roles are read
from the message's `mentionEveryone` and `mentionRoleIds`, which the instance
hosting the space sets only for what it let an author with MENTION_EVERYONE
send (permissions.md, "Mass mentions"), never from the text. A space on an
instance from before the permission sends no stamp, so its `@everyone` does
not alert. Direct `<@id>` mentions are read from the text, as before. The
user's roles are their roles on the space's instance (`myRoleIds` on the
space, from `ready` and from each `GET /api/spaces/:id`, kept for spaces that
are not open, read by `selectMyRoleIdsInChannel`). The message highlight in
`Message.tsx` uses the same `messageMentions` and shows any of the three,
whatever the switches say.

**Whose message, whose mention.** Both are decided with the channel's origin
(`getChannelOrigin`). The author is the user when `isMe(author, origin)` holds
(the identity rule, client-federation.md §5). A mention is of the user when the
content has `<@id>` for the id the channel's instance gave them
(`getMyUserIdForOrigin(origin)`); until that instance's `ready` named it,
nothing there mentions the user. On a remote instance's channel the user's
own messages carry that instance's row and mentions are written with its id,
so checking against the session row alone would alert on their own messages
there and miss mentions.

**The every-message preference.** `messageSoundAllChannels` ("Play sound for
every message") widens the sound only. `SoundController` passes it as
`everyMessage`; `NotificationController` does not, so OS notifications follow
the channel policy whatever the preference says. It widens a channel on
`mentions` only: a channel the user set to `nothing`, or muted, stays silent,
because that choice is about the one channel and the preference is a general
one.

**Pokes never alert.** A poke (websocket.md, "Channel pokes") reaches the
client as a `channel_poke` event, not a `message_created`, and
`chatStore.addRealtimeMessage` keeps channel system rows out of
`realtimeMessageEvents`, so the predicate never sees one: no `message.ogg`,
no OS notification and no unread dot, on any notification level. A poke has
no sound of its own; its only cue is the avatar animation in the open
channel, which follows the same gates as an alert would (not in DND, not in
a muted channel or one set to `nothing`, unless the viewer is the poker) and
also skips reduced motion.

**Order.** The predicate decides first, then Do Not Disturb (below) withholds
what it allowed. A batch of events raises at most one sound and at most one
notification, for the first message that alerts.

**Desktop clicks.** The main process keeps each native notification
referenced until it is clicked or closed, so Windows does not drop its click
(desktop.md, "Notifications").

---

## Notification settings

Per-space and per-channel settings decide which space messages alert. DMs are
not governed by them.

**Values.** A level, `all` | `mentions` | `nothing`, and a mute: off, or on
until a time (1 h, 8 h, 24 h from when it was set, server clock) or until
lifted. A space's level defaults to `mentions`; a channel's level is "not
chosen" until set, and then it inherits its space's. A channel is muted while
its own mute or its space's is in force. `resolveChannelNotificationPolicy`
in `@backspace/shared` holds the inheritance and mute rules in one place.
The space setting also has two switches, `suppressEveryone` and
`suppressRoles` (off by default). They are space-wide only: a channel inherits
them and cannot set them, so a channel's level never undoes them.

**Where they live.** On the instance that hosts the space, in
`notification_settings` (database.md), keyed by the user's row there: for a
space on a remote instance that is the user's account on that instance,
never their home id. The client reaches it through origin routing
(`getApiForOrigin` of the space's origin). Routes: api.md, "Notification
settings". Every change is pushed as `notification_settings_updated` to the
user's sockets on that instance (websocket.md), so their other sessions there
follow at once. Sessions on other devices that connect later read the list
when that instance's `ready` arrives.

**Client.** `stores/notificationSettingsStore.ts` keeps every connected
instance's settings, keyed by origin and id (ids are per instance). Each
instance's list is loaded on its `ready`; pushes and the response to the
user's own change are merged last-write-wins on the server's `updatedAt`, and
a push that lands while a list is loading is merged over the list rather than
lost. The entries of an instance go when it is removed
(`removeInstanceSpaces`) and all of them on sign-out (`resetUserStores`). One
timer fires at the nearest end of a timed mute and bumps the store's `clock`,
so the muted indicator and the open controls update at that moment; the
filter itself compares `mutedUntil` with the time of each message.
`hooks/useNotificationSettings.ts` resolves a channel's origin and space from
the space-channel index (`getChannelNotificationPolicy` for event-time code,
`useChannelNotificationPolicy` for render). A channel the index does not know
yet resolves to the defaults.

**Applied in one place.** `messageAlertsUser` reads the channel's policy and
passes it to `isMessageAlert`, so `message.ogg` and the OS notification follow
the same settings. Do Not Disturb then applies on top, as before.

**UI.**
- The channel header's bell (`ChannelNotificationButton`) opens a `.glass`
  popover (`ChannelNotificationPopover`) with the channel's level (including
  "Space default (…)") and the mute options; while muted it shows the end and
  an Unmute button. The bell is crossed out while the channel is muted.
- "Notification settings" in the space context menu (desktop and mobile) opens
  the same controls for the space in a `.glass-modal` dialog
  (`NotificationSettingsModal`). On mobile, which has no header bell, the
  channel menu has the same entry for the channel. The dialog for a space
  also has a "Group mentions" section with the two suppress switches and a
  note that `@here` reaches the same members as `@everyone` and that
  mentions by name always notify. The channel popover does not show them.
- A muted channel shows a crossed-out bell in the channel list
  (`ChannelMutedIndicator`), for its own mute or its space's. Unread state and
  counts are unchanged by settings, as they are by Do Not Disturb. The one
  visible difference: a muted space draws its unread count badge in
  `interactive-muted` instead of the notification colour (websocket.md,
  "Unread counts").

The controls live in `components/notifications/`. Voice channels have no
bell; their text chat follows the space setting.

---

## Do Not Disturb

Three kinds of event are **alerts**: they draw attention to something another
person did. Every other cue is feedback on the user's own action or on the call
they are in. Only alerts are subject to the user's status.

| Alert kind (`AlertKind`) | Cue | OS notification | Web Push |
|---|---|---|---|
| `message` | `message.ogg` | new-message notification (window unfocused) | yes |
| `incoming_call` | `call_ringing.ogg` loop | "is calling you" notification (window unfocused) | yes |
| `friend_request` | none | "sent you a friend request" notification (window unfocused) | yes |

**Rule.** While the user's status is `dnd`, every output of every alert kind
is withheld, the server's Web Push included (it reads the status the same
instance knows, push.md). `online` and `idle` do not suppress anything, and neither does an
unknown status (no user loaded yet).

**What still happens on `dnd`:**
- Unread state, unread counts and the desktop badge (`set-badge-count`) keep
  updating. They are silent and are not routed through the gate.
- The in-app incoming-call card still appears, so the call can be answered;
  only the ringing loop and the OS notification are withheld.
- Own-action and in-call cues are untouched: mute/unmute, deafen/undeafen,
  camera, join/leave/disconnect, stream started/ended, watcher cues, and the
  outgoing `call_calling` loop.

Messages follow Discord, where Do Not Disturb silences notifications and their
sounds while badges keep counting. Calls are withheld too because the ringing
loop is the most intrusive cue the app has, and the call is not lost: the card
stays visible and the caller keeps hearing `call_calling` until it is answered
or times out. Letting calls through Do Not Disturb would be a change to the
`incoming_call` case of `isAlertAllowed`, not to any call site.

**Ringing is a state, not an event.** The `call_ringing` loop plays exactly
while a call is waiting and `incoming_call` alerts are allowed. `SoundController`
re-evaluates that on every voice-store tick and on every change of the user's
own status, so switching to `dnd` mid-ring stops the loop at once, and leaving
`dnd` while the call is still ringing starts it. The loop stands for "a call is
waiting for you right now"; a user who just left Do Not Disturb has asked to be
reachable, and the call they would otherwise miss is still there. The OS
notification is different: it is one-shot at the start of the call and is not
raised again when the user leaves `dnd`, because the in-app card already shows
the waiting call.

**One decision point.** The rule lives in `isAlertAllowed(kind, selfStatus)`
(`packages/shared/src/messageAlerts.ts`, pure). Callers never test the status
themselves: they raise an alert through `playAlertSound(kind)` or
`showAlertNotification(kind, ...)` (`utils/alerts.ts`), which read the status
at the moment of the alert, so a status change applies to the next alert
without re-subscribing. A new alert source gets a new `AlertKind`, and the
compiler then requires `isAlertAllowed` and the kind-to-cue table to cover it.

**Whose status.** The gate reads the user's chosen status through
`selectMyChosenStatus`, from the account that owns it. Which account that is,
and why no other instance's view of the user counts, is stated once in
activity-presence.md ("The client's copy of the user's own status"). One status
covers every connected instance, as it does in Discord.

**Desktop.** The gate runs in the renderer, before `window.backspace.showNotification`
is called; the preload and main process are unchanged. Any desktop build works
with it, and the rule reaches desktop users when their instance serves the new
renderer, not when the app updates. The main process's own update-available
notifications are not chat alerts and do not consult the status.

---

## Mechanism Notes

### Effective-mute / deafen gating

`SoundController` computes `effectiveMuted` and `effectiveDeafened` on each
voice-store transition. The formulas mirror `useLiveKit.ts` (line ~322):

```
effectiveMuted    = isMuted    || spaceMutedUserIds.has(key) || permissionMutedUserIds.has(key)
effectiveDeafened = isDeafened || spaceDeafenedUserIds.has(key)
```

Where `key = "${spaceId}:${userId}"` for the current voice channel.

**LK-connect-boundary rule:** the cue only fires when **both** the previous and
current samples were captured while `isLiveKitConnected === true`. This prevents
a phantom mute cue on join (where you might be pre-muted by a moderator before
ever entering the channel — the `effectiveMuted` flag flips true *after*
connect because the keyed lookup resolves only once `currentVoiceChannelId` is
set). Mid-call mod-mute remains audible.

### Mute/deafen cue selection

Deafening is not independent of muting: `voiceStore.toggleDeafen` flips
`isMuted` together with `isDeafened` in a single atomic `set()` (deafen ⇒
muted, undeafen ⇒ unmuted), mirroring Discord. SoundController samples both
effective states on the same store tick, so firing a cue per changed flag would
play `mute` **and** `deafen` at once when the user hits deafen.

`selectVoiceStateSound(prev, next)` (`utils/voiceSoundTransitions.ts`) resolves
this to a single cue: if the deafen state changed it returns `deafen`/`undeafen`
and the coincident mute change is treated as a side effect and suppressed;
otherwise a mute change returns `mute`/`unmute`. Pure helper, unit-tested.

### Viewer-side watch feedback

`stream_user_joined` / `stream_user_left` also play on the **viewer's own**
machine as feedback for an explicit watch/stop action, via
`handleViewerWatchToggle` in `StreamTile.tsx` — the same chokepoint that
broadcasts the `stream_watch` ping. The cue is played directly (not derived
from a `watchingStreams` diff) for two reasons: (1) automatic teardown paths
(streamer stops sharing, participant disconnect) mutate `watchingStreams`
without being the viewer's action and must stay silent on the viewer side —
they already get `stream_ended`; (2) a direct local play is independent of the
data-channel round-trip to the streamer, so the viewer gets identical feedback
on every platform (Safari and the Electron desktop app alike). This is
orthogonal to the streamer-side diff below, which fires on a *different*
machine for that streamer's watcher set — the two never double on one client.

### Playback envelope (anti-pop)

`AudioManager.playSound` wraps every cue in a short gain envelope — a 10ms
fade-in on start and (for non-looping cues) a 10ms fade-out before the buffer
ends. Starting a buffer at a non-zero sample amplitude produces an audible
click/pop; the envelope removes it. Most noticeable on the looping call cues
(`call_calling` / `call_ringing`), which previously popped on every start.
Mirrors the envelope already used by `playTestTone`.

### Viewer tracking — data-channel protocol

LiveKit JS 2.17 does **not** expose per-subscriber events on the publisher
side: `LocalTrackSubscribed` only fires for the *first* subscriber and has no
unsubscribe twin; there is no public `numSubscribers` API. Backspace uses a
small data-channel ping instead, mirroring the existing `deafen` pattern in
`useLiveKit.ts`.

**Wire format** (`streamWatchProtocol.ts`), the watch ping and the sharer's share signals:
```ts
interface StreamWatchPayload {
  type: 'stream_watch';
  target: string;           // sharer's user id as the viewer's client lists it
  targetIdentity?: string;  // sharer's LiveKit identity (optional, see below)
  watching: boolean;
}

interface ShareSignalPayload {
  // sender is the sharer; no other fields
  type: 'stream_republish' | 'stream_resume' | 'stream_stop';
}
```

`stream_resume` (the sharer's full reconnect published its share again) and
`stream_stop` (the share ended for good) let a viewer that was watching watch
again after a full reconnect; they are described in `docs/systems/voice.md`
(Screen Sharing, "Viewers across a full reconnect"). A viewer that resumes
sends `stream_watch { watching: true }` without a cue of its own; on the
sharer's side its own full reconnect keeps viewers that come back in the
watcher set, so they play no `stream_user_left` / `stream_user_joined` pair.

`stream_republish` is sent by a sharer right before a codec change unpublishes
its screen share to publish the same capture again (`republishScreenShare`).
It does not touch the watcher sets. It tells viewers that the removal that
follows is not the share ending. They keep watching, the sharer stays in the
`participants[].isScreenSharing` set across the gap on every client including
its own, and so **neither `stream_ended` nor `stream_started` plays for
anyone**, and the sharer's watcher set survives. If no new publication arrives
within 15 s, the share ends and `stream_ended` plays then. What
`isScreenSharing` means on each side, the receiving state machine and the
mixed-version rules are in `docs/systems/voice.md` (Screen Sharing → "A share,
not a publication" and "Viewers across a republish").

**Senders.** `StreamTile.tsx` is the **only** broadcast site, and only on
explicit user actions:
- "Watch Stream" / "Stop Watching" context-menu items.
- Click-to-watch handler.

The viewer-side automatic-teardown paths in `useLiveKit.ts`
(`LocalTrackUnpublished` for self, `TrackUnpublished` for the streamer's
removed track) call `voiceStore.unwatchStream` directly and **do not**
broadcast. This is deliberate: if they did, a streamer who just stopped
sharing would receive a flurry of `watching: false` pings from every former
viewer and play `stream_user_left` on top of their own `stream_ended` cue.

**Keys.** `voiceStore.streamWatchers` maps the sharer's LiveKit identity to
the set of watcher LiveKit identities. Identities on both sides, because a
user id is per instance while the identity is the one string every client in
the room knows a participant by. Viewers send `streamWatchFor(sharer, watching)`
(`streamWatchProtocol.ts`), which carries both `target` (for sharers that
predate `targetIdentity` and read only that) and `targetIdentity`.

**Receiver.** `useLiveKit.handleDataReceived` parses the payload, resolves the
key with `streamWatchKey(payload, participants)` and calls
`voiceStore.recordStreamWatch(sharerIdentity, watcherIdentity, watching)`.
`streamWatchKey` takes `targetIdentity` when present; for an older viewer's
ping it takes the identity of the participant this client lists under
`target`, and drops the ping (null) when nobody is listed under it.
`SoundController` finds its own entry through the local participant
(`isLocal`), not an account id, watches `streamWatchers[that identity]` for
diff transitions and fires the streamer-only sounds.

**Crash / drop cleanup.** `RoomEvent.ParticipantDisconnected` evicts the
disconnecting participant identity from every watcher set
(`voiceStore.evictWatcher`). The `stream_user_left` cue plays on the streamer
side at that point. A disconnect seen while the room is not `Connected` may be
the room's own full reconnect dropping everyone, so nothing is evicted then.
Every return to `Connected` runs `voiceStore.retainWatchers`, which drops the
viewers not in the room: those that did not come back after a full reconnect,
and a viewer that really left during a signal resume (whose signal is live
again before the room is `Connected`).

**Self-stream-end suppression.** When the streamer themselves stops sharing
(a real stop; a codec republish is not one, see above),
SoundController detects this in the same set-diff that fires `stream_ended`
and synchronously calls `clearStreamWatchers(ownIdentity)` (the identity it
was last listed under, since the list is empty after a disconnect). The watcher diff is
gated on `selfIsSharing` (which is now false), so neither the outer
subscriber tick nor the re-entered subscriber tick triggered by the clear
fires any per-watcher sound. The same gate also makes a stop-then-restart
cycle fire `clearStreamWatchers` on `selfStreamJustStarted`, dropping any
stale watcher entries from the previous run.

**Why not `LocalTrackSubscribed`?** Insufficient: fires only for the first
subscriber and has no unsubscribe counterpart in LiveKit JS 2.17.

### Federation

LiveKit data channels are room-scoped: a federated DM call or a remote
space's voice channel is one LiveKit room hosted by one instance, with every
participant attached directly. User ids are not shared across it. In a remote
space's channel the token's identity carries the id the space's instance has
for the user; in a federated DM call it carries the home id, and each client
lists the member under its own local id. That is why the watcher set is keyed
by LiveKit identity and the sharer finds itself through the local participant
(see Keys and Receiver above).

Mixed versions: a new viewer's ping still carries `target`, so an older sharer
behaves as before. An older viewer's ping carries only `target` and reaches a
new sharer's set when both clients list the sharer under the same id (a space
channel, a same-instance DM call); a cross-instance DM viewer on an older
client names the sharer by an id the sharer's client does not know, so its
ping is dropped and the sharer hears no cue for it, as before.

## OS notifications

Whether this device shows OS notifications at all is a **device setting**
(`desktopNotificationStore`, localStorage key `backspace-desktop-notifications`),
set in Settings → Notifications. It is not synced: the same account may want
notifications on a phone and not on a shared computer.

- **Desktop app:** on by default and needs no permission; notifications show
  while the app runs, including minimized or in the tray. A quit app shows
  nothing (Electron has no push service).
- **Browser:** on by default too, but the browser must grant the permission,
  and its prompt only answers a user action: while the permission is
  undecided, `PushController` asks (`Notification.requestPermission`) on the
  first click or key press in the app, and turning the setting on in the panel
  asks as well. A refused prompt leaves notifications off, and the panel says
  when the site is blocked. Turning the setting off is remembered. With the
  permission granted, `PushController` subscribes the browser to Web Push on
  every connected instance (push.md), so notifications also arrive while the
  tab or the browser is closed. iPhone and iPad offer this only to a web app
  added to the Home Screen; the panel says so there. A test button raises a
  notification at once, through a push worker when there is one (the page's
  own `Notification` is refused by some browsers, Chrome on Android), and
  says whether the browser accepted it.

`showAlertNotification(kind, title, body, options, origin)` raises one only when
the gate allows the kind, the device setting is on with the permission
granted, and the instance at `origin` (the one the alert came from) is **not**
pushing to this browser. When it is, the push worker shows the same alert under
a tag that keeps it to one notification, and stays silent while a Backspace
window has focus; the page shows nothing itself, so the user never gets two.

**Friend requests** raise a notification for a request that arrives while the
session runs (the requests already pending when it loaded are not news). They
have no sound.

### App badge

The number on the app icon (dock, taskbar, installed web app) counts what
waits for the user, not everything unread (`appBadgeCount`, `utils/appBadge.ts`):

- unread DM messages, as each conversation's instance counted them, once per
  conversation (an instance without counts adds one per unread conversation);
- unread mentions in space channels, as each space's instance counted them
  (the numbers on the space badges, websocket.md "Unread counts"); unread
  messages that mention no one add nothing;
- friend requests waiting for an answer.

It is silent and ignores Do Not Disturb. In the desktop app it goes through
`set-badge-count` (desktop.md, "App badge"); in a browser through the Badging
API (`navigator.setAppBadge`), which only an installed web app shows.

---

## Settings

| Key | Type | Default | Storage |
|---|---|---|---|
| `voiceStore.soundEffectVolume` | number 0–200 | 100 | persisted |
| `voiceStore.messageSoundAllChannels` | boolean | false | persisted |
| `desktopNotificationStore.enabled` | boolean | true | localStorage, per device |

UI lives in `VoicePanel.tsx` for the first two and in `NotificationsPanel.tsx`
for the device setting.

> **Long-term placement note:** `messageSoundAllChannels` is conceptually a
> notifications preference, not a voice preference. It currently lives in the
> Voice settings panel because that's where `soundEffectVolume` already lives.
> When a Notifications settings panel is added, both this toggle and the
> SFX volume slider should move there.

---

## Out of Scope (no existing audio file)

The following events do not have an audio file in
`packages/web/public/sounds/` and are intentionally **not** wired. Adding any
of them is a future change that requires sourcing new audio:

- DM call accepted / connected (the moment ringing transitions to active)
- DM call missed / declined / ended-remotely
- Moderator move-to-channel / kick-from-voice (the LK disconnect already plays
  `disconnect.ogg` for forced disconnects)
- Friend request received / accepted (a received request raises an OS
  notification, see "OS notifications", but has no cue)
- Mention-everyone / @here (Backspace doesn't currently parse these)
