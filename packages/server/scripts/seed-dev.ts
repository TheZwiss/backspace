/**
 * Deterministic development seed.
 *
 * Every screenshot the mobile run judges, every Playwright fixture and every
 * phone handoff signs into a database produced here, so the content has to be
 * the same on every machine and on every run. That is why nothing is scraped
 * (the three link embeds are written as rows, exactly as embedResolver.ts would
 * have written them) and why the pseudo-random choices come from a fixed seed.
 *
 * Timestamps are anchored to the start of the current UTC day: every offset
 * from that instant is fixed, so the conversation always covers the same
 * twenty days, ends the previous afternoon in UTC, and a screenshot taken
 * today says "yesterday" rather than "eight months ago" whatever the date.
 * Content, ordering, counts and those offsets do not move between runs. Ids
 * do: they are the server's own snowflakes, built from the wall clock and the
 * worker id ensureDefaults draws for a fresh database, exactly as a running
 * instance would have minted them.
 *
 * Run:
 *   DB_PATH=/tmp/seed.db UPLOAD_DIR=/tmp/seed-uploads pnpm --filter @backspace/server seed
 *
 * Without those variables it seeds the database the server itself would open:
 * the paths are resolved through config.ts, which reads the repository .env,
 * so the seed and the server never disagree about which file is meant.
 *
 * It refuses a database that already has users, and the refusal is a read on
 * a read-only connection: no journal-mode switch, no migration, no checkpoint,
 * no upload directory. An empty database a running server holds open is
 * seeded next to the server's connection, which is never locked out. Two
 * seeds of the same file serialise on a lock of their own (acquireSeedLock),
 * so the second one refuses rather than failing on a unique constraint
 * halfway through.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
// NOT from '@backspace/shared': that package's root export is types.ts only.
// The permission helpers live behind an explicit subpath, which is how
// packages/server/src/utils/permissions.ts imports them too.
import {
  DEFAULT_EVERYONE_PERMISSIONS,
  PermissionBits,
  permissionsToString,
} from '@backspace/shared/src/permissions.js';
import * as schema from '../src/db/schema.js';
import { ensureDefaults } from '../src/db/migrate.js';
import { setWorkerId, generateSnowflake } from '../src/utils/snowflake.js';
import { generateThumbnail } from '../src/utils/thumbnail.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(HERE, '..');
const MIGRATIONS_FOLDER = path.join(SERVER_ROOT, 'drizzle');
const ASSETS_DIR = path.join(HERE, 'seed-assets');

export interface SeedAccount {
  username: string;
  password: string;
  displayName: string;
  avatarColor: string;
  bio: string;
}

/** Fixed so flows can log in without parsing output. Master plan I7. */
export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  { username: 'seed_admin', password: 'seed-admin-pass-2026', displayName: 'Seed Admin', avatarColor: 'mint', bio: 'Keeps the lights on.' },
  { username: 'seed_alice', password: 'seed-alice-pass-2026', displayName: 'Alice', avatarColor: 'lavender', bio: 'Builds things and writes them down.' },
  { username: 'seed_bob', password: 'seed-bob-pass-2026', displayName: 'Bob', avatarColor: 'sky', bio: 'Here for the voice channels.' },
  { username: 'seed_carol', password: 'seed-carol-pass-2026', displayName: 'Carol', avatarColor: 'amber', bio: 'Runs the guild.' },
] as const;

export interface SeedCounts {
  users: number;
  spaces: number;
  categories: number;
  channels: number;
  roles: number;
  messages: number;
  reactions: number;
  attachments: number;
  thumbnails: number;
  embeds: number;
  dmChannels: number;
  dmMessages: number;
  friends: number;
  friendRequests: number;
  readStates: number;
}

export class DatabaseNotEmptyError extends Error {
  constructor(dbPath: string, userCount: number) {
    super(
      `Refusing to seed ${dbPath}: it already holds ${userCount} user row(s). ` +
      'The seed is only ever run against an empty database. Delete the file and run again.',
    );
    this.name = 'DatabaseNotEmptyError';
  }
}

/**
 * config.ts throws at import time when JWT_SECRET is missing or shorter than 32
 * characters, and utils/auth.ts (which owns the bcrypt helper the register route
 * uses) imports it. The seed does not sign anything, so a placeholder is enough;
 * it is only ever set when the environment has nothing usable.
 */
function ensureJwtSecretForConfig(): void {
  const existing = process.env.JWT_SECRET;
  if (!existing || existing.length < 32) {
    process.env.JWT_SECRET = 'backspace-seed-dev-placeholder-not-a-credential';
  }
}

/**
 * mulberry32. A named, fixed-seed generator rather than Math.random, because
 * "identical content on every run" is a property the test asserts.
 */
function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick called with an empty list');
  return item;
}

const REACTION_EMOJI = ['👍', '🎉', '🚀', '👀', '❤️', '😄', '🔥', '🙏'] as const;
/** Kept out of REACTION_EMOJI so a guaranteed reaction can never duplicate a sampled one. */
const GUARANTEED_EMOJI = '🙌';

const SENTENCES = [
  'Pushed the fix, the build is green again.',
  'That matches what I saw on the emulator this morning.',
  'Anyone else getting a cold start on the first connect?',
  'Screenshot attached, the header overlaps at 360 pixels.',
  'Rebased on main, nothing conflicted.',
  'The thumbnail pipeline is doing the right thing now.',
  'I moved the voice test to the evening so the runner is free.',
  'Reading the spec again, section three answers this.',
  'Good catch, that was a stale cache on my side.',
  'Two rounds of review and it still reads clean.',
  'Let us keep the composer pinned above the keyboard.',
  'I will take the settings drill-down if nobody has it.',
  'The lock reclaimed a dead holder, exactly as intended.',
  'Down to one failing suite, and it is environmental.',
  'Calling it here, back tomorrow.',
  'Added a test for the retry path.',
  'The pastel accents read much better on the dark surface.',
  'Merged. Thanks for the quick turnaround.',
  'Voice held up for the full five minutes in the background.',
  'Renamed the channel so it matches the category.',
] as const;

const GREETINGS = [
  'Welcome aboard. Start in #general and say hello.',
  'House rules: be kind, keep it on topic, use threads for long detours.',
  'Voice channels are open to everyone. Lounge is the casual one.',
  'If something is broken, post in #build-log with what you ran.',
] as const;

interface UserRow { id: string; username: string; displayName: string }

/**
 * Where a conversation sits on the fixture's timeline, as fractions of the
 * whole span: 0 is the oldest instant, 1 the newest. Windows overlap, which is
 * what interleaves the channels instead of stacking them one after another.
 */
interface LaneWindow { from: number; to: number }

const WHOLE_SPAN: LaneWindow = { from: 0, to: 1 };

interface ChannelPlan {
  key: string;
  name: string;
  type: 'text' | 'voice';
  category: string;
  topic: string | null;
  messages: number;
  /** Restricts authorship to these usernames. Defaults to every space member. */
  authors?: string[];
  /** Defaults to the whole span. Ignored for voice channels, which carry no messages. */
  window?: LaneWindow;
}

interface SpacePlan {
  key: string;
  name: string;
  description: string;
  visibility: 'public' | 'request' | 'private';
  inviteCode: string;
  members: string[];
  categories: { key: string; name: string }[];
  channels: ChannelPlan[];
}

const SPACE_PLANS: readonly SpacePlan[] = [
  {
    key: 'orbit',
    name: 'Orbit Station',
    description: 'The main crew space. Builds, voice and everything in between.',
    visibility: 'public',
    inviteCode: 'orbitstn',
    members: ['seed_admin', 'seed_alice', 'seed_bob'],
    categories: [
      { key: 'general', name: 'general' },
      { key: 'projects', name: 'projects' },
      { key: 'voice', name: 'voice' },
    ],
    channels: [
      { key: 'welcome', name: 'welcome', type: 'text', category: 'general', topic: 'Start here', messages: 12, window: { from: 0, to: 0.12 } },
      { key: 'general', name: 'general', type: 'text', category: 'general', topic: 'Anything and everything', messages: 90 },
      { key: 'random', name: 'random', type: 'text', category: 'general', topic: 'Off topic', messages: 48, window: { from: 0.05, to: 1 } },
      // seed_bob holds the Guest role and a channel override hides this
      // channel from Guests, so he cannot be one of its authors.
      { key: 'build-log', name: 'build-log', type: 'text', category: 'projects', topic: 'What landed today', messages: 26, authors: ['seed_admin', 'seed_alice'], window: { from: 0.25, to: 1 } },
      { key: 'lounge', name: 'Lounge', type: 'voice', category: 'voice', topic: null, messages: 0 },
      { key: 'focus', name: 'Focus Room', type: 'voice', category: 'voice', topic: null, messages: 0 },
    ],
  },
  {
    key: 'kobold',
    name: 'Kobold Guild',
    description: 'Small guild space. Quests on Fridays.',
    visibility: 'request',
    inviteCode: 'koboldgd',
    members: ['seed_admin', 'seed_alice', 'seed_carol'],
    categories: [{ key: 'guild', name: 'guild' }],
    channels: [
      { key: 'tavern', name: 'tavern', type: 'text', category: 'guild', topic: 'The common room', messages: 18, window: { from: 0.15, to: 1 } },
      { key: 'quests', name: 'quests', type: 'text', category: 'guild', topic: 'Open and closed quests', messages: 10, window: { from: 0.45, to: 1 } },
      { key: 'campfire', name: 'Campfire', type: 'voice', category: 'guild', topic: null, messages: 0 },
    ],
  },
] as const;

interface AttachmentPlan { channelKey: string; messageIndex: number; file: string; caption: string }

const ATTACHMENT_PLANS: readonly AttachmentPlan[] = [
  { channelKey: 'general', messageIndex: 14, file: 'orbit-station.png', caption: 'Station layout as it stands.' },
  { channelKey: 'general', messageIndex: 61, file: 'lounge-snapshot.png', caption: 'Lounge at peak hours.' },
  { channelKey: 'build-log', messageIndex: 9, file: 'build-log-chart.png', caption: 'Build times for the week.' },
  { channelKey: 'tavern', messageIndex: 5, file: 'kobold-map.png', caption: 'The map, finally readable.' },
] as const;

interface EmbedPlan {
  channelKey: string;
  messageIndex: number;
  url: string;
  embedType: 'generic' | 'video' | 'image' | 'audio' | 'rich';
  provider: 'youtube' | 'vimeo' | 'spotify' | null;
  embedUrl: string | null;
  title: string;
  description: string;
  image: string | null;
  width: number | null;
  height: number | null;
}

/**
 * Fixed rows rather than a live fetch. The shapes match what
 * utils/embedClassifier.ts produces for these three hosts, so the client
 * renders them through exactly the same branches as a scraped embed.
 */
const EMBED_PLANS: readonly EmbedPlan[] = [
  {
    channelKey: 'general',
    messageIndex: 33,
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    embedType: 'video',
    provider: 'youtube',
    embedUrl: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
    title: 'Big Buck Bunny',
    description: 'The open movie the project uses for video fixtures.',
    image: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    width: 1280,
    height: 720,
  },
  {
    channelKey: 'random',
    messageIndex: 20,
    url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    embedType: 'rich',
    provider: 'spotify',
    embedUrl: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT',
    title: 'Never Gonna Give You Up',
    description: 'Rick Astley',
    image: null,
    width: null,
    height: null,
  },
  {
    channelKey: 'build-log',
    messageIndex: 17,
    url: 'https://backspacechat.com/',
    embedType: 'generic',
    provider: null,
    embedUrl: null,
    title: 'Backspace',
    description: 'Open, self-hosted communication platform.',
    image: null,
    width: null,
    height: null,
  },
] as const;

/** Start of the current UTC day, in milliseconds. */
function startOfUtcDay(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** The conversation covers this much time before its newest message. */
const TIMELINE_SPAN_MS = 20 * DAY_MS;

/**
 * The newest slot sits this long before the start of the current UTC day, so
 * the newest message is dated the previous afternoon in UTC and reads
 * "yesterday" from any zone between UTC-18 and UTC+6, which covers where this
 * project's screenshots are taken. Even if every slot had to be pushed by the
 * minimum gap below (236 slots, under four hours), it stays before the day
 * boundary, so nothing in the fixture is ever dated today or in the future.
 */
const NEWEST_SLOT_OFFSET_MS = 6 * HOUR_MS;

/**
 * Two consecutive slots are never closer than this. created_at is then
 * strictly increasing in insertion order, so ordering by created_at and by
 * snowflake id agree, which the client relies on in different places.
 */
const MIN_SLOT_GAP_MS = 60_000;

/** A DM channel exists this long before its first message. */
const DM_CHANNEL_LEAD_MS = 5 * 60_000;

/**
 * How long a second seed of the same file waits for the first one to finish
 * before giving up. A whole seed takes a few seconds; this only needs to
 * outlast a slow machine. Only another seed ever holds that lock.
 */
const SEED_LOCK_TIMEOUT_MS = 30_000;

/**
 * Busy timeout on the target database itself. Other seeds are already kept
 * out by the seed lock, and an idle server connection takes no lock a reader
 * or a WAL writer waits on, so this only covers someone else's short write
 * transaction on the same file.
 */
const DB_BUSY_TIMEOUT_MS = 5_000;

interface Lane {
  key: string;
  kind: 'channel' | 'dm';
  window: LaneWindow;
  messages: number;
}

interface Slot {
  laneKey: string;
  kind: 'channel' | 'dm';
  /** Position of the message within its lane, 0-based. */
  index: number;
  createdAt: number;
}

/**
 * Lays every message of every lane out on one timeline. Each lane draws its
 * positions from the fixed generator inside its window and sorts them, so a
 * lane's messages keep their index order while the lanes interleave. The
 * result is one list in chronological order, which is the order the rows are
 * inserted in.
 */
function buildTimeline(random: () => number, lanes: readonly Lane[], dayStart: number): Slot[] {
  const start = dayStart - NEWEST_SLOT_OFFSET_MS - TIMELINE_SPAN_MS;
  interface Draft { lane: Lane; laneOrder: number; index: number; position: number }
  const drafts: Draft[] = [];
  lanes.forEach((lane, laneOrder) => {
    const positions: number[] = [];
    for (let i = 0; i < lane.messages; i++) {
      positions.push(lane.window.from + random() * (lane.window.to - lane.window.from));
    }
    positions.sort((a, b) => a - b);
    positions.forEach((position, index) => drafts.push({ lane, laneOrder, index, position }));
  });
  drafts.sort((a, b) => a.position - b.position || a.laneOrder - b.laneOrder || a.index - b.index);

  const slots: Slot[] = [];
  let previous = Number.NEGATIVE_INFINITY;
  for (const draft of drafts) {
    const createdAt = Math.max(
      start + Math.floor(draft.position * TIMELINE_SPAN_MS),
      previous + MIN_SLOT_GAP_MS,
    );
    previous = createdAt;
    slots.push({ laneKey: draft.lane.key, kind: draft.lane.kind, index: draft.index, createdAt });
  }
  return slots;
}

/**
 * Reads without writing: the users table is looked up in sqlite_master first,
 * so this works on an empty file and on a database of any migration level.
 */
function countUsers(sqlite: Database.Database): number {
  const table = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (!table) return 0;
  const row = sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  return row.n;
}

/**
 * The users count on a read-only connection. A read-write connection that is
 * the last one to close checkpoints the WAL into the main file and deletes
 * it, so counting through one would rewrite a crashed server's database on
 * the way to refusing it. A read-only connection never checkpoints. A file
 * that does not exist yet has no users, and is not created here.
 */
function countUsersReadOnly(dbPath: string): number {
  if (!existsSync(dbPath)) return 0;
  const reader = new Database(dbPath, { readonly: true, timeout: DB_BUSY_TIMEOUT_MS });
  try {
    return countUsers(reader);
  } finally {
    reader.close();
  }
}

function isBusy(err: unknown): boolean {
  return err instanceof Database.SqliteError && err.code.startsWith('SQLITE_BUSY');
}

/**
 * A held seed lock. release() ends the lock's transaction and closes its
 * connection; the kernel does the same if the process dies first.
 */
interface SeedLock {
  release(): void;
}

/**
 * The lock file for one target database: an empty SQLite file in the OS
 * temporary directory, named after a hash of the target's real path, so two
 * spellings of the same file (a relative path, a symlinked directory) share
 * one lock. The parent directory of dbPath has to exist.
 *
 * Exported so a caller that seeds throwaway databases (the seed's own tests,
 * a test fixture) can delete the lock file along with the database once no
 * seed of it is running. Deleting it while a seed waits on it would split
 * that seed from the next one, so only ever delete it afterwards.
 */
export function seedLockPath(dbPath: string): string {
  const target = existsSync(dbPath)
    ? realpathSync(dbPath)
    : path.join(realpathSync(path.dirname(dbPath)), path.basename(dbPath));
  const key = createHash('sha256').update(target).digest('hex').slice(0, 16);
  return path.join(tmpdir(), `backspace-seed-${key}.lock`);
}

/**
 * Serialises seeds of the same database across processes.
 *
 * The lock deliberately is not the target database's own lock. A running
 * server keeps one WAL connection open on that file for its whole life, and
 * in WAL mode anything that needs sole ownership of the file, such as
 * exclusive locking mode, waits on that idle connection until it times out.
 * So the seeds meet on a separate empty SQLite file
 * instead and hold an EXCLUSIVE transaction on it for the whole run. The
 * connection stays in normal locking mode, so a waiter holds nothing between
 * its busy retries and cannot stall the holder. The operating system drops
 * the lock when its holder exits, cleanly or not, so there is never a stale
 * lock to reclaim. The empty file stays behind and is reused by the next seed
 * of the same database.
 */
function acquireSeedLock(dbPath: string): SeedLock {
  const lockPath = seedLockPath(dbPath);
  const handle = new Database(lockPath, { timeout: SEED_LOCK_TIMEOUT_MS });
  try {
    handle.exec('BEGIN EXCLUSIVE');
  } catch (err) {
    handle.close();
    if (isBusy(err)) {
      throw new Error(
        `Another seed of ${dbPath} has held the seed lock (${lockPath}) for more than ` +
        `${SEED_LOCK_TIMEOUT_MS / 1000} s. Let it finish, or stop it, and run again.`,
      );
    }
    throw err;
  }
  return {
    release: () => {
      handle.exec('ROLLBACK');
      handle.close();
    },
  };
}

/**
 * Names the cause when the target database stayed locked past the busy
 * timeout, instead of letting SQLite's bare "database is locked" through.
 * Every other error is returned unchanged.
 */
function explainBusy(err: unknown, dbPath: string): unknown {
  if (!isBusy(err)) return err;
  return new Error(
    `${dbPath} stayed locked by another connection for more than ${DB_BUSY_TIMEOUT_MS / 1000} s: ` +
    'something holds a write transaction open on it, such as a server running migrations or a ' +
    'database browser with unsaved changes. Let it finish or close it, and run again.',
    { cause: err },
  );
}

interface DmPlan {
  key: string;
  name: string | null;
  owner: UserRow | null;
  members: UserRow[];
  messages: number;
  window: LaneWindow;
}

export async function seedDatabase(options: { dbPath: string; uploadDir: string }): Promise<SeedCounts> {
  ensureJwtSecretForConfig();
  const { dbPath, uploadDir } = options;

  // The file's parent has to exist before the lock can be keyed by its real
  // path and before the database can be opened. Creating it is not a side
  // effect on any existing database: if the file exists, so does its
  // directory.
  mkdirSync(path.dirname(dbPath), { recursive: true });

  const lock = acquireSeedLock(dbPath);
  try {
    // Refuse before anything is written, and read-only, so a populated
    // database of any migration level, journal mode or crash state keeps its
    // main file and its WAL exactly as found. Under the seed lock, so a seed
    // that waited for another one sees that one's finished fixture here.
    const existing = countUsersReadOnly(dbPath);
    if (existing > 0) throw new DatabaseNotEmptyError(dbPath, existing);
    return await writeFixture(dbPath, uploadDir);
  } catch (err) {
    throw explainBusy(err, dbPath);
  } finally {
    lock.release();
  }
}

/**
 * Writes the whole fixture into a database that was just found to hold no
 * users. Called only by seedDatabase, with the seed lock held.
 */
async function writeFixture(dbPath: string, uploadDir: string): Promise<SeedCounts> {
  // Dynamic, because utils/auth.ts imports config.ts, which reads the
  // environment at module-evaluation time; a static import would be hoisted
  // above ensureJwtSecretForConfig.
  const { hashPassword } = await import('../src/utils/auth.js');

  const hashes = new Map<string, string>();
  for (const account of SEED_ACCOUNTS) {
    hashes.set(account.username, await hashPassword(account.password));
  }

  const sqlite = new Database(dbPath, { timeout: DB_BUSY_TIMEOUT_MS });
  // Files this run wrote into the upload directory, removed again if the seed
  // fails after writing them, so a failed run leaves nothing behind.
  const writtenFiles: string[] = [];
  try {
    // The same opening sequence as src/db/index.ts. On a database a running
    // server already opened, every step is a no-op: it is in WAL mode,
    // migrated and has its defaults.
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');

    const db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    ensureDefaults(sqlite);

    const workerRow = sqlite.prepare('SELECT worker_id AS workerId FROM instance_settings WHERE id = 1')
      .get() as { workerId: number | null } | undefined;
    if (!workerRow || workerRow.workerId === null) {
      throw new Error('instance_settings.worker_id is missing after ensureDefaults');
    }
    setWorkerId(workerRow.workerId);

    mkdirSync(uploadDir, { recursive: true });

    const random = makeRandom(0x5eed2026);
    const dayStart = startOfUtcDay();
    const counts: SeedCounts = {
      users: 0, spaces: 0, categories: 0, channels: 0, roles: 0,
      messages: 0, reactions: 0, attachments: 0, thumbnails: 0, embeds: 0,
      dmChannels: 0, dmMessages: 0, friends: 0, friendRequests: 0, readStates: 0,
    };

    const userCreatedAt = dayStart - 40 * DAY_MS;
    const spaceCreatedAt = dayStart - 30 * DAY_MS;

    // ── Attachment files ───────────────────────────────────────────────────
    // Before the transaction: generateThumbnail is async and better-sqlite3
    // transactions are synchronous. The files only need their own ids, and
    // an upload landing before the message that carries it is the order the
    // real upload flow produces too.
    interface PreparedAttachment { plan: AttachmentPlan; id: string; filename: string; thumbnail: string; size: number }
    const preparedAttachments: PreparedAttachment[] = [];
    for (const plan of ATTACHMENT_PLANS) {
      const attachmentId = generateSnowflake();
      const filename = `${attachmentId}.png`;
      const source = path.join(ASSETS_DIR, plan.file);
      const destination = path.join(uploadDir, filename);
      copyFileSync(source, destination);
      writtenFiles.push(destination);

      const thumbnail = await generateThumbnail(destination, 'image/png', uploadDir);
      if (!thumbnail) {
        throw new Error(
          `generateThumbnail returned null for ${plan.file}. The fixtures must be wider than 800 pixels; ` +
          'regenerate them with node packages/server/scripts/seed-assets/generate.mjs',
        );
      }
      writtenFiles.push(path.join(uploadDir, thumbnail));
      counts.thumbnails += 1;
      preparedAttachments.push({ plan, id: attachmentId, filename, thumbnail, size: readFileSync(source).byteLength });
    }

    // ── Everything else, in one transaction ──────────────────────────────
    // One transaction so a failure anywhere leaves an empty database rather
    // than a half-seeded one that would then refuse to be seeded again.
    // IMMEDIATE takes the write lock up front, so the count below and every
    // insert after it see one state of the file. The seed lock keeps other
    // seeds out, but not a running server: someone who registered through it
    // since the read-only check makes this refuse here, before any row lands.
    db.transaction((tx) => {
      const lateUsers = countUsers(sqlite);
      if (lateUsers > 0) throw new DatabaseNotEmptyError(dbPath, lateUsers);

      // ensureDefaults recorded installed_at as "now" because the users did
      // not exist yet; the server records the oldest local account's creation
      // time, so the fixture does the same.
      tx.update(schema.instanceSettings)
        .set({ instanceName: 'Backspace Seed', installedAt: userCreatedAt, updatedAt: Date.now() })
        .run();

      // ── Users ──────────────────────────────────────────────────────────
      const users = new Map<string, UserRow>();
      SEED_ACCOUNTS.forEach((account, index) => {
        const id = generateSnowflake();
        tx.insert(schema.users).values({
          id,
          username: account.username,
          displayName: account.displayName,
          passwordHash: hashes.get(account.username)!,
          avatarColor: account.avatarColor,
          bio: account.bio,
          status: 'offline',
          isAdmin: account.username === 'seed_admin' ? 1 : 0,
          discoverable: 1,
          createdAt: userCreatedAt + index * 60_000,
        }).run();
        users.set(account.username, { id, username: account.username, displayName: account.displayName });
        counts.users += 1;
      });

      // ── Spaces, categories, channels, roles, membership ────────────────
      const spaceIds = new Map<string, string>();
      const categoryIds = new Map<string, string>();
      const channelIds = new Map<string, string>();
      const channelPlans = new Map<string, { plan: ChannelPlan; space: SpacePlan }>();

      for (const plan of SPACE_PLANS) {
        const spaceId = generateSnowflake();
        spaceIds.set(plan.key, spaceId);
        tx.insert(schema.spaces).values({
          id: spaceId,
          name: plan.name,
          ownerId: users.get('seed_admin')!.id,
          inviteCode: plan.inviteCode,
          visibility: plan.visibility,
          description: plan.description,
          avatarColor: plan.key === 'orbit' ? 'mint' : 'amber',
          createdAt: spaceCreatedAt,
        }).run();
        counts.spaces += 1;

        // @everyone is keyed by the space id, matching routes/spaces.ts.
        //
        // Resolution starts from @everyone and ORs the assigned roles; it never
        // subtracts (packages/server/src/utils/permissions.ts). So a space that
        // wants a read-only tier has to put the floor in @everyone and the
        // extra rights in a role, not the other way round. Orbit Station does
        // exactly that: @everyone can view and read history and nothing else,
        // Crew adds the writing rights, and Guest adds nothing. Kobold Guild
        // keeps the product default so a flow can send there without a role.
        tx.insert(schema.roles).values({
          id: spaceId,
          spaceId,
          name: '@everyone',
          color: '#b9bbbe',
          position: 0,
          permissions: permissionsToString(
            plan.key === 'orbit'
              ? PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY
              : DEFAULT_EVERYONE_PERMISSIONS,
          ),
          createdAt: spaceCreatedAt,
        }).run();
        counts.roles += 1;

        plan.categories.forEach((category, index) => {
          const categoryId = generateSnowflake();
          categoryIds.set(`${plan.key}/${category.key}`, categoryId);
          tx.insert(schema.channelCategories).values({
            id: categoryId,
            spaceId,
            name: category.name,
            position: index,
            createdAt: spaceCreatedAt,
          }).run();
          counts.categories += 1;
        });

        let textPosition = 0;
        let voicePosition = 0;
        for (const channel of plan.channels) {
          const channelId = generateSnowflake();
          channelIds.set(channel.key, channelId);
          channelPlans.set(channel.key, { plan: channel, space: plan });
          tx.insert(schema.channels).values({
            id: channelId,
            spaceId,
            name: channel.name,
            type: channel.type,
            topic: channel.topic,
            position: channel.type === 'text' ? textPosition++ : voicePosition++,
            categoryId: categoryIds.get(`${plan.key}/${channel.category}`)!,
            createdAt: spaceCreatedAt,
          }).run();
          counts.channels += 1;
        }

        for (const username of plan.members) {
          tx.insert(schema.spaceMembers).values({
            spaceId,
            userId: users.get(username)!.id,
            joinedAt: spaceCreatedAt + HOUR_MS,
          }).run();
        }
      }

      // Orbit Station's two extra roles.
      const orbitId = spaceIds.get('orbit')!;
      const crewId = generateSnowflake();
      tx.insert(schema.roles).values({
        id: crewId,
        spaceId: orbitId,
        name: 'Crew',
        color: '#8fd9c0',
        position: 2,
        // Only what Crew ADDS on top of @everyone. View and history already
        // come from there, and repeating them would hide the fact that this
        // role is what makes the difference between reading and writing.
        permissions: permissionsToString(
          PermissionBits.SEND_MESSAGES | PermissionBits.ADD_REACTIONS |
          PermissionBits.ATTACH_FILES | PermissionBits.CONNECT | PermissionBits.SPEAK,
        ),
        createdAt: spaceCreatedAt,
      }).run();
      counts.roles += 1;

      const guestId = generateSnowflake();
      tx.insert(schema.roles).values({
        id: guestId,
        spaceId: orbitId,
        name: 'Guest',
        color: '#c3b0e8',
        position: 1,
        // Adds nothing. Its whole effect is the channel override below: a Guest
        // reads what @everyone reads, writes nothing, and cannot see #build-log.
        // A role that granted a subset of @everyone would have no effect at all,
        // because resolution only ever ORs.
        permissions: permissionsToString(0n),
        createdAt: spaceCreatedAt,
      }).run();
      counts.roles += 1;

      tx.insert(schema.memberRoles).values({
        spaceId: orbitId,
        userId: users.get('seed_alice')!.id,
        roleId: crewId,
      }).run();
      // seed_bob is a Guest. His messages in #welcome, #general and #random are
      // history from before the demotion, which is what a real instance looks
      // like; he authors nothing in #build-log, which he cannot see.
      tx.insert(schema.memberRoles).values({
        spaceId: orbitId,
        userId: users.get('seed_bob')!.id,
        roleId: guestId,
      }).run();

      // Guest cannot see #build-log. allow and deny are decimal strings of a
      // bigint, which is how permissions.ts stores every bitfield.
      tx.insert(schema.channelOverrides).values({
        channelId: channelIds.get('build-log')!,
        targetType: 'role',
        targetId: guestId,
        allow: '0',
        deny: permissionsToString(PermissionBits.VIEW_CHANNEL),
      }).run();

      // ── Timeline ───────────────────────────────────────────────────────
      const alice = users.get('seed_alice')!;
      const bob = users.get('seed_bob')!;
      const admin = users.get('seed_admin')!;
      const carol = users.get('seed_carol')!;

      const DM_PLANS: readonly DmPlan[] = [
        { key: 'alice-bob', name: null, owner: null, members: [alice, bob], messages: 14, window: { from: 0.3, to: 1 } },
        { key: 'alice-admin', name: null, owner: null, members: [alice, admin], messages: 8, window: { from: 0.55, to: 0.95 } },
        { key: 'weekend-plans', name: 'Weekend Plans', owner: alice, members: [alice, bob, admin], messages: 10, window: { from: 0.8, to: 1 } },
      ];
      const dmPlans = new Map(DM_PLANS.map(plan => [plan.key, plan]));

      const lanes: Lane[] = [];
      for (const spacePlan of SPACE_PLANS) {
        for (const channel of spacePlan.channels) {
          if (channel.type !== 'text' || channel.messages === 0) continue;
          lanes.push({ key: channel.key, kind: 'channel', window: channel.window ?? WHOLE_SPAN, messages: channel.messages });
        }
      }
      for (const plan of DM_PLANS) {
        lanes.push({ key: plan.key, kind: 'dm', window: plan.window, messages: plan.messages });
      }
      const slots = buildTimeline(random, lanes, dayStart);

      // ── Messages, reactions and DMs, in chronological order ────────────
      interface PlacedMessage { id: string; channelKey: string; index: number; authorId: string; createdAt: number }
      const placed: PlacedMessage[] = [];
      const placedByChannel = new Map<string, PlacedMessage[]>();
      const attachmentByChannel = new Map<string, AttachmentPlan[]>();
      for (const plan of ATTACHMENT_PLANS) {
        const list = attachmentByChannel.get(plan.channelKey) ?? [];
        list.push(plan);
        attachmentByChannel.set(plan.channelKey, list);
      }
      const embedByChannel = new Map<string, EmbedPlan[]>();
      for (const plan of EMBED_PLANS) {
        const list = embedByChannel.get(plan.channelKey) ?? [];
        list.push(plan);
        embedByChannel.set(plan.channelKey, list);
      }
      const dmChannelIds = new Map<string, string>();

      for (const slot of slots) {
        if (slot.kind === 'dm') {
          const plan = dmPlans.get(slot.laneKey)!;
          let dmChannelId = dmChannelIds.get(plan.key);
          if (dmChannelId === undefined) {
            // The channel row is written when its first message is due, a few
            // minutes earlier, so no message predates its channel and the
            // channel's snowflake sits where its created_at says it does.
            dmChannelId = generateSnowflake();
            dmChannelIds.set(plan.key, dmChannelId);
            const createdAt = slot.createdAt - DM_CHANNEL_LEAD_MS;
            // federatedId stays null: every seeded account is local, which is
            // the same condition routes/dm.ts checks before computing one. A
            // group is created nameless and named right away, which is what
            // stamps metadataUpdatedAt; a one-on-one channel never has metadata.
            tx.insert(schema.dmChannels).values({
              id: dmChannelId,
              ownerId: plan.owner?.id ?? null,
              federatedId: null,
              name: plan.name,
              createdAt,
              metadataUpdatedAt: plan.name ? createdAt : 0,
            }).run();
            counts.dmChannels += 1;

            for (const member of plan.members) {
              tx.insert(schema.dmMembers).values({
                dmChannelId,
                userId: member.id,
                closed: 0,
              }).run();
            }
          }

          const author = plan.members[slot.index % plan.members.length]!;
          tx.insert(schema.dmMessages).values({
            id: generateSnowflake(),
            dmChannelId,
            userId: author.id,
            content: pick(random, SENTENCES),
            type: 'user',
            createdAt: slot.createdAt,
          }).run();
          counts.dmMessages += 1;
          continue;
        }

        const { plan: channel, space: spacePlan } = channelPlans.get(slot.laneKey)!;
        const channelId = channelIds.get(channel.key)!;
        const channelAuthors = (channel.authors ?? spacePlan.members).map(username => users.get(username)!);
        const inChannel = placedByChannel.get(channel.key) ?? [];
        placedByChannel.set(channel.key, inChannel);
        const attachments = attachmentByChannel.get(channel.key) ?? [];
        const embeds = embedByChannel.get(channel.key) ?? [];
        const index = slot.index;

        const author = pick(random, channelAuthors);

        let content: string;
        const attachment = attachments.find(a => a.messageIndex === index);
        const embed = embeds.find(e => e.messageIndex === index);
        if (channel.key === 'welcome' && index < GREETINGS.length) {
          content = GREETINGS[index]!;
        } else if (attachment) {
          content = attachment.caption;
        } else if (embed) {
          content = `Worth a look: ${embed.url}`;
        } else {
          content = pick(random, SENTENCES);
        }

        // Every seventh message answers an earlier one in the same channel.
        const replyTo = index >= 7 && index % 7 === 0 && inChannel.length > 0
          ? inChannel[Math.floor(random() * inChannel.length)]!
          : null;

        const id = generateSnowflake();
        tx.insert(schema.messages).values({
          id,
          channelId,
          userId: author.id,
          replyToId: replyTo?.id ?? null,
          content,
          createdAt: slot.createdAt,
        }).run();
        counts.messages += 1;

        const record: PlacedMessage = { id, channelKey: channel.key, index, authorId: author.id, createdAt: slot.createdAt };
        inChannel.push(record);
        placed.push(record);

        // Reactions on roughly one message in four, from a member of the
        // space so the reaction is one the permission model allows.
        if (random() < 0.25) {
          const reactors = channelAuthors.filter(u => u.id !== author.id);
          const reactor = pick(random, reactors.length > 0 ? reactors : channelAuthors);
          tx.insert(schema.reactions).values({
            id: generateSnowflake(),
            messageId: id,
            userId: reactor.id,
            emoji: pick(random, REACTION_EMOJI),
            createdAt: slot.createdAt + 30_000,
          }).run();
          counts.reactions += 1;
        }
      }

      // Carol is only in Kobold Guild, so guarantee her a reaction there rather
      // than relying on the sampling above: the test asserts four distinct
      // reactors and a flaky fixture is worse than an explicit one.
      const tavernFirst = placed.find(m => m.channelKey === 'tavern');
      if (!tavernFirst) throw new Error('no message was placed in #tavern');
      for (const username of ['seed_admin', 'seed_alice', 'seed_bob', 'seed_carol']) {
        const user = users.get(username)!;
        // Carol is not in Orbit Station, so hers has to land in #tavern.
        const target = username === 'seed_carol'
          ? tavernFirst
          : placed.find(m => m.channelKey === 'general' && m.authorId !== user.id)!;
        tx.insert(schema.reactions).values({
          id: generateSnowflake(),
          messageId: target.id,
          userId: user.id,
          emoji: GUARANTEED_EMOJI,
          createdAt: target.createdAt + 45_000,
        }).run();
        counts.reactions += 1;
      }

      // Embeds, written exactly as embedResolver.ts writes them.
      for (const plan of EMBED_PLANS) {
        const target = placed.find(m => m.channelKey === plan.channelKey && m.index === plan.messageIndex);
        if (!target) throw new Error(`embed target ${plan.channelKey}#${plan.messageIndex} was not placed`);
        tx.insert(schema.embeds).values({
          id: generateSnowflake(),
          messageId: target.id,
          dmMessageId: null,
          url: plan.url,
          embedType: plan.embedType,
          provider: plan.provider,
          title: plan.title,
          description: plan.description,
          image: plan.image,
          embedUrl: plan.embedUrl,
          width: plan.width,
          height: plan.height,
          color: null,
          createdAt: target.createdAt,
        }).run();
        counts.embeds += 1;
      }

      // Attachment rows, pointing at the files written above.
      for (const prepared of preparedAttachments) {
        const { plan } = prepared;
        const target = placed.find(m => m.channelKey === plan.channelKey && m.index === plan.messageIndex);
        if (!target) throw new Error(`attachment target ${plan.channelKey}#${plan.messageIndex} was not placed`);
        tx.insert(schema.attachments).values({
          id: prepared.id,
          messageId: target.id,
          dmMessageId: null,
          uploaderId: target.authorId,
          filename: prepared.filename,
          originalName: plan.file,
          mimetype: 'image/png',
          size: prepared.size,
          thumbnailFilename: prepared.thumbnail,
          width: 1200,
          height: 800,
          duration: null,
          playable: null,
          sourceUrl: null,
          federationStatus: null,
          federationMeta: null,
          createdAt: target.createdAt,
        }).run();
        counts.attachments += 1;
      }

      // ── Friendship and read states ─────────────────────────────────────
      // One friendship row, in one direction, exactly as routes/social.ts writes
      // it on accept; queries read both directions.
      tx.insert(schema.friends).values({
        userId: alice.id,
        friendId: bob.id,
        createdAt: dayStart - 25 * DAY_MS,
      }).run();
      counts.friends += 1;

      tx.insert(schema.friendRequests).values({
        id: generateSnowflake(),
        fromId: alice.id,
        toId: bob.id,
        status: 'accepted',
        createdAt: dayStart - 26 * DAY_MS,
      }).run();
      counts.friendRequests += 1;

      tx.insert(schema.friendRequests).values({
        id: generateSnowflake(),
        fromId: bob.id,
        toId: carol.id,
        status: 'pending',
        createdAt: dayStart - 2 * DAY_MS,
      }).run();
      counts.friendRequests += 1;

      // Alice has read #welcome and #general and not the rest, so the unread
      // dots the rubric looks for are actually visible on a fresh login.
      for (const channelKey of ['welcome', 'general']) {
        const last = placedByChannel.get(channelKey)?.at(-1);
        if (!last) continue;
        tx.insert(schema.readStates).values({
          userId: alice.id,
          channelId: channelIds.get(channelKey)!,
          lastReadMessageId: last.id,
          updatedAt: last.createdAt,
        }).run();
        counts.readStates += 1;
      }
    }, { behavior: 'immediate' });

    // A WAL checkpoint so the file a fixture copies or a test reads is complete.
    sqlite.pragma('wal_checkpoint(TRUNCATE)');
    return counts;
  } catch (err) {
    for (const file of writtenFiles) rmSync(file, { force: true });
    throw err;
  } finally {
    sqlite.close();
  }
}

/**
 * True when this module was started directly rather than imported. Both
 * sides are compared as real paths: Node resolves an ES module entry through
 * symlinks, so import.meta.url is always the real path, while argv[1] is the
 * path as typed. A start through a symlinked directory (macOS's /tmp is one)
 * would otherwise be taken for an import and exit 0 having done nothing.
 */
function runAsScript(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    // argv[1] names no file on disk (an inline -e script, a REPL): not us.
    return false;
  }
}

async function main(): Promise<void> {
  ensureJwtSecretForConfig();
  // The same resolution the server uses: config.ts loads the repository .env
  // and applies the data/ defaults, so DB_PATH and UPLOAD_DIR mean the same
  // file whether they come from the shell or from .env. Imported dynamically
  // for the same reason utils/auth.ts is: config.ts reads the environment as
  // it loads.
  const { config } = await import('../src/config.js');
  const dbPath = config.dbPath;
  const uploadDir = config.uploadDir;
  const counts = await seedDatabase({ dbPath, uploadDir });
  console.log(`Seeded ${dbPath}`);
  console.log(`Uploads in ${uploadDir}`);
  console.log('');
  console.log('Accounts:');
  for (const account of SEED_ACCOUNTS) {
    console.log(`  ${account.username.padEnd(12)} ${account.password}`);
  }
  console.log('');
  for (const [key, value] of Object.entries(counts)) {
    console.log(`  ${key.padEnd(16)} ${value}`);
  }
}

if (runAsScript()) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
