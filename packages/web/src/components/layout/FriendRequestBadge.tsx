import { useTranslation } from 'react-i18next';
import { useSocialStore, isIncomingRequest } from '../../stores/socialStore';
import { UnreadCountBadge } from './UnreadCountBadge';

/**
 * The count on the Backspace button of the space sidebar: friend requests
 * waiting for the user's answer, from every connected instance. The list
 * holds one entry per person, so a request mirrored on several instances
 * counts once. Unread DMs have their own bubbles (`SidebarDmBubbles`).
 */
export function FriendRequestBadge() {
  const { t } = useTranslation('spaces');
  const count = useSocialStore((s) => s.requests.filter((r) => r.status === 'pending' && isIncomingRequest(r)).length);
  if (count === 0) return null;
  const label = count > 99 ? t('sidebar.friendRequestsOver99') : t('sidebar.friendRequests', { count });
  return <UnreadCountBadge count={count} label={label} />;
}
