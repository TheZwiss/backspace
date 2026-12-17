import { createContext, useCallback, useContext } from 'react';
import { useUIStore } from '../../stores/uiStore';

/** What the image menu needs to know about one image of a message. */
export interface MessageImage {
  /** The address the actions use: the full image, never a thumbnail. */
  url: string;
  /** A sticker token or a local original attachment URL; `null` for an image that cannot be collected. */
  stickerSource: string | null;
  /** The name the sticker collection keeps: the attachment's file name without its extension. */
  stickerName: string | undefined;
}

/**
 * Reads a content image the way the message menu does. `data-sticker-source`
 * names what can be collected; an attachment's `alt` is its file name.
 * `url` defaults to the image's original: an attachment draws its thumbnail
 * and names the original in `data-original-src`, which copy, save and open
 * must act on; any other image is its own original.
 */
export function describeContentImage(img: HTMLImageElement, url: string = img.dataset.originalSrc ?? img.src): MessageImage {
  return {
    url,
    stickerSource: img.dataset.stickerSource ?? null,
    stickerName: img.alt.replace(/\.[^.]+$/, '').slice(0, 100),
  };
}

/**
 * Provided by a sent message: opens the preview for one of its images with
 * the message's menu attached, so the preview can act on the message too.
 * Absent around images that belong to no message, and around a message that
 * is still being sent.
 */
export const MessageImagePreviewContext = createContext<((image: MessageImage) => void) | null>(null);

/**
 * How a message image opens the preview: through the message when there is
 * one, else the plain preview with only the image actions. `img` is the
 * element clicked; without it the preview gets no message menu.
 */
export function useOpenImagePreview(): (url: string, img: HTMLImageElement | null) => void {
  const openFromMessage = useContext(MessageImagePreviewContext);
  const openImagePreview = useUIStore((s) => s.openImagePreview);
  return useCallback((url: string, img: HTMLImageElement | null) => {
    if (openFromMessage && img) openFromMessage(describeContentImage(img, url));
    else openImagePreview(url);
  }, [openFromMessage, openImagePreview]);
}
