// ─── Mention Tokens ─────────────────────────────────────────────────────────
// Wire syntax of the mentions a space message can carry, and the one scan that
// reads it. The server (which decides whether a mass mention may be stored, and
// stamps the ones it stored) and the client (which renders the tokens, paints
// them in the composer and decides whether a message alerts) both read the text
// through `splitMentions`, so they agree on what is a mention.
//
//   <@userId>   one user
//   <@&roleId>  every member holding the role
//   <@&owner>   the space's owner (`OWNER_MENTION_ID`), named by the owner
//               group's title. No role has this id: role ids are snowflakes.
//   @everyone   every member who can see the channel
//   @here       the same audience as @everyone. Backspace has no "online
//               only" audience at alert time; each recipient's own settings
//               decide.
//
// Tokens inside inline code or fenced code blocks are not mentions.
// docs/systems/permissions.md, "Mass mentions", holds the rules.

/**
 * Code spans (fenced, then inline), a role token, a user token, or
 * `@everyone` / `@here` standing on its own (not inside a word, an address or
 * `@@everyone`, and not followed by a word character or `-`). Code spans are
 * matched first so their contents stay text. A new instance per scan, since
 * the `g` flag makes a RegExp stateful.
 */
function mentionScanner(): RegExp {
  return /(```[\s\S]*?```|`[^`]+`)|<@&([a-zA-Z0-9_-]+)>|<@([a-zA-Z0-9_-]+)>|(?<![\w@])@(everyone|here)(?![\w-])/g;
}

export type MassMentionKeyword = 'everyone' | 'here';

export type MentionPart =
  | { kind: 'text'; text: string }
  | { kind: 'user'; userId: string; token: string }
  | { kind: 'role'; roleId: string; token: string }
  | { kind: 'everyone'; keyword: MassMentionKeyword; token: string };

/**
 * `content` cut into text and mention parts, in order. Code stays inside text
 * parts exactly as written, and adjacent text is joined, so a part list read
 * back with each part's `text` or `token` gives `content` again. Empty content
 * gives an empty list.
 */
export function splitMentions(content: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let pending = '';
  let textStart = 0;
  for (const match of content.matchAll(mentionScanner())) {
    if (match[1] !== undefined) continue;
    pending += content.slice(textStart, match.index);
    if (pending) parts.push({ kind: 'text', text: pending });
    pending = '';
    const token = match[0];
    if (match[2] !== undefined) parts.push({ kind: 'role', roleId: match[2], token });
    else if (match[3] !== undefined) parts.push({ kind: 'user', userId: match[3], token });
    else parts.push({ kind: 'everyone', keyword: match[4] as MassMentionKeyword, token });
    textStart = match.index + token.length;
  }
  pending += content.slice(textStart);
  if (pending) parts.push({ kind: 'text', text: pending });
  return parts;
}

export interface ParsedMentions {
  userIds: Set<string>;
  roleIds: Set<string>;
  /** `@everyone` or `@here` outside code. */
  everyone: boolean;
}

export function parseMentions(content: string | null | undefined): ParsedMentions {
  const result: ParsedMentions = { userIds: new Set(), roleIds: new Set(), everyone: false };
  if (!content) return result;
  for (const part of splitMentions(content)) {
    if (part.kind === 'user') result.userIds.add(part.userId);
    else if (part.kind === 'role') result.roleIds.add(part.roleId);
    else if (part.kind === 'everyone') result.everyone = true;
  }
  return result;
}

/**
 * The role-token id that mentions a space's owner (`<@&owner>`). The owner
 * group is not a role row, so it takes a reserved id no role can have: role
 * ids are numeric snowflakes. The token rides the role path everywhere (scan,
 * stamp in `mentionRoleIds`, suppression by `suppressRoles`), and a reader who
 * owns the space counts as holding it.
 */
export const OWNER_MENTION_ID = 'owner';

/**
 * Whether sending `after` needs MENTION_EVERYONE: it has `@everyone` /
 * `@here`, or a role token whose id is not in `freelyMentionable` (the
 * space's roles marked mentionable, and `OWNER_MENTION_ID` when the owner
 * group is). Without `before` the whole content counts, as a new message
 * does. With `before` (an edit), only mass mentions the old text did not have
 * count, so a member who lost the permission, or whose role stopped being
 * mentionable, can still correct the rest of the text.
 */
export function requiresMentionEveryone(
  after: string | null | undefined,
  freelyMentionable: ReadonlySet<string>,
  before?: string | null,
): boolean {
  const next = parseMentions(after);
  const old = parseMentions(before);
  if (next.everyone && !old.everyone) return true;
  for (const roleId of next.roleIds) {
    if (!old.roleIds.has(roleId) && !freelyMentionable.has(roleId)) return true;
  }
  return false;
}

/** Whether `content` has a role token, the one mass mention the space's own settings can open to every member. */
export function hasRoleMention(content: string | null | undefined): boolean {
  return parseMentions(content).roleIds.size > 0;
}

/**
 * The mass mention fields the instance hosting a space puts on each of its
 * channel messages (`Message.mentionEveryone`, `Message.mentionRoleIds`). The
 * instance stores a new mass mention only from an author who holds
 * MENTION_EVERYONE there, or a role mention of a role the space made
 * mentionable (`requiresMentionEveryone`), so the fields say the mention is
 * one the space allows. Clients alert on mass mentions only from these fields, never from
 * the text: a space on an instance that does not check the permission sends
 * no fields, and its `@everyone` stays text there.
 */
export function massMentionFields(content: string | null | undefined): { mentionEveryone: boolean; mentionRoleIds: string[] } {
  const parsed = parseMentions(content);
  return { mentionEveryone: parsed.everyone, mentionRoleIds: [...parsed.roleIds] };
}
