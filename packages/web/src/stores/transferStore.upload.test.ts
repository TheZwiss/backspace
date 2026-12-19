import { describe, it, expect, vi, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';

// We mock tus-js-client to drive lifecycle synchronously without real network.
const startMock = vi.fn();
const abortMock = vi.fn().mockResolvedValue(undefined);
// Captures every set of UploadOptions handed to `new Upload(...)`. Tests can
// inspect `lastUploadOpts()` to assert on endpoint + Authorization header,
// which is the only way we verify per-origin token routing without hitting
// the network.
const constructedOpts: any[] = [];
function lastUploadOpts(): any {
  return constructedOpts[constructedOpts.length - 1];
}

vi.mock('tus-js-client', async (importOriginal) => {
  const { defaultOptions } = await importOriginal<typeof import('tus-js-client')>();
  class MockUpload {
    private opts: any;
    public url: string | null = null;
    constructor(_file: File, opts: any) {
      this.opts = opts;
      constructedOpts.push(opts);
    }
    start() {
      const finish = startMock();
      // 1. Simulate POST → Location returned.
      this.opts.onAfterResponse?.({}, {
        getHeader: (h: string) =>
          h === 'Location' ? '/api/files/abc-123' :
          h === 'Upload-Expires' ? new Date(Date.now() + 60_000).toUTCString() :
          undefined,
      });
      // 2. Simulate progress.
      this.opts.onProgress?.(50, 100);
      if (finish === false) return;
      // 3. Simulate success with a body containing Attachment JSON.
      this.opts.onSuccess?.({
        lastResponse: {
          getBody: () => JSON.stringify({
            id: 'att-9',
            filename: 'a.png',
            originalName: 'a.png',
            mimetype: 'image/png',
            size: 100,
            thumbnailFilename: null,
            width: null,
            height: null,
            duration: null,
            messageId: '',
          }),
        },
      });
    }
    abort(_terminate?: boolean) {
      return abortMock();
    }
  }
  return { Upload: MockUpload, defaultOptions };
});

// Authstore mock: provide token + user.
vi.mock('./authStore', () => ({
  useAuthStore: {
    getState: () => ({
      token: 'test-token-12345',
      user: { id: 'u-9', username: 'tester' },
    }),
  },
}));

import { useTransferStore } from './transferStore';
import { setTokenForOriginResolver } from '../utils/crossStoreResolvers';
import { useAuthStore as authStoreMod } from './authStore';

// Default resolver mirrors prod wiring: empty origin → home authStore token,
// any other origin → null (no federated instance is wired up in tests unless
// the test explicitly registers a different resolver).
function installDefaultTokenResolver(): void {
  setTokenForOriginResolver((origin: string): string | null => {
    if (origin) return null;
    return authStoreMod.getState().token ?? null;
  });
}

describe('transferStore.startUpload', () => {
  beforeEach(() => {
    useTransferStore.setState({ transfers: new Map(), hasInMemoryFile: new Set() });
    startMock.mockClear();
    abortMock.mockClear();
    constructedOpts.length = 0;
    if (typeof localStorage !== 'undefined') localStorage.clear();
    installDefaultTokenResolver();
  });

  it('drives a transfer through tus → completed with attachmentId + attachmentFilename', async () => {
    const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const id = await useTransferStore.getState().startUpload(file, { channelId: 'ch-1', tray: true });
    expect(startMock).toHaveBeenCalledTimes(1);
    const t = useTransferStore.getState().get(id);
    expect(t).toBeDefined();
    expect(t!.state).toBe('completed');
    expect(t!.attachmentId).toBe('att-9');
    expect(t!.attachmentFilename).toBe('a.png');
    // The server sends the Location as a path; the store keeps it resolved
    // against the origin it uploaded to (the page origin for home).
    expect(t!.tusUploadUrl).toBe('http://localhost:3000/api/files/abc-123');
    expect(t!.tusExpiresAt).toBeGreaterThan(Date.now());
    expect(lastUploadOpts().chunkSize).toBe(5 * 1024 * 1024);
  });

  it('uses 32 MiB requests for large files, including after a pause', async () => {
    const file = new File([], 'large.bin');
    Object.defineProperty(file, 'size', { value: 8 * 1024 ** 3 });
    startMock.mockReturnValueOnce(false);
    const store = useTransferStore.getState();
    const id = await store.startUpload(file, {});
    expect(lastUploadOpts().chunkSize).toBe(32 * 1024 * 1024);
    const report = (bytes: string) => lastUploadOpts().onAfterResponse({}, {
      getHeader: (name: string) => name === 'Upload-Storage-Bytes' ? bytes : undefined,
    });
    report('32');
    expect(store.get(id)).toMatchObject({ state: 'active', storageLoaded: 32, progress: { loaded: 50 } });
    store.pauseUpload(id);
    startMock.mockReturnValueOnce(false);
    await store.resumeUpload(id);
    expect(lastUploadOpts().uploadUrl).toBe('http://localhost:3000/api/files/abc-123');
    expect(lastUploadOpts().chunkSize).toBe(32 * 1024 * 1024);
    report('0'); // a restarted server begins a new multipart attempt
    report('invalid');
    expect(store.get(id)?.storageLoaded).toBe(0);
    store.abortUpload(id);
    store.remove(id);
  });

  it('batches processing receipts at their origin, waits for confirmation and ignores removed files', async () => {
    vi.useFakeTimers();
    const origin = 'https://remote.example.com';
    setTokenForOriginResolver(value => value === origin ? 'remote-token' : null);
    const store = useTransferStore.getState();
    const progress = { loaded: 0, total: 100, retrying: false };
    const poll = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json([
        { id: '11', processing: { ...progress, loaded: 50 } },
        { id: '12', processing: { ...progress, retrying: true } },
      ]))
      .mockResolvedValueOnce(Response.json([{ id: '11', processing: { ...progress, loaded: 100 } }]))
      .mockResolvedValueOnce(Response.json([{ id: '11', processing: null }]));
    vi.stubGlobal('fetch', poll);
    try {
      async function start(id: string, resume: boolean) {
        startMock.mockReturnValueOnce(false);
        const transfer = await store.startUpload(new File([new Uint8Array(100)], 'a.bin'), { origin });
        if (resume) {
          store.pauseUpload(transfer);
          startMock.mockReturnValueOnce(false);
          await store.resumeUpload(transfer);
        }
        lastUploadOpts().onSuccess({ lastResponse: {
          getBody: () => JSON.stringify({ id, filename: id + '.bin', processing: progress }),
        } });
        return transfer;
      }
      const first = await start('11', false);
      const second = await start('12', true);
      expect(store.get(first)).toMatchObject({ state: 'processing', attachmentId: '11', progress: { loaded: 0 } });
      expect(store.get(second)?.state).toBe('processing');
      expect(useTransferStore.getState().hasInMemoryFile.size).toBe(0);
      await vi.advanceTimersByTimeAsync(750);
      expect(poll).toHaveBeenCalledOnce();
      expect(poll.mock.calls[0]![0].toString()).toBe(origin + '/api/files/status?ids=11%2C12');
      expect(poll.mock.calls[0]![1].headers.Authorization).toBe('Bearer remote-token');
      expect(store.get(first)?.state).toBe('processing');
      await vi.advanceTimersByTimeAsync(3000);
      expect(store.get(first)?.progress.loaded).toBe(50);
      expect(store.get(second)?.processingRetrying).toBe(true);
      store.remove(second);
      await vi.advanceTimersByTimeAsync(1000);
      expect(store.get(first)).toMatchObject({ state: 'processing', progress: { loaded: 100 } });
      expect(store.get(second)).toBeUndefined();
      await vi.advanceTimersByTimeAsync(3000);
      expect(store.get(first)?.state).toBe('completed');
      expect(poll).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('resumes status checks from a persisted receipt without needing a local file', async () => {
    vi.useFakeTimers();
    const poll = vi.fn().mockResolvedValue(Response.json([{ id: '52', processing: null }]));
    vi.stubGlobal('fetch', poll);
    try {
      localStorage.setItem('transferStore@v1', JSON.stringify({
        version: 1,
        state: { transfers: [['restored', {
          id: 'restored', type: 'upload', state: 'processing', attachmentId: '52', attachmentFilename: '52.bin',
          file: { name: 'data.bin', size: 100, mimetype: 'application/octet-stream' },
          progress: { loaded: 25, total: 100 }, tray: true,
        }]] },
      }));
      await useTransferStore.persist.rehydrate();
      await vi.advanceTimersByTimeAsync(2000);
      expect(poll).toHaveBeenCalledOnce();
      expect(useTransferStore.getState().get('restored')).toMatchObject({
        state: 'completed', progress: { loaded: 100, total: 100 },
      });
      expect(startMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('falls back once for a proxy PATCH size limit and preserves the other tus retry decisions', async () => {
    const file = new File([], 'large.bin');
    Object.defineProperty(file, 'size', { value: 64 * 1024 * 1024 });
    await useTransferStore.getState().startUpload(file, {});
    const opts = lastUploadOpts();
    const retry = (method: string, status: number) => opts.onShouldRetry({
      originalRequest: { getMethod: () => method },
      originalResponse: { getStatus: () => status },
    }, 0, opts);
    expect(retry('POST', 413)).toBe(false);
    expect(opts.chunkSize).toBe(32 * 1024 * 1024);
    expect(retry('PATCH', 413)).toBe(true);
    expect(opts.chunkSize).toBe(5 * 1024 * 1024);
    expect(retry('PATCH', 413)).toBe(false);
    expect(retry('PATCH', 503)).toBe(true);
    expect(retry('PATCH', 403)).toBe(false);
  });

  it('captures Upload-Expires timestamp on the first response', async () => {
    const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const id = await useTransferStore.getState().startUpload(file, { tray: true });
    const t = useTransferStore.getState().get(id)!;
    // Should be approximately 60s from now (we set Date+60s in the mock)
    expect(t.tusExpiresAt).toBeGreaterThan(Date.now() + 50_000);
    expect(t.tusExpiresAt).toBeLessThanOrEqual(Date.now() + 70_000);
  });

  it('throws when not authenticated', async () => {
    // Override the authStore mock for this test only
    const file = new File([new Uint8Array(10)], 'a.png', { type: 'image/png' });
    const { useAuthStore } = await import('./authStore');
    const orig = useAuthStore.getState;
    (useAuthStore as any).getState = () => ({ token: null, user: null });
    await expect(useTransferStore.getState().startUpload(file, { tray: true })).rejects.toThrow(/not authenticated/i);
    (useAuthStore as any).getState = orig;
  });

  it('abortUpload calls Upload.abort(true) and sets state aborted', async () => {
    const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const id = await useTransferStore.getState().startUpload(file, { tray: true });
    // After mock-driven success, the live upload is removed; abort the (now-completed) transfer should still flip state.
    useTransferStore.getState().abortUpload(id);
    expect(useTransferStore.getState().get(id)!.state).toBe('aborted');
  });

  it('pauseUpload sets state paused', async () => {
    const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const id = await useTransferStore.getState().startUpload(file, { tray: true });
    useTransferStore.getState().pauseUpload(id);
    expect(useTransferStore.getState().get(id)!.state).toBe('paused');
  });

  it('startUpload uses the per-origin token + endpoint for federated uploads', async () => {
    // Register a resolver that returns a federated token for a specific origin
    // and the home token (from the mocked authStore) for the empty origin.
    setTokenForOriginResolver((origin: string): string | null => {
      if (origin === 'https://remote.example.com') return 'federated-token-XYZ';
      if (!origin) return authStoreMod.getState().token ?? null;
      return null;
    });
    const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const id = await useTransferStore.getState().startUpload(file, {
      tray: true,
      origin: 'https://remote.example.com',
    });
    const t = useTransferStore.getState().get(id);
    expect(t).toBeDefined();
    // The synchronous mock drives the full lifecycle, so we end completed.
    expect(t!.state).toBe('completed');
    // The transfer carries the remote origin so resume/abort route correctly.
    expect(t!.origin).toBe('https://remote.example.com');
    // The tus client was constructed with the federated bearer + remote endpoint —
    // proves we did NOT fall back to the home authStore token.
    const opts = lastUploadOpts();
    expect(opts.endpoint).toBe('https://remote.example.com/api/files/');
    expect(opts.headers.Authorization).toBe('Bearer federated-token-XYZ');
    // The relative Location resolves against the remote, not the page origin,
    // so a later resume or cancel reaches the instance that holds the bytes.
    expect(t!.tusUploadUrl).toBe('https://remote.example.com/api/files/abc-123');
  });

  it('startUpload throws when no resolver is registered for the federated origin', async () => {
    // Resolver returns null for unknown origin → no fallback to home token.
    setTokenForOriginResolver((origin: string): string | null => {
      if (!origin) return authStoreMod.getState().token ?? null;
      return null;
    });
    const file = new File([new Uint8Array(10)], 'a.png', { type: 'image/png' });
    await expect(
      useTransferStore.getState().startUpload(file, {
        tray: true,
        origin: 'https://unknown.example.com',
      }),
    ).rejects.toThrow(/not authenticated/i);
  });
});

describe('transferStore.resumeUpload', () => {
  beforeEach(() => {
    useTransferStore.setState({ transfers: new Map(), hasInMemoryFile: new Set() });
    startMock.mockClear();
    abortMock.mockClear();
    installDefaultTokenResolver();
  });

  it('marks failed when transfer has no available blob to resume from', async () => {
    const id = useTransferStore.getState().createTransfer({
      type: 'upload',
      file: { name: 'a.png', size: 100, mimetype: 'image/png' },
      tray: true,
    });
    useTransferStore.getState().setState_(id, 'paused');
    await useTransferStore.getState().resumeUpload(id);
    const t = useTransferStore.getState().get(id)!;
    // No URL + no in-memory file + no handle → cannot resume or restart.
    // Surface 'failed' with an actionable message so the UI shows Discard
    // and hides the Retry button (which would silently no-op).
    expect(t.state).toBe('failed');
    expect(t.error?.message ?? '').toMatch(/file no longer available/i);
    expect(t.error?.permanent).toBe(true);
  });

  it('marks failed when tus URL has expired and no available blob', async () => {
    const id = useTransferStore.getState().createTransfer({
      type: 'upload',
      file: { name: 'a.png', size: 100, mimetype: 'image/png' },
      tray: true,
    });
    useTransferStore.getState().setTusUrl(id, '/api/files/expired', Date.now() - 1000);
    useTransferStore.getState().setState_(id, 'paused');
    await useTransferStore.getState().resumeUpload(id);
    const t = useTransferStore.getState().get(id)!;
    // Expired URL with no blob to restart → failed, user must discard and re-upload.
    expect(t.state).toBe('failed');
    expect(t.error?.message ?? '').toMatch(/file no longer available/i);
  });

  it('marks failed when no FS handle is available (re-pick required)', async () => {
    const id = useTransferStore.getState().createTransfer({
      type: 'upload',
      file: { name: 'a.png', size: 100, mimetype: 'image/png' },
      tray: true,
      // No fileHandleId — no handle stored
    });
    useTransferStore.getState().setTusUrl(id, '/api/files/abc', Date.now() + 60_000);
    useTransferStore.getState().setState_(id, 'paused');
    await useTransferStore.getState().resumeUpload(id);
    const t = useTransferStore.getState().get(id)!;
    expect(t.state).toBe('failed');
    expect(t.error?.message ?? '').toMatch(/file no longer available/i);
  });
});

describe('transferStore.hasInMemoryFile', () => {
  beforeEach(() => {
    useTransferStore.setState({ transfers: new Map(), hasInMemoryFile: new Set() });
    startMock.mockClear();
    abortMock.mockClear();
    if (typeof localStorage !== 'undefined') localStorage.clear();
    installDefaultTokenResolver();
  });

  it('hasInMemoryFile tracks startUpload + remove lifecycle', async () => {
    const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const id = await useTransferStore.getState().startUpload(file, { tray: true });
    // The mock's onSuccess fires synchronously inside start(), which clears the
    // in-memory ref. So here we should see it cleared (transfer is 'completed').
    expect(useTransferStore.getState().get(id)!.state).toBe('completed');
    expect(useTransferStore.getState().hasInMemoryFile.has(id)).toBe(false);
    useTransferStore.getState().remove(id);
    expect(useTransferStore.getState().hasInMemoryFile.has(id)).toBe(false);
  });

  it('hasInMemoryFile survives abortUpload (file retained for retry)', async () => {
    // Simulate an in-flight transfer (pre-success) by manually populating the
    // store and the in-memory file ref via a fresh transfer that hasn't completed.
    // We do this by intercepting startUpload before the mock resolves: createTransfer
    // and prime hasInMemoryFile + state directly to mirror an in-flight upload.
    const id = useTransferStore.getState().createTransfer({
      type: 'upload',
      file: { name: 'a.png', size: 100, mimetype: 'image/png' },
      tray: true,
    });
    // Prime the reactive set to mirror a live upload.
    useTransferStore.setState((s) => {
      const next = new Set(s.hasInMemoryFile);
      next.add(id);
      return { hasInMemoryFile: next };
    });
    useTransferStore.getState().setState_(id, 'active');

    expect(useTransferStore.getState().hasInMemoryFile.has(id)).toBe(true);
    useTransferStore.getState().abortUpload(id);
    // abortUpload must NOT clear the in-memory ref — the user can still retry.
    expect(useTransferStore.getState().hasInMemoryFile.has(id)).toBe(true);
    useTransferStore.getState().remove(id);
    expect(useTransferStore.getState().hasInMemoryFile.has(id)).toBe(false);
  });
});
