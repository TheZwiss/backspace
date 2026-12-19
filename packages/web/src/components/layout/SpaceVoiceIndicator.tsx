import { useTranslation } from 'react-i18next';
import type { TaggedSpace } from '../../stores/spaceStore';
import { useAnySpaceHasVoice, useSpaceHasVoice } from '../../hooks/useSpaceVoicePresence';
import { useSpaceUnreadTotal } from './SpaceUnreadBadge';

/**
 * The speaker mark in the top-right corner of a sidebar icon: someone is in
 * voice there. Same corner and geometry as `UnreadCountBadge`; the count badge
 * wins the corner, so the mark is drawn only while the space shows no count.
 */
function VoiceMark({ label }: { label: string }) {
  return (
    <span data-testid="space-voice-indicator" className="absolute -right-1.5 -top-1.5 z-10 pointer-events-none">
      <span
        aria-hidden="true"
        className="flex items-center justify-center w-[18px] h-[18px] rounded-full bg-accent-mint text-surface-base ring-2 ring-surface-base"
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
          <path d="M11 5L6 9H2V15H6L11 19V5ZM15.54 8.46C16.48 9.4 17 10.67 17 12S16.48 14.6 15.54 15.54L14.12 14.12C14.69 13.55 15 12.79 15 12S14.69 10.45 14.12 9.88L15.54 8.46ZM19.07 4.93C20.91 6.77 22 9.28 22 12C22 14.72 20.91 17.23 19.07 19.07L17.66 17.66C19.11 16.21 20 14.21 20 12C20 9.79 19.11 7.79 17.66 6.34L19.07 4.93Z" />
        </svg>
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** A space's voice mark: someone is in one of its voice channels and it shows no unread count. */
export function SpaceVoiceIndicator({ spaceId, origin }: { spaceId: string; origin: string }) {
  const { t } = useTranslation('spaces');
  const hasVoice = useSpaceHasVoice(spaceId, origin);
  const unreadTotal = useSpaceUnreadTotal(spaceId);
  if (!hasVoice || unreadTotal > 0) return null;
  return <VoiceMark label={t('sidebar.space.voiceActive')} />;
}

/** A collapsed folder's voice mark: someone is in voice in at least one of its spaces. */
export function FolderVoiceIndicator({ spaces }: { spaces: readonly TaggedSpace[] }) {
  const { t } = useTranslation('spaces');
  const hasVoice = useAnySpaceHasVoice(spaces);
  if (!hasVoice) return null;
  return <VoiceMark label={t('sidebar.folder.voiceActive')} />;
}
