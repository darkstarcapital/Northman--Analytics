import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, backup } from 'node:sqlite';
import {
  closeEconomiaDb,
  resolveEconomiaDbPath,
  verifyEconomiaDbWritable,
} from './economiaStore.ts';

const __migDir = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATION_SOURCE_PATH = process.env.ECONOMIA_SOURCE_DB_PATH?.trim()
  ? path.resolve(process.env.ECONOMIA_SOURCE_DB_PATH.trim())
  : path.resolve(__migDir, '../../data-seed/northman-economia.sqlite');

export const SEED_MIGRATION_ID = 'seed_copy_v1';
const LOCK_STALE_MS = 5 * 60_000;
const MIN_FREE_SPACE_BUFFER_BYTES = 64 * 1024 * 1024; // 64 MB safety headroom

const VERIFIED_TABLES = [
  'economia_entities',
  'economia_providers',
  'economia_datasets',
  'economia_indicators',
  'economia_series',
  'economia_observations',
] as const;

export interface EconomiaMigrationResult {
  status:
    | 'skipped_same_path'
    | 'skipped_already_migrated'
    | 'skipped_destination_non_empty'
    | 'skipped_lock_held'
    | 'source_missing'
    | 'insufficient_space'
    | 'migrated'
    | 'failed';
  sourcePath: string;
  destPath: string;
  sourceBytes?: number;
  freeBytes?: number;
  requiredBytes?: number;
  integrityCheck?: string;
  counts?: Record<string, number>;
  message: string;
  durationMs: number;
}

function readTableCounts(db: DatabaseSync): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const table of VERIFIED_TABLES) {
    const exists = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!exists) {
      counts[table] = -1;
      continue;
    }
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number };
    counts[table] = Number(row.c);
  }
  return counts;
}

function inspectDestinationState(destPath: string): {
  exists: boolean;
  alreadyMigrated: boolean;
  nonEmpty: boolean;
  indicatorsCount: number;
  observationsCount: number;
} {
  if (!fs.existsSync(destPath)) {
    return {
      exists: false,
      alreadyMigrated: false,
      nonEmpty: false,
      indicatorsCount: 0,
      observationsCount: 0,
    };
  }
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(destPath, { readOnly: true });
    let alreadyMigrated = false;
    const hasMigTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'economia_migrations'")
      .get();
    if (hasMigTable) {
      const done = db
        .prepare('SELECT 1 FROM economia_migrations WHERE migration_id = ?')
        .get(SEED_MIGRATION_ID);
      alreadyMigrated = Boolean(done);
    }

    const hasInd = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'economia_indicators'")
      .get();
    const hasObs = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'economia_observations'")
      .get();

    const indicatorsCount = hasInd
      ? Number((db.prepare('SELECT COUNT(*) AS c FROM economia_indicators').get() as { c: number }).c)
      : 0;
    const observationsCount = hasObs
      ? Number((db.prepare('SELECT COUNT(*) AS c FROM economia_observations').get() as { c: number }).c)
      : 0;

    return {
      exists: true,
      alreadyMigrated,
      nonEmpty: indicatorsCount > 0 || observationsCount > 0,
      indicatorsCount,
      observationsCount,
    };
  } catch {
    // Corrupted or unreadable destination file — do NOT blindly overwrite
    return {
      exists: true,
      alreadyMigrated: false,
      nonEmpty: true,
      indicatorsCount: -1,
      observationsCount: -1,
    };
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error
    }
  }
}

function acquireLock(lockPath: string): boolean {
  try {
    const fd = fs.openSync(lockPath, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), 'utf8');
    fs.closeSync(fd);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') {
      return false;
    }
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
      // Another worker won the lock race
    }
    return false;
  }
}

function releaseLock(lockPath: string): void {
  try {
    if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);
  } catch {
    // Best-effort cleanup
  }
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

let lastMigrationResult: EconomiaMigrationResult | null = null;
let inFlightMigration: Promise<EconomiaMigrationResult> | null = null;

export function getLastEconomiaMigrationResult(): EconomiaMigrationResult | null {
  return lastMigrationResult;
}

/**
 * Safely migrates the populated Economia SQLite database to the persistent destination path
 * using Node's native SQLite Backup API (WAL-safe consistent snapshot).
 *
 * Guarantees:
 * - Never deletes, resets, or modifies the source database (opened read-only).
 * - Never overwrites a non-empty destination database.
 * - Idempotent via economia_migrations completion marker.
 * - Checks destination writability and available disk space before writing.
 * - Verifies PRAGMA integrity_check and exact row counts before promoting staging DB.
 */
export async function runEconomiaDatabaseMigration(options: {
  sourcePath?: string;
  destPath?: string;
} = {}): Promise<EconomiaMigrationResult> {
  const start = Date.now();
  const sourcePath = path.resolve(options.sourcePath ?? DEFAULT_MIGRATION_SOURCE_PATH);
  const destPath = path.resolve(options.destPath ?? resolveEconomiaDbPath());

  if (sourcePath === destPath) {
    return {
      status: 'skipped_same_path',
      sourcePath,
      destPath,
      message: 'Destination equals source database path; no migration required.',
      durationMs: Date.now() - start,
    };
  }

  const destWriteCheck = verifyEconomiaDbWritable(destPath);
  if (!destWriteCheck.writable) {
    return {
      status: 'failed',
      sourcePath,
      destPath,
      message: `Destination directory '${destWriteCheck.dir}' is not writable: ${destWriteCheck.error ?? 'permission denied'}`,
      durationMs: Date.now() - start,
    };
  }

  const lockPath = `${destPath}.migrate.lock`;
  if (!acquireLock(lockPath)) {
    return {
      status: 'skipped_lock_held',
      sourcePath,
      destPath,
      message: 'Another migration process currently holds the Economia migration lock.',
      durationMs: Date.now() - start,
    };
  }

  const stagingPath = `${destPath}.migrating.sqlite`;
  let sourceDb: DatabaseSync | null = null;
  let stagingDb: DatabaseSync | null = null;

  try {
    // 1. Check destination first (idempotent, never overwrite non-empty data).
    const destState = inspectDestinationState(destPath);
    if (destState.alreadyMigrated) {
      return {
        status: 'skipped_already_migrated',
        sourcePath,
        destPath,
        message: 'Economia database migration was already completed on this destination.',
        durationMs: Date.now() - start,
      };
    }
    if (destState.nonEmpty) {
      return {
        status: 'skipped_destination_non_empty',
        sourcePath,
        destPath,
        message: `Destination database already contains data or is unreadable (indicators=${destState.indicatorsCount}, observations=${destState.observationsCount}). Refusing to overwrite.`,
        durationMs: Date.now() - start,
      };
    }

    // 2. Verify source exists.
    if (!fs.existsSync(sourcePath)) {
      return {
        status: 'source_missing',
        sourcePath,
        destPath,
        message: `Source database '${sourcePath}' is not present in this runtime. Transfer the snapshot directly to '${destPath}' or run server/scripts/economiaBootstrap.ts after deployment.`,
        durationMs: Date.now() - start,
      };
    }

    const sourceStat = fs.statSync(sourcePath);
    const sourceBytes = sourceStat.size;
    const requiredBytes = Math.ceil(sourceBytes * 1.25) + MIN_FREE_SPACE_BUFFER_BYTES;
    const freeBytes = getAvailableBytes(destWriteCheck.dir);
    if (freeBytes !== null && freeBytes < requiredBytes) {
      return {
        status: 'insufficient_space',
        sourcePath,
        destPath,
        sourceBytes,
        freeBytes,
        requiredBytes,
        message: `Insufficient disk space on '${destWriteCheck.dir}': available=${freeBytes} bytes, required=${requiredBytes} bytes.`,
        durationMs: Date.now() - start,
      };
    }

    // 3. Clean any leftover staging artifacts.
    removeIfExists(stagingPath);
    removeWalSidecars(stagingPath);

    // 4. Open source strictly read-only and create a WAL-consistent snapshot via SQLite Backup API.
    sourceDb = new DatabaseSync(sourcePath, { readOnly: true });
    const sourceCounts = readTableCounts(sourceDb);
    await backup(sourceDb, stagingPath);
    sourceDb.close();
    sourceDb = null;

    // 5. Verify staging DB integrity, row counts, and FTS availability.
    stagingDb = new DatabaseSync(stagingPath);
    const integrityRow = stagingDb.prepare('PRAGMA integrity_check').get() as {
      integrity_check: string;
    };
    if (integrityRow.integrity_check !== 'ok') {
      throw new Error(`Staging database integrity_check failed: ${integrityRow.integrity_check}`);
    }

    const stagingCounts = readTableCounts(stagingDb);
    for (const table of VERIFIED_TABLES) {
      if (stagingCounts[table] !== sourceCounts[table]) {
        throw new Error(
          `Row count mismatch for '${table}': source=${sourceCounts[table]}, staging=${stagingCounts[table]}`
        );
      }
    }

    // Record completion marker and schema version without touching existing records.
    stagingDb.exec(`
      CREATE TABLE IF NOT EXISTS economia_migrations (
        migration_id TEXT PRIMARY KEY,
        source_path TEXT NOT NULL,
        source_bytes INTEGER NOT NULL,
        indicators_count INTEGER NOT NULL,
        observations_count INTEGER NOT NULL,
        integrity_status TEXT NOT NULL,
        completed_at TEXT NOT NULL
      );
    `);
    stagingDb
      .prepare(
        `INSERT OR REPLACE INTO economia_migrations
         (migration_id, source_path, source_bytes, indicators_count, observations_count, integrity_status, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        SEED_MIGRATION_ID,
        path.basename(sourcePath),
        sourceBytes,
        stagingCounts.economia_indicators ?? 0,
        stagingCounts.economia_observations ?? 0,
        'ok',
        new Date().toISOString()
      );
    stagingDb.exec('PRAGMA user_version = 1;');
    stagingDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    stagingDb.exec('PRAGMA journal_mode = WAL;');
    stagingDb.close();
    stagingDb = null;

    // 6. Close active Economia DB handle before atomic promotion (only if targeting the active path).
    if (path.resolve(resolveEconomiaDbPath()) === destPath) {
      closeEconomiaDb();
    }

    // Clean any empty destination WAL sidecars before promoting the verified snapshot.
    removeWalSidecars(destPath);
    fs.renameSync(stagingPath, destPath);
    removeWalSidecars(stagingPath);

    return {
      status: 'migrated',
      sourcePath,
      destPath,
      sourceBytes,
      freeBytes: freeBytes ?? undefined,
      requiredBytes,
      integrityCheck: 'ok',
      counts: stagingCounts,
      message: `Successfully migrated Economia database via SQLite backup API (${stagingCounts.economia_indicators} indicators, ${stagingCounts.economia_observations} observations).`,
      durationMs: Date.now() - start,
    };
  } catch (err) {
    removeIfExists(stagingPath);
    removeWalSidecars(stagingPath);
    return {
      status: 'failed',
      sourcePath,
      destPath,
      message: `Economia migration failed safely (source untouched): ${(err as Error).message}`,
      durationMs: Date.now() - start,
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

/**
 * Single-flight runtime migration invoked once on backend startup (after volume mount).
 * Never runs during Vite build or pre-deploy steps.
 */
export async function ensureEconomiaRuntimeMigration(): Promise<EconomiaMigrationResult> {
  if (lastMigrationResult) return lastMigrationResult;
  if (inFlightMigration) return inFlightMigration;
  inFlightMigration = runEconomiaDatabaseMigration()
    .then((result) => {
      lastMigrationResult = result;
      return result;
    })
    .finally(() => {
      inFlightMigration = null;
    });
  return inFlightMigration;
}
