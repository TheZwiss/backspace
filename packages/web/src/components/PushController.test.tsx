import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@backspace/shared';

const webPush = vi.hoisted(() => ({
  active: new Set<string>(),
  enablePushFor: vi.fn(),
  disablePushFor: vi.fn(),
  disableAllPush: vi.fn(),
  storePushStrings: vi.fn(),
}));

vi.mock('../platform/webPush', () => ({
  isWebPushSupported: () => true,
  isPushActiveFor: (origin: string) => webPush.active.has(origin),
  activePushOrigins: () => [...webPush.active],
  enablePushFor: (origin: string) => { webPush.enablePushFor(origin); webPush.active.add(origin); return Promise.resolve('active'); },
  disablePushFor: (origin: string) => { webPush.disablePushFor(origin); webPush.active.delete(origin); return Promise.resolve(); },
  disableAllPush: () => { webPush.disableAllPush(); webPush.active.clear(); return Promise.resolve(); },
  storePushStrings: (strings: Record<string, string>) => { webPush.storePushStrings(strings); return Promise.resolve(); },
}));
vi.mock('../audio/AudioManager', () => ({ AudioManager: { getInstance: () => ({}) } }));

const { PushController } = await import('./PushController');
const { useAuthStore } = await import('../stores/authStore');
const { useDesktopNotificationStore } = await import('../stores/desktopNotificationStore');
const { useInstanceStore } = await import('../stores/instanceStore');

beforeEach(() => {
  webPush.active.clear();
  webPush.enablePushFor.mockReset();
  webPush.disablePushFor.mockReset();
  webPush.disableAllPush.mockReset();
  webPush.storePushStrings.mockReset();
  useAuthStore.setState({ user: { id: 'me' } as User });
  useDesktopNotificationStore.setState({ enabled: true, permission: 'granted' });
  useInstanceStore.setState({ instances: [] });
});

afterEach(cleanup);

const remote = (origin: string, status: 'connected' | 'disconnected') =>
  ({ origin, status, api: {} }) as unknown as ReturnType<typeof useInstanceStore.getState>['instances'][number];

describe('PushController', () => {
  it('subscribes on the serving instance and on each connected instance, and stores the worker strings', () => {
    useInstanceStore.setState({ instances: [remote('https://a.test', 'connected'), remote('https://b.test', 'disconnected')] });
    render(<PushController />);
    expect(webPush.enablePushFor.mock.calls.map(([origin]) => origin)).toEqual(['', 'https://a.test']);
    expect(webPush.storePushStrings).toHaveBeenCalledWith(expect.objectContaining({ friendRequestTitle: 'Friend request' }));
  });

  it('subscribes an instance when it connects', () => {
    render(<PushController />);
    act(() => useInstanceStore.setState({ instances: [remote('https://a.test', 'connected')] }));
    expect(webPush.enablePushFor).toHaveBeenLastCalledWith('https://a.test');
  });

  it('leaves the subscriptions alone while the session loads', () => {
    useAuthStore.setState({ user: null });
    useDesktopNotificationStore.setState({ enabled: false });
    render(<PushController />);
    expect(webPush.enablePushFor).not.toHaveBeenCalled();
    expect(webPush.disableAllPush).not.toHaveBeenCalled();
  });

  it('unsubscribes everywhere when notifications are turned off', () => {
    render(<PushController />);
    act(() => useDesktopNotificationStore.setState({ enabled: false }));
    expect(webPush.disableAllPush).toHaveBeenCalledOnce();
  });

  it('stops pushes from an instance the user removed', () => {
    useInstanceStore.setState({ instances: [remote('https://a.test', 'connected')] });
    render(<PushController />);
    act(() => useInstanceStore.setState({ instances: [] }));
    expect(webPush.disablePushFor).toHaveBeenCalledWith('https://a.test');
  });

  it('asks for the permission on the first click while it is undecided, and only once', async () => {
    const requestPermission = vi.fn(() => Promise.resolve('granted' as NotificationPermission));
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    useDesktopNotificationStore.setState({ enabled: true, permission: 'default' });
    render(<PushController />);
    expect(requestPermission).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new MouseEvent('click')); });
    act(() => { window.dispatchEvent(new MouseEvent('click')); });
    expect(requestPermission).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('does not ask once the user turned notifications off', () => {
    const requestPermission = vi.fn(() => Promise.resolve('default' as NotificationPermission));
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    useDesktopNotificationStore.setState({ enabled: false, permission: 'default' });
    render(<PushController />);
    act(() => { window.dispatchEvent(new MouseEvent('click')); });
    expect(requestPermission).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
