import { describe, it, expect } from 'vitest';
import {
  app, setCurrentUser, SPACE, OPEN, RESTRICTED, sockets, eventsOfType,
  openMessageId, restrictedMessageId, setupChannelAudience,
} from './channelAudience.testSetup.js';

describe('channel message events reach only the channel audience', () => {
  setupChannelAudience();
  describe('fixture controls', () => {
    it('the denied member can read the open channel', async () => {
      setCurrentUser('denied');
      const res = await app.inject({ method: 'GET', url: `/api/channels/${OPEN}/messages` });
      expect(res.statusCode).toBe(200);
    });

    it('the denied member cannot read the restricted channel', async () => {
      setCurrentUser('denied');
      const res = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
      expect(res.statusCode).toBe(403);
    });

    it('the viewer can read the restricted channel', async () => {
      setCurrentUser('viewer');
      const res = await app.inject({ method: 'GET', url: `/api/channels/${RESTRICTED}/messages` });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('positive controls: the harness observes events it should observe', () => {
    it('an edit in a channel everyone can read reaches the denied member too', async () => {
      setCurrentUser('author');
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/messages/${openMessageId}`,
        payload: { content: 'edited in the open channel' },
      });

      expect(res.statusCode).toBe(200);
      const delivered = eventsOfType(sockets.denied, 'message_updated');
      expect(delivered).toHaveLength(1);
      expect(delivered[0]).toMatchObject({
        message: { id: openMessageId, content: 'edited in the open channel' },
      });
      expect(eventsOfType(sockets.viewer, 'message_updated')).toHaveLength(1);
    });

    it('a delete in a channel everyone can read reaches the denied member too', async () => {
      setCurrentUser('author');
      const res = await app.inject({ method: 'DELETE', url: `/api/messages/${openMessageId}` });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.denied, 'message_deleted')).toEqual([
        { type: 'message_deleted', messageId: openMessageId, channelId: OPEN },
      ]);
      expect(eventsOfType(sockets.viewer, 'message_deleted')).toHaveLength(1);
    });

    it('a genuinely space-wide event still reaches a member denied one channel', async () => {
      // category_created is space furniture, not channel content. It must keep
      // going to every member, so this proves the fix does not over-suppress.
      setCurrentUser('owner');
      const res = await app.inject({
        method: 'POST',
        url: `/api/spaces/${SPACE}/categories`,
        payload: { name: 'General' },
      });

      expect(res.statusCode).toBe(201);
      expect(eventsOfType(sockets.denied, 'category_created')).toHaveLength(1);
      expect(eventsOfType(sockets.viewer, 'category_created')).toHaveLength(1);
    });
  });

  describe('PATCH /api/messages/:id', () => {
    it('does not send message_updated to a member denied VIEW_CHANNEL', async () => {
      setCurrentUser('author');
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/messages/${restrictedMessageId}`,
        payload: { content: 'edited in the restricted channel' },
      });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.denied, 'message_updated')).toEqual([]);
      // The denied member must not learn the content by any route.
      const raw = JSON.stringify(sockets.denied.received);
      expect(raw).not.toContain('edited in the restricted channel');
    });

    it('still sends message_updated to members who can read the channel', async () => {
      setCurrentUser('author');
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/messages/${restrictedMessageId}`,
        payload: { content: 'edited in the restricted channel' },
      });

      expect(res.statusCode).toBe(200);
      const delivered = eventsOfType(sockets.viewer, 'message_updated');
      expect(delivered).toHaveLength(1);
      expect(delivered[0]).toMatchObject({
        message: { id: restrictedMessageId, content: 'edited in the restricted channel' },
      });
      expect(eventsOfType(sockets.owner, 'message_updated')).toHaveLength(1);
      expect(eventsOfType(sockets.author, 'message_updated')).toHaveLength(1);
    });
  });

  describe('DELETE /api/messages/:id', () => {
    it('does not send message_deleted to a member denied VIEW_CHANNEL', async () => {
      setCurrentUser('author');
      const res = await app.inject({ method: 'DELETE', url: `/api/messages/${restrictedMessageId}` });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.denied, 'message_deleted')).toEqual([]);
      const raw = JSON.stringify(sockets.denied.received);
      expect(raw).not.toContain(restrictedMessageId);
    });

    it('still sends message_deleted to members who can read the channel', async () => {
      setCurrentUser('author');
      const res = await app.inject({ method: 'DELETE', url: `/api/messages/${restrictedMessageId}` });

      expect(res.statusCode).toBe(200);
      expect(eventsOfType(sockets.viewer, 'message_deleted')).toEqual([
        { type: 'message_deleted', messageId: restrictedMessageId, channelId: RESTRICTED },
      ]);
      expect(eventsOfType(sockets.owner, 'message_deleted')).toHaveLength(1);
      expect(eventsOfType(sockets.author, 'message_deleted')).toHaveLength(1);
    });
  });

});
