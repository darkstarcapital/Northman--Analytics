import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  cancelCampaign,
  getCampaignAudit,
  getCampaignStatus,
  launchCampaignInBackground,
  pauseCampaign,
  planCampaign,
  recoverUnfinishedCampaignOnStartup,
  resumeCampaign,
  retryEligibleCampaignFailures,
  startCampaign,
} from './economiaCampaign.ts';
import {
  buildCampaignTasks,
  buildUniversalCampaignTasks,
  scoreUniversalIndicatorCandidate,
  UNAVAILABLE_PROVIDERS,
} from './economiaCampaignRegistry.ts';
import {
  _resetLazyFetchStateForTests,
  ensureEconomiaInitialized,
  lazyFetchIndicatorIfMissing,
} from './economiaService.ts';
import {
  acquireCampaignLock,
  closeEconomiaDb,
  createCampaignRecord,
  getCampaignTasks,
  getCatalogIndicatorsForUniversalPlanning,
  getEconomiaDb,
  getGlobalTotals,
  getIndicatorById,
  getSeriesById,
  insertCampaignTasks,
  listProviders,
  releaseCampaignLock,
  updateCampaignRecord,
  updateCampaignTask,
  upsertEntities,
  upsertIndicators,
  upsertObservationBatches,
  upsertProviders,
} from './economiaStore.ts';
import { ALL_PROVIDER_METAS } from './providers/registry.ts';
import { EconomiaHttpError } from './httpClient.ts';
import { parseIlostatCsvLine, parseIlostatObservationCsv } from './providers/ilostatAdapter.ts';
import { normalizeUnSdgObservationRows } from './providers/unStatsAdapter.ts';
import { parseWhoObservationRows } from './providers/whoAdapter.ts';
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

test('Universal planner dynamically reads discovered catalogue, prioritises unpopulated indicators, and excludes unavailable providers', async () => {
  await withTempDb(() => {
    upsertIndicators([
      makeIndicatorMeta('world_bank', 'CUSTOM.CPI.INFLATION.YOY', '%'),
      makeIndicatorMeta('world_bank', 'CUSTOM.DEBT.GDP.PCT', '% of GDP'),
      makeIndicatorMeta('who_gho', 'WHOSIS_CUSTOM_001', 'years'),
      makeIndicatorMeta('oecd', 'OECD.META.ONLY', 'index'),
      makeIndicatorMeta('bis', 'BIS.OUTAGE.ONLY', 'index'),
      makeIndicatorMeta('un_comtrade', 'COMTRADE.CRED.ONLY', 'USD'),
    ]);
    // Populate one indicator so it ranks below unpopulated peers
    upsertObservationBatches([
      makeObsBatch('world_bank', 'CUSTOM.DEBT.GDP.PCT', 'IND', [{ period: '2023', valueNum: 82.4 }]),
    ]);

    const unpopulated = getCatalogIndicatorsForUniversalPlanning({
      providerIds: ['world_bank', 'who_gho'],
      unpopulatedOnly: true,
    });
    assert.ok(unpopulated.some((c) => c.sourceIndicatorId === 'CUSTOM.CPI.INFLATION.YOY'));
    assert.ok(unpopulated.some((c) => c.sourceIndicatorId === 'WHOSIS_CUSTOM_001'));
    assert.ok(!unpopulated.some((c) => c.sourceIndicatorId === 'CUSTOM.DEBT.GDP.PCT'));

    const plan = planCampaign('universal', { maxCatalog: 80 });
    assert.equal(plan.profile, 'universal');
    assert.ok(plan.byTaskType.observations > 0);
    // Excluded providers must never receive observation tasks
    const obsProviders = plan.byProvider.filter((p) => p.observationTasks > 0).map((p) => p.providerId);
    assert.ok(!obsProviders.includes('bis'));
    assert.ok(!obsProviders.includes('oecd'));
    assert.ok(!obsProviders.includes('un_comtrade'));
    assert.ok(!obsProviders.includes('wto'));
    assert.ok(!obsProviders.includes('faostat'));

    // OECD stays metadata discovery only
    const oecdPlan = plan.byProvider.find((p) => p.providerId === 'oecd');
    assert.equal(oecdPlan?.observationTasks, 0);

    // Unpopulated custom indicator must outrank populated custom indicator of same provider
    const unpopScore = scoreUniversalIndicatorCandidate({
      id: 'world_bank:CUSTOM.CPI.INFLATION.YOY',
      providerId: 'world_bank',
      datasetId: null,
      sourceIndicatorId: 'CUSTOM.CPI.INFLATION.YOY',
      title: 'Consumer Price Inflation (YoY %)',
      categoryId: 'inflation-prices',
      frequency: 'Annual',
      unit: '%',
      description: 'Annual CPI inflation',
      isPopulated: false,
      seriesCount: 0,
      observationsCount: 0,
      lastRetrievedAt: null,
    });
    const popScore = scoreUniversalIndicatorCandidate({
      id: 'world_bank:CUSTOM.DEBT.GDP.PCT',
      providerId: 'world_bank',
      datasetId: null,
      sourceIndicatorId: 'CUSTOM.DEBT.GDP.PCT',
      title: 'Government Debt (% of GDP)',
      categoryId: 'public-finance',
      frequency: 'Annual',
      unit: '% of GDP',
      description: 'Public debt ratio',
      isPopulated: true,
      seriesCount: 1,
      observationsCount: 1,
      lastRetrievedAt: null,
    });
    assert.ok(unpopScore.score > popScore.score);

    // Verify dynamic buildUniversalCampaignTasks picks up non-curated DB indicator
    const tasks = buildUniversalCampaignTasks(unpopulated, {
      providerFilter: ['world_bank', 'who_gho'],
      includeDiscovery: false,
      maxCatalog: 60,
    });
    assert.ok(tasks.some((t) => t.indicatorCode === 'CUSTOM.CPI.INFLATION.YOY'));
  });
});

test('Universal campaign executes phased discovery-to-ingestion expansion and reaches reporting phase', async () => {
  await withTempDb(async () => {
    const phasesSeen = new Set<string>();
    let discoveredFlag = false;

    const res = await startCampaign({
      profile: 'universal',
      providerFilter: ['world_bank'],
      includeDiscovery: true,
      maxCatalog: 60,
      maxTasks: 5,
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 2,
        message: 'ok',
      }),
      _discoveryOverride: async () => {
        discoveredFlag = true;
        upsertIndicators([makeIndicatorMeta('world_bank', 'UNIV.NEW.DISC', 'USD')]);
        return { discovered: 1, validated: 1 };
      },
      _catalogOverride: () =>
        discoveredFlag
          ? [
              {
                id: 'world_bank:UNIV.NEW.DISC',
                providerId: 'world_bank',
                datasetId: null,
                sourceIndicatorId: 'UNIV.NEW.DISC',
                title: 'Newly Discovered GDP Indicator',
                categoryId: 'national-accounts',
                frequency: 'Annual',
                unit: 'USD',
                description: null,
                isPopulated: false,
                seriesCount: 0,
                observationsCount: 0,
                lastRetrievedAt: null,
              },
            ]
          : [],
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code, 'USD'),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 100.5 }]),
      ],
      onProgress: (ev) => {
        const cur = getCampaignStatus(ev.campaignId).latestCampaign?.phase;
        if (cur) phasesSeen.add(cur);
      },
    });

    assert.equal(res.campaign.phase, 'reporting');
    assert.ok(phasesSeen.has('provider_verification'));
    assert.ok(phasesSeen.has('catalogue_discovery'));
    assert.ok(phasesSeen.has('observation_ingestion'));
    assert.ok(res.campaign.totalTasks > 0);
  });
});

test('permanent HTTP 400 fails only that indicator without tripping provider isolation; HTTP 403 isolates provider immediately', async () => {
  assert.equal(new EconomiaHttpError('who_gho', 400, 'Bad Request').isPermanent, true);
  assert.equal(new EconomiaHttpError('imf', 403, 'Forbidden').isPermanent, true);
  assert.equal(new EconomiaHttpError('imf', 429, 'Too Many Requests').isPermanent, false);
  assert.equal(new EconomiaHttpError('bis', 503, 'Unavailable').isPermanent, false);

  await withTempDb(async () => {
    const res = await startCampaign({
      profile: 'core',
      providerFilter: ['world_bank', 'imf'],
      includeDiscovery: false,
      maxTasks: 10,
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => {
        if (providerId === 'world_bank' && sourceIndicatorId === 'NY.GDP.MKTP.CD') {
          throw new EconomiaHttpError('world_bank', 400, 'Invalid $top value');
        }
        if (providerId === 'imf') {
          throw new EconomiaHttpError('imf', 403, 'Access forbidden');
        }
        return [makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 6.8 }])];
      },
    });

    // Healthy WB indicators after the 400 must still succeed
    assert.ok(res.campaign.recordsInserted >= 2);
    assert.ok(res.tasksFailed >= 1);
    const status = getCampaignStatus(res.campaign.id);
    const failed400 = status.recentTasks.find(
      (t) => t.providerId === 'world_bank' && t.indicatorCode === 'NY.GDP.MKTP.CD'
    );
    assert.ok(failed400?.errorDetails?.includes('permanent request error'));
  });
});

test('storage-limit and memory-limit safeguards persist exact stop statuses', async () => {
  await withTempDb(async () => {
    const storageStop = await startCampaign({
      profile: 'universal',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      _storageOverride: () => ({
        dbPath: '/tmp/fake.sqlite',
        directory: '/tmp',
        dbBytes: 375 * 1024 * 1024,
        walBytes: 12 * 1024 * 1024,
        shmBytes: 0,
        totalEconomiaBytes: 387 * 1024 * 1024,
        dataDirTotalBytes: 387 * 1024 * 1024,
        otherDataDirBytes: 0,
        freeBytes: 80 * 1024 * 1024,
        maxDbBytes: 380 * 1024 * 1024,
        minFreeBytes: 96 * 1024 * 1024,
        utilizationPctOfCap: 101.8,
        status: 'critical',
        canIngest: false,
        reason: 'Storage cap reached',
      }),
    });
    assert.equal(storageStop.status, 'stopped_by_storage_limit');
    assert.equal(storageStop.campaign.status, 'stopped_by_storage_limit');
    assert.equal(storageStop.tasksAttempted, 0);

    const memoryStop = await startCampaign({
      profile: 'universal',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      maxRssMb: 100,
      _rssBytesOverride: () => 180 * 1024 * 1024,
    });
    assert.equal(memoryStop.status, 'stopped_by_memory_limit');
    assert.equal(memoryStop.campaign.status, 'stopped_by_memory_limit');
    assert.equal(memoryStop.tasksAttempted, 0);
  });
});

test('vintage revisions, unit/currency preservation, partial-batch range recomputation, and DB audit reconciliation', async () => {
  await withTempDb(async () => {
    upsertIndicators([makeIndicatorMeta('world_bank', 'NY.GDP.CURR', 'Current USD')]);

    // First insert 2020-2022 in USD with official + forecast + revised statuses
    upsertObservationBatches([
      {
        series: {
          id: 'world_bank:NY.GDP.CURR:ind',
          indicatorId: 'world_bank:NY.GDP.CURR',
          entityId: 'ind',
          providerId: 'world_bank',
          sourceSeriesId: 'NY.GDP.CURR.IND',
          title: 'GDP — India',
          frequency: 'Annual',
          unit: 'Current USD',
          currency: 'USD',
          seasonalAdjustment: null,
          methodology: null,
          dimensions: {},
          rightsClassification: 'open_redistribution',
          canExport: true,
          attributionText: 'Source: World Bank',
        },
        observations: [
          {
            period: '2020',
            periodSort: 20200000,
            valueNum: 2.67e12,
            valueText: null,
            unit: 'Current USD',
            currency: 'USD',
            statusFlag: 'official',
            obsFlags: null,
            publicationDate: null,
            vintageId: '2024-Q1',
          },
          {
            period: '2022',
            periodSort: 20220000,
            valueNum: 3.35e12,
            valueText: null,
            unit: 'Current USD',
            currency: 'USD',
            statusFlag: 'revised',
            obsFlags: 'R',
            publicationDate: null,
            vintageId: '2024-Q1',
          },
          {
            period: '2026',
            periodSort: 20260000,
            valueNum: 4.2e12,
            valueText: null,
            unit: 'Current USD',
            currency: 'USD',
            statusFlag: 'forecast',
            obsFlags: 'F',
            publicationDate: null,
            vintageId: '2024-Q1',
          },
        ],
      },
    ]);

    // Partial batch update containing only 2021 — must NOT shrink series earliest/latest range!
    upsertObservationBatches([
      {
        series: {
          id: 'world_bank:NY.GDP.CURR:ind',
          indicatorId: 'world_bank:NY.GDP.CURR',
          entityId: 'ind',
          providerId: 'world_bank',
          sourceSeriesId: 'NY.GDP.CURR.IND',
          title: 'GDP — India',
          frequency: 'Annual',
          unit: 'Current USD',
          currency: 'USD',
          seasonalAdjustment: null,
          methodology: null,
          dimensions: {},
          rightsClassification: 'open_redistribution',
          canExport: true,
          attributionText: 'Source: World Bank',
        },
        observations: [
          {
            period: '2021',
            periodSort: 20210000,
            valueNum: 3.15e12,
            valueText: null,
            unit: 'Current USD',
            currency: 'USD',
            statusFlag: 'estimate',
            obsFlags: 'E',
            publicationDate: null,
            vintageId: '2024-Q1',
          },
          // Also a newer vintage revision for 2022 must coexist cleanly
          {
            period: '2022',
            periodSort: 20220000,
            valueNum: 3.39e12,
            valueText: null,
            unit: 'Current USD',
            currency: 'USD',
            statusFlag: 'revised',
            obsFlags: 'R',
            publicationDate: null,
            vintageId: '2024-Q4',
          },
        ],
      },
    ]);

    const series = getSeriesById('world_bank:NY.GDP.CURR:ind');
    assert.equal(series?.unit, 'Current USD');
    assert.equal(series?.currency, 'USD');
    assert.equal(series?.earliestPeriod, '2020');
    assert.equal(series?.latestPeriod, '2026');
    assert.equal(series?.observationsCount, 5);

    const audit = getCampaignAudit();
    assert.equal(audit.observationCounts.observationsPersisted, 5);
    assert.equal(audit.observationCounts.duplicateObservations, 0);
    assert.equal(audit.observationCounts.byStatusFlag.official, 1);
    assert.equal(audit.observationCounts.byStatusFlag.estimate, 1);
    assert.equal(audit.observationCounts.byStatusFlag.revised, 2);
    assert.equal(audit.observationCounts.byStatusFlag.forecast, 1);
  });
});

test('WHO GHO parser filters non-country/non-both-sex rows, preserves nulls, and marks statusFlag unknown', () => {
  const batches = parseWhoObservationRows(
    [
      { SpatialDim: 'IND', SpatialDimType: 'COUNTRY', TimeDim: 2021, NumericValue: 67.2, Dim1Type: 'SEX', Dim1: 'SEX_BTSX' },
      { SpatialDim: 'IND', SpatialDimType: 'COUNTRY', TimeDim: 2022, NumericValue: null, Dim1Type: 'SEX', Dim1: 'SEX_BTSX' },
      { SpatialDim: 'IND', SpatialDimType: 'COUNTRY', TimeDim: 2021, NumericValue: 69.0, Dim1Type: 'SEX', Dim1: 'SEX_FMLE' },
      { SpatialDim: 'SEAR', SpatialDimType: 'REGION', TimeDim: 2021, NumericValue: 71.0, Dim1Type: 'SEX', Dim1: 'SEX_BTSX' },
    ],
    'WHOSIS_000001',
    { startYear: 2020, endYear: 2023 }
  );

  assert.equal(batches.length, 1);
  assert.equal(batches[0].series.entityId, 'ind');
  assert.equal(batches[0].observations.length, 2);
  assert.equal(batches[0].observations[0].valueNum, 67.2);
  assert.equal(batches[0].observations[0].statusFlag, 'unknown');
  assert.equal(batches[0].observations[1].valueNum, null);
});

test('continuous Universal ingestion processes multiple sequential batches beyond batchSize until exhausted with zero duplicates', async () => {
  await withTempDb(async () => {
    const codes = ['WAVE.IND.1', 'WAVE.IND.2', 'WAVE.IND.3', 'WAVE.IND.4', 'WAVE.IND.5'];
    upsertIndicators(codes.map((c) => makeIndicatorMeta('world_bank', c, 'USD')));

    const fetchedCodes: string[] = [];
    const res = await startCampaign({
      profile: 'universal',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      batchSize: 2,
      continuous: true,
      unpopulatedOnly: true,
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code, 'USD'),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => {
        fetchedCodes.push(sourceIndicatorId);
        return [
          makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 42 }]),
        ];
      },
    });

    assert.equal(res.status, 'completed');
    // Must ingest all 5 indicators across sequential batches of 2 (not capped at 2)
    for (const code of codes) {
      assert.ok(fetchedCodes.includes(code), `Expected ${code} to be ingested in continuous waves`);
    }
    const uniqueFetched = new Set(fetchedCodes);
    assert.equal(uniqueFetched.size, fetchedCodes.length, 'No indicator should be duplicated across waves');
    assert.ok(fetchedCodes.length >= codes.length);

    const audit = getCampaignAudit(res.campaign.id);
    assert.equal(audit.observationCounts.duplicateObservations, 0);
    assert.equal(audit.observationCounts.observationsPersisted, fetchedCodes.length);

    const status = getCampaignStatus(res.campaign.id);
    assert.equal(status.batchSize, 2);
    assert.ok((status.currentBatch ?? 0) >= 3);
    assert.equal(status.taskCounts?.failed, 0);
    assert.ok((status.taskCounts?.completed ?? 0) >= 6); // 1 health + 5 obs
  });
});

test('continuous Universal ingestion resumes truncated discovery pages automatically across waves', async () => {
  await withTempDb(async () => {
    let discCalls = 0;
    const res = await startCampaign({
      profile: 'universal',
      providerFilter: ['world_bank'],
      includeDiscovery: true,
      batchSize: 10,
      continuous: true,
      maxDiscoveryWaves: 4,
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _discoveryOverride: async () => {
        discCalls += 1;
        const code = `DISC.PAGE.${discCalls}`;
        upsertIndicators([makeIndicatorMeta('world_bank', code, 'USD')]);
        return {
          discovered: 1,
          validated: 1,
          truncated: discCalls < 2,
          stoppedEarly: false,
        };
      },
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code, 'USD'),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 10 }]),
      ],
    });

    assert.equal(discCalls, 2);
    assert.equal(res.status, 'completed');
    const totals = getGlobalTotals();
    assert.ok(totals.indicatorsWithObservationsCount >= 2);
  });
});

test('recoverUnfinishedCampaignOnStartup resumes only running campaigns and skips paused/cancelled/limit-stopped', async () => {
  await withTempDb(async () => {
    // Seed a paused campaign — must NOT auto-resume
    createCampaignRecord({ id: 'cmp_paused_1', profile: 'universal', phase: 'observation_ingestion', totalTasks: 1, options: {} });
    updateCampaignRecord('cmp_paused_1', { status: 'paused' });
    let rec = recoverUnfinishedCampaignOnStartup();
    assert.equal(rec.recovered, false);

    // Seed a storage-limit stopped campaign — must NOT auto-resume
    createCampaignRecord({ id: 'cmp_storage_1', profile: 'universal', phase: 'observation_ingestion', totalTasks: 1, options: {} });
    updateCampaignRecord('cmp_storage_1', { status: 'stopped_by_storage_limit' });
    rec = recoverUnfinishedCampaignOnStartup();
    assert.equal(rec.recovered, false);

    // Seed a cancelled campaign — must NOT auto-resume
    createCampaignRecord({ id: 'cmp_cancel_1', profile: 'universal', phase: 'observation_ingestion', totalTasks: 1, options: {} });
    updateCampaignRecord('cmp_cancel_1', { status: 'cancelled' });
    rec = recoverUnfinishedCampaignOnStartup();
    assert.equal(rec.recovered, false);

    // Seed an explicitly started interrupted 'running' campaign — MUST recover
    upsertIndicators([makeIndicatorMeta('world_bank', 'REC.IND.1', 'USD')]);
    createCampaignRecord({
      id: 'cmp_running_1',
      profile: 'core',
      phase: 'observation_ingestion',
      totalTasks: 1,
      options: { continuous: false, includeDiscovery: false },
    });
    insertCampaignTasks('cmp_running_1', [
      {
        seq: 1,
        priorityScore: 100,
        providerId: 'world_bank',
        taskType: 'observations',
        categoryId: 'national-accounts',
        indicatorCode: 'REC.IND.1',
        entityFilter: null,
        startYear: 2020,
        endYear: 2023,
      },
    ]);
    const tasks = getCampaignTasks('cmp_running_1');
    updateCampaignTask(tasks[0].id, { status: 'running' }); // simulate crash mid-task
    updateCampaignRecord('cmp_running_1', { status: 'running' });

    rec = recoverUnfinishedCampaignOnStartup({
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code, 'USD'),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 99 }]),
      ],
    });
    assert.equal(rec.recovered, true);
    assert.equal(rec.campaignId, 'cmp_running_1');
    const finished = await rec.done;
    assert.equal(finished?.status, 'completed');
    assert.equal(finished?.campaign.recordsInserted, 1);
  });
});

test('retryEligibleCampaignFailures resets transient failures and skips permanent HTTP 400/403 failures', async () => {
  await withTempDb(async () => {
    upsertIndicators([
      makeIndicatorMeta('world_bank', 'RETRY.TRANSIENT', 'USD'),
      makeIndicatorMeta('world_bank', 'RETRY.PERM400', 'USD'),
    ]);
    createCampaignRecord({
      id: 'cmp_retry_1',
      profile: 'core',
      phase: 'reporting',
      totalTasks: 2,
      options: { continuous: false, includeDiscovery: false },
    });
    insertCampaignTasks('cmp_retry_1', [
      {
        seq: 1,
        priorityScore: 100,
        providerId: 'world_bank',
        taskType: 'observations',
        categoryId: 'national-accounts',
        indicatorCode: 'RETRY.TRANSIENT',
        entityFilter: null,
        startYear: 2020,
        endYear: 2023,
      },
      {
        seq: 2,
        priorityScore: 90,
        providerId: 'world_bank',
        taskType: 'observations',
        categoryId: 'national-accounts',
        indicatorCode: 'RETRY.PERM400',
        entityFilter: null,
        startYear: 2020,
        endYear: 2023,
      },
    ]);
    const tasks = getCampaignTasks('cmp_retry_1');
    updateCampaignTask(tasks[0].id, { status: 'failed', errorDetails: 'HTTP 503 Service Unavailable' });
    updateCampaignTask(tasks[1].id, { status: 'failed', errorDetails: 'HTTP 400 permanent request error (not retried)' });
    updateCampaignRecord('cmp_retry_1', { status: 'failed', failedTasks: 2 });

    const preStatus = getCampaignStatus('cmp_retry_1');
    assert.equal(preStatus.retryableFailedTasksCount, 1);
    assert.equal(preStatus.permanentFailedTasksCount, 1);

    const retry = retryEligibleCampaignFailures('cmp_retry_1', {
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code, 'USD'),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 55 }]),
      ],
    });
    assert.equal(retry.resetCount, 1);
    assert.equal(retry.permanentSkippedCount, 1);
    assert.equal(retry.launched, true);

    const done = await retry.done;
    assert.equal(done?.campaign.recordsInserted, 1);
    const afterTasks = getCampaignTasks('cmp_retry_1');
    assert.equal(afterTasks.find((t) => t.indicatorCode === 'RETRY.TRANSIENT')?.status, 'completed');
    assert.equal(afterTasks.find((t) => t.indicatorCode === 'RETRY.PERM400')?.status, 'failed');
  });
});

test('launchCampaignInBackground acquires lock synchronously, blocks duplicates, and finishes outside HTTP lifecycle', async () => {
  await withTempDb(async () => {
    upsertIndicators([makeIndicatorMeta('world_bank', 'BG.IND.1', 'USD')]);
    const first = launchCampaignInBackground({
      profile: 'universal',
      providerFilter: ['world_bank'],
      includeDiscovery: false,
      batchSize: 5,
      continuous: true,
      _healthOverride: async () => ({
        ok: true,
        status: 'verified_live',
        latencyMs: 1,
        message: 'ok',
      }),
      _metaOverride: async (providerId, code) => makeIndicatorMeta(providerId, code, 'USD'),
      _fetchOverride: async ({ providerId, sourceIndicatorId }) => [
        makeObsBatch(providerId, sourceIndicatorId, 'IND', [{ period: '2023', valueNum: 12.3 }]),
      ],
    });

    assert.equal(first.accepted, true);
    assert.equal(first.lock.active, true);
    assert.ok(first.campaignId);

    // Concurrent launch must be blocked immediately
    const second = launchCampaignInBackground({
      profile: 'universal',
      providerFilter: ['world_bank'],
    });
    assert.equal(second.accepted, false);
    assert.equal(second.lockBlocked, true);

    const res = await first.done;
    assert.equal(res?.status, 'completed');
    assert.equal(getCampaignStatus(first.campaignId!).lock.active, false);
  });
});

test('listProviders separates operational states accurately and getIndicatorById provides honest unavailableReason', async () => {
  await withTempDb(() => {
    upsertIndicators([
      makeIndicatorMeta('who_gho', 'WHO.EMPTY.1', 'years'),
      makeIndicatorMeta('oecd', 'OECD.META.1', 'index'),
      makeIndicatorMeta('bis', 'BIS.EMPTY.1', 'index'),
      makeIndicatorMeta('un_comtrade', 'COMTRADE.EMPTY.1', 'USD'),
      makeIndicatorMeta('world_bank', 'WB.POP.1', 'USD'),
    ]);
    upsertObservationBatches([
      makeObsBatch('world_bank', 'WB.POP.1', 'IND', [{ period: '2023', valueNum: 100 }]),
    ]);

    const providers = listProviders();
    const byId = new Map(providers.map((p) => [p.id, p]));

    assert.equal(byId.get('world_bank')?.operationalState, 'observations_ingested');
    assert.equal(byId.get('world_bank')?.observationIngestionSuccessful, true);

    // WHO with 0 obs must NOT be reported as observations_ingested
    assert.equal(byId.get('who_gho')?.operationalState, 'ready_for_ingestion');
    assert.equal(byId.get('who_gho')?.observationIngestionSuccessful, false);
    assert.equal(byId.get('who_gho')?.observationRetrievalSupported, true);

    assert.equal(byId.get('oecd')?.operationalState, 'metadata_only');
    assert.equal(byId.get('oecd')?.metadataOnly, true);

    assert.equal(byId.get('bis')?.operationalState, 'temporarily_unavailable');
    assert.equal(byId.get('un_comtrade')?.operationalState, 'requires_credentials');
    assert.equal(byId.get('wto')?.operationalState, 'requires_credentials');
    assert.equal(byId.get('faostat')?.operationalState, 'requires_credentials');

    const wbInd = getIndicatorById('world_bank:WB.POP.1');
    assert.equal(wbInd?.seriesWithObservationsCount, 1);
    assert.ok(!wbInd?.unavailableReason);

    const oecdInd = getIndicatorById('oecd:OECD.META.1');
    assert.equal(oecdInd?.seriesWithObservationsCount, 0);
    assert.ok(oecdInd?.unavailableReason && oecdInd.unavailableReason.length > 10);

    const whoInd = getIndicatorById('who_gho:WHO.EMPTY.1');
    assert.equal(whoInd?.seriesWithObservationsCount, 0);
    assert.ok(whoInd?.unavailableReason && whoInd.unavailableReason.length > 10);
  });
});

