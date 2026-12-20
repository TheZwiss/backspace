import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { MessageWithUser } from '@backspace/shared';
import { useFloatingPosition } from '../../hooks/useFloatingPosition';
import { hasUnseenPins, usePinStore } from '../../stores/pinStore';
import { ackPins, loadPins, pinsSupportedIn, unpinMessage } from '../../utils/pinActions';
import { useSpaceStore } from '../../stores/spaceStore';
import { hasPermissionBit, PermissionBits } from '../../utils/permissions';
import { PinIcon } from './PinIcon';
import { PinConfirmDialog, PinnedMessagePreview } from './PinConfirmDialog';

/**
 * Whether the user may pin and unpin in `channelId` (a space channel or a
 * DM), and whether its instance handles pins at all. In a space channel it
 * takes PIN_MESSAGES there; in a DM any member may, except in a 1-on-1 whose
 * partner was deleted (`readOnlyDm`), which takes no changes. Pins belong to
 * text conversations: a voice channel's chat has none.
 */
export function usePinPermissions(channelId: string, isDm: boolean, readOnlyDm = false): { supported: boolean; canPin: boolean } {
  const supported = usePinStore((s) => pinsSupportedIn(s.hosts, channelId));
  const isVoice = useSpaceStore((s) => !isDm && s.voiceChannelIds.has(channelId));
  const perms = useSpaceStore((s) => s.channelPermissions.get(channelId));
  if (!supported || isVoice) return { supported: false, canPin: false };
  const canPin = isDm ? !readOnlyDm : hasPermissionBit(perms, PermissionBits.PIN_MESSAGES);
  return { supported: true, canPin };
}

/**
 * The header's pin button: opens the channel's pinned messages, with a dot
 * while the channel has a pin the user has not seen. Hidden when the
 * channel's instance does not handle pins.
 */
export const PinsButton = React.forwardRef<HTMLButtonElement, { channelId: string; isDm: boolean; className?: string }>(
  function PinsButton({ channelId, isDm, className }, ref) {
    const { t } = useTranslation(['chat']);
    const { supported } = usePinPermissions(channelId, isDm);
    const open = usePinStore((s) => s.openChannelId === channelId);
    const unseen = usePinStore((s) => hasUnseenPins(s.states[channelId]));
    const toggle = usePinStore((s) => s.togglePanel);
    if (!supported) return null;
    return (
      <button
        ref={ref}
        type="button"
        onClick={() => toggle(channelId)}
        aria-pressed={open}
        aria-label={unseen ? t('chat:pins.buttonUnseen') : t('chat:pins.button')}
        title={t('chat:pins.button')}
        className={className ?? `relative w-8 h-8 flex items-center justify-center transition-colors rounded-[6px] ${open ? 'text-txt-primary bg-interactive-active' : 'text-txt-tertiary hover:text-txt-primary hover:bg-interactive-hover'}`}
      >
        <PinIcon size={22} />
        {unseen && (
          <span className="absolute bottom-[5px] right-[5px] w-2 h-2 rounded-full bg-accent-rose ring-2 ring-surface-chat" aria-hidden="true" />
        )}
      </button>
    );
  },
);

function PinnedRow({ message, channelId, canUnpin, onJump, onUnpin }: {
  message: MessageWithUser;
  channelId: string;
  canUnpin: boolean;
  onJump: (messageId: string) => void;
  onUnpin: (message: MessageWithUser, skipConfirm: boolean) => void;
}) {
  const { t } = useTranslation(['chat']);
  return (
    <div className="group/pin relative mx-2 my-1.5 rounded-lg bg-surface-channel/40 border border-white/[0.05] px-3 py-2.5 hover:bg-surface-channel/70 transition-colors">
      <PinnedMessagePreview message={message} channelId={channelId} />
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover/pin:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={() => onJump(message.id)}
          className="glass-pill px-2 py-0.5 rounded-md text-[11.5px] font-medium text-txt-secondary hover:text-txt-primary hover:bg-interactive-hover transition-colors"
        >
          {t('chat:pins.jump')}
        </button>
        {canUnpin && (
          <button
            type="button"
            onClick={(e) => onUnpin(message, e.shiftKey)}
            aria-label={t('chat:pins.unpin')}
            title={t('chat:pins.unpin')}
            className="glass-pill w-6 h-6 flex items-center justify-center rounded-md text-txt-tertiary hover:text-accent-rose hover:bg-interactive-hover transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The pinned messages of a channel or DM, newest pin first, in a popover
 * under the header's pin button (docs/systems/websocket.md, "Pinned
 * messages"). Opening it marks the channel's pins seen. Each row jumps to its
 * message, and members who may pin can unpin from here.
 */
export function PinnedMessagesPopover({ anchorRef, channelId, isDm, readOnlyDm = false, onJumpToMessage }: {
  anchorRef: React.RefObject<HTMLElement | null>;
  channelId: string;
  isDm: boolean;
  readOnlyDm?: boolean;
  onJumpToMessage: (messageId: string) => void;
}) {
  const { t } = useTranslation(['chat', 'common']);
  const open = usePinStore((s) => s.openChannelId === channelId);
  const list = usePinStore((s) => s.lists[channelId]);
  const state = usePinStore((s) => s.states[channelId]);
  const close = () => usePinStore.getState().openPanel(null);
  const { canPin } = usePinPermissions(channelId, isDm, readOnlyDm);
  // The message whose unpin awaits confirmation. The dialog lives in its own
  // portal, so while it is open a click in it is not a click outside.
  const [confirmUnpin, setConfirmUnpin] = useState<MessageWithUser | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const { style } = useFloatingPosition(anchorRef, popoverRef, { placement: 'bottom', offset: 8, enabled: open });

  // Load on open, again after a change the list could not follow, and mark
  // the pins seen while the panel shows them.
  useEffect(() => {
    if (!open) return;
    const current = usePinStore.getState().lists[channelId];
    if (!current || current.status === 'failed' || (current.status === 'loaded' && current.stale)) {
      void loadPins(channelId);
    }
  }, [open, channelId]);
  useEffect(() => {
    if (open) ackPins(channelId);
  }, [open, channelId, state?.lastPinAt]);

  // The panel belongs to one channel: it closes when another one opens.
  useEffect(() => () => {
    if (usePinStore.getState().openChannelId === channelId) usePinStore.getState().openPanel(null);
  }, [channelId]);

  useEffect(() => {
    if (!open || confirmUnpin) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, anchorRef, confirmUnpin]);

  if (!open) return null;

  const messages = list?.messages ?? [];
  const loading = (!list || list.status === 'loading') && messages.length === 0;
  const failed = list?.status === 'failed' && messages.length === 0;

  return createPortal(
    <div
      ref={popoverRef}
      style={style}
      role="dialog"
      aria-label={t('chat:pins.title')}
      className="w-[420px] max-w-[calc(100*var(--app-vw)-32px)] max-h-[min(520px,calc(100*var(--app-vh)-96px))] glass rounded-lg shadow-xl flex flex-col animate-fade-in z-50"
    >
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/[0.07]">
        <PinIcon size={18} className="text-txt-tertiary" />
        <span className="text-[14px] font-semibold text-txt-primary flex-1">{t('chat:pins.title')}</span>
        <button
          type="button"
          onClick={close}
          aria-label={t('common:actions.close')}
          className="w-6 h-6 flex items-center justify-center rounded-md text-txt-tertiary hover:text-txt-primary hover:bg-interactive-hover transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 py-1">
        {loading && (
          <div className="flex items-center justify-center py-8" role="status" aria-label={t('common:states.loading')}>
            <div className="w-5 h-5 border-2 border-txt-tertiary border-t-transparent rounded-full animate-spin" />
          </div>
        )}
        {failed && (
          <div className="flex flex-col items-center gap-2 py-8 px-4 text-center">
            <span className="text-txt-tertiary text-[13px]">{t('chat:pins.loadFailed')}</span>
            <button
              type="button"
              onClick={() => void loadPins(channelId)}
              className="text-[13px] text-accent-primary hover:text-accent-primary-hover font-medium"
            >
              {t('common:actions.retry')}
            </button>
          </div>
        )}
        {!loading && !failed && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 px-6 text-center gap-2">
            <PinIcon size={36} className="text-txt-tertiary/50" />
            <span className="text-txt-tertiary text-[13px]">{t(isDm ? 'chat:pins.emptyDm' : 'chat:pins.empty')}</span>
          </div>
        )}
        {messages.map((message) => (
          <PinnedRow
            key={message.id}
            message={message}
            channelId={channelId}
            canUnpin={canPin}
            onJump={(id) => { close(); onJumpToMessage(id); }}
            onUnpin={(target, skipConfirm) => {
              if (skipConfirm) void unpinMessage(channelId, target.id);
              else setConfirmUnpin(target);
            }}
          />
        ))}
      </div>
      {confirmUnpin && (
        <PinConfirmDialog
          mode="unpin"
          message={confirmUnpin}
          channelId={channelId}
          isDm={isDm}
          onClose={() => setConfirmUnpin(null)}
        />
      )}
    </div>,
    document.body,
  );
}
