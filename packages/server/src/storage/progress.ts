import type { UploadProcessing } from '@backspace/shared';
import { uploadStore } from './index.js';

/** The original supplies the byte count. Both it and its preview must be published. */
export function attachmentProcessing(attachment: {
  filename: string;
  thumbnailFilename?: string | null;
  size: number;
}): UploadProcessing | undefined {
  const store = uploadStore();
  const original = store.processing?.(attachment.filename);
  const preview = attachment.thumbnailFilename ? store.processing?.(attachment.thumbnailFilename) : undefined;
  if (!original && !preview) return;
  return {
    loaded: original?.loaded ?? attachment.size,
    total: attachment.size,
    retrying: !!(original?.retrying || preview?.retrying),
  };
}
