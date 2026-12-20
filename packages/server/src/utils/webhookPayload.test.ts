import { describe, expect, it } from 'vitest';
import { setWorkerId } from './snowflake.js';
import { slackPayload, uploadedAvatarFilename, webhookPayload, webhookSettings } from './webhookPayload.js';

setWorkerId(7);

const defaults = { name: 'Builds', avatarUrl: '/api/uploads/123.png' };
const parse = (body: unknown) => webhookPayload(body, defaults, 'message-1', 42);

describe('webhook settings', () => {
  it('inherits saved settings, trims names, and supports clearing the avatar', () => {
    expect(webhookSettings({}, defaults)).toEqual(defaults);
    expect(webhookSettings({ name: ' Renamed ', avatarUrl: null }, defaults)).toEqual({ name: 'Renamed', avatarUrl: null });
  });

  it('accepts fresh upload paths only in management requests', () => {
    expect(webhookSettings({ name: 'Bot', avatarUrl: '/api/uploads/456.webp' })).toBeNull();
    expect(webhookSettings({ name: 'Bot', avatarUrl: '/api/uploads/456.webp' }, undefined, true)).toEqual({ name: 'Bot', avatarUrl: '/api/uploads/456.webp' });
    expect(uploadedAvatarFilename('/api/uploads/123.png')).toBe('123.png');
    expect(uploadedAvatarFilename('/api/uploads/../123.png')).toBeUndefined();
  });

  it.each(['http://example.org/a.png', 'data:image/png;base64,abc', 'https://user:pass@example.org/a.png', '/api/uploads/1.svg'])(
    'rejects invalid avatar %s', avatarUrl => expect(webhookSettings({ name: 'Bot', avatarUrl }, undefined, true)).toBeNull(),
  );
});

describe('Discord payloads', () => {
  it('keeps default identity and only copies supported embed fields', () => {
    const result = parse({ content: ' Done ', embeds: [{
      title: 'Result', color: 255, provider: 'youtube', embedUrl: 'https://example.org/frame',
      id: 'forged', messageId: 'other', fields: [{ name: 'Status', value: 'OK', inline: true }],
    }] });
    expect(result).toMatchObject({ content: 'Done', settings: defaults, embeds: [{
      messageId: 'message-1', createdAt: 42, embedType: 'webhook', color: '#0000ff',
      provider: null, embedUrl: null, fields: [{ name: 'Status', value: 'OK', inline: true }],
    }] });
    expect(result.embeds?.[0]?.id).not.toBe('forged');
  });

  it('allows identity overrides without replacing the saved defaults', () => {
    expect(parse({ content: 'Done', username: 'Worker', avatar_url: 'https://example.org/a.png' })).toMatchObject({
      settings: { name: 'Worker', avatarUrl: 'https://example.org/a.png' },
    });
    expect(parse({ content: 'Next' }).settings).toEqual(defaults);
  });

  it('enforces content, card count and combined text boundaries', () => {
    expect(parse({ content: 'x'.repeat(4000) }).error).toBeUndefined();
    expect(parse({ content: 'x'.repeat(4001) }).error).toBe('content_too_long');
    expect(parse({ embeds: Array.from({ length: 10 }, () => ({ title: 'x' })) }).error).toBeUndefined();
    expect(parse({ embeds: Array.from({ length: 11 }, () => ({ title: 'x' })) }).error).toBe('invalid_body');
    expect(parse({ embeds: [{ description: 'x'.repeat(4000) }, { description: 'x'.repeat(2000) }] }).error).toBeUndefined();
    expect(parse({ embeds: [{ description: 'x'.repeat(4000) }, { description: 'x'.repeat(2001) }] }).error).toBe('invalid_body');
  });

  it.each([
    {}, { title: 'x'.repeat(257) }, { description: 'x'.repeat(4097) }, { color: -1, title: 'x' },
    { color: 0x1000000, title: 'x' }, { color: 1.5, title: 'x' },
    { image: { url: 'javascript:alert(1)' } }, { thumbnail: { url: 'http://example.org/a.png' } },
    { author: { name: 'x'.repeat(257) } }, { footer: { text: 'x'.repeat(2049) } },
    { fields: [{ name: 'x', value: 'x'.repeat(1025) }] },
    { fields: [{ name: 'x', value: 'x', inline: 'true' }] },
    { fields: Array.from({ length: 26 }, () => ({ name: 'x', value: 'x' })) },
  ])('rejects invalid embed %#', embed => {
    expect(parse({ embeds: [embed] }).error).toBe('invalid_body');
  });

  it('makes disabled mentions inert and supports individual allowlists', () => {
    expect(parse({ content: '<@alice> <@bob> @everyone @here <@&role>', allowed_mentions: { users: ['alice'] } })).toMatchObject({
      content: '<@alice> <@\u200bbob> @\u200beveryone @\u200bhere <@\u200b&role>',
    });
    expect(parse({ content: '<@alice>', allowed_mentions: { parse: ['users'] } }).content).toBe('<@alice>');
  });

  it.each(['@everyone', '@here', '<@&role>'])('refuses active mass mention %s even when explicitly allowed', content => {
    expect(parse({ content, allowed_mentions: { parse: ['everyone', 'roles'] } }).error).toBe('forbidden');
    expect(parse({ content, allowed_mentions: { parse: [] } }).error).toBeUndefined();
  });

  it.each([{ parse: 'users' }, { parse: ['unknown'] }, { users: [1] }, { roles: [null] }, { users: Array(101).fill('alice') }])(
    'rejects invalid allowed_mentions %#', allowed_mentions => expect(parse({ content: 'hello', allowed_mentions }).error).toBe('invalid_body'),
  );

  it('rejects empty messages and content expanded beyond the limit by mention escaping', () => {
    expect(parse({}).error).toBe('message_empty');
    expect(parse({ content: ' '.repeat(5) }).error).toBe('message_empty');
    expect(parse({ content: 'x'.repeat(3990) + ' @everyone', allowed_mentions: { parse: [] } }).error).toBe('content_too_long');
  });
});

describe('Slack normalization', () => {
  it('prefers block text over fallback and converts links and entities', () => {
    const payload = slackPayload({ text: 'Fallback', blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: '<https://example.org|Report> &amp; status' } },
      { type: 'section', fields: [{ type: 'plain_text', text: 'OK' }] },
      { type: 'context', elements: [{ type: 'plain_text', text: 'Next' }] },
    ] });
    expect(parse(payload)).toMatchObject({ content: '[Report](<https://example.org>) & status\nOK\nNext' });
  });

  it.each([['good', '#2eb886'], ['warning', '#daa038'], ['danger', '#a30200'], ['ABCDEF', '#abcdef']])(
    'maps attachment color %s and field layout', (color, expected) => {
      expect(parse(slackPayload({ attachments: [{ title: 'Report', color,
        fields: [{ title: 'Status', value: 'OK', short: true }],
      }] }))).toMatchObject({ embeds: [{ title: 'Report', color: expected, fields: [{ name: 'Status', value: 'OK', inline: true }] }] });
    },
  );

  it('validates attachments through the same limits as Discord', () => {
    expect(slackPayload({ attachments: 'bad' })).toBeNull();
    expect(parse(slackPayload({ attachments: [{ text: 'x'.repeat(4097) }] })).error).toBe('invalid_body');
    expect(parse(slackPayload({ attachments: [{ fallback: 'Build finished' }] }))).toMatchObject({ embeds: [{ description: 'Build finished' }] });
  });
});
