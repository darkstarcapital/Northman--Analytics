import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AllocationReport,
  MappingAuditSummary,
  SubscriptionManifestEntry,
  UpstoxInstrumentMapping,
} from '../../../src/types/marketData.ts';

const DEFAULT_PRIVATE_DB_PATH =
  process.env.UPSTOX_PRIVATE_DB_PATH ||
  path.join(os.tmpdir(), 'northman-upstox-private.sqlite');

function openWritableSqliteDb(requestedPath: string): DatabaseSync {
  const filename = path.basename(requestedPath) || 'northman-upstox-private.sqlite';
  const candidates = [
    requestedPath,
    path.resolve(process.cwd(), 'server', 'data', filename),
    path.join(os.tmpdir(), filename),
  ];
  let lastErr: unknown;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (i > 0 && candidate === requestedPath) continue;
    try {
      const dir = path.dirname(candidate);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const db = new DatabaseSync(candidate);
      db.exec('PRAGMA journal_mode = WAL;');
      if (i > 0) {
        console.warn(
          `[UpstoxPrivateStore] Path '${requestedPath}' was unavailable; using '${candidate}'.`
        );
      }
      return db;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export const LEADER_LOCK_NAME = 'upstox-v3-ltpc-feed';
export const LEADER_LEASE_MS = 45_000;

/**
 * Lightweight, isolated SQLite store strictly for Upstox private control metadata:
 * - Instrument mappings (keyed by Upstox `instrument_key`)
 * - Persisted <=5,000 subscription manifest
 * - Allocation & mapping audit reports
 * - Distributed / multi-process leader lock lease
 *
 * ZERO per-tick writes ever happen against this database.
 */
export class UpstoxPrivateStore {
  private db: DatabaseSync;
  private closed = false;

  constructor(dbPath = DEFAULT_PRIVATE_DB_PATH) {
    if (dbPath !== ':memory:') {
      this.db = openWritableSqliteDb(dbPath);
    } else {
      this.db = new DatabaseSync(':memory:');
    }
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS upstox_instrument_mappings (
        northman_stock_id TEXT PRIMARY KEY,
        isin TEXT NOT NULL,
        trading_symbol TEXT NOT NULL,
        company_name TEXT NOT NULL,
        instrument_key TEXT NOT NULL,
        exchange TEXT NOT NULL,
        segment TEXT NOT NULL,
        instrument_status TEXT NOT NULL,
        mapping_confidence TEXT NOT NULL,
        last_verified_at TEXT NOT NULL,
        review_reason TEXT,
        avg_daily_traded_value REAL
      );

      CREATE INDEX IF NOT EXISTS idx_upstox_mappings_key
        ON upstox_instrument_mappings (instrument_key);
      CREATE INDEX IF NOT EXISTS idx_upstox_mappings_isin
        ON upstox_instrument_mappings (isin);

      CREATE TABLE IF NOT EXISTS upstox_subscription_manifest (
        instrument_key TEXT PRIMARY KEY,
        northman_stock_id TEXT NOT NULL,
        isin TEXT NOT NULL,
        trading_symbol TEXT NOT NULL,
        company_name TEXT NOT NULL,
        exchange TEXT NOT NULL,
        segment TEXT NOT NULL,
        tier TEXT NOT NULL,
        tier_rank INTEGER NOT NULL,
        liquidity_value REAL,
        selection_reason TEXT NOT NULL,
        mapping_confidence TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS upstox_meta (
        meta_key TEXT PRIMARY KEY,
        meta_value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS upstox_leader_lock (
        lock_name TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        lease_expires_at INTEGER NOT NULL,
        acquired_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  saveMappings(mappings: UpstoxInstrumentMapping[]): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('DELETE FROM upstox_instrument_mappings;');
      const stmt = this.db.prepare(`
        INSERT INTO upstox_instrument_mappings (
          northman_stock_id, isin, trading_symbol, company_name,
          instrument_key, exchange, segment, instrument_status,
          mapping_confidence, last_verified_at, review_reason, avg_daily_traded_value
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const m of mappings) {
        stmt.run(
          m.northmanStockId,
          m.isin,
          m.tradingSymbol,
          m.companyName,
          m.instrumentKey,
          m.exchange,
          m.segment,
          m.instrumentStatus,
          m.mappingConfidence,
          m.lastVerifiedAt,
          m.reviewReason ?? null,
          m.avgDailyTradedValue ?? null
        );
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  loadMappings(): UpstoxInstrumentMapping[] {
    const rows = this.db
      .prepare('SELECT * FROM upstox_instrument_mappings')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      northmanStockId: String(r.northman_stock_id),
      isin: String(r.isin),
      tradingSymbol: String(r.trading_symbol),
      companyName: String(r.company_name),
      instrumentKey: String(r.instrument_key),
      exchange: String(r.exchange),
      segment: String(r.segment),
      instrumentStatus: String(r.instrument_status) as UpstoxInstrumentMapping['instrumentStatus'],
      mappingConfidence: String(r.mapping_confidence) as UpstoxInstrumentMapping['mappingConfidence'],
      lastVerifiedAt: String(r.last_verified_at),
      reviewReason: r.review_reason ? String(r.review_reason) : undefined,
      avgDailyTradedValue:
        typeof r.avg_daily_traded_value === 'number' ? r.avg_daily_traded_value : null,
    }));
  }

  saveManifest(
    entries: SubscriptionManifestEntry[],
    report: AllocationReport,
    audit: MappingAuditSummary
  ): void {
    const nowIso = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('DELETE FROM upstox_subscription_manifest;');
      const stmt = this.db.prepare(`
        INSERT INTO upstox_subscription_manifest (
          instrument_key, northman_stock_id, isin, trading_symbol,
          company_name, exchange, segment, tier, tier_rank,
          liquidity_value, selection_reason, mapping_confidence
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const e of entries) {
        stmt.run(
          e.instrumentKey,
          e.northmanStockId,
          e.isin,
          e.tradingSymbol,
          e.companyName,
          e.exchange,
          e.segment,
          e.tier,
          e.tierRank,
          e.liquidityValue ?? null,
          e.selectionReason,
          e.mappingConfidence
        );
      }

      const metaStmt = this.db.prepare(`
        INSERT INTO upstox_meta (meta_key, meta_value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(meta_key) DO UPDATE SET
          meta_value = excluded.meta_value,
          updated_at = excluded.updated_at
      `);
      metaStmt.run('allocation_report', JSON.stringify(report), nowIso);
      metaStmt.run('mapping_audit', JSON.stringify(audit), nowIso);
      metaStmt.run('manifest_version', report.manifestVersion, nowIso);
      metaStmt.run('last_bod_refresh_at', nowIso, nowIso);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  loadManifest(): {
    entries: SubscriptionManifestEntry[];
    report: AllocationReport | null;
    audit: MappingAuditSummary | null;
  } {
    const rows = this.db
      .prepare('SELECT * FROM upstox_subscription_manifest ORDER BY tier_rank ASC, trading_symbol ASC')
      .all() as Array<Record<string, unknown>>;

    const entries: SubscriptionManifestEntry[] = rows.map((r) => ({
      instrumentKey: String(r.instrument_key),
      northmanStockId: String(r.northman_stock_id),
      isin: String(r.isin),
      tradingSymbol: String(r.trading_symbol),
      companyName: String(r.company_name),
      exchange: String(r.exchange),
      segment: String(r.segment),
      tier: String(r.tier) as SubscriptionManifestEntry['tier'],
      tierRank: Number(r.tier_rank),
      liquidityValue: typeof r.liquidity_value === 'number' ? r.liquidity_value : null,
      selectionReason: String(r.selection_reason),
      mappingConfidence: String(r.mapping_confidence) as SubscriptionManifestEntry['mappingConfidence'],
    }));

    const reportRaw = this.getMeta('allocation_report');
    const auditRaw = this.getMeta('mapping_audit');

    return {
      entries,
      report: reportRaw ? (JSON.parse(reportRaw) as AllocationReport) : null,
      audit: auditRaw ? (JSON.parse(auditRaw) as MappingAuditSummary) : null,
    };
  }

  getMeta(key: string): string | null {
    const row = this.db
      .prepare('SELECT meta_value FROM upstox_meta WHERE meta_key = ?')
      .get(key) as { meta_value?: string } | undefined;
    return row?.meta_value ?? null;
  }

  /**
   * Acquires or renews a TTL-based leader lock so only one Railway replica/process
   * connects to the upstream Upstox WebSocket V3 feed at a time.
   */
  tryAcquireLeaderLock(
    ownerId: string,
    lockName = LEADER_LOCK_NAME,
    leaseMs = LEADER_LEASE_MS,
    nowMs = Date.now()
  ): boolean {
    if (this.closed) return false;
    const expiresAt = nowMs + leaseMs;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.db
        .prepare('SELECT owner_id, lease_expires_at FROM upstox_leader_lock WHERE lock_name = ?')
        .get(lockName) as { owner_id: string; lease_expires_at: number } | undefined;

      if (!existing || existing.owner_id === ownerId || existing.lease_expires_at <= nowMs) {
        this.db
          .prepare(`
            INSERT INTO upstox_leader_lock (lock_name, owner_id, lease_expires_at, acquired_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(lock_name) DO UPDATE SET
              owner_id = excluded.owner_id,
              lease_expires_at = excluded.lease_expires_at,
              updated_at = excluded.updated_at
          `)
          .run(lockName, ownerId, expiresAt, existing?.owner_id === ownerId ? nowMs : nowMs, nowMs);
        this.db.exec('COMMIT;');
        return true;
      }

      this.db.exec('COMMIT;');
      return false;
    } catch {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure
      }
      return false;
    }
  }

  renewLeaderLock(
    ownerId: string,
    lockName = LEADER_LOCK_NAME,
    leaseMs = LEADER_LEASE_MS,
    nowMs = Date.now()
  ): boolean {
    return this.tryAcquireLeaderLock(ownerId, lockName, leaseMs, nowMs);
  }

  releaseLeaderLock(ownerId: string, lockName = LEADER_LOCK_NAME): void {
    if (this.closed) return;
    try {
      this.db
        .prepare('DELETE FROM upstox_leader_lock WHERE lock_name = ? AND owner_id = ?')
        .run(lockName, ownerId);
    } catch {
      // Best-effort release during shutdown
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.db.close();
    } catch {
      // Ignore close errors
    }
  }
}

let singletonStore: UpstoxPrivateStore | null = null;

export function getUpstoxPrivateStore(): UpstoxPrivateStore {
  if (!singletonStore) {
    singletonStore = new UpstoxPrivateStore();
  }
  return singletonStore;
}
