import { useUIStore } from '../stores/uiStore';
import { useTransferStore } from '../stores/transferStore';
import i18n from '../i18n';

function deriveFilename(url: string): string {
  try {
    const u = new URL(url, window.location.origin);
    const last = u.pathname.split('/').pop() || 'image';
    return last.split('?')[0] || 'image';
  } catch {
    return url.split('/').pop()?.split('?')[0] ?? 'image';
  }
}

/**
 * Downloads an image via the transfer manager. Falls back to opening in a new
 * tab if the transfer pipeline can't fetch the URL (e.g., CORS).
 */
export async function saveImage(url: string, filename?: string): Promise<void> {
  const fname = filename ?? deriveFilename(url);

  try {
    const transferId = await useTransferStore.getState().startDownload(url, {
      filename: fname,
      mimetype: 'image/*',
      tray: true,
    });
    // startDownload never throws on user-cancel — it sets state to 'aborted'
    // and resolves with the id. Detect that and stay silent.
    const t = useTransferStore.getState().get(transferId);
    if (t?.state === 'failed') {
      throw new Error(t.error?.message ?? 'Download failed');
    }
  } catch {
    window.open(url, '_blank', 'noopener');
    useUIStore.getState().addToast('Opened in new tab', 'info', 3000);
  }
}

/** What ended up on the clipboard. */
type CopyOutcome = 'image' | 'gifLink' | 'imageLink';

const COPY_TOASTS = {
  image: { key: 'chat:imageClipboard.copied', type: 'success' },
  gifLink: { key: 'chat:imageClipboard.gifLinkCopied', type: 'success' },
  imageLink: { key: 'chat:imageClipboard.linkCopied', type: 'info' },
} as const satisfies Record<CopyOutcome, { key: string; type: 'info' | 'success' }>;

/**
 * Puts the image on the clipboard as PNG, or its address when the image
 * cannot be: a GIF keeps its animation only as a link, and an image the page
 * may not read (CORS) or not convert falls back to its link. Throws when the
 * clipboard refuses even text, as outside a secure context, where
 * `navigator.clipboard` does not exist.
 */
async function writeImageToClipboard(url: string): Promise<CopyOutcome> {
  // GIFs lose animation when converted to PNG — copy the URL instead
  if (isGifUrl(url)) {
    await navigator.clipboard.writeText(url);
    return 'gifLink';
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();

    // If the server returned a GIF despite the URL not ending in .gif
    if (blob.type === 'image/gif') {
      await navigator.clipboard.writeText(url);
      return 'gifLink';
    }

    const pngBlob = blob.type === 'image/png' ? blob : await convertToPng(blob);

    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': pngBlob }),
    ]);
    return 'image';
  } catch {
    await navigator.clipboard.writeText(url);
    return 'imageLink';
  }
}

/**
 * Copies an image to the clipboard and says what was copied: the image, or
 * its link when only the link could be (see `writeImageToClipboard`), or that
 * nothing could be.
 */
export async function copyImageToClipboard(url: string): Promise<void> {
  const { addToast } = useUIStore.getState();
  let outcome: CopyOutcome;
  try {
    outcome = await writeImageToClipboard(url);
  } catch {
    addToast(i18n.t('chat:imageClipboard.failed'), 'warning', 3000);
    return;
  }
  const toast = COPY_TOASTS[outcome];
  addToast(i18n.t(toast.key), toast.type, 3000);
}

/** Checks if a URL points to a GIF by extension or known GIF CDN patterns. */
function isGifUrl(url: string): boolean {
  const path = url.split('?')[0]?.toLowerCase() ?? '';
  if (path.endsWith('.gif')) return true;
  // Tenor and Klipy serve GIFs even without .gif extension
  if (/media\.tenor\.com|static\.klipy\.com/.test(url)) return true;
  return false;
}

/** Draws a blob onto an offscreen canvas and exports as PNG. */
function convertToPng(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blobUrl = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(blobUrl);
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(blobUrl);
      canvas.toBlob((pngBlob) => {
        if (pngBlob) resolve(pngBlob);
        else reject(new Error('Canvas toBlob returned null'));
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(blobUrl);
      reject(new Error('Failed to load image for conversion'));
    };
    img.src = blobUrl;
  });
}
