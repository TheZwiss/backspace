import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { buffer } from 'node:stream/consumers';
import { UploadQueue } from './uploadQueue.js';

const roots: string[] = [];

function setup() {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'backspace-queue-'));
  roots.push(root);
  const source = path.join(root, 'staged');
  fs.writeFileSync(source, 'original');
  return { source, dir: path.join(root, 'queue') };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('S3 upload queue', () => {
  it('counts outstanding reservations and releases capacity after a failed local commit', async () => {
    const { source, dir } = setup();
    const queue = new UploadQueue(dir, 10, vi.fn());
    queue.start();
    const first = queue.reserve('first', source, 8)!;
    expect(queue.reserve('second', source, 3)).toBeUndefined();
    expect(queue.reserve('../escape', source, 1)).toBeUndefined();
    await first.abort();
    await first.abort();
    expect(queue.reserve('large', source, 11)).toBeUndefined();
    const invalid = queue.reserve('invalid', source, 10)!;
    await expect(invalid.commit()).rejects.toThrow('Incorrect staged upload size');
    expect(fs.existsSync(source)).toBe(true);
    expect(queue.reserve('next', source, 10)).toBeDefined();
    expect(queue.list()).toEqual([]);
    await queue.stop();
  });

  it('recovers complete files on restart even after disabling new reservations', async () => {
    const { source, dir } = setup();
    const queue = new UploadQueue(dir, 8, async () => { throw new Error('offline'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    queue.start();
    await queue.reserve('1.dat', source, 8)!.commit();
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    await queue.stop();
    expect(fs.existsSync(source)).toBe(false);
    const send = vi.fn(async (_key: string, file: string) => {
      expect(fs.readFileSync(file, 'utf8')).toBe('original');
    });
    const recovered = new UploadQueue(dir, 0, send);
    const body = recovered.read('1.dat', { start: 1, end: 3 })!;
    expect(recovered.size('1.dat')).toBe(8);
    recovered.start();
    await recovered.stop();
    expect(send).toHaveBeenCalledOnce();
    expect(recovered.list()).toEqual([]);
    expect(fs.readdirSync(dir)).toEqual([]);
    // An already-open read is valid across remote handoff and unlink.
    expect((await buffer(body.stream)).toString()).toBe('rig');
  });

  it('keeps bytes readable across a failed PUT and retries without another client request', async () => {
    const { source, dir } = setup();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const queue = new UploadQueue(dir, 8, send);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    queue.start();
    await queue.reserve('2', source, 8)!.commit();
    await vi.advanceTimersByTimeAsync(0);
    expect(warn).toHaveBeenCalledOnce();
    expect(queue.reserve('3', source, 1)).toBeUndefined();
    expect((await buffer(queue.read('2')!.stream)).toString()).toBe('original');
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(queue.list()).toEqual([]);
    expect(queue.reserve('3', source, 8)).toBeDefined();
    await queue.stop();
  });

  it('bounds concurrent sends and removes a waiting file before it can be copied', async () => {
    const { source, dir } = setup();
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    const send = vi.fn(() => hold);
    const queue = new UploadQueue(dir, 24, send);
    queue.start();
    for (const key of ['1', '2', '3']) {
      fs.writeFileSync(source, 'original');
      await queue.reserve(key, source, 8)!.commit();
    }
    expect(send).toHaveBeenCalledTimes(2);
    await queue.mutate('3', async () => {}, true);
    expect(queue.size('3')).toBeUndefined();
    release();
    await queue.stop();
    expect(send).toHaveBeenCalledTimes(2);
    expect(queue.list()).toEqual([]);
  });

  it.each([true, false])('orders deletion or replacement after an in-flight write (delete=%s)', async deleting => {
    const { source, dir } = setup();
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    const calls: string[] = [];
    const queue = new UploadQueue(dir, 8, async () => {
      await hold;
      calls.push('original');
    });
    queue.start();
    await queue.reserve('4', source, 8)!.commit();
    const mutation = queue.mutate('4', async () => { calls.push('mutation'); }, deleting);
    expect(calls).toEqual([]);
    release();
    await mutation;
    expect(calls).toEqual(['original', 'mutation']);
    expect(queue.list()).toEqual([]);
    await queue.stop();
  });
});
