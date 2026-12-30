import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const MULTI_ASSET_DB_PATH =
  process.env.MULTI_ASSET_DB_PATH || path.join(os.tmpdir(), 'northman-multi-asset.sqlite');

export class MultiAssetSqliteStore {
  private db: DatabaseSync;

  constructor(dbPath = MULTI_ASSET_DB_PATH) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS api_snapshot_cache (
        cache_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        fetched_at_ms INTEGER NOT NULL,
        ttl_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mf_nav_history_cache (
        scheme_code TEXT PRIMARY KEY,
        meta_json TEXT NOT NULL,
        nav_series_json TEXT NOT NULL,
        fetched_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS yield_curve_snapshots (
        curve_id TEXT NOT NULL,
        observation_date TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        fetched_at_ms INTEGER NOT NULL,
        PRIMARY KEY (curve_id, observation_date)
      );
    `);
  }

  getCachedSnapshot<T>(key: string): T | null {
    const row = this.db
      .prepare('SELECT payload_json, fetched_at_ms, ttl_ms FROM api_snapshot_cache WHERE cache_key = ?')
      .get(key) as { payload_json: string; fetched_at_ms: number; ttl_ms: number } | undefined;
    if (!row) return null;
    if (Date.now() - row.fetched_at_ms > row.ttl_ms) return null;
    try {
      return JSON.parse(row.payload_json) as T;
    } catch {
      return null;
    }
  }

  setCachedSnapshot<T>(key: string, payload: T, ttlMs: number): void {
    this.db
      .prepare(
        `INSERT INTO api_snapshot_cache (cache_key, payload_json, fetched_at_ms, ttl_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           payload_json = excluded.payload_json,
           fetched_at_ms = excluded.fetched_at_ms,
           ttl_ms = excluded.ttl_ms`
      )
      .run(key, JSON.stringify(payload), Date.now(), ttlMs);
  }

  getCachedMfHistory<M, S>(schemeCode: string, maxAgeMs = 12 * 60 * 60 * 1000): { meta: M; series: S } | null {
    const row = this.db
      .prepare('SELECT meta_json, nav_series_json, fetched_at_ms FROM mf_nav_history_cache WHERE scheme_code = ?')
      .get(schemeCode) as { meta_json: string; nav_series_json: string; fetched_at_ms: number } | undefined;
    if (!row || Date.now() - row.fetched_at_ms > maxAgeMs) return null;
    try {
      return {
        meta: JSON.parse(row.meta_json) as M,
        series: JSON.parse(row.nav_series_json) as S,
      };
    } catch {
      return null;
    }
  }

  setCachedMfHistory<M, S>(schemeCode: string, meta: M, series: S): void {
    this.db
      .prepare(
        `INSERT INTO mf_nav_history_cache (scheme_code, meta_json, nav_series_json, fetched_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(scheme_code) DO UPDATE SET
           meta_json = excluded.meta_json,
           nav_series_json = excluded.nav_series_json,
           fetched_at_ms = excluded.fetched_at_ms`
      )
      .run(schemeCode, JSON.stringify(meta), JSON.stringify(series), Date.now());
  }

  saveYieldCurveSnapshot<T>(curveId: string, observationDate: string, payload: T): void {
    this.db
      .prepare(
        `INSERT INTO yield_curve_snapshots (curve_id, observation_date, payload_json, fetched_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(curve_id, observation_date) DO UPDATE SET
           payload_json = excluded.payload_json,
           fetched_at_ms = excluded.fetched_at_ms`
      )
      .run(curveId, observationDate, JSON.stringify(payload), Date.now());
  }
}

export const multiAssetStore = new MultiAssetSqliteStore();
