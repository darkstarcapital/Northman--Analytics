/**
 * NorthMan Economia — Controlled Live Bootstrap & Verification Script
 * Discovers real metadata catalogues from no-cost official APIs and ingests
 * priority macroeconomic observations into the persistent SQLite store.
 *
 * Run: npx tsx server/scripts/economiaBootstrap.ts
 */
import {
  checkAllProvidersHealth,
  ensureEconomiaInitialized,
  getCountryDetail,
  runPriorityObservationIngestion,
  runProviderDiscovery,
} from '../services/economia/economiaService.ts';
import { getGlobalTotals, listProviders } from '../services/economia/economiaStore.ts';

async function main() {
  const start = Date.now();
  console.log('[Economia Bootstrap] Initializing SQLite store & provider registry...');
  ensureEconomiaInitialized();

  console.log('[Economia Bootstrap] Running live health checks across all 8 official adapters...');
  const health = await checkAllProvidersHealth();
  for (const r of health.results) {
    console.log(`  - ${r.name}: ${r.ok ? 'OK' : 'FAIL'} (${r.status}, ${r.latencyMs}ms) — ${r.message}`);
  }

  console.log('\n[Economia Bootstrap] Discovering World Bank countries, datasets, and full indicator catalogue...');
  try {
    const wb = await runProviderDiscovery('world_bank', { maxPages: 32, pageSize: 1000 });
    console.log(`  ✓ World Bank discovery: discovered=${wb.discovered}, validated=${wb.validated}, totalAvailable=${wb.totalAvailable ?? '?'}, truncated=${wb.truncated ?? false}`);
  } catch (err) {
    console.error(`  ✗ World Bank discovery failed: ${(err as Error).message}`);
  }

  const secondaryProviders = ['imf', 'who_gho', 'ilostat', 'un_sdg', 'eurostat', 'oecd'];
  for (const pid of secondaryProviders) {
    console.log(`[Economia Bootstrap] Discovering catalogue for ${pid}...`);
    try {
      const res = await runProviderDiscovery(pid);
      console.log(`  ✓ ${pid}: discovered=${res.discovered}, validated=${res.validated}`);
    } catch (err) {
      console.error(`  ✗ ${pid} failed: ${(err as Error).message}`);
    }
  }

  console.log('\n[Economia Bootstrap] Ingesting priority macroeconomic time series (World Bank + IMF + Eurostat)...');
  for (const pid of ['world_bank', 'imf', 'eurostat']) {
    try {
      const res = await runPriorityObservationIngestion(pid);
      console.log(
        `  ✓ ${pid} ingestion: series=${res.seriesUpserted}, observations=${res.observationsUpserted}, rejected=${res.rejected}, failedIndicators=${res.failedIndicators.length}`
      );
      if (res.failedIndicators.length > 0) {
        console.log(`    failed codes: ${res.failedIndicators.join(', ')}`);
      }
    } catch (err) {
      console.error(`  ✗ ${pid} ingestion failed: ${(err as Error).message}`);
    }
  }

  const totals = getGlobalTotals();
  console.log('\n=== ECONOMIA DATABASE TOTALS ===');
  console.log(JSON.stringify(totals, null, 2));

  console.log('\n=== PROVIDER COVERAGE ===');
  for (const p of listProviders()) {
    console.log(
      `  ${p.id.padEnd(16)} | ${p.status.padEnd(25)} | ds=${p.datasetsCount} | ind=${p.indicatorsCount} | ser=${p.seriesCount} | obs=${p.observationsCount}`
    );
  }

  console.log('\n=== AUSTRALIA VERIFICATION ===');
  const aus = getCountryDetail('australia');
  if (aus) {
    console.log(`  Entity: ${aus.entity.name} (${aus.entity.iso3}) | type=${aus.entity.entityType} | numeric=${aus.entity.isoNumeric}`);
    console.log(`  Coverage: datasets=${aus.coverage.datasetsCount}, indicators=${aus.coverage.indicatorsCount}, series=${aus.coverage.seriesCount}, obs=${aus.coverage.observationsCount}`);
    for (const m of aus.headlineMetrics) {
      console.log(`    ${m.sourceIndicatorId}: ${m.value ?? 'N/A'} ${m.unit ?? ''} (${m.period ?? '—'}) [${m.providerName}]`);
    }
  }

  console.log(`\n[Economia Bootstrap] Completed in ${((Date.now() - start) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error('[Economia Bootstrap] Fatal error:', err);
  process.exit(1);
});
