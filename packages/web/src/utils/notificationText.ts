import { splitMentions } from './mentionTokens';
import { replaceEmojiShortcodesInMarkdownSource } from './emojiShortcodes';
import { resolveChannelUser } from './channelUser';
import { spaceMemberName } from './identity';
import { useSpaceStore } from '../stores/spaceStore';
import i18n from '../i18n';

/** The most characters an OS notification's text carries. */
const MAX_NOTIFICATION_TEXT = 100;

/** Markdown marks dropped from the text, which a notification shows as plain text. */
const MARKDOWN_MARKS = /[*_~`>#\-[\]]/g;

/**
 * One line of message text for an OS notification raised by the open client
 * (sounds.md, "OS notifications"): mentions read as names, as in the message
 * itself and in the server's Web Push, rather than as `<@id>` tokens.
 *
 * - `<@id>` is `@` and the name the channel's people know them by
 *   (`resolveChannelUser`: the member's nickname in a space, else their
 *   display name), or the unknown-user label.
 * - `<@&id>` is `@` and the role's name in the channel's space, or the
 *   unknown-role label. `@everyone` and `@here` stay as written.
 * - Everything else loses its Markdown marks and has `:shortcode:` emoji
 *   replaced, mention names being left as they are.
 */
export function notificationMessageText(content: string, channelId: string): string {
  const spaceId = useSpaceStore.getState().channelToSpaceMap.get(channelId);
  const text = splitMentions(content).map((part) => {
    switch (part.kind) {
      case 'text':
        return replaceEmojiShortcodesInMarkdownSource(part.text).replace(MARKDOWN_MARKS, '');
      case 'user': {
        const resolved = resolveChannelUser(channelId, part.userId);
        return `@${resolved ? spaceMemberName(resolved.member, resolved.user) : i18n.t('chat:message.mention.unknownUser')}`;
      }
      case 'role': {
        const role = spaceId === undefined
          ? undefined
          : useSpaceStore.getState().roles.find((candidate) => candidate.id === part.roleId && candidate.spaceId === spaceId);
        // The @everyone role is stored with its "@" in the name.
        return `@${role ? role.name.replace(/^@/, '') : i18n.t('chat:message.mention.unknownRole')}`;
      }
      case 'everyone':
        return part.token;
    }
  }).join('');
  return text.slice(0, MAX_NOTIFICATION_TEXT);
}
