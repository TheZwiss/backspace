import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { User } from '@backspace/shared';
import type { AnchorRect } from '../../hooks/useFloatingPosition';
import { isMe } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import type { ContextMenuItem } from '../../stores/contextMenuStore';
import { useUIStore, type ProfileMemberContext } from '../../stores/uiStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { resolveChannelUser } from '../../utils/channelUser';
import { dmCallChannelId } from '../../utils/dmCall';
import { openDirectMessage } from '../../utils/openDirectMessage';
import { runMemberAction } from '../layout/memberMenu/memberSocialActions';

/** Someone met in a channel, as the instance at `origin` issued their row. */
export interface ChannelPerson {
  user: User;
  origin: string;
  /** Their membership in the channel's space, for the profile's roles. Null outside one. */
  member: ProfileMemberContext | null;
}

/**
 * Who `userId` is in the channel `channelId`. `known` is the answer when the
 * channel's roster has none: a voice participant of a DM call (`channelId`
 * null), the author of a message who has left, or a channel of a space whose
 * roster is not the loaded one. Null when neither names them.
 */
export function resolveChannelPerson(
  channelId: string | null,
  userId: string,
  known?: { user: User | null; origin: string },
): ChannelPerson | null {
  const found = channelId ? resolveChannelUser(channelId, userId) : null;
  if (found) {
    return {
      user: found.user,
      origin: found.origin,
      member: found.member ? { spaceId: found.member.spaceId, userId: found.member.userId } : null,
    };
  }
  return known?.user ? { user: known.user, origin: known.origin, member: null } : null;
}

/**
 * Builds the items the voice menus and the message author menu start with:
 * "View profile" and "Send message", then a separator from what the menu adds
 * after them. Empty for the signed-in user and for someone the client cannot
 * identify. "Send message" is left out for a deleted account, which the
 * server refuses, and where `message` is false.
 *
 * Sending a message leaves the voice session alone. It leaves fullscreen,
 * where the conversation would not show, and opens the chat panel when the
 * conversation is the DM call's own, whose page is the call.
 */
export function usePersonMenu() {
  const { t } = useTranslation(['spaces', 'social']);
  const navigate = useNavigate();

  return useCallback((person: ChannelPerson | null, anchor: AnchorRect, { message = true } = {}): ContextMenuItem[] => {
    if (!person || isMe(person.user, person.origin)) return [];
    const { user, origin, member } = person;

    const openConversation = async () => {
      const channelId = await openDirectMessage(user, origin);
      const ui = useUIStore.getState();
      const call = useVoiceStore.getState().activeDmCall;
      ui.setVoiceFullscreen(false);
      ui.setShowDms(true);
      if (call && dmCallChannelId(call) === channelId && !ui.voiceChatOpen) ui.toggleVoiceChat();
      if (ui.isMobile && useChatStore.getState().currentChannelId === channelId) {
        // The route already names the conversation, so navigating would not
        // bring its screen above the call's.
        ui.pushMobileScreen('channel-chat', { channelId, spaceId: '@me' });
      } else {
        navigate(`/channels/@me/${channelId}`);
      }
    };

    return [
      {
        key: 'profile',
        type: 'action',
        label: t('spaces:members.menu.profile'),
        onClick: () => useUIStore.getState().openUserProfile(user, origin, anchor, 'right', member ?? undefined),
      },
      {
        key: 'message',
        type: 'action',
        label: t('social:profile.sendMessage'),
        hidden: !message || user.isDeleted === true,
        onClick: () => { void runMemberAction(openConversation); },
      },
      { key: 'person-sep', type: 'separator' },
    ];
  }, [t, navigate]);
}
