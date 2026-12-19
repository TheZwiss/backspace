import { describe, expect, it } from 'vitest';
import { storageConfig } from './config.js';

describe('upload storage configuration', () => {
  it('keeps disk storage as the default even when S3 variables are present', () => {
    expect(storageConfig({ S3_BUCKET: 'unrelated' })).toEqual({ backend: 'local' });
  });

  it('validates part size and per-file concurrency separately from the disk budget', () => {
    const env = { STORAGE_BACKEND: 's3', S3_BUCKET: 'media' };
    expect(storageConfig(env)).toMatchObject({ partSizeMiB: 32, uploadConcurrency: 4 });
    expect(storageConfig({ ...env, S3_PART_SIZE_MIB: '64', S3_UPLOAD_CONCURRENCY: '1' }))
      .toMatchObject({ partSizeMiB: 64, uploadConcurrency: 1 });
    for (const value of ['4', '129', '32MB', '5.5']) {
      expect(() => storageConfig({ ...env, S3_PART_SIZE_MIB: value })).toThrow(/S3_PART_SIZE_MIB/);
    }
    for (const value of ['0', '9', '2.5', 'many']) {
      expect(() => storageConfig({ ...env, S3_UPLOAD_CONCURRENCY: value })).toThrow(/S3_UPLOAD_CONCURRENCY/);
    }
  });

  it('only enables queued acknowledgements for a positive, safe byte budget', () => {
    const env = { STORAGE_BACKEND: 's3', S3_BUCKET: 'media' };
    expect(storageConfig(env)).toMatchObject({ uploadQueueBytes: 0 });
    expect(storageConfig({ ...env, S3_UPLOAD_QUEUE_BYTES: ' 2147483648 ' })).toMatchObject({ uploadQueueBytes: 2147483648 });
    for (const value of ['-1', '1.2', '1e6', '2GB', '9007199254740992']) {
      expect(() => storageConfig({ ...env, S3_UPLOAD_QUEUE_BYTES: value })).toThrow(/S3_UPLOAD_QUEUE_BYTES/);
    }
  });

  it('requires an explicit backend, bucket and isolated, relative prefix for S3', () => {
    expect(() => storageConfig({ STORAGE_BACKEND: 's-3' })).toThrow(/STORAGE_BACKEND/);
    expect(() => storageConfig({ STORAGE_BACKEND: 's3' })).toThrow(/S3_BUCKET/);
    const env = { STORAGE_BACKEND: 's3', S3_BUCKET: 'media' };
    for (const prefix of ['/', '/absolute', '../data', 'a//b', 'a/./b', 'a\\b']) {
      expect(() => storageConfig({ ...env, S3_PREFIX: prefix })).toThrow(/S3_PREFIX/);
    }
    expect(() => storageConfig({ ...env, S3_ENDPOINT: 'https://user:pass@host' })).toThrow(/S3_ENDPOINT/);
    expect(() => storageConfig({ ...env, S3_FORCE_PATH_STYLE: 'maybe' })).toThrow(/S3_FORCE_PATH_STYLE/);
    expect(() => storageConfig({ ...env, AWS_ACCESS_KEY_ID: 'only-one' })).toThrow(/AWS_SECRET_ACCESS_KEY/);
    expect(storageConfig(env)).toMatchObject({ backend: 's3', prefix: 'backspace/uploads/', region: 'us-east-1' });
    expect(storageConfig({ ...env, S3_PREFIX: 'chat/media', S3_FORCE_PATH_STYLE: 'true' }))
      .toMatchObject({ prefix: 'chat/media/', forcePathStyle: true });
  });
});
