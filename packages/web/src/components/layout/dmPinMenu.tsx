import { DM_SIDEBAR_PIN_LIMIT, type DmChannel } from '@backspace/shared';
import type { ContextMenuItem } from '../../stores/contextMenuStore';
import { isDmPinned, useDmSidebarPinStore } from '../../stores/dmSidebarPinStore';
import { useUIStore } from '../../stores/uiStore';
import i18n from '../../i18n';

/**
 * The "Pin to sidebar" / "Unpin from sidebar" entry of a DM's context menu,
 * shared by the DM list and the DM bubbles of the space sidebar
 * (dm-system.md, "Sidebar pins"). Built when the menu opens, so its words
 * are in the language selected then.
 */
export function dmPinMenuItem(dm: Pick<DmChannel, 'id' | 'federatedId'>): ContextMenuItem {
  const pinned = isDmPinned(useDmSidebarPinStore.getState().pins, dm);
  return {
    key: 'sidebar-pin',
    type: 'action',
    label: pinned ? i18n.t('spaces:sidebar.dmPins.unpin') : i18n.t('spaces:sidebar.dmPins.pin'),
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z" />
      </svg>
    ),
    onClick: () => {
      void useDmSidebarPinStore.getState().setPinned(dm, !pinned).then((done) => {
        if (!done) {
          useUIStore.getState().addToast(i18n.t('spaces:sidebar.dmPins.limitReached', { max: DM_SIDEBAR_PIN_LIMIT }), 'warning', 4000);
        }
      });
    },
  };
}
