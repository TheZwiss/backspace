import { describe, expect, it, vi } from 'vitest';
import { normalizeMessageAssets } from './assetUrls';

vi.mock('../stores/spaceStore', () => ({
  getApiForOrigin: (origin: string) => ({ uploads: { url: (filename: string) => `${origin}/api/uploads/${filename}` } }),
}));

describe('webhook avatars from another instance', () => {
  it('qualifies uploaded avatars on messages and replies and is idempotent', () => {
    const message = {
      webhookId: '123', user: { id: 'webhook:123', username: 'webhook', avatar: '/api/uploads/456.webp' },
      replyTo: { webhookId: '123', user: { id: 'webhook:123', username: 'webhook', avatar: '/api/uploads/789.png' } },
    };
    normalizeMessageAssets(message, 'https://remote.example');
    normalizeMessageAssets(message, 'https://remote.example');
    expect(message.user.avatar).toBe('https://remote.example/api/uploads/456.webp');
    expect(message.replyTo.user.avatar).toBe('https://remote.example/api/uploads/789.png');
  });

  it('preserves local upload paths and external avatar URLs', () => {
    const local = { user: { avatar: '/api/uploads/456.webp' } };
    expect(normalizeMessageAssets(local, '').user.avatar).toBe('/api/uploads/456.webp');
    const external = { user: { avatar: 'https://images.example/bot.png' } };
    expect(normalizeMessageAssets(external, 'https://remote.example').user.avatar).toBe('https://images.example/bot.png');
  });
});
