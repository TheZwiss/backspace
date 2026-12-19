import type { FastifyInstance } from 'fastify';
import type { PushConfigResponse } from '@backspace/shared';
import { authenticate } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';
import { validateExternalUrl } from '../utils/ssrf.js';
import { getVapidKeys } from '../push/sender.js';
import {
  deletePushSubscription,
  MAX_PUSH_ENDPOINT_LENGTH,
  parsePushSubscription,
  upsertPushSubscription,
} from '../push/subscriptions.js';

/**
 * Web Push registration (docs/systems/push.md, api.md "Push"). The client
 * calls these on every instance it is connected to, signed in as its account
 * there, so each instance pushes what happens in its own spaces and DMs.
 */
export async function pushRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/push/config — the VAPID public key a browser subscribes with.
  app.get('/api/push/config', { preHandler: authenticate }, async (_request, reply) => {
    const keys = getVapidKeys();
    if (!keys) return sendError(reply, 503, 'internal_error');
    const body: PushConfigResponse = { publicKey: keys.publicKey };
    return reply.code(200).send(body);
  });

  // PUT /api/push/subscriptions — register (or re-register) this browser.
  app.put('/api/push/subscriptions', {
    preHandler: authenticate,
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const parsed = parsePushSubscription(request.body);
    if (!parsed.ok) {
      return sendError(reply, 400, 'validation_failed', { field: parsed.field, reason: parsed.reason });
    }
    // The server will POST to this URL: it must be a public address.
    try {
      await validateExternalUrl(parsed.subscription.endpoint);
    } catch {
      return sendError(reply, 400, 'validation_failed', { field: 'endpoint', reason: 'must be a public push service URL' });
    }
    upsertPushSubscription(request.userId, parsed.subscription);
    return reply.code(204).send();
  });

  // DELETE /api/push/subscriptions — stop pushing to this browser (sign-out, opt-out).
  app.delete('/api/push/subscriptions', { preHandler: authenticate }, async (request, reply) => {
    const endpoint = (request.body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > MAX_PUSH_ENDPOINT_LENGTH) {
      return sendError(reply, 400, 'validation_failed', { field: 'endpoint', reason: 'must be a URL' });
    }
    deletePushSubscription(request.userId, endpoint);
    return reply.code(204).send();
  });
}
