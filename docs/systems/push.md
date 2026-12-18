# Web Push

Notifications that reach a browser while no Backspace tab is open, or while
the tab sleeps on a phone. The open client still raises its own OS
notifications (sounds.md, "OS notifications"); Web Push covers the time it
cannot. The desktop app does not use it: Electron has no push service, and the
app notifies while it runs, minimized or in the tray.

Source files:
- Server: `packages/server/src/push/` (`subscriptions.ts`, `sender.ts`,
  `triggers.ts`), routes `packages/server/src/routes/push.ts`, VAPID key
  minting in `db/migrate.ts` (`ensureDefaults`)
- Shared: `PushPayload`, `PushConfigResponse`, `PushSubscriptionRequest` in
  `packages/shared/src/types.ts`; the alert rule in
  `packages/shared/src/messageAlerts.ts`
- Client: `packages/web/src/platform/webPush.ts`,
  `packages/web/src/components/PushController.tsx`,
  `packages/web/public/push-sw.js` (the push worker), click handling in
  `packages/web/src/components/NotificationController.tsx`

---

## Protocol

Standard Web Push: the browser subscribes with the instance's VAPID public
key and gets an endpoint at its push service (Google FCM for Chrome and Edge,
Mozilla autopush for Firefox, Apple for Safari). The instance encrypts each
payload for that browser (RFC 8291, `aes128gcm`) and signs the request with its
VAPID private key (RFC 8292). The push service cannot read the payload.

The encryption and signing come from the `web-push` library
(`generateRequestDetails`); the request itself is sent with `safeFetch`, because
the endpoint is a URL a client supplied and must not reach an address inside
the instance's network. Each request has a 10-second timeout.

**VAPID keys.** One pair per instance, in `instance_settings`
(`pushVapidPublicKey`, `pushVapidPrivateKey`), minted by `ensureDefaults` on the
first boot after migration 0032 and never rotated: every subscription is bound
to the public key it was made with, so a new pair would silently orphan them.
A database restored from another instance brings its keys along; a reset
database mints new ones, and the client re-subscribes when it sees a different
key. The `sub` claim is the instance's https origin, or `mailto:push@<host>`
for an instance served over plain http (development).

---

## Subscriptions

`push_subscriptions` (database.md), one row per endpoint, bound to the account
on **this** instance that registered it. Routes in api.md ("Push").

- **Federation.** The client registers on every instance it is connected to,
  signed in as its account there (`resolveLocalUser` already happened when that
  session was made). Each instance pushes what happens in its own spaces and
  DMs, so a mention in a space hosted elsewhere reaches the user, and no
  instance ever needs another's user id.
- **One account per browser.** The endpoint is the key: when another account
  signs in on the same browser and registers, the row moves to it.
- **Limit.** 20 endpoints per account; the least recently used goes first.
- **Removal.** A 404 or 410 from the push service deletes the row (the browser
  dropped the subscription). Sign-out unregisters from every instance and
  drops the browser's subscriptions; turning notifications off does the same.
  Changing the password, an admin password reset and account deletion delete
  every row of the account here.

---

## What is pushed

`push/triggers.ts`. Recipients are only accounts with a subscription, so a
space where nobody enabled push costs one query per message. Nothing is pushed
to someone whose status is Do Not Disturb (their own choice when the account
is theirs here, else the presence their home projects). Every trigger runs
after the event was stored and broadcast, on `setImmediate`, and never fails
the request that caused it.

| Event | Where it fires | Who | Delivery |
|---|---|---|---|
| Space message | `routes/messages.ts` (HTTP send), `ws/events.ts` (WS send) | members other than the author who can read the channel (`VIEW_CHANNEL` and `READ_MESSAGE_HISTORY`, or `ADMINISTRATOR`) and whom `isMessageAlert` says it alerts, with their notification settings and roles on this instance | TTL 24 h, urgency normal, collapsed per channel |
| DM message | `broadcastDmMessage` (`routes/dm.ts`), live relay (`federation/events/dmMessages.ts`) | the conversation's other members here | TTL 24 h, urgency high, collapsed per conversation |
| Friend request | `routes/social.ts`, relay (`federation/events/friends.ts`) | the recipient | TTL 7 days |
| DM call ring | `ws/events.ts` (call started here), federated ring (`federation/events/calls.ts`, the members it rang) | the conversation's other members | TTL 45 s, urgency high |

System messages (joins, renames, pokes) are never pushed. A pulled relay
message (catch-up) is not pushed either: it is not news.

**Collapsing.** A push carries a `tag`; the browser keeps one notification per
tag and the worker sets `renotify`, so a busy channel or conversation shows its
latest message instead of a pile. The same tag is used by every instance that
pushes the same thing: `dm:<federatedId>` for a conversation (a federated DM is
mirrored, so a member subscribed on two instances gets it from both and sees
it once), `friend:<home host>:<home user id>` for a request (the host lowercased without scheme, since instances store a home either way),
`call:<conversation key>` for a ring, `msg:<channel id>` for a space channel
(only its host pushes it). Message pushes also set the `Topic` header from the
tag, so a push service holding undelivered messages for an offline browser
keeps only the newest per channel.

---

## Payload

`PushPayload` (`@backspace/shared`), version `v: 1`. It carries data, not
sentences: the author's name, the channel and space names, the text cut to 300
characters (null for attachments only, `sticker: true` for a sticker), the
caller's or requester's name. The worker words it in the user's language from
strings the page keeps in Cache Storage (`backspace-push-strings`), written by
`PushController` whenever the language changes; English is built in as the
fallback. `userId` is the recipient's account on the sending instance, so a
click can be checked against the signed-in account there.

---

## The push worker

A browser holds one push subscription per service worker registration, and a
subscription is bound to one VAPID key. Since each instance has its own key,
the client registers `push-sw.js` once per instance, each under its own scope
`/__push/<id>/` (`home` for the instance serving the page, a hash of the origin
for the others). No page lives under those scopes: the worker controls nothing
and serves no request. It is separate from the app's Workbox worker, which
waits for the update prompt before activating, while a push must be handled by
whatever worker is installed; it also works where the Workbox worker does not
exist (the Vite dev server).

On `push`, the worker shows nothing while a Backspace window has focus (that
window already shows the event and plays its cue); otherwise it shows the
notification. On `notificationclick` it posts `backspace-push-click` with the
payload and its scope to an open window and focuses it, or opens
`/channels/@me?pushClick=<payload>` when there is none (an app route: the root redirects and would drop the query). `NotificationController` maps the
scope back to an origin (localStorage `backspace-push-scopes`), checks that
`userId` is the signed-in account there, opens the DM's shown copy
(`resolveDmChannelId`) or the space channel, and waits up to 30 seconds for
the conversation to load when the click opened the app.

The open page leaves to the worker every alert of an instance that pushes to
this browser (`isPushActiveFor(origin)` in `showAlertNotification`), so the
user never gets the page's notification and the push's.

---

## Client lifecycle

`PushController` runs while signed in. It asks for the notification permission on the first click or key press while it is undecided (notifications are on by default, sounds.md "OS notifications"). With notifications on and the
permission granted (sounds.md, "OS notifications") it subscribes the browser
on the serving instance and on each connected instance, once each
(`enablePushFor`, one attempt per origin at a time), and again when an
instance connects. An instance from before push answers `404` to
`GET /api/push/config` and is skipped. An instance the user removed is
unsubscribed; one that only lost its connection is kept. Turning notifications
off, or the permission being withdrawn in the browser's site settings, removes
every push worker. Sign-out (`revokePushOnSignOut`) starts the unregister
requests while the session's credentials are still in place, then drops the
subscriptions at the push services, so an instance that missed its request
gets 410 on its next push and forgets the endpoint.

Web Push needs a secure context: https, or `localhost`. A page served over
plain http from another address (a LAN IP) cannot subscribe, and the settings
panel says notifications only show while the app is open there.

---

## Platform notes

- **Chrome, Edge, Firefox (desktop and Android):** supported. On Android a
  push arrives with the browser closed; on a desktop the browser process must
  be running (Chrome can stay in the background).
- **Safari and iOS / iPadOS 16.4+:** standard Web Push, but on iPhone and iPad
  only for a web app added to the Home Screen, and the permission must be
  asked from a tap (the settings toggle). Not tested on Apple devices.
- **Desktop app:** not used (see the top of this page).

Verified end to end (subscribe, `web-push` send, push service, worker) with
Firefox through Mozilla autopush and Chrome through FCM.
