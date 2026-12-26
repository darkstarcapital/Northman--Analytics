/**
 * NorthMan Economia — Lightweight Authenticated Provider Health Check Script
 *
 * Tests FAOSTAT, WTO Timeseries API v1, and UN Comtrade (free registered tier only)
 * using small read-only metadata/sample probes.
 * - Never prints or logs API keys, passwords, or Bearer tokens.
 * - Never starts bulk ingestion or writes to production observation tables.
 *
 * Run: npx tsx server/scripts/economiaCheckProviders.ts
 */
import { faostatAdapter, getFaostatAuthMode } from '../services/economia/providers/faostatAdapter.ts';
import { unComtradeAdapter } from '../services/economia/providers/unComtradeAdapter.ts';
import { wtoAdapter } from '../services/economia/providers/wtoAdapter.ts';

async function main() {
  console.log('[Economia Provider Check] Starting lightweight health checks (no bulk ingestion)...');
  console.log(`  - FAOSTAT auth mode: ${getFaostatAuthMode()}`);

  const results = await Promise.all([
    faostatAdapter.checkHealth().then((r) => ({ id: 'faostat', ...r })),
    wtoAdapter.checkHealth().then((r) => ({ id: 'wto', ...r })),
    unComtradeAdapter.checkHealth().then((r) => ({ id: 'un_comtrade', ...r })),
  ]);

  for (const r of results) {
    console.log(
      `  [${r.ok ? 'PASS' : 'FAIL'}] ${r.id} | status=${r.status} | latency=${r.latencyMs}ms | ${r.message}`
    );
  }
}

main().catch((err) => {
  console.error('[Economia Provider Check] Error:', (err as Error).message);
  process.exit(1);
});
