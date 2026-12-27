import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, backup } from 'node:sqlite';

const __initDir = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_DATA_DIR = path.resolve(__initDir, '../data');
export const DEFAULT_SERVER_DATA_SEED_DIR = path.resolve(__initDir, '../data-seed');

const MIN_BUFFER_BYTES = 64 * 1024 * 1024; // 64 MB safety headroom for SQLite operations
const JSON_MIN_BUFFER_BYTES = 8 * 1024 * 1024; // 8 MB safety headroom for JSON copies
const LOCK_STALE_MS = 5 * 60_000;

export const IPO_JSON_SEED_FILES = [
  'sebiIpoArchive.json',
  'sebiEnrichedProfiles.json',
  'sebiEnrichedProfiles.backup.json',
] as const;

export const SQLITE_SEED_FILES = [
  {
    filename: 'northman-economia.sqlite',
    requiredTables: [
      'economia_entities',
      'economia_providers',
      'economia_datasets',
      'economia_indicators',
      'economia_series',
      'economia_observations',
    ],
  },
  {
    filename: 'northman-ipo.sqlite',
    requiredTables: ['ipo_issuers', 'ipo_issues', 'ipo_filings', 'ipo_research_profiles'],
  },
] as const;

export interface SeedItemResult {
  file: string;
  kind: 'json' | 'sqlite';
  status:
    | 'seeded'
    | 'skipped_exists'
    | 'skipped_non_empty'
    | 'seed_missing'
    | 'insufficient_space'
    | 'skipped_lock_held'
    | 'failed';
  sourcePath: string;
  destPath: string;
  bytes?: number;
  integrityCheck?: string;
  counts?: Record<string, number>;
  message: string;
}

export interface ServerDataInitReport {
  cwd: string;
  dataDir: string;
  seedDir: string;
  railwayVolumeMountPath: string | null;
  volumeMountedAtDataDir: boolean;
  items: SeedItemResult[];
  completedAt: string;
}

function getAvailableBytes(dirPath: string): number | null {
  try {
    const st = fs.statfsSync(dirPath);
    return Number(st.bavail) * Number(st.bsize);
  } catch {
    return null;
  }
}

function removeIfExists(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Best-effort cleanup
  }
}

function removeWalSidecars(dbPath: string): void {
  removeIfExists(`${dbPath}-wal`);
  removeIfExists(`${dbPath}-shm`);
}

function acquireLock(lockPath: string): boolean {
  try {
    const fd = fs.openSync(lockPath, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), 'utf8');
    fs.closeSync(fd);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') return false;
    try {
      const stat = fs.statSync(lockPath);
      if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
        fs.unlinkSync(lockPath);
        const fd = fs.openSync(lockPath, 'wx');
        fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), 'utf8');
        fs.closeSync(fd);
        return true;
      }
    } catch {
      // Another worker holds the lock
    }
    return false;
  }
}

function releaseLock(lockPath: string): void {
  removeIfExists(lockPath);
}

function readTableCounts(db: DatabaseSync, tables: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const exists = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(t);
    if (!exists) {
      counts[t] = -1;
      continue;
    }
    counts[t] = Number((db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number }).c);
  }
  return counts;
}

function isSqliteDestNonEmpty(destPath: string, requiredTables: readonly string[]): {
  exists: boolean;
  nonEmpty: boolean;
  counts: Record<string, number>;
} {
  if (!fs.existsSync(destPath)) {
    return { exists: false, nonEmpty: false, counts: {} };
  }
  let db: DatabaseSync | null = null;
  try {
    const stat = fs.statSync(destPath);
    if (stat.size === 0) {
      return { exists: true, nonEmpty: false, counts: {} };
    }
    db = new DatabaseSync(destPath, { readOnly: true });
    const counts = readTableCounts(db, requiredTables);
    const hasRows = Object.values(counts).some((c) => c > 0);
    return { exists: true, nonEmpty: hasRows, counts };
  } catch {
    // Do NOT overwrite an unreadable or potentially in-use file automatically
    return { exists: true, nonEmpty: true, counts: {} };
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore
    }
  }
}

function seedJsonFile(seedDir: string, dataDir: string, filename: string): SeedItemResult {
  const sourcePath = path.join(seedDir, filename);
  const destPath = path.join(dataDir, filename);

  if (fs.existsSync(destPath)) {
    const stat = fs.statSync(destPath);
    if (stat.size > 0) {
      return {
        file: filename,
        kind: 'json',
        status: 'skipped_exists',
        sourcePath,
        destPath,
        bytes: stat.size,
        message: `Preserved existing '${filename}' (${stat.size} bytes).`,
      };
    }
  }

  if (!fs.existsSync(sourcePath)) {
    return {
      file: filename,
      kind: 'json',
      status: 'seed_missing',
      sourcePath,
      destPath,
      message: `Seed file '${sourcePath}' is absent; existing volume file not found.`,
    };
  }

  const stat = fs.statSync(sourcePath);
  const freeBytes = getAvailableBytes(dataDir);
  const required = Math.ceil(stat.size * 1.25) + JSON_MIN_BUFFER_BYTES;
  if (freeBytes !== null && freeBytes < required) {
    return {
      file: filename,
      kind: 'json',
      status: 'insufficient_space',
      sourcePath,
      destPath,
      bytes: stat.size,
      message: `Insufficient free space on '${dataDir}': available=${freeBytes}, required=${required}.`,
    };
  }

  const tmpPath = `${destPath}.seeding.tmp`;
  try {
    fs.copyFileSync(sourcePath, tmpPath);
    fs.renameSync(tmpPath, destPath);
    return {
      file: filename,
      kind: 'json',
      status: 'seeded',
      sourcePath,
      destPath,
      bytes: stat.size,
      message: `Seeded '${filename}' (${stat.size} bytes) into persistent data directory.`,
    };
  } catch (err) {
    removeIfExists(tmpPath);
    return {
      file: filename,
      kind: 'json',
      status: 'failed',
      sourcePath,
      destPath,
      message: `Failed seeding '${filename}': ${(err as Error).message}`,
    };
  }
}

/**
 * Synchronous copy-if-missing helper for IPO JSON seed archives so import-time
 * initialization of IpoSqliteStore succeeds when an empty Railway volume is
 * mounted over /app/server/data. Never overwrites existing files.
 */
export function ensureIpoJsonSeedsSync(dataDir = SERVER_DATA_DIR, seedDir = resolveServerDataSeedDir()): SeedItemResult[] {
  const targetDir = path.resolve(dataDir);
  const srcDir = path.resolve(seedDir);
  if (targetDir === srcDir) return [];
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    return IPO_JSON_SEED_FILES.map((file) => seedJsonFile(srcDir, targetDir, file));
  } catch {
    return [];
  }
}

async function seedSqliteFile(
  seedDir: string,
  dataDir: string,
  filename: string,
  requiredTables: readonly string[]
): Promise<SeedItemResult> {
  const sourcePath = path.join(seedDir, filename);
  const destPath = path.join(dataDir, filename);

  const destState = isSqliteDestNonEmpty(destPath, requiredTables);
  if (destState.nonEmpty) {
    return {
      file: filename,
      kind: 'sqlite',
      status: 'skipped_non_empty',
      sourcePath,
      destPath,
      counts: destState.counts,
      message: `Preserved existing populated '${filename}'.`,
    };
  }

  if (!fs.existsSync(sourcePath)) {
    return {
      file: filename,
      kind: 'sqlite',
      status: 'seed_missing',
      sourcePath,
      destPath,
      message: `Seed database '${sourcePath}' not found outside mount. Transfer '${filename}' directly into '${dataDir}' (or bootstrap if applicable).`,
    };
  }

  const sourceStat = fs.statSync(sourcePath);
  const freeBytes = getAvailableBytes(dataDir);
  const required = Math.ceil(sourceStat.size * 1.25) + MIN_BUFFER_BYTES;
  if (freeBytes !== null && freeBytes < required) {
    return {
      file: filename,
      kind: 'sqlite',
      status: 'insufficient_space',
      sourcePath,
      destPath,
      bytes: sourceStat.size,
      message: `Insufficient free space on '${dataDir}': available=${freeBytes}, required=${required}.`,
    };
  }

  const lockPath = `${destPath}.seed.lock`;
  if (!acquireLock(lockPath)) {
    return {
      file: filename,
      kind: 'sqlite',
      status: 'skipped_lock_held',
      sourcePath,
      destPath,
      message: `Another startup worker holds the seed lock for '${filename}'.`,
    };
  }

  const stagingPath = `${destPath}.seeding.sqlite`;
  let sourceDb: DatabaseSync | null = null;
  let stagingDb: DatabaseSync | null = null;

  try {
    removeIfExists(stagingPath);
    removeWalSidecars(stagingPath);

    sourceDb = new DatabaseSync(sourcePath, { readOnly: true });
    const sourceCounts = readTableCounts(sourceDb, requiredTables);
    await backup(sourceDb, stagingPath);
    sourceDb.close();
    sourceDb = null;

    stagingDb = new DatabaseSync(stagingPath);
    const ic = (stagingDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string })
      .integrity_check;
    if (ic !== 'ok') {
      throw new Error(`Staging integrity_check failed for '${filename}': ${ic}`);
    }
    const stagingCounts = readTableCounts(stagingDb, requiredTables);
    for (const table of requiredTables) {
      if (stagingCounts[table] !== sourceCounts[table]) {
        throw new Error(
          `Row count mismatch for '${table}' in '${filename}': source=${sourceCounts[table]}, staging=${stagingCounts[table]}`
        );
      }
    }
    stagingDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    stagingDb.exec('PRAGMA journal_mode = WAL;');
    stagingDb.close();
    stagingDb = null;

    removeWalSidecars(destPath);
    fs.renameSync(stagingPath, destPath);
    removeWalSidecars(stagingPath);

    return {
      file: filename,
      kind: 'sqlite',
      status: 'seeded',
      sourcePath,
      destPath,
      bytes: fs.statSync(destPath).size,
      integrityCheck: 'ok',
      counts: stagingCounts,
      message: `Seeded '${filename}' via SQLite backup API with integrity_check=ok.`,
    };
  } catch (err) {
    removeIfExists(stagingPath);
    removeWalSidecars(stagingPath);
    return {
      file: filename,
      kind: 'sqlite',
      status: 'failed',
      sourcePath,
      destPath,
      message: `Failed seeding '${filename}' (source untouched): ${(err as Error).message}`,
    };
  } finally {
    try {
      sourceDb?.close();
    } catch {
      // Ignore
    }
    try {
      stagingDb?.close();
    } catch {
      // Ignore
    }
    releaseLock(lockPath);
  }
}

export function resolveServerDataSeedDir(): string {
  const custom = process.env.SERVER_DATA_SEED_DIR?.trim();
  return custom ? path.resolve(custom) : DEFAULT_SERVER_DATA_SEED_DIR;
}

/**
 * Safe, idempotent runtime initializer executed AFTER the Railway volume is mounted
 * at /app/server/data (never during build).
 * Copies missing seed files from outside the volume mount (server/data-seed/) into
 * server/data/ without ever overwriting existing persistent data or modifying sources.
 */
export async function ensureServerDataInitialized(options: {
  dataDir?: string;
  seedDir?: string;
} = {}): Promise<ServerDataInitReport> {
  const dataDir = path.resolve(options.dataDir ?? SERVER_DATA_DIR);
  const seedDir = path.resolve(options.seedDir ?? resolveServerDataSeedDir());
  const mountPath = process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim() || null;

  fs.mkdirSync(dataDir, { recursive: true });

  const items: SeedItemResult[] = [];
  if (path.resolve(dataDir) !== path.resolve(seedDir)) {
    for (const file of IPO_JSON_SEED_FILES) {
      items.push(seedJsonFile(seedDir, dataDir, file));
    }
    for (const dbSpec of SQLITE_SEED_FILES) {
      items.push(await seedSqliteFile(seedDir, dataDir, dbSpec.filename, dbSpec.requiredTables));
    }
  }

  return {
    cwd: process.cwd(),
    dataDir,
    seedDir,
    railwayVolumeMountPath: mountPath,
    volumeMountedAtDataDir: mountPath ? path.resolve(mountPath) === dataDir : false,
    items,
    completedAt: new Date().toISOString(),
  };
}
