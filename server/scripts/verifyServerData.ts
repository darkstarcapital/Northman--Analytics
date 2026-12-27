/**
 * NorthMan Analytics — Production Server Data, Storage & SQLite Persistence Validator
 *
 * Verifies:
 * 1. Actual runtime process.cwd(), RAILWAY_VOLUME_MOUNT_PATH, ECONOMIA_DB_PATH, IPO_DB_PATH.
 * 2. Presence and writability of server/data, DB/WAL/SHM file sizes, and Railway 0.5 GB volume high-water mark.
 * 3. Economia SQLite integrity, journal_mode, user_version, FTS5, metadata-vs-data counts, and failed jobs.
 * 4. IPO SQLite integrity and table counts.
 * 5. Provider rate-limit / quota summary.
 * 6. Optional safe read/write probe (--write-probe inserts and immediately deletes a temp cache row).
 *
 * Run: npx tsx server/scripts/verifyServerData.ts [--write-probe]
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  getEconomiaStorageStats,
  resolveEconomiaDbPath,
  verifyEconomiaDbWritable,
} from '../services/economia/economiaStore.ts';
import { ALL_PROVIDER_METAS } from '../services/economia/providers/registry.ts';
import { SERVER_DATA_DIR, resolveServerDataSeedDir } from '../services/serverDataInit.ts';

const doWriteProbe = process.argv.includes('--write-probe');
const IPO_DB_PATH =
  process.env.IPO_DB_PATH?.trim() || path.join(SERVER_DATA_DIR, 'northman-ipo.sqlite');

function safeSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

function inspectSqlite(label: string, dbPath: string, tables: string[]) {
  if (!fs.existsSync(dbPath)) {
    return {
      label,
      path: dbPath,
      exists: false,
      bytes: 0,
      walBytes: safeSize(`${dbPath}-wal`),
      shmBytes: safeSize(`${dbPath}-shm`),
      integrityCheck: 'missing',
      counts: {},
    };
  }
  const st = fs.statSync(dbPath);
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const icRows = db.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check: string }>;
    const ic = icRows.length === 1 ? icRows[0].integrity_check : icRows.map((r) => r.integrity_check).join('; ');
    const jm = (db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode;
    const uv = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    const counts: Record<string, number> = {};
    for (const t of tables) {
      const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
      counts[t] = exists ? Number((db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number }).c) : -1;
    }
    const extra: Record<string, unknown> = {};
    if (label === 'economia') {
      const hasObs = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economia_observations'").get();
      const hasEnt = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economia_entities'").get();
      const hasJobs = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economia_ingestion_jobs'").get();
      if (hasObs) {
        extra.indicatorsWithObservationsCount = Number(
          (db.prepare('SELECT COUNT(DISTINCT indicator_id) AS c FROM economia_observations').get() as { c: number }).c
        );
      }
      if (hasObs && hasEnt) {
        extra.countriesWithObservationsCount = Number(
          (
            db
              .prepare(`
                SELECT COUNT(DISTINCT o.entity_id) AS c
                FROM economia_observations o
                JOIN economia_entities e ON e.id = o.entity_id
                WHERE e.entity_type = 'country'
              `)
              .get() as { c: number }
          ).c
        );
      }
      if (hasJobs) {
        extra.failedJobsCount = Number(
          (db.prepare("SELECT COUNT(*) AS c FROM economia_ingestion_jobs WHERE status = 'failed'").get() as { c: number }).c
        );
        extra.partialJobsCount = Number(
          (db.prepare("SELECT COUNT(*) AS c FROM economia_ingestion_jobs WHERE status = 'partial'").get() as { c: number }).c
        );
      }
    }
    return {
      label,
      path: dbPath,
      exists: true,
      bytes: st.size,
      walBytes: safeSize(`${dbPath}-wal`),
      shmBytes: safeSize(`${dbPath}-shm`),
      journalMode: jm,
      userVersion: uv,
      integrityCheck: ic,
      counts,
      ...extra,
    };
  } catch (err) {
    return {
      label,
      path: dbPath,
      exists: true,
      bytes: st.size,
      walBytes: safeSize(`${dbPath}-wal`),
      shmBytes: safeSize(`${dbPath}-shm`),
      integrityCheck: `error: ${(err as Error).message}`,
      counts: {},
    };
  } finally {
    try { db?.close(); } catch {}
  }
}

function main() {
  const economiaPath = resolveEconomiaDbPath();
  const seedDir = resolveServerDataSeedDir();
  const writeCheck = verifyEconomiaDbWritable(economiaPath);
  const storage = getEconomiaStorageStats({ dbPath: economiaPath });

  let dataDirTotalBytes = 0;
  try {
    for (const entry of fs.readdirSync(SERVER_DATA_DIR)) {
      dataDirTotalBytes += safeSize(path.join(SERVER_DATA_DIR, entry));
    }
  } catch {}

  const report: Record<string, unknown> = {
    cwd: process.cwd(),
    dataDir: SERVER_DATA_DIR,
    seedDir,
    railwayVolumeMountPath: process.env.RAILWAY_VOLUME_MOUNT_PATH || null,
    economiaDbPathEnv: process.env.ECONOMIA_DB_PATH || null,
    resolvedEconomiaDbPath: economiaPath,
    ipoDbPath: IPO_DB_PATH,
    dataDirWritable: writeCheck.writable,
    dataDirTotalBytes,
    storageSafeguard: storage,
    economiaDb: inspectSqlite('economia', economiaPath, [
      'economia_entities',
      'economia_providers',
      'economia_datasets',
      'economia_indicators',
      'economia_indicators_fts',
      'economia_series',
      'economia_observations',
      'economia_ingestion_jobs',
    ]),
    ipoDb: inspectSqlite('ipo', IPO_DB_PATH, [
      'ipo_issuers',
      'ipo_issues',
      'ipo_filings',
      'ipo_research_profiles',
    ]),
    jsonFiles: ['sebiIpoArchive.json', 'sebiEnrichedProfiles.json', 'sebiEnrichedProfiles.backup.json'].map((f) => {
      const p = path.join(SERVER_DATA_DIR, f);
      return { file: f, exists: fs.existsSync(p), bytes: safeSize(p) };
    }),
    providerQuotas: ALL_PROVIDER_METAS.map((p) => ({
      id: p.id,
      status: p.defaultStatus,
      auth: p.authRequirement,
      rateLimitNote: p.rateLimitNote,
    })),
  };

  if (doWriteProbe && fs.existsSync(economiaPath)) {
    const probeKey = '__verify_server_data_probe__';
    const db = new DatabaseSync(economiaPath);
    try {
      db.prepare('INSERT OR REPLACE INTO economia_cache (key, value_json, expires_at) VALUES (?, ?, ?)').run(
        probeKey,
        JSON.stringify({ ok: true, at: new Date().toISOString() }),
        Date.now() + 60_000
      );
      const readBack = db.prepare('SELECT value_json FROM economia_cache WHERE key = ?').get(probeKey) as
        | { value_json: string }
        | undefined;
      db.prepare('DELETE FROM economia_cache WHERE key = ?').run(probeKey);
      report.writeProbe = { ok: Boolean(readBack?.value_json), cleanedUp: true };
    } finally {
      db.close();
    }
  }

  console.log(JSON.stringify(report, null, 2));

  const eco = report.economiaDb as { exists: boolean; integrityCheck: string };
  const ipo = report.ipoDb as { exists: boolean; integrityCheck: string };
  if (!writeCheck.writable || !eco.exists || eco.integrityCheck !== 'ok' || !ipo.exists || ipo.integrityCheck !== 'ok' || storage.status === 'critical') {
    process.exitCode = 1;
  }
}

main();
