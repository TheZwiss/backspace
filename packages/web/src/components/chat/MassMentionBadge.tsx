import React from 'react';
import { useTranslation } from 'react-i18next';
import { OWNER_MENTION_ID, type MassMentionKeyword } from '@backspace/shared/src/mentions';
import { selectChannelSpace, useSpaceStore } from '../../stores/spaceStore';
import { useOwnerGroupName } from '../../utils/ownerGroupName';
import { ownerColor } from '../../utils/memberGroups';

/** `@everyone` / `@here`, and a role with no colour of its own. */
const ACCENT_COLOR = '#7c6cf6';
/** A role token this client cannot place in the channel's space. */
const UNRESOLVED_COLOR = '#a0a0aa';
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** The badge's background: its colour at 10% (a hex colour, or a CSS colour such as the owner's default rose). */
function tint(color: string): string {
  return HEX_COLOR.test(color) ? color + '1a' : `color-mix(in srgb, ${color} 10%, transparent)`;
}

type MassMentionBadgeProps =
  | { keyword: MassMentionKeyword; roleId?: undefined; channelId: string | null }
  | { roleId: string; keyword?: undefined; channelId: string | null };

/**
 * `@everyone`, `@here` or a role mention (`<@&id>`) as a label. These name a
 * group, not a person, so unlike `MentionBadge` there is no profile to open.
 * A role resolves among the roles of the channel's own space; a role this
 * client does not know there shows the unknown-role label. The owner group
 * (`<@&owner>`) shows the owner title and the owner's colour.
 */
export const MassMentionBadge = React.memo(function MassMentionBadge({ keyword, roleId, channelId }: MassMentionBadgeProps) {
  const { t } = useTranslation('chat');
  const role = useSpaceStore((s) => {
    if (roleId === undefined || !channelId) return undefined;
    const spaceId = s.channelToSpaceMap.get(channelId);
    return spaceId === undefined ? undefined : s.roles.find((r) => r.id === roleId && r.spaceId === spaceId);
  });
  const ownerSpace = useSpaceStore((s) => (roleId === OWNER_MENTION_ID && channelId ? selectChannelSpace(s, channelId) : undefined));
  const ownerName = useOwnerGroupName(ownerSpace);

  let label: string;
  let color: string;
  if (keyword !== undefined) {
    label = keyword;
    color = ACCENT_COLOR;
  } else if (ownerSpace) {
    label = ownerName;
    color = ownerColor(ownerSpace);
  } else if (role) {
    // The @everyone role is stored with its "@" in the name.
    label = role.name.replace(/^@/, '');
    color = HEX_COLOR.test(role.color) ? role.color : ACCENT_COLOR;
  } else {
    label = t('message.mention.unknownRole');
    color = UNRESOLVED_COLOR;
  }

  return (
    <span className="inline-flex items-center rounded-[3px] px-[2px] font-medium" style={{ color, backgroundColor: tint(color) }}>
      @{label}
    </span>
  );
});
