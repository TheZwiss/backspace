import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { seedDatabase, seedLockPath, DatabaseNotEmptyError, SEED_ACCOUNTS } from './seed-dev.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..');

/**
 * Deletes a scratch directory together with the seed lock file of the
 * database in it, which lives in the OS temporary directory rather than next
 * to the database. Only called once no seed of that database is running.
 */
function discardScratch(dir: string, dbFile: string): void {
  rmSync(seedLockPath(path.join(dir, dbFile)), { force: true });
  rmSync(dir, { recursive: true, force: true });
}

/**
 * Runs the seed CLI in its own process, the way `pnpm --filter
 * @backspace/server seed` does, against the given paths.
 */
function runCli(
  script: string,
  env: { DB_PATH: string; UPLOAD_DIR: string },
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, ['--import', 'tsx/esm', script], {
      cwd: SERVER_ROOT,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.on('error', rejectPromise);
    child.on('close', (code) => resolvePromise({ code, output }));
  });
}

/**
 * Leaves a database the way a crashed server does: WAL mode, automatic
 * checkpoints off, one committed change that lives only in the -wal file, and
 * the process gone without closing its connection. Run with the database path
 * as its only argument.
 */
const CRASH_WITH_UNFLUSHED_WAL = `
const Database = require('better-sqlite3');
const db = new Database(process.argv[1]);
db.pragma('journal_mode = WAL');
db.pragma('wal_autocheckpoint = 0');
db.prepare("UPDATE users SET bio = 'Edited just before the crash.' WHERE username = 'seed_bob'").run();
process.kill(process.pid, 'SIGKILL');
`;

/**
 * One test drives the server's own permission resolver, and that resolver goes
 * through getDb(), which reads config.dbPath once at module-evaluation time.
 * These assignments therefore have to happen before anything imports config,
 * which is why the resolver is loaded with a dynamic import inside the test and
 * its database is named here rather than in a beforeEach. seed-dev.ts itself
 * opens its own handle and does not read config, so the other tests are free to
 * use a fresh directory each.
 */
const RESOLVER_DIR = mkdtempSync(path.join(tmpdir(), 'backspace-seed-perm-'));
process.env.DB_PATH = path.join(RESOLVER_DIR, 'resolver.db');
process.env.UPLOAD_DIR = path.join(RESOLVER_DIR, 'uploads');
process.env.BACKUP_DISABLED = 'true';

/**
 * The budget for every test in this file that does not state a larger one.
 * A full seed hashes the four account passwords with the register route's own
 * helper at its production cost of 12 rounds, and bcryptjs is pure JavaScript,
 * so one seed is about 1.2 s of CPU on an idle machine and the tests that seed
 * twice or also verify the hashes take about 2.5 s. Vitest's 5 s default is
 * only twice that, and a full monorepo run tests several packages at once:
 * with the CPU shared that way these tests went past 5 s while doing nothing
 * wrong. 30 s covers a machine several times oversubscribed and still ends a
 * seed that really hangs well inside the run.
 */
const SEED_TEST_TIMEOUT_MS = 30_000;

/**
 * The seed is what every screenshot in the mobile run shows and what the phone
 * handoffs sign into, so it is worth a test that actually seeds a database
 * rather than one that asserts the script parses.
 */
describe('seedDatabase', { timeout: SEED_TEST_TIMEOUT_MS }, () => {
  let workDir: string;
  let dbPath: string;
  let uploadDir: string;

  beforeEach(() => {
    // A block body, not an expression body: vitest treats a returned value as a
    // teardown callback and a stray assignment would be registered as one.
    workDir = mkdtempSync(path.join(tmpdir(), 'backspace-seed-'));
    dbPath = path.join(workDir, 'seed.db');
    uploadDir = path.join(workDir, 'uploads');
  });

  afterEach(() => {
    discardScratch(workDir, 'seed.db');
  });

  afterAll(() => {
    discardScratch(RESOLVER_DIR, 'resolver.db');
  });

  function open(): Database.Database {
    return new Database(dbPath, { readonly: true });
  }

  function count(db: Database.Database, table: string): number {
    const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
    return row.n;
  }

  it('creates the four fixed accounts with working password hashes', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.users).toBe(4);

    const db = open();
    try {
      const bcrypt = (await import('bcryptjs')).default;
      for (const account of SEED_ACCOUNTS) {
        const row = db.prepare('SELECT username, password_hash AS hash, is_admin AS isAdmin FROM users WHERE username = ?')
          .get(account.username) as { username: string; hash: string; isAdmin: number } | undefined;
        expect(row, `${account.username} exists`).toBeDefined();
        expect(await bcrypt.compare(account.password, row!.hash)).toBe(true);
      }
      const admin = db.prepare('SELECT is_admin AS isAdmin FROM users WHERE username = ?')
        .get('seed_admin') as { isAdmin: number };
      expect(admin.isAdmin).toBe(1);
    } finally {
      db.close();
    }
  });

  it('creates both spaces with their categories, channels and roles', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.spaces).toBe(2);
    expect(counts.categories).toBe(4);
    expect(counts.channels).toBe(9);
    expect(counts.roles).toBe(4);

    const db = open();
    try {
      const orbit = db.prepare('SELECT id, visibility FROM spaces WHERE name = ?').get('Orbit Station') as
        { id: string; visibility: string };
      expect(orbit.visibility).toBe('public');

      const names = db.prepare('SELECT name FROM channels WHERE space_id = ? ORDER BY name').all(orbit.id) as
        { name: string }[];
      expect(names.map(n => n.name)).toEqual(
        ['Focus Room', 'Lounge', 'build-log', 'general', 'random', 'welcome'],
      );

      // The @everyone role is keyed by the space id, exactly as routes/spaces.ts writes it.
      const everyone = db.prepare('SELECT name FROM roles WHERE id = ?').get(orbit.id) as { name: string };
      expect(everyone.name).toBe('@everyone');

      // Guest is read-only on #build-log through a channel override.
      const buildLog = db.prepare('SELECT id FROM channels WHERE space_id = ? AND name = ?')
        .get(orbit.id, 'build-log') as { id: string };
      const override = db.prepare(
        'SELECT allow, deny FROM channel_overrides WHERE channel_id = ? AND target_type = ?',
      ).get(buildLog.id, 'role') as { allow: string; deny: string };
      expect(override.allow).toBe('0');
      // 1n << 1n is VIEW_CHANNEL. Written out rather than imported so the
      // assertion cannot drift with the constant it is checking.
      expect(BigInt(override.deny)).toBe(2n);
    } finally {
      db.close();
    }
  });

  it('creates about two hundred messages with replies, reactions and read states', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.messages).toBe(204);
    expect(counts.reactions).toBeGreaterThan(40);
    expect(counts.readStates).toBeGreaterThan(0);

    const db = open();
    try {
      const replies = count(db, 'messages WHERE reply_to_id IS NOT NULL');
      expect(replies).toBeGreaterThan(20);

      // Every seeded account left at least one reaction.
      const reactors = db.prepare(
        'SELECT COUNT(DISTINCT user_id) AS n FROM reactions',
      ).get() as { n: number };
      expect(reactors.n).toBe(4);

      // Ordering by id and by created_at must agree, because the client does
      // both in different places. Inserting chronologically is what makes it so.
      const byId = db.prepare('SELECT created_at AS t FROM messages ORDER BY id').all() as { t: number }[];
      const sorted = [...byId].sort((a, b) => a.t - b.t);
      expect(byId).toEqual(sorted);
    } finally {
      db.close();
    }
  });

  it('copies the image fixtures into the upload directory and generates thumbnails', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.attachments).toBe(4);
    expect(counts.thumbnails).toBe(4);

    const db = open();
    try {
      const rows = db.prepare(
        'SELECT filename, thumbnail_filename AS thumb, width, height, mimetype FROM attachments',
      ).all() as { filename: string; thumb: string | null; width: number; height: number; mimetype: string }[];
      expect(rows).toHaveLength(4);
      for (const row of rows) {
        expect(row.mimetype).toBe('image/png');
        expect(row.width).toBe(1200);
        expect(row.height).toBe(800);
        expect(row.thumb).toBeTruthy();
        expect(existsSync(path.join(uploadDir, row.filename))).toBe(true);
        expect(existsSync(path.join(uploadDir, row.thumb!))).toBe(true);
      }
      // Nothing else is written into the upload directory.
      expect(readdirSync(uploadDir)).toHaveLength(8);
    } finally {
      db.close();
    }
  });

  it('inserts the three link embeds as rows, matching what the resolver would write', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.embeds).toBe(3);

    const db = open();
    try {
      const rows = db.prepare(
        'SELECT url, embed_type AS embedType, provider, embed_url AS embedUrl FROM embeds ORDER BY url',
      ).all() as { url: string; embedType: string; provider: string | null; embedUrl: string | null }[];
      expect(rows.map(r => [r.embedType, r.provider])).toEqual([
        ['generic', null],
        ['rich', 'spotify'],
        ['video', 'youtube'],
      ]);
      expect(rows[2]!.embedUrl).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\//);
      expect(rows[1]!.embedUrl).toMatch(/^https:\/\/open\.spotify\.com\/embed\/track\//);
      // Each embed hangs off a space message, never a DM message.
      const orphaned = db.prepare(
        'SELECT COUNT(*) AS n FROM embeds WHERE message_id IS NULL',
      ).get() as { n: number };
      expect(orphaned.n).toBe(0);
    } finally {
      db.close();
    }
  });

  it('creates two one-on-one DMs, one named group DM, a friendship and a pending request', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.dmChannels).toBe(3);
    expect(counts.dmMessages).toBe(32);
    expect(counts.friends).toBe(1);
    expect(counts.friendRequests).toBe(2);

    const db = open();
    try {
      const group = db.prepare('SELECT id, owner_id AS ownerId FROM dm_channels WHERE name = ?')
        .get('Weekend Plans') as { id: string; ownerId: string | null };
      expect(group.ownerId).not.toBeNull();
      const members = db.prepare('SELECT COUNT(*) AS n FROM dm_members WHERE dm_channel_id = ?')
        .get(group.id) as { n: number };
      expect(members.n).toBe(3);

      // A 1-on-1 DM is owner-less, which is what dm.ts writes and what the
      // group-versus-direct distinction in the client reads.
      const direct = db.prepare(
        'SELECT COUNT(*) AS n FROM dm_channels WHERE owner_id IS NULL',
      ).get() as { n: number };
      expect(direct.n).toBe(2);

      const pending = db.prepare(
        "SELECT COUNT(*) AS n FROM friend_requests WHERE status = 'pending'",
      ).get() as { n: number };
      expect(pending.n).toBe(1);
    } finally {
      db.close();
    }
  });

  it('resolves Guest and Crew permissions the way the server does', async () => {
    const dbPathForResolver = process.env.DB_PATH!;
    const uploadDirForResolver = process.env.UPLOAD_DIR!;
    await seedDatabase({ dbPath: dbPathForResolver, uploadDir: uploadDirForResolver });

    // Loaded here, not at the top: importing it evaluates config.ts, which
    // reads DB_PATH once and never again.
    const { computePermissions, PermissionBits } = await import('../src/utils/permissions.js');

    const reader = new Database(dbPathForResolver, { readonly: true });
    let orbitId: string;
    let generalId: string;
    let buildLogId: string;
    let aliceId: string;
    let bobId: string;
    try {
      orbitId = (reader.prepare('SELECT id FROM spaces WHERE name = ?').get('Orbit Station') as { id: string }).id;
      generalId = (reader.prepare('SELECT id FROM channels WHERE space_id = ? AND name = ?')
        .get(orbitId, 'general') as { id: string }).id;
      buildLogId = (reader.prepare('SELECT id FROM channels WHERE space_id = ? AND name = ?')
        .get(orbitId, 'build-log') as { id: string }).id;
      aliceId = (reader.prepare('SELECT id FROM users WHERE username = ?').get('seed_alice') as { id: string }).id;
      bobId = (reader.prepare('SELECT id FROM users WHERE username = ?').get('seed_bob') as { id: string }).id;
    } finally {
      reader.close();
    }

    const has = (bits: bigint, bit: bigint) => (bits & bit) === bit;

    // seed_bob is a Guest: reads #general, writes nothing.
    const bobInGeneral = computePermissions(bobId, orbitId, generalId);
    expect(has(bobInGeneral, PermissionBits.VIEW_CHANNEL)).toBe(true);
    expect(has(bobInGeneral, PermissionBits.READ_MESSAGE_HISTORY)).toBe(true);
    expect(has(bobInGeneral, PermissionBits.SEND_MESSAGES)).toBe(false);
    expect(has(bobInGeneral, PermissionBits.ADD_REACTIONS)).toBe(false);

    // The role-scoped override hides #build-log from Guests entirely.
    const bobInBuildLog = computePermissions(bobId, orbitId, buildLogId);
    expect(has(bobInBuildLog, PermissionBits.VIEW_CHANNEL)).toBe(false);

    // seed_alice is Crew: @everyone's read rights ORed with Crew's write rights.
    const aliceInGeneral = computePermissions(aliceId, orbitId, generalId);
    expect(has(aliceInGeneral, PermissionBits.VIEW_CHANNEL)).toBe(true);
    expect(has(aliceInGeneral, PermissionBits.SEND_MESSAGES)).toBe(true);
    expect(has(aliceInGeneral, PermissionBits.ADD_REACTIONS)).toBe(true);
    expect(has(computePermissions(aliceId, orbitId, buildLogId), PermissionBits.VIEW_CHANNEL)).toBe(true);
  });

  it('refuses to run on a database that already has users', async () => {
    await seedDatabase({ dbPath, uploadDir });
    await expect(seedDatabase({ dbPath, uploadDir })).rejects.toBeInstanceOf(DatabaseNotEmptyError);
  });

  it('refuses before writing anything: no journal switch, no migration, no upload directory', async () => {
    await seedDatabase({ dbPath, uploadDir });

    // Put the file into the shape an older instance would have: rollback
    // journal rather than WAL. A refusal that switched it back to WAL, ran
    // migrations or created directories would show up as a changed file or a
    // new path.
    const setup = new Database(dbPath);
    setup.pragma('journal_mode = DELETE');
    setup.close();
    const before = readFileSync(dbPath);
    const otherUploads = path.join(workDir, 'never-created');

    await expect(seedDatabase({ dbPath, uploadDir: otherUploads })).rejects.toBeInstanceOf(DatabaseNotEmptyError);

    expect(readFileSync(dbPath).equals(before)).toBe(true);
    expect(existsSync(otherUploads)).toBe(false);
    expect(existsSync(`${dbPath}-wal`)).toBe(false);
    expect(existsSync(`${dbPath}-journal`)).toBe(false);
    const after = open();
    try {
      expect(after.pragma('journal_mode', { simple: true })).toBe('delete');
    } finally {
      after.close();
    }
  });

  it('refuses the second of two concurrent seeds instead of failing halfway', async () => {
    // Two processes, because the serialisation under test is SQLite's file
    // lock: in one process the loser's synchronous wait would also stall the
    // winner. Whichever finishes first owns the fixture; the other has to see
    // the finished fixture and refuse, never a raw constraint failure.
    const run = () => runCli('scripts/seed-dev.ts', { DB_PATH: dbPath, UPLOAD_DIR: uploadDir });

    const [a, b] = await Promise.all([run(), run()]);
    const results = [a, b].sort((x, y) => (x.code ?? 1) - (y.code ?? 1));
    expect(results.map(r => r.code)).toEqual([0, 1]);
    expect(results[0]!.output).toContain('messages         204');
    expect(results[1]!.output).toContain('Refusing to seed');
    expect(results[1]!.output).not.toContain('UNIQUE constraint failed');

    const db = open();
    try {
      expect(count(db, 'users')).toBe(4);
      expect(count(db, 'messages')).toBe(204);
    } finally {
      db.close();
    }
    expect(readdirSync(uploadDir)).toHaveLength(8);
  }, 60_000);

  it('refuses a crashed WAL database without checkpointing its log into the file', async () => {
    await seedDatabase({ dbPath, uploadDir });

    const crash = spawnSync(process.execPath, ['-e', CRASH_WITH_UNFLUSHED_WAL, dbPath], { cwd: SERVER_ROOT });
    expect(crash.signal).toBe('SIGKILL');
    const walPath = `${dbPath}-wal`;
    expect(existsSync(walPath)).toBe(true);
    const dbBefore = readFileSync(dbPath);
    const walBefore = readFileSync(walPath);
    expect(walBefore.length).toBeGreaterThan(0);
    const otherUploads = path.join(workDir, 'never-created');

    await expect(seedDatabase({ dbPath, uploadDir: otherUploads })).rejects.toBeInstanceOf(DatabaseNotEmptyError);

    // A read-write connection closing last would have checkpointed the log
    // into the main file and deleted it. The refusal has to leave both as the
    // crash left them, for whatever recovery the operator runs next.
    expect(readFileSync(dbPath).equals(dbBefore)).toBe(true);
    expect(readFileSync(walPath).equals(walBefore)).toBe(true);
    expect(existsSync(otherUploads)).toBe(false);
  });

  it('seeds an empty database a running server holds open, then refuses it without waiting', async () => {
    // The shape of a running server's handle (src/db/index.ts): one long-lived
    // WAL connection that has read the file and sits idle between requests.
    const server = new Database(dbPath);
    try {
      server.pragma('journal_mode = WAL');
      server.prepare('SELECT COUNT(*) AS n FROM sqlite_master').get();

      const counts = await seedDatabase({ dbPath, uploadDir });
      expect(counts.users).toBe(4);
      expect(counts.messages).toBe(204);
      // The server's own connection sees the fixture without reopening.
      expect(count(server, 'users')).toBe(4);

      const started = Date.now();
      await expect(seedDatabase({ dbPath, uploadDir })).rejects.toBeInstanceOf(DatabaseNotEmptyError);
      // The refusal is a read. It must not sit out a lock timeout behind an
      // idle connection.
      expect(Date.now() - started).toBeLessThan(5_000);
    } finally {
      server.close();
    }
  }, 90_000);

  it('runs when the script is started through a symlinked path', async () => {
    // Node resolves an ES module entry to its real path, so a start through a
    // symlink (macOS's /tmp is one) must still be recognised as a direct start
    // rather than exiting 0 having done nothing.
    const link = path.join(workDir, 'server-link');
    symlinkSync(SERVER_ROOT, link, 'dir');

    const result = await runCli(path.join(link, 'scripts', 'seed-dev.ts'), { DB_PATH: dbPath, UPLOAD_DIR: uploadDir });

    expect(result.code).toBe(0);
    expect(result.output).toContain('messages         204');
    const db = open();
    try {
      expect(count(db, 'users')).toBe(4);
    } finally {
      db.close();
    }
  }, 60_000);

  it('dates the conversation so it ends yesterday, interleaved across channels, with no DM before its channel', async () => {
    await seedDatabase({ dbPath, uploadDir });

    const now = new Date();
    const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const day = 86_400_000;

    const db = open();
    try {
      const newest = (db.prepare('SELECT MAX(created_at) AS t FROM messages').get() as { t: number }).t;
      const newestDm = (db.prepare('SELECT MAX(created_at) AS t FROM dm_messages').get() as { t: number }).t;
      const oldest = (db.prepare('SELECT MIN(created_at) AS t FROM messages').get() as { t: number }).t;
      // Nothing is dated today or later, and the newest message is yesterday,
      // which is what makes "Yesterday" labels stable whenever the screenshot
      // is taken.
      expect(newest).toBeLessThan(dayStart);
      expect(newest).toBeGreaterThan(dayStart - 2 * day);
      expect(newestDm).toBeLessThan(dayStart);
      expect(newestDm).toBeGreaterThan(dayStart - 2 * day);
      expect(oldest).toBeLessThan(dayStart - 14 * day);

      // Channels interleave in time rather than following each other in blocks:
      // six text channels stacked end to end would switch channel five times.
      const order = db.prepare('SELECT channel_id AS c FROM messages ORDER BY created_at').all() as { c: string }[];
      let switches = 0;
      for (let i = 1; i < order.length; i++) {
        if (order[i]!.c !== order[i - 1]!.c) switches += 1;
      }
      expect(switches).toBeGreaterThan(50);

      // No route can write a message before its channel exists.
      const early = db.prepare(
        'SELECT COUNT(*) AS n FROM dm_messages m JOIN dm_channels c ON c.id = m.dm_channel_id WHERE m.created_at < c.created_at',
      ).get() as { n: number };
      expect(early.n).toBe(0);
    } finally {
      db.close();
    }
  });

  it('produces identical message content on two independent runs', async () => {
    const first = await seedDatabase({ dbPath, uploadDir });

    const otherDir = mkdtempSync(path.join(tmpdir(), 'backspace-seed-'));
    try {
      const second = await seedDatabase({
        dbPath: path.join(otherDir, 'seed.db'),
        uploadDir: path.join(otherDir, 'uploads'),
      });
      expect(second).toEqual(first);

      const a = new Database(dbPath, { readonly: true });
      const b = new Database(path.join(otherDir, 'seed.db'), { readonly: true });
      try {
        const contentOf = (db: Database.Database) =>
          (db.prepare('SELECT content FROM messages ORDER BY created_at, id').all() as { content: string }[])
            .map(r => r.content);
        expect(contentOf(b)).toEqual(contentOf(a));
      } finally {
        a.close();
        b.close();
      }
    } finally {
      discardScratch(otherDir, 'seed.db');
    }
  });
});
