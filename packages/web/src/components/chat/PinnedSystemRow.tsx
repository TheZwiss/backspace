import { Trans, useTranslation } from 'react-i18next';
import { usePinStore } from '../../stores/pinStore';
import { useMessageJump } from './messageJumpContext';
import { PinIcon } from './PinIcon';

/**
 * The timeline row of a pin's system message, in a space channel or a DM:
 * "<actor> pinned a message to this channel. See all pinned messages." The
 * first link jumps to the pinned message (it may since have been unpinned or
 * deleted; the jump then says it is gone), the second opens the channel's
 * pinned messages.
 */
export function PinnedSystemRow({ channelId, messageId, actorName, isDm }: {
  channelId: string;
  messageId: string;
  actorName: string;
  isDm: boolean;
}) {
  const { t } = useTranslation(['chat']);
  const jumpToMessage = useMessageJump();
  const link = 'text-txt-secondary font-medium hover:underline hover:text-txt-primary cursor-pointer';
  return (
    <div className="flex items-center justify-center gap-1.5 py-1 px-4 select-none">
      <PinIcon size={14} className="text-txt-tertiary flex-shrink-0" />
      <span className="text-xs text-txt-tertiary">
        <Trans
          t={t}
          i18nKey={isDm ? 'chat:pins.systemDm' : 'chat:pins.system'}
          values={{ actor: actorName }}
          components={{
            actor: <span className="text-txt-secondary font-medium" />,
            message: jumpToMessage
              ? <button type="button" className={link} onClick={() => jumpToMessage(messageId)} />
              : <span className="text-txt-secondary font-medium" />,
            all: <button type="button" className={link} onClick={() => usePinStore.getState().openPanel(channelId)} />,
          }}
        />
      </span>
    </div>
  );
}
