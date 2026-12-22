import type { GridTile, ParticipantInfo } from '../hooks/useLiveKit';

/**
 * Which of their own tiles the user hides on their own screen. Purely local:
 * the tracks stay published and everyone else in the call sees them as before.
 */
export interface OwnViewHidden {
  /** The user's own tile: their avatar or their camera. */
  tile: boolean;
  /** The tile of the user's own screen share. */
  screen: boolean;
}

export const NOTHING_HIDDEN: Readonly<OwnViewHidden> = Object.freeze({ tile: false, screen: false });

/** Whether `tile` is one of the user's own and they hid it. */
export function isHiddenOwnTile(tile: GridTile, hidden: OwnViewHidden): boolean {
  return tile.participant.isLocal && (tile.kind === 'user' ? hidden.tile : hidden.screen);
}

/**
 * `participants` with the media of the hidden tiles taken out of the local
 * participant, for a surface that picks media rather than tiles (the floating
 * window). Matched on `isLocal`: a user id differs per instance. Returns the
 * same array when nothing is hidden.
 */
export function maskOwnMedia(participants: ParticipantInfo[], hidden: OwnViewHidden): ParticipantInfo[] {
  if (!hidden.tile && !hidden.screen) return participants;
  return participants.map((p) => {
    if (!p.isLocal) return p;
    return {
      ...p,
      ...(hidden.tile && { isCameraOn: false, videoTrack: null, lkVideoTrack: null }),
      ...(hidden.screen && {
        isScreenSharing: false,
        screenTrack: null,
        screenAudioTrack: null,
        lkScreenTrack: null,
      }),
    };
  });
}
