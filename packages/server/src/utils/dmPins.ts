import { eq } from 'drizzle-orm';
import type { FederationRelayPin } from '@backspace/shared';
import { getDb, schema } from '../db/index.js';
import { connectionManager } from '../ws/handler.js';
import { getDmMessageWithUser } from '../routes/dm.js';
import { dmSystemContent } from './dmSystemMessages.js';
import { generateSnowflake } from './snowflake.js';
import { lastDmPinAt } from './pinStates.js';
import {
  appendMutationLog,
  dmMessageFederationRef,
  getGroupDmTargetOrigins,
  queueOutboxEvent,
} from './federationOutbox.js';

/**
 * Pinning a DM message: the one place a DM message's pin state is written,
 * by a member here (`routes/pins.ts`) or by a relayed `pin_add` /
 * `pin_remove` (`routes/federation/events/dmPins.ts`).
 *
 * Every instance holding a copy of the conversation keeps the pin state of
 * its own copy of the message. A change carries the time it was made (`at`):
 * a copy applies a change only when it is newer than the last change it
 * holds (`dm_messages.pin_changed_at`), so the live relay, the pull and
 * changes made on several instances converge on the newest one, whatever
 * order they arrive in (docs/systems/federation.md, "Pin Relay").
 */

type DmMessageRow = typeof schema.dmMessages.$inferSelect;

export interface DmPinChange {
  pinned: boolean;
  /** When the change was made, in the clock of the instance that made it. */
  at: number;
  /** The member who made it: their row on this instance. */
  actorUserId: string;
}

/**
 * Apply `change` to `message` when it is newer than the copy's last pin
 * change. A pin of a message that was not pinned writes a `message_pinned`
 * system message; a change that moves the pin is announced to the members
 * here. A pin of a pinned message takes the newer pin time, so every copy
 * ends on the same one. Returns whether the pin moved: a change no newer than
 * the last one, or an unpin of a message that is not pinned, moves nothing.
 */
export function applyDmPinChange(message: DmMessageRow, change: DmPinChange): boolean {
  if (change.at <= message.pinChangedAt) return false;
  const db = getDb();
  const wasPinned = message.pinnedAt !== null;
  const pinnedAt = change.pinned ? change.at : null;
  const systemMessageId = change.pinned && !wasPinned ? generateSnowflake() : null;

  db.transaction((tx) => {
    tx.update(schema.dmMessages)
      .set({ pinnedAt, pinChangedAt: change.at })
      .where(eq(schema.dmMessages.id, message.id))
      .run();
    if (systemMessageId) {
      tx.insert(schema.dmMessages).values({
        id: systemMessageId,
        dmChannelId: message.dmChannelId,
        userId: change.actorUserId,
        content: dmSystemContent({ event: 'message_pinned', messageId: message.id }),
        type: 'system',
        createdAt: change.at,
      }).run();
    }
  });

  if (!change.pinned && !wasPinned) return false;

  connectionManager.sendToDmMembers(message.dmChannelId, {
    type: 'message_pin_updated',
    channelId: message.dmChannelId,
    messageId: message.id,
    pinnedAt,
    lastPinAt: lastDmPinAt(message.dmChannelId),
  });
  if (systemMessageId) {
    const systemMessage = getDmMessageWithUser(systemMessageId);
    if (systemMessage) {
      connectionManager.sendToDmMembers(message.dmChannelId, { type: 'dm_message_created', message: systemMessage });
    }
  }
  return true;
}

/**
 * The time a change made here is stamped with: now, or just after the copy's
 * last change when that one carries a later time (a peer's clock ahead of
 * ours), so a change made here is never older than what the copy holds.
 */
export function localPinChangeTime(message: DmMessageRow): number {
  return Math.max(Date.now(), message.pinChangedAt + 1);
}

/**
 * Log a pin change made here and queue it for every other instance that
 * hosts a member of the conversation. `actor` is the member's federated
 * identity.
 */
export function relayDmPinChange(
  message: DmMessageRow,
  pinned: boolean,
  at: number,
  actor: { homeUserId: string; homeInstance: string },
): void {
  const ref = dmMessageFederationRef(message);
  const pin: FederationRelayPin = {
    messageId: ref.messageId,
    messageHomeInstance: ref.messageHomeInstance,
    homeUserId: actor.homeUserId,
    homeInstance: actor.homeInstance,
    at,
  };
  const eventType = pinned ? 'pin_add' : 'pin_remove';
  const payload = JSON.stringify({ pin });
  appendMutationLog(message.id, message.dmChannelId, eventType, payload);
  queueOutboxEvent(`${message.id}:pin:${at}`, message.dmChannelId, eventType, payload, getGroupDmTargetOrigins(message.dmChannelId));
}
