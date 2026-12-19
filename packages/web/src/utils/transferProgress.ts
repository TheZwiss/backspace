import type { TransferState, TransferType } from '../stores/transferStore';

/** tus reports the last byte sent before the server replies with the attachment. */
export function transferProgress(type: TransferType, state: TransferState, loaded: number, total: number) {
  const uploading = type === 'upload' && state !== 'completed';
  return {
    finalizing: uploading && state === 'active' && loaded >= total,
    percent: total > 0 ? Math.min(uploading ? 99 : 100, Math.round(loaded / total * 100)) : 0,
  };
}
