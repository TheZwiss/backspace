import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { DmChannel, User, UserStatus } from '@backspace/shared';
import { Avatar } from '../ui/Avatar';
import { AvatarStack } from '../ui/AvatarStack';
import { Tooltip } from '../ui/Tooltip';
import { UnreadCountBadge } from './UnreadCountBadge';
import { dmPinMenuItem } from './dmPinMenu';
import { useSpaceStore } from '../../stores/spaceStore';
import { useChatStore } from '../../stores/chatStore';
import { useUIStore } from '../../stores/uiStore';
import { useUnreadCountStore } from '../../stores/unreadCountStore';
import { useDmSidebarPinStore } from '../../stores/dmSidebarPinStore';
import { useContextMenuStore } from '../../stores/contextMenuStore';
import { useDmViewer } from '../../hooks/useDmViewer';
import { useCanonicalUserView } from '../../utils/userViewLookup';
import { isMine, userDisplayName } from '../../utils/identity';
import { formatDmHeaderName } from '../../utils/dmFormatters';
import { sidebarDmBubbleList } from '../../utils/sidebarDmBubbles';

/**
 * The DM conversations shown in the space sidebar, between the Backspace
 * button and the spaces: the pinned ones, then the unread ones
 * (`sidebarDmBubbleList`).
 */
export function SidebarDmBubbles() {
  const dmChannels = useSpaceStore((s) => s.dmChannels);
  const pins = useDmSidebarPinStore((s) => s.pins);
  const unreadChannels = useChatStore((s) => s.unreadChannels);
  const list = useMemo(() => sidebarDmBubbleList(dmChannels, pins, unreadChannels), [dmChannels, pins, unreadChannels]);
  if (list.length === 0) return null;
  return (
    <>
      {/* Sets the conversations apart from the Backspace button. Rendered only
          with bubbles, so an empty strip does not stack two dividers. */}
      <div className="w-8 h-[2px] bg-white/[0.06] rounded-full mb-1.5 shrink-0" />
      {list.map(({ dm, pinned }) => <SidebarDmBubble key={dm.id} dm={dm} pinned={pinned} />)}
    </>
  );
}

/** One bubble: a 1-on-1 shows the other person, a group its icon or members. */
function SidebarDmBubble({ dm, pinned }: { dm: DmChannel; pinned: boolean }) {
  const viewer = useDmViewer(dm.id);
  const isGroup = !!dm.ownerId;
  const otherMembers = dm.members.filter((member) => !isMine(member, viewer.origin, viewer.self));
  if (isGroup) {
    return (
      <DmBubbleFrame
        dm={dm}
        pinned={pinned}
        name={formatDmHeaderName(dm, viewer)}
        avatar={<AvatarStack members={otherMembers} origin={viewer.origin} size={40} border="channel" iconUrl={dm.icon} />}
      />
    );
  }
  const partner = otherMembers[0];
  return partner ? <OneOnOneBubble dm={dm} pinned={pinned} partner={partner} origin={viewer.origin} /> : null;
}

function OneOnOneBubble({ dm, pinned, partner, origin }: { dm: DmChannel; pinned: boolean; partner: User; origin: string }) {
  // The canonical view keeps a replicated partner's name and avatar current.
  const view = useCanonicalUserView(partner, origin);
  const name = userDisplayName(view);
  return (
    <DmBubbleFrame
      dm={dm}
      pinned={pinned}
      name={name}
      avatar={<Avatar src={view.avatar} name={name} size={40} userId={view.homeUserId ?? view.id} user={view} />}
      status={view.status}
    />
  );
}

/** The status dot's colour, as `Avatar` paints it. */
const STATUS_DOT_CLASS: Record<UserStatus, string> = {
  online: 'bg-status-online',
  idle: 'bg-status-idle',
  dnd: 'bg-status-dnd',
  offline: 'bg-status-offline',
};

/**
 * `status` is the 1-on-1 partner's presence, drawn in the bottom-right corner
 * like the federation mark on a space icon; a group has none.
 */
function DmBubbleFrame({ dm, pinned, name, avatar, status }: { dm: DmChannel; pinned: boolean; name: string; avatar: ReactNode; status?: UserStatus }) {
  const { t } = useTranslation('spaces');
  const navigate = useNavigate();
  const [isHovered, setIsHovered] = useState(false);
  const showDms = useUIStore((s) => s.showDms);
  const currentChannelId = useChatStore((s) => s.currentChannelId);
  const isUnread = useChatStore((s) => s.unreadChannels.has(dm.id));
  const origin = useSpaceStore((s) => s.channelOriginMap.get(dm.id) ?? '');
  const count = useUnreadCountStore((s) => s.counts[origin]?.[dm.id] ?? 0);
  const active = showDms && currentChannelId === dm.id;
  const openContextMenu = useContextMenuStore((s) => s.open);

  const open = () => {
    useUIStore.getState().setShowDms(true);
    useSpaceStore.getState().setCurrentSpace(null);
    useChatStore.getState().setCurrentChannel(dm.id);
    navigate(`/channels/@me/${encodeURIComponent(dm.id)}`);
  };

  const pillHeight = active ? 'h-8' : isHovered ? 'h-4' : isUnread ? 'h-2' : 'h-2 scale-0';
  const shape = active ? 'rounded-[13px]' : 'rounded-[20px] hover:rounded-[13px]';
  const showCount = isUnread && count > 0;
  const label = count > 99
    ? t('sidebar.dmUnreadMessagesOver99')
    : t('sidebar.dmUnreadMessages', { count });

  return (
    <div
      className="relative flex items-center mb-1.5 w-full justify-center"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        openContextMenu({ x: e.clientX, y: e.clientY }, [dmPinMenuItem(dm)]);
      }}
    >
      <div className="absolute -left-0 w-2 h-10 flex items-center">
        <div className={`bg-white rounded-r-full transition-all duration-200 origin-left ${pillHeight} w-1`} />
      </div>
      <Tooltip content={name} position="right" delay={300}>
        <div className="relative">
          <button
            onClick={open}
            className={`w-10 h-10 flex items-center justify-center overflow-hidden duration-200 [transition:border-radius_0.2s] ${shape}`}
            aria-label={name}
            aria-current={active ? 'page' : undefined}
          >
            {avatar}
          </button>
          {/* Outside the button: its rounded clip would cut a dot drawn by the
              avatar itself (`Avatar`'s `status`), the corner being outside the circle. */}
          {status && (
            <span
              data-testid="dm-bubble-status"
              data-status={status}
              className="absolute -bottom-0.5 -right-0.5 w-[14px] h-[14px] rounded-full bg-surface-base flex items-center justify-center pointer-events-none"
              aria-hidden="true"
            >
              <span className={`w-[8px] h-[8px] rounded-full ${STATUS_DOT_CLASS[status] ?? STATUS_DOT_CLASS.offline}`} />
            </span>
          )}
          {showCount && <UnreadCountBadge count={count} label={label} />}
          {pinned && !showCount && (
            <span className="absolute -right-1 -top-1 w-[16px] h-[16px] rounded-full bg-surface-base flex items-center justify-center pointer-events-none" aria-hidden="true">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className="text-txt-tertiary">
                <path d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z" />
              </svg>
            </span>
          )}
        </div>
      </Tooltip>
    </div>
  );
}
