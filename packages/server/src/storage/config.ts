export interface S3Config {
  backend: 's3';
  bucket: string;
  region: string;
  prefix: string;
  endpoint?: string;
  forcePathStyle: boolean;
  uploadQueueBytes: number;
  partSizeMiB: number;
  uploadConcurrency: number;
}

function boundedInteger(env: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const value = env[key]?.trim();
  if (!value) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new Error(`${key} must be an integer between ${min} and ${max}`);
  }
  return Number(value);
}

export function storageConfig(env: NodeJS.ProcessEnv): { backend: 'local' } | S3Config {
  const backend = env.STORAGE_BACKEND?.trim() || 'local';
  if (backend === 'local') return { backend };
  if (backend !== 's3') throw new Error('STORAGE_BACKEND must be local or s3');

  const bucket = env.S3_BUCKET?.trim();
  if (!bucket || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(bucket)) {
    throw new Error('S3_BUCKET must be a bucket name');
  }
  // The janitor owns this namespace. Never let an empty value target the bucket root.
  const prefix = (env.S3_PREFIX?.trim() || 'backspace/uploads').replace(/\/$/, '');
  if (prefix.split('/').some(part => !/^[\w.-]+$/.test(part) || part === '.' || part === '..')) {
    throw new Error('S3_PREFIX must be a relative path with no empty, . or .. segments');
  }
  const endpoint = env.S3_ENDPOINT?.trim() || undefined;
  if (endpoint) {
    const url = URL.parse(endpoint);
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('S3_ENDPOINT must be an HTTP(S) URL without credentials, query or fragment');
    }
  }
  const style = env.S3_FORCE_PATH_STYLE?.trim() || 'false';
  if (!['true', 'false', '1', '0'].includes(style)) {
    throw new Error('S3_FORCE_PATH_STYLE must be true or false');
  }
  if (Boolean(env.AWS_ACCESS_KEY_ID) !== Boolean(env.AWS_SECRET_ACCESS_KEY)) {
    throw new Error('Set both AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY or use an AWS credential provider');
  }
  const budget = env.S3_UPLOAD_QUEUE_BYTES?.trim() || '0';
  if (!/^\d+$/.test(budget) || !Number.isSafeInteger(Number(budget))) {
    throw new Error('S3_UPLOAD_QUEUE_BYTES must be a non-negative integer number of bytes');
  }
  return {
    backend, bucket, endpoint, prefix: prefix + '/',
    region: env.S3_REGION?.trim() || env.AWS_REGION?.trim() || 'us-east-1',
    forcePathStyle: style === 'true' || style === '1',
    uploadQueueBytes: Number(budget),
    partSizeMiB: boundedInteger(env, 'S3_PART_SIZE_MIB', 32, 5, 128),
    uploadConcurrency: boundedInteger(env, 'S3_UPLOAD_CONCURRENCY', 4, 1, 8),
  };
}
