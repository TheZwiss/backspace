import { createHash, randomBytes } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import * as schema from '../db/schema.js';
import { PermissionBits } from '@backspace/shared/src/permissions.js';
import {
  app, sqlite, testDb, setCurrentUser, NOW, RESTRICTED, OPEN, sockets, eventsOfType,
  setupChannelAudience,
} from './channelAudience.testSetup.js';

vi.mock('../utils/metadataFetcher.js', () => ({
  fetchUrlMetadata: vi.fn(async () => ({ title: 'Build report', description: 'Passed', image: null, siteName: 'CI' })),
}));

describe('incoming webhooks', () => {
  setupChannelAudience();
  const collection = `/api/channels/${RESTRICTED}/webhooks`;
  async function create() {
    setCurrentUser('owner');
    const result = await app.inject({ method: 'POST', url: collection, payload: { name: 'Builds' } });
    expect(result.statusCode).toBe(201);
    expect(result.headers['cache-control']).toBe('no-store');
    const { id, token } = result.json<{ id: string; token: string }>();
    return { id, token, url: `/api/webhooks/${id}/${token}`, item: `${collection}/${id}` };
  }

  it('stores no user FK and hydrates history, search, around and replies without an account', async () => {
    const accounts = sqlite.prepare('SELECT id FROM users ORDER BY id').all();
    const { url, item } = await create();
    const post = await app.inject({ method: 'POST', url: url + '?wait=true', payload: { content: 'UniqueWebhookContent', username: 'Worker' } });
    expect(post.statusCode).toBe(200);
    const id = post.json().id;
    expect(sqlite.prepare('SELECT user_id FROM messages WHERE id = ?').get(id)).toEqual({ user_id: null });
    expect(sqlite.prepare('SELECT id FROM users ORDER BY id').all()).toEqual(accounts);
    expect(sqlite.prepare("SELECT id FROM users WHERE id = 'webhook'").get()).toBeUndefined();
    await app.inject({ method: 'DELETE', url: item });
    const expected = expect.objectContaining({ id, user: expect.objectContaining({ displayName: 'Worker' }) });
    const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
    expect(history.json()).toContainEqual(expected);
    const search = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/search?q=UniqueWebhookContent` });
    expect(search.json().results).toContainEqual(expected);
    const around = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages/around?messageId=${id}` });
    expect(around.json()).toContainEqual(expected);
    const reply = await app.inject({ method: 'POST', url: `/api/channels/${RESTRICTED}/messages`, payload: { content: 'Reply', replyToId: id } });
    expect(reply.json().replyTo).toEqual(expected);
  });

  it('counts account-free webhook messages as unread and preserves moderation rules', async () => {
    const { url } = await create();
    const post = await app.inject({ method: 'POST', url: url + '?wait=true', payload: { content: '<@viewer> Build passed' } });
    const id = post.json().id;
    const { countChannelUnread, countChannelMentions } = await import('../ws/channelUnreadCounts.js');
    const cursor = (BigInt(id) - 1n).toString();
    expect(countChannelUnread('viewer', RESTRICTED, cursor)).toBe(1);
    expect(countChannelMentions('viewer', RESTRICTED, cursor, { roleIds: [], suppressEveryone: false, suppressRoles: false })).toBe(1);
    expect((await app.inject({ method: 'PATCH', url: `/api/messages/${id}`, payload: { content: 'Changed' } })).statusCode).toBe(403);
    setCurrentUser('viewer');
    expect((await app.inject({ method: 'DELETE', url: `/api/messages/${id}` })).statusCode).toBe(403);
    setCurrentUser('owner');
    expect((await app.inject({ method: 'DELETE', url: `/api/messages/${id}` })).statusCode).toBe(200);
    expect(countChannelUnread('viewer', RESTRICTED, cursor)).toBe(0);
  });

  it('keeps webhook history when its issuing account is purged', async () => {
    const { id: hookId, url } = await create();
    sqlite.prepare("UPDATE webhooks SET issuer_id = 'viewer' WHERE id = ?").run(hookId);
    // Permission to deliver is still checked against the issuer.
    sqlite.prepare("INSERT INTO channel_overrides (channel_id, target_type, target_id, allow, deny) VALUES (?, 'member', 'viewer', ?, '0')")
      .run(RESTRICTED, PermissionBits.MANAGE_WEBHOOKS.toString());
    const post = await app.inject({ method: 'POST', url: url + '?wait=true', payload: { content: 'Kept' } });
    expect(post.statusCode).toBe(200);
    sqlite.prepare("DELETE FROM users WHERE id = 'viewer'").run();
    expect(sqlite.prepare('SELECT id FROM webhooks WHERE id = ?').get(hookId)).toBeUndefined();
    const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
    expect(history.json()).toContainEqual(expect.objectContaining({ id: post.json().id, user: expect.objectContaining({ displayName: 'Builds' }) }));
  });

  it.each(['', 'abc', 'zz'.repeat(32), 'v1:bad'])('rejects malformed stored token data without a 500 (%s)', async seed => {
    const { id, url } = await create();
    sqlite.prepare('UPDATE webhooks SET token_seed = ? WHERE id = ?').run(seed, id);
    expect((await app.inject({ method: 'POST', url, payload: { content: 'hello' } })).statusCode).toBe(404);
  });

  it.each([{ embeds: [] }, { embeds: [{ title: 'Supplied card' }] }])('resolves content URLs and retains supplied cards ($embeds)', async ({ embeds }) => {
    const { url } = await create();
    const { resolveEmbeds } = await import('../utils/embedResolver.js');
    const actual = await vi.importActual<typeof import('../utils/embedResolver.js')>('../utils/embedResolver.js');
    vi.mocked(resolveEmbeds).mockImplementationOnce(actual.resolveEmbeds);
    const post = await app.inject({ method: 'POST', url: url + '?wait=true', payload: { content: 'https://example.org/build', embeds } });
    expect(post.statusCode).toBe(200);
    await vi.waitFor(() => expect(eventsOfType(sockets.viewer, 'embeds_resolved')).toHaveLength(1));
    const [event] = eventsOfType(sockets.viewer, 'embeds_resolved');
    expect(event).toMatchObject({ embeds: [...embeds, expect.objectContaining({ title: 'Build report', embedType: 'generic' })] });
    expect(eventsOfType(sockets.denied, 'embeds_resolved')).toHaveLength(0);
    const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
    expect(history.json()).toContainEqual(expect.objectContaining({ id: post.json().id,
      embeds: event?.type === 'embeds_resolved' ? event.embeds : [],
    }));
  });

  it('requires channel permissions, hides secrets, and scopes edits to the channel', async () => {
    const { item, id, token } = await create();
    const list = await app.inject({ method: 'GET', url: collection });
    expect(list.json()).toEqual([{ id, channelId: RESTRICTED, name: 'Builds', avatarUrl: null, createdAt: expect.any(Number) }]);
    expect(testDb.select().from(schema.webhooks).get()?.tokenSeed).not.toBe(token);
    expect((await app.inject({ method: 'DELETE', url: item.replace(RESTRICTED, OPEN) })).statusCode).toBe(404);
    setCurrentUser('author');
    for (const [method, url] of [['GET', collection], ['POST', collection], ['PATCH', item], ['POST', item + '/rotate'], ['POST', item + '/token'], ['DELETE', item]] as const) {
      expect((await app.inject({ method, url })).statusCode).toBe(403);
    }
  });

  it('copies a stable URL and keeps pre-existing integrations valid until reset', async () => {
    const { item, id, token } = await create();
    const copy = () => app.inject({ method: 'POST', url: item + '/token' });
    const fresh = await copy();
    expect(fresh.json()).toEqual({ token });
    expect(fresh.headers['cache-control']).toBe('no-store');

    const original = randomBytes(32).toString('base64url');
    sqlite.prepare('UPDATE webhooks SET token_seed = ? WHERE id = ?')
      .run(createHash('sha256').update(original).digest('hex'), id);
    const copied = (await copy()).json().token;
    expect((await copy()).json().token).toBe(copied);
    const post = (value: string) => app.inject({
      method: 'POST', url: `/api/webhooks/${id}/${value}`, payload: { content: 'hello' },
    });
    for (const value of [original, copied]) expect((await post(value)).statusCode).toBe(204);
    expect((await app.inject({ method: 'POST', url: item + '/rotate' })).statusCode).toBe(200);
    for (const value of [original, copied]) expect((await post(value)).statusCode).toBe(404);
  });

  it('claims an avatar upload and preserves historical avatars after removal', async () => {
    const { item, url } = await create();
    testDb.insert(schema.attachments).values({
      id: 'avatar', uploaderId: 'owner', filename: '123.png', originalName: 'avatar.png',
      mimetype: 'image/png', size: 100, createdAt: NOW,
    }).run();
    const avatarUrl = '/api/uploads/123.png';
    const saved = await app.inject({ method: 'PATCH', url: item, payload: { avatarUrl } });
    expect(saved.statusCode).toBe(200);
    expect(testDb.select().from(schema.attachments).all()).toHaveLength(0);
    expect((await app.inject({ method: 'PATCH', url: item, payload: { name: 'Renamed' } })).json().avatarUrl).toBe(avatarUrl);
    expect((await app.inject({ method: 'POST', url, payload: { content: 'with avatar' } })).statusCode).toBe(204);
    expect(eventsOfType(sockets.viewer, 'message_created')[0]).toMatchObject({ message: { user: { avatar: avatarUrl } } });
    expect((await app.inject({ method: 'PATCH', url: item, payload: { avatarUrl: null } })).statusCode).toBe(200);
    const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
    expect(history.json()).toContainEqual(expect.objectContaining({ content: 'with avatar', user: expect.objectContaining({ avatar: avatarUrl }) }));
  });

  it.each([
    { uploaderId: 'author', mimetype: 'image/png', size: 100, status: 403 },
    { uploaderId: 'owner', mimetype: 'text/plain', size: 100, status: 400 },
    { uploaderId: 'owner', mimetype: 'image/png', size: 1024 * 1024 + 1, status: 400 },
  ])('rejects invalid avatar uploads ($uploaderId, $mimetype, $size)', async ({ status, ...attachment }) => {
    const { item } = await create();
    testDb.insert(schema.attachments).values({
      id: 'avatar', filename: '123.png', originalName: 'avatar.png', createdAt: NOW, ...attachment,
    }).run();
    expect((await app.inject({ method: 'PATCH', url: item, payload: { avatarUrl: '/api/uploads/123.png' } })).statusCode).toBe(status);
    expect(testDb.select().from(schema.attachments).all()).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: collection })).json()[0].avatarUrl).toBeNull();
  });

  it('posts Discord JSON only to the channel audience and preserves the snapshot after deletion', async () => {
    const { url, item, id } = await create();
    setCurrentUser('denied');
    const payload = {
      content: 'Build finished', username: 'Worker', avatar_url: 'https://example.org/avatar.png',
      embeds: [{ title: 'Result', color: 255, fields: [{ name: 'Status', value: 'OK' }] }],
    };
    const post = await app.inject({ method: 'POST', url: url + '?wait=true', payload });
    expect(post.statusCode).toBe(200);
    expect(post.json()).toMatchObject({ channel_id: RESTRICTED, webhook_id: id, author: { username: 'Worker', bot: true }, embeds: payload.embeds });
    const [event] = eventsOfType(sockets.viewer, 'message_created');
    expect(event).toMatchObject({ message: {
      webhookId: id, content: payload.content, user: { displayName: 'Worker', avatar: payload.avatar_url },
      embeds: [{ title: 'Result', color: '#0000ff' }],
    } });
    expect(eventsOfType(sockets.denied, 'message_created')).toHaveLength(0);
    setCurrentUser('owner');
    expect((await app.inject({ method: 'PATCH', url: item, payload: { name: 'New' } })).statusCode).toBe(200);
    const renamedHistory = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
    expect(renamedHistory.json()).toContainEqual(expect.objectContaining({ id: post.json().id, webhookName: 'Builds' }));
    expect((await app.inject({ method: 'POST', url, payload: { content: 'updated' } })).statusCode).toBe(204);
    expect(eventsOfType(sockets.viewer, 'message_created')[1]).toMatchObject({ message: { user: { displayName: 'New' } } });
    expect((await app.inject({ method: 'DELETE', url: item })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(404);
    const history = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
    expect(history.json()).toContainEqual(event?.type === 'message_created' && event.message);
    const reply = await app.inject({ method: 'POST', url: `/api/channels/${RESTRICTED}/messages`,
      payload: { content: 'great', replyToId: post.json().id } });
    expect(reply.json().replyTo).toMatchObject({ webhookId: id, user: { displayName: 'Worker' } });
  });

  it('accepts embed-only messages and respects disabled Discord mentions', async () => {
    const { url } = await create();
    const embedOnly = { embeds: [{ description: 'Build started' }] };
    expect((await app.inject({ method: 'POST', url, payload: embedOnly })).statusCode).toBe(204);
    const payload = { content: '<@viewer> @here <@&role>', allowed_mentions: { parse: [] } };
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(204);
    const events = eventsOfType(sockets.viewer, 'message_created');
    expect(events[0]).toMatchObject({ message: { content: null, embeds: embedOnly.embeds } });
    expect(events[1]).toMatchObject({ message: {
      content: '<@\u200bviewer> @\u200bhere <@\u200b&role>', mentionEveryone: false, mentionRoleIds: [],
    } });
  });

  it('accepts Slack text, blocks, legacy attachments and form payloads only at /slack', async () => {
    const { url } = await create();
    const payload = { text: 'Done', username: 'CI', channel: OPEN, icon_url: 'https://example.org/icon.png',
      attachments: [{ title: 'Report', color: 'good', fields: [{ title: 'Run', value: '123', short: true }] }] };
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(400);
    const slack = url + '/slack';
    const post = await app.inject({ method: 'POST', url: slack, payload });
    expect(post.statusCode).toBe(200);
    expect(post.body).toBe('ok');
    expect(eventsOfType(sockets.viewer, 'message_created')[0]).toMatchObject({ message: {
      content: 'Done', channelId: RESTRICTED, user: { displayName: 'CI', avatar: payload.icon_url },
      embeds: [{ title: 'Report', color: '#2eb886', fields: [{ name: 'Run', value: '123', inline: true }] }],
    } });
    const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: 'Section' } }];
    const form = await app.inject({ method: 'POST', url: slack, headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({ payload: JSON.stringify({ blocks }) }).toString() });
    expect(form.body).toBe('ok');
    expect(eventsOfType(sockets.viewer, 'message_created')[1]).toMatchObject({ message: { content: 'Section' } });
    expect(eventsOfType(sockets.denied, 'message_created')).toHaveLength(0);
  });

  it('rotates both URLs and pauses delivery when the issuer loses permission', async () => {
    const { item, url, id } = await create();
    setCurrentUser('viewer');
    sqlite.prepare("INSERT INTO channel_overrides (channel_id, target_type, target_id, allow, deny) VALUES (?, 'member', 'viewer', ?, '0')")
      .run(RESTRICTED, PermissionBits.MANAGE_WEBHOOKS.toString());
    const rotated = await app.inject({ method: 'POST', url: item + '/rotate' });
    expect(rotated.statusCode).toBe(200);
    const next = `/api/webhooks/${id}/${rotated.json().token}`;
    for (const suffix of ['', '/slack']) {
      const payload = suffix ? { text: 'hello' } : { content: 'hello' };
      expect((await app.inject({ method: 'POST', url: url + suffix, payload })).statusCode).toBe(404);
      expect((await app.inject({ method: 'POST', url: next + suffix, payload })).statusCode).toBe(suffix ? 200 : 204);
    }
    sqlite.prepare("DELETE FROM channel_overrides WHERE target_id = 'viewer'").run();
    expect((await app.inject({ method: 'POST', url: next, payload: { content: 'no' } })).statusCode).toBe(403);
  });

  it('rejects invalid payloads, mass mentions and unsafe embed URLs before delivery', async () => {
    const { url } = await create();
    for (const payload of [{}, { content: 3 }, { content: 'x'.repeat(4001) }, { embeds: [{}] },
      { embeds: [{ title: 'x', url: 'javascript:alert(1)' }] }, { content: 'x', avatar_url: 'data:text/plain,x' },
      { embeds: [{ description: 'x'.repeat(3500) }, { description: 'x'.repeat(3500) }] }]) {
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(400);
    }
    expect((await app.inject({ method: 'POST', url, payload: { content: '@everyone' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: url + '/slack', payload: { text: '<@&role>' } })).statusCode).toBe(403);
    expect(eventsOfType(sockets.viewer, 'message_created')).toHaveLength(0);
  });
});
