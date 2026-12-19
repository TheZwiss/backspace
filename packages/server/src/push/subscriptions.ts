import { asc, eq, inArray } from 'drizzle-orm';
import type { PushSubscriptionRequest } from '@backspace/shared';
import { getDb, schema } from '../db/index.js';
import { batchInArray } from '../utils/sqlBatch.js';

/**
 * Web Push subscriptions (docs/systems/push.md, "Subscriptions"). A row is a
 * browser's push endpoint bound to the account that registered it on this
 * instance. The endpoint is the primary key: the browser has one per service
 * worker registration, so when a second account signs in on the same browser
 * the row moves to that account instead of pushing to both.
 */

/** The most subscriptions one account keeps; registering past it drops the least recently used. */
export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 20;

/** Longest endpoint URL accepted. The push services in use issue well under 1 KiB. */
export const MAX_PUSH_ENDPOINT_LENGTH = 2048;

export type PushSubscriptionRow = typeof schema.pushSubscriptions.$inferSelect;

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** Decoded length of a base64url string, or -1 when it is not base64url. */
function base64UrlByteLength(value: string): number {
  if (!BASE64URL.test(value)) return -1;
  return Buffer.from(value.replace(/=+$/, ''), 'base64url').length;
}

/**
 * The subscription a request carries, or a reason it is refused. The endpoint
 * must be an https URL without credentials; the keys must be the sizes RFC 8291
 * fixes (a 65-byte uncompressed P-256 point and a 16-byte auth secret). Whether
 * the endpoint's host is publicly routable is checked separately, since it
 * needs DNS (`validateExternalUrl`).
 */
export function parsePushSubscription(body: unknown):
  | { ok: true; subscription: PushSubscriptionRequest }
  | { ok: false; field: string; reason: string } {
  if (!body || typeof body !== 'object') return { ok: false, field: 'body', reason: 'must be an object' };
  const { endpoint, keys } = body as { endpoint?: unknown; keys?: unknown };
  if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > MAX_PUSH_ENDPOINT_LENGTH) {
    return { ok: false, field: 'endpoint', reason: 'must be a URL' };
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return { ok: false, field: 'endpoint', reason: 'must be a URL' };
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    return { ok: false, field: 'endpoint', reason: 'must be an https URL without credentials' };
  }
  if (!keys || typeof keys !== 'object') return { ok: false, field: 'keys', reason: 'must be an object' };
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  if (typeof p256dh !== 'string' || base64UrlByteLength(p256dh) !== 65) {
    return { ok: false, field: 'keys.p256dh', reason: 'must be a base64url P-256 public key' };
  }
  if (typeof auth !== 'string' || base64UrlByteLength(auth) !== 16) {
    return { ok: false, field: 'keys.auth', reason: 'must be a base64url 16-byte secret' };
  }
  return { ok: true, subscription: { endpoint, keys: { p256dh, auth } } };
}

/**
 * Bind `subscription` to `userId`, replacing whatever the endpoint was bound
 * to, then drop the account's least recently used rows past the limit.
 */
export function upsertPushSubscription(userId: string, subscription: PushSubscriptionRequest, now = Date.now()): void {
  const db = getDb();
  db.transaction((tx) => {
    tx.insert(schema.pushSubscriptions).values({
      endpoint: subscription.endpoint,
      userId,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      createdAt: now,
      lastUsedAt: now,
    }).onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        lastUsedAt: now,
      },
    }).run();

    const rows = tx.select({ endpoint: schema.pushSubscriptions.endpoint })
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.userId, userId))
      .orderBy(asc(schema.pushSubscriptions.lastUsedAt))
      .all();
    const excess = rows.length - MAX_PUSH_SUBSCRIPTIONS_PER_USER;
    if (excess > 0) {
      tx.delete(schema.pushSubscriptions)
        .where(inArray(schema.pushSubscriptions.endpoint, rows.slice(0, excess).map((row) => row.endpoint)))
        .run();
    }
  });
}

/** Remove the endpoint if `userId` owns it. Returns whether a row was removed. */
export function deletePushSubscription(userId: string, endpoint: string): boolean {
  const db = getDb();
  const row = db.select({ userId: schema.pushSubscriptions.userId })
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, endpoint))
    .get();
  if (!row || row.userId !== userId) return false;
  db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, endpoint)).run();
  return true;
}

/** Remove every subscription of an account (account deletion). */
export function deleteAllPushSubscriptions(userId: string): void {
  getDb().delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId)).run();
}

/** Remove an endpoint the push service reported gone, whoever owns it. */
export function forgetPushEndpoint(endpoint: string): void {
  getDb().delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, endpoint)).run();
}

/** Record a successful delivery, so the per-account limit evicts idle browsers first. */
export function touchPushEndpoint(endpoint: string, now = Date.now()): void {
  getDb().update(schema.pushSubscriptions)
    .set({ lastUsedAt: now })
    .where(eq(schema.pushSubscriptions.endpoint, endpoint))
    .run();
}

/** Every subscription of these accounts, grouped by account. */
export function subscriptionsByUser(userIds: readonly string[]): Map<string, PushSubscriptionRow[]> {
  const byUser = new Map<string, PushSubscriptionRow[]>();
  if (userIds.length === 0) return byUser;
  const db = getDb();
  const rows = batchInArray([...new Set(userIds)], (chunk) => db.select().from(schema.pushSubscriptions)
    .where(inArray(schema.pushSubscriptions.userId, chunk))
    .all());
  for (const row of rows) {
    const list = byUser.get(row.userId);
    if (list) list.push(row);
    else byUser.set(row.userId, [row]);
  }
  return byUser;
}

/** The accounts among `userIds` that have at least one subscription. */
export function usersWithSubscriptions(userIds: readonly string[]): Set<string> {
  return new Set(subscriptionsByUser(userIds).keys());
}
