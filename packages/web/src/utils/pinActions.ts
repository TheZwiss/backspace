import type { MessageWithUser } from '@backspace/shared';
import { getApiForOrigin, getChannelOrigin, isDmChannel } from '../stores/spaceStore';
import { useChatStore } from '../stores/chatStore';
import { useUIStore } from '../stores/uiStore';
import { byPinTime, hasUnseenPins, usePinStore } from '../stores/pinStore';
import { normalizeMessageAssets } from './assetUrls';
import { describeError } from '../i18n/errors';

/**
 * Pin requests, and the pin updates that touch both the pin store and the
 * message cache (docs/systems/websocket.md, "Pinned messages"). Every request
 * goes to the instance that serves the channel, with its ids.
 */

/** Whether the instance that serves `channelId` handles pins. */
export function pinsSupportedIn(hosts: Record<string, boolean>, channelId: string): boolean {
  return hosts[getChannelOrigin(channelId)] === true;
}

function pinClient(channelId: string) {
  const origin = getChannelOrigin(channelId);
  return { origin, dm: isDmChannel(channelId), client: getApiForOrigin(origin) };
}

/** A message of `channelId` the message cache holds, loaded or held by a detached window. */
function heldMessage(channelId: string, messageId: string): MessageWithUser | null {
  const { messages, detachedChannels } = useChatStore.getState();
  return messages.get(channelId)?.find((m) => m.id === messageId)
    ?? detachedChannels.get(channelId)?.find((m) => m.id === messageId)
    ?? null;
}

const inFlightLoads = new Map<string, Promise<void>>();

/** Load the channel's pinned messages into the pin store; one request per channel at a time. */
export function loadPins(channelId: string): Promise<void> {
  const existing = inFlightLoads.get(channelId);
  if (existing) return existing;
  const store = usePinStore.getState();
  const load = (async () => {
    store.setList(channelId, { status: 'loading', messages: usePinStore.getState().lists[channelId]?.messages ?? [] });
    try {
      const { origin, dm, client } = pinClient(channelId);
      const page = (dm ? await client.dm.pins(channelId) : await client.channels.pins(channelId)) as MessageWithUser[];
      if (origin) for (const message of page) normalizeMessageAssets(message, origin);
      usePinStore.getState().setList(channelId, { status: 'loaded', messages: byPinTime(page), stale: false });
    } catch (err) {
      console.warn('[pins] could not load the pinned messages of %s:', channelId, err);
      usePinStore.getState().setList(channelId, { status: 'failed', messages: usePinStore.getState().lists[channelId]?.messages ?? [] });
    }
  })().finally(() => {
    if (inFlightLoads.get(channelId) === load) inFlightLoads.delete(channelId);
  });
  inFlightLoads.set(channelId, load);
  return load;
}

/**
 * A message was pinned or unpinned (the server's answer to a request, or
 * `message_pin_updated`): the message in the cache, the channel's pin state
 * and a loaded list follow. A list that cannot follow is loaded again when
 * its panel is open.
 */
export function applyPinUpdate(channelId: string, messageId: string, pinnedAt: number | null, lastPinAt: number | null): void {
  useChatStore.getState().setMessagePinnedAt(channelId, messageId, pinnedAt);
  const stale = usePinStore.getState().applyPinUpdate(channelId, messageId, pinnedAt, lastPinAt, heldMessage(channelId, messageId));
  if (stale && usePinStore.getState().openChannelId === channelId) void loadPins(channelId);
}

/** Pin a message; a refusal is shown as a toast. Resolves to whether it is pinned. */
export async function pinMessage(channelId: string, messageId: string): Promise<boolean> {
  try {
    const { dm, client } = pinClient(channelId);
    const result = dm ? await client.dm.pin(channelId, messageId) : await client.channels.pin(channelId, messageId);
    applyPinUpdate(channelId, messageId, result.pinnedAt, result.lastPinAt);
    // Whoever pins has seen the pin; the server recorded it and tells the
    // user's other sessions with `pins_ack`.
    if (result.pinnedAt !== null) usePinStore.getState().markSeen(channelId, result.pinnedAt);
    return result.pinnedAt !== null;
  } catch (err) {
    useUIStore.getState().addToast(describeError(err), 'warning');
    return false;
  }
}

/** Unpin a message; a refusal is shown as a toast. Resolves to whether it is unpinned. */
export async function unpinMessage(channelId: string, messageId: string): Promise<boolean> {
  try {
    const { dm, client } = pinClient(channelId);
    const result = dm ? await client.dm.unpin(channelId, messageId) : await client.channels.unpin(channelId, messageId);
    applyPinUpdate(channelId, messageId, result.pinnedAt, result.lastPinAt);
    return result.pinnedAt === null;
  } catch (err) {
    useUIStore.getState().addToast(describeError(err), 'warning');
    return false;
  }
}

/**
 * Mark the channel's pins seen, here and on the instance that serves it, when
 * it has a pin the user has not seen. Called while the pins panel shows them.
 */
export function ackPins(channelId: string): void {
  const state = usePinStore.getState().states[channelId];
  if (!hasUnseenPins(state) || state?.lastPinAt == null) return;
  // Seen up to the newest pin now; the server's answer may move it further, never back.
  usePinStore.getState().markSeen(channelId, state.lastPinAt);
  const { dm, client } = pinClient(channelId);
  (dm ? client.dm.ackPins(channelId) : client.channels.ackPins(channelId))
    .then((result) => usePinStore.getState().markSeen(channelId, result.seenAt))
    .catch((err: unknown) => console.warn('[pins] could not record that the pins of %s were seen:', channelId, err));
}
