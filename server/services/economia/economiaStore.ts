import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type {
  DataRightsClassification,
  EconomiaCampaignPhase,
  EconomiaCampaignProfile,
  EconomiaCampaignRecord,
  EconomiaCampaignStatus,
  EconomiaCampaignTaskRecord,
  EconomiaCampaignTaskStatus,
  EconomiaCategoryCoverage,
  EconomiaCategoryId,
  EconomiaCountryCoverage,
  EconomiaCountrySummary,
  EconomiaDatasetRecord,
  EconomiaDevelopmentItem,
  EconomiaEntity,
  EconomiaEntityType,
  EconomiaGlobalTotals,
  EconomiaIndicatorRecord,
  EconomiaIndicatorSearchResult,
  EconomiaIngestionAuditPayload,
  EconomiaIngestionJobRecord,
  EconomiaLeaderEntry,
  EconomiaObservationRecord,
  EconomiaProviderRecord,
  EconomiaProviderStatus,
  EconomiaSearchResponse,
  EconomiaSeriesRecord,
} from '../../../src/types/economia.ts';
import {
  ECONOMIA_CATEGORIES,
  expandSearchQuery,
  getEconomiaCategoryMeta,
} from './economiaCategories.ts';
import { isSovereignOrTerritoryType } from './economiaCountrySeed.ts';
import {
  emptyRejectionBreakdown,
  type DiscoveredDataset,
  type DiscoveredEntity,
  type DiscoveredIndicator,
  type DiscoveredObservationBatch,
  type EconomiaProviderMeta,
  type ObservationRejectionBreakdown,
} from './providers/types.ts';

const __economiaDir = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ECONOMIA_DB_PATH = path.resolve(
  __economiaDir,
  '../../data/northman-economia.sqlite'
);

export function isTemporaryDirectoryPath(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  const tmpRoots = Array.from(new Set([path.resolve(os.tmpdir()), '/tmp', '/var/tmp']));
  return tmpRoots.some((root) => resolved === root || resolved.startsWith(root + path.sep));
}

export function resolveEconomiaDbPath(): string {
  const custom = process.env.ECONOMIA_DB_PATH?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  return DEFAULT_ECONOMIA_DB_PATH;
}

export function verifyEconomiaDbWritable(dbPath: string): { dir: string; writable: boolean; error?: string } {
  const dir = path.dirname(path.resolve(dbPath));
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.R_OK | fs.constants.W_OK);
    const probePath = path.join(dir, `.economia-write-probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probePath, 'ok', 'utf8');
    fs.unlinkSync(probePath);
    return { dir, writable: true };
  } catch (err) {
    return { dir, writable: false, error: (err as Error).message };
  }
}

let dbInstance: DatabaseSync | null = null;
let activeDbPath: string | null = null;
let ftsEnabled = false;

export function closeEconomiaDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close errors during shutdown/test teardown
    }
    dbInstance = null;
    activeDbPath = null;
  }
}

export function getEconomiaDbDiagnostics(): {
  dbPath: string;
  directory: string;
  exists: boolean;
  writable: boolean;
  sizeBytes: number | null;
  isTemporaryDir: boolean;
  usesEnvOverride: boolean;
  error?: string;
} {
  const dbPath = resolveEconomiaDbPath();
  const writeCheck = verifyEconomiaDbWritable(dbPath);
  let exists = false;
  let sizeBytes: number | null = null;
  try {
    const stat = fs.statSync(dbPath);
    exists = stat.isFile();
    sizeBytes = stat.size;
  } catch {
    exists = false;
  }
  return {
    dbPath,
    directory: writeCheck.dir,
    exists,
    writable: writeCheck.writable,
    sizeBytes,
    isTemporaryDir: isTemporaryDirectoryPath(dbPath),
    usesEnvOverride: Boolean(process.env.ECONOMIA_DB_PATH?.trim()),
    ...(writeCheck.error ? { error: writeCheck.error } : {}),
  };
}

export interface EconomiaStorageStats {
  dbPath: string;
  directory: string;
  dbBytes: number;
  walBytes: number;
  shmBytes: number;
  totalEconomiaBytes: number;
  dataDirTotalBytes: number;
  otherDataDirBytes: number;
  freeBytes: number | null;
  maxDbBytes: number;
  minFreeBytes: number;
  utilizationPctOfCap: number;
  status: 'ok' | 'warning' | 'critical';
  canIngest: boolean;
  reason: string | null;
}

const DEFAULT_MAX_ECONOMIA_DB_BYTES = 380 * 1024 * 1024; // 380 MB conservative ceiling for Railway Free 0.5 GB volume
const DEFAULT_MIN_FREE_BYTES = 96 * 1024 * 1024; // 96 MB free headroom floor

function safeFileSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

export function getEconomiaStorageStats(options: {
  dbPath?: string;
  maxDbBytes?: number;
  minFreeBytes?: number;
} = {}): EconomiaStorageStats {
  const dbPath = path.resolve(options.dbPath ?? resolveEconomiaDbPath());
  const directory = path.dirname(dbPath);
  const envMaxMb = Number(process.env.ECONOMIA_MAX_DB_MB ?? '');
  const envMinFreeMb = Number(process.env.ECONOMIA_MIN_FREE_MB ?? '');

  const maxDbBytes =
    options.maxDbBytes ??
    (Number.isFinite(envMaxMb) && envMaxMb > 0
      ? Math.round(envMaxMb * 1024 * 1024)
      : DEFAULT_MAX_ECONOMIA_DB_BYTES);
  const minFreeBytes =
    options.minFreeBytes ??
    (Number.isFinite(envMinFreeMb) && envMinFreeMb > 0
      ? Math.round(envMinFreeMb * 1024 * 1024)
      : DEFAULT_MIN_FREE_BYTES);

  const dbBytes = safeFileSize(dbPath);
  const walBytes = safeFileSize(`${dbPath}-wal`);
  const shmBytes = safeFileSize(`${dbPath}-shm`);
  const totalEconomiaBytes = dbBytes + walBytes + shmBytes;

  let dataDirTotalBytes = totalEconomiaBytes;
  try {
    if (fs.existsSync(directory)) {
      let sum = 0;
      for (const entry of fs.readdirSync(directory)) {
        sum += safeFileSize(path.join(directory, entry));
      }
      dataDirTotalBytes = Math.max(sum, totalEconomiaBytes);
    }
  } catch {
    dataDirTotalBytes = totalEconomiaBytes;
  }
  const otherDataDirBytes = Math.max(0, dataDirTotalBytes - totalEconomiaBytes);

  let freeBytes: number | null = null;
  try {
    fs.mkdirSync(directory, { recursive: true });
    const st = fs.statfsSync(directory);
    freeBytes = Number(st.bavail) * Number(st.bsize);
  } catch {
    freeBytes = null;
  }

  const utilizationPctOfCap =
    maxDbBytes > 0 ? Math.round((totalEconomiaBytes / maxDbBytes) * 1000) / 10 : 0;

  let status: 'ok' | 'warning' | 'critical' = 'ok';
  let canIngest = true;
  let reason: string | null = null;

  if (freeBytes !== null && freeBytes < minFreeBytes) {
    status = 'critical';
    canIngest = false;
    reason = `Low available disk space on '${directory}': ${(freeBytes / (1024 * 1024)).toFixed(1)} MB free (minimum required: ${(minFreeBytes / (1024 * 1024)).toFixed(1)} MB).`;
  } else if (totalEconomiaBytes >= maxDbBytes) {
    status = 'critical';
    canIngest = false;
    reason = `Economia storage high-water mark reached: ${(totalEconomiaBytes / (1024 * 1024)).toFixed(1)} MB used (cap: ${(maxDbBytes / (1024 * 1024)).toFixed(1)} MB).`;
  } else if (
    utilizationPctOfCap >= 80 ||
    (freeBytes !== null && freeBytes < minFreeBytes * 1.5)
  ) {
    status = 'warning';
    reason = `Approaching storage safeguard: ${(totalEconomiaBytes / (1024 * 1024)).toFixed(1)} / ${(maxDbBytes / (1024 * 1024)).toFixed(1)} MB (${utilizationPctOfCap}%).`;
  }

  return {
    dbPath,
    directory,
    dbBytes,
    walBytes,
    shmBytes,
    totalEconomiaBytes,
    dataDirTotalBytes,
    otherDataDirBytes,
    freeBytes,
    maxDbBytes,
    minFreeBytes,
    utilizationPctOfCap,
    status,
    canIngest,
    reason,
  };
}

/**
 * Safe passive WAL checkpoint — never blocks active readers/writers and never truncates or VACUUMs.
 */
export function runSafePassiveWalCheckpoint(): {
  ok: boolean;
  busy: number;
  logFrames: number;
  checkpointedFrames: number;
} {
  try {
    const db = getEconomiaDb();
    const row = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get() as
      | { busy?: number; log?: number; checkpointed?: number }
      | undefined;
    return {
      ok: true,
      busy: Number(row?.busy ?? 0),
      logFrames: Number(row?.log ?? 0),
      checkpointedFrames: Number(row?.checkpointed ?? 0),
    };
  } catch {
    return { ok: false, busy: 0, logFrames: 0, checkpointedFrames: 0 };
  }
}

export function areProviderEnvVarsConfigured(envVarSpec: string | null | undefined): boolean {
  if (!envVarSpec || !envVarSpec.trim()) return true;
  // Supports OR groups separated by '|', where each group is a comma-separated AND list
  // (e.g. 'FAOSTAT_API_TOKEN|FAOSTAT_USERNAME,FAOSTAT_PASSWORD').
  const groups = envVarSpec
    .split('|')
    .map((g) => g.trim())
    .filter(Boolean);
  if (groups.length === 0) return true;
  return groups.some((group) => {
    const names = group
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);
    return names.length > 0 && names.every((name) => Boolean(process.env[name]?.trim()));
  });
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getEconomiaDb(): DatabaseSync {
  const dbPath = resolveEconomiaDbPath();
  if (dbInstance && activeDbPath === dbPath) return dbInstance;
  if (dbInstance && activeDbPath !== dbPath) {
    closeEconomiaDb();
  }
  const writeCheck = verifyEconomiaDbWritable(dbPath);
  if (!writeCheck.writable) {
    throw new Error(
      `Economia database directory '${writeCheck.dir}' is not writable: ${writeCheck.error ?? 'permission denied'}`
    );
  }
  if (isTemporaryDirectoryPath(dbPath)) {
    console.warn(
      `[Economia] ECONOMIA_DB_PATH '${dbPath}' resolves inside a temporary directory and will not persist across restarts.`
    );
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  dbInstance = db;
  activeDbPath = dbPath;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS economia_migrations (
      migration_id TEXT PRIMARY KEY,
      source_path TEXT NOT NULL,
      source_bytes INTEGER NOT NULL,
      indicators_count INTEGER NOT NULL,
      observations_count INTEGER NOT NULL,
      integrity_status TEXT NOT NULL,
      completed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economia_entities (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      iso2 TEXT,
      iso3 TEXT,
      iso_numeric TEXT,
      m49_code TEXT,
      region TEXT,
      subregion TEXT,
      income_level TEXT,
      capital TEXT,
      currency_code TEXT,
      currency_name TEXT,
      flag_emoji TEXT,
      entity_type TEXT NOT NULL DEFAULT 'country',
      alternate_names_json TEXT NOT NULL DEFAULT '[]',
      source_ids_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_eco_entities_iso3 ON economia_entities(iso3);
    CREATE INDEX IF NOT EXISTS idx_eco_entities_iso2 ON economia_entities(iso2);
    CREATE INDEX IF NOT EXISTS idx_eco_entities_num ON economia_entities(iso_numeric);
    CREATE INDEX IF NOT EXISTS idx_eco_entities_type ON economia_entities(entity_type);
    CREATE INDEX IF NOT EXISTS idx_eco_entities_region ON economia_entities(region);

    CREATE TABLE IF NOT EXISTS economia_providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      description TEXT NOT NULL,
      official_url TEXT NOT NULL,
      docs_url TEXT NOT NULL,
      terms_url TEXT NOT NULL,
      auth_requirement TEXT NOT NULL,
      env_var_name TEXT,
      status TEXT NOT NULL,
      rights_classification TEXT NOT NULL,
      can_public_display INTEGER NOT NULL DEFAULT 1,
      can_export INTEGER NOT NULL DEFAULT 0,
      license_label TEXT NOT NULL,
      attribution_text TEXT NOT NULL,
      rate_limit_note TEXT NOT NULL,
      capabilities_json TEXT NOT NULL DEFAULT '{}',
      last_health_check_at TEXT,
      last_health_ok INTEGER,
      last_health_latency_ms INTEGER,
      last_health_message TEXT,
      last_ingestion_at TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economia_datasets (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      source_dataset_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      update_frequency TEXT,
      source_updated_at TEXT,
      rights_classification TEXT NOT NULL,
      can_public_display INTEGER NOT NULL DEFAULT 1,
      can_export INTEGER NOT NULL DEFAULT 0,
      license_label TEXT NOT NULL,
      attribution_text TEXT NOT NULL,
      source_url TEXT,
      last_discovered_at TEXT NOT NULL,
      UNIQUE(provider_id, source_dataset_id),
      FOREIGN KEY(provider_id) REFERENCES economia_providers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_eco_datasets_provider ON economia_datasets(provider_id);

    CREATE TABLE IF NOT EXISTS economia_indicators (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      dataset_id TEXT,
      source_indicator_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      unit TEXT,
      unit_concept TEXT,
      category_id TEXT NOT NULL,
      subcategory TEXT,
      frequency TEXT NOT NULL DEFAULT 'Annual',
      comparability_group TEXT,
      methodology TEXT,
      limitations TEXT,
      is_modelled_estimate INTEGER NOT NULL DEFAULT 0,
      source_url TEXT,
      rights_classification TEXT NOT NULL,
      can_public_display INTEGER NOT NULL DEFAULT 1,
      can_export INTEGER NOT NULL DEFAULT 0,
      license_label TEXT NOT NULL,
      attribution_text TEXT NOT NULL,
      aliases_json TEXT NOT NULL DEFAULT '[]',
      dimensions_available_json TEXT NOT NULL DEFAULT '[]',
      last_retrieved_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(provider_id, source_indicator_id),
      FOREIGN KEY(provider_id) REFERENCES economia_providers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_eco_ind_provider ON economia_indicators(provider_id);
    CREATE INDEX IF NOT EXISTS idx_eco_ind_category ON economia_indicators(category_id);
    CREATE INDEX IF NOT EXISTS idx_eco_ind_comp_group ON economia_indicators(comparability_group);
    CREATE INDEX IF NOT EXISTS idx_eco_ind_source_id ON economia_indicators(source_indicator_id);
    CREATE INDEX IF NOT EXISTS idx_eco_ind_title ON economia_indicators(title);

    CREATE TABLE IF NOT EXISTS economia_series (
      id TEXT PRIMARY KEY,
      indicator_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      source_series_id TEXT NOT NULL,
      title TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'Annual',
      unit TEXT,
      currency TEXT,
      seasonal_adjustment TEXT,
      methodology TEXT,
      dimensions_json TEXT NOT NULL DEFAULT '{}',
      earliest_period TEXT,
      latest_period TEXT,
      latest_period_sort INTEGER,
      latest_value REAL,
      latest_value_text TEXT,
      observations_count INTEGER NOT NULL DEFAULT 0,
      rights_classification TEXT NOT NULL,
      can_export INTEGER NOT NULL DEFAULT 0,
      attribution_text TEXT NOT NULL,
      last_retrieved_at TEXT,
      FOREIGN KEY(indicator_id) REFERENCES economia_indicators(id) ON DELETE CASCADE,
      FOREIGN KEY(entity_id) REFERENCES economia_entities(id) ON DELETE CASCADE,
      FOREIGN KEY(provider_id) REFERENCES economia_providers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_eco_series_ind_ent ON economia_series(indicator_id, entity_id);
    CREATE INDEX IF NOT EXISTS idx_eco_series_entity ON economia_series(entity_id);
    CREATE INDEX IF NOT EXISTS idx_eco_series_provider ON economia_series(provider_id);
    CREATE INDEX IF NOT EXISTS idx_eco_series_latest_val ON economia_series(indicator_id, latest_period_sort);

    CREATE TABLE IF NOT EXISTS economia_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      series_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      indicator_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      period TEXT NOT NULL,
      period_sort INTEGER NOT NULL,
      value_num REAL,
      value_text TEXT,
      unit TEXT,
      currency TEXT,
      status_flag TEXT NOT NULL DEFAULT 'official',
      obs_flags TEXT,
      publication_date TEXT,
      retrieved_at TEXT NOT NULL,
      vintage_id TEXT NOT NULL DEFAULT 'latest',
      UNIQUE(series_id, period, vintage_id),
      FOREIGN KEY(series_id) REFERENCES economia_series(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_eco_obs_series_sort ON economia_observations(series_id, period_sort);
    CREATE INDEX IF NOT EXISTS idx_eco_obs_ind_ent ON economia_observations(indicator_id, entity_id, period_sort);
    CREATE INDEX IF NOT EXISTS idx_eco_obs_provider ON economia_observations(provider_id);

    CREATE TABLE IF NOT EXISTS economia_ingestion_jobs (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      task_type TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      records_discovered INTEGER NOT NULL DEFAULT 0,
      records_downloaded INTEGER NOT NULL DEFAULT 0,
      records_validated INTEGER NOT NULL DEFAULT 0,
      records_rejected INTEGER NOT NULL DEFAULT 0,
      error_details TEXT,
      checkpoint_json TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_eco_jobs_provider ON economia_ingestion_jobs(provider_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS economia_developments (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      category_id TEXT,
      reference_period TEXT,
      event_date TEXT NOT NULL,
      source_url TEXT,
      entity_slug TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_eco_dev_date ON economia_developments(event_date DESC);

    CREATE TABLE IF NOT EXISTS economia_cache (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economia_campaigns (
      id TEXT PRIMARY KEY,
      profile TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT,
      current_provider_id TEXT,
      current_category_id TEXT,
      current_indicator_code TEXT,
      current_country TEXT,
      current_period TEXT,
      total_tasks INTEGER NOT NULL DEFAULT 0,
      completed_tasks INTEGER NOT NULL DEFAULT 0,
      failed_tasks INTEGER NOT NULL DEFAULT 0,
      skipped_tasks INTEGER NOT NULL DEFAULT 0,
      records_received INTEGER NOT NULL DEFAULT 0,
      records_inserted INTEGER NOT NULL DEFAULT 0,
      records_updated INTEGER NOT NULL DEFAULT 0,
      records_rejected INTEGER NOT NULL DEFAULT 0,
      missing_or_null INTEGER NOT NULL DEFAULT 0,
      bytes_added INTEGER NOT NULL DEFAULT 0,
      last_success_at TEXT,
      error_details TEXT,
      stop_reason TEXT,
      options_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE INDEX IF NOT EXISTS idx_eco_campaigns_started ON economia_campaigns(started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_eco_campaigns_status ON economia_campaigns(status);

    CREATE TABLE IF NOT EXISTS economia_campaign_tasks (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      priority_score REAL NOT NULL DEFAULT 0,
      provider_id TEXT NOT NULL,
      task_type TEXT NOT NULL,
      category_id TEXT,
      indicator_code TEXT,
      entity_filter_json TEXT,
      start_year INTEGER,
      end_year INTEGER,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 2,
      records_received INTEGER NOT NULL DEFAULT 0,
      records_inserted INTEGER NOT NULL DEFAULT 0,
      records_updated INTEGER NOT NULL DEFAULT 0,
      records_rejected INTEGER NOT NULL DEFAULT 0,
      missing_or_null INTEGER NOT NULL DEFAULT 0,
      bytes_added INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      completed_at TEXT,
      error_details TEXT,
      checkpoint_json TEXT,
      UNIQUE(campaign_id, provider_id, task_type, indicator_code),
      FOREIGN KEY(campaign_id) REFERENCES economia_campaigns(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_eco_ctasks_campaign_seq ON economia_campaign_tasks(campaign_id, seq);
    CREATE INDEX IF NOT EXISTS idx_eco_ctasks_campaign_status ON economia_campaign_tasks(campaign_id, status);

    CREATE TABLE IF NOT EXISTS economia_campaign_lock (
      lock_name TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      campaign_id TEXT NOT NULL,
      pid INTEGER NOT NULL,
      acquired_at TEXT NOT NULL,
      heartbeat_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);

  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS economia_indicators_fts USING fts5(
        indicator_id UNINDEXED,
        title,
        description,
        source_indicator_id,
        aliases,
        tokenize='porter unicode61'
      );
    `);
    ftsEnabled = true;
  } catch {
    ftsEnabled = false;
  }

  // Additive backward-compatible column migration for Universal Engine campaign phase tracking
  const campaignCols = db
    .prepare("PRAGMA table_info('economia_campaigns')")
    .all() as Array<{ name?: string }>;
  const colNames = new Set(campaignCols.map((c) => String(c.name ?? '')));
  if (!colNames.has('phase')) {
    db.exec('ALTER TABLE economia_campaigns ADD COLUMN phase TEXT;');
  }
  if (!colNames.has('rejections_json')) {
    db.exec("ALTER TABLE economia_campaigns ADD COLUMN rejections_json TEXT NOT NULL DEFAULT '{}';");
  }
}

export function rebuildIndicatorFts(): void {
  if (!ftsEnabled) return;
  const db = getEconomiaDb();
  try {
    db.exec('DELETE FROM economia_indicators_fts;');
    db.exec(`
      INSERT INTO economia_indicators_fts(indicator_id, title, description, source_indicator_id, aliases)
      SELECT id, title, COALESCE(description, ''), source_indicator_id, COALESCE(aliases_json, '')
      FROM economia_indicators;
    `);
  } catch {
    ftsEnabled = false;
  }
}

export function upsertProviders(metas: EconomiaProviderMeta[]): void {
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO economia_providers (
      id, name, short_name, description, official_url, docs_url, terms_url,
      auth_requirement, env_var_name, status, rights_classification,
      can_public_display, can_export, license_label, attribution_text,
      rate_limit_note, capabilities_json, enabled, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      short_name = excluded.short_name,
      description = excluded.description,
      official_url = excluded.official_url,
      docs_url = excluded.docs_url,
      terms_url = excluded.terms_url,
      auth_requirement = excluded.auth_requirement,
      env_var_name = excluded.env_var_name,
      rights_classification = excluded.rights_classification,
      can_public_display = excluded.can_public_display,
      can_export = excluded.can_export,
      license_label = excluded.license_label,
      attribution_text = excluded.attribution_text,
      rate_limit_note = excluded.rate_limit_note,
      capabilities_json = excluded.capabilities_json,
      updated_at = excluded.updated_at
  `);

  db.exec('BEGIN;');
  try {
    for (const m of metas) {
      stmt.run(
        m.id,
        m.name,
        m.shortName,
        m.description,
        m.officialUrl,
        m.docsUrl,
        m.termsUrl,
        m.authRequirement,
        m.envVarName,
        m.defaultStatus,
        m.rightsClassification,
        m.canPublicDisplay ? 1 : 0,
        m.canExport ? 1 : 0,
        m.licenseLabel,
        m.attributionText,
        m.rateLimitNote,
        JSON.stringify(m.capabilities),
        now
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function updateProviderHealth(
  providerId: string,
  result: { ok: boolean; status: EconomiaProviderStatus; latencyMs: number; message: string }
): void {
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE economia_providers
    SET status = ?, last_health_check_at = ?, last_health_ok = ?,
        last_health_latency_ms = ?, last_health_message = ?, updated_at = ?
    WHERE id = ?
  `).run(result.status, now, result.ok ? 1 : 0, result.latencyMs, result.message, now, providerId);
}

export function setProviderEnabled(providerId: string, enabled: boolean): void {
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE economia_providers SET enabled = ?, updated_at = ? WHERE id = ?').run(
    enabled ? 1 : 0,
    now,
    providerId
  );
}

export function markProviderIngested(providerId: string): void {
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE economia_providers SET last_ingestion_at = ?, updated_at = ? WHERE id = ?').run(
    now,
    now,
    providerId
  );
}

export function upsertEntities(entities: DiscoveredEntity[]): number {
  if (!entities.length) return 0;
  const db = getEconomiaDb();
  const now = new Date().toISOString();

  const existingStmt = db.prepare('SELECT id, source_ids_json, alternate_names_json FROM economia_entities WHERE id = ?');
  const upsertStmt = db.prepare(`
    INSERT INTO economia_entities (
      id, slug, name, iso2, iso3, iso_numeric, m49_code, region, subregion,
      income_level, capital, currency_code, currency_name, flag_emoji,
      entity_type, alternate_names_json, source_ids_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      iso2 = COALESCE(excluded.iso2, economia_entities.iso2),
      iso3 = COALESCE(excluded.iso3, economia_entities.iso3),
      iso_numeric = COALESCE(excluded.iso_numeric, economia_entities.iso_numeric),
      m49_code = COALESCE(excluded.m49_code, economia_entities.m49_code),
      region = COALESCE(excluded.region, economia_entities.region),
      subregion = COALESCE(excluded.subregion, economia_entities.subregion),
      income_level = COALESCE(excluded.income_level, economia_entities.income_level),
      capital = COALESCE(excluded.capital, economia_entities.capital),
      currency_code = COALESCE(excluded.currency_code, economia_entities.currency_code),
      currency_name = COALESCE(excluded.currency_name, economia_entities.currency_name),
      flag_emoji = COALESCE(excluded.flag_emoji, economia_entities.flag_emoji),
      entity_type = excluded.entity_type,
      alternate_names_json = excluded.alternate_names_json,
      source_ids_json = excluded.source_ids_json,
      updated_at = excluded.updated_at
  `);

  const slugTakenStmt = db.prepare('SELECT id FROM economia_entities WHERE slug = ? AND id != ?');

  db.exec('BEGIN;');
  let count = 0;
  try {
    for (const e of entities) {
      const existing = existingStmt.get(e.id) as
        | { id: string; source_ids_json: string; alternate_names_json: string }
        | undefined;
      const sourceIds = parseJson<Record<string, string>>(existing?.source_ids_json, {});
      sourceIds[e.sourceKey] = e.sourceCode;

      const altNames = new Set([
        ...parseJson<string[]>(existing?.alternate_names_json, []),
        ...e.alternateNames,
      ]);

      let safeSlug = e.slug || e.id.toLowerCase();
      if (slugTakenStmt.get(safeSlug, e.id)) {
        safeSlug = `${safeSlug}-${e.id.toLowerCase()}`;
      }

      upsertStmt.run(
        e.id,
        safeSlug,
        e.name,
        e.iso2,
        e.iso3,
        e.isoNumeric,
        e.m49Code,
        e.region,
        e.subregion,
        e.incomeLevel,
        e.capital,
        e.currencyCode,
        e.currencyName,
        e.flagEmoji,
        e.entityType,
        JSON.stringify([...altNames]),
        JSON.stringify(sourceIds),
        now
      );
      count += 1;
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  return count;
}

export function upsertDatasets(datasets: DiscoveredDataset[]): number {
  if (!datasets.length) return 0;
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO economia_datasets (
      id, provider_id, source_dataset_id, title, description, update_frequency,
      source_updated_at, rights_classification, can_public_display, can_export,
      license_label, attribution_text, source_url, last_discovered_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      update_frequency = excluded.update_frequency,
      source_updated_at = COALESCE(excluded.source_updated_at, economia_datasets.source_updated_at),
      rights_classification = excluded.rights_classification,
      can_public_display = excluded.can_public_display,
      can_export = excluded.can_export,
      license_label = excluded.license_label,
      attribution_text = excluded.attribution_text,
      source_url = excluded.source_url,
      last_discovered_at = excluded.last_discovered_at
  `);

  db.exec('BEGIN;');
  try {
    for (const d of datasets) {
      stmt.run(
        d.id,
        d.providerId,
        d.sourceDatasetId,
        d.title,
        d.description,
        d.updateFrequency,
        d.sourceUpdatedAt,
        d.rightsClassification,
        d.canPublicDisplay ? 1 : 0,
        d.canExport ? 1 : 0,
        d.licenseLabel,
        d.attributionText,
        d.sourceUrl,
        now
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  return datasets.length;
}

export function upsertIndicators(indicators: DiscoveredIndicator[]): number {
  if (!indicators.length) return 0;
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO economia_indicators (
      id, provider_id, dataset_id, source_indicator_id, title, description,
      unit, unit_concept, category_id, subcategory, frequency, comparability_group,
      methodology, limitations, is_modelled_estimate, source_url,
      rights_classification, can_public_display, can_export, license_label,
      attribution_text, aliases_json, dimensions_available_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      dataset_id = COALESCE(excluded.dataset_id, economia_indicators.dataset_id),
      title = excluded.title,
      description = COALESCE(excluded.description, economia_indicators.description),
      unit = COALESCE(excluded.unit, economia_indicators.unit),
      unit_concept = COALESCE(excluded.unit_concept, economia_indicators.unit_concept),
      category_id = excluded.category_id,
      subcategory = COALESCE(excluded.subcategory, economia_indicators.subcategory),
      frequency = excluded.frequency,
      comparability_group = COALESCE(excluded.comparability_group, economia_indicators.comparability_group),
      methodology = COALESCE(excluded.methodology, economia_indicators.methodology),
      limitations = COALESCE(excluded.limitations, economia_indicators.limitations),
      is_modelled_estimate = excluded.is_modelled_estimate,
      source_url = COALESCE(excluded.source_url, economia_indicators.source_url),
      rights_classification = excluded.rights_classification,
      can_public_display = excluded.can_public_display,
      can_export = excluded.can_export,
      license_label = excluded.license_label,
      attribution_text = excluded.attribution_text,
      aliases_json = excluded.aliases_json,
      dimensions_available_json = excluded.dimensions_available_json,
      updated_at = excluded.updated_at
  `);

  db.exec('BEGIN;');
  try {
    for (const ind of indicators) {
      stmt.run(
        ind.id,
        ind.providerId,
        ind.datasetId,
        ind.sourceIndicatorId,
        ind.title,
        ind.description,
        ind.unit,
        ind.unitConcept,
        ind.categoryId,
        ind.subcategory,
        ind.frequency,
        ind.comparabilityGroup,
        ind.methodology,
        ind.limitations,
        ind.isModelledEstimate ? 1 : 0,
        ind.sourceUrl,
        ind.rightsClassification,
        ind.canPublicDisplay ? 1 : 0,
        ind.canExport ? 1 : 0,
        ind.licenseLabel,
        ind.attributionText,
        JSON.stringify(ind.aliases),
        JSON.stringify(ind.dimensionsAvailable),
        now
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  return indicators.length;
}

export function upsertObservationBatches(batches: DiscoveredObservationBatch[]): {
  seriesUpserted: number;
  observationsUpserted: number;
  inserted: number;
  updated: number;
  rejected: number;
  breakdown: ObservationRejectionBreakdown;
} {
  const breakdown = emptyRejectionBreakdown();
  if (!batches.length) {
    return { seriesUpserted: 0, observationsUpserted: 0, inserted: 0, updated: 0, rejected: 0, breakdown };
  }
  const db = getEconomiaDb();
  const now = new Date().toISOString();

  const entityByIdStmt = db.prepare('SELECT id FROM economia_entities WHERE id = ?');
  const entityByIso3Stmt = db.prepare('SELECT id FROM economia_entities WHERE LOWER(iso3) = ? LIMIT 1');
  const entityByIso2Stmt = db.prepare('SELECT id FROM economia_entities WHERE LOWER(iso2) = ? LIMIT 1');
  const entityByNumericStmt = db.prepare(
    'SELECT id FROM economia_entities WHERE iso_numeric = ? OR m49_code = ? LIMIT 1'
  );
  const indicatorExistsStmt = db.prepare('SELECT id FROM economia_indicators WHERE id = ?');
  const obsExistsStmt = db.prepare(
    'SELECT 1 FROM economia_observations WHERE series_id = ? AND period = ? AND vintage_id = ?'
  );

  const entityCache = new Map<string, string | null>();
  const resolveEntityId = (rawId: string): string | null => {
    const key = rawId.trim().toLowerCase();
    if (!key) return null;
    if (entityCache.has(key)) return entityCache.get(key) ?? null;
    const byId = entityByIdStmt.get(key) as { id: string } | undefined;
    if (byId?.id) {
      entityCache.set(key, byId.id);
      return byId.id;
    }
    const byIso3 = entityByIso3Stmt.get(key) as { id: string } | undefined;
    if (byIso3?.id) {
      entityCache.set(key, byIso3.id);
      return byIso3.id;
    }
    const byIso2 = entityByIso2Stmt.get(key) as { id: string } | undefined;
    if (byIso2?.id) {
      entityCache.set(key, byIso2.id);
      return byIso2.id;
    }
    if (/^\d{1,3}$/.test(key)) {
      const padded = key.padStart(3, '0');
      const byNum = entityByNumericStmt.get(padded, padded) as { id: string } | undefined;
      if (byNum?.id) {
        entityCache.set(key, byNum.id);
        return byNum.id;
      }
      const byRawNum = entityByNumericStmt.get(key, key) as { id: string } | undefined;
      if (byRawNum?.id) {
        entityCache.set(key, byRawNum.id);
        return byRawNum.id;
      }
    }
    entityCache.set(key, null);
    return null;
  };

  const upsertSeriesStmt = db.prepare(`
    INSERT INTO economia_series (
      id, indicator_id, entity_id, provider_id, source_series_id, title,
      frequency, unit, currency, seasonal_adjustment, methodology, dimensions_json,
      earliest_period, latest_period, latest_period_sort, latest_value, latest_value_text,
      observations_count, rights_classification, can_export, attribution_text, last_retrieved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      unit = COALESCE(excluded.unit, economia_series.unit),
      currency = COALESCE(excluded.currency, economia_series.currency),
      seasonal_adjustment = COALESCE(excluded.seasonal_adjustment, economia_series.seasonal_adjustment),
      methodology = COALESCE(excluded.methodology, economia_series.methodology),
      dimensions_json = excluded.dimensions_json,
      earliest_period = excluded.earliest_period,
      latest_period = excluded.latest_period,
      latest_period_sort = excluded.latest_period_sort,
      latest_value = excluded.latest_value,
      latest_value_text = excluded.latest_value_text,
      observations_count = excluded.observations_count,
      rights_classification = excluded.rights_classification,
      can_export = excluded.can_export,
      attribution_text = excluded.attribution_text,
      last_retrieved_at = excluded.last_retrieved_at
  `);

  const upsertObsStmt = db.prepare(`
    INSERT INTO economia_observations (
      series_id, entity_id, indicator_id, provider_id, period, period_sort,
      value_num, value_text, unit, currency, status_flag, obs_flags,
      publication_date, retrieved_at, vintage_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(series_id, period, vintage_id) DO UPDATE SET
      value_num = excluded.value_num,
      value_text = excluded.value_text,
      unit = COALESCE(excluded.unit, economia_observations.unit),
      currency = COALESCE(excluded.currency, economia_observations.currency),
      status_flag = excluded.status_flag,
      obs_flags = excluded.obs_flags,
      publication_date = COALESCE(excluded.publication_date, economia_observations.publication_date),
      retrieved_at = excluded.retrieved_at
  `);

  const updateIndRetStmt = db.prepare(
    'UPDATE economia_indicators SET last_retrieved_at = ? WHERE id = ?'
  );

  let seriesUpserted = 0;
  let observationsUpserted = 0;
  let inserted = 0;
  let updated = 0;
  const touchedIndicators = new Set<string>();

  db.exec('BEGIN;');
  try {
    for (const batch of batches) {
      const s = batch.series;
      const obsCount = batch.observations.length;
      breakdown.recordsReceived += obsCount;

      const resolvedEntityId = resolveEntityId(s.entityId);
      if (!resolvedEntityId) {
        breakdown.invalidCountryMapping += obsCount;
        continue;
      }

      if (!indicatorExistsStmt.get(s.indicatorId)) {
        breakdown.missingIndicatorMapping += obsCount;
        continue;
      }

      const validNonNullObs: DiscoveredObservationBatch['observations'] = [];
      for (const o of batch.observations) {
        if (typeof o.period !== 'string' || o.period.trim().length === 0 || !Number.isFinite(o.periodSort) || o.periodSort <= 0) {
          breakdown.invalidPeriod += 1;
          continue;
        }
        if (o.unit !== null && o.unit !== undefined && typeof o.unit !== 'string') {
          breakdown.invalidUnit += 1;
          continue;
        }
        // Never coerce missing/null values to zero
        if (o.valueNum === null && (o.valueText === null || o.valueText === '')) {
          breakdown.missingOrNull += 1;
          continue;
        }
        if (o.valueNum !== null && !Number.isFinite(o.valueNum)) {
          breakdown.otherValidationFailure += 1;
          continue;
        }
        validNonNullObs.push(o);
      }

      if (!validNonNullObs.length) {
        // Do not create an empty series row when all observations are null/missing or invalid
        continue;
      }

      validNonNullObs.sort((a, b) => a.periodSort - b.periodSort);
      const earliest = validNonNullObs[0];
      const latest = validNonNullObs[validNonNullObs.length - 1];
      const canonicalSeriesId =
        resolvedEntityId !== s.entityId ? `${s.indicatorId}:${resolvedEntityId}` : s.id;

      try {
        upsertSeriesStmt.run(
          canonicalSeriesId,
          s.indicatorId,
          resolvedEntityId,
          s.providerId,
          s.sourceSeriesId,
          s.title,
          s.frequency,
          s.unit,
          s.currency,
          s.seasonalAdjustment,
          s.methodology,
          JSON.stringify(s.dimensions),
          earliest?.period ?? null,
          latest?.period ?? null,
          latest?.periodSort ?? null,
          latest?.valueNum ?? null,
          latest?.valueText ?? null,
          validNonNullObs.length,
          s.rightsClassification,
          s.canExport ? 1 : 0,
          s.attributionText,
          now
        );
        seriesUpserted += 1;
        touchedIndicators.add(s.indicatorId);
      } catch {
        breakdown.constraintFailure += validNonNullObs.length;
        continue;
      }

      for (const o of validNonNullObs) {
        try {
          const vintageId = o.vintageId || 'latest';
          const alreadyExists = Boolean(obsExistsStmt.get(canonicalSeriesId, o.period, vintageId));
          upsertObsStmt.run(
            canonicalSeriesId,
            resolvedEntityId,
            s.indicatorId,
            s.providerId,
            o.period,
            o.periodSort,
            o.valueNum,
            o.valueText,
            o.unit,
            o.currency,
            o.statusFlag,
            o.obsFlags,
            o.publicationDate,
            now,
            vintageId
          );
          breakdown.validRecords += 1;
          if (alreadyExists) {
            updated += 1;
            breakdown.updated += 1;
          } else {
            inserted += 1;
            breakdown.inserted += 1;
          }
          observationsUpserted += 1;
        } catch {
          breakdown.constraintFailure += 1;
        }
      }

      // Recompute true persisted series bounds so incremental/partial batches never shrink series metadata
      try {
        const agg = db
          .prepare(
            `SELECT COUNT(*) AS cnt, MIN(period_sort) AS min_s, MAX(period_sort) AS max_s
             FROM economia_observations WHERE series_id = ?`
          )
          .get(canonicalSeriesId) as { cnt: number; min_s: number | null; max_s: number | null } | undefined;
        if (agg && agg.cnt > 0 && agg.min_s !== null && agg.max_s !== null) {
          const minRow = db
            .prepare('SELECT period FROM economia_observations WHERE series_id = ? AND period_sort = ? LIMIT 1')
            .get(canonicalSeriesId, agg.min_s) as { period: string } | undefined;
          const maxRow = db
            .prepare(
              'SELECT period, value_num, value_text FROM economia_observations WHERE series_id = ? AND period_sort = ? ORDER BY retrieved_at DESC LIMIT 1'
            )
            .get(canonicalSeriesId, agg.max_s) as
            | { period: string; value_num: number | null; value_text: string | null }
            | undefined;
          db.prepare(
            `UPDATE economia_series
             SET earliest_period = COALESCE(?, earliest_period),
                 latest_period = COALESCE(?, latest_period),
                 latest_period_sort = COALESCE(?, latest_period_sort),
                 latest_value = ?,
                 latest_value_text = ?,
                 observations_count = ?
             WHERE id = ?`
          ).run(
            minRow?.period ?? null,
            maxRow?.period ?? null,
            agg.max_s,
            maxRow?.value_num ?? null,
            maxRow?.value_text ?? null,
            Number(agg.cnt),
            canonicalSeriesId
          );
        }
      } catch {
        // Non-fatal: initial batch summary remains in place
      }
    }

    for (const indId of touchedIndicators) {
      updateIndRetStmt.run(now, indId);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const rejected =
    breakdown.invalidCountryMapping +
    breakdown.missingIndicatorMapping +
    breakdown.invalidUnit +
    breakdown.invalidPeriod +
    breakdown.constraintFailure +
    breakdown.otherValidationFailure;

  return { seriesUpserted, observationsUpserted, inserted, updated, rejected, breakdown };
}

export function createIngestionJob(providerId: string, taskType: string): string {
  const db = getEconomiaDb();
  const id = `job_${providerId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  db.prepare(`
    INSERT INTO economia_ingestion_jobs (
      id, provider_id, task_type, status, started_at
    ) VALUES (?, ?, ?, 'running', ?)
  `).run(id, providerId, taskType, new Date().toISOString());
  return id;
}

export function updateIngestionJobCheckpoint(
  jobId: string,
  patch: {
    recordsDiscovered?: number;
    recordsDownloaded?: number;
    recordsValidated?: number;
    recordsRejected?: number;
    errorDetails?: string | null;
    checkpointJson: string;
  }
): void {
  const db = getEconomiaDb();
  db.prepare(`
    UPDATE economia_ingestion_jobs
    SET records_discovered = COALESCE(?, records_discovered),
        records_downloaded = COALESCE(?, records_downloaded),
        records_validated = COALESCE(?, records_validated),
        records_rejected = COALESCE(?, records_rejected),
        error_details = COALESCE(?, error_details),
        checkpoint_json = ?
    WHERE id = ?
  `).run(
    patch.recordsDiscovered ?? null,
    patch.recordsDownloaded ?? null,
    patch.recordsValidated ?? null,
    patch.recordsRejected ?? null,
    patch.errorDetails ?? null,
    patch.checkpointJson,
    jobId
  );
}

export function getLatestResumableJob(
  providerId: string,
  taskType: string
): EconomiaIngestionJobRecord | null {
  const db = getEconomiaDb();
  const row = db
    .prepare(`
      SELECT * FROM economia_ingestion_jobs
      WHERE provider_id = ?
        AND task_type = ?
        AND status IN ('partial', 'failed', 'running')
        AND checkpoint_json IS NOT NULL
      ORDER BY started_at DESC
      LIMIT 1
    `)
    .get(providerId, taskType) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    providerId: String(row.provider_id),
    taskType: String(row.task_type),
    status: row.status as EconomiaIngestionJobRecord['status'],
    startedAt: String(row.started_at),
    completedAt: (row.completed_at as string | null) ?? null,
    recordsDiscovered: Number(row.records_discovered ?? 0),
    recordsDownloaded: Number(row.records_downloaded ?? 0),
    recordsValidated: Number(row.records_validated ?? 0),
    recordsRejected: Number(row.records_rejected ?? 0),
    errorDetails: (row.error_details as string | null) ?? null,
    checkpointJson: (row.checkpoint_json as string | null) ?? null,
    retryCount: Number(row.retry_count ?? 0),
  };
}

export function finishIngestionJob(
  jobId: string,
  patch: {
    status: 'completed' | 'partial' | 'failed';
    recordsDiscovered?: number;
    recordsDownloaded?: number;
    recordsValidated?: number;
    recordsRejected?: number;
    errorDetails?: string | null;
    checkpointJson?: string | null;
  }
): void {
  const db = getEconomiaDb();
  db.prepare(`
    UPDATE economia_ingestion_jobs
    SET status = ?, completed_at = ?,
        records_discovered = ?, records_downloaded = ?,
        records_validated = ?, records_rejected = ?,
        error_details = ?, checkpoint_json = ?
    WHERE id = ?
  `).run(
    patch.status,
    new Date().toISOString(),
    patch.recordsDiscovered ?? 0,
    patch.recordsDownloaded ?? 0,
    patch.recordsValidated ?? 0,
    patch.recordsRejected ?? 0,
    patch.errorDetails ?? null,
    patch.checkpointJson ?? null,
    jobId
  );
}

export function upsertDevelopment(item: {
  id: string;
  providerId: string;
  kind: 'statistical_release' | 'catalogue_update' | 'data_revision';
  title: string;
  summary: string;
  categoryId: EconomiaCategoryId | null;
  referencePeriod: string | null;
  eventDate: string;
  sourceUrl: string | null;
  entitySlug: string | null;
}): void {
  const db = getEconomiaDb();
  db.prepare(`
    INSERT INTO economia_developments (
      id, provider_id, kind, title, summary, category_id,
      reference_period, event_date, source_url, entity_slug
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      summary = excluded.summary,
      reference_period = excluded.reference_period,
      event_date = excluded.event_date,
      source_url = excluded.source_url
  `).run(
    item.id,
    item.providerId,
    item.kind,
    item.title,
    item.summary,
    item.categoryId,
    item.referencePeriod,
    item.eventDate,
    item.sourceUrl,
    item.entitySlug
  );
}

export function getCache<T>(key: string): T | null {
  const db = getEconomiaDb();
  const row = db
    .prepare('SELECT value_json, expires_at FROM economia_cache WHERE key = ?')
    .get(key) as { value_json: string; expires_at: number } | undefined;
  if (!row || row.expires_at < Date.now()) return null;
  return parseJson<T | null>(row.value_json, null);
}

export function setCache<T>(key: string, value: T, ttlMs: number): void {
  const db = getEconomiaDb();
  db.prepare(`
    INSERT INTO economia_cache (key, value_json, expires_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, expires_at = excluded.expires_at
  `).run(key, JSON.stringify(value), Date.now() + ttlMs);
}

function mapEntityRow(r: Record<string, unknown>): EconomiaEntity {
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    iso2: (r.iso2 as string | null) ?? null,
    iso3: (r.iso3 as string | null) ?? null,
    isoNumeric: (r.iso_numeric as string | null) ?? null,
    m49Code: (r.m49_code as string | null) ?? null,
    region: (r.region as string | null) ?? null,
    subregion: (r.subregion as string | null) ?? null,
    incomeLevel: (r.income_level as string | null) ?? null,
    capital: (r.capital as string | null) ?? null,
    currencyCode: (r.currency_code as string | null) ?? null,
    currencyName: (r.currency_name as string | null) ?? null,
    flagEmoji: (r.flag_emoji as string | null) ?? null,
    entityType: (r.entity_type as EconomiaEntityType) ?? 'country',
    alternateNames: parseJson<string[]>(r.alternate_names_json, []),
    sourceIds: parseJson<Record<string, string>>(r.source_ids_json, {}),
  };
}

function mapIndicatorRow(r: Record<string, unknown>): EconomiaIndicatorRecord {
  const categoryId = (r.category_id as EconomiaCategoryId) ?? 'additional-statistics';
  const obsCount = Number(r.observations_count ?? 0);
  const seriesWithObs =
    r.series_with_obs_count !== undefined && r.series_with_obs_count !== null
      ? Number(r.series_with_obs_count)
      : obsCount > 0
        ? Number(r.series_count ?? 0)
        : 0;
  return {
    id: String(r.id),
    providerId: String(r.provider_id),
    providerName: r.provider_name ? String(r.provider_name) : undefined,
    datasetId: (r.dataset_id as string | null) ?? null,
    sourceIndicatorId: String(r.source_indicator_id),
    title: String(r.title),
    description: (r.description as string | null) ?? null,
    unit: (r.unit as string | null) ?? null,
    unitConcept: (r.unit_concept as string | null) ?? null,
    categoryId,
    categoryLabel: getEconomiaCategoryMeta(categoryId).label,
    subcategory: (r.subcategory as string | null) ?? null,
    frequency: String(r.frequency ?? 'Annual'),
    comparabilityGroup: (r.comparability_group as string | null) ?? null,
    methodology: (r.methodology as string | null) ?? null,
    limitations: (r.limitations as string | null) ?? null,
    isModelledEstimate: Number(r.is_modelled_estimate) === 1,
    sourceUrl: (r.source_url as string | null) ?? null,
    rightsClassification: r.rights_classification as DataRightsClassification,
    canPublicDisplay: Number(r.can_public_display) === 1,
    canExport: Number(r.can_export) === 1,
    licenseLabel: String(r.license_label),
    attributionText: String(r.attribution_text),
    aliases: parseJson<string[]>(r.aliases_json, []),
    dimensionsAvailable: parseJson<string[]>(r.dimensions_available_json, []),
    seriesCount: Number(r.series_count ?? 0),
    seriesWithObservationsCount: seriesWithObs,
    observationsCount: obsCount,
    countriesCount: Number(r.countries_count ?? 0),
    earliestPeriod: (r.earliest_period as string | null) ?? null,
    latestPeriod: (r.latest_period as string | null) ?? null,
    lastRetrievedAt: (r.last_retrieved_at as string | null) ?? null,
  };
}

function mapSeriesRow(r: Record<string, unknown>): EconomiaSeriesRecord {
  return {
    id: String(r.id),
    indicatorId: String(r.indicator_id),
    entityId: String(r.entity_id),
    entityName: r.entity_name ? String(r.entity_name) : undefined,
    entitySlug: r.entity_slug ? String(r.entity_slug) : undefined,
    entityIso3: (r.entity_iso3 as string | null) ?? null,
    providerId: String(r.provider_id),
    providerName: r.provider_name ? String(r.provider_name) : undefined,
    sourceSeriesId: String(r.source_series_id),
    title: String(r.title),
    frequency: String(r.frequency ?? 'Annual'),
    unit: (r.unit as string | null) ?? null,
    currency: (r.currency as string | null) ?? null,
    seasonalAdjustment: (r.seasonal_adjustment as string | null) ?? null,
    methodology: (r.methodology as string | null) ?? null,
    dimensions: parseJson<Record<string, string>>(r.dimensions_json, {}),
    earliestPeriod: (r.earliest_period as string | null) ?? null,
    latestPeriod: (r.latest_period as string | null) ?? null,
    latestValue: r.latest_value === null || r.latest_value === undefined ? null : Number(r.latest_value),
    latestValueText: (r.latest_value_text as string | null) ?? null,
    observationsCount: Number(r.observations_count ?? 0),
    rightsClassification: r.rights_classification as DataRightsClassification,
    canExport: Number(r.can_export) === 1,
    attributionText: String(r.attribution_text),
    lastRetrievedAt: (r.last_retrieved_at as string | null) ?? null,
  };
}

export function getGlobalTotals(): EconomiaGlobalTotals {
  const db = getEconomiaDb();
  const prov = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status IN ('verified_live','verified_live_with_limits') AND enabled = 1 THEN 1 ELSE 0 END) AS live
       FROM economia_providers`
    )
    .get() as { total: number; live: number | null };

  const entRows = db
    .prepare('SELECT entity_type, COUNT(*) AS cnt FROM economia_entities GROUP BY entity_type')
    .all() as Array<{ entity_type: string; cnt: number }>;

  let countriesCount = 0;
  let territoriesCount = 0;
  let aggregatesCount = 0;
  for (const r of entRows) {
    if (r.entity_type === 'country') countriesCount += Number(r.cnt);
    else if (r.entity_type === 'territory' || r.entity_type === 'other_area') territoriesCount += Number(r.cnt);
    else aggregatesCount += Number(r.cnt);
  }

  const ds = (db.prepare('SELECT COUNT(*) AS cnt FROM economia_datasets').get() as { cnt: number }).cnt;
  const ind = (db.prepare('SELECT COUNT(*) AS cnt FROM economia_indicators').get() as { cnt: number }).cnt;
  const indWithObs = (
    db
      .prepare('SELECT COUNT(DISTINCT indicator_id) AS cnt FROM economia_observations')
      .get() as { cnt: number }
  ).cnt;
  const countriesWithData = (
    db
      .prepare(`
        SELECT COUNT(DISTINCT o.entity_id) AS cnt
        FROM economia_observations o
        JOIN economia_entities e ON e.id = o.entity_id
        WHERE e.entity_type = 'country'
      `)
      .get() as { cnt: number }
  ).cnt;
  const ser = (db.prepare('SELECT COUNT(*) AS cnt FROM economia_series').get() as { cnt: number }).cnt;
  const obs = (db.prepare('SELECT COUNT(*) AS cnt FROM economia_observations').get() as { cnt: number }).cnt;
  const cats = (
    db.prepare('SELECT COUNT(DISTINCT category_id) AS cnt FROM economia_indicators').get() as { cnt: number }
  ).cnt;
  const lastRow = db
    .prepare('SELECT MAX(last_ingestion_at) AS ts FROM economia_providers')
    .get() as { ts: string | null };

  return {
    providersTotal: Number(prov.total ?? 0),
    providersLive: Number(prov.live ?? 0),
    countriesCount,
    countriesWithDataCount: Number(countriesWithData ?? 0),
    countriesMetadataOnlyCount: Math.max(0, countriesCount - Number(countriesWithData ?? 0)),
    territoriesCount,
    aggregatesCount,
    datasetsCount: Number(ds ?? 0),
    indicatorsCount: Number(ind ?? 0),
    indicatorsWithObservationsCount: Number(indWithObs ?? 0),
    seriesCount: Number(ser ?? 0),
    observationsCount: Number(obs ?? 0),
    categoriesCount: Number(cats ?? 0),
    lastUpdatedAt: lastRow?.ts ?? null,
  };
}

export function listProviders(): EconomiaProviderRecord[] {
  const db = getEconomiaDb();
  const rows = db.prepare('SELECT * FROM economia_providers ORDER BY id').all() as Array<Record<string, unknown>>;

  const dsCounts = new Map<string, number>();
  for (const r of db
    .prepare('SELECT provider_id, COUNT(*) AS cnt FROM economia_datasets GROUP BY provider_id')
    .all() as Array<{ provider_id: string; cnt: number }>) {
    dsCounts.set(r.provider_id, Number(r.cnt));
  }

  const indCounts = new Map<string, number>();
  for (const r of db
    .prepare('SELECT provider_id, COUNT(*) AS cnt FROM economia_indicators GROUP BY provider_id')
    .all() as Array<{ provider_id: string; cnt: number }>) {
    indCounts.set(r.provider_id, Number(r.cnt));
  }

  const serCounts = new Map<string, number>();
  for (const r of db
    .prepare('SELECT provider_id, COUNT(*) AS cnt FROM economia_series GROUP BY provider_id')
    .all() as Array<{ provider_id: string; cnt: number }>) {
    serCounts.set(r.provider_id, Number(r.cnt));
  }

  const obsCounts = new Map<string, number>();
  for (const r of db
    .prepare('SELECT provider_id, COUNT(*) AS cnt FROM economia_observations GROUP BY provider_id')
    .all() as Array<{ provider_id: string; cnt: number }>) {
    obsCounts.set(r.provider_id, Number(r.cnt));
  }

  const failCounts = new Map<string, number>();
  for (const r of db
    .prepare("SELECT provider_id, COUNT(*) AS cnt FROM economia_ingestion_jobs WHERE status = 'failed' GROUP BY provider_id")
    .all() as Array<{ provider_id: string; cnt: number }>) {
    failCounts.set(r.provider_id, Number(r.cnt));
  }

  return rows.map((r) => {
    const id = String(r.id);
    const envVar = (r.env_var_name as string | null) ?? null;
    const authRequirement = r.auth_requirement as EconomiaProviderRecord['authRequirement'];
    const creds = areProviderEnvVarsConfigured(envVar);
    const requiresCreds =
      Boolean(envVar) &&
      (authRequirement === 'required_free_key' || authRequirement === 'token_or_portal');
    const storedStatus = r.status as EconomiaProviderStatus;
    const effectiveStatus: EconomiaProviderStatus =
      requiresCreds && !creds ? 'requires_credentials' : storedStatus;
    const capabilities = parseJson<EconomiaProviderRecord['capabilities']>(r.capabilities_json, {
      healthCheck: false,
      datasetDiscovery: false,
      indicatorDiscovery: false,
      countryDiscovery: false,
      observationFetch: false,
      incrementalRefresh: false,
    });
    const enabled = Number(r.enabled) === 1;
    const obsCount = obsCounts.get(id) ?? 0;
    const indCount = indCounts.get(id) ?? 0;
    const lastHealthOk =
      r.last_health_ok === null || r.last_health_ok === undefined
        ? null
        : Number(r.last_health_ok) === 1;

    const apiHealthVerified = lastHealthOk === true;
    const catalogueDiscoveryAvailable = Boolean(
      capabilities.datasetDiscovery ||
        capabilities.indicatorDiscovery ||
        capabilities.dataflowDiscovery
    );
    const observationRetrievalSupported = Boolean(capabilities.observationFetch);
    const observationIngestionSuccessful = obsCount > 0;
    const metadataOnly = catalogueDiscoveryAvailable && !observationRetrievalSupported;

    let operationalState: EconomiaProviderRecord['operationalState'];
    let statusReason: string;
    if (!enabled) {
      operationalState = 'disabled';
      statusReason = 'Disabled by administrator.';
    } else if (effectiveStatus === 'planned') {
      operationalState = 'planned';
      statusReason = 'Planned integration placeholder — no live connector enabled yet.';
    } else if (requiresCreds && !creds) {
      operationalState = 'requires_credentials';
      statusReason = `Requires free-tier credentials (${envVar}).`;
    } else if (effectiveStatus === 'temporarily_unavailable') {
      operationalState = 'temporarily_unavailable';
      statusReason =
        String(r.last_health_message || '').trim() ||
        'Upstream API returned an outage or error during the latest check.';
    } else if (observationIngestionSuccessful) {
      operationalState = 'observations_ingested';
      statusReason = `${obsCount.toLocaleString()} observations persisted across ${indCount.toLocaleString()} catalogued indicators.`;
    } else if (metadataOnly) {
      operationalState = 'metadata_only';
      statusReason =
        id === 'oecd'
          ? 'Metadata/dataflow discovery only. SDMX observation queries return HTTP 403 without exact DSD dimension key count.'
          : 'Catalogue metadata discovery only; observation retrieval not yet enabled.';
    } else if (observationRetrievalSupported) {
      operationalState = 'ready_for_ingestion';
      statusReason =
        indCount > 0
          ? `Observation retrieval supported; ${indCount.toLocaleString()} metadata indicators catalogued, 0 observations ingested yet.`
          : 'Observation retrieval supported; awaiting Universal ingestion batch.';
    } else if (requiresCreds && creds) {
      operationalState = 'metadata_only';
      statusReason = 'Credentials configured for health probe; observation ingestion adapter not yet enabled.';
    } else {
      operationalState = 'temporarily_unavailable';
      statusReason = 'Observation ingestion not yet available.';
    }

    return {
      id,
      name: String(r.name),
      shortName: String(r.short_name),
      description: String(r.description),
      officialUrl: String(r.official_url),
      docsUrl: String(r.docs_url),
      termsUrl: String(r.terms_url),
      authRequirement,
      envVarName: envVar,
      credentialsConfigured: creds,
      status: effectiveStatus,
      rightsClassification: r.rights_classification as DataRightsClassification,
      canPublicDisplay: Number(r.can_public_display) === 1,
      canExport: Number(r.can_export) === 1,
      licenseLabel: String(r.license_label),
      attributionText: String(r.attribution_text),
      rateLimitNote: String(r.rate_limit_note),
      capabilities,
      apiHealthVerified,
      catalogueDiscoveryAvailable,
      observationRetrievalSupported,
      observationIngestionSuccessful,
      metadataOnly,
      operationalState,
      statusReason,
      lastHealthCheckAt: (r.last_health_check_at as string | null) ?? null,
      lastHealthOk,
      lastHealthLatencyMs:
        r.last_health_latency_ms === null || r.last_health_latency_ms === undefined
          ? null
          : Number(r.last_health_latency_ms),
      lastHealthMessage: (r.last_health_message as string | null) ?? null,
      lastIngestionAt: (r.last_ingestion_at as string | null) ?? null,
      datasetsCount: dsCounts.get(id) ?? 0,
      indicatorsCount: indCount,
      seriesCount: serCounts.get(id) ?? 0,
      observationsCount: obsCount,
      failedJobsCount: failCounts.get(id) ?? 0,
      enabled,
    };
  });
}

export function listDatasets(providerId?: string): EconomiaDatasetRecord[] {
  const db = getEconomiaDb();
  const baseSql = `
    SELECT d.*, (SELECT COUNT(*) FROM economia_indicators i WHERE i.dataset_id = d.id) AS indicators_count
    FROM economia_datasets d
    ${providerId ? 'WHERE d.provider_id = ?' : ''}
    ORDER BY d.provider_id, d.title
    LIMIT 200
  `;
  const rows = (providerId
    ? db.prepare(baseSql).all(providerId)
    : db.prepare(baseSql).all()) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    providerId: String(r.provider_id),
    sourceDatasetId: String(r.source_dataset_id),
    title: String(r.title),
    description: (r.description as string | null) ?? null,
    updateFrequency: (r.update_frequency as string | null) ?? null,
    sourceUpdatedAt: (r.source_updated_at as string | null) ?? null,
    rightsClassification: r.rights_classification as DataRightsClassification,
    canPublicDisplay: Number(r.can_public_display) === 1,
    canExport: Number(r.can_export) === 1,
    licenseLabel: String(r.license_label),
    attributionText: String(r.attribution_text),
    sourceUrl: (r.source_url as string | null) ?? null,
    indicatorsCount: Number(r.indicators_count ?? 0),
    lastDiscoveredAt: String(r.last_discovered_at),
  }));
}

export function listRecentJobs(limit = 30): EconomiaIngestionJobRecord[] {
  const db = getEconomiaDb();
  const safeLimit = Math.min(Math.max(1, limit), 100);
  const rows = db
    .prepare('SELECT * FROM economia_ingestion_jobs ORDER BY started_at DESC LIMIT ?')
    .all(safeLimit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    providerId: String(r.provider_id),
    taskType: String(r.task_type),
    status: r.status as EconomiaIngestionJobRecord['status'],
    startedAt: String(r.started_at),
    completedAt: (r.completed_at as string | null) ?? null,
    recordsDiscovered: Number(r.records_discovered ?? 0),
    recordsDownloaded: Number(r.records_downloaded ?? 0),
    recordsValidated: Number(r.records_validated ?? 0),
    recordsRejected: Number(r.records_rejected ?? 0),
    errorDetails: (r.error_details as string | null) ?? null,
    checkpointJson: (r.checkpoint_json as string | null) ?? null,
    retryCount: Number(r.retry_count ?? 0),
  }));
}

export function getEntityBySlugOrId(identifier: string): EconomiaEntity | null {
  const db = getEconomiaDb();
  const clean = identifier.trim().toLowerCase();
  if (!clean) return null;
  const row = db
    .prepare(
      'SELECT * FROM economia_entities WHERE LOWER(slug) = ? OR LOWER(id) = ? OR LOWER(iso3) = ? OR LOWER(iso2) = ? LIMIT 1'
    )
    .get(clean, clean, clean, clean) as Record<string, unknown> | undefined;
  return row ? mapEntityRow(row) : null;
}

export function listCountries(options: {
  q?: string;
  region?: string;
  incomeLevel?: string;
  entityType?: 'countries' | 'territories' | 'aggregates' | 'all';
  sortBy?: 'name' | 'gdp' | 'population' | 'series';
  hasDataOnly?: boolean;
} = {}): EconomiaCountrySummary[] {
  const db = getEconomiaDb();
  const where: string[] = [];
  const params: Array<string | number> = [];

  const typeFilter = options.entityType ?? 'countries';
  if (typeFilter === 'countries') {
    where.push("e.entity_type = 'country'");
  } else if (typeFilter === 'territories') {
    where.push("e.entity_type IN ('territory','other_area')");
  } else if (typeFilter === 'aggregates') {
    where.push("e.entity_type IN ('regional_aggregate','economic_group','world_aggregate')");
  }

  if (options.region && options.region !== 'all') {
    where.push('e.region = ?');
    params.push(options.region);
  }
  if (options.incomeLevel && options.incomeLevel !== 'all') {
    where.push('e.income_level = ?');
    params.push(options.incomeLevel);
  }
  if (options.hasDataOnly) {
    where.push('COALESCE(sc.obs_cnt, 0) > 0');
  }
  if (options.q?.trim()) {
    const like = `%${options.q.trim().toLowerCase()}%`;
    where.push(
      '(LOWER(e.name) LIKE ? OR LOWER(COALESCE(e.iso3,\'\')) LIKE ? OR LOWER(COALESCE(e.iso2,\'\')) LIKE ? OR LOWER(e.alternate_names_json) LIKE ?)'
    );
    params.push(like, like, like, like);
  }

  const sql = `
    SELECT
      e.*,
      COALESCE(sc.ind_cnt, 0) AS indicators_count,
      COALESCE(sc.ser_cnt, 0) AS series_count,
      COALESCE(sc.obs_cnt, 0) AS observations_count,
      COALESCE(sc.prov_cnt, 0) AS providers_count,
      gdp.latest_value AS latest_gdp_usd,
      gdp.latest_period AS latest_gdp_period,
      pop.latest_value AS latest_population,
      pop.latest_period AS latest_population_period
    FROM economia_entities e
    LEFT JOIN (
      SELECT entity_id,
             COUNT(DISTINCT indicator_id) AS ind_cnt,
             COUNT(*) AS ser_cnt,
             SUM(observations_count) AS obs_cnt,
             COUNT(DISTINCT provider_id) AS prov_cnt
      FROM economia_series
      GROUP BY entity_id
    ) sc ON sc.entity_id = e.id
    LEFT JOIN (
      SELECT entity_id, latest_value, latest_period
      FROM economia_series
      WHERE indicator_id = 'world_bank:NY.GDP.MKTP.CD'
    ) gdp ON gdp.entity_id = e.id
    LEFT JOIN (
      SELECT entity_id, latest_value, latest_period
      FROM economia_series
      WHERE indicator_id = 'world_bank:SP.POP.TOTL'
    ) pop ON pop.entity_id = e.id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ${
      options.sortBy === 'gdp'
        ? 'CASE WHEN gdp.latest_value IS NULL THEN 1 ELSE 0 END, gdp.latest_value DESC, e.name ASC'
        : options.sortBy === 'population'
          ? 'CASE WHEN pop.latest_value IS NULL THEN 1 ELSE 0 END, pop.latest_value DESC, e.name ASC'
          : options.sortBy === 'series'
            ? 'series_count DESC, e.name ASC'
            : 'e.name ASC'
    }
  `;

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    ...mapEntityRow(r),
    indicatorsCount: Number(r.indicators_count ?? 0),
    seriesCount: Number(r.series_count ?? 0),
    observationsCount: Number(r.observations_count ?? 0),
    providersCount: Number(r.providers_count ?? 0),
    latestGdpUsd:
      r.latest_gdp_usd === null || r.latest_gdp_usd === undefined ? null : Number(r.latest_gdp_usd),
    latestGdpPeriod: (r.latest_gdp_period as string | null) ?? null,
    latestPopulation:
      r.latest_population === null || r.latest_population === undefined
        ? null
        : Number(r.latest_population),
    latestPopulationPeriod: (r.latest_population_period as string | null) ?? null,
  }));
}

export function getDistinctRegions(): string[] {
  const db = getEconomiaDb();
  const rows = db
    .prepare(
      "SELECT DISTINCT region FROM economia_entities WHERE region IS NOT NULL AND region != '' AND region != 'Aggregates' ORDER BY region"
    )
    .all() as Array<{ region: string }>;
  return rows.map((r) => r.region);
}

export function getDistinctIncomeLevels(): string[] {
  const db = getEconomiaDb();
  const rows = db
    .prepare(
      "SELECT DISTINCT income_level FROM economia_entities WHERE income_level IS NOT NULL AND income_level != '' AND income_level != 'Aggregates' ORDER BY income_level"
    )
    .all() as Array<{ income_level: string }>;
  return rows.map((r) => r.income_level);
}

export function getCountryCoverage(entityId: string): EconomiaCountryCoverage {
  const db = getEconomiaDb();
  const summary = db
    .prepare(`
      SELECT
        COUNT(DISTINCT i.dataset_id) AS datasets_count,
        COUNT(DISTINCT s.indicator_id) AS indicators_count,
        COUNT(s.id) AS series_count,
        COALESCE(SUM(s.observations_count), 0) AS observations_count,
        COUNT(DISTINCT s.provider_id) AS providers_count,
        MAX(s.last_retrieved_at) AS last_refreshed_at
      FROM economia_series s
      JOIN economia_indicators i ON i.id = s.indicator_id
      WHERE s.entity_id = ?
    `)
    .get(entityId) as Record<string, unknown>;

  const catRows = db
    .prepare(`
      SELECT
        i.category_id,
        COUNT(DISTINCT s.indicator_id) AS indicators_count,
        COUNT(s.id) AS series_count,
        COALESCE(SUM(s.observations_count), 0) AS observations_count
      FROM economia_series s
      JOIN economia_indicators i ON i.id = s.indicator_id
      WHERE s.entity_id = ?
      GROUP BY i.category_id
    `)
    .all(entityId) as Array<{
      category_id: string;
      indicators_count: number;
      series_count: number;
      observations_count: number;
    }>;

  const catMap = new Map(catRows.map((c) => [c.category_id, c]));
  let categoriesWithData = 0;
  let categoriesPartial = 0;
  let categoriesUnavailable = 0;

  const categories: EconomiaCategoryCoverage[] = ECONOMIA_CATEGORIES.map((cat) => {
    const stat = catMap.get(cat.id);
    const indCnt = Number(stat?.indicators_count ?? 0);
    const serCnt = Number(stat?.series_count ?? 0);
    const obsCnt = Number(stat?.observations_count ?? 0);
    const status: EconomiaCategoryCoverage['status'] =
      indCnt >= 2 ? 'available' : indCnt === 1 ? 'partial' : 'unavailable';
    if (status === 'available') categoriesWithData += 1;
    else if (status === 'partial') categoriesPartial += 1;
    else categoriesUnavailable += 1;
    return {
      categoryId: cat.id,
      code: cat.code,
      label: cat.label,
      shortLabel: cat.shortLabel,
      status,
      indicatorsCount: indCnt,
      seriesCount: serCnt,
      observationsCount: obsCnt,
    };
  });

  return {
    entityId,
    datasetsCount: Number(summary?.datasets_count ?? 0),
    indicatorsCount: Number(summary?.indicators_count ?? 0),
    seriesCount: Number(summary?.series_count ?? 0),
    observationsCount: Number(summary?.observations_count ?? 0),
    providersCount: Number(summary?.providers_count ?? 0),
    categoriesWithData,
    categoriesPartial,
    categoriesUnavailable,
    categories,
    lastRefreshedAt: (summary?.last_refreshed_at as string | null) ?? null,
  };
}

export function getCountrySeries(
  entityId: string,
  filters: {
    q?: string;
    categoryId?: string;
    providerId?: string;
    frequency?: string;
    page?: number;
    pageSize?: number;
  } = {}
): {
  total: number;
  items: Array<EconomiaSeriesRecord & { indicatorTitle: string; categoryId: EconomiaCategoryId }>;
  availableProviders: Array<{ id: string; name: string; seriesCount: number }>;
  availableFrequencies: string[];
} {
  const db = getEconomiaDb();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(Math.max(1, filters.pageSize ?? 40), 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['s.entity_id = ?'];
  const params: Array<string | number> = [entityId];

  if (filters.categoryId && filters.categoryId !== 'all') {
    where.push('i.category_id = ?');
    params.push(filters.categoryId);
  }
  if (filters.providerId && filters.providerId !== 'all') {
    where.push('s.provider_id = ?');
    params.push(filters.providerId);
  }
  if (filters.frequency && filters.frequency !== 'all') {
    where.push('LOWER(s.frequency) = LOWER(?)');
    params.push(filters.frequency);
  }
  if (filters.q?.trim()) {
    const like = `%${filters.q.trim().toLowerCase()}%`;
    where.push('(LOWER(i.title) LIKE ? OR LOWER(i.source_indicator_id) LIKE ? OR LOWER(s.title) LIKE ?)');
    params.push(like, like, like);
  }

  const whereSql = where.join(' AND ');
  const total = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM economia_series s JOIN economia_indicators i ON i.id = s.indicator_id WHERE ${whereSql}`
        )
        .get(...params) as { cnt: number }
    ).cnt
  );

  const rows = db
    .prepare(`
      SELECT s.*, i.title AS indicator_title, i.category_id, p.short_name AS provider_name
      FROM economia_series s
      JOIN economia_indicators i ON i.id = s.indicator_id
      JOIN economia_providers p ON p.id = s.provider_id
      WHERE ${whereSql}
      ORDER BY i.category_id, s.observations_count DESC, i.title ASC
      LIMIT ? OFFSET ?
    `)
    .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

  const provRows = db
    .prepare(`
      SELECT p.id, p.short_name AS name, COUNT(s.id) AS cnt
      FROM economia_series s
      JOIN economia_providers p ON p.id = s.provider_id
      WHERE s.entity_id = ?
      GROUP BY p.id, p.short_name
      ORDER BY cnt DESC
    `)
    .all(entityId) as Array<{ id: string; name: string; cnt: number }>;

  const freqRows = db
    .prepare('SELECT DISTINCT frequency FROM economia_series WHERE entity_id = ? ORDER BY frequency')
    .all(entityId) as Array<{ frequency: string }>;

  return {
    total,
    items: rows.map((r) => ({
      ...mapSeriesRow(r),
      indicatorTitle: String(r.indicator_title),
      categoryId: r.category_id as EconomiaCategoryId,
    })),
    availableProviders: provRows.map((p) => ({
      id: p.id,
      name: p.name,
      seriesCount: Number(p.cnt),
    })),
    availableFrequencies: freqRows.map((f) => f.frequency),
  };
}

export function getIndicatorById(indicatorId: string): EconomiaIndicatorRecord | null {
  const db = getEconomiaDb();
  const row = db
    .prepare(`
      SELECT i.*, p.short_name AS provider_name,
             p.status AS provider_status,
             p.capabilities_json AS provider_capabilities_json,
             p.env_var_name AS provider_env_var_name,
             p.auth_requirement AS provider_auth_requirement,
             COUNT(DISTINCT s.id) AS series_count,
             COUNT(DISTINCT CASE WHEN s.observations_count > 0 THEN s.id END) AS series_with_obs_count,
             COALESCE(SUM(s.observations_count), 0) AS observations_count,
             COUNT(DISTINCT CASE WHEN e.entity_type IN ('country','territory','other_area') AND s.observations_count > 0 THEN s.entity_id END) AS countries_count,
             MIN(s.earliest_period) AS earliest_period,
             MAX(s.latest_period) AS latest_period
      FROM economia_indicators i
      JOIN economia_providers p ON p.id = i.provider_id
      LEFT JOIN economia_series s ON s.indicator_id = i.id
      LEFT JOIN economia_entities e ON e.id = s.entity_id
      WHERE i.id = ? OR i.source_indicator_id = ?
      GROUP BY i.id
      LIMIT 1
    `)
    .get(indicatorId, indicatorId) as Record<string, unknown> | undefined;

  if (!row) return null;
  const indicator = mapIndicatorRow(row);
  if (indicator.observationsCount === 0) {
    const caps = parseJson<Partial<EconomiaProviderRecord['capabilities']>>(
      row.provider_capabilities_json,
      {}
    );
    const pStatus = String(row.provider_status ?? '');
    const envVar = (row.provider_env_var_name as string | null) ?? null;
    const authReq = String(row.provider_auth_requirement ?? '');
    const needsCreds =
      Boolean(envVar) && (authReq === 'required_free_key' || authReq === 'token_or_portal');
    if (needsCreds && !areProviderEnvVarsConfigured(envVar)) {
      indicator.unavailableReason = `Provider requires free-tier credentials (${envVar}) before observations can be retrieved.`;
    } else if (pStatus === 'temporarily_unavailable') {
      indicator.unavailableReason = `${indicator.providerName ?? indicator.providerId} API is currently reporting an upstream outage.`;
    } else if (!caps.observationFetch) {
      indicator.unavailableReason =
        indicator.providerId === 'oecd'
          ? 'OECD is integrated for metadata/dataflow discovery only (SDMX observation queries return HTTP 403 without exact DSD dimension key count).'
          : `Observation retrieval is not yet enabled for ${indicator.providerName ?? indicator.providerId}.`;
    } else {
      indicator.unavailableReason = `Metadata discovered from ${indicator.providerName ?? indicator.providerId}, but observations have not yet been retrieved by the Universal campaign.`;
    }
  } else {
    indicator.unavailableReason = null;
  }
  return indicator;
}

export function getSeriesById(seriesId: string): EconomiaSeriesRecord | null {
  const db = getEconomiaDb();
  const row = db
    .prepare(`
      SELECT s.*, e.name AS entity_name, e.slug AS entity_slug, e.iso3 AS entity_iso3, p.short_name AS provider_name
      FROM economia_series s
      JOIN economia_entities e ON e.id = s.entity_id
      JOIN economia_providers p ON p.id = s.provider_id
      WHERE s.id = ?
      LIMIT 1
    `)
    .get(seriesId) as Record<string, unknown> | undefined;
  return row ? mapSeriesRow(row) : null;
}

export function getSeriesObservations(seriesId: string, limit = 200): EconomiaObservationRecord[] {
  const db = getEconomiaDb();
  const safeLimit = Math.min(Math.max(1, limit), 500);
  const rows = db
    .prepare(`
      SELECT * FROM economia_observations
      WHERE series_id = ?
      ORDER BY period_sort ASC
      LIMIT ?
    `)
    .all(seriesId, safeLimit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    seriesId: String(r.series_id),
    entityId: String(r.entity_id),
    indicatorId: String(r.indicator_id),
    providerId: String(r.provider_id),
    period: String(r.period),
    periodSort: Number(r.period_sort),
    valueNum: r.value_num === null || r.value_num === undefined ? null : Number(r.value_num),
    valueText: (r.value_text as string | null) ?? null,
    unit: (r.unit as string | null) ?? null,
    currency: (r.currency as string | null) ?? null,
    statusFlag: r.status_flag as EconomiaObservationRecord['statusFlag'],
    obsFlags: (r.obs_flags as string | null) ?? null,
    publicationDate: (r.publication_date as string | null) ?? null,
    retrievedAt: String(r.retrieved_at),
    vintageId: String(r.vintage_id ?? 'latest'),
  }));
}

export function getIndicatorSeriesList(
  indicatorId: string,
  options: { onlyCountries?: boolean; limit?: number } = {}
): EconomiaSeriesRecord[] {
  const db = getEconomiaDb();
  const limit = Math.min(Math.max(1, options.limit ?? 260), 400);
  const whereType = options.onlyCountries
    ? "AND e.entity_type IN ('country','territory','other_area')"
    : '';
  const rows = db
    .prepare(`
      SELECT s.*, e.name AS entity_name, e.slug AS entity_slug, e.iso3 AS entity_iso3, p.short_name AS provider_name
      FROM economia_series s
      JOIN economia_entities e ON e.id = s.entity_id
      JOIN economia_providers p ON p.id = s.provider_id
      WHERE s.indicator_id = ? ${whereType}
      ORDER BY CASE WHEN s.latest_value IS NULL THEN 1 ELSE 0 END, e.name ASC
      LIMIT ?
    `)
    .all(indicatorId, limit) as Array<Record<string, unknown>>;
  return rows.map(mapSeriesRow);
}

export function searchIndicators(params: {
  q?: string;
  categoryId?: string;
  providerId?: string;
  frequency?: string;
  hasDataOnly?: boolean;
  page?: number;
  pageSize?: number;
}): EconomiaSearchResponse {
  const db = getEconomiaDb();
  const rawQuery = (params.q ?? '').trim();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(Math.max(1, params.pageSize ?? 25), 60);
  const offset = (page - 1) * pageSize;

  const { normalized, coreTerms, expandedTerms } = expandSearchQuery(rawQuery);

  const where: string[] = ['i.can_public_display = 1'];
  const sqlParams: Array<string | number> = [];

  if (params.categoryId && params.categoryId !== 'all') {
    where.push('i.category_id = ?');
    sqlParams.push(params.categoryId);
  }
  if (params.providerId && params.providerId !== 'all') {
    where.push('i.provider_id = ?');
    sqlParams.push(params.providerId);
  }
  if (params.frequency && params.frequency !== 'all') {
    where.push('LOWER(i.frequency) = LOWER(?)');
    sqlParams.push(params.frequency);
  }

  let matchedFtsIds: string[] | null = null;
  if (normalized && ftsEnabled && coreTerms.length > 0) {
    const ftsTokens = [...coreTerms, ...expandedTerms.slice(0, 4)]
      .map((t) => t.replace(/["'()*^:]/g, '').trim())
      .filter((t) => t.length >= 2)
      .slice(0, 8);
    if (ftsTokens.length > 0) {
      const ftsQuery = ftsTokens.map((t) => `"${t}"*`).join(' OR ');
      try {
        const ftsRows = db
          .prepare('SELECT indicator_id FROM economia_indicators_fts WHERE economia_indicators_fts MATCH ? LIMIT 600')
          .all(ftsQuery) as Array<{ indicator_id: string }>;
        if (ftsRows.length > 0) {
          matchedFtsIds = ftsRows.map((r) => r.indicator_id);
        }
      } catch {
        matchedFtsIds = null;
      }
    }
  }

  if (normalized) {
    if (matchedFtsIds && matchedFtsIds.length > 0) {
      const placeholders = matchedFtsIds.map(() => '?').join(',');
      where.push(`i.id IN (${placeholders})`);
      sqlParams.push(...matchedFtsIds);
    } else {
      const termsToMatch = [normalized, ...expandedTerms.slice(0, 4)];
      const orClauses = termsToMatch.map(
        () => '(LOWER(i.title) LIKE ? OR LOWER(i.source_indicator_id) LIKE ? OR LOWER(COALESCE(i.description,\'\')) LIKE ? OR LOWER(i.aliases_json) LIKE ?)'
      );
      where.push(`(${orClauses.join(' OR ')})`);
      for (const term of termsToMatch) {
        const like = `%${term}%`;
        sqlParams.push(like, like, like, like);
      }
    }
  }

  const havingSql = params.hasDataOnly ? 'HAVING COUNT(DISTINCT s.id) > 0' : '';
  const whereSql = where.join(' AND ');

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM (
         SELECT i.id
         FROM economia_indicators i
         LEFT JOIN economia_series s ON s.indicator_id = i.id
         WHERE ${whereSql}
         GROUP BY i.id
         ${havingSql}
       )`
    )
    .get(...sqlParams) as { cnt: number };

  const orderSql = normalized
    ? `CASE
         WHEN LOWER(i.source_indicator_id) = ? THEN 0
         WHEN LOWER(i.title) = ? THEN 1
         WHEN LOWER(i.title) LIKE ? THEN 2
         WHEN COUNT(DISTINCT s.id) > 0 THEN 3
         ELSE 4
       END,
       COUNT(DISTINCT s.id) DESC,
       i.title ASC`
    : 'COUNT(DISTINCT s.id) DESC, i.title ASC';

  const orderParams = normalized ? [normalized, normalized, `%${normalized}%`] : [];

  const rows = db
    .prepare(`
      SELECT
        i.*,
        p.short_name AS provider_name,
        COUNT(DISTINCT s.id) AS series_count,
        COALESCE(SUM(s.observations_count), 0) AS observations_count,
        COUNT(DISTINCT CASE WHEN e.entity_type IN ('country','territory','other_area') THEN s.entity_id END) AS countries_count,
        MIN(s.earliest_period) AS earliest_period,
        MAX(s.latest_period) AS latest_period
      FROM economia_indicators i
      JOIN economia_providers p ON p.id = i.provider_id
      LEFT JOIN economia_series s ON s.indicator_id = i.id
      LEFT JOIN economia_entities e ON e.id = s.entity_id
      WHERE ${whereSql}
      GROUP BY i.id
      ${havingSql}
      ORDER BY ${orderSql}
      LIMIT ? OFFSET ?
    `)
    .all(...sqlParams, ...orderParams, pageSize, offset) as Array<Record<string, unknown>>;

  const results: EconomiaIndicatorSearchResult[] = rows.map((r) => {
    const ind = mapIndicatorRow(r);
    const titleLower = ind.title.toLowerCase();
    const matchType: EconomiaIndicatorSearchResult['matchType'] = !normalized
      ? 'title'
      : ind.sourceIndicatorId.toLowerCase() === normalized || titleLower === normalized
        ? 'exact'
        : titleLower.includes(normalized)
          ? 'title'
          : ind.sourceIndicatorId.toLowerCase().includes(normalized)
            ? 'id'
            : ind.aliases.some((a) => a.toLowerCase().includes(normalized))
              ? 'alias'
              : 'description';
    return { indicator: ind, matchType, sampleEntity: null };
  });

  // Facets across entire filtered catalogue (or all if no query)
  const provFacets = db
    .prepare(`
      SELECT p.id, p.short_name AS name, COUNT(i.id) AS cnt
      FROM economia_indicators i
      JOIN economia_providers p ON p.id = i.provider_id
      WHERE ${whereSql}
      GROUP BY p.id, p.short_name
      ORDER BY cnt DESC
    `)
    .all(...sqlParams) as Array<{ id: string; name: string; cnt: number }>;

  const catFacets = db
    .prepare(`
      SELECT i.category_id, COUNT(i.id) AS cnt
      FROM economia_indicators i
      WHERE ${whereSql}
      GROUP BY i.category_id
      ORDER BY cnt DESC
    `)
    .all(...sqlParams) as Array<{ category_id: EconomiaCategoryId; cnt: number }>;

  const freqFacets = db
    .prepare(`
      SELECT i.frequency, COUNT(i.id) AS cnt
      FROM economia_indicators i
      WHERE ${whereSql}
      GROUP BY i.frequency
      ORDER BY cnt DESC
      LIMIT 10
    `)
    .all(...sqlParams) as Array<{ frequency: string; cnt: number }>;

  return {
    query: rawQuery,
    expandedTerms,
    total: Number(totalRow?.cnt ?? 0),
    page,
    pageSize,
    results,
    facets: {
      providers: provFacets.map((f) => ({ id: f.id, name: f.name, count: Number(f.cnt) })),
      categories: catFacets.map((f) => ({
        id: f.category_id,
        label: getEconomiaCategoryMeta(f.category_id).shortLabel,
        count: Number(f.cnt),
      })),
      frequencies: freqFacets.map((f) => ({ value: f.frequency, count: Number(f.cnt) })),
    },
  };
}

export function getWorldMapSeriesData(
  indicatorId: string,
  requestedPeriod?: string | null
): {
  indicator: EconomiaIndicatorRecord | null;
  referencePeriod: string | null;
  requestedPeriod: string | null;
  availablePeriods: string[];
  mixedPeriods: boolean;
  coverageNote: string | null;
  min: number | null;
  max: number | null;
  countriesWithData: number;
  countriesTotal: number;
  data: Array<{
    entityId: string;
    slug: string;
    name: string;
    iso3: string | null;
    isoNumeric: string | null;
    flagEmoji: string | null;
    region: string | null;
    value: number | null;
    period: string | null;
    statusFlag: string | null;
  }>;
} {
  const db = getEconomiaDb();
  const indicator = getIndicatorById(indicatorId);

  const entities = db
    .prepare(
      "SELECT id, slug, name, iso3, iso_numeric, flag_emoji, region FROM economia_entities WHERE entity_type IN ('country','territory') ORDER BY name"
    )
    .all() as Array<{
      id: string;
      slug: string;
      name: string;
      iso3: string | null;
      iso_numeric: string | null;
      flag_emoji: string | null;
      region: string | null;
    }>;

  if (!indicator) {
    return {
      indicator: null,
      referencePeriod: null,
      requestedPeriod: requestedPeriod ?? null,
      availablePeriods: [],
      mixedPeriods: false,
      coverageNote: 'Indicator not available in the catalogue.',
      min: null,
      max: null,
      countriesWithData: 0,
      countriesTotal: entities.length,
      data: entities.map((e) => ({
        entityId: e.id,
        slug: e.slug,
        name: e.name,
        iso3: e.iso3,
        isoNumeric: e.iso_numeric,
        flagEmoji: e.flag_emoji,
        region: e.region,
        value: null,
        period: null,
        statusFlag: null,
      })),
    };
  }

  const periodRows = db
    .prepare(`
      SELECT o.period, o.period_sort, COUNT(DISTINCT o.entity_id) AS cnt
      FROM economia_observations o
      JOIN economia_entities e ON e.id = o.entity_id
      WHERE o.indicator_id = ?
        AND o.value_num IS NOT NULL
        AND e.entity_type IN ('country','territory')
      GROUP BY o.period, o.period_sort
      ORDER BY o.period_sort DESC
      LIMIT 40
    `)
    .all(indicator.id) as Array<{ period: string; period_sort: number; cnt: number }>;

  const availablePeriods = periodRows.map((r) => r.period);
  const cleanRequested =
    requestedPeriod && requestedPeriod.trim() && requestedPeriod.trim() !== 'latest'
      ? requestedPeriod.trim()
      : null;

  const seriesMap = new Map<
    string,
    { entity_id: string; val: number | null; per: string | null; status_flag: string | null }
  >();

  if (cleanRequested) {
    const obsRows = db
      .prepare(`
        SELECT o.entity_id, o.value_num AS val, o.period AS per, o.status_flag
        FROM economia_observations o
        WHERE o.indicator_id = ? AND o.period = ?
      `)
      .all(indicator.id, cleanRequested) as Array<{
        entity_id: string;
        val: number | null;
        per: string | null;
        status_flag: string | null;
      }>;
    for (const r of obsRows) {
      seriesMap.set(r.entity_id, r);
    }
  } else {
    const seriesRows = db
      .prepare(`
        SELECT s.entity_id, s.latest_value AS val, s.latest_period AS per,
               (SELECT o.status_flag FROM economia_observations o WHERE o.series_id = s.id AND o.period = s.latest_period LIMIT 1) AS status_flag
        FROM economia_series s
        WHERE s.indicator_id = ?
      `)
      .all(indicator.id) as Array<{
        entity_id: string;
        val: number | null;
        per: string | null;
        status_flag: string | null;
      }>;
    for (const r of seriesRows) {
      seriesMap.set(r.entity_id, r);
    }
  }

  const periodCounts = new Map<string, number>();
  let min: number | null = null;
  let max: number | null = null;
  let countriesWithData = 0;

  const data = entities.map((e) => {
    const s = seriesMap.get(e.id);
    const val = s && s.val !== null && s.val !== undefined ? Number(s.val) : null;
    const per = s?.per ?? null;
    if (val !== null && Number.isFinite(val)) {
      countriesWithData += 1;
      if (min === null || val < min) min = val;
      if (max === null || val > max) max = val;
      if (per) periodCounts.set(per, (periodCounts.get(per) ?? 0) + 1);
    }
    return {
      entityId: e.id,
      slug: e.slug,
      name: e.name,
      iso3: e.iso3,
      isoNumeric: e.iso_numeric,
      flagEmoji: e.flag_emoji,
      region: e.region,
      value: val,
      period: per,
      statusFlag: s?.status_flag ?? null,
    };
  });

  const referencePeriod =
    cleanRequested ??
    ([...periodCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null);
  const mixedPeriods = !cleanRequested && periodCounts.size > 1;
  const coverageNote =
    countriesWithData === 0
      ? cleanRequested
        ? `No recorded country observations for ${cleanRequested}. No values are interpolated or carried forward.`
        : 'No country observations are currently available for this indicator.'
      : mixedPeriods
        ? `Showing each economy's latest reported period (most commonly ${referencePeriod}). Select a specific year for exact same-period comparability.`
        : `Exact observations for ${referencePeriod}. Missing countries reflect unreported values (never treated as zero).`;

  return {
    indicator,
    referencePeriod,
    requestedPeriod: cleanRequested,
    availablePeriods,
    mixedPeriods,
    coverageNote,
    min,
    max,
    countriesWithData,
    countriesTotal: entities.length,
    data,
  };
}

export function getRankingRows(
  indicatorId: string,
  options: {
    direction?: 'desc' | 'asc';
    region?: string;
    period?: string | null;
    limit?: number;
  } = {}
): {
  indicator: EconomiaIndicatorRecord | null;
  resolvedPeriod: string | null;
  previousPeriod: string | null;
  mixedPeriods: boolean;
  periodBreakdown: Array<{ period: string; count: number }>;
  availablePeriods: string[];
  availableRegions: string[];
  entries: EconomiaLeaderEntry[];
  totalRanked: number;
  excludedAggregates: number;
} {
  const db = getEconomiaDb();
  const indicator = getIndicatorById(indicatorId);
  const availableRegions = getDistinctRegions();
  if (!indicator) {
    return {
      indicator: null,
      resolvedPeriod: null,
      previousPeriod: null,
      mixedPeriods: false,
      periodBreakdown: [],
      availablePeriods: [],
      availableRegions,
      entries: [],
      totalRanked: 0,
      excludedAggregates: 0,
    };
  }

  const excludedAggregates = Number(
    (
      db
        .prepare(`
          SELECT COUNT(DISTINCT s.entity_id) AS cnt
          FROM economia_series s
          JOIN economia_entities e ON e.id = s.entity_id
          WHERE s.indicator_id = ? AND e.entity_type IN ('regional_aggregate','economic_group','world_aggregate')
        `)
        .get(indicator.id) as { cnt: number }
    ).cnt
  );

  const availPeriodRows = db
    .prepare(`
      SELECT DISTINCT o.period, o.period_sort
      FROM economia_observations o
      JOIN economia_entities e ON e.id = o.entity_id
      WHERE o.indicator_id = ?
        AND o.value_num IS NOT NULL
        AND e.entity_type IN ('country','territory')
      ORDER BY o.period_sort DESC
      LIMIT 40
    `)
    .all(indicator.id) as Array<{ period: string; period_sort: number }>;
  const availablePeriods = availPeriodRows.map((p) => p.period);

  const dir = options.direction === 'asc' ? 'ASC' : 'DESC';
  const regionFilter = options.region && options.region !== 'all' ? options.region : null;
  const requestedPeriod = options.period && options.period !== 'latest' ? options.period : null;
  const limit = Math.min(Math.max(1, options.limit ?? 100), 250);

  let rawEntries: Array<Record<string, unknown>> = [];
  if (requestedPeriod) {
    const whereRegion = regionFilter ? 'AND e.region = ?' : '';
    const args: Array<string | number> = [indicator.id, requestedPeriod];
    if (regionFilter) args.push(regionFilter);
    rawEntries = db
      .prepare(`
        SELECT e.id AS entity_id, e.slug AS entity_slug, e.name AS entity_name, e.entity_type,
               e.iso3, e.flag_emoji, e.region, o.value_num AS value, o.period, o.unit, o.status_flag
        FROM economia_observations o
        JOIN economia_entities e ON e.id = o.entity_id
        WHERE o.indicator_id = ?
          AND o.period = ?
          AND o.value_num IS NOT NULL
          AND e.entity_type IN ('country','territory')
          ${whereRegion}
        ORDER BY o.value_num ${dir}, e.name ASC
      `)
      .all(...args) as Array<Record<string, unknown>>;
  } else {
    const whereRegion = regionFilter ? 'AND e.region = ?' : '';
    const args: Array<string | number> = [indicator.id];
    if (regionFilter) args.push(regionFilter);
    rawEntries = db
      .prepare(`
        SELECT e.id AS entity_id, e.slug AS entity_slug, e.name AS entity_name, e.entity_type,
               e.iso3, e.flag_emoji, e.region, s.latest_value AS value, s.latest_period AS period, s.unit,
               COALESCE((SELECT o.status_flag FROM economia_observations o WHERE o.series_id = s.id AND o.period = s.latest_period LIMIT 1), 'official') AS status_flag
        FROM economia_series s
        JOIN economia_entities e ON e.id = s.entity_id
        WHERE s.indicator_id = ?
          AND s.latest_value IS NOT NULL
          AND e.entity_type IN ('country','territory')
          ${whereRegion}
        ORDER BY s.latest_value ${dir}, e.name ASC
      `)
      .all(...args) as Array<Record<string, unknown>>;
  }

  const periodCounts = new Map<string, number>();
  for (const r of rawEntries) {
    const per = String(r.period ?? '');
    if (per) periodCounts.set(per, (periodCounts.get(per) ?? 0) + 1);
  }
  const periodBreakdown = [...periodCounts.entries()]
    .map(([period, count]) => ({ period, count }))
    .sort((a, b) => b.count - a.count);

  const mixedPeriods = periodBreakdown.length > 1;
  const resolvedPeriod = requestedPeriod ?? periodBreakdown[0]?.period ?? null;

  // Determine prior period for genuine rank movement when viewing an exact reference period
  let previousPeriod: string | null = null;
  const prevRankMap = new Map<string, { rank: number; value: number; period: string }>();
  if (resolvedPeriod && availablePeriods.length >= 2) {
    const idx = availablePeriods.indexOf(resolvedPeriod);
    if (idx >= 0 && idx + 1 < availablePeriods.length) {
      previousPeriod = availablePeriods[idx + 1];
      if (!mixedPeriods || requestedPeriod) {
        const whereRegion = regionFilter ? 'AND e.region = ?' : '';
        const prevArgs: Array<string | number> = [indicator.id, previousPeriod];
        if (regionFilter) prevArgs.push(regionFilter);
        const prevRows = db
          .prepare(`
            SELECT o.entity_id, o.value_num AS value, o.period
            FROM economia_observations o
            JOIN economia_entities e ON e.id = o.entity_id
            WHERE o.indicator_id = ?
              AND o.period = ?
              AND o.value_num IS NOT NULL
              AND e.entity_type IN ('country','territory')
              ${whereRegion}
            ORDER BY o.value_num ${dir}, e.name ASC
          `)
          .all(...prevArgs) as Array<{ entity_id: string; value: number; period: string }>;
        prevRows.forEach((pr, pidx) => {
          prevRankMap.set(pr.entity_id, {
            rank: pidx + 1,
            value: Number(pr.value),
            period: pr.period,
          });
        });
      }
    }
  }

  const titleLower = indicator.title.toLowerCase();
  const titleImpliesPercent =
    titleLower.includes('(%)') ||
    titleLower.includes('(% of') ||
    titleLower.includes('annual %') ||
    titleLower.includes('percent');

  const entries: EconomiaLeaderEntry[] = rawEntries.slice(0, limit).map((r, idx) => {
    const entityId = String(r.entity_id);
    const rank = idx + 1;
    const prev = prevRankMap.get(entityId);
    const rawUnit = (r.unit as string | null) ?? indicator.unit;
    const unitIsQualifier =
      !rawUnit || /^(modeled|modelled|estimate)/i.test(rawUnit.trim());
    const resolvedUnit = unitIsQualifier && titleImpliesPercent ? '%' : rawUnit;
    return {
      rank,
      entityId,
      entitySlug: String(r.entity_slug),
      entityName: String(r.entity_name),
      iso3: (r.iso3 as string | null) ?? null,
      flagEmoji: (r.flag_emoji as string | null) ?? null,
      region: (r.region as string | null) ?? null,
      value: Number(r.value),
      period: String(r.period),
      unit: resolvedUnit,
      statusFlag: String(r.status_flag ?? 'official'),
      previousRank: prev ? prev.rank : null,
      rankChange: prev ? prev.rank - rank : null,
      previousValue: prev ? prev.value : null,
      previousPeriod: prev ? prev.period : null,
      entityType: (r.entity_type as EconomiaEntityType) ?? 'country',
    };
  });

  return {
    indicator,
    resolvedPeriod,
    previousPeriod,
    mixedPeriods,
    periodBreakdown,
    availablePeriods,
    availableRegions,
    entries,
    totalRanked: rawEntries.length,
    excludedAggregates,
  };
}

export function getRelatedIndicators(indicatorId: string, limit = 6): EconomiaIndicatorRecord[] {
  const db = getEconomiaDb();
  const base = db
    .prepare('SELECT id, category_id, provider_id FROM economia_indicators WHERE id = ? OR source_indicator_id = ? LIMIT 1')
    .get(indicatorId, indicatorId) as { id: string; category_id: string; provider_id: string } | undefined;
  if (!base) return [];

  const rows = db
    .prepare(`
      SELECT
        i.*,
        p.short_name AS provider_name,
        COUNT(DISTINCT s.id) AS series_count,
        COUNT(DISTINCT CASE WHEN s.observations_count > 0 THEN s.id END) AS series_with_obs_count,
        COALESCE(SUM(s.observations_count), 0) AS observations_count,
        COUNT(DISTINCT CASE WHEN e.entity_type IN ('country','territory','other_area') AND s.observations_count > 0 THEN s.entity_id END) AS countries_count,
        MIN(s.earliest_period) AS earliest_period,
        MAX(s.latest_period) AS latest_period
      FROM economia_indicators i
      JOIN economia_providers p ON p.id = i.provider_id
      LEFT JOIN economia_series s ON s.indicator_id = i.id
      LEFT JOIN economia_entities e ON e.id = s.entity_id
      WHERE i.category_id = ?
        AND i.id != ?
        AND i.can_public_display = 1
      GROUP BY i.id
      ORDER BY
        CASE WHEN COALESCE(SUM(s.observations_count), 0) > 0 THEN 0 ELSE 1 END,
        COUNT(DISTINCT s.id) DESC,
        CASE WHEN i.provider_id = ? THEN 0 ELSE 1 END,
        i.title ASC
      LIMIT ?
    `)
    .all(base.category_id, base.id, base.provider_id, Math.min(Math.max(1, limit), 12)) as Array<Record<string, unknown>>;

  return rows.map((r) => mapIndicatorRow(r));
}

export function listDevelopments(
  limit = 40,
  filters?: {
    kind?: string;
    categoryId?: string;
    countrySlug?: string;
    fromDate?: string;
    toDate?: string;
    excludeInternalSync?: boolean;
  }
): EconomiaDevelopmentItem[] {
  const db = getEconomiaDb();
  const safeLimit = Math.min(Math.max(1, limit), 100);
  const where: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.kind && filters.kind !== 'all') {
    where.push('d.kind = ?');
    params.push(filters.kind);
  }
  if (filters?.categoryId && filters.categoryId !== 'all') {
    where.push('d.category_id = ?');
    params.push(filters.categoryId);
  }
  if (filters?.countrySlug && filters.countrySlug !== 'all') {
    where.push('LOWER(COALESCE(d.entity_slug, \'\')) = LOWER(?)');
    params.push(filters.countrySlug);
  }
  if (filters?.fromDate) {
    where.push('d.event_date >= ?');
    params.push(filters.fromDate);
  }
  if (filters?.toDate) {
    where.push('d.event_date <= ?');
    params.push(filters.toDate);
  }
  if (filters?.excludeInternalSync) {
    where.push("d.id NOT LIKE 'dev:discovery:%'");
    where.push("d.id NOT LIKE 'dev:ingest:%'");
    where.push("d.id NOT LIKE 'dev:campaign:%'");
    where.push("LOWER(d.title) NOT LIKE '%catalogue synchronized%'");
    where.push("LOWER(d.title) NOT LIKE '%macro series updated%'");
    where.push("LOWER(d.title) NOT LIKE '%metadata records%'");
    where.push("LOWER(d.title) NOT LIKE '%stopped_by_memory_limit%'");
    where.push("LOWER(d.title) NOT LIKE '%stopped_by_storage_limit%'");
    where.push("LOWER(d.title) NOT LIKE '%master core campaign%'");
    where.push("LOWER(d.title) NOT LIKE '%master extended campaign%'");
    where.push("LOWER(d.title) NOT LIKE '%master universal campaign%'");
    where.push("LOWER(d.summary) NOT LIKE '%stopped_by_memory_limit%'");
    where.push("LOWER(d.summary) NOT LIKE '%stopped_by_storage_limit%'");
    where.push("LOWER(d.summary) NOT LIKE '%metadata records%'");
  }

  const sql = `
    SELECT d.*, p.short_name AS provider_name
    FROM economia_developments d
    LEFT JOIN economia_providers p ON p.id = d.provider_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY d.event_date DESC
    LIMIT ?
  `;
  params.push(safeLimit);

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    providerId: String(r.provider_id),
    providerName: String(r.provider_name ?? r.provider_id),
    kind: r.kind as EconomiaDevelopmentItem['kind'],
    title: String(r.title),
    summary: String(r.summary),
    categoryId: (r.category_id as EconomiaCategoryId | null) ?? null,
    referencePeriod: (r.reference_period as string | null) ?? null,
    eventDate: String(r.event_date),
    sourceUrl: (r.source_url as string | null) ?? null,
    entitySlug: (r.entity_slug as string | null) ?? null,
  }));
}

export function getEntitySeriesForIndicator(
  indicatorId: string,
  entityId: string
): { series: EconomiaSeriesRecord; observations: EconomiaObservationRecord[] } | null {
  const db = getEconomiaDb();
  const row = db
    .prepare(`
      SELECT s.*, e.name AS entity_name, e.slug AS entity_slug, e.iso3 AS entity_iso3, p.short_name AS provider_name
      FROM economia_series s
      JOIN economia_entities e ON e.id = s.entity_id
      JOIN economia_providers p ON p.id = s.provider_id
      WHERE s.indicator_id = ? AND s.entity_id = ?
      ORDER BY s.observations_count DESC
      LIMIT 1
    `)
    .get(indicatorId, entityId) as Record<string, unknown> | undefined;

  if (!row) return null;
  const series = mapSeriesRow(row);
  const observations = getSeriesObservations(series.id, 300);
  return { series, observations };
}

export function getCountryHeadlineMetrics(
  entityId: string,
  indicatorIds: string[],
  options: { includeHistory?: boolean; historyLimit?: number } = {}
) {
  const db = getEconomiaDb();
  if (!indicatorIds.length) return [];
  const placeholders = indicatorIds.map(() => '?').join(',');
  const rows = db
    .prepare(`
      SELECT
        i.id AS indicator_id,
        i.source_indicator_id,
        i.provider_id,
        p.short_name AS provider_name,
        i.title,
        i.unit,
        i.frequency,
        i.source_url,
        i.attribution_text,
        i.can_export,
        s.id AS series_id,
        s.latest_value,
        s.latest_period,
        s.last_retrieved_at,
        COALESCE((SELECT o.status_flag FROM economia_observations o WHERE o.series_id = s.id AND o.period = s.latest_period LIMIT 1), 'missing') AS status_flag
      FROM economia_indicators i
      JOIN economia_providers p ON p.id = i.provider_id
      LEFT JOIN economia_series s ON s.indicator_id = i.id AND s.entity_id = ?
      WHERE i.id IN (${placeholders})
    `)
    .all(entityId, ...indicatorIds) as Array<Record<string, unknown>>;

  const orderMap = new Map(indicatorIds.map((id, idx) => [id, idx]));
  rows.sort((a, b) => (orderMap.get(String(a.indicator_id)) ?? 99) - (orderMap.get(String(b.indicator_id)) ?? 99));

  const historyLimit = Math.min(Math.max(2, options.historyLimit ?? 12), 25);
  const historyStmt = options.includeHistory
    ? db.prepare(`
        SELECT period, value_num
        FROM (
          SELECT period, period_sort, value_num
          FROM economia_observations
          WHERE series_id = ? AND value_num IS NOT NULL
          ORDER BY period_sort DESC
          LIMIT ?
        )
        ORDER BY period_sort ASC
      `)
    : null;

  return rows.map((r) => {
    const val = r.latest_value === null || r.latest_value === undefined ? null : Number(r.latest_value);
    let history: Array<{ period: string; value: number }> | undefined;
    let previousValue: number | null = null;
    let previousPeriod: string | null = null;
    let changeAbs: number | null = null;
    let changePct: number | null = null;

    if (historyStmt && r.series_id) {
      const hRows = historyStmt.all(String(r.series_id), historyLimit) as Array<{
        period: string;
        value_num: number;
      }>;
      if (hRows.length > 0) {
        history = hRows.map((h) => ({ period: String(h.period), value: Number(h.value_num) }));
        if (hRows.length >= 2) {
          const prev = hRows[hRows.length - 2];
          const curr = hRows[hRows.length - 1];
          previousValue = Number(prev.value_num);
          previousPeriod = String(prev.period);
          changeAbs = Number(curr.value_num) - previousValue;
          if (Math.abs(previousValue) > 1e-9) {
            changePct = ((Number(curr.value_num) - previousValue) / Math.abs(previousValue)) * 100;
          }
        }
      }
    }

    return {
      indicatorId: String(r.indicator_id),
      sourceIndicatorId: String(r.source_indicator_id),
      providerId: String(r.provider_id),
      providerName: String(r.provider_name),
      label: String(r.title),
      value: val,
      unit: (r.unit as string | null) ?? null,
      period: (r.latest_period as string | null) ?? null,
      frequency: String(r.frequency ?? 'Annual'),
      statusFlag: String(r.status_flag ?? 'missing') as
        | 'official'
        | 'estimate'
        | 'projection'
        | 'provisional'
        | 'missing',
      retrievedAt: (r.last_retrieved_at as string | null) ?? null,
      sourceUrl: (r.source_url as string | null) ?? null,
      attributionText: String(r.attribution_text),
      canExport: Number(r.can_export) === 1,
      ...(options.includeHistory
        ? { history, previousValue, previousPeriod, changeAbs, changePct }
        : {}),
    };
  });
}

export function getEconomicInsightsFromStore() {
  const db = getEconomiaDb();
  const insights: Array<{
    id: string;
    title: string;
    summary: string;
    metricLabel: string;
    indicatorId: string;
    entitySlug: string | null;
    entityName: string;
    flagEmoji: string | null;
    value: number;
    unit: string | null;
    period: string;
    comparisonPeriod?: string | null;
    comparisonValue?: number | null;
    changeLabel?: string | null;
    providerName: string;
    category: 'growth' | 'scale' | 'inflation' | 'labor' | 'shift';
  }> = [];

  const getExtreme = (
    indicatorId: string,
    order: 'DESC' | 'ASC',
    id: string,
    title: string,
    metricLabel: string,
    category: 'growth' | 'scale' | 'inflation' | 'labor'
  ) => {
    const row = db
      .prepare(`
        SELECT e.slug, e.name, e.flag_emoji, s.latest_value AS val, s.latest_period AS per,
               COALESCE(s.unit, i.unit) AS unit, p.short_name AS provider_name
        FROM economia_series s
        JOIN economia_entities e ON e.id = s.entity_id
        JOIN economia_indicators i ON i.id = s.indicator_id
        JOIN economia_providers p ON p.id = s.provider_id
        WHERE s.indicator_id = ?
          AND s.latest_value IS NOT NULL
          AND e.entity_type IN ('country','territory')
        ORDER BY s.latest_value ${order}
        LIMIT 1
      `)
      .get(indicatorId) as Record<string, unknown> | undefined;
    if (!row) return;
    insights.push({
      id,
      title,
      summary: `${String(row.name)} recorded ${metricLabel.toLowerCase()} in ${String(row.per)} among economies with persisted observations.`,
      metricLabel,
      indicatorId,
      entitySlug: String(row.slug),
      entityName: String(row.name),
      flagEmoji: (row.flag_emoji as string | null) ?? null,
      value: Number(row.val),
      unit: (row.unit as string | null) ?? null,
      period: String(row.per),
      providerName: String(row.provider_name),
      category,
    });
  };

  getExtreme(
    'world_bank:NY.GDP.MKTP.KD.ZG',
    'DESC',
    'fastest-gdp-growth',
    'Fastest Real GDP Expansion',
    'Annual GDP growth',
    'growth'
  );
  getExtreme(
    'world_bank:NY.GDP.MKTP.CD',
    'DESC',
    'largest-gdp-economy',
    'Largest Economy by Nominal GDP',
    'GDP (current US$)',
    'scale'
  );
  getExtreme(
    'world_bank:FP.CPI.TOTL.ZG',
    'ASC',
    'lowest-cpi-inflation',
    'Lowest Reported CPI Inflation',
    'Annual CPI inflation',
    'inflation'
  );
  getExtreme(
    'world_bank:SL.UEM.TOTL.ZS',
    'ASC',
    'lowest-unemployment',
    'Lowest Reported Unemployment',
    'Unemployment rate',
    'labor'
  );

  // Biggest observed inflation deceleration/shift across consecutive years (strictly factual delta)
  const shiftRows = db
    .prepare(`
      SELECT e.slug, e.name, e.flag_emoji, p.short_name AS provider_name,
             COALESCE(s.unit, i.unit) AS unit,
             o1.period AS curr_per, o1.value_num AS curr_val,
             o2.period AS prev_per, o2.value_num AS prev_val,
             (o1.value_num - o2.value_num) AS delta
      FROM economia_series s
      JOIN economia_entities e ON e.id = s.entity_id
      JOIN economia_indicators i ON i.id = s.indicator_id
      JOIN economia_providers p ON p.id = s.provider_id
      JOIN economia_observations o1 ON o1.series_id = s.id AND o1.period = s.latest_period AND o1.value_num IS NOT NULL
      JOIN economia_observations o2 ON o2.series_id = s.id AND o2.value_num IS NOT NULL
        AND o2.period_sort = (
          SELECT MAX(ox.period_sort)
          FROM economia_observations ox
          WHERE ox.series_id = s.id AND ox.value_num IS NOT NULL AND ox.period_sort < o1.period_sort
        )
      WHERE s.indicator_id = 'world_bank:FP.CPI.TOTL.ZG'
        AND e.entity_type IN ('country','territory')
      ORDER BY delta ASC
      LIMIT 1
    `)
    .all() as Array<Record<string, unknown>>;
  if (shiftRows[0]) {
    const r = shiftRows[0];
    const delta = Number(r.delta);
    if (Number.isFinite(delta) && delta < 0) {
      insights.push({
        id: 'largest-inflation-shift',
        title: 'Largest Inflation Moderation',
        summary: `Reported CPI inflation shifted from ${Number(r.prev_val).toFixed(1)}% (${String(r.prev_per)}) to ${Number(r.curr_val).toFixed(1)}% (${String(r.curr_per)}).`,
        metricLabel: 'CPI change (YoY pp)',
        indicatorId: 'world_bank:FP.CPI.TOTL.ZG',
        entitySlug: String(r.slug),
        entityName: String(r.name),
        flagEmoji: (r.flag_emoji as string | null) ?? null,
        value: Number(r.curr_val),
        unit: (r.unit as string | null) ?? '%',
        period: String(r.curr_per),
        comparisonPeriod: String(r.prev_per),
        comparisonValue: Number(r.prev_val),
        changeLabel: `${delta.toFixed(1)} pp vs ${String(r.prev_per)}`,
        providerName: String(r.provider_name),
        category: 'shift',
      });
    }
  }

  return insights;
}

export function getEntitiesByTypeCount(typeCheck: EconomiaEntityType): boolean {
  return isSovereignOrTerritoryType(typeCheck);
}

// ---------------------------------------------------------------------------
// Master Campaign Lock, Lifecycle & Task Persistence
// ---------------------------------------------------------------------------

const MASTER_LOCK_NAME = 'master_campaign';
const DEFAULT_LOCK_TTL_MS = 5 * 60_000;

export function getActiveCampaignLock(): {
  active: boolean;
  campaignId: string | null;
  ownerId: string | null;
  pid: number | null;
  heartbeatAt: string | null;
  expiresAt: string | null;
} {
  const db = getEconomiaDb();
  const row = db
    .prepare('SELECT * FROM economia_campaign_lock WHERE lock_name = ?')
    .get(MASTER_LOCK_NAME) as Record<string, unknown> | undefined;
  if (!row) {
    return { active: false, campaignId: null, ownerId: null, pid: null, heartbeatAt: null, expiresAt: null };
  }
  const expiresAt = String(row.expires_at);
  const active = Date.parse(expiresAt) > Date.now();
  return {
    active,
    campaignId: active ? String(row.campaign_id) : null,
    ownerId: active ? String(row.owner_id) : null,
    pid: active ? Number(row.pid) : null,
    heartbeatAt: active ? String(row.heartbeat_at) : null,
    expiresAt: active ? expiresAt : null,
  };
}

export function acquireCampaignLock(
  ownerId: string,
  campaignId: string,
  ttlMs = DEFAULT_LOCK_TTL_MS
): { acquired: boolean; holder?: { ownerId: string; campaignId: string; pid: number; expiresAt: string } } {
  const db = getEconomiaDb();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ttlMs).toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const existing = db
      .prepare('SELECT * FROM economia_campaign_lock WHERE lock_name = ?')
      .get(MASTER_LOCK_NAME) as Record<string, unknown> | undefined;

    if (existing) {
      const existingExp = Date.parse(String(existing.expires_at));
      if (existingExp > nowMs && String(existing.owner_id) !== ownerId) {
        db.exec('COMMIT;');
        return {
          acquired: false,
          holder: {
            ownerId: String(existing.owner_id),
            campaignId: String(existing.campaign_id),
            pid: Number(existing.pid),
            expiresAt: String(existing.expires_at),
          },
        };
      }
    }

    db.prepare(`
      INSERT INTO economia_campaign_lock (lock_name, owner_id, campaign_id, pid, acquired_at, heartbeat_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(lock_name) DO UPDATE SET
        owner_id = excluded.owner_id,
        campaign_id = excluded.campaign_id,
        pid = excluded.pid,
        acquired_at = excluded.acquired_at,
        heartbeat_at = excluded.heartbeat_at,
        expires_at = excluded.expires_at
    `).run(MASTER_LOCK_NAME, ownerId, campaignId, process.pid, nowIso, nowIso, expiresIso);

    db.exec('COMMIT;');
    return { acquired: true };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch {}
    throw err;
  }
}

export function renewCampaignLock(ownerId: string, ttlMs = DEFAULT_LOCK_TTL_MS): boolean {
  const db = getEconomiaDb();
  const nowMs = Date.now();
  const res = db
    .prepare(
      'UPDATE economia_campaign_lock SET heartbeat_at = ?, expires_at = ? WHERE lock_name = ? AND owner_id = ?'
    )
    .run(new Date(nowMs).toISOString(), new Date(nowMs + ttlMs).toISOString(), MASTER_LOCK_NAME, ownerId);
  return Number(res.changes ?? 0) > 0;
}

export function releaseCampaignLock(ownerId: string): void {
  const db = getEconomiaDb();
  db.prepare('DELETE FROM economia_campaign_lock WHERE lock_name = ? AND owner_id = ?').run(
    MASTER_LOCK_NAME,
    ownerId
  );
}

function mapCampaignRow(r: Record<string, unknown>): EconomiaCampaignRecord {
  return {
    id: String(r.id),
    profile: String(r.profile) as EconomiaCampaignProfile,
    phase: (r.phase as EconomiaCampaignPhase | null) ?? null,
    status: String(r.status) as EconomiaCampaignStatus,
    startedAt: String(r.started_at),
    updatedAt: String(r.updated_at),
    completedAt: (r.completed_at as string | null) ?? null,
    currentProviderId: (r.current_provider_id as string | null) ?? null,
    currentCategoryId: (r.current_category_id as string | null) ?? null,
    currentIndicatorCode: (r.current_indicator_code as string | null) ?? null,
    currentCountry: (r.current_country as string | null) ?? null,
    currentPeriod: (r.current_period as string | null) ?? null,
    totalTasks: Number(r.total_tasks ?? 0),
    completedTasks: Number(r.completed_tasks ?? 0),
    failedTasks: Number(r.failed_tasks ?? 0),
    skippedTasks: Number(r.skipped_tasks ?? 0),
    recordsReceived: Number(r.records_received ?? 0),
    recordsInserted: Number(r.records_inserted ?? 0),
    recordsUpdated: Number(r.records_updated ?? 0),
    recordsRejected: Number(r.records_rejected ?? 0),
    missingOrNull: Number(r.missing_or_null ?? 0),
    bytesAdded: Number(r.bytes_added ?? 0),
    lastSuccessAt: (r.last_success_at as string | null) ?? null,
    errorDetails: (r.error_details as string | null) ?? null,
    stopReason: (r.stop_reason as string | null) ?? null,
    options: parseJson<Record<string, unknown>>(r.options_json, {}),
  };
}

function mapCampaignTaskRow(r: Record<string, unknown>): EconomiaCampaignTaskRecord {
  return {
    id: String(r.id),
    campaignId: String(r.campaign_id),
    seq: Number(r.seq ?? 0),
    priorityScore: Number(r.priority_score ?? 0),
    providerId: String(r.provider_id),
    taskType: String(r.task_type) as EconomiaCampaignTaskRecord['taskType'],
    categoryId: (r.category_id as string | null) ?? null,
    indicatorCode: (r.indicator_code as string | null) ?? null,
    entityFilter: parseJson<string[] | null>(r.entity_filter_json, null),
    startYear: r.start_year === null || r.start_year === undefined ? null : Number(r.start_year),
    endYear: r.end_year === null || r.end_year === undefined ? null : Number(r.end_year),
    status: String(r.status) as EconomiaCampaignTaskStatus,
    attempts: Number(r.attempts ?? 0),
    maxAttempts: Number(r.max_attempts ?? 2),
    recordsReceived: Number(r.records_received ?? 0),
    recordsInserted: Number(r.records_inserted ?? 0),
    recordsUpdated: Number(r.records_updated ?? 0),
    recordsRejected: Number(r.records_rejected ?? 0),
    missingOrNull: Number(r.missing_or_null ?? 0),
    bytesAdded: Number(r.bytes_added ?? 0),
    startedAt: (r.started_at as string | null) ?? null,
    completedAt: (r.completed_at as string | null) ?? null,
    errorDetails: (r.error_details as string | null) ?? null,
  };
}

export function createCampaignRecord(input: {
  id: string;
  profile: EconomiaCampaignProfile;
  phase?: EconomiaCampaignPhase | null;
  totalTasks: number;
  options: Record<string, unknown>;
}): EconomiaCampaignRecord {
  const db = getEconomiaDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO economia_campaigns (
      id, profile, phase, status, started_at, updated_at, total_tasks, options_json
    ) VALUES (?, ?, ?, 'running', ?, ?, ?, ?)
  `).run(input.id, input.profile, input.phase ?? null, now, now, input.totalTasks, JSON.stringify(input.options));
  return getCampaignById(input.id)!;
}

export function updateCampaignRecord(
  id: string,
  patch: Partial<{
    phase: EconomiaCampaignPhase | null;
    status: EconomiaCampaignStatus;
    completedAt: string | null;
    currentProviderId: string | null;
    currentCategoryId: string | null;
    currentIndicatorCode: string | null;
    currentCountry: string | null;
    currentPeriod: string | null;
    totalTasks: number;
    completedTasks: number;
    failedTasks: number;
    skippedTasks: number;
    recordsReceived: number;
    recordsInserted: number;
    recordsUpdated: number;
    recordsRejected: number;
    missingOrNull: number;
    bytesAdded: number;
    lastSuccessAt: string | null;
    errorDetails: string | null;
    stopReason: string | null;
    rejectionsJson: string;
  }>
): void {
  const db = getEconomiaDb();
  const sets: string[] = ['updated_at = ?'];
  const vals: Array<string | number | null> = [new Date().toISOString()];

  const map: Array<[keyof typeof patch, string]> = [
    ['phase', 'phase'],
    ['status', 'status'],
    ['completedAt', 'completed_at'],
    ['currentProviderId', 'current_provider_id'],
    ['currentCategoryId', 'current_category_id'],
    ['currentIndicatorCode', 'current_indicator_code'],
    ['currentCountry', 'current_country'],
    ['currentPeriod', 'current_period'],
    ['totalTasks', 'total_tasks'],
    ['completedTasks', 'completed_tasks'],
    ['failedTasks', 'failed_tasks'],
    ['skippedTasks', 'skipped_tasks'],
    ['recordsReceived', 'records_received'],
    ['recordsInserted', 'records_inserted'],
    ['recordsUpdated', 'records_updated'],
    ['recordsRejected', 'records_rejected'],
    ['missingOrNull', 'missing_or_null'],
    ['bytesAdded', 'bytes_added'],
    ['lastSuccessAt', 'last_success_at'],
    ['errorDetails', 'error_details'],
    ['stopReason', 'stop_reason'],
    ['rejectionsJson', 'rejections_json'],
  ];

  for (const [key, col] of map) {
    if (key in patch) {
      sets.push(`${col} = ?`);
      vals.push((patch[key] ?? null) as string | number | null);
    }
  }

  vals.push(id);
  db.prepare(`UPDATE economia_campaigns SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
}

export function getCampaignById(id: string): EconomiaCampaignRecord | null {
  const db = getEconomiaDb();
  const row = db.prepare('SELECT * FROM economia_campaigns WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapCampaignRow(row) : null;
}

export function getLatestCampaign(): EconomiaCampaignRecord | null {
  const db = getEconomiaDb();
  const row = db
    .prepare('SELECT * FROM economia_campaigns ORDER BY started_at DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;
  return row ? mapCampaignRow(row) : null;
}

export function getLatestResumableCampaign(): EconomiaCampaignRecord | null {
  const db = getEconomiaDb();
  const row = db
    .prepare(
      "SELECT * FROM economia_campaigns WHERE status IN ('paused', 'partial', 'running', 'queued', 'failed', 'stopped_by_storage_limit', 'stopped_by_memory_limit') ORDER BY updated_at DESC LIMIT 1"
    )
    .get() as Record<string, unknown> | undefined;
  return row ? mapCampaignRow(row) : null;
}

/**
 * Returns ONLY an explicitly started campaign left in 'running' state after a process restart/crash.
 * Never auto-resumes paused, cancelled, completed, failed, or limit-stopped campaigns.
 */
export function getLatestInterruptedRunningCampaign(): EconomiaCampaignRecord | null {
  const db = getEconomiaDb();
  const row = db
    .prepare(
      "SELECT * FROM economia_campaigns WHERE status = 'running' ORDER BY updated_at DESC LIMIT 1"
    )
    .get() as Record<string, unknown> | undefined;
  return row ? mapCampaignRow(row) : null;
}

/**
 * Resets retryable failed tasks (excludes permanent HTTP 400/401/403/404 and missing-mapping errors)
 * back to 'queued' so the campaign can safely retry transient failures.
 */
export function retryEligibleTasksForCampaign(campaignId: string): {
  resetCount: number;
  permanentSkippedCount: number;
} {
  const db = getEconomiaDb();
  const rows = db
    .prepare("SELECT id, error_details FROM economia_campaign_tasks WHERE campaign_id = ? AND status = 'failed'")
    .all(campaignId) as Array<{ id: string; error_details: string | null }>;

  let resetCount = 0;
  let permanentSkippedCount = 0;
  const resetStmt = db.prepare(
    "UPDATE economia_campaign_tasks SET status = 'queued', attempts = 0, completed_at = NULL, error_details = NULL WHERE id = ?"
  );

  for (const r of rows) {
    const err = String(r.error_details ?? '').toLowerCase();
    const isPermanent =
      err.includes('permanent request error') ||
      err.includes('permanent auth/access error') ||
      err.includes('http 400') ||
      err.includes('http 401') ||
      err.includes('http 403') ||
      err.includes('http 404') ||
      err.includes('missingindicatormapping');
    if (isPermanent) {
      permanentSkippedCount += 1;
    } else {
      resetStmt.run(r.id);
      resetCount += 1;
    }
  }
  return { resetCount, permanentSkippedCount };
}

export function listCampaigns(limit = 15): EconomiaCampaignRecord[] {
  const db = getEconomiaDb();
  const rows = db
    .prepare('SELECT * FROM economia_campaigns ORDER BY started_at DESC LIMIT ?')
    .all(Math.min(Math.max(1, limit), 50)) as Array<Record<string, unknown>>;
  return rows.map(mapCampaignRow);
}

export function insertCampaignTasks(
  campaignId: string,
  tasks: Array<{
    seq: number;
    priorityScore: number;
    providerId: string;
    taskType: 'health' | 'discovery' | 'observations';
    categoryId: string | null;
    indicatorCode: string | null;
    entityFilter: string[] | null;
    startYear: number | null;
    endYear: number | null;
    maxAttempts?: number;
  }>
): void {
  if (!tasks.length) return;
  const db = getEconomiaDb();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO economia_campaign_tasks (
      id, campaign_id, seq, priority_score, provider_id, task_type,
      category_id, indicator_code, entity_filter_json, start_year, end_year,
      status, max_attempts
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)
  `);
  db.exec('BEGIN;');
  try {
    for (const t of tasks) {
      const id = `${campaignId}:${String(t.seq).padStart(4, '0')}:${t.providerId}:${t.taskType}:${t.indicatorCode ?? 'all'}`;
      stmt.run(
        id,
        campaignId,
        t.seq,
        t.priorityScore,
        t.providerId,
        t.taskType,
        t.categoryId,
        t.indicatorCode ?? '__all__',
        t.entityFilter ? JSON.stringify(t.entityFilter) : null,
        t.startYear,
        t.endYear,
        t.maxAttempts ?? 2
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch {}
    throw err;
  }
}

export function getCampaignTasks(campaignId: string): EconomiaCampaignTaskRecord[] {
  const db = getEconomiaDb();
  const rows = db
    .prepare('SELECT * FROM economia_campaign_tasks WHERE campaign_id = ? ORDER BY seq ASC')
    .all(campaignId) as Array<Record<string, unknown>>;
  return rows.map(mapCampaignTaskRow);
}

export function updateCampaignTask(
  taskId: string,
  patch: Partial<{
    status: EconomiaCampaignTaskStatus;
    attempts: number;
    recordsReceived: number;
    recordsInserted: number;
    recordsUpdated: number;
    recordsRejected: number;
    missingOrNull: number;
    bytesAdded: number;
    startedAt: string | null;
    completedAt: string | null;
    errorDetails: string | null;
    checkpointJson: string | null;
  }>
): void {
  const db = getEconomiaDb();
  const sets: string[] = [];
  const vals: Array<string | number | null> = [];
  const map: Array<[keyof typeof patch, string]> = [
    ['status', 'status'],
    ['attempts', 'attempts'],
    ['recordsReceived', 'records_received'],
    ['recordsInserted', 'records_inserted'],
    ['recordsUpdated', 'records_updated'],
    ['recordsRejected', 'records_rejected'],
    ['missingOrNull', 'missing_or_null'],
    ['bytesAdded', 'bytes_added'],
    ['startedAt', 'started_at'],
    ['completedAt', 'completed_at'],
    ['errorDetails', 'error_details'],
    ['checkpointJson', 'checkpoint_json'],
  ];
  for (const [key, col] of map) {
    if (key in patch) {
      sets.push(`${col} = ?`);
      vals.push((patch[key] ?? null) as string | number | null);
    }
  }
  if (!sets.length) return;
  vals.push(taskId);
  db.prepare(`UPDATE economia_campaign_tasks SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
}

export function getCampaignCoverageSnapshot(): {
  countriesWithMetadata: number;
  countriesWithObservations: number;
  territoriesCount: number;
  aggregatesCount: number;
  datasetsCount: number;
  indicatorsCount: number;
  indicatorsWithObservations: number;
  seriesCount: number;
  observationsCount: number;
  historicalPeriodsCount: number;
  earliestPeriod: string | null;
  latestPeriod: string | null;
} {
  const totals = getGlobalTotals();
  const db = getEconomiaDb();
  const periodRow = db
    .prepare(
      'SELECT COUNT(DISTINCT period) AS cnt, MIN(period) AS min_p, MAX(period) AS max_p FROM economia_observations'
    )
    .get() as { cnt: number; min_p: string | null; max_p: string | null };
  return {
    countriesWithMetadata: totals.countriesCount,
    countriesWithObservations: totals.countriesWithDataCount,
    territoriesCount: totals.territoriesCount,
    aggregatesCount: totals.aggregatesCount,
    datasetsCount: totals.datasetsCount,
    indicatorsCount: totals.indicatorsCount,
    indicatorsWithObservations: totals.indicatorsWithObservationsCount,
    seriesCount: totals.seriesCount,
    observationsCount: totals.observationsCount,
    historicalPeriodsCount: Number(periodRow?.cnt ?? 0),
    earliestPeriod: periodRow?.min_p ?? null,
    latestPeriod: periodRow?.max_p ?? null,
  };
}

export function getPopulatedIndicatorIdsSet(): Set<string> {
  const db = getEconomiaDb();
  const rows = db
    .prepare('SELECT DISTINCT indicator_id FROM economia_observations')
    .all() as Array<{ indicator_id: string }>;
  return new Set(rows.map((r) => String(r.indicator_id)));
}

export interface CatalogIndicatorCandidate {
  id: string;
  providerId: string;
  datasetId: string | null;
  sourceIndicatorId: string;
  title: string;
  categoryId: EconomiaCategoryId;
  frequency: string;
  unit: string | null;
  description: string | null;
  isPopulated: boolean;
  seriesCount: number;
  observationsCount: number;
  lastRetrievedAt: string | null;
}

/**
 * Dynamic catalogue reader for the Universal Discovery & Ingestion Planner.
 * Queries ALL persisted metadata indicators from eligible providers without relying
 * on any hardcoded indicator list.
 */
export function getCatalogIndicatorsForUniversalPlanning(options: {
  providerIds?: string[];
  limit?: number;
  unpopulatedOnly?: boolean;
  excludeKeys?: Set<string>;
} = {}): CatalogIndicatorCandidate[] {
  const db = getEconomiaDb();
  const where: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (options.providerIds && options.providerIds.length > 0) {
    const placeholders = options.providerIds.map(() => '?').join(',');
    where.push(`i.provider_id IN (${placeholders})`);
    params.push(...options.providerIds);
  }

  if (options.unpopulatedOnly) {
    where.push('COALESCE(s.obs_cnt, 0) = 0');
  }

  const desiredLimit = Math.min(Math.max(1, options.limit ?? 1500), 10_000);
  const excludeCount = options.excludeKeys?.size ?? 0;
  // Query enough rows to still return desiredLimit unseen candidates after JS-side exclusion
  const sqlLimit = Math.min(desiredLimit + excludeCount + 50, 50_000);

  const rows = db
    .prepare(`
      SELECT
        i.id,
        i.provider_id,
        i.dataset_id,
        i.source_indicator_id,
        i.title,
        i.category_id,
        i.frequency,
        i.unit,
        i.description,
        i.last_retrieved_at,
        COALESCE(s.series_cnt, 0) AS series_cnt,
        COALESCE(s.obs_cnt, 0) AS obs_cnt
      FROM economia_indicators i
      LEFT JOIN (
        SELECT indicator_id, COUNT(*) AS series_cnt, SUM(observations_count) AS obs_cnt
        FROM economia_series
        GROUP BY indicator_id
      ) s ON s.indicator_id = i.id
      WHERE ${where.join(' AND ')}
      ORDER BY COALESCE(s.obs_cnt, 0) ASC, i.provider_id ASC, i.source_indicator_id ASC
      LIMIT ?
    `)
    .all(...params, sqlLimit) as Array<Record<string, unknown>>;

  const results: CatalogIndicatorCandidate[] = [];
  for (const r of rows) {
    const pid = String(r.provider_id);
    const code = String(r.source_indicator_id);
    if (options.excludeKeys?.has(`${pid}:${code}`)) continue;
    results.push({
      id: String(r.id),
      providerId: pid,
      datasetId: (r.dataset_id as string | null) ?? null,
      sourceIndicatorId: code,
      title: String(r.title),
      categoryId: (String(r.category_id || 'additional-statistics') as EconomiaCategoryId),
      frequency: String(r.frequency || 'Annual'),
      unit: (r.unit as string | null) ?? null,
      description: (r.description as string | null) ?? null,
      isPopulated: Number(r.obs_cnt ?? 0) > 0,
      seriesCount: Number(r.series_cnt ?? 0),
      observationsCount: Number(r.obs_cnt ?? 0),
      lastRetrievedAt: (r.last_retrieved_at as string | null) ?? null,
    });
    if (results.length >= desiredLimit) break;
  }
  return results;
}

export function getUnpopulatedEligibleIndicatorsCount(providerIds: string[]): number {
  if (!providerIds.length) return 0;
  const db = getEconomiaDb();
  const placeholders = providerIds.map(() => '?').join(',');
  const row = db
    .prepare(`
      SELECT COUNT(*) AS cnt
      FROM economia_indicators i
      LEFT JOIN (
        SELECT indicator_id, SUM(observations_count) AS obs_cnt
        FROM economia_series
        GROUP BY indicator_id
      ) s ON s.indicator_id = i.id
      WHERE i.provider_id IN (${placeholders})
        AND COALESCE(s.obs_cnt, 0) = 0
    `)
    .get(...providerIds) as { cnt: number };
  return Number(row?.cnt ?? 0);
}

export function getEconomiaIngestionAudit(campaignId?: string): EconomiaIngestionAuditPayload {
  const db = getEconomiaDb();
  const totals = getGlobalTotals();
  const providers = listProviders();
  const storageRaw = getEconomiaStorageStats();

  const periodRow = db
    .prepare(
      'SELECT COUNT(DISTINCT period) AS cnt, MIN(period) AS min_p, MAX(period) AS max_p FROM economia_observations'
    )
    .get() as { cnt: number; min_p: string | null; max_p: string | null };

  const dupRow = db
    .prepare(`
      SELECT COUNT(*) AS dup_groups
      FROM (
        SELECT series_id, period, vintage_id, COUNT(*) AS c
        FROM economia_observations
        GROUP BY series_id, period, vintage_id
        HAVING c > 1
      )
    `)
    .get() as { dup_groups: number };

  const statusRows = db
    .prepare('SELECT status_flag, COUNT(*) AS cnt FROM economia_observations GROUP BY status_flag')
    .all() as Array<{ status_flag: string; cnt: number }>;
  const byStatusFlag: Record<string, number> = {};
  for (const r of statusRows) {
    byStatusFlag[String(r.status_flag || 'unknown')] = Number(r.cnt);
  }

  const provObsRows = db
    .prepare(`
      SELECT
        provider_id,
        COUNT(DISTINCT indicator_id) AS pop_ind,
        MIN(period) AS min_p,
        MAX(period) AS max_p
      FROM economia_observations
      GROUP BY provider_id
    `)
    .all() as Array<{ provider_id: string; pop_ind: number; min_p: string | null; max_p: string | null }>;
  const provObsMap = new Map(provObsRows.map((r) => [String(r.provider_id), r]));

  const campaignRow = (
    campaignId
      ? db.prepare('SELECT * FROM economia_campaigns WHERE id = ?').get(campaignId)
      : db.prepare('SELECT * FROM economia_campaigns ORDER BY started_at DESC LIMIT 1').get()
  ) as Record<string, unknown> | undefined;

  let campaignCounters: EconomiaIngestionAuditPayload['campaignCounters'] = null;
  let rejectionsByCategory: EconomiaIngestionAuditPayload['rejectionsByCategory'] = {
    invalidCountryMapping: 0,
    missingIndicatorMapping: 0,
    invalidPeriod: 0,
    invalidUnit: 0,
    constraintFailure: 0,
    otherValidationFailure: 0,
  };

  if (campaignRow) {
    const recInserted = Number(campaignRow.records_inserted ?? 0);
    const recUpdated = Number(campaignRow.records_updated ?? 0);
    const recRejected = Number(campaignRow.records_rejected ?? 0);
    const recReceived = Number(campaignRow.records_received ?? 0);
    const recMissing = Number(campaignRow.missing_or_null ?? 0);
    const bytesAdded = Number(campaignRow.bytes_added ?? 0);
    const persisted = totals.observationsCount;
    const reconcilesWithDb = recInserted <= persisted;
    campaignCounters = {
      recordsReceived: recReceived,
      recordsInserted: recInserted,
      recordsUpdated: recUpdated,
      missingOrNull: recMissing,
      recordsRejected: recRejected,
      bytesAdded,
      reconcilesWithDb,
      note:
        'Campaign inserted counter reflects cumulative new rows added during that campaign (excluding metadata discovery). Total persisted DB observations include prior campaigns and baseline imports.',
    };
    const parsedRej = parseJson<Partial<EconomiaIngestionAuditPayload['rejectionsByCategory']>>(
      campaignRow.rejections_json,
      {}
    );
    rejectionsByCategory = {
      invalidCountryMapping: Number(parsedRej.invalidCountryMapping ?? 0),
      missingIndicatorMapping: Number(parsedRej.missingIndicatorMapping ?? 0),
      invalidPeriod: Number(parsedRej.invalidPeriod ?? 0),
      invalidUnit: Number(parsedRej.invalidUnit ?? 0),
      constraintFailure: Number(parsedRej.constraintFailure ?? 0),
      otherValidationFailure: Number(parsedRej.otherValidationFailure ?? 0),
    };
  }

  const estimatedBytesPerObservation =
    totals.observationsCount > 0 && storageRaw.dbBytes > 0
      ? Math.max(220, Math.min(2048, Math.round(storageRaw.dbBytes / totals.observationsCount)))
      : 420;
  const remainingByCap = Math.max(0, storageRaw.maxDbBytes - storageRaw.totalEconomiaBytes);
  const remainingByDisk =
    storageRaw.freeBytes !== null
      ? Math.max(0, storageRaw.freeBytes - storageRaw.minFreeBytes)
      : remainingByCap;
  const usableRemainingBytes = Math.min(remainingByCap, remainingByDisk);
  const estimatedRemainingObservations = Math.floor(
    usableRemainingBytes / estimatedBytesPerObservation
  );

  // Rough planning estimate: ~3,800 observations per global annual indicator
  const unpopulatedCount = Math.max(0, totals.indicatorsCount - totals.indicatorsWithObservationsCount);
  const sampleUnpop = Math.min(unpopulatedCount, 100);
  const estimatedAdditionalMbForUnpopulatedTop100 =
    sampleUnpop > 0
      ? Math.round(((sampleUnpop * 3_800 * estimatedBytesPerObservation) / (1024 * 1024)) * 10) / 10
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    campaignId: campaignRow ? String(campaignRow.id) : null,
    metadataCounts: {
      providersTotal: totals.providersTotal,
      datasetsDiscovered: totals.datasetsCount,
      indicatorsDiscovered: totals.indicatorsCount,
      countriesWithMetadata: totals.countriesCount,
      territoriesCount: totals.territoriesCount,
      aggregatesCount: totals.aggregatesCount,
    },
    observationCounts: {
      seriesPersisted: totals.seriesCount,
      observationsPersisted: totals.observationsCount,
      populatedIndicators: totals.indicatorsWithObservationsCount,
      countriesWithObservations: totals.countriesWithDataCount,
      duplicateObservations: Number(dupRow?.dup_groups ?? 0),
      historicalPeriodsCount: Number(periodRow?.cnt ?? 0),
      earliestPeriod: periodRow?.min_p ?? null,
      latestPeriod: periodRow?.max_p ?? null,
      byStatusFlag,
    },
    campaignCounters,
    rejectionsByCategory,
    byProvider: providers.map((p) => {
      const obsInfo = provObsMap.get(p.id);
      return {
        providerId: p.id,
        status: p.status,
        datasetsCount: p.datasetsCount,
        indicatorsMetadataCount: p.indicatorsCount,
        indicatorsPopulatedCount: Number(obsInfo?.pop_ind ?? 0),
        seriesCount: p.seriesCount,
        observationsCount: p.observationsCount,
        earliestPeriod: obsInfo?.min_p ?? null,
        latestPeriod: obsInfo?.max_p ?? null,
        observationFetchSupported: p.capabilities.observationFetch,
      };
    }),
    storage: {
      ...storageRaw,
      estimatedBytesPerObservation,
      estimatedRemainingObservations,
      estimatedAdditionalMbForUnpopulatedTop100,
    },
  };
}
