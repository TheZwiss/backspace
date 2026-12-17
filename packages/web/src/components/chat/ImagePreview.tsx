import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../../stores/uiStore';
import { menuPositionFor, useContextMenuStore } from '../../stores/contextMenuStore';
import { saveImage, copyImageToClipboard } from '../../utils/imageActions';
import { isElectron } from '../../platform/platform';
import { buildImageMenuItems } from './imageMenuItems';

export function ImagePreview() {
  const { t } = useTranslation(['chat', 'common']);
  const imageUrl = useUIStore((s) => s.imagePreviewUrl);
  const closeImagePreview = useUIStore((s) => s.closeImagePreview);
  const activeModal = useUIStore((s) => s.activeModal);
  // A press that only dismissed the open menu must not close the preview too.
  const pressClosedMenu = useRef(false);

  if (activeModal !== 'imagePreview' || !imageUrl) return null;

  // The menu of the image where the preview was opened: the message's whole
  // menu when the image is a message's, else the image actions alone.
  const openMenu = (position: { x: number; y: number }) => {
    const source = useUIStore.getState().imagePreviewMenuSource;
    const items = source ? source.buildItems() : buildImageMenuItems({ imageUrl });
    if (items.length > 0) useContextMenuStore.getState().open(position, items);
  };

  // The menu's own click-away layer sits below the preview, so a press on the
  // preview while the menu is open lands here: it closes the menu and nothing else.
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    pressClosedMenu.current = useContextMenuStore.getState().menu !== null;
    if (pressClosedMenu.current) useContextMenuStore.getState().close();
  };

  const handleBackdropClick = () => {
    if (pressClosedMenu.current) {
      pressClosedMenu.current = false;
      return;
    }
    closeImagePreview();
  };

  // Fixed positioning escapes App's 32px title bar and 1px divider. Keep the
  // preview below that native-control area without changing browser layout.
  const topInsetClass = isElectron() ? 'top-[var(--titlebar-inset)]' : 'top-0';

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-[200] flex items-center justify-center bg-surface-overlay animate-fade-in cursor-pointer ${topInsetClass}`}
      onMouseDown={handleMouseDown}
      onClick={handleBackdropClick}
    >
      {/* Toolbar: download, copy, more actions, close */}
      <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
        <button
          className="text-white/70 hover:text-white transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            saveImage(imageUrl);
          }}
          title={t('chat:preview.save')}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
          </svg>
        </button>
        <button
          className="text-white/70 hover:text-white transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            copyImageToClipboard(imageUrl);
          }}
          title={t('chat:preview.copy')}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M21 9v10c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2V5c0-1.1.9-2 2-2h7l6 6zm-2 1h-5V4H8v15h11V10zM3 15V3c0-1.1.9-2 2-2h9v2H5v12H3z" />
          </svg>
        </button>
        <button
          className="text-white/70 hover:text-white transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            // A second press on the button closes the menu it opened.
            if (pressClosedMenu.current) {
              pressClosedMenu.current = false;
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            openMenu({ x: rect.left, y: rect.bottom + 6 });
          }}
          title={t('chat:preview.more')}
          aria-label={t('chat:preview.more')}
          aria-haspopup="menu"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
        <button
          className="text-white/70 hover:text-white transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            closeImagePreview();
          }}
          title={t('common:actions.close')}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.4 4L12 10.4L5.6 4L4 5.6L10.4 12L4 18.4L5.6 20L12 13.6L18.4 20L20 18.4L13.6 12L20 5.6L18.4 4Z" />
          </svg>
        </button>
      </div>
      <img
        src={imageUrl}
        alt={t('chat:preview.alt')}
        className="max-w-[calc(90*var(--app-vw))] max-h-[calc(90*var(--app-vh))] object-contain rounded shadow-elevation-high"
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openMenu(menuPositionFor(e));
        }}
      />
    </div>
  );
}
