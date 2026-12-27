/**
 * NorthMan Economia — Read-Only World Bank Diagnostic
 *
 * Fetches a real, small historical sample from the official World Bank V2 API
 * (default: NY.GDP.MKTP.CD, Australia / AUS, 2020–2025) and traces every row
 * through normalization and local catalogue/entity validation WITHOUT writing
 * anything to SQLite.
 *
 * Run: npx tsx server/scripts/economiaDiagnoseWb.ts [--indicator=NY.GDP.MKTP.CD] [--country=AUS] [--start-year=2020] [--end-year=2025]
 */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolveEconomiaDbPath } from '../services/economia/economiaStore.ts';
import {
  mapWorldBankIndicatorRow,
  normalizeWorldBankObservationRow,
} from '../services/economia/providers/worldBankAdapter.ts';

function readArg(prefix: string, fallback: string): string {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() || fallback : fallback;
}

async function fetchJson(url: string) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'NorthManEconomia-Diagnostic/1.0' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as unknown;
}

async function main() {
  const indicatorCode = readArg('--indicator=', 'NY.GDP.MKTP.CD');
  const countryCode = readArg('--country=', 'AUS').toUpperCase();
  const startYear = Number(readArg('--start-year=', '2020'));
  const endYear = Number(readArg('--end-year=', '2025'));
  const dbPath = resolveEconomiaDbPath();

  const [rawCountryResp, rawIndicatorResp, rawObsResp] = await Promise.all([
    fetchJson(`https://api.worldbank.org/v2/country/${encodeURIComponent(countryCode)}?format=json`),
    fetchJson(`https://api.worldbank.org/v2/indicator/${encodeURIComponent(indicatorCode)}?format=json`),
    fetchJson(
      `https://api.worldbank.org/v2/country/${encodeURIComponent(countryCode)}/indicator/${encodeURIComponent(indicatorCode)}?format=json&date=${startYear}:${endYear}&per_page=20`
    ),
  ]);

  const rawCountry = ((rawCountryResp as [unknown, Array<Record<string, unknown>>])?.[1] ?? [])[0] ?? null;
  const rawIndicator = ((rawIndicatorResp as [unknown, Array<Record<string, unknown>>])?.[1] ?? [])[0] ?? null;
  const obsHeader = ((rawObsResp as [Record<string, unknown>, unknown])?.[0] ?? {}) as Record<string, unknown>;
  const rawObsRows = ((rawObsResp as [unknown, Array<Record<string, unknown>>])?.[1] ?? []) as Array<
    Record<string, unknown>
  >;

  const normalizedIndicator = rawIndicator ? mapWorldBankIndicatorRow(rawIndicator) : null;
  const lastUpdated = obsHeader.lastupdated ? String(obsHeader.lastupdated) : null;

  // Read-only local DB lookup
  let dbExists = fs.existsSync(dbPath);
  let localIndicatorExists = false;
  let localEntityMatch: { id: string; iso3: string | null; iso2: string | null } | null = null;
  let dbError: string | null = null;

  if (dbExists) {
    let db: DatabaseSync | null = null;
    try {
      db = new DatabaseSync(dbPath, { readOnly: true });
      const indTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economia_indicators'").get();
      if (indTable) {
        localIndicatorExists = Boolean(
          db.prepare('SELECT 1 FROM economia_indicators WHERE id = ?').get(`world_bank:${indicatorCode}`)
        );
      }
      const entTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='economia_entities'").get();
      if (entTable) {
        const lower = countryCode.toLowerCase();
        localEntityMatch =
          (db
            .prepare(
              'SELECT id, iso3, iso2 FROM economia_entities WHERE id = ? OR LOWER(iso3) = ? OR LOWER(iso2) = ? LIMIT 1'
            )
            .get(lower, lower, lower) as { id: string; iso3: string | null; iso2: string | null } | undefined) ?? null;
      }
    } catch (err) {
      dbError = (err as Error).message;
    } finally {
      try { db?.close(); } catch {}
    }
  }

  const tracedRows = rawObsRows.map((row) => {
    const norm = normalizeWorldBankObservationRow(row, indicatorCode, lastUpdated);
    let stage = 'valid';
    let reason = 'ready_to_persist';
    if (!norm.entityId || (dbExists && !dbError && !localEntityMatch)) {
      stage = 'entity_mapping';
      reason = 'invalidCountryMapping';
    } else if (dbExists && !dbError && !localIndicatorExists) {
      stage = 'indicator_mapping';
      reason = 'missingIndicatorMapping (auto-fetchable via /v2/indicator/{code})';
    } else if (!norm.period || norm.periodSort <= 0) {
      stage = 'period_validation';
      reason = 'invalidPeriod';
    } else if (norm.isInvalidNumber) {
      stage = 'value_validation';
      reason = 'otherValidationFailure (non-finite number)';
    } else if (norm.valueNum === null) {
      stage = 'null_check';
      reason = 'missingOrNull (skipped, never stored as 0)';
    }
    return {
      raw: row,
      normalized: norm,
      validationStage: stage,
      validationResult: reason,
    };
  });

  console.log(
    JSON.stringify(
      {
        mode: 'READ_ONLY_DIAGNOSTIC',
        query: { indicatorCode, countryCode, startYear, endYear },
        localDb: {
          path: dbPath,
          exists: dbExists,
          dbError,
          indicatorExistsInCatalogue: localIndicatorExists,
          entityMatch: localEntityMatch,
        },
        rawProviderHeader: obsHeader,
        rawCountry,
        rawIndicator,
        normalizedIndicator,
        sampleCount: tracedRows.length,
        tracedRows,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[economiaDiagnoseWb] Error:', (err as Error).message);
  process.exit(1);
});
