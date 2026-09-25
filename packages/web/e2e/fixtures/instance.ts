import { test as base, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(WEB_ROOT, '../..');
const SERVER_ROOT = path.resolve(REPO_ROOT, 'packages/server');
const WEB_DIST = path.join(WEB_ROOT, 'dist');

/** The whole boot, every port retry included, has to finish inside this. */
const READY_TIMEOUT_MS = 90_000;
const SEED_TIMEOUT_MS = 120_000;
const LOCK_PATH_TIMEOUT_MS = 30_000;

/** Longest a single readiness probe may take before it counts as no answer. */
const PROBE_TIMEOUT_MS = 2_000;

/**
 * How long a timed-out command gets after SIGTERM before SIGKILL, and again
 * after SIGKILL before it is reported as still running.
 */
const COMMAND_KILL_GRACE_MS = 5_000;

/**
 * How long a stopping server gets for its own SIGTERM handler (close the
 * listener, checkpoint the WAL, exit) before it is killed outright.
 */
const SHUTDOWN_GRACE_MS = 10_000;

/**
 * How many extra ports a boot may try before giving up. Same reason as
 * packages/server/test/helpers/twoInstanceHarness.ts: the port is handed to a
 * child through the environment, so the listening socket cannot be passed along
 * and the check-to-use window cannot be closed. Sized to absorb an unlucky
 * burst, not to paper over a permanently occupied port.
 */
const PORT_COLLISION_RETRIES = 4;

/**
 * The Playwright timeout of the `instance` fixture. Without one, a worker
 * fixture gets the project's test timeout, which is shorter than the budgets
 * above put together: Playwright would then abandon the setup mid-way, skip the
 * teardown, and leave the seed or the server running with the run directory on
 * disk. Setup and teardown share this one allowance (Playwright 1.63 gives both
 * phases the same slot object), so it is the sum of the worst case of each
 * step, the two commands' kill graces and the server's shutdown grace
 * included, plus a margin for the file removals and the waits between steps.
 */
const FIXTURE_TIMEOUT_MS =
  (LOCK_PATH_TIMEOUT_MS + 2 * COMMAND_KILL_GRACE_MS)
  + (SEED_TIMEOUT_MS + 2 * COMMAND_KILL_GRACE_MS)
  + READY_TIMEOUT_MS + PROBE_TIMEOUT_MS
  + SHUTDOWN_GRACE_MS
  + 30_000;

/**
 * The server configuration the fixture's instance runs with, pinned for every
 * key packages/server/src/config.ts reads and for the flags the server reads
 * straight from process.env. The child environment still starts from the
 * invoking process's, because pnpm and the seed need PATH, HOME and TMPDIR from
 * it. Without these pins, a variable in the invoking shell, or a key in the
 * repository .env that config.ts loads, would change the instance under test:
 * dotenv only fills keys that are absent from the environment, and a key set
 * to the empty string counts as present. The empty string is also how an
 * optional setting is pinned to "not set", since config.ts's envOptional reads
 * it as absent.
 */
const PINNED_SERVER_ENV = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  // The seed never listens. Each boot attempt overrides this with its port.
  PORT: '0',
  DOMAIN: 'e2e.test.local',
  PUBLIC_ORIGIN: '',
  JWT_SECRET: 'backspace-e2e-fixture-jwt-secret-not-a-credential',
  JWT_EXPIRES_IN: '30d',
  REGISTRATION_OPEN: 'true',
  FEDERATION_ALLOW_PRIVATE_PEERS: 'false',
  MAX_UPLOAD_SIZE: String(100 * 1024 * 1024),
  TUS_EXPIRATION_HOURS: '24',
  TUS_STRAGGLER_SWEEP_HOURS: '48',
  BACKUP_DISABLED: 'true',
  BACKUP_DIR: '',
  BACKUP_OFFSITE_CMD: '',
  BACKUP_INTERVAL_HOURS: '24',
  BACKUP_KEEP_MANUAL: '10',
  BACKUP_KEEP_PREMIGRATION: '5',
  BACKUP_KEEP_SCHEDULED: '7',
  // No lookup of the latest GitHub release: it would make the admin panel's
  // update state depend on the network and on the release calendar.
  BACKSPACE_UPDATE_CHECK: 'false',
  BACKSPACE_COMMIT: '',
  BACKSPACE_INSTALL_CHANNEL: '',
  BACKSPACE_SOURCE_URL: '',
  TELEMETRY_ENDPOINT: '',
  // Spec section 3 T0 pins the LiveKit dev values for every instance the run
  // boots; 127.0.0.1 is the Playwright form.
  LIVEKIT_URL: 'ws://127.0.0.1:7880',
  LIVEKIT_API_KEY: 'devkey',
  LIVEKIT_API_SECRET: 'secret',
  // No outbox loop, no health prober, no telemetry timer: this instance has no
  // peers and the workers only add noise to the log.
  DISABLE_FEDERATION_WORKERS: '1',
  DISABLE_RATE_LIMITS: '1',
  // Keeps admin.ts's test-only routes closed even though NODE_ENV is 'test'.
  ENABLE_TEST_ROUTES: '',
} satisfies NodeJS.ProcessEnv;

/**
 * Whether a command can be started as the leader of its own process group, so
 * a timeout can signal it and everything it started at once. Windows has no
 * process groups, and a detached child there opens a console window instead.
 */
const USE_PROCESS_GROUPS = process.platform !== 'win32';

export interface SeededInstance {
  origin: string;
  port: number;
  dbPath: string;
  uploadDir: string;
  logPath: string;
}

interface RunningInstance extends SeededInstance {
  proc: ChildProcess;
  runDir: string;
  seedLockPath: string;
}

/**
 * A command that timed out. `stopped` says whether it, and everything it
 * started, exited after being signalled. When it is false something may still
 * be writing into the run directory, so the caller must leave the run's files
 * in place rather than delete them underneath it.
 */
class CommandTimeoutError extends Error {
  constructor(message: string, readonly stopped: boolean) {
    super(message);
    this.name = 'CommandTimeoutError';
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/** True when `promise` settles within `ms`, false when the time runs out first. */
async function settlesWithin(promise: Promise<void>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const settled = await Promise.race([
    promise.then(() => true),
    new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), ms); }),
  ]);
  clearTimeout(timer);
  return settled;
}

/**
 * Ask the kernel for a free port by binding one and letting go of it. This is
 * the same time-of-check-to-time-of-use dance as
 * packages/server/test/helpers/twoInstanceHarness.ts, and it is retried for the
 * same reason: the socket is closed before the child binds.
 */
async function allocateEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not allocate an ephemeral port')));
      }
    });
    srv.on('error', reject);
  });
}

/**
 * Sends a signal to a command started by run(): to its whole process group
 * where there is one, so the processes a package manager or tsx started behind
 * it get the signal too, and to the direct child otherwise.
 */
function signalCommand(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    if (USE_PROCESS_GROUPS) process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch (err) {
    // ESRCH: every process of the group has already exited.
    if ((err as NodeJS.ErrnoException).code !== 'ESRCH') throw err;
  }
}

/**
 * Runs a command to completion and resolves with its standard output. On a
 * non-zero exit it rejects with everything the command printed.
 *
 * The command runs as the leader of its own process group. That matters for
 * pnpm: `pnpm seed` runs tsx, which runs node, and pnpm forwards a SIGTERM but
 * cannot forward a SIGKILL. On a timeout the whole group gets SIGTERM, then
 * SIGKILL after a grace period, and the promise rejects only once the group has
 * exited. The group's exit is observed through the direct child's 'close'
 * event: every process in the group writes to the same two pipes, inherited
 * down the chain, and 'close' fires only once all of them have closed.
 */
function run(
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number; label: string },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: USE_PROCESS_GROUPS,
    });
    let stdout = '';
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); output += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    const closed = new Promise<void>((resolveClosed) => { child.once('close', () => resolveClosed()); });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      void (async () => {
        signalCommand(child, 'SIGTERM');
        let stopped = await settlesWithin(closed, COMMAND_KILL_GRACE_MS);
        if (!stopped) {
          signalCommand(child, 'SIGKILL');
          stopped = await settlesWithin(closed, COMMAND_KILL_GRACE_MS);
        }
        const state = stopped
          ? 'It was stopped.'
          : `It was still running ${COMMAND_KILL_GRACE_MS}ms after SIGKILL.`;
        reject(new CommandTimeoutError(
          `${options.label} timed out after ${options.timeoutMs}ms. ${state} Output:\n${output}`,
          stopped,
        ));
      })();
    }, options.timeoutMs);

    child.on('error', (err) => {
      if (timedOut) return;
      clearTimeout(timer);
      reject(err);
    });
    // 'close' rather than 'exit': it fires only after both output pipes have
    // drained, so the error message and the resolved stdout are complete.
    child.on('close', (code) => {
      if (timedOut) return;
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`${options.label} exited ${String(code)}. Output:\n${output}`));
    });
  });
}

/**
 * The seed serialises runs against one database through a lock file in the OS
 * temporary directory, and leaves that file behind for the next seed of the
 * same database. Every fixture run seeds a database at a fresh path, so every
 * run would leave one more. The path is asked of the seed module itself rather
 * than recomputed here, so the naming rule lives in one place. It can be asked
 * before the seed runs: seedLockPath needs only the database's directory.
 */
async function resolveSeedLockPath(dbPath: string, env: NodeJS.ProcessEnv): Promise<string> {
  const lockPath = await run(
    process.execPath,
    [
      '--import', 'tsx/esm',
      '--eval',
      "import('./scripts/seed-dev.ts').then((m) => { process.stdout.write(m.seedLockPath(process.env.SEED_LOCK_DB_PATH)); })",
    ],
    { cwd: SERVER_ROOT, env: { ...env, SEED_LOCK_DB_PATH: dbPath }, timeoutMs: LOCK_PATH_TIMEOUT_MS, label: 'seed lock path' },
  );
  if (!path.isAbsolute(lockPath)) {
    throw new Error(`The seed module returned an unusable lock path: ${JSON.stringify(lockPath)}`);
  }
  return lockPath;
}

/**
 * Deletes everything one fixture run put on disk: the run directory, the seed's
 * lock file and the rollback journal SQLite leaves beside the lock when a seed
 * dies inside its lock transaction. Only called once no seed of the run's
 * database is running and none will again: run() settles only after the seed's
 * whole process group has exited, and a seed that outlived SIGKILL makes the
 * caller skip this call.
 */
async function removeRunFiles(runDir: string, seedLockPath: string | undefined): Promise<void> {
  await rm(runDir, { recursive: true, force: true });
  if (seedLockPath !== undefined) {
    await rm(seedLockPath, { force: true });
    await rm(`${seedLockPath}-journal`, { force: true });
  }
}

function hasExited(proc: ChildProcess): boolean {
  return proc.exitCode !== null || proc.signalCode !== null;
}

/**
 * Stops a server child and resolves once it has actually exited. SIGTERM
 * first, so the server's own handler closes the database cleanly; SIGKILL
 * after the grace period. The child is the node process running the server,
 * not a package-manager wrapper, so its exit is the server's exit.
 */
async function terminate(proc: ChildProcess, graceMs: number): Promise<void> {
  if (hasExited(proc)) return;
  const exited = new Promise<void>((resolve) => { proc.once('exit', () => resolve()); });
  proc.kill('SIGTERM');
  if (!(await settlesWithin(exited, graceMs)) && !hasExited(proc)) {
    proc.kill('SIGKILL');
    await exited;
  }
}

/**
 * The line packages/server/src/index.ts prints once `app.listen` has bound
 * HOST:PORT. Waiting for the child's own announcement is what ties readiness to
 * this child: a probe alone would also be answered by any other Backspace
 * instance that took the port in the window between allocateEphemeralPort
 * letting go of it and this child binding it, and this child would then die on
 * EADDRINUSE unnoticed while the tests ran against the other instance.
 */
function listeningAnnouncement(origin: string): string {
  return `Backspace server running at ${origin}`;
}

/**
 * Watches a child's standard output for one exact line. The returned function
 * reports whether the line has appeared yet.
 */
function watchForLine(proc: ChildProcess, line: string): () => boolean {
  let seen = false;
  let pending = '';
  const onData = (chunk: Buffer) => {
    pending += chunk.toString();
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    if (lines.some((candidate) => candidate.replace(/\r$/, '') === line)) {
      seen = true;
      proc.stdout?.off('data', onData);
    }
  };
  proc.stdout?.on('data', onData);
  return () => seen;
}

/**
 * Resolves once this child has announced that it bound `origin` and the
 * instance answers /api/instance/info there, while the child is still alive.
 * Rejects when the child exits first or `deadline` passes.
 */
async function waitForReady(
  origin: string,
  proc: ChildProcess,
  deadline: number,
  announced: () => boolean,
): Promise<void> {
  const exit: { happened: boolean; code: number | null } = { happened: false, code: null };
  const onExit = (code: number | null) => { exit.happened = true; exit.code = code; };
  proc.once('exit', onExit);
  try {
    while (Date.now() < deadline) {
      if (exit.happened) {
        throw new Error(`Instance ${origin} exited during boot (code=${String(exit.code)}).`);
      }
      if (announced()) {
        try {
          const res = await fetch(`${origin}/api/instance/info`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
          await res.arrayBuffer();
          if (res.ok && !exit.happened) return;
        } catch {
          // Bound but not answering yet.
        }
      }
      await delay(200);
    }
    const stage = announced()
      ? `announced ${origin} but did not answer /api/instance/info`
      : `did not report listening on ${origin}`;
    throw new Error(`Instance ${stage} within the ${READY_TIMEOUT_MS}ms boot budget (port retries included).`);
  } finally {
    proc.off('exit', onExit);
  }
}

/**
 * True when a spawned instance died because something else owned its port.
 * Read from the log rather than the exit code: the child exits 1 for every fatal
 * boot error, so the code alone cannot tell a lost race from a real failure, and
 * retrying a real failure turns one clear error into five.
 */
async function exitedOnPortCollision(logPath: string): Promise<boolean> {
  try {
    return /EADDRINUSE/.test(await readFile(logPath, 'utf8'));
  } catch {
    return false;
  }
}

/** How much of a failed boot's log goes into the error, from the end. */
const LOG_TAIL_LINES = 60;

/**
 * Appends the end of the server's log to a boot failure. The log is quoted
 * rather than pointed at because the run directory holding it is deleted
 * before the error reaches Playwright.
 */
async function withLogTail(err: unknown, logPath: string): Promise<Error> {
  const message = err instanceof Error ? err.message : String(err);
  let tail: string;
  try {
    const lines = (await readFile(logPath, 'utf8')).trimEnd().split('\n');
    tail = lines.slice(-LOG_TAIL_LINES).join('\n') || '(empty)';
  } catch (readErr) {
    tail = `(unreadable: ${readErr instanceof Error ? readErr.message : String(readErr)})`;
  }
  return new Error(`${message}\nLast ${LOG_TAIL_LINES} lines of the instance log:\n${tail}`);
}

async function startSeededInstance(): Promise<RunningInstance> {
  if (!existsSync(path.join(WEB_DIST, 'index.html'))) {
    throw new Error(
      `${WEB_DIST}/index.html is missing. The fixture serves the real production bundle through the ` +
      'server, so the web package has to be built first. Run: pnpm --filter @backspace/web e2e',
    );
  }

  const runId = crypto.randomBytes(4).toString('hex');
  const runDir = path.resolve(REPO_ROOT, `tests/.tmp/e2e-${runId}`);
  const dbPath = path.join(runDir, 'instance.db');
  const uploadDir = path.join(runDir, 'uploads');
  const logPath = path.join(runDir, 'instance.log');
  mkdirSync(uploadDir, { recursive: true });

  // config.ts reads UPLOAD_DIR, not STORAGE_PATH. twoInstanceHarness.ts sets
  // STORAGE_PATH, which nothing reads, so its instances write uploads into the
  // repository's data/uploads. This fixture keeps its uploads in the run dir.
  const instanceEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...PINNED_SERVER_ENV,
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
  };

  let seedLockPath: string | undefined;
  try {
    seedLockPath = await resolveSeedLockPath(dbPath, instanceEnv);
    await run('pnpm', ['--filter', '@backspace/server', 'seed'], {
      cwd: REPO_ROOT, env: instanceEnv, timeoutMs: SEED_TIMEOUT_MS, label: 'seed',
    });
  } catch (err) {
    if (err instanceof CommandTimeoutError && !err.stopped) {
      const lockNote = seedLockPath === undefined ? '' : ` and ${seedLockPath}`;
      throw new Error(`${err.message}\nLeft ${runDir}${lockNote} in place, because it may still be writing there.`);
    }
    await removeRunFiles(runDir, seedLockPath);
    throw err;
  }

  const bootDeadline = Date.now() + READY_TIMEOUT_MS;
  let lastError: unknown;
  for (let attempt = 0; attempt <= PORT_COLLISION_RETRIES; attempt++) {
    const port = await allocateEphemeralPort();
    const origin = `http://127.0.0.1:${port}`;
    const env: NodeJS.ProcessEnv = { ...instanceEnv, PORT: String(port) };

    // The server package's own `start` command, `node --import tsx/esm
    // src/index.ts`, rather than `pnpm exec tsx`, which twoInstanceHarness.ts
    // uses: through two wrappers, the child's exit says nothing about the
    // server's (pnpm forwards SIGTERM and exits at once, while the server is
    // still closing its database). Started directly, the child is the server,
    // so teardown can wait for it and kill it if it hangs.
    const proc = spawn(process.execPath, ['--import', 'tsx/esm', 'src/index.ts'], {
      cwd: SERVER_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const announced = watchForLine(proc, listeningAnnouncement(origin));
    // Both pipes feed one file, so neither may end it: the first to close would
    // end the stream under the other. The child's 'close' fires once both have
    // drained, and ends it then.
    const logStream = createWriteStream(logPath);
    const logWritten = new Promise<void>((resolve) => {
      logStream.once('close', () => resolve());
      logStream.once('error', () => resolve());
    });
    proc.stdout?.pipe(logStream, { end: false });
    proc.stderr?.pipe(logStream, { end: false });
    proc.once('close', () => { logStream.end(); });

    try {
      await waitForReady(origin, proc, bootDeadline, announced);
      return { origin, port, dbPath, uploadDir, logPath, proc, runDir, seedLockPath };
    } catch (err) {
      // Never leave a half-booted child behind: a survivor holds its port and
      // makes the next allocation likelier to collide.
      if (!hasExited(proc)) proc.kill('SIGKILL');
      // The collision check and the quoted tail read the log, so it has to be
      // complete first.
      await logWritten;
      lastError = await withLogTail(err, logPath);
      if (!(await exitedOnPortCollision(logPath))) {
        await removeRunFiles(runDir, seedLockPath);
        throw lastError;
      }
    }
  }

  await removeRunFiles(runDir, seedLockPath);
  throw new Error(
    `The fixture instance lost the port race ${PORT_COLLISION_RETRIES + 1} times in a row. ` +
    `Last failure: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

async function stopInstance(instance: RunningInstance): Promise<void> {
  await terminate(instance.proc, SHUTDOWN_GRACE_MS);
  await removeRunFiles(instance.runDir, instance.seedLockPath);
}

/**
 * One seeded instance per Playwright worker. Worker scope rather than test
 * scope because seeding costs four bcrypt hashes and a server boot, and no test
 * in this suite writes state another test reads.
 *
 * The first type parameter, the test-scoped fixtures, is `object` because
 * there are none. Not `Record<string, never>`: Playwright maps that type's
 * string index signature onto every key of the fixtures argument, so
 * `instance` would have to be a test fixture of type never.
 */
export const test = base.extend<object, { instance: SeededInstance }>({
  instance: [async ({}, use) => {
    const running = await startSeededInstance();
    try {
      await use(running);
    } finally {
      await stopInstance(running);
    }
  }, { scope: 'worker', timeout: FIXTURE_TIMEOUT_MS }],
});

export { expect };
