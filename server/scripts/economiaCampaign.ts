/**
 * Unified NorthMan Economia Master Global Data Ingestion Engine CLI.
 *
 * Single command to initiate Core Global campaign:
 *   npx tsx server/scripts/economiaCampaign.ts start --profile=core
 *
 * Subcommands: plan | start | resume | pause | cancel | status
 */

import {
  cancelCampaign,
  formatCampaignReport,
  getCampaignStatus,
  pauseCampaign,
  planCampaign,
  resumeCampaign,
  startCampaign,
} from '../services/economia/economiaCampaign.ts';
import { closeEconomiaDb } from '../services/economia/economiaStore.ts';
import type { EconomiaCampaignProfile } from '../../src/types/economia.ts';

function parseArgs(argv: string[]) {
  const command = (argv[0] ?? 'status').trim().toLowerCase();
  const flags: Record<string, string | boolean> = {};
  for (const raw of argv.slice(1)) {
    if (!raw.startsWith('--')) continue;
    const eq = raw.indexOf('=');
    if (eq === -1) {
      flags[raw.slice(2)] = true;
    } else {
      flags[raw.slice(2, eq)] = raw.slice(eq + 1);
    }
  }
  return { command, flags };
}

function parseOptionalInt(val: string | boolean | undefined): number | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
}

function parseOptionalList(val: string | boolean | undefined): string[] | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const asJson = Boolean(flags.json);
  const rawProfile = typeof flags.profile === 'string' ? flags.profile.toLowerCase() : 'core';
  const profile: EconomiaCampaignProfile = rawProfile === 'extended' ? 'extended' : 'core';
  const campaignId = typeof flags.id === 'string' ? flags.id.trim() : undefined;

  const commonOpts = {
    profile,
    campaignId,
    providerFilter: parseOptionalList(flags.provider),
    entityFilter: parseOptionalList(flags.country),
    startYear: parseOptionalInt(flags['start-year']),
    endYear: parseOptionalInt(flags['end-year']),
    maxTasks: parseOptionalInt(flags['max-tasks']),
    maxSeconds: parseOptionalInt(flags['max-seconds']),
    maxDbMb: parseOptionalInt(flags['max-db-mb']),
    minFreeMb: parseOptionalInt(flags['min-free-mb']),
    maxRssMb: parseOptionalInt(flags['max-rss-mb']),
    includeDiscovery: flags['no-discovery'] ? false : true,
    dryRun: Boolean(flags['dry-run']),
  };

  if (command === 'plan') {
    const plan = planCampaign(profile, commonOpts);
    if (asJson) {
      console.log(JSON.stringify(plan, null, 2));
      return;
    }
    const mb = (n: number) => `${(n / (1024 * 1024)).toFixed(1)} MB`;
    console.log(`=== NorthMan Economia Campaign Plan (${plan.profile.toUpperCase()}) ===`);
    console.log(`Total tasks: ${plan.totalTasks} (health=${plan.byTaskType.health ?? 0}, discovery=${plan.byTaskType.discovery ?? 0}, observations=${plan.byTaskType.observations ?? 0})`);
    console.log('\nBy Provider:');
    for (const p of plan.byProvider) {
      console.log(
        `  - ${p.providerId.padEnd(14)} tasks=${String(p.tasks).padStart(2)} obs=${String(p.observationTasks).padStart(2)} alreadyPopulated=${String(p.alreadyPopulated).padStart(2)}${p.skipReason ? `  [${p.skipReason}]` : ''}`
      );
    }
    console.log('\nBy Category (observation tasks):');
    for (const c of plan.byCategory) {
      console.log(`  - ${c.categoryId.padEnd(26)} ${c.tasks}`);
    }
    console.log('\nUnavailable / Excluded Providers:');
    for (const u of plan.unavailableProviders) {
      console.log(`  - ${u.providerId.padEnd(16)} ${u.reason}`);
    }
    console.log(
      `\nStorage: DB=${mb(plan.storage.dbBytes)} WAL=${mb(plan.storage.walBytes)} Total=${mb(plan.storage.totalEconomiaBytes)} / ${mb(plan.storage.maxDbBytes)} (${plan.storage.utilizationPctOfCap}%) | Free=${plan.storage.freeBytes !== null ? mb(plan.storage.freeBytes) : 'unknown'} | Est. remaining obs=${plan.storage.estimatedRemainingObservations?.toLocaleString() ?? 'unknown'}`
    );
    return;
  }

  if (command === 'status') {
    const status = getCampaignStatus(campaignId);
    console.log(asJson ? JSON.stringify(status, null, 2) : formatCampaignReport(status));
    return;
  }

  if (command === 'pause') {
    const updated = pauseCampaign(campaignId);
    if (!updated) {
      console.error('No active or resumable campaign found to pause.');
      process.exitCode = 1;
      return;
    }
    console.log(asJson ? JSON.stringify(updated, null, 2) : `Campaign ${updated.id} status set to '${updated.status}'.`);
    return;
  }

  if (command === 'cancel') {
    const updated = cancelCampaign(campaignId);
    if (!updated) {
      console.error('No active or resumable campaign found to cancel.');
      process.exitCode = 1;
      return;
    }
    console.log(asJson ? JSON.stringify(updated, null, 2) : `Campaign ${updated.id} status set to '${updated.status}'.`);
    return;
  }

  if (command === 'start' || command === 'resume') {
    const onProgress = asJson
      ? undefined
      : (ev: { seq: number; total: number; message: string }) => {
          console.log(`[${String(ev.seq).padStart(2, '0')}/${ev.total}] ${ev.message}`);
        };
    const result =
      command === 'resume'
        ? await resumeCampaign({ ...commonOpts, onProgress })
        : await startCampaign({ ...commonOpts, onProgress });
    if (result.lockBlocked) {
      console.error(result.stopReason ?? 'Campaign lock is held by another runner.');
      process.exitCode = 2;
      return;
    }
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log('\n' + formatCampaignReport(getCampaignStatus(result.campaign.id)));
    }
    if (result.status === 'failed') {
      process.exitCode = 1;
    }
    return;
  }

  console.error(
    `Unknown command '${command}'. Usage: npx tsx server/scripts/economiaCampaign.ts <plan|start|resume|pause|cancel|status> [--profile=core|extended] [--dry-run] [--max-tasks=N] [--max-seconds=N] [--provider=id1,id2] [--country=IND,USA] [--start-year=YYYY] [--end-year=YYYY] [--max-db-mb=N] [--min-free-mb=N] [--json]`
  );
  process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(`Economia campaign CLI error: ${(err as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    closeEconomiaDb();
  });
