/**
 * NorthMan Economia — Controlled, Checkpointed Production Bootstrap CLI
 *
 * Never runs automatically on server startup. Designed for safe, incremental
 * execution on Railway's 0.5 GB persistent volume (/app/server/data).
 *
 * Flags:
 *   --phase=health|discovery|observations|all
 *   --provider=world_bank|imf|eurostat|who_gho|ilostat|un_sdg|oecd|all
 *   --indicator=CODE[,CODE...]                  (restrict observations to explicit indicator codes)
 *   --country=ISO3[,ISO3...]                    (restrict observations to explicit countries, e.g. --country=AUS)
 *   --start-year=YYYY / --end-year=YYYY         (bound observation date range for pilot runs)
 *   --limit=N                                   (caps discovery pages for World Bank, or indicator codes per provider)
 *   --resume                                    (resumes from latest partial/failed checkpoint in economia_ingestion_jobs)
 *   --dry-run                                   (prints planned phases, storage headroom & providers without network calls or DB writes)
 *   --max-db-mb=N                               (storage high-water mark ceiling for DB+WAL+SHM; default: 380 MB)
 *   --min-free-mb=N                             (free disk floor on volume; default: 96 MB)
 */
import {
  checkAllProvidersHealth,
  ensureEconomiaInitialized,
  getCountryDetail,
  getPriorityIndicatorCodes,
  runPriorityObservationIngestion,
  runProviderDiscovery,
} from '../services/economia/economiaService.ts';
import {
  getEconomiaStorageStats,
  getGlobalTotals,
  listProviders,
  resolveEconomiaDbPath,
} from '../services/economia/economiaStore.ts';
import type { ObservationRejectionBreakdown } from '../services/economia/providers/types.ts';

type Phase = 'health' | 'discovery' | 'observations' | 'all';

const DISCOVERY_PROVIDERS = ['world_bank', 'imf', 'who_gho', 'ilostat', 'un_sdg', 'eurostat', 'oecd'];
const OBSERVATION_PROVIDERS = ['world_bank', 'imf', 'eurostat'];

function formatMb(bytes: number | null): string {
  if (bytes === null) return 'unknown';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatBreakdown(b: ObservationRejectionBreakdown): string {
  return [
    `received=${b.recordsReceived}`,
    `valid=${b.validRecords}`,
    `inserted=${b.inserted}`,
    `updated=${b.updated}`,
    `missingOrNull=${b.missingOrNull}`,
    `invalidCountry=${b.invalidCountryMapping}`,
    `missingIndicator=${b.missingIndicatorMapping}`,
    `invalidUnit=${b.invalidUnit}`,
    `invalidPeriod=${b.invalidPeriod}`,
    `constraintFailure=${b.constraintFailure}`,
    `otherFailure=${b.otherValidationFailure}`,
  ].join(' ');
}

function parseArgs(argv: string[]) {
  let phase: Phase = 'all';
  const providersRaw: string[] = [];
  const indicatorCodes: string[] = [];
  const entityIds: string[] = [];
  let limit: number | undefined;
  let startYear: number | undefined;
  let endYear: number | undefined;
  let resume = false;
  let dryRun = false;
  let maxDbMb: number | undefined;
  let minFreeMb: number | undefined;

  for (const arg of argv) {
    if (arg.startsWith('--phase=')) {
      const val = arg.slice('--phase='.length).trim().toLowerCase();
      if (val === 'health' || val === 'discovery' || val === 'observations' || val === 'all') {
        phase = val;
      } else {
        throw new Error(`Invalid --phase value '${val}'. Use health, discovery, observations, or all.`);
      }
    } else if (arg.startsWith('--provider=')) {
      providersRaw.push(
        ...arg
          .slice('--provider='.length)
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
    } else if (arg.startsWith('--indicator=')) {
      indicatorCodes.push(
        ...arg
          .slice('--indicator='.length)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (arg.startsWith('--country=') || arg.startsWith('--entity=')) {
      const val = arg.includes('--country=')
        ? arg.slice('--country='.length)
        : arg.slice('--entity='.length);
      entityIds.push(
        ...val
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      );
    } else if (arg.startsWith('--start-year=')) {
      const n = Number(arg.slice('--start-year='.length));
      if (!Number.isInteger(n) || n < 1900 || n > 2100) throw new Error('Invalid --start-year value.');
      startYear = n;
    } else if (arg.startsWith('--end-year=')) {
      const n = Number(arg.slice('--end-year='.length));
      if (!Number.isInteger(n) || n < 1900 || n > 2100) throw new Error('Invalid --end-year value.');
      endYear = n;
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (!Number.isInteger(n) || n <= 0) {
        throw new Error(`Invalid --limit value '${arg.slice('--limit='.length)}'. Must be a positive integer.`);
      }
      limit = n;
    } else if (arg === '--resume') {
      resume = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--max-db-mb=')) {
      const n = Number(arg.slice('--max-db-mb='.length));
      if (!Number.isFinite(n) || n <= 0) throw new Error('Invalid --max-db-mb value.');
      maxDbMb = n;
    } else if (arg.startsWith('--min-free-mb=')) {
      const n = Number(arg.slice('--min-free-mb='.length));
      if (!Number.isFinite(n) || n <= 0) throw new Error('Invalid --min-free-mb value.');
      minFreeMb = n;
    } else {
      throw new Error(`Unknown flag '${arg}'.`);
    }
  }

  const selectedProviders =
    providersRaw.length === 0 || providersRaw.includes('all') ? null : Array.from(new Set(providersRaw));

  return {
    phase,
    selectedProviders,
    indicatorCodes: Array.from(new Set(indicatorCodes)),
    entityIds: Array.from(new Set(entityIds)),
    limit,
    startYear,
    endYear,
    resume,
    dryRun,
    maxDbMb,
    minFreeMb,
  };
}

function resolveTargetProviders(allowed: string[], selected: string[] | null): string[] {
  if (!selected) return allowed;
  return allowed.filter((p) => selected.includes(p));
}

function printStorage(label: string, maxDbMb?: number, minFreeMb?: number) {
  const st = getEconomiaStorageStats({
    maxDbBytes: maxDbMb ? Math.round(maxDbMb * 1024 * 1024) : undefined,
    minFreeBytes: minFreeMb ? Math.round(minFreeMb * 1024 * 1024) : undefined,
  });
  console.log(
    `[Storage ${label}] status=${st.status} | db=${formatMb(st.dbBytes)} wal=${formatMb(st.walBytes)} shm=${formatMb(st.shmBytes)} total=${formatMb(st.totalEconomiaBytes)} / cap=${formatMb(st.maxDbBytes)} (${st.utilizationPctOfCap}%) | free=${formatMb(st.freeBytes)} (min=${formatMb(st.minFreeBytes)})`
  );
  if (st.reason) console.log(`  ! ${st.reason}`);
  return st;
}

async function main() {
  const start = Date.now();
  const opts = parseArgs(process.argv.slice(2));
  let stopRequested = false;

  const onSignal = (sig: string) => {
    if (!stopRequested) {
      stopRequested = true;
      console.warn(`\n[Economia Bootstrap] Received ${sig}. Finishing current atomic step and saving checkpoint...`);
    }
  };
  process.once('SIGINT', () => onSignal('SIGINT'));
  process.once('SIGTERM', () => onSignal('SIGTERM'));

  const dbPath = resolveEconomiaDbPath();
  const discoveryTargets =
    opts.phase === 'discovery' || opts.phase === 'all'
      ? resolveTargetProviders(DISCOVERY_PROVIDERS, opts.selectedProviders)
      : [];
  const observationTargets =
    opts.phase === 'observations' || opts.phase === 'all'
      ? resolveTargetProviders(OBSERVATION_PROVIDERS, opts.selectedProviders)
      : [];

  if (opts.selectedProviders) {
    const unknown = opts.selectedProviders.filter(
      (p) => !DISCOVERY_PROVIDERS.includes(p) && !OBSERVATION_PROVIDERS.includes(p)
    );
    if (unknown.length > 0) {
      console.warn(
        `[Economia Bootstrap] Note: provider(s) not yet enabled for automated discovery/ingestion: ${unknown.join(', ')}`
      );
    }
  }

  console.log('[Economia Bootstrap] Execution Plan');
  console.log(`  dbPath:       ${dbPath}`);
  console.log(`  phase:        ${opts.phase}`);
  console.log(`  providers:    ${opts.selectedProviders ? opts.selectedProviders.join(', ') : 'all supported'}`);
  if (opts.indicatorCodes.length > 0) console.log(`  indicators:   ${opts.indicatorCodes.join(', ')}`);
  if (opts.entityIds.length > 0) console.log(`  countries:    ${opts.entityIds.join(', ')}`);
  if (opts.startYear || opts.endYear) console.log(`  yearRange:    ${opts.startYear ?? 'default'}:${opts.endYear ?? 'current'}`);
  console.log(`  limit:        ${opts.limit ?? 'none (full priority list / up to 32 WB pages)'}`);
  console.log(`  resume:       ${opts.resume}`);
  console.log(`  dryRun:       ${opts.dryRun}`);
  const initialStorage = printStorage('before', opts.maxDbMb, opts.minFreeMb);

  if (opts.dryRun) {
    console.log('\n[Dry Run] Planned actions (no network requests executed, no database writes performed):');
    if (opts.phase === 'health' || opts.phase === 'all') {
      console.log('  - health: Check all 11 live adapters (health-only, no ingestion)');
    }
    if (discoveryTargets.length > 0) {
      for (const pid of discoveryTargets) {
        console.log(
          `  - discovery: ${pid}${pid === 'world_bank' ? ` (maxPages=${opts.limit ?? 32}, pageSize=1000)` : ''}`
        );
      }
    }
    if (observationTargets.length > 0) {
      for (const pid of observationTargets) {
        const codes =
          opts.indicatorCodes.length > 0 ? opts.indicatorCodes : getPriorityIndicatorCodes(pid);
        const count = opts.limit ? Math.min(opts.limit, codes.length) : codes.length;
        console.log(
          `  - observations: ${pid} (${count}/${codes.length} series${opts.entityIds.length ? `, countries=${opts.entityIds.join(',')}` : ''}${opts.startYear || opts.endYear ? `, years=${opts.startYear ?? 'default'}:${opts.endYear ?? 'current'}` : ''})`
        );
      }
    }
    console.log(`\n[Dry Run] canIngest=${initialStorage.canIngest}`);
    return;
  }

  console.log('\n[Economia Bootstrap] Initializing SQLite store & provider registry...');
  ensureEconomiaInitialized();

  if (opts.phase === 'health' || opts.phase === 'all') {
    console.log('\n[Economia Bootstrap] Phase: health checks...');
    const health = await checkAllProvidersHealth();
    for (const r of health.results) {
      console.log(`  - ${r.name}: ${r.ok ? 'OK' : 'FAIL'} (${r.status}, ${r.latencyMs}ms) — ${r.message}`);
    }
  }

  if (discoveryTargets.length > 0 && !stopRequested) {
    console.log('\n[Economia Bootstrap] Phase: catalogue discovery (metadata only)...');
    for (const pid of discoveryTargets) {
      if (stopRequested) break;
      const st = getEconomiaStorageStats({
        maxDbBytes: opts.maxDbMb ? Math.round(opts.maxDbMb * 1024 * 1024) : undefined,
        minFreeBytes: opts.minFreeMb ? Math.round(opts.minFreeMb * 1024 * 1024) : undefined,
      });
      if (!st.canIngest) {
        console.warn(`  ! Stopping before '${pid}' discovery: ${st.reason}`);
        break;
      }
      try {
        const res = await runProviderDiscovery(pid, {
          ...(pid === 'world_bank' ? { maxPages: opts.limit ?? 32, pageSize: 1000 } : {}),
          resume: opts.resume,
          maxDbMb: opts.maxDbMb,
          minFreeMb: opts.minFreeMb,
          shouldStop: () => stopRequested,
        });
        console.log(
          `  ✓ ${pid}: discovered=${res.discovered}, validated=${res.validated}, resumedFrom=${res.resumedFromJobId ?? 'fresh'}${res.stoppedReason ? `, stopped="${res.stoppedReason}"` : ''}`
        );
        if (res.stoppedReason) break;
      } catch (err) {
        console.error(`  ✗ ${pid} discovery failed: ${(err as Error).message}`);
      }
    }
  }

  if (observationTargets.length > 0 && !stopRequested) {
    console.log('\n[Economia Bootstrap] Phase: priority observation ingestion...');
    for (const pid of observationTargets) {
      if (stopRequested) break;
      try {
        const res = await runPriorityObservationIngestion(pid, {
          limit: opts.limit,
          indicatorCodes: opts.indicatorCodes.length > 0 ? opts.indicatorCodes : undefined,
          entityIds: opts.entityIds.length > 0 ? opts.entityIds : undefined,
          startYear: opts.startYear,
          endYear: opts.endYear,
          resume: opts.resume,
          maxDbMb: opts.maxDbMb,
          minFreeMb: opts.minFreeMb,
          shouldStop: () => stopRequested,
          onProgress: (p) => {
            const metaTag = p.metadataStatus ? ` meta=${p.metadataStatus}` : '';
            if (p.status === 'ok') {
              console.log(
                `    [${pid} ${p.index}/${p.total}] ${p.code}:${metaTag} series=${p.seriesUpserted} | ${formatBreakdown(p.breakdown)}`
              );
            } else if (p.status === 'skipped_checkpoint') {
              console.log(`    [${pid} ${p.index}/${p.total}] ${p.code}: skipped (completed in checkpoint)`);
            } else {
              console.warn(
                `    [${pid} ${p.index}/${p.total}] ${p.code}: ${p.status}${metaTag} — ${p.error ?? ''} | ${formatBreakdown(p.breakdown)}`
              );
            }
          },
        });
        console.log(
          `  ✓ ${pid}: planned=${res.codesPlanned}, processed=${res.codesProcessed}, skipped=${res.skippedAlreadyCompleted}, series=${res.seriesUpserted}, failed=${res.failedIndicators.length}${res.metadataRegistered.length ? `, metaRegistered=[${res.metadataRegistered.join(', ')}]` : ''}${res.resumedFromJobId ? ` [resumed from ${res.resumedFromJobId}]` : ''}`
        );
        console.log(`    totals: ${formatBreakdown(res.breakdown)}`);
        if (res.failedIndicators.length > 0) {
          console.log(`    failed codes: ${res.failedIndicators.join(', ')}`);
        }
        if (res.stoppedEarly) {
          console.warn(`  ! Stopped early: ${res.stoppedReason}. Re-run with --resume to continue.`);
          break;
        }
      } catch (err) {
        console.error(`  ✗ ${pid} ingestion failed: ${(err as Error).message}`);
      }
    }
  }

  const totals = getGlobalTotals();
  console.log('\n=== ECONOMIA COVERAGE SUMMARY (METADATA VS POPULATED DATA) ===');
  console.log(`  Datasets discovered:                 ${totals.datasetsCount.toLocaleString()}`);
  console.log(`  Indicator metadata discovered:       ${totals.indicatorsCount.toLocaleString()}`);
  console.log(`  Indicators with actual observations: ${totals.indicatorsWithObservationsCount.toLocaleString()}`);
  console.log(`  Time series persisted:               ${totals.seriesCount.toLocaleString()}`);
  console.log(`  Observations persisted:              ${totals.observationsCount.toLocaleString()}`);
  console.log(`  Countries with actual observations:  ${totals.countriesWithDataCount.toLocaleString()}`);
  console.log(`  Countries with metadata only:        ${totals.countriesMetadataOnlyCount.toLocaleString()}`);
  console.log(`  Territories / aggregates:            ${totals.territoriesCount} / ${totals.aggregatesCount}`);

  console.log('\n=== PROVIDER COVERAGE ===');
  for (const p of listProviders()) {
    console.log(
      `  ${p.id.padEnd(16)} | ${p.status.padEnd(25)} | ds=${p.datasetsCount} | indMeta=${p.indicatorsCount} | ser=${p.seriesCount} | obs=${p.observationsCount} | failedJobs=${p.failedJobsCount}`
    );
  }

  const aus = getCountryDetail('australia');
  if (aus && aus.coverage.observationsCount > 0) {
    console.log('\n=== SPOT CHECK: AUSTRALIA ===');
    console.log(
      `  ${aus.entity.name} (${aus.entity.iso3}): series=${aus.coverage.seriesCount}, obs=${aus.coverage.observationsCount}`
    );
  }

  console.log('');
  printStorage('after', opts.maxDbMb, opts.minFreeMb);
  console.log(`[Economia Bootstrap] Finished in ${((Date.now() - start) / 1000).toFixed(1)}s`);

  if (stopRequested) {
    process.exitCode = 130;
  }
}

main().catch((err) => {
  console.error('[Economia Bootstrap] Fatal error:', err);
  process.exit(1);
});
