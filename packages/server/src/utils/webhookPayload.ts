import { type Embed, type WebhookSettings, MAX_MESSAGE_LENGTH } from '@backspace/shared';
import { isVisibleSingleLine, WEBHOOK_NAME_MAX_LENGTH } from '@backspace/shared/src/constants.js';
import { hasMassMention, splitMentions } from '@backspace/shared/src/mentions.js';
import { generateSnowflake } from './snowflake.js';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !!value.trim();
}

function httpsUrl(value: unknown): value is string {
  if (!text(value, 2048) || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

export function uploadedAvatarFilename(value: unknown): string | undefined {
  return typeof value === 'string' ? /^\/api\/uploads\/([0-9]+\.(?:webp|png|jpe?g))$/.exec(value)?.[1] : undefined;
}

export function webhookSettings(body: unknown, defaults?: WebhookSettings, allowUpload = false): WebhookSettings | null {
  if (!record(body)) return null;
  const name = body.name === undefined ? defaults?.name : body.name;
  const avatarUrl = body.avatarUrl === undefined ? defaults?.avatarUrl ?? null : body.avatarUrl;
  if (!text(name, WEBHOOK_NAME_MAX_LENGTH) || !isVisibleSingleLine(name.trim())) return null;
  if (avatarUrl !== null && !httpsUrl(avatarUrl)) {
    if (typeof avatarUrl !== 'string' || !uploadedAvatarFilename(avatarUrl)) return null;
    if (!allowUpload && avatarUrl !== defaults?.avatarUrl) return null;
  }
  return { name: name.trim(), avatarUrl };
}

// Only copy supported fields. In particular a sender cannot choose a provider,
// an iframe URL, or any of the ids that link an embed to a message.
function parseEmbed(raw: unknown, messageId: string, createdAt: number): Embed | null {
  if (!record(raw)) return null;
  const { title, description, color, url, image, thumbnail, author, footer } = raw;
  if (title != null && !text(title, 256)) return null;
  if (description != null && !text(description, 4096)) return null;
  if (color != null && (typeof color !== 'number' || !Number.isInteger(color) || color < 0 || color > 0xffffff)) return null;
  if (url != null && !httpsUrl(url)) return null;
  if (image != null && (!record(image) || !httpsUrl(image.url))) return null;
  if (thumbnail != null && (!record(thumbnail) || !httpsUrl(thumbnail.url))) return null;
  if (author != null && (!record(author) || !text(author.name, 256))) return null;
  if (footer != null && (!record(footer) || !text(footer.text, 2048))) return null;
  const fields: NonNullable<Embed['fields']> = [];
  if (raw.fields != null) {
    if (!Array.isArray(raw.fields) || raw.fields.length > 25) return null;
    for (const field of raw.fields) {
      if (!record(field) || !text(field.name, 256) || !text(field.value, 1024)) return null;
      if (field.inline != null && typeof field.inline !== 'boolean') return null;
      fields.push({ name: field.name, value: field.value, inline: field.inline === true });
    }
  }
  if (!title && !description && !image && !thumbnail && !fields.length && !author && !footer) return null;
  return {
    id: generateSnowflake(), messageId, createdAt, dmMessageId: null,
    embedType: 'webhook', provider: null, embedUrl: null, width: null, height: null,
    title: title ?? null, description: description ?? null, fields, url: url ?? '',
    image: image ? image.url as string : null,
    thumbnail: thumbnail ? thumbnail.url as string : undefined,
    author: author ? author.name as string : undefined,
    footer: footer ? footer.text as string : undefined,
    color: color == null ? null : '#' + color.toString(16).padStart(6, '0'),
  };
}

// A disabled token must stay inert after history reloads, too. The shared
// mention scanner on older clients reads user pings directly out of content.
function applyAllowedMentions(content: string, allowed: unknown): string | undefined {
  if (allowed == null) return content;
  if (!record(allowed)) return undefined;
  const parse = allowed.parse ?? [];
  const users = allowed.users ?? [];
  const roles = allowed.roles ?? [];
  if (!Array.isArray(parse) || !Array.isArray(users) || !Array.isArray(roles)) return undefined;
  if (parse.some(value => !['users', 'roles', 'everyone'].includes(value))) return undefined;
  if ([users, roles].some(ids => ids.length > 100 || ids.some(id => typeof id !== 'string' || !id.trim()))) return undefined;
  return splitMentions(content).map(part => {
    if (part.kind === 'text') return part.text;
    if (part.kind === 'user' && (parse.includes('users') || users.includes(part.userId))) return part.token;
    if (part.kind === 'role' && (parse.includes('roles') || roles.includes(part.roleId))) return part.token;
    if (part.kind === 'everyone' && parse.includes('everyone')) return part.token;
    return part.token.replace('@', '@\u200b');
  }).join('');
}

export function webhookPayload(body: unknown, defaults: WebhookSettings, messageId: string, now: number) {
  if (!record(body)) return { error: 'invalid_body' } as const;
  const settings = webhookSettings({ name: body.username, avatarUrl: body.avatar_url }, defaults);
  if (!settings || (body.content != null && typeof body.content !== 'string')) return { error: 'invalid_body' } as const;
  const raw = body.content?.trim() ?? '';
  if (raw.length > MAX_MESSAGE_LENGTH) return { error: 'content_too_long' } as const;
  const filtered = applyAllowedMentions(raw, body.allowed_mentions);
  if (filtered === undefined) return { error: 'invalid_body' } as const;
  const content = filtered || null;
  if (content && content.length > MAX_MESSAGE_LENGTH) return { error: 'content_too_long' } as const;
  if (hasMassMention(content)) return { error: 'forbidden' } as const;
  const embeds: Embed[] = [];
  const input = body.embeds ?? [];
  if (!Array.isArray(input) || input.length > 10) return { error: 'invalid_body' } as const;
  let length = 0;
  for (const item of input) {
    const embed = parseEmbed(item, messageId, now);
    if (!embed) return { error: 'invalid_body' } as const;
    length += (embed.title?.length ?? 0) + (embed.description?.length ?? 0)
      + (embed.author?.length ?? 0) + (embed.footer?.length ?? 0);
    for (const field of embed.fields ?? []) length += field.name.length + field.value.length;
    if (length > 6000) return { error: 'invalid_body' } as const;
    embeds.push(embed);
  }
  if (!content && !embeds.length) return { error: 'message_empty' } as const;
  return { content, settings, embeds };
}

// Slack's text fallback accompanies blocks. Prefer the visible block text, so
// a screen-reader summary isn't repeated alongside every section.
function slackBlocks(blocks: unknown) {
  if (!Array.isArray(blocks)) return '';
  const lines: string[] = [];
  for (const block of blocks) {
    if (!record(block)) continue;
    if (record(block.text) && typeof block.text.text === 'string') lines.push(block.text.text);
    for (const items of [block.fields, block.elements]) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (record(item) && typeof item.text === 'string') lines.push(item.text);
      }
    }
  }
  return lines.join('\n');
}

const slackColors = new Map([['good', 0x2eb886], ['warning', 0xdaa038], ['danger', 0xa30200]]);

function slackText(value: string) {
  return value
    .replace(/<(https?:\/\/[^\s|<>]+)\|([^<>]+)>/g, '[$2](<$1>)')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function slackAttachment(raw: unknown) {
  if (!record(raw)) return null;
  const color = raw.color;
  const body = slackBlocks(raw.blocks) || raw.text;
  if (body != null && typeof body !== 'string') return null;
  if (raw.pretext != null && typeof raw.pretext !== 'string') return null;
  const description = [raw.pretext, body].filter(Boolean).join('\n');
  const fields = Array.isArray(raw.fields) ? raw.fields.map(field => record(field)
    ? { name: field.title, value: field.value, inline: field.short }
    : null) : raw.fields;
  return {
    title: raw.title, url: raw.title_link,
    description: description ? slackText(description)
      : !raw.title && !fields && !raw.image_url ? raw.fallback : undefined,
    fields,
    color: typeof color === 'string' && /^#?[a-f0-9]{6}$/i.test(color)
      ? parseInt(color.replace('#', ''), 16) : typeof color === 'string' ? slackColors.get(color) : undefined,
    author: raw.author_name ? { name: raw.author_name } : undefined,
    footer: raw.footer ? { text: raw.footer } : undefined,
    image: raw.image_url ? { url: raw.image_url } : undefined,
    thumbnail: raw.thumb_url ? { url: raw.thumb_url } : undefined,
  };
}

/** Normalize Slack into the same validated input as the default Discord route. */
export function slackPayload(body: unknown) {
  if (!record(body)) return null;
  if (body.attachments != null && (!Array.isArray(body.attachments) || body.attachments.length > 10)) return null;
  const content = slackBlocks(body.blocks) || body.text;
  if (content != null && typeof content !== 'string') return null;
  return {
    content: content ? slackText(content) : null,
    username: body.username,
    avatar_url: body.icon_url,
    embeds: body.attachments?.map(slackAttachment),
  };
}
