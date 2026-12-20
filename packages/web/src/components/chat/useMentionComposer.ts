import { useCallback, useMemo, useState, type RefObject, type ChangeEvent, type KeyboardEvent } from 'react';
import { OWNER_MENTION_ID } from '@backspace/shared/src/mentions';
import { useComposerStore } from '../../stores/composerStore';
import { selectChannelSpace, useSpaceStore } from '../../stores/spaceStore';
import {
  filterMentionCandidates,
  useChannelMentionCandidates,
  useChannelUserResolver,
} from '../../utils/channelUser';
import { spaceMemberName } from '../../utils/identity';
import { hostKeepsOwnerDisplay, ownerColor, ownerDisplayOf } from '../../utils/memberGroups';
import { useOwnerGroupName } from '../../utils/ownerGroupName';
import { hasPermissionBit, PermissionBits } from '../../utils/permissions';
import { composerMentions, mentionInsertion, roleMentionInsertion, type ComposerMentions } from './composerMentions';
import { filterRoleMentionCandidates, isRoleCandidate, type MentionCandidate } from './roleMentionCandidates';

interface MentionState {
  query: string;
  /** Draft offset of the typed `@`. */
  startIndex: number;
  selectedIndex: number;
}

interface Options {
  channelId: string;
  draftText: string;
  textareaRef: RefObject<HTMLTextAreaElement>;
}

/**
 * The composer's mention handling: the picker's state and keys, and the map
 * between the stored draft (wire `<@id>` and `<@&id>` tokens) and the text the
 * textarea shows (`@name`). The draft stays in wire form; every other composer feature
 * works on it and converts textarea offsets with `mentionModel`.
 */
export function useMentionComposer({ channelId, draftText, textareaRef }: Options) {
  const [mentionState, setMentionState] = useState<MentionState | null>(null);
  const setDraft = useComposerStore((s) => s.setDraft);
  const mentionCandidates = useChannelMentionCandidates(channelId);
  // Labels come from the channel's people, as the sent message's badges do,
  // so a DM shows its own members (the signed-in user included) and never the
  // roster of the space loaded last.
  const resolveUser = useChannelUserResolver(channelId);
  // Role labels come from the channel's own space, as MassMentionBadge
  // resolves them in the sent message; a DM has none.
  const spaceId = useSpaceStore((s) => s.channelToSpaceMap.get(channelId));
  const roles = useSpaceStore((s) => s.roles);
  const space = useSpaceStore((s) => selectChannelSpace(s, channelId));
  const ownerName = useOwnerGroupName(space);
  // The server's rule (requiresMentionEveryone): any role with
  // MENTION_EVERYONE in this channel, the mentionable ones without it.
  const canMentionAnyRole = useSpaceStore((s) => hasPermissionBit(s.channelPermissions.get(channelId), PermissionBits.MENTION_EVERYONE));
  const modelFor = useCallback(
    (value: string): ComposerMentions =>
      composerMentions(
        value,
        (userId) => {
          const found = resolveUser(userId);
          // The name the sent message's MentionBadge shows: the space
          // nickname where there is one.
          return found ? spaceMemberName(found.member, found.user) : null;
        },
        (roleId) => {
          if (roleId === OWNER_MENTION_ID) return space ? ownerName : null;
          const role = spaceId === undefined ? undefined : roles.find((r) => r.id === roleId && r.spaceId === spaceId);
          return role ? role.name.replace(/^@/, '') : null;
        },
      ),
    [resolveUser, spaceId, roles, space, ownerName],
  );
  const mentionModel = useMemo(() => modelFor(draftText), [modelFor, draftText]);
  // The popover's rows, members then groups; keyboard navigation indexes the
  // same list. A DM has no space, so no groups.
  const mentionMatches = useMemo((): MentionCandidate[] => {
    if (!mentionState) return [];
    const members = filterMentionCandidates(mentionCandidates, mentionState.query);
    if (spaceId === undefined) return members;
    const owner = space && hostKeepsOwnerDisplay(space)
      ? { name: ownerName, color: ownerColor(space), mentionable: ownerDisplayOf(space).mentionable }
      : null;
    return [...members, ...filterRoleMentionCandidates(roles, spaceId, owner, canMentionAnyRole, mentionState.query)];
  }, [mentionCandidates, mentionState, spaceId, space, ownerName, roles, canMentionAnyRole]);

  const selectMention = useCallback(
    (candidate: MentionCandidate) => {
      if (!mentionState) return;
      const textarea = textareaRef.current;
      const cursorPos = textarea ? mentionModel.toWire(textarea.selectionStart, true) : draftText.length;
      const before = draftText.slice(0, mentionState.startIndex);
      const after = draftText.slice(cursorPos);
      const insertion = isRoleCandidate(candidate) ? roleMentionInsertion(candidate.roleId) : mentionInsertion(candidate.userId);
      const newContent = before + insertion + after;
      setDraft(channelId, newContent);
      setMentionState(null);

      // Restore cursor position after React re-renders
      const newCursorPos = modelFor(newContent).toDisplay(before.length + insertion.length);
      requestAnimationFrame(() => {
        if (textarea) {
          textarea.focus();
          textarea.selectionStart = newCursorPos;
          textarea.selectionEnd = newCursorPos;
        }
      });
    },
    [mentionState, draftText, setDraft, channelId, mentionModel, modelFor, textareaRef],
  );

  const handleMentionKey = (e: KeyboardEvent): boolean => {
    // Mention popover keyboard navigation
    if (mentionState && mentionMatches.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionState((prev) =>
          prev ? { ...prev, selectedIndex: Math.min(prev.selectedIndex + 1, mentionMatches.length - 1) } : null,
        );
        return true;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionState((prev) =>
          prev ? { ...prev, selectedIndex: Math.max(prev.selectedIndex - 1, 0) } : null,
        );
        return true;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const selected = mentionMatches[mentionState.selectedIndex];
        if (selected) selectMention(selected);
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionState(null);
        return true;
      }
    }

    return false;
  };

  /** The textarea changed: store the draft it now means and open or close the picker. */
  const updateMention = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    const { value, wireCursor } = mentionModel.update(e.target.value, e.target.selectionStart);
    const shown = modelFor(value);
    // When the edit touched a mention, the whole token went and the shown text
    // is not what the textarea holds. React then writes the new text and the
    // browser puts the caret at the end; put it back at the edit. An ordinary
    // edit leaves the caret alone, so the keyboard's own state is not reset,
    // and a running IME composition is never interrupted.
    if (shown.text !== e.target.value && !(e.nativeEvent as InputEvent).isComposing) {
      const caret = shown.toDisplay(wireCursor);
      requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caret, caret));
    }
    setDraft(channelId, value);

    // Detect @mention trigger
    const textBeforeCursor = value.slice(0, wireCursor);
    const mentionMatch = textBeforeCursor.match(/@([^\s<]*)$/);

    if (mentionMatch) {
      const atIndex = wireCursor - mentionMatch[0].length;
      // Only trigger at word boundary: start of input, after space, or after newline
      const charBefore = atIndex > 0 ? value[atIndex - 1] : undefined;
      if (charBefore === undefined || charBefore === ' ' || charBefore === '\n') {
        setMentionState({
          query: mentionMatch[1] ?? '',
          startIndex: atIndex,
          selectedIndex: 0,
        });
      } else {
        setMentionState(null);
      }
    } else {
      setMentionState(null);
    }
  };

  return { mentionState, setMentionState, mentionMatches, mentionModel, modelFor, selectMention, handleMentionKey, updateMention };
}
