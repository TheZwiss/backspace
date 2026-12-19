import type { Readable } from 'node:stream';
import type { OrphanedFile, UploadProcessing } from '@backspace/shared';

export interface ByteRange { start: number; end: number }

export interface StoredBody { stream: Readable; length: number }

/** Reserve local capacity or send parts ahead. Commit makes the file readable. */
export interface StagedUpload {
  /** Confirmed bytes in a still-unpublished multipart upload, if supported. */
  confirmed?(): number;
  stage?(availableBytes: number): Promise<void>;
  commit(): Promise<void>;
  abort(): Promise<void>;
}

/** A multipart upload can outlive a PATCH and follow the file into the disk queue. */
export interface MultipartUpload {
  confirmed(): number;
  advance(available: number): void;
  drain(): Promise<void>;
  waitForSlot(): Promise<void>;
  complete(): Promise<void>;
  abort(): Promise<void>;
}

export interface UploadStore {
  /** A queued file remains pending through multipart completion and retries. */
  processing?(filename: string): UploadProcessing | undefined;
  reserveUpload?(filename: string, stagedPath: string, size: number): StagedUpload | undefined;
  beginMultipart?(filename: string, stagedPath: string, size: number): Promise<StagedUpload>;
  /** Publish a complete file and consume its staging path on success. */
  commit(filename: string, stagedPath: string): Promise<void>;
  putBytes(filename: string, bytes: Buffer): Promise<void>;
  size(filename: string): Promise<number | null>;
  read(filename: string, range?: ByteRange): Promise<StoredBody | null>;
  remove(filename: string): Promise<void>;
  /** Only immediate children of the upload root. Stickers have a separate lifecycle. */
  list(): Promise<OrphanedFile[]>;
}

export function isUploadName(name: string): boolean {
  return !!name && !name.startsWith('.') && !/[\\/\0]/.test(name);
}

export function checkedKey(key: string): string {
  if (!isUploadName(key) && !/^stickers\/[a-f0-9]{64}\.webp$/.test(key)) {
    throw new Error('Invalid upload key');
  }
  return key;
}
