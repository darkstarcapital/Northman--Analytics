import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyEconomiaIndicator,
  computePeriodSortKey,
  expandSearchQuery,
} from './economiaCategories.ts';
import {
  classifyWorldBankEntityType,
  isSovereignOrTerritoryType,
  slugifyEntityName,
} from './economiaCountrySeed.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { assertAllowedProviderUrl } from './httpClient.ts';
import {
  buildComparisonWarnings,
  compareCountries,
  compareMultipleIndicators,
  ensureIndicatorMetadataExists,
  getOverviewPayload,
  getRankingsPayload,
  getSourcesPayload,
  getWorldMapPayload,
  neutralizeCsvCell,
  runPriorityObservationIngestion,
} from './economiaService.ts';
import { parseEconomiaAdminEmails } from '../../routes/economiaRoutes.ts';
import {
  areProviderEnvVarsConfigured,
  closeEconomiaDb,
  getEconomiaStorageStats,
  getGlobalTotals,
  getRankingRows,
  getRelatedIndicators,
  getSeriesById,
  getSeriesObservations,
  isTemporaryDirectoryPath,
  listDevelopments,
  upsertDevelopment,
  upsertEntities,
  upsertIndicators,
  upsertObservationBatches,
  upsertProviders,
  verifyEconomiaDbWritable,
} from './economiaStore.ts';
import { ALL_PROVIDER_METAS } from './providers/registry.ts';
import { runEconomiaDatabaseMigration } from './economiaMigration.ts';
import { ensureServerDataInitialized } from '../serverDataInit.ts';
import { IpoSqliteStore } from '../ipoStore.ts';
import { faostatAdapter, getFaostatAuthMode, parseJwtExpiryMs } from './providers/faostatAdapter.ts';
import { assertFreeTierComtradeUrl, unComtradeAdapter } from './providers/unComtradeAdapter.ts';
import { wtoAdapter } from './providers/wtoAdapter.ts';
import {
  mapWorldBankIndicatorRow,
  normalizeWorldBankObservationRow,
} from './providers/worldBankAdapter.ts';
import type { DiscoveredObservationBatch } from './providers/types.ts';

test('classifyEconomiaIndicator maps core macro domains accurately', () => {
  assert.equal(classifyEconomiaIndicator('GDP growth (annual %)'), 'national-accounts');
  assert.equal(classifyEconomiaIndicator('Unemployment, youth total (% of labor force ages 15-24)'), 'labour-markets');
  assert.equal(classifyEconomiaIndicator('Inflation, consumer prices (annual %)'), 'inflation-prices');
  assert.equal(classifyEconomiaIndicator('Central government debt, total (% of GDP)'), 'public-finance');
  assert.equal(classifyEconomiaIndicator('Exports of goods and services (% of GDP)'), 'external-trade');
  assert.equal(classifyEconomiaIndicator('CO2 emissions (metric tons per capita)'), 'environment-resources');
  assert.equal(classifyEconomiaIndicator('Life expectancy at birth, total (years)'), 'social-development');
  assert.equal(classifyEconomiaIndicator('Unclassified exotic statistical series XYZ'), 'additional-statistics');
});

test('expandSearchQuery expands common economic synonyms without dropping core terms', () => {
  const res = expandSearchQuery('jobless youth');
  assert.ok(res.coreTerms.includes('jobless'));
  assert.ok(res.expandedTerms.includes('unemployment'));
  assert.ok(res.expandedTerms.includes('15-24'));
});

test('computePeriodSortKey orders annual, quarterly, monthly, and daily periods chronologically', () => {
  assert.ok(computePeriodSortKey('2024-Q1') < computePeriodSortKey('2024-Q3'));
  assert.ok(computePeriodSortKey('2024-01') < computePeriodSortKey('2024-11'));
  assert.ok(computePeriodSortKey('2023') < computePeriodSortKey('2024'));
  assert.ok(computePeriodSortKey('2024-05-01') < computePeriodSortKey('2024-05-15'));
});

test('classifyWorldBankEntityType strictly separates countries, territories, and aggregates', () => {
  assert.equal(classifyWorldBankEntityType('WLD', 'NA', 'Aggregates', 'World'), 'world_aggregate');
  assert.equal(classifyWorldBankEntityType('EAS', 'NA', 'Aggregates', 'East Asia & Pacific'), 'regional_aggregate');
  assert.equal(classifyWorldBankEntityType('OED', 'NA', 'Aggregates', 'OECD members'), 'economic_group');
  assert.equal(classifyWorldBankEntityType('HKG', 'EAS', 'East Asia & Pacific', 'Hong Kong SAR, China'), 'territory');
  assert.equal(classifyWorldBankEntityType('AUS', 'EAS', 'East Asia & Pacific', 'Australia'), 'country');
  assert.equal(isSovereignOrTerritoryType('country'), true);
  assert.equal(isSovereignOrTerritoryType('territory'), true);
  assert.equal(isSovereignOrTerritoryType('regional_aggregate'), false);
  assert.equal(isSovereignOrTerritoryType('world_aggregate'), false);
});

test('slugifyEntityName creates stable URL-safe slugs', () => {
  assert.equal(slugifyEntityName("Cote d'Ivoire"), 'cote-d-ivoire');
  assert.equal(slugifyEntityName('United States'), 'united-states');
  assert.equal(slugifyEntityName('East Asia & Pacific'), 'east-asia-and-pacific');
});

test('assertAllowedProviderUrl blocks non-HTTPS and unapproved hosts', () => {
  assert.doesNotThrow(() => assertAllowedProviderUrl('https://api.worldbank.org/v2/country'));
  assert.throws(() => assertAllowedProviderUrl('http://api.worldbank.org/v2/country'));
  assert.throws(() => assertAllowedProviderUrl('https://evil.example.com/data'));
  assert.throws(() => assertAllowedProviderUrl('https://169.254.169.254/latest/meta-data/'));
});

test('neutralizeCsvCell prevents formula injection and escapes quotes', () => {
  assert.equal(neutralizeCsvCell('=CMD|calc'), "'=CMD|calc");
  assert.equal(neutralizeCsvCell('+100'), "'+100");
  assert.equal(neutralizeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(neutralizeCsvCell('Value, "quoted"'), '"Value, ""quoted"""');
  assert.equal(neutralizeCsvCell(null), '');
});

test('buildComparisonWarnings flags mixed units, frequencies, and latest periods', () => {
  const mk = (unit: string, freq: string, period: string) => ({
    entity: {
      id: 'x', slug: 'x', name: 'X', iso2: null, iso3: null, isoNumeric: null,
      m49Code: null, region: null, subregion: null, incomeLevel: null, capital: null,
      currencyCode: null, currencyName: null, flagEmoji: null, entityType: 'country' as const,
      alternateNames: [], sourceIds: {},
    },
    series: {
      id: 's', indicatorId: 'i', entityId: 'x', providerId: 'world_bank', sourceSeriesId: 's',
      title: 'T', frequency: freq, unit, currency: null, seasonalAdjustment: null,
      methodology: null, dimensions: {}, earliestPeriod: '2020', latestPeriod: period,
      latestValue: 1, latestValueText: null, observationsCount: 1,
      rightsClassification: 'open_redistribution' as const, canExport: true,
      attributionText: 'attr', lastRetrievedAt: null,
    },
    observations: [],
    available: true,
  });

  const { warnings, comparable } = buildComparisonWarnings([
    mk('USD', 'Annual', '2024'),
    mk('EUR', 'Quarterly', '2023'),
  ]);
  assert.equal(comparable, false);
  assert.ok(warnings.some((w) => w.code === 'MIXED_UNITS'));
  assert.ok(warnings.some((w) => w.code === 'MIXED_FREQUENCY'));
  assert.ok(warnings.some((w) => w.code === 'MIXED_LATEST_PERIODS'));
});

test('parseEconomiaAdminEmails parses explicit allowlist and fails closed on invalid override', () => {
  assert.deepEqual(Array.from(parseEconomiaAdminEmails(undefined)), ['northmananalytics@gmail.com']);
  assert.deepEqual(Array.from(parseEconomiaAdminEmails('   ')), ['northmananalytics@gmail.com']);
  const parsed = parseEconomiaAdminEmails(' Admin@Example.com ; second@northmananalytics.in,\nthird@example.org, not-an-email ');
  assert.deepEqual(Array.from(parsed), [
    'admin@example.com',
    'second@northmananalytics.in',
    'third@example.org',
  ]);
  assert.equal(parseEconomiaAdminEmails('not-an-email').size, 0);
});

test('areProviderEnvVarsConfigured requires all listed variables for multi-secret providers', () => {
  const savedU = process.env.FAOSTAT_USERNAME;
  const savedP = process.env.FAOSTAT_PASSWORD;
  try {
    delete process.env.FAOSTAT_USERNAME;
    delete process.env.FAOSTAT_PASSWORD;
    assert.equal(areProviderEnvVarsConfigured('FAOSTAT_USERNAME,FAOSTAT_PASSWORD'), false);
    process.env.FAOSTAT_USERNAME = 'user@example.com';
    assert.equal(areProviderEnvVarsConfigured('FAOSTAT_USERNAME,FAOSTAT_PASSWORD'), false);
    process.env.FAOSTAT_PASSWORD = 'secret';
    assert.equal(areProviderEnvVarsConfigured('FAOSTAT_USERNAME,FAOSTAT_PASSWORD'), true);
    assert.equal(areProviderEnvVarsConfigured(null), true);
  } finally {
    if (savedU === undefined) delete process.env.FAOSTAT_USERNAME;
    else process.env.FAOSTAT_USERNAME = savedU;
    if (savedP === undefined) delete process.env.FAOSTAT_PASSWORD;
    else process.env.FAOSTAT_PASSWORD = savedP;
  }
});

test('Economia DB diagnostics flag temporary directories and verify write + reopen persistence', () => {
  assert.equal(isTemporaryDirectoryPath('/tmp/economia.sqlite'), true);
  assert.equal(isTemporaryDirectoryPath('/data/economia.sqlite'), false);
  const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-persist-test-'));
  const testDb = path.join(testDir, 'economia.sqlite');
  try {
    const check = verifyEconomiaDbWritable(testDb);
    assert.equal(check.writable, true);
    const db1 = new DatabaseSync(testDb);
    db1.exec('CREATE TABLE t (id TEXT PRIMARY KEY, v TEXT);');
    db1.prepare('INSERT INTO t (id, v) VALUES (?, ?)').run('k1', 'persisted');
    db1.close();
    const db2 = new DatabaseSync(testDb);
    const row = db2.prepare('SELECT v FROM t WHERE id = ?').get('k1') as { v: string } | undefined;
    db2.close();
    assert.equal(row?.v, 'persisted');
  } finally {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
});

test('assertFreeTierComtradeUrl blocks premium bulk/async endpoints', () => {
  assert.doesNotThrow(() =>
    assertFreeTierComtradeUrl('https://comtradeapi.un.org/data/v1/get/C/A/HS?reporterCode=36')
  );
  assert.throws(() => assertFreeTierComtradeUrl('https://comtradeapi.un.org/bulk/v1/get/C/A/HS'));
  assert.throws(() => assertFreeTierComtradeUrl('https://comtradeapi.un.org/async/v1/get/C/A/HS'));
});

test('parseJwtExpiryMs extracts exp claim in milliseconds', () => {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const expSec = 1_900_000_000;
  const payload = Buffer.from(JSON.stringify({ exp: expSec })).toString('base64url');
  assert.equal(parseJwtExpiryMs(`${header}.${payload}.sig`), expSec * 1000);
  assert.equal(parseJwtExpiryMs('not-a-jwt'), null);
});

test('credentialed adapters report requires_credentials honestly when env vars are unset', async () => {
  const saved = {
    t: process.env.FAOSTAT_API_TOKEN,
    u: process.env.FAOSTAT_USERNAME,
    p: process.env.FAOSTAT_PASSWORD,
    c: process.env.UN_COMTRADE_API_KEY,
    w: process.env.WTO_API_KEY,
  };
  try {
    delete process.env.FAOSTAT_API_TOKEN;
    delete process.env.FAOSTAT_USERNAME;
    delete process.env.FAOSTAT_PASSWORD;
    delete process.env.UN_COMTRADE_API_KEY;
    delete process.env.WTO_API_KEY;
    const [fao, com, wto] = await Promise.all([
      faostatAdapter.checkHealth(),
      unComtradeAdapter.checkHealth(),
      wtoAdapter.checkHealth(),
    ]);
    assert.equal(fao.ok, false);
    assert.equal(fao.status, 'requires_credentials');
    assert.equal(com.ok, false);
    assert.equal(com.status, 'requires_credentials');
    assert.equal(wto.ok, false);
    assert.equal(wto.status, 'requires_credentials');
  } finally {
    if (saved.t === undefined) delete process.env.FAOSTAT_API_TOKEN; else process.env.FAOSTAT_API_TOKEN = saved.t;
    if (saved.u === undefined) delete process.env.FAOSTAT_USERNAME; else process.env.FAOSTAT_USERNAME = saved.u;
    if (saved.p === undefined) delete process.env.FAOSTAT_PASSWORD; else process.env.FAOSTAT_PASSWORD = saved.p;
    if (saved.c === undefined) delete process.env.UN_COMTRADE_API_KEY; else process.env.UN_COMTRADE_API_KEY = saved.c;
    if (saved.w === undefined) delete process.env.WTO_API_KEY; else process.env.WTO_API_KEY = saved.w;
  }
});

test('FAOSTAT dual auth mode and OR-group env var check work accurately', () => {
  const saved = {
    t: process.env.FAOSTAT_API_TOKEN,
    u: process.env.FAOSTAT_USERNAME,
    p: process.env.FAOSTAT_PASSWORD,
  };
  const spec = 'FAOSTAT_API_TOKEN|FAOSTAT_USERNAME,FAOSTAT_PASSWORD';
  try {
    delete process.env.FAOSTAT_API_TOKEN;
    delete process.env.FAOSTAT_USERNAME;
    delete process.env.FAOSTAT_PASSWORD;
    assert.equal(areProviderEnvVarsConfigured(spec), false);
    assert.equal(getFaostatAuthMode(), 'none');

    process.env.FAOSTAT_API_TOKEN = 'portal-jwt-placeholder';
    assert.equal(areProviderEnvVarsConfigured(spec), true);
    assert.equal(getFaostatAuthMode(), 'api_token');

    process.env.FAOSTAT_USERNAME = 'user@example.com';
    process.env.FAOSTAT_PASSWORD = 'pw';
    assert.equal(areProviderEnvVarsConfigured(spec), true);
    assert.equal(getFaostatAuthMode(), 'credentials');
  } finally {
    if (saved.t === undefined) delete process.env.FAOSTAT_API_TOKEN; else process.env.FAOSTAT_API_TOKEN = saved.t;
    if (saved.u === undefined) delete process.env.FAOSTAT_USERNAME; else process.env.FAOSTAT_USERNAME = saved.u;
    if (saved.p === undefined) delete process.env.FAOSTAT_PASSWORD; else process.env.FAOSTAT_PASSWORD = saved.p;
  }
});

test('runEconomiaDatabaseMigration backs up WAL DB safely, stays idempotent, and protects non-empty destinations', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-mig-test-'));
  const srcPath = path.join(dir, 'source.sqlite');
  const dstPath = path.join(dir, 'dest.sqlite');
  const missingSrc = path.join(dir, 'missing.sqlite');
  try {
    const src = new DatabaseSync(srcPath);
    src.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE economia_entities (id TEXT PRIMARY KEY);
      CREATE TABLE economia_providers (id TEXT PRIMARY KEY);
      CREATE TABLE economia_datasets (id TEXT PRIMARY KEY);
      CREATE TABLE economia_indicators (id TEXT PRIMARY KEY);
      CREATE TABLE economia_series (id TEXT PRIMARY KEY);
      CREATE TABLE economia_observations (id TEXT PRIMARY KEY);
      INSERT INTO economia_entities VALUES ('aus');
      INSERT INTO economia_providers VALUES ('world_bank');
      INSERT INTO economia_datasets VALUES ('wb-1');
      INSERT INTO economia_indicators VALUES ('wb:GDP');
      INSERT INTO economia_series VALUES ('wb:GDP:aus');
      INSERT INTO economia_observations VALUES ('o1');
    `);
    src.close();

    // Missing source fails safely without touching destination
    const missRes = await runEconomiaDatabaseMigration({ sourcePath: missingSrc, destPath: dstPath });
    assert.equal(missRes.status, 'source_missing');
    assert.equal(fs.existsSync(dstPath), false);

    // First migration succeeds cleanly
    const migRes = await runEconomiaDatabaseMigration({ sourcePath: srcPath, destPath: dstPath });
    assert.equal(migRes.status, 'migrated');
    assert.equal(migRes.integrityCheck, 'ok');
    assert.equal(migRes.counts?.economia_indicators, 1);
    assert.equal(migRes.counts?.economia_observations, 1);

    // Verify marker table and user_version written on destination
    const dst = new DatabaseSync(dstPath, { readOnly: true });
    const uv = (dst.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    const marker = dst.prepare('SELECT migration_id, integrity_status FROM economia_migrations').get() as {
      migration_id: string;
      integrity_status: string;
    };
    dst.close();
    assert.equal(uv, 1);
    assert.equal(marker.migration_id, 'seed_copy_v1');
    assert.equal(marker.integrity_status, 'ok');

    // Second migration is idempotent
    const secondRes = await runEconomiaDatabaseMigration({ sourcePath: srcPath, destPath: dstPath });
    assert.equal(secondRes.status, 'skipped_already_migrated');

    // Non-empty destination without migration marker is never overwritten
    const prePopPath = path.join(dir, 'prepop.sqlite');
    const pre = new DatabaseSync(prePopPath);
    pre.exec('CREATE TABLE economia_indicators (id TEXT PRIMARY KEY); INSERT INTO economia_indicators VALUES (\'keep\');');
    pre.close();
    const skipRes = await runEconomiaDatabaseMigration({ sourcePath: srcPath, destPath: prePopPath });
    assert.equal(skipRes.status, 'skipped_destination_non_empty');
    assert.equal(fs.existsSync(srcPath), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ensureServerDataInitialized seeds missing files from outside mount without overwriting existing data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-srvdata-test-'));
  const seedDir = path.join(dir, 'data-seed');
  const dataDir = path.join(dir, 'data');
  try {
    fs.mkdirSync(seedDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(seedDir, 'sebiIpoArchive.json'), JSON.stringify({ seeded: true }), 'utf8');
    fs.writeFileSync(path.join(dataDir, 'sebiEnrichedProfiles.json'), JSON.stringify({ existing: true }), 'utf8');
    fs.writeFileSync(path.join(seedDir, 'sebiEnrichedProfiles.json'), JSON.stringify({ shouldNotOverwrite: true }), 'utf8');

    const ecoSeed = new DatabaseSync(path.join(seedDir, 'northman-economia.sqlite'));
    ecoSeed.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE economia_entities (id TEXT PRIMARY KEY);
      CREATE TABLE economia_providers (id TEXT PRIMARY KEY);
      CREATE TABLE economia_datasets (id TEXT PRIMARY KEY);
      CREATE TABLE economia_indicators (id TEXT PRIMARY KEY);
      CREATE TABLE economia_series (id TEXT PRIMARY KEY);
      CREATE TABLE economia_observations (id TEXT PRIMARY KEY);
      INSERT INTO economia_indicators VALUES ('wb:GDP');
      INSERT INTO economia_observations VALUES ('o1');
    `);
    ecoSeed.close();

    const first = await ensureServerDataInitialized({ dataDir, seedDir });
    const jsonSeeded = first.items.find((i) => i.file === 'sebiIpoArchive.json');
    const jsonPreserved = first.items.find((i) => i.file === 'sebiEnrichedProfiles.json');
    const jsonMissing = first.items.find((i) => i.file === 'sebiEnrichedProfiles.backup.json');
    const ecoResult = first.items.find((i) => i.file === 'northman-economia.sqlite');
    const ipoMissing = first.items.find((i) => i.file === 'northman-ipo.sqlite');

    assert.equal(jsonSeeded?.status, 'seeded');
    assert.equal(jsonPreserved?.status, 'skipped_exists');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'sebiEnrichedProfiles.json'), 'utf8')), { existing: true });
    assert.equal(jsonMissing?.status, 'seed_missing');
    assert.equal(ecoResult?.status, 'seeded');
    assert.equal(ecoResult?.integrityCheck, 'ok');
    assert.equal(ipoMissing?.status, 'seed_missing');

    // Second run must skip existing files safely (idempotent)
    const second = await ensureServerDataInitialized({ dataDir, seedDir });
    assert.equal(second.items.find((i) => i.file === 'sebiIpoArchive.json')?.status, 'skipped_exists');
    assert.equal(second.items.find((i) => i.file === 'northman-economia.sqlite')?.status, 'skipped_non_empty');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getEconomiaStorageStats enforces high-water mark and free-space safeguards without deleting files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-storage-test-'));
  const dbPath = path.join(dir, 'northman-economia.sqlite');
  try {
    fs.writeFileSync(dbPath, Buffer.alloc(1024 * 1024)); // 1 MB
    fs.writeFileSync(`${dbPath}-wal`, Buffer.alloc(512 * 1024)); // 0.5 MB
    fs.writeFileSync(`${dbPath}-shm`, Buffer.alloc(32 * 1024));

    const okStats = getEconomiaStorageStats({
      dbPath,
      maxDbBytes: 10 * 1024 * 1024,
      minFreeBytes: 1024,
    });
    assert.equal(okStats.status, 'ok');
    assert.equal(okStats.canIngest, true);
    assert.equal(okStats.dbBytes, 1024 * 1024);
    assert.equal(okStats.walBytes, 512 * 1024);
    assert.equal(okStats.shmBytes, 32 * 1024);

    // High-water mark reached -> critical, canIngest = false, file preserved
    const capStats = getEconomiaStorageStats({
      dbPath,
      maxDbBytes: 1024 * 1024,
      minFreeBytes: 1024,
    });
    assert.equal(capStats.status, 'critical');
    assert.equal(capStats.canIngest, false);
    assert.equal(fs.existsSync(dbPath), true);

    // Impossible free-space requirement -> critical, canIngest = false
    const freeStats = getEconomiaStorageStats({
      dbPath,
      maxDbBytes: 100 * 1024 * 1024,
      minFreeBytes: Number.MAX_SAFE_INTEGER,
    });
    assert.equal(freeStats.status, 'critical');
    assert.equal(freeStats.canIngest, false);
    assert.match(freeStats.reason ?? '', /Low available disk space/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkpointed observation ingestion tracks inserted/updated/rejected, stops early, resumes without duplicates, and separates metadata from data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-ckpt-test-'));
  const dbPath = path.join(dir, 'northman-economia.sqlite');
  const prevEnv = process.env.ECONOMIA_DB_PATH;
  process.env.ECONOMIA_DB_PATH = dbPath;
  closeEconomiaDb();

  try {
    upsertProviders(ALL_PROVIDER_METAS);
    upsertEntities([
      {
        id: 'aus',
        slug: 'australia',
        name: 'Australia',
        iso2: 'AU',
        iso3: 'AUS',
        isoNumeric: '036',
        m49Code: null,
        region: 'East Asia & Pacific',
        subregion: null,
        incomeLevel: 'High income',
        capital: 'Canberra',
        currencyCode: 'AUD',
        currencyName: 'Australian dollar',
        flagEmoji: null,
        entityType: 'country',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'AUS',
      },
      {
        id: 'ind',
        slug: 'india',
        name: 'India',
        iso2: 'IN',
        iso3: 'IND',
        isoNumeric: '356',
        m49Code: null,
        region: 'South Asia',
        subregion: null,
        incomeLevel: 'Lower middle income',
        capital: 'New Delhi',
        currencyCode: 'INR',
        currencyName: 'Indian rupee',
        flagEmoji: null,
        entityType: 'country',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'IND',
      },
    ]);

    upsertIndicators([
      {
        id: 'world_bank:NY.GDP.MKTP.CD',
        providerId: 'world_bank',
        datasetId: null,
        sourceIndicatorId: 'NY.GDP.MKTP.CD',
        title: 'GDP (current US$)',
        description: null,
        unit: 'US$',
        unitConcept: 'currency',
        categoryId: 'national-accounts',
        subcategory: null,
        frequency: 'Annual',
        comparabilityGroup: 'gdp',
        methodology: null,
        limitations: null,
        isModelledEstimate: false,
        sourceUrl: null,
        rightsClassification: 'open_redistribution',
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: 'CC BY 4.0',
        attributionText: 'World Bank',
        aliases: [],
        dimensionsAvailable: [],
      },
      {
        id: 'world_bank:NY.GDP.MKTP.KD.ZG',
        providerId: 'world_bank',
        datasetId: null,
        sourceIndicatorId: 'NY.GDP.MKTP.KD.ZG',
        title: 'GDP growth (annual %)',
        description: null,
        unit: '%',
        unitConcept: 'percent',
        categoryId: 'national-accounts',
        subcategory: null,
        frequency: 'Annual',
        comparabilityGroup: 'gdp_growth',
        methodology: null,
        limitations: null,
        isModelledEstimate: false,
        sourceUrl: null,
        rightsClassification: 'open_redistribution',
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: 'CC BY 4.0',
        attributionText: 'World Bank',
        aliases: [],
        dimensionsAvailable: [],
      },
      {
        id: 'world_bank:NY.GDP.PCAP.CD',
        providerId: 'world_bank',
        datasetId: null,
        sourceIndicatorId: 'NY.GDP.PCAP.CD',
        title: 'GDP per capita (current US$)',
        description: null,
        unit: 'US$',
        unitConcept: 'currency',
        categoryId: 'national-accounts',
        subcategory: null,
        frequency: 'Annual',
        comparabilityGroup: 'gdp_pcap',
        methodology: null,
        limitations: null,
        isModelledEstimate: false,
        sourceUrl: null,
        rightsClassification: 'open_redistribution',
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: 'CC BY 4.0',
        attributionText: 'World Bank',
        aliases: [],
        dimensionsAvailable: [],
      },
    ]);

    const makeBatch = (code: string, entityId: string, val: number) => ({
      series: {
        id: `world_bank:${code}:${entityId}`,
        indicatorId: `world_bank:${code}`,
        entityId,
        providerId: 'world_bank',
        sourceSeriesId: `${code}:${entityId}`,
        title: `${code} - ${entityId}`,
        frequency: 'Annual',
        unit: 'US$',
        currency: 'USD',
        seasonalAdjustment: null,
        methodology: null,
        dimensions: {},
        rightsClassification: 'open_redistribution' as const,
        canExport: true,
        attributionText: 'World Bank',
      },
      observations: [
        {
          period: '2024',
          periodSort: 20240000,
          valueNum: val,
          valueText: null,
          unit: 'US$',
          currency: 'USD',
          statusFlag: 'official' as const,
          obsFlags: null,
          publicationDate: null,
          vintageId: 'latest',
        },
        {
          period: '', // invalid period -> rejected
          periodSort: 0,
          valueNum: 1,
          valueText: null,
          unit: 'US$',
          currency: 'USD',
          statusFlag: 'official' as const,
          obsFlags: null,
          publicationDate: null,
          vintageId: 'latest',
        },
      ],
    });

    // Run 1: interrupts after first indicator (simulating SIGINT / volume limit)
    let stopNow = false;
    const firstCalls: string[] = [];
    const run1 = await runPriorityObservationIngestion('world_bank', {
      limit: 2,
      shouldStop: () => stopNow,
      _fetchOverride: async ({ sourceIndicatorId }) => {
        firstCalls.push(sourceIndicatorId);
        stopNow = true;
        return [makeBatch(sourceIndicatorId, 'aus', 100)];
      },
    });
    assert.equal(run1.stoppedEarly, true);
    assert.equal(firstCalls.length, 1);
    assert.equal(run1.inserted, 1);
    assert.equal(run1.updated, 0);
    assert.equal(run1.rejected, 1);

    // Check honest metadata-vs-data totals: 3 metadata indicators, 1 with data; 2 countries, 1 with data, 1 metadata-only
    const midTotals = getGlobalTotals();
    assert.equal(midTotals.indicatorsCount, 3);
    assert.equal(midTotals.indicatorsWithObservationsCount, 1);
    assert.equal(midTotals.countriesCount, 2);
    assert.equal(midTotals.countriesWithDataCount, 1);
    assert.equal(midTotals.countriesMetadataOnlyCount, 1);

    // Run 2: --resume skips already completed first indicator and fetches only second indicator
    const secondCalls: string[] = [];
    const run2 = await runPriorityObservationIngestion('world_bank', {
      limit: 2,
      resume: true,
      _fetchOverride: async ({ sourceIndicatorId }) => {
        secondCalls.push(sourceIndicatorId);
        return [makeBatch(sourceIndicatorId, 'aus', 5.2)];
      },
    });
    assert.equal(run2.resumedFromJobId, run1.jobId);
    assert.equal(run2.skippedAlreadyCompleted, 1);
    assert.deepEqual(secondCalls, ['NY.GDP.MKTP.KD.ZG']);
    assert.equal(run2.inserted, 1);
    assert.equal(run2.updated, 0);

    // Run 3: fresh non-resume re-run updates existing observations with zero duplicates
    const run3 = await runPriorityObservationIngestion('world_bank', {
      limit: 1,
      resume: false,
      _fetchOverride: async ({ sourceIndicatorId }) => [makeBatch(sourceIndicatorId, 'aus', 105)],
    });
    assert.equal(run3.inserted, 0);
    assert.equal(run3.updated, 1);

    const endTotals = getGlobalTotals();
    assert.equal(endTotals.observationsCount, 2);
    assert.equal(endTotals.indicatorsWithObservationsCount, 2);
  } finally {
    closeEconomiaDb();
    if (prevEnv === undefined) delete process.env.ECONOMIA_DB_PATH;
    else process.env.ECONOMIA_DB_PATH = prevEnv;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('IpoSqliteStore restores SEBI records cleanly and stays idempotent across repeated restarts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-idempotency-test-'));
  const dbPath = path.join(dir, 'northman-ipo.sqlite');
  try {
    // First boot hydrates verified reference records + SEBI archive + enriched snapshot
    new IpoSqliteStore(dbPath);
    const db1 = new DatabaseSync(dbPath, { readOnly: true });
    const countIssuers1 = (db1.prepare('SELECT COUNT(*) AS c FROM ipo_issuers').get() as { c: number }).c;
    const countIssues1 = (db1.prepare('SELECT COUNT(*) AS c FROM ipo_issues').get() as { c: number }).c;
    const countFilings1 = (db1.prepare('SELECT COUNT(*) AS c FROM ipo_filings').get() as { c: number }).c;
    const ic1 = (db1.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
    db1.close();

    assert.equal(ic1, 'ok');
    assert.ok(countIssues1 > 3, `Expected SEBI archive hydration beyond 3 reference records, got ${countIssues1}`);

    // Second boot on same DB must not duplicate records
    new IpoSqliteStore(dbPath);
    const db2 = new DatabaseSync(dbPath, { readOnly: true });
    const countIssuers2 = (db2.prepare('SELECT COUNT(*) AS c FROM ipo_issuers').get() as { c: number }).c;
    const countIssues2 = (db2.prepare('SELECT COUNT(*) AS c FROM ipo_issues').get() as { c: number }).c;
    const countFilings2 = (db2.prepare('SELECT COUNT(*) AS c FROM ipo_filings').get() as { c: number }).c;
    const ic2 = (db2.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
    db2.close();

    assert.equal(ic2, 'ok');
    assert.equal(countIssuers2, countIssuers1);
    assert.equal(countIssues2, countIssues1);
    assert.equal(countFilings2, countFilings1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Helper for isolated temp Economia SQLite DB for World Bank ingestion regression tests
function withTempEconomiaDb<T>(fn: (dbPath: string) => T | Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eco-wb-test-'));
  const dbPath = path.join(dir, 'northman-economia.sqlite');
  const prevEnv = process.env.ECONOMIA_DB_PATH;
  process.env.ECONOMIA_DB_PATH = dbPath;
  closeEconomiaDb();
  const cleanup = () => {
    closeEconomiaDb();
    if (prevEnv === undefined) delete process.env.ECONOMIA_DB_PATH;
    else process.env.ECONOMIA_DB_PATH = prevEnv;
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return Promise.resolve()
    .then(() => {
      upsertProviders(ALL_PROVIDER_METAS);
      upsertEntities([
        {
          id: 'aus',
          slug: 'australia',
          name: 'Australia',
          iso2: 'AU',
          iso3: 'AUS',
          isoNumeric: '036',
          m49Code: null,
          region: 'East Asia & Pacific',
          subregion: null,
          incomeLevel: 'High income',
          capital: 'Canberra',
          currencyCode: 'AUD',
          currencyName: 'Australian dollar',
          flagEmoji: '🇦🇺',
          entityType: 'country',
          alternateNames: [],
          sourceKey: 'world_bank',
          sourceCode: 'AUS',
        },
      ]);
      return fn(dbPath);
    })
    .finally(cleanup);
}

function makeWbBatchFromRaw(
  rows: Array<Record<string, unknown>>,
  sourceIndicatorId: string,
  lastUpdated: string | null = '2026-12-16'
): DiscoveredObservationBatch[] {
  const grouped = new Map<string, DiscoveredObservationBatch>();
  for (const r of rows) {
    const norm = normalizeWorldBankObservationRow(r, sourceIndicatorId, lastUpdated);
    let batch = grouped.get(norm.seriesId);
    if (!batch) {
      batch = {
        series: {
          id: norm.seriesId,
          indicatorId: norm.indicatorId,
          entityId: norm.entityId,
          providerId: 'world_bank',
          sourceSeriesId: norm.sourceSeriesId,
          title: `${norm.indicatorTitle} — ${norm.countryName}`,
          frequency: norm.frequency,
          unit: norm.unit,
          currency: norm.currency,
          seasonalAdjustment: null,
          methodology: null,
          dimensions: {},
          rightsClassification: 'open_redistribution',
          canExport: true,
          attributionText: 'Source: World Bank Open Data, CC BY 4.0.',
        },
        observations: [],
      };
      grouped.set(norm.seriesId, batch);
    }
    batch.observations.push({
      period: norm.period,
      periodSort: norm.periodSort,
      valueNum: norm.isInvalidNumber ? Number.NaN : norm.valueNum,
      valueText: null,
      unit: norm.unit,
      currency: norm.currency,
      statusFlag: norm.statusFlag,
      obsFlags: norm.obsFlags,
      publicationDate: norm.publicationDate,
      vintageId: 'latest',
    });
  }
  return [...grouped.values()];
}

const WB_RAW_META_GDP = {
  id: 'NY.GDP.MKTP.CD',
  name: 'GDP (current US$)',
  unit: '',
  source: { id: '2', value: 'World Development Indicators' },
  sourceNote: 'GDP at purchaser prices.',
  sourceOrganization: 'World Bank national accounts data',
  topics: [{ id: '3', value: 'Economy & Growth' }],
};

const WB_RAW_META_GDP_GROWTH = {
  id: 'NY.GDP.MKTP.KD.ZG',
  name: 'GDP growth (annual %)',
  unit: '',
  source: { id: '2', value: 'World Development Indicators' },
  sourceNote: 'Annual percentage growth rate of GDP.',
  sourceOrganization: 'World Bank national accounts data',
  topics: [{ id: '3', value: 'Economy & Growth' }],
};

const WB_RAW_META_GDP_PCAP = {
  id: 'NY.GDP.PCAP.CD',
  name: 'GDP per capita (current US$)',
  unit: '',
  source: { id: '2', value: 'World Development Indicators' },
  sourceNote: 'GDP per capita is gross domestic product divided by midyear population.',
  sourceOrganization: 'World Bank national accounts data',
  topics: [{ id: '3', value: 'Economy & Growth' }],
};

test('WB ingestion 1: NY.GDP.MKTP.CD normalizes empty unit and persists USD currency', async () => {
  await withTempEconomiaDb(async () => {
    const meta = mapWorldBankIndicatorRow(WB_RAW_META_GDP)!;
    assert.equal(meta.unit, 'current US$');
    upsertIndicators([meta]);

    const batches = makeWbBatchFromRaw(
      [
        {
          indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
          country: { id: 'AU', value: 'Australia' },
          countryiso3code: 'AUS',
          date: '2024',
          value: 1759147904508.03,
          unit: '',
          obs_status: '',
        },
      ],
      'NY.GDP.MKTP.CD'
    );
    const res = upsertObservationBatches(batches);
    assert.equal(res.seriesUpserted, 1);
    assert.equal(res.inserted, 1);
    assert.equal(res.updated, 0);
    assert.equal(res.rejected, 0);
    assert.equal(res.breakdown.missingIndicatorMapping, 0);

    const series = getSeriesById('world_bank:NY.GDP.MKTP.CD:aus');
    assert.ok(series);
    assert.equal(series.unit, 'current US$');
    assert.equal(series.currency, 'USD');
    assert.equal(series.latestValue, 1759147904508.03);
  });
});

test('WB ingestion 2: NY.GDP.MKTP.KD.ZG normalizes annual % unit and persists accurately', async () => {
  await withTempEconomiaDb(async () => {
    const meta = mapWorldBankIndicatorRow(WB_RAW_META_GDP_GROWTH)!;
    assert.equal(meta.unit, 'annual %');
    upsertIndicators([meta]);

    const batches = makeWbBatchFromRaw(
      [
        {
          indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth (annual %)' },
          country: { id: 'AU', value: 'Australia' },
          countryiso3code: 'AUS',
          date: '2024',
          value: 1.43,
          unit: '',
        },
      ],
      'NY.GDP.MKTP.KD.ZG'
    );
    const res = upsertObservationBatches(batches);
    assert.equal(res.inserted, 1);
    assert.equal(res.rejected, 0);

    const series = getSeriesById('world_bank:NY.GDP.MKTP.KD.ZG:aus');
    assert.ok(series);
    assert.equal(series.unit, 'annual %');
    assert.equal(series.currency, null);
    assert.equal(series.latestValue, 1.43);
  });
});

test('WB ingestion 3: NY.GDP.PCAP.CD normalizes unit and persists accurately', async () => {
  await withTempEconomiaDb(async () => {
    const meta = mapWorldBankIndicatorRow(WB_RAW_META_GDP_PCAP)!;
    assert.equal(meta.unit, 'current US$');
    upsertIndicators([meta]);

    const batches = makeWbBatchFromRaw(
      [
        {
          indicator: { id: 'NY.GDP.PCAP.CD', value: 'GDP per capita (current US$)' },
          country: { id: 'AU', value: 'Australia' },
          countryiso3code: 'AUS',
          date: '2024',
          value: 64693.12,
          unit: '',
        },
      ],
      'NY.GDP.PCAP.CD'
    );
    const res = upsertObservationBatches(batches);
    assert.equal(res.inserted, 1);
    assert.equal(res.rejected, 0);

    const series = getSeriesById('world_bank:NY.GDP.PCAP.CD:aus');
    assert.ok(series);
    assert.equal(series.unit, 'current US$');
    assert.equal(series.currency, 'USD');
    assert.equal(series.latestValue, 64693.12);
  });
});

test('WB ingestion 4: Australia mapping resolves AUS, aus, and AU ISO2 fallback to canonical aus', async () => {
  await withTempEconomiaDb(async () => {
    upsertIndicators([mapWorldBankIndicatorRow(WB_RAW_META_GDP)!]);

    const batchFromUpperIso3 = makeWbBatchFromRaw(
      [
        {
          indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
          country: { id: 'AU', value: 'Australia' },
          countryiso3code: 'AUS',
          date: '2023',
          value: 1728000000000,
        },
      ],
      'NY.GDP.MKTP.CD'
    );
    // Simulate uppercase ISO3 and ISO2-only payloads directly into upsertObservationBatches
    batchFromUpperIso3[0].series.entityId = 'AUS';
    const r1 = upsertObservationBatches(batchFromUpperIso3);
    assert.equal(r1.inserted, 1);
    assert.equal(r1.breakdown.invalidCountryMapping, 0);
    assert.ok(getSeriesById('world_bank:NY.GDP.MKTP.CD:aus'));

    const batchFromIso2Fallback = makeWbBatchFromRaw(
      [
        {
          indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
          country: { id: 'AU', value: 'Australia' },
          countryiso3code: '', // empty ISO3 triggers ISO2 fallback
          date: '2024',
          value: 1759147904508.03,
        },
      ],
      'NY.GDP.MKTP.CD'
    );
    assert.equal(batchFromIso2Fallback[0].series.entityId, 'au');
    const r2 = upsertObservationBatches(batchFromIso2Fallback);
    assert.equal(r2.inserted, 1);
    assert.equal(r2.breakdown.invalidCountryMapping, 0);

    const obs = getSeriesObservations('world_bank:NY.GDP.MKTP.CD:aus');
    assert.equal(obs.length, 2);
    assert.deepEqual(obs.map((o) => o.period), ['2023', '2024']);
  });
});

test('WB ingestion 5: missing indicator metadata rejects explicitly, then auto-registers cleanly before persistence', async () => {
  await withTempEconomiaDb(async () => {
    const rawRows = [
      {
        indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
        country: { id: 'AU', value: 'Australia' },
        countryiso3code: 'AUS',
        date: '2024',
        value: 1759147904508.03,
      },
    ];

    // Without metadata registered, upsertObservationBatches records missingIndicatorMapping explicitly
    const directRes = upsertObservationBatches(makeWbBatchFromRaw(rawRows, 'NY.GDP.MKTP.CD'));
    assert.equal(directRes.seriesUpserted, 0);
    assert.equal(directRes.inserted, 0);
    assert.equal(directRes.rejected, 1);
    assert.equal(directRes.breakdown.missingIndicatorMapping, 1);

    // Run priority ingestion with no metadata fetcher -> must fail indicator (never failedIndicators: [])
    const failedRun = await runPriorityObservationIngestion('world_bank', {
      indicatorCodes: ['NY.GDP.MKTP.CD'],
      _metaOverride: async () => null,
      _fetchOverride: async () => makeWbBatchFromRaw(rawRows, 'NY.GDP.MKTP.CD'),
    });
    assert.deepEqual(failedRun.failedIndicators, ['NY.GDP.MKTP.CD']);
    assert.equal(failedRun.breakdown.missingIndicatorMapping, 1);
    assert.equal(failedRun.observationsUpserted, 0);

    // Now simulate official single-indicator metadata fetch via ensureIndicatorMetadataExists / _metaOverride
    const autoRun = await runPriorityObservationIngestion('world_bank', {
      indicatorCodes: ['NY.GDP.MKTP.CD'],
      _metaOverride: async (code) =>
        code === 'NY.GDP.MKTP.CD' ? mapWorldBankIndicatorRow(WB_RAW_META_GDP) : null,
      _fetchOverride: async () => makeWbBatchFromRaw(rawRows, 'NY.GDP.MKTP.CD'),
    });
    assert.deepEqual(autoRun.metadataRegistered, ['NY.GDP.MKTP.CD']);
    assert.deepEqual(autoRun.failedIndicators, []);
    assert.equal(autoRun.observationsUpserted, 1);
    assert.equal(autoRun.inserted, 1);
    assert.equal(autoRun.breakdown.missingIndicatorMapping, 0);

    // Subsequent check reports 'exists' and does not overwrite metadata
    const secondMetaCheck = await ensureIndicatorMetadataExists(
      'world_bank',
      'NY.GDP.MKTP.CD',
      async () => {
        throw new Error('should not re-fetch existing metadata');
      }
    );
    assert.equal(secondMetaCheck.status, 'exists');
  });
});

test('WB ingestion 6: missing country mapping reports invalidCountryMapping and marks indicator failed on 100% rejection', async () => {
  await withTempEconomiaDb(async () => {
    upsertIndicators([mapWorldBankIndicatorRow(WB_RAW_META_GDP)!]);

    const run = await runPriorityObservationIngestion('world_bank', {
      indicatorCodes: ['NY.GDP.MKTP.CD'],
      _fetchOverride: async () =>
        makeWbBatchFromRaw(
          [
            {
              indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
              country: { id: 'ZZ', value: 'Unknown Territory' },
              countryiso3code: 'ZZZ',
              date: '2024',
              value: 12345,
            },
            {
              indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
              country: { id: 'ZZ', value: 'Unknown Territory' },
              countryiso3code: 'ZZZ',
              date: '2023',
              value: 12000,
            },
          ],
          'NY.GDP.MKTP.CD'
        ),
    });

    assert.equal(run.observationsUpserted, 0);
    assert.equal(run.seriesUpserted, 0);
    assert.equal(run.rejected, 2);
    assert.equal(run.breakdown.invalidCountryMapping, 2);
    assert.deepEqual(run.failedIndicators, ['NY.GDP.MKTP.CD']);
  });
});

test('WB ingestion 7: null observations are counted as missingOrNull, never stored as 0, and skip empty series', async () => {
  await withTempEconomiaDb(async () => {
    upsertIndicators([mapWorldBankIndicatorRow(WB_RAW_META_GDP)!]);

    const allNullRes = upsertObservationBatches(
      makeWbBatchFromRaw(
        [
          {
            indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
            country: { id: 'AU', value: 'Australia' },
            countryiso3code: 'AUS',
            date: '2024',
            value: null,
          },
          {
            indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
            country: { id: 'AU', value: 'Australia' },
            countryiso3code: 'AUS',
            date: '2025',
            value: '',
          },
        ],
        'NY.GDP.MKTP.CD'
      )
    );
    assert.equal(allNullRes.seriesUpserted, 0);
    assert.equal(allNullRes.observationsUpserted, 0);
    assert.equal(allNullRes.rejected, 0);
    assert.equal(allNullRes.breakdown.missingOrNull, 2);
    assert.equal(getSeriesById('world_bank:NY.GDP.MKTP.CD:aus'), null);

    // Mixed valid + null + invalid string number
    const mixedRes = upsertObservationBatches(
      makeWbBatchFromRaw(
        [
          {
            indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
            country: { id: 'AU', value: 'Australia' },
            countryiso3code: 'AUS',
            date: '2024',
            value: 1759147904508.03,
          },
          {
            indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
            country: { id: 'AU', value: 'Australia' },
            countryiso3code: 'AUS',
            date: '2023',
            value: null,
          },
          {
            indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
            country: { id: 'AU', value: 'Australia' },
            countryiso3code: 'AUS',
            date: '2022',
            value: 'not-a-number',
          },
        ],
        'NY.GDP.MKTP.CD'
      )
    );
    assert.equal(mixedRes.inserted, 1);
    assert.equal(mixedRes.breakdown.missingOrNull, 1);
    assert.equal(mixedRes.breakdown.otherValidationFailure, 1);
    assert.equal(mixedRes.rejected, 1);

    const obs = getSeriesObservations('world_bank:NY.GDP.MKTP.CD:aus');
    assert.equal(obs.length, 1);
    assert.equal(obs[0].period, '2024');
    assert.equal(obs[0].valueNum, 1759147904508.03);
  });
});

test('WB ingestion 8: valid historical observations (2020-2025) persist chronologically with exact values', async () => {
  await withTempEconomiaDb(async () => {
    upsertIndicators([mapWorldBankIndicatorRow(WB_RAW_META_GDP)!]);

    const historicalRows = [
      { date: '2025', value: 1804898443663.63 },
      { date: '2024', value: 1759147904508.03 },
      { date: '2023', value: 1728057316670.44 },
      { date: '2022', value: 1692956646855.66 },
      { date: '2021', value: 1559034085050.85 },
      { date: '2020', value: 1328413667565.58 },
    ].map((pt) => ({
      indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
      country: { id: 'AU', value: 'Australia' },
      countryiso3code: 'AUS',
      date: pt.date,
      value: pt.value,
      unit: '',
    }));

    const res = upsertObservationBatches(makeWbBatchFromRaw(historicalRows, 'NY.GDP.MKTP.CD'));
    assert.equal(res.inserted, 6);
    assert.equal(res.updated, 0);
    assert.equal(res.rejected, 0);

    const obs = getSeriesObservations('world_bank:NY.GDP.MKTP.CD:aus');
    assert.deepEqual(obs.map((o) => o.period), ['2020', '2021', '2022', '2023', '2024', '2025']);
    assert.equal(obs[0].valueNum, 1328413667565.58);
    assert.equal(obs[5].valueNum, 1804898443663.63);
    assert.ok(obs[0].periodSort < obs[5].periodSort);

    const series = getSeriesById('world_bank:NY.GDP.MKTP.CD:aus');
    assert.equal(series?.earliestPeriod, '2020');
    assert.equal(series?.latestPeriod, '2025');
    assert.equal(series?.observationsCount, 6);
  });
});

test('WB ingestion 9: duplicate ingestion updates existing rows without creating duplicates', async () => {
  await withTempEconomiaDb(async () => {
    upsertIndicators([mapWorldBankIndicatorRow(WB_RAW_META_GDP)!]);

    const rows = [
      {
        indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
        country: { id: 'AU', value: 'Australia' },
        countryiso3code: 'AUS',
        date: '2024',
        value: 1759147904508.03,
      },
      {
        indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
        country: { id: 'AU', value: 'Australia' },
        countryiso3code: 'AUS',
        date: '2025',
        value: 1804898443663.63,
      },
    ];

    const first = upsertObservationBatches(makeWbBatchFromRaw(rows, 'NY.GDP.MKTP.CD'));
    assert.equal(first.inserted, 2);
    assert.equal(first.updated, 0);

    const second = upsertObservationBatches(makeWbBatchFromRaw(rows, 'NY.GDP.MKTP.CD'));
    assert.equal(second.inserted, 0);
    assert.equal(second.updated, 2);
    assert.equal(getSeriesObservations('world_bank:NY.GDP.MKTP.CD:aus').length, 2);
  });
});

test('WB ingestion 10: resume after interruption skips completed indicator and finishes remaining one', async () => {
  await withTempEconomiaDb(async () => {
    const metaMap = new Map([
      ['NY.GDP.MKTP.CD', mapWorldBankIndicatorRow(WB_RAW_META_GDP)!],
      ['NY.GDP.MKTP.KD.ZG', mapWorldBankIndicatorRow(WB_RAW_META_GDP_GROWTH)!],
    ]);

    let stopAfterFirst = false;
    const fetchedFirst: string[] = [];
    const run1 = await runPriorityObservationIngestion('world_bank', {
      indicatorCodes: ['NY.GDP.MKTP.CD', 'NY.GDP.MKTP.KD.ZG'],
      shouldStop: () => stopAfterFirst,
      _metaOverride: async (code) => metaMap.get(code) ?? null,
      _fetchOverride: async ({ sourceIndicatorId }) => {
        fetchedFirst.push(sourceIndicatorId);
        stopAfterFirst = true;
        return makeWbBatchFromRaw(
          [
            {
              indicator: { id: sourceIndicatorId, value: metaMap.get(sourceIndicatorId)!.title },
              country: { id: 'AU', value: 'Australia' },
              countryiso3code: 'AUS',
              date: '2024',
              value: 1759147904508.03,
            },
          ],
          sourceIndicatorId
        );
      },
    });
    assert.equal(run1.stoppedEarly, true);
    assert.deepEqual(fetchedFirst, ['NY.GDP.MKTP.CD']);
    assert.deepEqual(run1.metadataRegistered, ['NY.GDP.MKTP.CD']);
    assert.equal(run1.inserted, 1);

    const fetchedSecond: string[] = [];
    const run2 = await runPriorityObservationIngestion('world_bank', {
      indicatorCodes: ['NY.GDP.MKTP.CD', 'NY.GDP.MKTP.KD.ZG'],
      resume: true,
      _metaOverride: async (code) => metaMap.get(code) ?? null,
      _fetchOverride: async ({ sourceIndicatorId }) => {
        fetchedSecond.push(sourceIndicatorId);
        return makeWbBatchFromRaw(
          [
            {
              indicator: { id: sourceIndicatorId, value: metaMap.get(sourceIndicatorId)!.title },
              country: { id: 'AU', value: 'Australia' },
              countryiso3code: 'AUS',
              date: '2024',
              value: 1.43,
            },
          ],
          sourceIndicatorId
        );
      },
    });
    assert.equal(run2.resumedFromJobId, run1.jobId);
    assert.equal(run2.skippedAlreadyCompleted, 1);
    assert.deepEqual(fetchedSecond, ['NY.GDP.MKTP.KD.ZG']);
    assert.deepEqual(run2.metadataRegistered, ['NY.GDP.MKTP.KD.ZG']);
    assert.equal(run2.inserted, 1);
    assert.deepEqual(run2.failedIndicators, []);

    const totals = getGlobalTotals();
    assert.equal(totals.indicatorsCount, 2);
    assert.equal(totals.indicatorsWithObservationsCount, 2);
    assert.equal(totals.observationsCount, 2);
  });
});

test('Master Transformation: historical World Atlas, Rankings rankChange, Overview insights/sync filter, Compare 10/multi, related indicators, and public-safe Sources', async () => {
  await withTempEconomiaDb(async () => {
    upsertEntities([
      {
        id: 'ind',
        slug: 'india',
        name: 'India',
        iso2: 'IN',
        iso3: 'IND',
        isoNumeric: '356',
        m49Code: null,
        region: 'South Asia',
        subregion: null,
        incomeLevel: 'Lower middle income',
        capital: 'New Delhi',
        currencyCode: 'INR',
        currencyName: 'Indian rupee',
        flagEmoji: '🇮🇳',
        entityType: 'country',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'IND',
      },
      {
        id: 'usa',
        slug: 'united-states',
        name: 'United States',
        iso2: 'US',
        iso3: 'USA',
        isoNumeric: '840',
        m49Code: null,
        region: 'North America',
        subregion: null,
        incomeLevel: 'High income',
        capital: 'Washington, D.C.',
        currencyCode: 'USD',
        currencyName: 'US dollar',
        flagEmoji: '🇺🇸',
        entityType: 'country',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'USA',
      },
      {
        id: 'wld',
        slug: 'world',
        name: 'World',
        iso2: '1W',
        iso3: 'WLD',
        isoNumeric: null,
        m49Code: null,
        region: null,
        subregion: null,
        incomeLevel: null,
        capital: null,
        currencyCode: null,
        currencyName: null,
        flagEmoji: '🌐',
        entityType: 'world_aggregate',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'WLD',
      },
    ]);

    upsertIndicators([
      mapWorldBankIndicatorRow(WB_RAW_META_GDP)!,
      mapWorldBankIndicatorRow(WB_RAW_META_GDP_GROWTH)!,
      mapWorldBankIndicatorRow(WB_RAW_META_GDP_PCAP)!,
    ]);

    // Seed GDP (US$): AUS missing 2024 to test zero interpolation in World Atlas
    upsertObservationBatches(
      makeWbBatchFromRaw(
        [
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: 'AU', value: 'Australia' }, countryiso3code: 'AUS', date: '2023', value: 1_700_000_000_000 },
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2023', value: 3_500_000_000_000 },
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2024', value: 3_900_000_000_000 },
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2023', value: 27_000_000_000_000 },
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2024', value: 28_500_000_000_000 },
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: '1W', value: 'World' }, countryiso3code: 'WLD', date: '2023', value: 105_000_000_000_000 },
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP' }, country: { id: '1W', value: 'World' }, countryiso3code: 'WLD', date: '2024', value: 110_000_000_000_000 },
        ],
        'NY.GDP.MKTP.CD'
      )
    );

    // Seed GDP growth where rank swaps between 2023 and 2024
    upsertObservationBatches(
      makeWbBatchFromRaw(
        [
          { indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' }, country: { id: 'AU', value: 'Australia' }, countryiso3code: 'AUS', date: '2023', value: 3.1 },
          { indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' }, country: { id: 'AU', value: 'Australia' }, countryiso3code: 'AUS', date: '2024', value: 1.5 },
          { indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2023', value: 2.5 },
          { indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' }, country: { id: 'IN', value: 'India' }, countryiso3code: 'IND', date: '2024', value: 6.8 },
          { indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' }, country: { id: '1W', value: 'World' }, countryiso3code: 'WLD', date: '2023', value: 2.8 },
          { indicator: { id: 'NY.GDP.MKTP.KD.ZG', value: 'GDP growth' }, country: { id: '1W', value: 'World' }, countryiso3code: 'WLD', date: '2024', value: 3.2 },
        ],
        'NY.GDP.MKTP.KD.ZG'
      )
    );

    // 1. Historical World Atlas: exact 2024 must NOT carry forward Australia's 2023 observation
    const map2024 = getWorldMapPayload('world_bank:NY.GDP.MKTP.CD', '2024');
    assert.ok(map2024.availablePeriods?.includes('2024'));
    assert.ok(map2024.availablePeriods?.includes('2023'));
    assert.equal(map2024.requestedPeriod, '2024');
    assert.equal(map2024.mixedPeriods, false);
    const ausIn2024 = map2024.data.find((d) => d.entityId === 'aus');
    assert.equal(ausIn2024?.value ?? null, null);
    assert.equal(map2024.data.find((d) => d.entityId === 'ind')?.value, 3_900_000_000_000);

    // 2. Rankings: common reference year vs latest + rank movement
    const rank2024 = getRankingsPayload('world_bank:NY.GDP.MKTP.KD.ZG', {
      direction: 'desc',
      period: '2024',
    });
    assert.equal(rank2024.mode, 'common');
    assert.equal(rank2024.previousPeriod, '2023');
    assert.equal(rank2024.excludedAggregates, 1);
    assert.equal(rank2024.entries[0]?.entityId, 'ind');
    assert.equal(rank2024.entries[0]?.previousRank, 2);
    assert.equal(rank2024.entries[0]?.rankChange, 1);
    assert.equal(rank2024.entries[1]?.entityId, 'aus');
    assert.equal(rank2024.entries[1]?.rankChange, -1);

    // 3. Overview: sparklines, insights, and internal sync events excluded from public developments
    upsertDevelopment({
      id: 'dev:discovery:world_bank:test',
      providerId: 'world_bank',
      kind: 'catalogue_update',
      title: 'World Bank catalogue synchronized',
      summary: 'Internal sync log should be hidden publicly',
      categoryId: null,
      referencePeriod: null,
      eventDate: new Date().toISOString(),
      sourceUrl: null,
      entitySlug: null,
    });
    upsertDevelopment({
      id: 'dev:release:imf-weo-2026',
      providerId: 'world_bank',
      kind: 'statistical_release',
      title: 'Official Annual National Accounts Release',
      summary: 'Published annual GDP revisions.',
      categoryId: 'national-accounts',
      referencePeriod: '2024',
      eventDate: new Date().toISOString(),
      sourceUrl: null,
      entitySlug: null,
    });
    const overview = getOverviewPayload();
    const gdpSnap = overview.globalSnapshot.find((m) => m.indicatorId === 'world_bank:NY.GDP.MKTP.CD');
    assert.ok(gdpSnap && (gdpSnap.history?.length ?? 0) >= 2);
    assert.ok(overview.insights && overview.insights.length > 0);
    assert.ok(!overview.recentDevelopments.some((d) => d.id.startsWith('dev:discovery:')));
    assert.ok(overview.recentDevelopments.some((d) => d.id === 'dev:release:imf-weo-2026'));

    // 4. Compare: allows >6 economies (up to 10), warns on mixed geography types & missing data, and multi-indicator
    const singleComp = await compareCountries('world_bank:NY.GDP.MKTP.CD', ['india', 'united-states', 'world', 'australia', 'india', 'united-states', 'australia']);
    assert.ok(singleComp);
    assert.ok(singleComp.warnings.some((w) => w.code === 'MIXED_GEOGRAPHY_TYPES'));
    const multiComp = await compareMultipleIndicators(
      ['world_bank:NY.GDP.MKTP.CD', 'world_bank:NY.GDP.MKTP.KD.ZG'],
      ['india', 'australia']
    );
    assert.equal(multiComp.comparisons.length, 2);
    assert.ok(multiComp.warnings.some((w) => w.code === 'SEPARATE_AXES_REQUIRED'));

    // 5. Related indicators excludes self and returns peer indicators in same category
    const related = getRelatedIndicators('world_bank:NY.GDP.MKTP.CD', 5);
    assert.ok(related.length >= 1);
    assert.ok(!related.some((r) => r.id === 'world_bank:NY.GDP.MKTP.CD'));

    // 6. Public-safe Sources payload strictly strips internal operational fields
    const publicSources = getSourcesPayload();
    assert.deepEqual(Object.keys(publicSources), ['providers']);
    assert.ok(publicSources.providers.length > 0);
    const first = publicSources.providers[0] as unknown as Record<string, unknown>;
    assert.equal(first.envVarName, undefined);
    assert.equal(first.credentialsConfigured, undefined);
    assert.equal(first.lastHealthLatencyMs, undefined);
    assert.equal(first.failedJobsCount, undefined);
    assert.equal(first.observationsCount, undefined);
    assert.ok(typeof first.availabilityLabel === 'string');
  });
});

test('Overview data hygiene: unemployment % unit inference, ETL log exclusion, ranking entityType, and map labels', async () => {
  const uemMeta = mapWorldBankIndicatorRow({
    id: 'SL.UEM.TOTL.ZS',
    name: 'Unemployment, total (% of total labor force) (modeled ILO estimate)',
    unit: '',
    source: { id: '2', value: 'World Development Indicators' },
    sourceNote: 'Modeled ILO estimate.',
    sourceOrganization: 'International Labour Organization',
    topics: [{ id: '10', value: 'Social Protection & Labor' }],
  });
  assert.ok(uemMeta);
  assert.match(uemMeta.unit ?? '', /%/);
  assert.doesNotMatch(uemMeta.unit ?? '', /modeled ilo estimate/i);

  await withTempEconomiaDb(async () => {
    upsertEntities([
      {
        id: 'cym',
        slug: 'cayman-islands',
        name: 'Cayman Islands',
        iso2: 'KY',
        iso3: 'CYM',
        isoNumeric: '136',
        m49Code: null,
        region: 'Latin America & Caribbean',
        subregion: null,
        incomeLevel: 'High income',
        capital: 'George Town',
        currencyCode: 'KYD',
        currencyName: 'Cayman Islands dollar',
        flagEmoji: '🇰🇾',
        entityType: 'territory',
        alternateNames: [],
        sourceKey: 'world_bank',
        sourceCode: 'CYM',
      },
    ]);

    // Simulate legacy DB row where unit was stored as 'modeled ILO estimate'
    upsertIndicators([
      {
        ...uemMeta,
        unit: 'modeled ILO estimate',
      },
    ]);

    upsertObservationBatches([
      {
        series: {
          id: 'world_bank:SL.UEM.TOTL.ZS:aus',
          indicatorId: 'world_bank:SL.UEM.TOTL.ZS',
          entityId: 'aus',
          providerId: 'world_bank',
          sourceSeriesId: 'SL.UEM.TOTL.ZS:aus',
          title: 'Unemployment — Australia',
          frequency: 'Annual',
          unit: 'modeled ILO estimate',
          currency: null,
          seasonalAdjustment: null,
          methodology: null,
          dimensions: {},
          rightsClassification: 'open_redistribution',
          canExport: true,
          attributionText: 'World Bank',
        },
        observations: [
          {
            period: '2024',
            periodSort: 20240000,
            valueNum: 4.1,
            valueText: null,
            unit: 'modeled ILO estimate',
            currency: null,
            statusFlag: 'official',
            obsFlags: null,
            publicationDate: null,
            vintageId: 'latest',
          },
        ],
      },
      {
        series: {
          id: 'world_bank:SL.UEM.TOTL.ZS:cym',
          indicatorId: 'world_bank:SL.UEM.TOTL.ZS',
          entityId: 'cym',
          providerId: 'world_bank',
          sourceSeriesId: 'SL.UEM.TOTL.ZS:cym',
          title: 'Unemployment — Cayman Islands',
          frequency: 'Annual',
          unit: 'modeled ILO estimate',
          currency: null,
          seasonalAdjustment: null,
          methodology: null,
          dimensions: {},
          rightsClassification: 'open_redistribution',
          canExport: true,
          attributionText: 'World Bank',
        },
        observations: [
          {
            period: '2016',
            periodSort: 20160000,
            valueNum: 3.4,
            valueText: null,
            unit: 'modeled ILO estimate',
            currency: null,
            statusFlag: 'official',
            obsFlags: null,
            publicationDate: null,
            vintageId: 'latest',
          },
        ],
      },
    ]);

    const rankRes = getRankingRows('world_bank:SL.UEM.TOTL.ZS', { direction: 'asc', limit: 10 });
    assert.equal(rankRes.entries.length, 2);
    assert.equal(rankRes.entries[0]?.entitySlug, 'cayman-islands');
    assert.equal(rankRes.entries[0]?.entityType, 'territory');
    assert.equal(rankRes.entries[0]?.unit, '%');
    assert.equal(rankRes.entries[1]?.entitySlug, 'australia');
    assert.equal(rankRes.entries[1]?.entityType, 'country');
    assert.equal(rankRes.entries[1]?.unit, '%');

    // Internal campaign / memory limit / metadata sync logs must never leak into public feed
    upsertDevelopment({
      id: 'dev:campaign:core-123',
      providerId: 'world_bank',
      kind: 'statistical_release',
      title: 'Master core campaign stopped_by_memory_limit (RSS 412 MB)',
      summary: 'Synced 120 metadata records before pause',
      categoryId: null,
      referencePeriod: null,
      eventDate: new Date().toISOString(),
      sourceUrl: null,
      entitySlug: null,
    });
    upsertDevelopment({
      id: 'dev:meta:world_bank:456',
      providerId: 'world_bank',
      kind: 'statistical_release',
      title: 'Quarterly catalogue refresh',
      summary: 'Updated 120 metadata records for indicators',
      categoryId: null,
      referencePeriod: null,
      eventDate: new Date().toISOString(),
      sourceUrl: null,
      entitySlug: null,
    });

    const publicDevs = listDevelopments(20, { excludeInternalSync: true });
    assert.equal(publicDevs.length, 0);

    const overview = getOverviewPayload();
    const gdpMap = overview.mapIndicators.find((m) => m.indicatorId === 'world_bank:NY.GDP.MKTP.CD');
    const exportsMap = overview.mapIndicators.find((m) => m.indicatorId === 'world_bank:NE.EXP.GNFS.ZS');
    assert.equal(gdpMap?.label, 'GDP (current US$)');
    assert.ok(exportsMap, 'Expected Trade / Exports (% of GDP) in mapIndicators');
  });
});


