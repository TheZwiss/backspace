import { useFullscreenElement } from '../../hooks/usePortalContainer';

/**
 * The desktop app's title bar strip: the band at the top of the window that
 * the frameless window is dragged by (`.titlebar-drag`), its height the
 * `--titlebar-inset` the rest of the layout leaves free (desktop.md, "Window
 * Management").
 *
 * While an element is in browser fullscreen (a call or a stream), the strip is
 * hidden behind it but Electron still treats its area as a drag region: on
 * macOS every click in the top band then moves the window instead of reaching
 * the fullscreen view's own buttons (chat, transfers, members). So the strip
 * stops being draggable while anything is fullscreen. It keeps its height, so
 * the layout behind does not reflow on entering or leaving fullscreen.
 */
export function TitleBarStrip() {
  const fullscreenElement = useFullscreenElement();
  return (
    <div
      data-testid="titlebar-strip"
      className={`flex-shrink-0 bg-surface-base border-b border-border-hard ${fullscreenElement ? 'titlebar-no-drag' : 'titlebar-drag'}`}
      style={{ height: 'var(--titlebar-inset)', borderBottomWidth: 'calc(1px / var(--interface-scale))' }}
    />
  );
}
