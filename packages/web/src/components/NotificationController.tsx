import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PushPayload } from '@backspace/shared';
import { useChatStore, addedRealtimeMessageEvents } from '../stores/chatStore';
import { useVoiceStore } from '../stores/voiceStore';
import { useAuthStore, getMyUserIdForOrigin } from '../stores/authStore';
import { isElectron } from '../platform/platform';
import { onNotificationClick, updateBadgeCount, type NotificationOptions } from '../platform/notifications';
import { originForScope } from '../platform/webPush';
import { messageAlertsUser, showAlertNotification } from '../utils/alerts';
import i18n from '../i18n';
import { getChannelOrigin, resolveDmChannelId, useSpaceStore } from '../stores/spaceStore';
import { useSocialStore, isIncomingRequest } from '../stores/socialStore';
import { useUnreadCountStore } from '../stores/unreadCountStore';
import { useUIStore } from '../stores/uiStore';
import { notificationMessageText } from '../utils/notificationText';
import { isStickerMessage } from '../utils/stickerMessages';
import { appBadgeCount } from '../utils/appBadge';

/** How long a click on a notification waits for its conversation to load before giving up. */
const PENDING_CLICK_TIMEOUT_MS = 30_000;

/** A click to act on: a channel or DM to open, or the friends list. */
type ClickTarget =
  | { kind: 'channel'; channelId: string; spaceId: string | null; userId: string; origin: string | null }
  | { kind: 'friends'; userId: string; origin: string | null };

/**
 * Whether `userId` is the signed-in user's account on `origin` (any instance
 * when the origin is unknown): true or false once that is known, null while
 * the session, or that instance's `ready`, has not named the account yet.
 */
function isMyAccount(userId: string, origin: string | null): boolean | null {
  const { user, myRowIds } = useAuthStore.getState();
  if (!user) return null;
  if (origin === null) return user.id === userId || [...myRowIds.values()].includes(userId);
  if (origin !== '' && !myRowIds.has(origin)) return null;
  return getMyUserIdForOrigin(origin) === userId;
}

/** What a push worker's click says to open, or null when the data is not a push this client understands. */
function pushClickTarget(data: unknown): ClickTarget | null {
  if (!data || typeof data !== 'object') return null;
  const { payload, scope } = data as { payload?: PushPayload; scope?: unknown };
  if (!payload || payload.v !== 1 || typeof payload.userId !== 'string') return null;
  const origin = typeof scope === 'string' ? originForScope(scope) : null;
  switch (payload.kind) {
    case 'message':
      return { kind: 'channel', channelId: payload.channelId, spaceId: payload.spaceId, userId: payload.userId, origin };
    case 'incoming_call':
      return payload.dmChannelId
        ? { kind: 'channel', channelId: payload.dmChannelId, spaceId: null, userId: payload.userId, origin }
        : { kind: 'friends', userId: payload.userId, origin };
    case 'friend_request':
      return { kind: 'friends', userId: payload.userId, origin };
    default:
      return null;
  }
}

/** The click a desktop-app or browser notification raised by this page carries. */
function localClickTarget({ channelId, spaceId, userId }: NotificationOptions): ClickTarget | null {
  if (!userId) return null;
  if (!channelId) return { kind: 'friends', userId, origin: '' };
  return { kind: 'channel', channelId, spaceId: spaceId ?? null, userId, origin: null };
}

/**
 * Headless component that bridges store events to OS notifications and the
 * app badge. Renders nothing — lives alongside SoundController in AppLayout.
 *
 * A message raises a notification only when `messageAlertsUser` says it alerts
 * the user, the same rule as `message.ogg` and the server's push. Every
 * notification goes through `showAlertNotification`, which applies Do Not
 * Disturb, the device's notification setting, and leaves to the push worker
 * what an instance pushes to this browser. The badge applies none of those,
 * because it is silent (sounds.md).
 *
 * Clicks arrive from three places and are handled alike: the desktop app's
 * notification, a browser notification this page raised, and the push worker
 * (a message to an open window, or `?pushClick=` on the window it opened).
 */
export function NotificationController() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const isInitialMount = useRef(true);
  const windowFocused = useRef(true);

  // ─── Clicks ──────────────────────────────────────────────────────────────

  useEffect(() => {
    let pending: { target: ClickTarget; expires: number } | null = null;

    /** Open what `target` names. False while its conversation is not loaded yet. */
    const open = (target: ClickTarget): boolean => {
      const mine = isMyAccount(target.userId, target.origin);
      // Not known yet (the app is still loading): wait. Someone else's: drop it.
      if (mine === null) return false;
      if (!mine) return true;
      const ui = useUIStore.getState();
      if (target.kind === 'friends') {
        navigate('/channels/@me');
        return true;
      }
      const spaces = useSpaceStore.getState();
      // A DM may arrive under another instance's copy of the conversation:
      // open the copy the sidebar shows.
      const dmId = target.spaceId ? null : resolveDmChannelId(target.channelId);
      const spaceId = target.spaceId ?? null;
      if (spaceId !== null && spaces.channelToSpaceMap.get(target.channelId) !== spaceId) return false;
      if (spaceId === null && !dmId) return false;
      const channelId = dmId ?? target.channelId;
      const routeSpace = spaceId ?? '@me';
      const routeSegment = spaceId ? encodeURIComponent(spaceId) : '@me';
      if (ui.isMobile) {
        const top = ui.mobileStack.at(-1);
        if (top?.screen !== 'channel-chat' || top.params?.channelId !== channelId) {
          ui.pushMobileScreen('channel-chat', { channelId, spaceId: routeSpace });
        }
      }
      navigate(`/channels/${routeSegment}/${encodeURIComponent(channelId)}`);
      return true;
    };

    const handle = (target: ClickTarget | null) => {
      if (!target) return;
      if (open(target)) {
        pending = null;
        return;
      }
      // Opened from a push before the app loaded the conversation: wait for it.
      pending = { target, expires: Date.now() + PENDING_CLICK_TIMEOUT_MS };
    };

    const retryPending = () => {
      if (!pending) return;
      if (Date.now() > pending.expires) {
        pending = null;
        return;
      }
      if (open(pending.target)) pending = null;
    };
    const unsubscribeSpaces = useSpaceStore.subscribe(retryPending);
    const unsubscribeAuth = useAuthStore.subscribe(retryPending);

    const unsubscribeLocal = onNotificationClick((options) => handle(localClickTarget(options)));

    const onWorkerMessage = (event: MessageEvent) => {
      const message = event.data as { type?: unknown; data?: unknown } | null;
      if (message?.type === 'backspace-push-click') handle(pushClickTarget(message.data));
    };
    const container = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    container?.addEventListener('message', onWorkerMessage);
    container?.startMessages();

    // A window the push worker opened carries the click in its URL.
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('pushClick');
    if (raw !== null) {
      params.delete('pushClick');
      const query = params.toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
      try {
        handle(pushClickTarget(JSON.parse(raw)));
      } catch {
        // Not JSON: nothing to open.
      }
    }

    return () => {
      unsubscribeSpaces();
      unsubscribeAuth();
      unsubscribeLocal();
      container?.removeEventListener('message', onWorkerMessage);
    };
  }, [navigate]);

  // ─── Window focus ────────────────────────────────────────────────────────

  useEffect(() => {
    if (isElectron() && window.backspace) {
      window.backspace.onWindowFocusChange((focused) => {
        windowFocused.current = focused;
      });
    }

    // Browser fallback focus tracking
    const onFocus = () => { windowFocused.current = true; };
    const onBlur = () => { windowFocused.current = false; };
    const onVisibility = () => {
      windowFocused.current = document.visibilityState === 'visible' && document.hasFocus();
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);

    // Sync initial state
    windowFocused.current = document.hasFocus();

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // ─── Badge ───────────────────────────────────────────────────────────────

  useEffect(() => {
    let last = -1;
    const refresh = () => {
      const spaces = useSpaceStore.getState();
      const { counts, mentions } = useUnreadCountStore.getState();
      const count = appBadgeCount({
        dmChannels: spaces.dmChannels,
        channelOriginMap: spaces.channelOriginMap,
        unreadChannels: useChatStore.getState().unreadChannels,
        unreadCounts: counts,
        mentionCounts: mentions,
        pendingIncomingRequests: useSocialStore.getState().requests
          .filter((request) => request.status === 'pending' && isIncomingRequest(request)).length,
      });
      if (count !== last) {
        last = count;
        updateBadgeCount(count);
      }
    };
    refresh();
    const unsubscribers = [
      useChatStore.subscribe(refresh),
      useSpaceStore.subscribe(refresh),
      useUnreadCountStore.subscribe(refresh),
      useSocialStore.subscribe(refresh),
    ];
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
      updateBadgeCount(0);
    };
  }, []);

  // ─── Messages ────────────────────────────────────────────────────────────

  useEffect(() => {
    const timer = setTimeout(() => {
      isInitialMount.current = false;
    }, 1000);

    const unsubscribeChat = useChatStore.subscribe((state, prevState) => {
      if (isInitialMount.current) return;
      if (state.realtimeMessageEvents === prevState.realtimeMessageEvents) return;

      if (windowFocused.current) return;
      const newEvents = addedRealtimeMessageEvents(prevState.realtimeMessageEvents, state.realtimeMessageEvents);
      // One notification per batch: the first message that alerts the user.
      const alert = newEvents.find((event) => messageAlertsUser(event));
      if (!alert) return;
      const spaces = useSpaceStore.getState();
      const { message } = alert;
      // i18n.t, not a hook: read at notification time, in the language
      // selected now rather than when this subscription was made.
      const displayName = message.user?.displayName || message.user?.username || i18n.t('chat:notification.unknownSender');
      const body = isStickerMessage(message.content)
        ? i18n.t('chat:stickers.sticker')
        : message.content
          ? notificationMessageText(message.content, alert.channelId)
          : i18n.t('chat:notification.attachmentOnly');
      // The event's channel id is the one the message was filed under; a
      // DM message has no `channelId` of its own (it has `dmChannelId`).
      showAlertNotification('message', displayName, body, {
        channelId: alert.channelId,
        spaceId: spaces.channelToSpaceMap.get(alert.channelId),
        userId: currentUser?.id,
      }, getChannelOrigin(alert.channelId));
    });

    return () => {
      clearTimeout(timer);
      unsubscribeChat();
    };
  }, [currentUser?.id]);

  // ─── Friend requests ─────────────────────────────────────────────────────

  useEffect(() => {
    // Requests already pending when this session loaded them are not news.
    let known: Set<string> | null = null;
    const incomingIds = () => new Set(
      useSocialStore.getState().requests
        .filter((request) => request.status === 'pending' && isIncomingRequest(request))
        .map((request) => `${request._instanceOrigin}|${request.id}`),
    );
    const timer = setTimeout(() => { known = incomingIds(); }, 1000);

    const unsubscribe = useSocialStore.subscribe((state, prev) => {
      const seen = known;
      if (state.requests === prev.requests || seen === null) return;
      const added = state.requests.find((request) =>
        request.status === 'pending' && isIncomingRequest(request) && !seen.has(`${request._instanceOrigin}|${request.id}`));
      known = incomingIds();
      if (!added || windowFocused.current) return;
      const name = added.user?.displayName || added.user?.username || i18n.t('chat:notification.unknownSender');
      showAlertNotification(
        'friend_request',
        i18n.t('social:notifications.friendRequestTitle'),
        i18n.t('social:notifications.friendRequestBody', { name }),
        { userId: useAuthStore.getState().user?.id },
        added._instanceOrigin,
      );
    });

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  // ─── Calls ───────────────────────────────────────────────────────────────

  useEffect(() => {
    let prevIncoming: { dmChannelId: string | null; callerId: string; callerName: string } | null = null;

    const unsubscribe = useVoiceStore.subscribe((state) => {
      if (state.incomingCall && !prevIncoming && !windowFocused.current) {
        const dmChannelId = state.incomingCall.dmChannelId;
        showAlertNotification(
          'incoming_call',
          i18n.t('voice:incomingCall.notificationTitle'),
          i18n.t('voice:incomingCall.notificationBody', { name: state.incomingCall.callerName }),
          {
            channelId: dmChannelId ?? undefined,
            userId: useAuthStore.getState().user?.id,
          },
          dmChannelId ? getChannelOrigin(dmChannelId) : '',
        );
      }
      prevIncoming = state.incomingCall;
    });
    return unsubscribe;
  }, []);

  return null;
}
