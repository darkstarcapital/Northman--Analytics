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
  neutralizeCsvCell,
  runPriorityObservationIngestion,
} from './economiaService.ts';
import { parseEconomiaAdminEmails } from '../../routes/economiaRoutes.ts';
import {
  areProviderEnvVarsConfigured,
  closeEconomiaDb,
  getEconomiaStorageStats,
  getGlobalTotals,
  isTemporaryDirectoryPath,
  upsertEntities,
  upsertIndicators,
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
