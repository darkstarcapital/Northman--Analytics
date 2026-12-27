import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  cancelCampaign,
  getCampaignStatus,
  pauseCampaign,
  planCampaign,
  resumeCampaign,
  startCampaign,
} from './economiaCampaign.ts';
import { buildCampaignTasks, UNAVAILABLE_PROVIDERS } from './economiaCampaignRegistry.ts';
import {
  _resetLazyFetchStateForTests,
  ensureEconomiaInitialized,
  lazyFetchIndicatorIfMissing,
} from './economiaService.ts';
import {
  acquireCampaignLock,
  closeEconomiaDb,
  getEconomiaDb,
  getGlobalTotals,
  releaseCampaignLock,
  upsertEntities,
  upsertIndicators,
  upsertObservationBatches,
  upsertProviders,
} from './economiaStore.ts';
import { ALL_PROVIDER_METAS } from './providers/registry.ts';
import { EconomiaHttpError } from './httpClient.ts';
import { parseIlostatCsvLine, parseIlostatObservationCsv } from './providers/ilostatAdapter.ts';
import { normalizeUnSdgObservationRows } from './providers/unStatsAdapter.ts';
import type { DiscoveredIndicator, DiscoveredObservationBatch } from './providers/types.ts';

function withTempDb<T>(fn: (dbPath: string) => Promise<T> | T): Promise<T> {
  const prev = process.env.ECONOMIA_DB_PATH;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'economia-cmp-test-'));
  const dbPath = path.join(dir, 'test.sqlite');
  process.env.ECONOMIA_DB_PATH = dbPath;
  closeEconomiaDb();

  const seed = () => {
    ensureEconomiaInitialized();
    upsertProviders(ALL_PROVIDER_METAS);
    upsertEntities([
      {
        id: 'ind',
        slug: 'india',
        name: 'India',
        iso2: 'IN',
        iso3: 'IND',
        isoNumeric: '356',
        m49Code: '356',
        region: 'South Asia',
        subregion: 'Southern Asia',
        incomeLevel: 'Lower middle income',
        capital: 'New Delhi',
        currencyCode: 'INR',
        currencyName: 'Indian Rupee',
        flagEmoji: '🇮🇳',
        entityType: 'country',
        alternateNames: ['Republic of India'],
        sourceKey: 'world_bank',
        sourceCode: 'IND',
      },
      {
        id: 'aus',
        slug: 'australia',
        name: 'Australia',
        iso2: 'AU',
        iso3: 'AUS',
        isoNumeric: '036',
        m49Code: '036',
        region: 'East Asia & Pacific',
        subregion: 'Australia and New Zealand',
        incomeLevel: 'High income',
        capital: 'Canberra',
        currencyCode: 'AUD',
        currencyName: 'Australian Dollar',
        flagEmoji: '🇦🇺',
        entityType: 'country',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'AUS',
      },
      {
        id: 'deu',
        slug: 'germany',
        name: 'Germany',
        iso2: 'DE',
        iso3: 'DEU',
        isoNumeric: '276',
        m49Code: '276',
        region: 'Europe & Central Asia',
        subregion: 'Western Europe',
        incomeLevel: 'High income',
        capital: 'Berlin',
        currencyCode: 'EUR',
        currencyName: 'Euro',
        flagEmoji: '🇩🇪',
        entityType: 'country',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'DEU',
      },
    ]);
  };

  return (async () => {
    try {
      seed();
      return await fn(dbPath);
    } finally {
      closeEconomiaDb();
      if (prev === undefined) delete process.env.ECONOMIA_DB_PATH;
      else process.env.ECONOMIA_DB_PATH = prev;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup errors
      }
    }
  })();
}

function makeIndicatorMeta(providerId: string, code: string, unit = '%'): DiscoveredIndicator {
  return {
    id: `${providerId}:${code}`,
    providerId,
    datasetId: null,
    sourceIndicatorId: code,
    title: `Test ${code}`,
    description: null,
    unit,
    unitConcept: null,
    categoryId: 'national-accounts',
    subcategory: null,
    frequency: 'Annual',
    comparabilityGroup: null,
    methodology: null,
    limitations: null,
    isModelledEstimate: false,
    sourceUrl: 'https://example.org',
    rightsClassification: 'open_redistribution',
    canPublicDisplay: true,
    canExport: true,
    licenseLabel: 'CC BY 4.0',
    attributionText: `Source: ${providerId}`,
    aliases: [],
    dimensionsAvailable: [],
  };
}

function makeObsBatch(
  providerId: string,
  code: string,
  entityKey: string,
  points: Array<{ period: string; valueNum: number | null }>
): DiscoveredObservationBatch {
  return {
    series: {
      id: `${providerId}:${code}:${entityKey}`,
      indicatorId: `${providerId}:${code}`,
      entityId: entityKey,
      providerId,
      sourceSeriesId: `${code}.${entityKey}`,
      title: `Test ${code} (${entityKey})`,
      frequency: 'Annual',
      unit: '%',
      currency: null,
      seasonalAdjustment: null,
      methodology: null,
      dimensions: {},
      rightsClassification: 'open_redistribution',
      canExport: true,
      attributionText: `Source: ${providerId}`,
    },
    observations: points.map((p) => ({
      period: p.period,
      periodSort: Number(p.period) * 10000,
      valueNum: p.valueNum,
      valueText: null,
      unit: '%',
      currency: null,
      statusFlag: p.valueNum === null ? 'missing' : 'official',
      obsFlags: null,
      publicationDate: null,
      vintageId: 'v1',
    })),
  };
}

test('planCampaign builds core and extended plans with baseline GDP first and honest unavailable list', async () => {
  await withTempDb(() => {
    const core = planCampaign('core');
    assert.ok(core.totalTasks > 20);
    assert.ok(core.byTaskType.observations > 20);
    assert.equal(
      core.unavailableProviders.length,
      UNAVAILABLE_PROVIDERS.length
    );
    assert.ok(core.unavailableProviders.some((p) => p.providerId === 'bis'));
    assert.ok(core.unavailableProviders.some((p) => p.providerId === 'oecd'));

    const obsTasks = buildCampaignTasks('core', { includeDiscovery: false }).filter(
      (t) => t.taskType === 'observations'
    );
    assert.deepEqual(
      obsTasks.slice(0, 3).map((t) => `${t.providerId}:${t.indicatorCode}`),
      [
        'world_bank:NY.GDP.MKTP.CD',
        'world_bank:NY.GDP.MKTP.KD.ZG',
        'world_bank:NY.GDP.PCAP.CD',
      ]
    );

    const ext = planCampaign('extended');
    assert.ok(ext.byTaskType.observations > core.byTaskType.observations);
  });
});

test('startCampaign ingests baseline GDP + multiple providers, tracks nulls honestly, rejects missing country, and is idempotent', async () => {
  await withTempDb(async () => {
    const result = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank', 'imf'],
      includeDiscovery: false,
      maxTasks: 5, // 2 health + 3 baseline WB GDP tasks
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 5,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [
          { period: '2022', valueNum: 6.5 },
          { period: '2023', valueNum: null },
        ]),
        makeObsBatch(providerId, sourceIndicatorId, 'ZZZ', [
          { period: '2023', valueNum: 1.2 },
        ]),
      ],
    });

    assert.equal(result.lockBlocked, false);
    assert.equal(result.tasksCompleted, 5);
    assert.equal(result.tasksFailed, 0);
    assert.equal(result.campaign.recordsInserted, 3); // IND 2022 across 3 baseline indicators
    assert.equal(result.campaign.missingOrNull, 3); // IND 2023 null never coerced to 0
    assert.equal(result.campaign.recordsRejected, 3); // ZZZ invalid country

    // Verify null was never converted to zero
    const db = getEconomiaDb();
    const zeroRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM economia_observations WHERE value_num = 0')
      .get() as { cnt: number };
    assert.equal(zeroRow.cnt, 0);

    // Rerun same baseline task directly to confirm idempotency
    const rerun = upsertObservationBatches([
      makeObsBatch('world_bank', 'NY.GDP.MKTP.CD', 'IND', [
        { period: '2022', valueNum: 6.5 },
      ]),
    ]);
    assert.equal(rerun.inserted, 0);
    assert.equal(rerun.updated, 1);

    const totals = getGlobalTotals();
    assert.equal(totals.indicatorsWithObservationsCount, 3);
    assert.equal(totals.observationsCount, 3);
  });
});

test('missing indicator metadata auto-registers when available and rejects cleanly when absent', async () => {
  await withTempDb(async () => {
    const res = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      maxTasks: 3, // health + 2 baseline indicators
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) =>
        code === 'NY.GDP.MKTP.CD' ? makeIndicatorMeta(providerId, code) : null,
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'AUS', [{ period: '2023', valueNum: 2.1 }]),
      ],
    });

    assert.equal(res.tasksCompleted, 2); // health + NY.GDP.MKTP.CD
    assert.equal(res.tasksFailed, 1); // NY.GDP.MKTP.KD.ZG rejected due to missing metadata
    assert.equal(res.campaign.recordsInserted, 1);
    assert.equal(res.campaign.recordsRejected, 1);
  });
});

test('provider failure isolation and HTTP 429 isolate failing provider without aborting healthy ones', async () => {
  await withTempDb(async () => {
    const res = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank', 'imf'],
      includeDiscovery: false,
      maxTasks: 12,
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => {
        if (providerId === 'imf') {
          throw new EconomiaHttpError('imf', 429, 'Too Many Requests');
        }
        return [makeObsBatch(providerId, sourceIndicatorId, 'DEU', [{ period: '2023', valueNum: 1.5 }])];
      },
    });

    assert.equal(res.lockBlocked, false);
    assert.ok(res.campaign.recordsInserted > 0);
    assert.ok(res.tasksFailed >= 1);
  });
});

test('resumeCampaign picks up after bounded interruption and skips completed tasks', async () => {
  await withTempDb(async () => {
    const first = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      maxTasks: 2, // health + 1st obs task
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 7.1 }]),
      ],
    });
    assert.equal(first.status, 'partial');
    assert.equal(first.tasksCompleted, 2);

    const seen: string[] = [];
    const second = await resumeCampaign({
      campaignId: first.campaign.id,
      maxTasks: 2,
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => {
        seen.push(sourceIndicatorId);
        return [makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 4.2 }])];
      },
    });
    assert.equal(second.resumed, true);
    assert.equal(second.tasksCompleted, 2);
    assert.ok(!seen.includes('NY.GDP.MKTP.CD')); // already completed in first run
    assert.ok(seen.includes('NY.GDP.MKTP.KD.ZG'));
  });
});

test('pauseCampaign and cancelCampaign transition lifecycle cleanly', async () => {
  await withTempDb(async () => {
    const started = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      dryRun: true,
    });
    assert.equal(started.status, 'paused');

    const paused = pauseCampaign(started.campaign.id);
    assert.equal(paused?.status, 'paused');

    const cancelled = cancelCampaign(started.campaign.id);
    assert.equal(cancelled?.status, 'cancelled');

    const status = getCampaignStatus(started.campaign.id);
    assert.equal(status.latestCampaign?.status, 'cancelled');
    assert.equal(status.lock.active, false);
  });
});

test('low-storage safeguard halts ingestion cleanly while preserving existing observations', async () => {
  await withTempDb(async () => {
    upsertIndicators([makeIndicatorMeta('world_bank', 'NY.GDP.MKTP.CD')]);
    upsertObservationBatches([
      makeObsBatch('world_bank', 'NY.GDP.MKTP.CD', 'IND', [{ period: '2023', valueNum: 3.5 }]),
    ]);

    const res = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      _storageOverride: () => ({
        dbPath: '/tmp/fake.sqlite',
        directory: '/tmp',
        dbBytes: 390 * 1024 * 1024,
        walBytes: 0,
        shmBytes: 0,
        totalEconomiaBytes: 390 * 1024 * 1024,
        dataDirTotalBytes: 390 * 1024 * 1024,
        otherDataDirBytes: 0,
        freeBytes: 50 * 1024 * 1024,
        maxDbBytes: 380 * 1024 * 1024,
        minFreeBytes: 96 * 1024 * 1024,
        utilizationPctOfCap: 102.6,
        status: 'critical',
        canIngest: false,
        reason: 'Low available disk space.',
      }),
    });

    assert.equal(res.stoppedEarly, true);
    assert.equal(res.tasksAttempted, 0);
    assert.equal(getGlobalTotals().observationsCount, 1); // preserved
  });
});

test('concurrent campaign DB lock blocks duplicate runners', async () => {
  await withTempDb(async () => {
    const acquired = acquireCampaignLock('owner-a', 'cmp_existing', 60_000);
    assert.equal(acquired.acquired, true);
    try {
      const blocked = await startCampaign({
        profile: 'core',
        providerFilter: ['world_bank'],
        includeDiscovery: false,
      });
      assert.equal(blocked.lockBlocked, true);
      assert.equal(blocked.tasksAttempted, 0);
    } finally {
      releaseCampaignLock('owner-a');
    }
  });
});

test('upsertObservationBatches resolves UN SDG numeric M49 codes', async () => {
  await withTempDb(() => {
    upsertIndicators([makeIndicatorMeta('un_sdg', 'EG_ACS_ELEC')]);
    const stats = upsertObservationBatches([
      makeObsBatch('un_sdg', 'EG_ACS_ELEC', '36', [{ period: '2022', valueNum: 100 }]),
      makeObsBatch('un_sdg', 'EG_ACS_ELEC', '036', [{ period: '2023', valueNum: 100 }]),
      makeObsBatch('un_sdg', 'EG_ACS_ELEC', '356', [{ period: '2022', valueNum: 99 }]),
    ]);
    assert.equal(stats.inserted, 3);
    assert.equal(stats.rejected, 0);
    const db = getEconomiaDb();
    const row = db
      .prepare('SELECT DISTINCT entity_id FROM economia_series WHERE indicator_id = ? ORDER BY entity_id')
      .all('un_sdg:EG_ACS_ELEC') as Array<{ entity_id: string }>;
    assert.deepEqual(
      row.map((r) => r.entity_id),
      ['aus', 'ind']
    );
  });
});

test('ILOSTAT CSV and UN SDG observation normalizers handle values and nulls cleanly', () => {
  assert.deepEqual(parseIlostatCsvLine('AUS,"2023",5.2,"ok"'), ['AUS', '2023', '5.2', 'ok']);

  const csv = [
    'ref_area,time,obs_value,obs_status',
    'AUS,2022,3.7,A',
    'AUS,2023,,M',
    'IND,2022,4.1,E',
  ].join('\n');
  const iloBatches = parseIlostatObservationCsv(csv, {
    code: 'UNE_DEAP_SEX_AGE_RT_A',
    datasetId: 'UNE_DEAP_SEX_AGE_RT_A',
    title: 'Unemployment rate',
    unit: '%',
    currency: null,
    categoryHint: 'unemployment',
    filters: {},
  });
  assert.equal(iloBatches.length, 2);
  const aus = iloBatches.find((b) => b.series.entityId === 'aus');
  assert.equal(aus?.observations.length, 2);
  assert.equal(aus?.observations[0].valueNum, 3.7);
  assert.equal(aus?.observations[1].valueNum, null);

  const sdgBatches = normalizeUnSdgObservationRows(
    [
      {
        geoAreaCode: '36',
        geoAreaName: 'Australia',
        timePeriodStart: 2022,
        value: '100',
        dimensions: { Age: 'ALLAGE', Sex: 'BOTHSEX', Location: 'ALLAREA' },
        attributes: { Units: 'PERCENT' },
        seriesDescription: 'Access to electricity',
      },
      {
        geoAreaCode: '36',
        geoAreaName: 'Australia',
        timePeriodStart: 2022,
        value: '99',
        dimensions: { Age: 'Y15-24', Sex: 'BOTHSEX', Location: 'ALLAREA' },
        attributes: { Units: 'PERCENT' },
        seriesDescription: 'Access to electricity',
      },
    ],
    'EG_ACS_ELEC'
  );
  assert.equal(sdgBatches.length, 1);
  assert.equal(sdgBatches[0].series.entityId, '036');
  assert.equal(sdgBatches[0].observations.length, 1);
  assert.equal(sdgBatches[0].observations[0].valueNum, 100);
});

test('Profile C lazyFetchIndicatorIfMissing enforces negative cache and rate budget', async () => {
  await withTempDb(async () => {
    _resetLazyFetchStateForTests();
    upsertIndicators([makeIndicatorMeta('world_bank', 'LAZY.EMPTY')]);

    let calls = 0;
    const first = await lazyFetchIndicatorIfMissing('world_bank:LAZY.EMPTY', ['IND'], {
      _fetchOverride: async () => {
        calls += 1;
        return [];
      },
    });
    assert.equal(first.fetched, true);
    assert.equal(first.observationsAdded, 0);
    assert.equal(calls, 1);

    const second = await lazyFetchIndicatorIfMissing('world_bank:LAZY.EMPTY', ['IND'], {
      _fetchOverride: async () => {
        calls += 1;
        return [];
      },
    });
    assert.equal(second.cachedNegative, true);
    assert.equal(calls, 1); // negative cached!

    // Exceed rolling 60s budget (12 calls/min)
    let rateLimited = false;
    for (let i = 0; i < 15; i += 1) {
      const id = `LAZY.CAP.${i}`;
      upsertIndicators([makeIndicatorMeta('world_bank', id)]);
      const r = await lazyFetchIndicatorIfMissing(`world_bank:${id}`, ['IND'], {
        _fetchOverride: async () => [],
      });
      if (r.rateLimited) {
        rateLimited = true;
        break;
      }
    }
    assert.equal(rateLimited, true);
  });
});
