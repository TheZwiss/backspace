import path from 'path';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { discardUpload } from '../storage/publish.js';
import { isUploadName } from '../storage/store.js';
import { getDb, schema } from '../db/index.js';
import { thumbFilename } from './thumbnail.js';

// A channel or account deletion may release thousands of files at once.
// Bound background S3 requests so they don't exhaust the download pool.
const deletions = Array.from({ length: 4 }, () => Promise.resolve());
let next = 0;

function scheduleDeletion(filename: string): void {
  if (config.storage?.backend !== 's3') {
    void discardUpload(filename);
    return;
  }
  const index = next;
  next = (next + 1) % deletions.length;
  deletions[index] = deletions[index]!.then(() => discardUpload(filename));
}

export async function drainUploadDeletions(): Promise<void> {
  await Promise.all(deletions);
}

/**
 * Runs after DB mutations, including synchronous WebSocket and relay handlers.
 * Removal is best effort. The daily orphan sweep retries failed deletions.
 * Pending federated attachments can still contain a peer URL, never a local key.
 */
export function deleteUploadFile(filename: string): void {
  if (filename.startsWith('http://') || filename.startsWith('https://')) return;
  const safeName = path.basename(filename);
  if (!isUploadName(safeName)) return;
  scheduleDeletion(safeName);
  scheduleDeletion(thumbFilename(safeName));
}

export function deleteAttachmentFiles(rows: { filename: string }[]): void {
  for (const row of rows) deleteUploadFile(row.filename);
}

/**
 * Delete the attachment DB record for a given filename, plus its thumbnail.
 * Used when profile images (avatars, banners, icons) are set or replaced —
 * the file reference moves to users/spaces tables, making the attachment
 * record unnecessary. Idempotent (no-op if record doesn't exist).
 */
export function deleteAttachmentByFilename(filename: string): void {
  const db = getDb();
  const safeName = path.basename(filename);

  // Read the record first to get the thumbnail filename before deleting
  const record = db.select({
    id: schema.attachments.id,
    thumbnailFilename: schema.attachments.thumbnailFilename,
  }).from(schema.attachments)
    .where(eq(schema.attachments.filename, safeName))
    .get();
  if (!record) return;

  // Profile images no longer need thumbnails.
  if (record.thumbnailFilename) {
    scheduleDeletion(path.basename(record.thumbnailFilename));
  }

  // Delete the attachment record
  db.delete(schema.attachments)
    .where(eq(schema.attachments.id, record.id))
    .run();
}
