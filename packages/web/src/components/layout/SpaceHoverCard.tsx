import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { User } from '@backspace/shared';
import { Avatar } from '../ui/Avatar';
import { Tooltip } from '../ui/Tooltip';
import { useUIStore } from '../../stores/uiStore';
import { useFloatingPosition } from '../../hooks/useFloatingPosition';
import { usePortalContainer } from '../../hooks/usePortalContainer';
import { useDismissOnEscape } from '../../hooks/useDismissOnEscape';
import { useSpaceHasVoice, useSpaceVoiceUsers } from '../../hooks/useSpaceVoicePresence';
import { useCanonicalUserView } from '../../utils/userViewLookup';
import { splitVoicePreview } from '../../utils/spaceVoicePresence';

/** Hover time before the card opens; the same as the sidebar's tooltips. */
const SHOW_DELAY_MS = 300;
/**
 * Grace before the card closes once the pointer leaves the icon or the card,
 * long enough to cross the gap between them: the card is interactive (each
 * avatar names its person on hover), so the pointer has to be able to reach it.
 */
const HIDE_DELAY_MS = 150;
/** Avatar edge in px; must match the `w-8 h-8` placeholders and the `+N` disc below. */
const AVATAR_PX = 32;

interface SpaceHoverCardProps {
  spaceId: string;
  /** The instance that issued `spaceId` ('' is home). */
  origin: string;
  /** The card's first line: the space name, with its instance for a remote space. */
  title: string;
  children: React.ReactNode;
  /**
   * Open only while someone is in voice. For an anchor that already shows the
   * space name (a folder flyout row); otherwise the card stands in for the
   * name tooltip and opens on every hover.
   */
  voiceOnly?: boolean;
  /** Classes of the wrapper that receives the hover; `relative inline-flex` by default, like `Tooltip`. */
  anchorClassName?: string;
}

/**
 * The hover card of a space in the space sidebar. With nobody in voice it is
 * the plain name tooltip (`Tooltip`'s look and timing). With someone in voice
 * it also lists them: a heading with the count, the first
 * `SPACE_VOICE_PREVIEW_LIMIT` avatars and a `+N` disc for the rest, each
 * avatar named by a tooltip as in the stream watchers list. One component for
 * both, so the icon underneath is not remounted when voice starts or ends.
 *
 * No hover on touch screens: there it renders its children alone.
 */
export function SpaceHoverCard({ spaceId, origin, title, children, voiceOnly = false, anchorClassName = 'relative inline-flex' }: SpaceHoverCardProps) {
  const isMobile = useUIStore((s) => s.isMobile);
  const hasVoice = useSpaceHasVoice(spaceId, origin);

  const [isVisible, setIsVisible] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const showTimer = useRef<ReturnType<typeof setTimeout>>();
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const anchorRef = useRef<HTMLDivElement>(null);
  const floatingRef = useRef<HTMLDivElement>(null);
  const portalContainer = usePortalContainer();

  const open = isVisible && (hasVoice || !voiceOnly);
  const { style } = useFloatingPosition(anchorRef, floatingRef, {
    placement: 'right',
    offset: 8,
    enabled: open,
  });

  const clearTimers = useCallback(() => {
    if (showTimer.current) clearTimeout(showTimer.current);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    showTimer.current = undefined;
    hideTimer.current = undefined;
  }, []);

  const show = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
    }
    if (isVisible || showTimer.current) return;
    setIsPending(true);
    showTimer.current = setTimeout(() => {
      showTimer.current = undefined;
      setIsPending(false);
      setIsVisible(true);
    }, SHOW_DELAY_MS);
  }, [isVisible]);

  const hideNow = useCallback(() => {
    clearTimers();
    setIsPending(false);
    setIsVisible(false);
  }, [clearTimers]);

  const scheduleHide = useCallback(() => {
    if (showTimer.current) {
      clearTimeout(showTimer.current);
      showTimer.current = undefined;
    }
    setIsPending(false);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      hideTimer.current = undefined;
      setIsVisible(false);
    }, HIDE_DELAY_MS);
  }, []);

  // Only the card with people in it can be hovered; the plain tooltip closes
  // as soon as the pointer leaves the icon, like `Tooltip`.
  const leaveAnchor = hasVoice ? scheduleHide : hideNow;

  // Escape closes it, or cancels one still waiting out its delay; it reopens
  // only when the pointer leaves and comes back.
  useDismissOnEscape(!isMobile && (isPending || isVisible), hideNow);

  useEffect(() => clearTimers, [clearTimers]);

  // Below every hook: isMobile flips with the viewport (see `Tooltip`).
  if (isMobile) return <>{children}</>;

  return (
    <div ref={anchorRef} className={anchorClassName} onMouseEnter={show} onMouseLeave={leaveAnchor}>
      {children}
      {open && createPortal(
        hasVoice ? (
          <div
            ref={floatingRef}
            role="tooltip"
            style={style}
            onMouseEnter={show}
            onMouseLeave={scheduleHide}
            // A folder flyout closes on a press outside itself; this card is
            // part of it while it hangs off one of its rows.
            data-flyout-safe=""
            data-testid="space-voice-card"
            className="w-max min-w-[200px] glass rounded-lg overflow-hidden"
          >
            <SpaceVoiceCardBody spaceId={spaceId} origin={origin} title={title} />
          </div>
        ) : (
          <div
            ref={floatingRef}
            role="tooltip"
            style={style}
            className="px-3 py-1.5 text-sm font-medium text-txt-primary glass rounded-md whitespace-nowrap pointer-events-none"
          >
            {title}
          </div>
        ),
        portalContainer,
      )}
    </div>
  );
}

/** The card's content while someone is in voice. Mounted only while the card is open, so the member list is fetched on hover only. */
function SpaceVoiceCardBody({ spaceId, origin, title }: { spaceId: string; origin: string; title: string }) {
  const { t } = useTranslation('spaces');
  const { userIds, resolve } = useSpaceVoiceUsers(spaceId, origin, true);
  const { shown, overflow } = splitVoicePreview(userIds);

  return (
    <>
      <div className="px-3 py-2 border-b border-border-hard">
        <p className="text-sm font-medium text-txt-primary whitespace-nowrap">{title}</p>
        <p className="mt-0.5 text-xs font-bold uppercase tracking-wider text-txt-tertiary">
          {t('sidebar.space.voiceHeading', { count: userIds.length })}
        </p>
      </div>
      <ul className="mx-[9px] my-[7px] p-[3px] flex gap-1.5">
        {shown.map((userId) => {
          const user = resolve(userId);
          return user ? (
            <VoiceMemberAvatar key={userId} user={user} origin={origin} />
          ) : (
            <li key={userId} className="flex" data-testid="space-voice-placeholder">
              <span aria-hidden="true" className="block w-8 h-8 rounded-full bg-white/[0.06] animate-pulse" />
              <span className="sr-only">{t('sidebar.space.voiceLoading')}</span>
            </li>
          );
        })}
        {overflow > 0 && (
          <li className="flex" data-testid="space-voice-overflow">
            <span
              aria-hidden="true"
              className="flex items-center justify-center w-8 h-8 rounded-full bg-white/[0.08] text-[12px] font-bold tabular-nums text-txt-secondary"
            >
              +{overflow}
            </span>
            <span className="sr-only">{t('sidebar.space.voiceMore', { count: overflow })}</span>
          </li>
        )}
      </ul>
    </>
  );
}

/** One person in voice: their avatar, named by a tooltip shown at once on hover. */
function VoiceMemberAvatar({ user, origin }: { user: User; origin: string }) {
  const view = useCanonicalUserView(user, origin);
  const name = view.displayName || view.username;
  return (
    <li className="flex">
      <Tooltip content={name} position="top" delay={0}>
        <Avatar src={view.avatar} name={name} size={AVATAR_PX} userId={user.homeUserId ?? user.id} user={view} />
        {/* The tooltip shows on hover only; screen readers read this instead. */}
        <span className="sr-only">{name}</span>
      </Tooltip>
    </li>
  );
}
