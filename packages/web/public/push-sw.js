/*
 * Backspace Web Push worker (docs/systems/push.md, "The push worker").
 *
 * A browser holds one push subscription per service worker registration, and
 * a subscription is bound to one VAPID key. Every Backspace instance has its
 * own key, so the client registers this script once per instance it receives
 * pushes from, each under its own scope (`/__push/<id>/`). No page lives
 * under those scopes: this worker controls nothing and serves no request.
 * It only receives pushes, shows them, and routes a click to the app.
 *
 * It is separate from the app's Workbox worker on purpose: that worker waits
 * for the update prompt before it activates, and a push must be shown by
 * whatever worker is installed.
 *
 * The payload carries data, not sentences (`PushPayload` in
 * @backspace/shared). The words come from the strings the page stored in
 * Cache Storage, in the language the user picked; English is the fallback.
 */

const STRINGS_CACHE = 'backspace-push-strings';
const STRINGS_URL = '/__push/strings.json';

const FALLBACK_STRINGS = {
  spaceMessageTitle: '{{author}} (#{{channel}}, {{space}})',
  groupDmTitle: '{{author}} ({{group}})',
  attachmentOnly: 'Sent an attachment',
  sticker: 'Sticker',
  incomingCallTitle: 'Incoming Call',
  incomingCallBody: '{{name}} is calling you',
  friendRequestTitle: 'Friend request',
  friendRequestBody: '{{name}} sent you a friend request',
};

self.addEventListener('install', () => {
  // Nothing to precache; take over from an older copy at once.
  self.skipWaiting();
});

async function readStrings() {
  try {
    const cache = await self.caches.open(STRINGS_CACHE);
    const response = await cache.match(STRINGS_URL);
    if (response) return { ...FALLBACK_STRINGS, ...(await response.json()) };
  } catch {
    // No stored strings: English.
  }
  return FALLBACK_STRINGS;
}

function fill(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => (values[key] == null ? '' : String(values[key])));
}

/** The one-line text of a message: mention tokens and markdown marks removed, as the open client shows it. */
function plainText(content) {
  return content
    .replace(/<@&?[A-Za-z0-9_-]+>/g, '@')
    .replace(/[*_~`>#\-[\]]/g, '')
    .slice(0, 160);
}

function describe(payload, strings) {
  switch (payload.kind) {
    case 'message': {
      let title = payload.authorName;
      if (payload.spaceId) {
        title = fill(strings.spaceMessageTitle, { author: payload.authorName, channel: payload.channelName || '', space: payload.spaceName || '' });
      } else if (payload.isGroupDm && payload.channelName) {
        title = fill(strings.groupDmTitle, { author: payload.authorName, group: payload.channelName });
      }
      const body = payload.sticker
        ? strings.sticker
        : payload.content
          ? plainText(payload.content)
          : strings.attachmentOnly;
      return { title, body };
    }
    case 'incoming_call':
      return { title: strings.incomingCallTitle, body: fill(strings.incomingCallBody, { name: payload.callerName }) };
    case 'friend_request':
      return { title: strings.friendRequestTitle, body: fill(strings.friendRequestBody, { name: payload.fromName }) };
    default:
      return null;
  }
}

async function windowClients() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}

self.addEventListener('push', (event) => {
  let payload = null;
  try {
    payload = event.data ? event.data.json() : null;
  } catch {
    payload = null;
  }
  if (!payload || payload.v !== 1 || typeof payload.tag !== 'string') return;

  event.waitUntil((async () => {
    // A window the user is looking at already shows what happened and raises
    // its own cue; a second notification would only repeat it.
    const clients = await windowClients();
    if (clients.some((client) => client.focused)) return;

    const text = describe(payload, await readStrings());
    if (!text) return;
    await self.registration.showNotification(text.title, {
      body: text.body,
      tag: payload.tag,
      renotify: true,
      icon: '/icons/icon-192.png',
      requireInteraction: payload.kind === 'incoming_call',
      data: { payload, scope: self.registration.scope },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  event.waitUntil((async () => {
    const clients = await windowClients();
    const target = clients.find((client) => client.focused)
      || clients.find((client) => client.visibilityState === 'visible')
      || clients[0];
    if (target) {
      target.postMessage({ type: 'backspace-push-click', data });
      try {
        await target.focus();
      } catch {
        // Focus may be refused; the app still navigates.
      }
      return;
    }
    // Straight to an app route: the root redirects and would drop the query.
    await self.clients.openWindow(`/channels/@me?pushClick=${encodeURIComponent(JSON.stringify(data))}`);
  })());
});
