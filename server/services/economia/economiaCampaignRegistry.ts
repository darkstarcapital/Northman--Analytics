import type {
  EconomiaCampaignProfile,
  EconomiaCategoryId,
} from '../../../src/types/economia.ts';
import type { CatalogIndicatorCandidate } from './economiaStore.ts';
import { LIVE_PROVIDER_ADAPTERS } from './providers/registry.ts';
import { CURATED_EUROSTAT_INDICATORS } from './providers/eurostatAdapter.ts';
import { CURATED_ILOSTAT_SERIES } from './providers/ilostatAdapter.ts';
import { CURATED_UN_SDG_SERIES } from './providers/unStatsAdapter.ts';
import { CURATED_WHO_INDICATORS } from './providers/whoAdapter.ts';

export interface CampaignTaskSpec {
  seq: number;
  priorityScore: number;
  providerId: string;
  taskType: 'health' | 'discovery' | 'observations';
  categoryId: EconomiaCategoryId | null;
  indicatorCode: string | null;
  entityFilter: string[] | null;
  startYear: number | null;
  endYear: number | null;
  maxAttempts: number;
  importance: number; // 1..10
  countryBreadth: number; // 1..10
  openLicense: boolean;
  quotaCost: number; // 1..5
  note?: string;
}

export interface UnavailableProviderEntry {
  providerId: string;
  category: 'upstream_outage' | 'metadata_only' | 'requires_credentials' | 'planned';
  reason: string;
}

/**
 * Profile C (on-demand lazy fetch) operational policy.
 */
export const ON_DEMAND_POLICY = {
  maxLiveCallsPerMinute: 12,
  negativeCacheTtlMs: 15 * 60_000,
  defaultStartYear: 2005,
  inFlightDeduplication: true,
} as const;

export const UNAVAILABLE_PROVIDERS: UnavailableProviderEntry[] = [
  {
    providerId: 'bis',
    category: 'upstream_outage',
    reason: 'BIS SDMX v2 API returned HTTP 503 (temporarily unavailable) during live verification.',
  },
  {
    providerId: 'oecd',
    category: 'metadata_only',
    reason: 'OECD SDMX metadata/dataflow discovery works; observation queries return HTTP 403 unless exact DSD dimension key count is resolved. No bulk observation fetch enabled.',
  },
  {
    providerId: 'un_comtrade',
    category: 'requires_credentials',
    reason: 'Requires free-tier UN_COMTRADE_API_KEY (500 calls/day limit; bulk/async strictly disabled).',
  },
  {
    providerId: 'wto',
    category: 'requires_credentials',
    reason: 'Requires free-tier WTO_API_KEY (1 req/sec on /data).',
  },
  {
    providerId: 'faostat',
    category: 'requires_credentials',
    reason: 'Requires FAOSTAT_USERNAME + FAOSTAT_PASSWORD (or FAOSTAT_API_TOKEN) for authenticated access.',
  },
  {
    providerId: 'national_offices',
    category: 'planned',
    reason: 'Framework placeholder for future direct national statistical office connectors.',
  },
];

interface IndicatorSeed {
  providerId: string;
  code: string;
  categoryId: EconomiaCategoryId;
  importance: number; // 1..10
  countryBreadth: number; // 1..10
  defaultStartYear: number;
  openLicense: boolean;
  quotaCost: number;
  tier: 'core' | 'extended';
  note?: string;
}

/**
 * Core Global Macroeconomic Catalogue (Categories 1–7) across verified live providers.
 * Regression baseline GDP / GDP growth / GDP-per-capita stay first.
 */
const CORE_INDICATORS: IndicatorSeed[] = [
  // Category 1 — National Accounts (World Bank baseline first)
  { providerId: 'world_bank', code: 'NY.GDP.MKTP.CD', categoryId: 'national-accounts', importance: 10, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core', note: 'Baseline GDP (current US$)' },
  { providerId: 'world_bank', code: 'NY.GDP.MKTP.KD.ZG', categoryId: 'national-accounts', importance: 10, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core', note: 'Baseline GDP growth (annual %)' },
  { providerId: 'world_bank', code: 'NY.GDP.PCAP.CD', categoryId: 'national-accounts', importance: 10, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core', note: 'Baseline GDP per capita (current US$)' },
  { providerId: 'world_bank', code: 'NY.GDP.MKTP.PP.CD', categoryId: 'national-accounts', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'NY.GNP.PCAP.PP.CD', categoryId: 'national-accounts', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },

  // Category 2 — Inflation & Prices
  { providerId: 'world_bank', code: 'FP.CPI.TOTL.ZG', categoryId: 'inflation-prices', importance: 10, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },

  // Category 3 — Labour Markets
  { providerId: 'world_bank', code: 'SL.UEM.TOTL.ZS', categoryId: 'labour-markets', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'SL.UEM.1524.ZS', categoryId: 'labour-markets', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'SL.TLF.CACT.ZS', categoryId: 'labour-markets', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },

  // Category 4 — Public Finance
  { providerId: 'world_bank', code: 'GC.DOD.TOTL.GD.ZS', categoryId: 'public-finance', importance: 9, countryBreadth: 8, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'GC.TAX.TOTL.GD.ZS', categoryId: 'public-finance', importance: 8, countryBreadth: 8, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },

  // Category 5 — External Trade & Balance of Payments
  { providerId: 'world_bank', code: 'NE.EXP.GNFS.ZS', categoryId: 'external-trade', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'NE.IMP.GNFS.ZS', categoryId: 'external-trade', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'BN.CAB.XOKA.GD.ZS', categoryId: 'external-trade', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'BX.KLT.DINV.WD.GD.ZS', categoryId: 'external-trade', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'FI.RES.TOTL.CD', categoryId: 'external-trade', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },

  // Category 6 — Demographics & Social Health
  { providerId: 'world_bank', code: 'SP.POP.TOTL', categoryId: 'demographics', importance: 10, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'SP.POP.GROW', categoryId: 'demographics', importance: 8, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'SP.URB.TOTL.IN.ZS', categoryId: 'demographics', importance: 7, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },
  { providerId: 'world_bank', code: 'SP.DYN.LE00.IN', categoryId: 'social-development', importance: 9, countryBreadth: 10, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'core' },

  // Category 7 — Monetary & Core Macro Forecasts (IMF DataMapper)
  { providerId: 'imf', code: 'NGDP_RPCH', categoryId: 'national-accounts', importance: 10, countryBreadth: 10, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'NGDPD', categoryId: 'national-accounts', importance: 9, countryBreadth: 10, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'NGDPDPC', categoryId: 'national-accounts', importance: 9, countryBreadth: 10, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'PCPIPCH', categoryId: 'inflation-prices', importance: 10, countryBreadth: 10, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'LUR', categoryId: 'labour-markets', importance: 9, countryBreadth: 8, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'GGXWDG_NGDP', categoryId: 'public-finance', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'GGXCNL_NGDP', categoryId: 'public-finance', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },
  { providerId: 'imf', code: 'BCA_NGDPD', categoryId: 'external-trade', importance: 9, countryBreadth: 9, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'core' },

  // Eurostat core EU/EEA harmonized macro indicators
  ...CURATED_EUROSTAT_INDICATORS.slice(0, 4).map((e) => ({
    providerId: 'eurostat',
    code: e.code,
    categoryId:
      e.code === 'nama_10_gdp'
        ? ('national-accounts' as EconomiaCategoryId)
        : e.code === 'prc_hicp_aind'
          ? ('inflation-prices' as EconomiaCategoryId)
          : e.code === 'une_rt_a'
            ? ('labour-markets' as EconomiaCategoryId)
            : ('public-finance' as EconomiaCategoryId),
    importance: 8,
    countryBreadth: 6,
    defaultStartYear: 2015,
    openLicense: true,
    quotaCost: 2,
    tier: 'core' as const,
  })),

  // WHO GHO core health indicators
  ...CURATED_WHO_INDICATORS.slice(0, 3).map((w) => ({
    providerId: 'who_gho',
    code: w.code,
    categoryId: 'social-development' as EconomiaCategoryId,
    importance: 8,
    countryBreadth: 9,
    defaultStartYear: 2000,
    openLicense: true,
    quotaCost: 2,
    tier: 'core' as const,
  })),

  // ILOSTAT core labour series (filtered CSV API)
  ...CURATED_ILOSTAT_SERIES.slice(0, 3).map((s) => ({
    providerId: 'ilostat',
    code: s.code,
    categoryId: 'labour-markets' as EconomiaCategoryId,
    importance: 8,
    countryBreadth: 8,
    defaultStartYear: 2005,
    openLicense: true,
    quotaCost: 3,
    tier: 'core' as const,
  })),

  // UN SDG core series (bounded M49 total slices)
  ...CURATED_UN_SDG_SERIES.slice(0, 2).map((s) => ({
    providerId: 'un_sdg',
    code: s.code,
    categoryId:
      s.code === 'EG_ACS_ELEC'
        ? ('infrastructure-energy' as EconomiaCategoryId)
        : ('social-development' as EconomiaCategoryId),
    importance: 7,
    countryBreadth: 8,
    defaultStartYear: 2005,
    openLicense: true,
    quotaCost: 3,
    tier: 'core' as const,
  })),
];

/**
 * Extended Global Catalogue — banking, industry, agriculture, energy,
 * environment, digital/telecom, health expenditure, and deeper EU/IMF/ILO series.
 */
const EXTENDED_INDICATORS: IndicatorSeed[] = [
  // Monetary & Banking
  { providerId: 'world_bank', code: 'FR.INR.LEND', categoryId: 'monetary-banking-policy', importance: 7, countryBreadth: 7, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'FM.LBL.BMNY.GD.ZS', categoryId: 'monetary-banking-policy', importance: 7, countryBreadth: 8, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'FS.AST.PRVT.GD.ZS', categoryId: 'financial-system', importance: 7, countryBreadth: 8, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  // Labour gender breakdown
  { providerId: 'world_bank', code: 'SL.UEM.TOTL.MA.ZS', categoryId: 'labour-markets', importance: 6, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'SL.UEM.TOTL.FE.ZS', categoryId: 'labour-markets', importance: 6, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  // Industry, Agriculture & Services
  { providerId: 'world_bank', code: 'NV.AGR.TOTL.ZS', categoryId: 'industry-production', importance: 7, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'NV.IND.MANF.ZS', categoryId: 'industry-production', importance: 7, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'NV.SRV.TOTL.ZS', categoryId: 'industry-production', importance: 6, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  // Energy, Renewables & Environment
  { providerId: 'world_bank', code: 'EG.ELC.ACCS.ZS', categoryId: 'infrastructure-energy', importance: 7, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'EG.FEC.RNEW.ZS', categoryId: 'infrastructure-energy', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'EN.GHG.CO2.PC.CE.AR5', categoryId: 'environment-resources', importance: 8, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  // Social Development & Technology
  { providerId: 'world_bank', code: 'SE.ADT.LITR.ZS', categoryId: 'social-development', importance: 6, countryBreadth: 7, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'SI.POV.DDAY', categoryId: 'social-development', importance: 7, countryBreadth: 7, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'IT.NET.USER.ZS', categoryId: 'technology-innovation', importance: 7, countryBreadth: 9, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },
  { providerId: 'world_bank', code: 'GB.XPD.RSDV.GD.ZS', categoryId: 'technology-innovation', importance: 7, countryBreadth: 6, defaultStartYear: 2000, openLicense: true, quotaCost: 1, tier: 'extended' },

  // Expanded IMF DataMapper series
  { providerId: 'imf', code: 'PPPGDP', categoryId: 'national-accounts', importance: 7, countryBreadth: 10, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'extended' },
  { providerId: 'imf', code: 'PCPIEPCH', categoryId: 'inflation-prices', importance: 7, countryBreadth: 10, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'extended' },
  { providerId: 'imf', code: 'BCA', categoryId: 'external-trade', importance: 7, countryBreadth: 9, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'extended' },
  { providerId: 'imf', code: 'GGX_GDP', categoryId: 'public-finance', importance: 7, countryBreadth: 9, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'extended' },
  { providerId: 'imf', code: 'NGDPRPC_PCH', categoryId: 'national-accounts', importance: 6, countryBreadth: 9, defaultStartYear: 2000, openLicense: false, quotaCost: 1, tier: 'extended' },

  // Expanded Eurostat series
  ...CURATED_EUROSTAT_INDICATORS.slice(4).map((e) => ({
    providerId: 'eurostat',
    code: e.code,
    categoryId:
      e.code === 'demo_pjan'
        ? ('demographics' as EconomiaCategoryId)
        : e.code === 'nrg_ind_ren'
          ? ('infrastructure-energy' as EconomiaCategoryId)
          : e.code === 'nama_10_exi_p6'
            ? ('external-trade' as EconomiaCategoryId)
            : ('public-finance' as EconomiaCategoryId),
    importance: 7,
    countryBreadth: 6,
    defaultStartYear: 2015,
    openLicense: true,
    quotaCost: 2,
    tier: 'extended' as const,
  })),

  // Remaining WHO / ILOSTAT / UN SDG curated series
  ...CURATED_WHO_INDICATORS.slice(3).map((w) => ({
    providerId: 'who_gho',
    code: w.code,
    categoryId: 'social-development' as EconomiaCategoryId,
    importance: 7,
    countryBreadth: 9,
    defaultStartYear: 2000,
    openLicense: true,
    quotaCost: 2,
    tier: 'extended' as const,
  })),
  ...CURATED_ILOSTAT_SERIES.slice(3).map((s) => ({
    providerId: 'ilostat',
    code: s.code,
    categoryId: 'labour-markets' as EconomiaCategoryId,
    importance: 6,
    countryBreadth: 8,
    defaultStartYear: 2005,
    openLicense: true,
    quotaCost: 3,
    tier: 'extended' as const,
  })),
  ...CURATED_UN_SDG_SERIES.slice(2).map((s) => ({
    providerId: 'un_sdg',
    code: s.code,
    categoryId: 'social-development' as EconomiaCategoryId,
    importance: 6,
    countryBreadth: 8,
    defaultStartYear: 2005,
    openLicense: true,
    quotaCost: 3,
    tier: 'extended' as const,
  })),
];

const BASELINE_REGRESSION_IDS = new Set([
  'world_bank:NY.GDP.MKTP.CD',
  'world_bank:NY.GDP.MKTP.KD.ZG',
  'world_bank:NY.GDP.PCAP.CD',
]);

export function computeTaskPriorityScore(input: {
  importance: number;
  countryBreadth: number;
  openLicense: boolean;
  quotaCost: number;
  alreadyPopulated: boolean;
  isBaseline: boolean;
  taskType: 'health' | 'discovery' | 'observations';
}): number {
  if (input.taskType === 'health') return 1000;
  if (input.taskType === 'discovery') return 850;
  let score = input.importance * 20 + input.countryBreadth * 12;
  if (input.openLicense) score += 15;
  score -= input.quotaCost * 6;
  if (input.isBaseline) score += 200;
  if (input.alreadyPopulated && !input.isBaseline) score -= 45;
  return score;
}

export function buildCampaignTasks(
  profile: EconomiaCampaignProfile,
  options: {
    providerFilter?: string[];
    entityFilter?: string[];
    startYear?: number;
    endYear?: number;
    populatedIds?: Set<string>;
    includeDiscovery?: boolean;
  } = {}
): CampaignTaskSpec[] {
  const allowedProviders =
    options.providerFilter && options.providerFilter.length > 0
      ? new Set(options.providerFilter.map((p) => p.trim().toLowerCase()))
      : null;
  const populatedIds = options.populatedIds ?? new Set<string>();
  const includeDiscovery = options.includeDiscovery !== false;

  const seeds: IndicatorSeed[] =
    profile === 'extended'
      ? [...CORE_INDICATORS, ...EXTENDED_INDICATORS]
      : profile === 'core'
        ? [...CORE_INDICATORS]
        : [];

  const filteredSeeds = seeds.filter(
    (s) => !allowedProviders || allowedProviders.has(s.providerId)
  );

  // Determine which live observation providers are included in this plan
  const activeProviders = new Set<string>(filteredSeeds.map((s) => s.providerId));
  // Keep metadata-only OECD discovery in plan when no narrower filter excludes it
  const discoveryProviders = new Set<string>(activeProviders);
  if (includeDiscovery && (!allowedProviders || allowedProviders.has('oecd'))) {
    discoveryProviders.add('oecd');
  }

  const healthProviders = Array.from(
    new Set([...activeProviders, ...discoveryProviders])
  ).sort();

  const tasks: CampaignTaskSpec[] = [];
  let seq = 1;

  for (const pid of healthProviders) {
    tasks.push({
      seq: seq++,
      priorityScore: computeTaskPriorityScore({
        importance: 10,
        countryBreadth: 10,
        openLicense: true,
        quotaCost: 1,
        alreadyPopulated: false,
        isBaseline: false,
        taskType: 'health',
      }),
      providerId: pid,
      taskType: 'health',
      categoryId: null,
      indicatorCode: null,
      entityFilter: null,
      startYear: null,
      endYear: null,
      maxAttempts: 2,
      importance: 10,
      countryBreadth: 10,
      openLicense: true,
      quotaCost: 1,
    });
  }

  if (includeDiscovery) {
    for (const pid of Array.from(discoveryProviders).sort()) {
      tasks.push({
        seq: seq++,
        priorityScore: computeTaskPriorityScore({
          importance: 8,
          countryBreadth: 10,
          openLicense: true,
          quotaCost: 1,
          alreadyPopulated: false,
          isBaseline: false,
          taskType: 'discovery',
        }),
        providerId: pid,
        taskType: 'discovery',
        categoryId: null,
        indicatorCode: null,
        entityFilter: null,
        startYear: null,
        endYear: null,
        maxAttempts: 2,
        importance: 8,
        countryBreadth: 10,
        openLicense: true,
        quotaCost: 1,
        note: pid === 'oecd' ? 'Metadata/dataflow discovery only' : 'Catalogue sync',
      });
    }
  }

  const obsTasks = filteredSeeds.map((seed) => {
    const id = `${seed.providerId}:${seed.code}`;
    const isBaseline = BASELINE_REGRESSION_IDS.has(id);
    const alreadyPopulated = populatedIds.has(id);
    const priorityScore = computeTaskPriorityScore({
      importance: seed.importance,
      countryBreadth: seed.countryBreadth,
      openLicense: seed.openLicense,
      quotaCost: seed.quotaCost,
      alreadyPopulated,
      isBaseline,
      taskType: 'observations',
    });
    return {
      priorityScore,
      seed,
    };
  });

  // Sort observation tasks descending by priority score, preserving declaration order on ties
  obsTasks.sort((a, b) => b.priorityScore - a.priorityScore);

  for (const { seed, priorityScore } of obsTasks) {
    tasks.push({
      seq: seq++,
      priorityScore,
      providerId: seed.providerId,
      taskType: 'observations',
      categoryId: seed.categoryId,
      indicatorCode: seed.code,
      entityFilter:
        options.entityFilter && options.entityFilter.length > 0
          ? [...options.entityFilter]
          : null,
      startYear: options.startYear ?? seed.defaultStartYear,
      endYear: options.endYear ?? null,
      maxAttempts: 2,
      importance: seed.importance,
      countryBreadth: seed.countryBreadth,
      openLicense: seed.openLicense,
      quotaCost: seed.quotaCost,
      note: seed.note,
    });
  }

  return tasks;
}

export function getRegisteredCatalogIndicators(profile: EconomiaCampaignProfile): string[] {
  const seeds =
    profile === 'extended'
      ? [...CORE_INDICATORS, ...EXTENDED_INDICATORS]
      : [...CORE_INDICATORS];
  return seeds.map((s) => `${s.providerId}:${s.code}`);
}

const UNIVERSAL_EXCLUDED_PROVIDERS = new Set([
  'bis', // HTTP 503 upstream outage
  'oecd', // Metadata/dataflow discovery only (observation 403 partial key)
  'un_comtrade', // Requires free-tier API key
  'wto', // Requires free-tier API key
  'faostat', // Requires username/password or token
  'national_offices', // Planned placeholder
]);

const HIGH_VALUE_DOMAIN_KEYWORDS: Array<{ re: RegExp; weight: number }> = [
  { re: /\b(gdp|gross domestic product|gni|gnp|national account|economic growth)\b/i, weight: 28 },
  { re: /\b(inflation|cpi|consumer price|deflator|ppi|producer price)\b/i, weight: 26 },
  { re: /\b(unemployment|employment|labor force|labour force|wage|earnings|jobs?)\b/i, weight: 24 },
  { re: /\b(debt|fiscal|government revenue|tax revenue|deficit|budget|expenditure)\b/i, weight: 22 },
  { re: /\b(export|import|trade|current account|balance of payment|fdi|foreign direct investment|reserve|tariff|exchange rate)\b/i, weight: 22 },
  { re: /\b(interest rate|monetary|money supply|credit|banking|inflation target|central bank|domestic credit)\b/i, weight: 20 },
  { re: /\b(population|fertility|mortality|life expectancy|urban|migration|demograph)\b/i, weight: 20 },
  { re: /\b(poverty|gini|literacy|education|health|hospital|immuniz|water|sanitation|housing)\b/i, weight: 18 },
  { re: /\b(energy|electricity|renewable|carbon|co2|emission|climate|agriculture|forest|water withdrawal)\b/i, weight: 18 },
  { re: /\b(manufacturing|industry|services|value added|industrial production|construction|retail|tourism)\b/i, weight: 16 },
  { re: /\b(internet|broadband|mobile|patent|r&d|research|innovation|technology|digital)\b/i, weight: 16 },
  { re: /\b(household|consumption|savings|investment|capital formation|productivity)\b/i, weight: 16 },
];

const PROVIDER_QUOTA_COST: Record<string, number> = {
  world_bank: 1,
  imf: 1,
  eurostat: 2,
  who_gho: 2,
  ilostat: 3,
  un_sdg: 3,
};

const PROVIDER_RELIABILITY_BONUS: Record<string, number> = {
  world_bank: 24,
  imf: 20,
  eurostat: 16,
  who_gho: 14,
  ilostat: 12,
  un_sdg: 10,
};

export function getEligibleUniversalObservationProviders(providerFilter?: string[]): string[] {
  const allowed =
    providerFilter && providerFilter.length > 0
      ? new Set(providerFilter.map((p) => p.trim().toLowerCase()))
      : null;

  return LIVE_PROVIDER_ADAPTERS.filter((adapter) => {
    const id = adapter.meta.id;
    if (allowed && !allowed.has(id)) return false;
    if (UNIVERSAL_EXCLUDED_PROVIDERS.has(id)) return false;
    if (!adapter.meta.capabilities.observationFetch) return false;
    if (adapter.meta.defaultStatus === 'temporarily_unavailable') return false;
    if (adapter.meta.defaultStatus === 'requires_credentials') return false;
    if (adapter.meta.defaultStatus === 'planned') return false;
    return true;
  })
    .map((a) => a.meta.id)
    .sort();
}

/**
 * Domain-agnostic priority scorer for ANY discovered indicator in the database.
 * Prioritises unpopulated economic indicators across all domains, open licenses,
 * higher frequency, and reliable low-cost APIs without relying on a fixed list.
 */
export function scoreUniversalIndicatorCandidate(
  candidate: CatalogIndicatorCandidate,
  meta: {
    openLicense?: boolean;
    isBaseline?: boolean;
  } = {}
): { score: number; importance: number; countryBreadth: number; quotaCost: number } {
  const id = `${candidate.providerId}:${candidate.sourceIndicatorId}`;
  const isBaseline = meta.isBaseline ?? BASELINE_REGRESSION_IDS.has(id);
  const openLicense = meta.openLicense ?? candidate.providerId !== 'imf';
  const quotaCost = PROVIDER_QUOTA_COST[candidate.providerId] ?? 2;

  const text = `${candidate.title} ${candidate.description ?? ''} ${candidate.sourceIndicatorId}`;
  let keywordBonus = 0;
  for (const kw of HIGH_VALUE_DOMAIN_KEYWORDS) {
    if (kw.re.test(text)) {
      keywordBonus = Math.max(keywordBonus, kw.weight);
    }
  }

  // Slight bonus for headline / total indicators over obscure micro-slices
  const isTotalHeadline = /\b(total|all ages|both sexes|gdp|annual %|%\s*of\s*gdp|per capita)\b/i.test(text);
  const isObscureSlice = /\b(quintile|decile|rural.*female.*15-19|by province|footnote|imputed)\b/i.test(text);

  let importance = 5 + Math.round(keywordBonus / 7);
  if (isTotalHeadline) importance += 1;
  if (isObscureSlice) importance -= 2;
  importance = Math.max(1, Math.min(10, importance));

  const countryBreadth =
    candidate.providerId === 'world_bank' || candidate.providerId === 'imf'
      ? 9
      : candidate.providerId === 'who_gho'
        ? 8
        : candidate.providerId === 'ilostat' || candidate.providerId === 'un_sdg'
          ? 7
          : 6;

  // Higher frequency gets slight freshness boost
  const freqLower = candidate.frequency.toLowerCase();
  const freqBonus = freqLower.includes('month') ? 10 : freqLower.includes('quarter') ? 8 : 4;

  let score =
    importance * 20 +
    countryBreadth * 12 +
    keywordBonus +
    freqBonus +
    (PROVIDER_RELIABILITY_BONUS[candidate.providerId] ?? 0);

  if (openLicense) score += 15;
  score -= quotaCost * 6;
  if (isBaseline) score += 220;
  if (isTotalHeadline) score += 12;
  if (isObscureSlice) score -= 24;

  // Unpopulated indicators get a major gap-closing boost over already-populated ones
  if (!candidate.isPopulated) {
    score += 120;
  } else if (!isBaseline) {
    score -= 90;
  }

  return { score, importance, countryBreadth, quotaCost };
}

export interface UniversalCampaignBuildOptions {
  providerFilter?: string[];
  entityFilter?: string[];
  startYear?: number;
  endYear?: number;
  populatedIds?: Set<string>;
  includeDiscovery?: boolean;
  maxCatalog?: number;
  unpopulatedOnly?: boolean;
}

/**
 * Dynamic Universal Discovery & Ingestion task builder.
 * Generates health + discovery tasks for eligible providers (plus OECD metadata-only),
 * followed by prioritised observation tasks derived dynamically from ALL persisted
 * catalogue metadata candidates (supplemented with core seeds only when the DB catalogue
 * is empty or missing baseline GDP anchors).
 */
export function buildUniversalCampaignTasks(
  candidates: CatalogIndicatorCandidate[],
  options: UniversalCampaignBuildOptions = {}
): CampaignTaskSpec[] {
  const allowedProviders =
    options.providerFilter && options.providerFilter.length > 0
      ? new Set(options.providerFilter.map((p) => p.trim().toLowerCase()))
      : null;
  const includeDiscovery = options.includeDiscovery !== false;
  const maxCatalog = Math.min(Math.max(1, options.maxCatalog ?? 250), 2500);
  const populatedIds = options.populatedIds ?? new Set<string>();

  const eligibleObsProviders = getEligibleUniversalObservationProviders(options.providerFilter);
  const eligibleSet = new Set(eligibleObsProviders);

  const discoveryProviders = new Set<string>(eligibleObsProviders);
  if (includeDiscovery && (!allowedProviders || allowedProviders.has('oecd'))) {
    discoveryProviders.add('oecd');
  }
  const healthProviders = Array.from(
    new Set([...eligibleObsProviders, ...discoveryProviders])
  ).sort();

  const tasks: CampaignTaskSpec[] = [];
  let seq = 1;

  // Phase A: Provider verification (health checks)
  for (const pid of healthProviders) {
    tasks.push({
      seq: seq++,
      priorityScore: 1000,
      providerId: pid,
      taskType: 'health',
      categoryId: null,
      indicatorCode: null,
      entityFilter: null,
      startYear: null,
      endYear: null,
      maxAttempts: 2,
      importance: 10,
      countryBreadth: 10,
      openLicense: true,
      quotaCost: 1,
      note: 'Phase A: provider verification',
    });
  }

  // Phase B: Catalogue discovery (datasets/dataflows/indicators)
  if (includeDiscovery) {
    for (const pid of Array.from(discoveryProviders).sort()) {
      tasks.push({
        seq: seq++,
        priorityScore: 850,
        providerId: pid,
        taskType: 'discovery',
        categoryId: null,
        indicatorCode: null,
        entityFilter: null,
        startYear: null,
        endYear: null,
        maxAttempts: 2,
        importance: 8,
        countryBreadth: 10,
        openLicense: true,
        quotaCost: 1,
        note:
          pid === 'oecd'
            ? 'Phase B: metadata/dataflow discovery only (observation 403 exact-key limit)'
            : 'Phase B: dynamic catalogue discovery',
      });
    }
  }

  // Merge DB catalogue candidates with deduplication
  const seenKeys = new Set<string>();
  const scored: Array<{
    providerId: string;
    code: string;
    categoryId: EconomiaCategoryId;
    startYear: number;
    openLicense: boolean;
    importance: number;
    countryBreadth: number;
    quotaCost: number;
    priorityScore: number;
    note?: string;
  }> = [];

  for (const c of candidates) {
    if (!eligibleSet.has(c.providerId)) continue;
    const key = `${c.providerId}:${c.sourceIndicatorId}`;
    if (seenKeys.has(key)) continue;
    const isPop = c.isPopulated || populatedIds.has(key);
    if (options.unpopulatedOnly && isPop) continue;
    seenKeys.add(key);
    const s = scoreUniversalIndicatorCandidate({ ...c, isPopulated: isPop });
    scored.push({
      providerId: c.providerId,
      code: c.sourceIndicatorId,
      categoryId: c.categoryId || 'additional-statistics',
      startYear: options.startYear ?? (c.providerId === 'eurostat' ? 2015 : 2000),
      openLicense: c.providerId !== 'imf',
      importance: s.importance,
      countryBreadth: s.countryBreadth,
      quotaCost: s.quotaCost,
      priorityScore: s.score,
      note: isPop ? 'Universal refresh' : 'Universal gap-close (unpopulated metadata)',
    });
  }

  // Always ensure curated baselines are represented if eligible & not yet in candidate set
  for (const seed of CORE_INDICATORS) {
    if (!eligibleSet.has(seed.providerId)) continue;
    const key = `${seed.providerId}:${seed.code}`;
    if (seenKeys.has(key)) continue;
    const isPop = populatedIds.has(key);
    if (options.unpopulatedOnly && isPop) continue;
    seenKeys.add(key);
    const priorityScore = computeTaskPriorityScore({
      importance: seed.importance,
      countryBreadth: seed.countryBreadth,
      openLicense: seed.openLicense,
      quotaCost: seed.quotaCost,
      alreadyPopulated: isPop,
      isBaseline: BASELINE_REGRESSION_IDS.has(key),
      taskType: 'observations',
    }) + (isPop ? -40 : 80);
    scored.push({
      providerId: seed.providerId,
      code: seed.code,
      categoryId: seed.categoryId,
      startYear: options.startYear ?? seed.defaultStartYear,
      openLicense: seed.openLicense,
      importance: seed.importance,
      countryBreadth: seed.countryBreadth,
      quotaCost: seed.quotaCost,
      priorityScore,
      note: seed.note ?? 'Core baseline anchor',
    });
  }

  // Sort descending by priority score, then interleave providers lightly on equal scores
  scored.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (a.providerId !== b.providerId) return a.providerId.localeCompare(b.providerId);
    return a.code.localeCompare(b.code);
  });

  // Cap batch size per campaign run to respect Railway Free storage/memory safely
  const selected = scored.slice(0, maxCatalog);

  for (const item of selected) {
    tasks.push({
      seq: seq++,
      priorityScore: item.priorityScore,
      providerId: item.providerId,
      taskType: 'observations',
      categoryId: item.categoryId,
      indicatorCode: item.code,
      entityFilter:
        options.entityFilter && options.entityFilter.length > 0
          ? [...options.entityFilter]
          : null,
      startYear: item.startYear,
      endYear: options.endYear ?? null,
      maxAttempts: 2,
      importance: item.importance,
      countryBreadth: item.countryBreadth,
      openLicense: item.openLicense,
      quotaCost: item.quotaCost,
      note: item.note,
    });
  }

  return tasks;
}
