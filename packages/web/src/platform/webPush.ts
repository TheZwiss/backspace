import { HttpError, type BackspaceApiClient } from '../api/client';
import { isElectron } from './platform';

/**
 * The browser side of Web Push (docs/systems/push.md, "Client").
 *
 * A browser holds one push subscription per service worker registration, and
 * a subscription is bound to the VAPID key it was made with. Each instance
 * signs with its own key, so this module registers `push-sw.js` once per
 * instance, under a scope of its own (`/__push/<id>/`), subscribes that
 * registration with the instance's key, and hands the subscription to that
 * instance. Each instance then pushes what happens in its own spaces and DMs.
 *
 * The desktop app does not use Web Push: Electron has no push service. It
 * notifies while it runs, minimized or in the tray.
 */

const PUSH_WORKER_URL = '/push-sw.js';
const SCOPE_PREFIX = '/__push/';
/** scope id → origin ('' for the instance serving the page), so a click can be traced to its instance. */
const SCOPE_REGISTRY_KEY = 'backspace-push-scopes';
const STRINGS_CACHE = 'backspace-push-strings';
const STRINGS_URL = '/__push/strings.json';
const WORKER_ACTIVATION_TIMEOUT_MS = 15_000;

export type PushEnableResult = 'active' | 'unsupported-instance' | 'failed';

interface ActivePush {
  endpoint: string;
  apiClient: BackspaceApiClient;
}

/** origin → the subscription that instance holds for this browser, in this page. */
const active = new Map<string, ActivePush>();
const listeners = new Set<() => void>();
const inFlight = new Map<string, Promise<PushEnableResult>>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** Called whenever the set of origins pushing to this browser changes. */
export function onPushStateChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Whether this page can receive Web Push: a secure context with service workers and the Push API, outside Electron. */
export function isWebPushSupported(): boolean {
  return typeof window !== 'undefined'
    && !isElectron()
    && window.isSecureContext
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

/** Whether the instance at `origin` pushes to this browser: the page leaves those alerts to the push worker. */
export function isPushActiveFor(origin: string): boolean {
  return active.has(origin);
}

/** The origins pushing to this browser. */
export function activePushOrigins(): string[] {
  return [...active.keys()];
}

/** A short, path-safe id for an origin's scope. */
export function scopeIdFor(origin: string): string {
  if (!origin) return 'home';
  let hash = 0x811c9dc5;
  for (let i = 0; i < origin.length; i++) {
    hash ^= origin.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `i${hash.toString(36)}`;
}

function readScopeRegistry(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SCOPE_REGISTRY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const registry: Record<string, string> = {};
    for (const [id, origin] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof origin === 'string') registry[id] = origin;
    }
    return registry;
  } catch {
    return {};
  }
}

function writeScopeRegistry(registry: Record<string, string>): void {
  try {
    localStorage.setItem(SCOPE_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Storage full or blocked: clicks fall back to resolving by channel id.
  }
}

/** The origin a push worker scope belongs to, from the scope URL the worker reports. */
export function originForScope(scope: string): string | null {
  let path: string;
  try {
    path = new URL(scope).pathname;
  } catch {
    return null;
  }
  if (!path.startsWith(SCOPE_PREFIX)) return null;
  const id = path.slice(SCOPE_PREFIX.length).replace(/\/$/, '');
  const origin = readScopeRegistry()[id];
  return origin === undefined ? null : origin;
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sameKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
}

/** Resolve once the registration has an active worker. */
function activated(registration: ServiceWorkerRegistration): Promise<void> {
  if (registration.active) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const worker = registration.installing ?? registration.waiting;
    if (!worker) {
      reject(new Error('push worker did not install'));
      return;
    }
    const timer = window.setTimeout(() => reject(new Error('push worker did not activate')), WORKER_ACTIVATION_TIMEOUT_MS);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') {
        window.clearTimeout(timer);
        resolve();
      } else if (worker.state === 'redundant') {
        window.clearTimeout(timer);
        reject(new Error('push worker became redundant'));
      }
    });
  });
}

function scopePath(origin: string): string {
  return `${SCOPE_PREFIX}${scopeIdFor(origin)}/`;
}

async function registrationFor(origin: string): Promise<ServiceWorkerRegistration | undefined> {
  return navigator.serviceWorker.getRegistration(new URL(scopePath(origin), window.location.origin).href)
    .then((registration) => (registration && new URL(registration.scope).pathname === scopePath(origin) ? registration : undefined));
}

/**
 * Subscribe this browser to the instance at `origin` (signed in through
 * `apiClient`). Idempotent: an existing subscription made with the same key
 * is registered again, which also moves it to the signed-in account.
 * Requires the notification permission to be granted already.
 */
export function enablePushFor(origin: string, apiClient: BackspaceApiClient): Promise<PushEnableResult> {
  // One attempt per origin at a time: the controller asks again on every
  // connection change, and two concurrent subscribes would race.
  const running = inFlight.get(origin);
  if (running) return running;
  const attempt = subscribeTo(origin, apiClient).finally(() => inFlight.delete(origin));
  inFlight.set(origin, attempt);
  return attempt;
}

async function subscribeTo(origin: string, apiClient: BackspaceApiClient): Promise<PushEnableResult> {
  if (!isWebPushSupported() || Notification.permission !== 'granted') return 'failed';
  let publicKey: string;
  try {
    publicKey = (await apiClient.push.config()).publicKey;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return 'unsupported-instance';
    console.warn(`[push] could not read the push key of ${origin || 'this instance'}:`, err);
    return 'failed';
  }
  try {
    const key = base64UrlToBytes(publicKey);
    const registration = await navigator.serviceWorker.register(PUSH_WORKER_URL, { scope: scopePath(origin) });
    await activated(registration);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription, key)) {
      // The instance's key changed (a restored or reset database): the old
      // subscription can never be pushed to again.
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return 'failed';
    await apiClient.push.subscribe({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } });

    const registry = readScopeRegistry();
    registry[scopeIdFor(origin)] = origin;
    writeScopeRegistry(registry);
    active.set(origin, { endpoint: json.endpoint, apiClient });
    notify();
    return 'active';
  } catch (err) {
    console.warn(`[push] could not subscribe to ${origin || 'this instance'}:`, err);
    return 'failed';
  }
}

/** Stop the instance at `origin` pushing to this browser, and remove its worker. */
export async function disablePushFor(origin: string): Promise<void> {
  const entry = active.get(origin);
  active.delete(origin);
  notify();
  if (entry) await entry.apiClient.push.unsubscribe(entry.endpoint).catch(() => undefined);
  if (!isWebPushSupported()) return;
  const registration = await registrationFor(origin).catch(() => undefined);
  if (registration) {
    const subscription = await registration.pushManager.getSubscription().catch(() => null);
    await subscription?.unsubscribe().catch(() => false);
    await registration.unregister().catch(() => false);
  }
  const registry = readScopeRegistry();
  delete registry[scopeIdFor(origin)];
  writeScopeRegistry(registry);
}

/** Remove every push worker this page's origin registered and drop their subscriptions. */
async function removeAllPushWorkers(): Promise<void> {
  if (!isWebPushSupported()) return;
  const registrations = await navigator.serviceWorker.getRegistrations().catch(() => [] as readonly ServiceWorkerRegistration[]);
  await Promise.all(registrations
    .filter((registration) => new URL(registration.scope).pathname.startsWith(SCOPE_PREFIX))
    .map(async (registration) => {
      const subscription = await registration.pushManager.getSubscription().catch(() => null);
      await subscription?.unsubscribe().catch(() => false);
      await registration.unregister().catch(() => false);
    }));
  writeScopeRegistry({});
}

/** The user turned notifications off on this device: every instance stops pushing here. */
export async function disableAllPush(): Promise<void> {
  const entries = [...active.values()];
  active.clear();
  notify();
  await Promise.all(entries.map((entry) => entry.apiClient.push.unsubscribe(entry.endpoint).catch(() => undefined)));
  await removeAllPushWorkers();
}

/**
 * Signing out: the next account on this browser must not receive the last
 * one's pushes. The unregister requests start now, while the session's
 * credentials are still in place (each request reads its token before its
 * first await); the subscriptions are then dropped at the push services,
 * so an instance that missed its request gets 410 and forgets the endpoint.
 */
export function revokePushOnSignOut(): void {
  const entries = [...active.values()];
  active.clear();
  notify();
  for (const entry of entries) void entry.apiClient.push.unsubscribe(entry.endpoint).catch(() => undefined);
  void removeAllPushWorkers();
}

/** Store the words the push worker uses, in the user's language (`push-sw.js`). */
export async function storePushStrings(strings: Record<string, string>): Promise<void> {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(STRINGS_CACHE);
    await cache.put(STRINGS_URL, new Response(JSON.stringify(strings), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    // Cache Storage unavailable: the worker falls back to English.
  }
}
