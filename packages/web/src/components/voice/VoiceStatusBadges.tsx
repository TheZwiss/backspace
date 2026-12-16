import { useTranslation } from 'react-i18next';
import { useVoiceStore } from '../../stores/voiceStore';
import { useSpaceStore } from '../../stores/spaceStore';
import type { ParticipantInfo } from '../../hooks/useLiveKit';

/** What a participant's voice badges show. */
export interface VoiceStatusBadgeState {
  /** Mic off, by the participant or by moderation. */
  muted: boolean;
  /** The mute comes from the space (space mute/deafen, or no SPEAK permission): amber instead of rose. */
  mutedByModeration: boolean;
  deafened: boolean;
  /** The deafen comes from the space: amber instead of rose. */
  deafenedByModeration: boolean;
  /** A remote participant's camera is on. */
  cameraOn: boolean;
  /** The viewer chose not to watch that camera. */
  cameraUnwatched: boolean;
  /** The viewer muted this remote participant for themselves. */
  locallyMuted: boolean;
  /** At least one badge shows. */
  any: boolean;
}

/**
 * Resolves the voice badges of a participant tile. Space enforcement is read
 * against the space of the voice channel the viewer is in, keyed by the
 * participant's id on that instance (`participant.userId`).
 */
export function useVoiceStatusBadges(participant: ParticipantInfo): VoiceStatusBadgeState {
  const isDeafened = useVoiceStore((s) => s.isDeafened);
  const currentVoiceChannelId = useVoiceStore((s) => s.currentVoiceChannelId);
  const spaceMutedUserIds = useVoiceStore((s) => s.spaceMutedUserIds);
  const spaceDeafenedUserIds = useVoiceStore((s) => s.spaceDeafenedUserIds);
  const permissionMutedUserIds = useVoiceStore((s) => s.permissionMutedUserIds);
  const unwatchedCameras = useVoiceStore((s) => s.unwatchedCameras);
  const participantMutes = useVoiceStore((s) => s.participantMutes);
  const spaceId = useSpaceStore((s) => currentVoiceChannelId ? s.channelToSpaceMap.get(currentVoiceChannelId) : null);

  const { isLocal, userId } = participant;
  const isSpaceMuted = spaceId ? spaceMutedUserIds.has(`${spaceId}:${userId}`) : false;
  const isSpaceDeafened = spaceId ? spaceDeafenedUserIds.has(`${spaceId}:${userId}`) : false;
  const isPermissionMuted = spaceId ? permissionMutedUserIds.has(`${spaceId}:${userId}`) : false;

  const muted = participant.isMuted || isSpaceMuted || isSpaceDeafened || isPermissionMuted;
  const deafened = (isLocal ? isDeafened : participant.isDeafened) || isSpaceDeafened;
  const cameraOn = !isLocal && participant.isCameraOn;
  const locallyMuted = !isLocal && (participantMutes.get(userId) ?? false);

  return {
    muted,
    mutedByModeration: isSpaceMuted || isSpaceDeafened || isPermissionMuted,
    deafened,
    deafenedByModeration: isSpaceDeafened,
    cameraOn,
    cameraUnwatched: unwatchedCameras.has(userId),
    locallyMuted,
    any: muted || deafened || cameraOn || locallyMuted,
  };
}

/**
 * The mute / deafen / camera / locally-muted badges of a participant tile,
 * shared by `VoiceUser` and by a `StreamTile` that stands for its sharer.
 * Renders the badges only; the caller owns the surrounding row.
 */
export function VoiceStatusBadges({ badges }: { badges: VoiceStatusBadgeState }) {
  const { t } = useTranslation(['voice', 'common']);
  return (
    <>
      {badges.muted && (
        <div data-testid="voice-badge-muted" className={`w-5 h-5 ${badges.mutedByModeration ? 'bg-accent-amber/90' : 'bg-accent-rose/90'} rounded-full flex items-center justify-center`}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="white">
            <path d="M12 2C10.9 2 10 2.9 10 4V12C10 13.1 10.9 14 12 14C13.1 14 14 13.1 14 12V4C14 2.9 13.1 2 12 2Z" />
            <line
              x1="3"
              y1="3"
              x2="21"
              y2="21"
              stroke="white"
              strokeWidth="2"
            />
          </svg>
        </div>
      )}
      {badges.deafened && (
        <div data-testid="voice-badge-deafened" className={`w-5 h-5 ${badges.deafenedByModeration ? 'bg-accent-amber/90' : 'bg-accent-rose/90'} rounded-full flex items-center justify-center`}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="white">
            <path d="M12 3c-4.97 0-9 4.03-9 9v7c0 1.1.9 2 2 2h2v-7H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-2v7h2c1.1 0 2-.9 2-2v-7c0-4.97-4.03-9-9-9z" />
            <line
              x1="3"
              y1="3"
              x2="21"
              y2="21"
              stroke="white"
              strokeWidth="2"
            />
          </svg>
        </div>
      )}
      {badges.cameraOn && (
        <div data-testid="voice-badge-camera" className="w-5 h-5 bg-white/20 rounded-full flex items-center justify-center">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="white">
            <path d="M17 10.5V7c0-.55-.45-1-1-1H2c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h14c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
            {badges.cameraUnwatched && (
              <line x1="1" y1="1" x2="23" y2="23" stroke="white" strokeWidth="2" strokeLinecap="round" />
            )}
          </svg>
        </div>
      )}
      {badges.locallyMuted && (
        <div data-testid="voice-badge-locally-muted" className="w-5 h-5 bg-white/20 rounded-full flex items-center justify-center" title={t('voice:badges.locallyMuted')}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="white">
            <path d="M3 9v6h4l5 5V4L7 9H3z" />
            <line x1="17" y1="7" x2="23" y2="13" stroke="white" strokeWidth="2" strokeLinecap="round" />
            <line x1="23" y1="7" x2="17" y2="13" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </>
  );
}
