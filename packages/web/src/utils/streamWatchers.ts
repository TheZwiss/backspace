/**
 * Who is watching a screen share, as this client knows it.
 *
 * `voiceStore.streamWatchers` maps a sharer's LiveKit identity to the LiveKit
 * identities of its viewers (filled from `stream_watch` pings, see
 * `streamWatchProtocol.ts`). Only the sharer's own client hears every ping
 * from the start of its share, so only its own entry is complete; a client
 * that joined the room mid-share never heard the earlier pings. The UI
 * therefore lists viewers for the local share only.
 */
interface WatcherCandidate {
  identity: string;
  isLocal: boolean;
}

/**
 * The participants watching `sharerIdentity`'s share, in the room's
 * participant order (stable, so the list does not reshuffle as pings arrive).
 * Identities with no listed participant are skipped: a viewer that left is
 * evicted from the set on its disconnect, so one missing here is a ping that
 * raced ahead of the participant list and shows up on the next update. The
 * local participant is never a watcher of anything it lists.
 */
export function streamWatchersOf<P extends WatcherCandidate>(
  sharerIdentity: string,
  streamWatchers: ReadonlyMap<string, ReadonlySet<string>>,
  participants: readonly P[],
): P[] {
  const watchers = streamWatchers.get(sharerIdentity);
  if (!watchers || watchers.size === 0) return [];
  return participants.filter((p) => !p.isLocal && p.identity !== sharerIdentity && watchers.has(p.identity));
}
