import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSpaceStore } from '../../stores/spaceStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface VoiceJoinConfirmDialogProps {
  /** The voice channel to confirm joining; null keeps the dialog closed. */
  channelId: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before joining a voice channel after a single click in the desktop
 * sidebar (see `useVoiceChannelClick`). Says what the join leaves behind: the
 * DM call or the voice channel the user is in.
 */
export function VoiceJoinConfirmDialog({ channelId, onConfirm, onCancel }: VoiceJoinConfirmDialogProps) {
  const { t } = useTranslation(['voice']);
  const channel = useSpaceStore((s) => (channelId ? s.channels.find((c) => c.id === channelId) : undefined));
  const currentVoiceChannelId = useVoiceStore((s) => s.currentVoiceChannelId);
  const hasDmCall = useVoiceStore((s) => s.activeDmCall !== null);

  // The channel can disappear while the dialog is open (deleted, or the user
  // switched space). Close instead of leaving a stale request that would
  // reopen when the channel list comes back.
  const missing = channelId !== null && !channel;
  useEffect(() => {
    if (missing) onCancel();
  }, [missing, onCancel]);

  if (!channel) return null;

  // One wording whether the channel left is in this space or another: only
  // the selected space's channels are loaded, so a name would show for one
  // case and not the other.
  const isSwitching = currentVoiceChannelId !== null && currentVoiceChannelId !== channel.id;
  let description: string;
  if (hasDmCall) {
    description = t('voice:joinConfirm.leaveCall');
  } else if (isSwitching) {
    description = t('voice:joinConfirm.leaveCurrentChannel');
  } else {
    description = t('voice:joinConfirm.description');
  }

  return (
    <ConfirmDialog
      isOpen
      onClose={onCancel}
      onConfirm={onConfirm}
      title={t('voice:joinConfirm.title', { channel: channel.name })}
      description={description}
      confirmLabel={t('voice:joinConfirm.confirm')}
      variant="primary"
    />
  );
}
