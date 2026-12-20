import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MessageWithUser, User } from '@backspace/shared';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Avatar } from '../ui/Avatar';
import { formatters } from '../../i18n/formatters';
import { getChannelOrigin } from '../../stores/spaceStore';
import { pinMessage, unpinMessage } from '../../utils/pinActions';
import { useCanonicalUserView } from '../../utils/userViewLookup';
import { messageTextForPreview } from '../../utils/stickerMessages';
import { useEmojiShortcodeNames } from '../../utils/emojiShortcodes';

const FALLBACK_USER = { id: '', username: '', createdAt: 0, isAdmin: false, replicatedInstances: [] } as unknown as User;

/**
 * A pinned message in short: author, time and the start of its text, with
 * how many files it carries. The pinned messages panel lists them this way,
 * and the pin confirmation shows the message it is about.
 */
export function PinnedMessagePreview({ message, channelId, clamp = 3 }: {
  message: MessageWithUser;
  channelId: string;
  clamp?: 2 | 3;
}) {
  useEmojiShortcodeNames();
  const { t } = useTranslation(['chat']);
  const origin = getChannelOrigin(channelId);
  const author = useCanonicalUserView(message.user ?? FALLBACK_USER, origin);
  const name = author.displayName ?? author.username ?? '?';
  const text = messageTextForPreview(message.content ?? '');
  const files = message.attachments?.length ?? 0;
  return (
    <div className="flex items-start gap-2.5 min-w-0">
      <div className="flex-shrink-0 mt-0.5">
        <Avatar src={message.user ? author.avatar : undefined} name={name} size={28} user={message.user ? author : undefined} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="text-[13px] font-semibold text-txt-primary truncate">{name}</span>
          <span className="text-[10px] text-txt-tertiary flex-shrink-0">{formatters.formatDateTime(message.createdAt)}</span>
        </div>
        {text && (
          <div className={`text-[13px] text-txt-secondary leading-[1.4] break-words mt-0.5 ${clamp === 2 ? 'line-clamp-2' : 'line-clamp-3'}`}>
            {text}
          </div>
        )}
        {files > 0 && (
          <div className="text-[11px] text-txt-tertiary mt-1">{t('chat:pins.attachments', { count: files })}</div>
        )}
      </div>
    </div>
  );
}

/**
 * The confirmation before a pin or an unpin, showing the message. The caller
 * opens it on a plain click; a Shift-click skips it, as the hint says.
 */
export function PinConfirmDialog({ mode, message, channelId, isDm, onClose }: {
  mode: 'pin' | 'unpin' | null;
  message: MessageWithUser;
  channelId: string;
  isDm: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(['chat']);
  const [busy, setBusy] = useState(false);
  if (mode === null) return null;

  const confirm = async () => {
    setBusy(true);
    await (mode === 'pin' ? pinMessage(channelId, message.id) : unpinMessage(channelId, message.id));
    setBusy(false);
    onClose();
  };

  return (
    <ConfirmDialog
      isOpen
      onClose={onClose}
      onConfirm={confirm}
      loading={busy}
      variant={mode === 'pin' ? 'primary' : 'danger'}
      title={t(mode === 'pin' ? 'chat:pins.confirmPin.title' : 'chat:pins.confirmUnpin.title')}
      confirmLabel={t(mode === 'pin' ? 'chat:pins.confirmPin.action' : 'chat:pins.confirmUnpin.action')}
      description={(
        <div className="flex flex-col gap-3">
          <span>
            {mode === 'pin'
              ? t(isDm ? 'chat:pins.confirmPin.descriptionDm' : 'chat:pins.confirmPin.description')
              : t('chat:pins.confirmUnpin.description')}
          </span>
          <div className="rounded-lg bg-surface-channel/60 border border-white/[0.06] px-3 py-2.5">
            <PinnedMessagePreview message={message} channelId={channelId} />
          </div>
          <span className="text-[12px] text-txt-tertiary">{t('chat:pins.shiftHint')}</span>
        </div>
      )}
    />
  );
}
