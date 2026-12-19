import webpush from 'web-push';
import { eq } from 'drizzle-orm';
import type { PushPayload } from '@backspace/shared';
import { getDb, schema } from '../db/index.js';
import { getOurOrigin } from '../utils/federationAuth.js';
import { safeFetch } from '../utils/ssrf.js';
import {
  forgetPushEndpoint,
  subscriptionsByUser,
  touchPushEndpoint,
  type PushSubscriptionRow,
} from './subscriptions.js';

/**
 * Sends Web Push (docs/systems/push.md, "Sending"). `web-push` builds each
 * request: it encrypts the payload for the browser (RFC 8291, aes128gcm) and
 * signs it with this instance's VAPID key (RFC 8292). The request itself goes
 * through `safeFetch`, because the endpoint is a URL a client supplied: it
 * must not reach an address inside the instance's network.
 */

export interface PushVapidKeys {
  publicKey: string;
  privateKey: string;
}

/** How urgently and for how long the push service should try to deliver. */
export interface PushDelivery {
  /** Seconds the push service keeps an undelivered message. */
  ttlSeconds: number;
  urgency: 'very-low' | 'low' | 'normal' | 'high';
}

/** Where one request goes. Swappable so tests send nothing. */
export interface PushTransport {
  send(request: { endpoint: string; method: string; headers: Record<string, string>; body: Buffer | null }): Promise<{ status: number }>;
}

const fetchTransport: PushTransport = {
  async send(request) {
    const response = await safeFetch(request.endpoint, {
      method: request.method,
      headers: request.headers,
      body: request.body ?? undefined,
      signal: AbortSignal.timeout(10_000),
    });
    // The body is never needed; release the connection.
    await response.body?.cancel().catch(() => undefined);
    return { status: response.status };
  },
};

let transport: PushTransport = fetchTransport;

/** Replace the transport (tests). Returns a function that restores the previous one. */
export function setPushTransport(next: PushTransport): () => void {
  const previous = transport;
  transport = next;
  return () => { transport = previous; };
}

let cachedKeys: PushVapidKeys | null = null;

/**
 * The VAPID `sub` claim: how a push service reaches the operator. It must be
 * an https: URL or a mailto: address, so an instance served over plain http
 * (development) names a mailto: at its host instead.
 */
export function vapidSubject(origin = getOurOrigin()): string {
  const url = new URL(origin);
  return url.protocol === 'https:' ? url.origin : `mailto:push@${url.hostname}`;
}

/** The VAPID key pair `ensureDefaults` minted. Null only before the first boot finished. */
export function getVapidKeys(): PushVapidKeys | null {
  if (cachedKeys) return cachedKeys;
  const row = getDb().select({
    publicKey: schema.instanceSettings.pushVapidPublicKey,
    privateKey: schema.instanceSettings.pushVapidPrivateKey,
  }).from(schema.instanceSettings).where(eq(schema.instanceSettings.id, 1)).get();
  if (!row?.publicKey || !row.privateKey) return null;
  cachedKeys = { publicKey: row.publicKey, privateKey: row.privateKey };
  return cachedKeys;
}

/** Forget the cached keys (tests that reset the database). */
export function resetVapidKeyCache(): void {
  cachedKeys = null;
}

/** At most this many requests in flight per fan-out. */
const MAX_CONCURRENT_REQUESTS = 8;

async function runLimited<T>(items: readonly T[], worker: (item: T) => Promise<void>): Promise<void> {
  // One iterator shared by every lane: each lane pulls the next item when it is free.
  const queue = items.values();
  const lanes = Array.from({ length: Math.min(MAX_CONCURRENT_REQUESTS, items.length) }, async () => {
    for (const item of queue) await worker(item);
  });
  await Promise.all(lanes);
}

/**
 * Deliver one payload to one subscription. A 404 or 410 means the browser
 * dropped the subscription: the row is deleted. Any other failure is logged
 * and the row is kept, since push services also fail transiently.
 */
async function deliver(
  row: PushSubscriptionRow,
  body: string,
  keys: PushVapidKeys,
  subject: string,
  delivery: PushDelivery,
  topic: string | undefined,
): Promise<void> {
  let details: webpush.RequestDetails;
  try {
    details = webpush.generateRequestDetails(
      { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
      body,
      {
        vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: delivery.ttlSeconds,
        urgency: delivery.urgency,
        ...(topic ? { topic } : {}),
        contentEncoding: 'aes128gcm',
      },
    );
  } catch (err) {
    // The subject and options are fixed and valid, so what fails here is the
    // row's own key material: the row can never be delivered to.
    console.warn('[push] dropping a subscription that cannot be encrypted for:', err instanceof Error ? err.message : err);
    forgetPushEndpoint(row.endpoint);
    return;
  }
  try {
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(details.headers)) headers[name] = String(value);
    const { status } = await transport.send({ endpoint: details.endpoint, method: details.method, headers, body: details.body });
    if (status === 404 || status === 410) {
      forgetPushEndpoint(row.endpoint);
    } else if (status >= 200 && status < 300) {
      touchPushEndpoint(row.endpoint);
    } else {
      console.warn(`[push] push service answered ${status} for ${new URL(row.endpoint).host}`);
    }
  } catch (err) {
    console.warn(`[push] could not reach ${new URL(row.endpoint).host}:`, err instanceof Error ? err.message : err);
  }
}

/**
 * The Topic header: a push service keeps only the newest undelivered message
 * per topic and subscription. At most 32 base64url characters (RFC 8030), so
 * the tag is hashed down to that.
 */
function topicFor(tag: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < tag.length; i++) {
    hash ^= tag.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `bs${hash.toString(36)}`;
}

/**
 * Push one payload per recipient to every browser they subscribed. `build`
 * makes the payload for a recipient (it carries their id); returning null
 * skips them. Never throws: push is best effort and runs after the request
 * that caused it has been answered.
 */
export async function pushToUsers(
  userIds: readonly string[],
  build: (userId: string) => PushPayload | null,
  delivery: PushDelivery,
  options: { collapse?: boolean } = {},
): Promise<void> {
  try {
    const keys = getVapidKeys();
    if (!keys || userIds.length === 0) return;
    const subject = vapidSubject();
    const byUser = subscriptionsByUser(userIds);
    const jobs: Array<{ row: PushSubscriptionRow; body: string; topic: string | undefined }> = [];
    for (const [userId, rows] of byUser) {
      const payload = build(userId);
      if (!payload) continue;
      const body = JSON.stringify(payload);
      const topic = options.collapse ? topicFor(payload.tag) : undefined;
      for (const row of rows) jobs.push({ row, body, topic });
    }
    await runLimited(jobs, (job) => deliver(job.row, job.body, keys, subject, delivery, job.topic));
  } catch (err) {
    console.error('[push] fan-out failed:', err);
  }
}
