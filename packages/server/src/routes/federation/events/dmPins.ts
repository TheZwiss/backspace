import type { FederationRelayEvent, FederationRelayPin } from '@backspace/shared';
import type { getDb } from '../../../db/index.js';
import { applyDmPinChange } from '../../../utils/dmPins.js';
import { resolveLocalDmMessage } from '../dmChannels.js';
import { attributionRefusal, extractDomain, resolveRelayActor } from '../identity.js';
import { memberActionScopeRefusal } from './dmMessages.js';

/**
 * Relayed `pin_add` / `pin_remove` (docs/systems/federation.md, "Pin Relay";
 * dm-system.md, "Pinned messages"). Checks, in order:
 *
 * 1. The payload is well formed (`missing_pin_payload`, terminal).
 * 2. The actor belongs to the signing peer, or is ours acting through it
 *    (`attributionRefusal`, as for reactions).
 * 3. The message resolves in shared coordinates. A pin of a message not held
 *    (yet) is `unknown_message`, which the sender retries; an unpin of one is
 *    accepted, since there is nothing pinned to take away.
 * 4. The sender is a peer of the message's conversation and the actor a
 *    member of it (`memberActionScopeRefusal`).
 * 5. The actor resolves to a row here (`user_not_found` waits for it).
 *
 * Then the change applies last-writer-wins on its time (`applyDmPinChange`):
 * one no newer than the copy's last pin change is accepted and changes
 * nothing, so redeliveries and the pull are harmless. The pin limit is not
 * checked here: it is the acting instance's rule, and a copy follows the
 * conversation rather than refusing part of it.
 */

function isPin(value: unknown): value is FederationRelayPin {
  if (!value || typeof value !== 'object') return false;
  const pin = value as Partial<FederationRelayPin>;
  return typeof pin.messageId === 'string' && pin.messageId.length > 0
    && typeof pin.messageHomeInstance === 'string' && pin.messageHomeInstance.length > 0
    && typeof pin.homeUserId === 'string' && pin.homeUserId.length > 0
    && typeof pin.homeInstance === 'string' && pin.homeInstance.length > 0
    && typeof pin.at === 'number' && Number.isFinite(pin.at) && pin.at > 0;
}

function processPinEvent(
  pinned: boolean,
  event: FederationRelayEvent,
  sourceInstance: string,
  db: ReturnType<typeof getDb>,
  accepted: string[],
  rejected: Array<{ messageId: string; reason: string }>,
): void {
  const pin = event.pin;
  if (!isPin(pin)) {
    rejected.push({ messageId: event.messageId, reason: 'missing_pin_payload' });
    return;
  }
  const kind = pinned ? 'pin_add' : 'pin_remove';

  const refusal = attributionRefusal(pin, sourceInstance, db);
  if (refusal) {
    console.warn(`[federation] Attribution refused (${refusal}) in ${kind}: actor homeInstance=${extractDomain(pin.homeInstance)} source=${extractDomain(sourceInstance)}`);
    rejected.push({ messageId: event.messageId, reason: refusal });
    return;
  }

  const localMsg = resolveLocalDmMessage(pin.messageId, pin.messageHomeInstance, sourceInstance, db);
  if (!localMsg) {
    if (pinned) rejected.push({ messageId: event.messageId, reason: 'unknown_message' });
    else accepted.push(event.messageId);
    return;
  }

  const scopeRefusal = memberActionScopeRefusal(localMsg, pin, sourceInstance, db);
  if (scopeRefusal) {
    console.warn(`[federation] Refused ${kind} on message ${localMsg.id} (${scopeRefusal}): ${extractDomain(sourceInstance)} is not a peer of its conversation, or the actor is not a member`);
    rejected.push({ messageId: event.messageId, reason: scopeRefusal });
    return;
  }
  if (localMsg.type === 'system') {
    rejected.push({ messageId: event.messageId, reason: 'message_not_pinnable' });
    return;
  }

  const actor = resolveRelayActor(pin, db);
  if (actor.kind === 'mismatch') {
    console.warn(`[federation] Refused ${kind}: the actor homeUserId names a local user of another identity`);
    rejected.push({ messageId: event.messageId, reason: 'attribution_mismatch' });
    return;
  }
  if (actor.kind === 'unknown') {
    rejected.push({ messageId: event.messageId, reason: 'user_not_found' });
    return;
  }

  applyDmPinChange(localMsg, { pinned, at: pin.at, actorUserId: actor.user.id });
  accepted.push(event.messageId);
}

export function processPinAddEvent(
  event: FederationRelayEvent,
  sourceInstance: string,
  db: ReturnType<typeof getDb>,
  accepted: string[],
  rejected: Array<{ messageId: string; reason: string }>,
): void {
  processPinEvent(true, event, sourceInstance, db, accepted, rejected);
}

export function processPinRemoveEvent(
  event: FederationRelayEvent,
  sourceInstance: string,
  db: ReturnType<typeof getDb>,
  accepted: string[],
  rejected: Array<{ messageId: string; reason: string }>,
): void {
  processPinEvent(false, event, sourceInstance, db, accepted, rejected);
}
