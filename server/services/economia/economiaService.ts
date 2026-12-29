import type {
  EconomiaComparisonPayload,
  EconomiaComparisonSeries,
  EconomiaComparisonWarning,
  EconomiaCountryDetailPayload,
  EconomiaLeaderGroup,
  EconomiaMultiComparePayload,
  EconomiaObservationRecord,
  EconomiaOverviewPayload,
  EconomiaProviderQuotaSnapshot,
  EconomiaPublicProviderItem,
  EconomiaRankingPayload,
  EconomiaSeriesRecord,
  EconomiaSnapshotMetric,
  EconomiaWorldMapPayload,
} from '../../../src/types/economia.ts';
import { ON_DEMAND_POLICY } from './economiaCampaignRegistry.ts';
import {
  createIngestionJob,
  finishIngestionJob,
  getCache,
  getCountryCoverage,
  getCountryHeadlineMetrics,
  getCountrySeries,
  getDistinctIncomeLevels,
  getDistinctRegions,
  getEconomiaStorageStats,
  getEconomicInsightsFromStore,
  getEntityBySlugOrId,
  getEntitySeriesForIndicator,
  getGlobalTotals,
  getIndicatorById,
  getIndicatorSeriesList,
  getLatestResumableJob,
  getRankingRows,
  getRelatedIndicators,
  getSeriesById,
  getSeriesObservations,
  getWorldMapSeriesData,
  listCountries,
  listDatasets,
  listDevelopments,
  listProviders,
  listRecentJobs,
  markProviderIngested,
  rebuildIndicatorFts,
  searchIndicators,
  setCache,
  setProviderEnabled,
  updateIngestionJobCheckpoint,
  updateProviderHealth,
  upsertDatasets,
  upsertDevelopment,
  upsertEntities,
  upsertIndicators,
  upsertObservationBatches,
  upsertProviders,
} from './economiaStore.ts';
import {
  ALL_PROVIDER_METAS,
  LIVE_PROVIDER_ADAPTERS,
  getProviderAdapter,
} from './providers/registry.ts';
import {
  emptyRejectionBreakdown,
  type DiscoveredIndicator,
  type ObservationRejectionBreakdown,
} from './providers/types.ts';
import { CURATED_WHO_INDICATORS } from './providers/whoAdapter.ts';
import { CURATED_ILOSTAT_SERIES } from './providers/ilostatAdapter.ts';
import { CURATED_UN_SDG_SERIES } from './providers/unStatsAdapter.ts';
import { getUnComtradeQuotaStatus } from './providers/unComtradeAdapter.ts';
import { getWtoQuotaStatus } from './providers/wtoAdapter.ts';
import { getFaostatAuthMode } from './providers/faostatAdapter.ts';

let initialized = false;

export const PRIORITY_WORLD_BANK_INDICATORS: string[] = [
  // National Accounts
  'NY.GDP.MKTP.CD', // GDP (current US$)
  'NY.GDP.MKTP.KD.ZG', // GDP growth (annual %)
  'NY.GDP.PCAP.CD', // GDP per capita (current US$)
  'NY.GDP.MKTP.PP.CD', // GDP, PPP (current international $)
  'NY.GNP.PCAP.PP.CD', // GNI per capita, PPP
  // Labour Markets (including youth & gender breakdowns)
  'SL.UEM.TOTL.ZS', // Unemployment, total (% of labor force, ILO estimate)
  'SL.UEM.1524.ZS', // Unemployment, youth total (% of ages 15-24)
  'SL.UEM.TOTL.MA.ZS', // Unemployment, male (%)
  'SL.UEM.TOTL.FE.ZS', // Unemployment, female (%)
  'SL.TLF.CACT.ZS', // Labor force participation rate (%)
  // Inflation & Prices
  'FP.CPI.TOTL.ZG', // Inflation, consumer prices (annual %)
  // Monetary & Banking
  'FR.INR.LEND', // Lending interest rate (%)
  'FM.LBL.BMNY.GD.ZS', // Broad money (% of GDP)
  // Public Finance
  'GC.DOD.TOTL.GD.ZS', // Central government debt, total (% of GDP)
  'GC.TAX.TOTL.GD.ZS', // Tax revenue (% of GDP)
  // External Trade & Capital
  'NE.EXP.GNFS.ZS', // Exports of goods and services (% of GDP)
  'NE.IMP.GNFS.ZS', // Imports of goods and services (% of GDP)
  'BN.CAB.XOKA.GD.ZS', // Current account balance (% of GDP)
  'BX.KLT.DINV.WD.GD.ZS', // Foreign direct investment, net inflows (% of GDP)
  'FI.RES.TOTL.CD', // Total reserves (includes gold, current US$)
  // Demographics
  'SP.POP.TOTL', // Population, total
  'SP.POP.GROW', // Population growth (annual %)
  'SP.URB.TOTL.IN.ZS', // Urban population (% of total)
  // Industry & Production
  'NV.AGR.TOTL.ZS', // Agriculture, forestry, and fishing, value added (% of GDP)
  'NV.IND.MANF.ZS', // Manufacturing, value added (% of GDP)
  'NV.SRV.TOTL.ZS', // Services, value added (% of GDP)
  // Energy & Environment
  'EG.ELC.ACCS.ZS', // Access to electricity (% of population)
  'EG.FEC.RNEW.ZS', // Renewable energy consumption (% of total final energy)
  'EN.GHG.CO2.PC.CE.AR5', // CO2 emissions per capita
  // Social Development & Technology
  'SP.DYN.LE00.IN', // Life expectancy at birth, total (years)
  'SE.ADT.LITR.ZS', // Literacy rate, adult total (%)
  'SI.POV.DDAY', // Poverty headcount ratio at $2.15/day
  'GB.XPD.RSDV.GD.ZS', // R&D expenditure (% of GDP)
  'IT.NET.USER.ZS', // Individuals using the Internet (% of population)
];

export const PRIORITY_IMF_INDICATORS: string[] = [
  'NGDP_RPCH', // Real GDP growth
  'NGDPD', // Nominal GDP (USD billions)
  'PCPIPCH', // Inflation rate, average consumer prices
  'LUR', // Unemployment rate
  'GGXWDG_NGDP', // General government gross debt (% GDP)
  'BCA_NGDPD', // Current account balance (% GDP)
];

export const PRIORITY_EUROSTAT_INDICATORS: string[] = [
  'nama_10_gdp',
  'prc_hicp_aind',
  'une_rt_a',
  'gov_10dd_edpt1',
];

export function getPriorityIndicatorCodes(providerId: string): string[] {
  if (providerId === 'world_bank') return [...PRIORITY_WORLD_BANK_INDICATORS];
  if (providerId === 'imf') return [...PRIORITY_IMF_INDICATORS];
  if (providerId === 'eurostat') return [...PRIORITY_EUROSTAT_INDICATORS];
  if (providerId === 'who_gho') return CURATED_WHO_INDICATORS.map((i) => i.code);
  if (providerId === 'ilostat') return CURATED_ILOSTAT_SERIES.map((i) => i.code);
  if (providerId === 'un_sdg') return CURATED_UN_SDG_SERIES.map((i) => i.code);
  return [];
}

export function getProviderQuotaSnapshots(): EconomiaProviderQuotaSnapshot[] {
  ensureEconomiaInitialized();
  const providers = listProviders();
  const comtrade = getUnComtradeQuotaStatus();
  const wto = getWtoQuotaStatus();
  const faoMode = getFaostatAuthMode();
  const today = new Date().toISOString().slice(0, 10);

  return providers.map((p) => {
    let day = today;
    let used = 0;
    let limit: number | null = null;
    if (p.id === 'un_comtrade') {
      day = comtrade.day;
      used = comtrade.used;
      limit = comtrade.limit;
    } else if (p.id === 'wto') {
      day = wto.day;
      used = wto.used;
      limit = wto.limit;
    }
    const creds = p.id === 'faostat' ? faoMode !== 'none' : p.credentialsConfigured;
    return {
      providerId: p.id,
      day,
      used,
      limit,
      remaining: limit !== null ? Math.max(0, limit - used) : null,
      credentialsConfigured: creds,
      authRequirement: p.authRequirement,
      status: p.status,
      observationFetchSupported: p.capabilities.observationFetch,
    };
  });
}

export const MAP_INDICATORS: Array<{
  indicatorId: string;
  label: string;
  description: string;
}> = [
  {
    indicatorId: 'world_bank:NY.GDP.MKTP.CD',
    label: 'GDP (current US$)',
    description: 'Gross domestic product at market prices in current US dollars.',
  },
  {
    indicatorId: 'world_bank:NY.GDP.MKTP.KD.ZG',
    label: 'Real GDP Growth (%)',
    description: 'Annual percentage growth rate of GDP at constant prices.',
  },
  {
    indicatorId: 'world_bank:NY.GDP.PCAP.CD',
    label: 'GDP per Capita (US$)',
    description: 'Nominal GDP divided by midyear population.',
  },
  {
    indicatorId: 'world_bank:FP.CPI.TOTL.ZG',
    label: 'CPI Inflation (%)',
    description: 'Annual percentage change in consumer prices.',
  },
  {
    indicatorId: 'world_bank:SL.UEM.TOTL.ZS',
    label: 'Unemployment Rate (%)',
    description: 'Share of the labor force without work but available for employment.',
  },
  {
    indicatorId: 'world_bank:NE.EXP.GNFS.ZS',
    label: 'Exports (% of GDP)',
    description: 'Value of all goods and other market services provided to the rest of the world.',
  },
  {
    indicatorId: 'world_bank:SP.POP.TOTL',
    label: 'Total Population',
    description: 'Total resident population regardless of legal status or citizenship.',
  },
  {
    indicatorId: 'world_bank:SP.DYN.LE00.IN',
    label: 'Life Expectancy (Years)',
    description: 'Expected years of life at birth under prevailing mortality rates.',
  },
  {
    indicatorId: 'world_bank:EG.FEC.RNEW.ZS',
    label: 'Renewable Energy (%)',
    description: 'Share of renewable energy in total final energy consumption.',
  },
];

export const GLOBAL_SNAPSHOT_INDICATORS: string[] = [
  'world_bank:NY.GDP.MKTP.CD',
  'world_bank:NY.GDP.MKTP.KD.ZG',
  'world_bank:FP.CPI.TOTL.ZG',
  'world_bank:SL.UEM.TOTL.ZS',
  'world_bank:SP.POP.TOTL',
  'world_bank:SP.DYN.LE00.IN',
  'world_bank:NE.EXP.GNFS.ZS',
  'world_bank:EG.FEC.RNEW.ZS',
];

export const COUNTRY_HEADLINE_INDICATORS: string[] = [
  'world_bank:NY.GDP.MKTP.CD',
  'world_bank:NY.GDP.MKTP.KD.ZG',
  'world_bank:NY.GDP.PCAP.CD',
  'world_bank:FP.CPI.TOTL.ZG',
  'world_bank:SL.UEM.TOTL.ZS',
  'world_bank:SP.POP.TOTL',
  'world_bank:GC.DOD.TOTL.GD.ZS',
  'world_bank:BN.CAB.XOKA.GD.ZS',
  'world_bank:SP.DYN.LE00.IN',
  'world_bank:SL.UEM.1524.ZS',
];

export function ensureEconomiaInitialized(): void {
  if (initialized) return;
  upsertProviders(ALL_PROVIDER_METAS);
  initialized = true;
}

export async function checkAllProvidersHealth() {
  ensureEconomiaInitialized();
  const results = await Promise.all(
    LIVE_PROVIDER_ADAPTERS.map(async (adapter) => {
      const res = await adapter.checkHealth();
      updateProviderHealth(adapter.meta.id, res);
      return { id: adapter.meta.id, name: adapter.meta.shortName, ...res };
    })
  );
  return {
    checkedAt: new Date().toISOString(),
    providers: listProviders(),
    results,
  };
}

export async function checkSingleProviderHealth(providerId: string) {
  ensureEconomiaInitialized();
  const adapter = getProviderAdapter(providerId);
  if (!adapter) {
    return null;
  }
  const res = await adapter.checkHealth();
  updateProviderHealth(providerId, res);
  return { providerId, ...res };
}

export interface DiscoveryCheckpoint {
  providerId: string;
  phase: 'discovery';
  nextPage: number;
  completedPages: number[];
  failedPages: number[];
  totalAvailable?: number;
  stoppedReason?: string | null;
}

export interface ObservationCheckpoint {
  providerId: string;
  phase: 'observations';
  completedCodes: string[];
  failedCodes: string[];
  skippedAlreadyCompleted: number;
  stoppedReason?: string | null;
}

function parseCheckpointJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function runProviderDiscovery(
  providerId: string,
  options: {
    maxPages?: number;
    pageSize?: number;
    startPage?: number;
    resume?: boolean;
    maxDbMb?: number;
    minFreeMb?: number;
    shouldStop?: () => boolean;
  } = {}
) {
  ensureEconomiaInitialized();
  const adapter = getProviderAdapter(providerId);
  if (!adapter) {
    throw new Error(`No live adapter registered for provider '${providerId}'`);
  }

  const maxDbBytes = options.maxDbMb ? Math.round(options.maxDbMb * 1024 * 1024) : undefined;
  const minFreeBytes = options.minFreeMb ? Math.round(options.minFreeMb * 1024 * 1024) : undefined;

  const priorJob = options.resume ? getLatestResumableJob(providerId, 'catalogue_discovery') : null;
  const priorCheckpoint = priorJob ? parseCheckpointJson<DiscoveryCheckpoint>(priorJob.checkpointJson) : null;
  const completedPagesSet = new Set<number>(priorCheckpoint?.completedPages ?? []);
  const startPage = options.startPage ?? (priorCheckpoint?.nextPage ? Math.max(1, priorCheckpoint.nextPage) : 1);

  const storageBefore = getEconomiaStorageStats({ maxDbBytes, minFreeBytes });
  if (!storageBefore.canIngest) {
    const jobId = createIngestionJob(providerId, 'catalogue_discovery');
    finishIngestionJob(jobId, {
      status: 'partial',
      errorDetails: storageBefore.reason,
      checkpointJson: JSON.stringify({
        providerId,
        phase: 'discovery',
        nextPage: startPage,
        completedPages: Array.from(completedPagesSet).sort((a, b) => a - b),
        failedPages: priorCheckpoint?.failedPages ?? [],
        stoppedReason: storageBefore.reason,
      } satisfies DiscoveryCheckpoint),
    });
    return {
      jobId,
      discovered: 0,
      validated: 0,
      nextPage: startPage,
      resumedFromJobId: priorJob?.id ?? null,
      stoppedEarly: true,
      stoppedReason: storageBefore.reason,
    };
  }

  const jobId = createIngestionJob(providerId, 'catalogue_discovery');
  let discovered = 0;
  let validated = 0;
  let stoppedReason: string | null = null;
  const failedPagesSet = new Set<number>();

  try {
    if (!options.resume || startPage === 1) {
      if (adapter.discoverCountries) {
        const entities = await adapter.discoverCountries();
        discovered += entities.length;
        validated += upsertEntities(entities);
      }

      if (adapter.discoverDatasets) {
        const datasets = await adapter.discoverDatasets();
        discovered += datasets.length;
        validated += upsertDatasets(datasets);
      }
    }

    let indMeta: {
      totalAvailable?: number;
      pagesFetched?: number;
      nextPage?: number;
      failedPages?: number[];
      stoppedEarly?: boolean;
      truncated?: boolean;
    } = {};

    if (adapter.discoverIndicators) {
      const checkStop = () => {
        if (options.shouldStop?.()) {
          stoppedReason = 'Interrupted by operator signal (SIGINT/SIGTERM).';
          return true;
        }
        const st = getEconomiaStorageStats({ maxDbBytes, minFreeBytes });
        if (!st.canIngest) {
          stoppedReason = st.reason;
          return true;
        }
        return false;
      };

      const res = await adapter.discoverIndicators({
        maxPages: options.maxPages,
        pageSize: options.pageSize,
        startPage,
        shouldStop: checkStop,
        onPageChunk: (chunk) => {
          discovered += chunk.indicators.length;
          validated += upsertIndicators(chunk.indicators);
          for (const p of chunk.pagesCompleted) completedPagesSet.add(p);
          for (const fp of chunk.failedPages) failedPagesSet.add(fp);
          const cp: DiscoveryCheckpoint = {
            providerId,
            phase: 'discovery',
            nextPage: chunk.nextPage,
            completedPages: Array.from(completedPagesSet).sort((a, b) => a - b),
            failedPages: Array.from(failedPagesSet).sort((a, b) => a - b),
            totalAvailable: chunk.totalAvailable,
            stoppedReason,
          };
          updateIngestionJobCheckpoint(jobId, {
            recordsDiscovered: discovered,
            recordsDownloaded: discovered,
            recordsValidated: validated,
            recordsRejected: Math.max(0, discovered - validated),
            checkpointJson: JSON.stringify(cp),
          });
        },
      });

      // Adapters that do not call onPageChunk (non-paginated providers) persist once here.
      if (res.indicators.length > 0 && completedPagesSet.size === 0 && !res.pagesFetched) {
        discovered += res.indicators.length;
        validated += upsertIndicators(res.indicators);
      } else if (res.indicators.length > 0 && providerId !== 'world_bank') {
        discovered += res.indicators.length;
        validated += upsertIndicators(res.indicators);
      }

      indMeta = {
        totalAvailable: res.totalAvailable,
        pagesFetched: res.pagesFetched,
        nextPage: res.nextPage ?? startPage + (res.pagesFetched ?? 0),
        failedPages: res.failedPages,
        stoppedEarly: res.stoppedEarly,
        truncated: res.truncated,
      };
    }

    markProviderIngested(providerId);
    rebuildIndicatorFts();

    const now = new Date().toISOString();
    if (validated > 0) {
      upsertDevelopment({
        id: `dev:discovery:${providerId}:${now.slice(0, 10)}`,
        providerId,
        kind: 'catalogue_update',
        title: `${adapter.meta.shortName} catalogue synchronized (${validated.toLocaleString()} metadata records)`,
        summary: `Discovered datasets and indicator metadata directly from ${adapter.meta.name}.`,
        categoryId: null,
        referencePeriod: now.slice(0, 10),
        eventDate: now,
        sourceUrl: adapter.meta.officialUrl,
        entitySlug: null,
      });
    }

    const finalCp: DiscoveryCheckpoint = {
      providerId,
      phase: 'discovery',
      nextPage: indMeta.nextPage ?? startPage,
      completedPages: Array.from(completedPagesSet).sort((a, b) => a - b),
      failedPages: Array.from(failedPagesSet).sort((a, b) => a - b),
      totalAvailable: indMeta.totalAvailable,
      stoppedReason,
    };

    const status: 'completed' | 'partial' =
      indMeta.truncated || indMeta.stoppedEarly || failedPagesSet.size > 0 || Boolean(stoppedReason)
        ? 'partial'
        : 'completed';

    finishIngestionJob(jobId, {
      status,
      recordsDiscovered: discovered,
      recordsDownloaded: discovered,
      recordsValidated: validated,
      recordsRejected: Math.max(0, discovered - validated),
      errorDetails: stoppedReason ?? (failedPagesSet.size > 0 ? `Failed pages: ${Array.from(failedPagesSet).join(', ')}` : null),
      checkpointJson: JSON.stringify(finalCp),
    });

    return {
      jobId,
      discovered,
      validated,
      resumedFromJobId: priorJob?.id ?? null,
      stoppedReason,
      ...indMeta,
    };
  } catch (err) {
    finishIngestionJob(jobId, {
      status: 'failed',
      recordsDiscovered: discovered,
      recordsDownloaded: discovered,
      recordsValidated: validated,
      errorDetails: (err as Error).message,
      checkpointJson: JSON.stringify({
        providerId,
        phase: 'discovery',
        nextPage: startPage,
        completedPages: Array.from(completedPagesSet).sort((a, b) => a - b),
        failedPages: Array.from(failedPagesSet).sort((a, b) => a - b),
        stoppedReason: (err as Error).message,
      } satisfies DiscoveryCheckpoint),
    });
    throw err;
  }
}

function addBreakdown(target: ObservationRejectionBreakdown, delta: ObservationRejectionBreakdown): void {
  target.recordsReceived += delta.recordsReceived;
  target.validRecords += delta.validRecords;
  target.inserted += delta.inserted;
  target.updated += delta.updated;
  target.missingOrNull += delta.missingOrNull;
  target.invalidCountryMapping += delta.invalidCountryMapping;
  target.missingIndicatorMapping += delta.missingIndicatorMapping;
  target.invalidUnit += delta.invalidUnit;
  target.invalidPeriod += delta.invalidPeriod;
  target.constraintFailure += delta.constraintFailure;
  target.otherValidationFailure += delta.otherValidationFailure;
}

export async function ensureIndicatorMetadataExists(
  providerId: string,
  sourceIndicatorId: string,
  metaOverride?: (code: string) => Promise<DiscoveredIndicator | null>
): Promise<{ status: 'exists' | 'registered' | 'missing'; indicatorId: string }> {
  const indicatorId = `${providerId}:${sourceIndicatorId}`;
  const existing = getIndicatorById(indicatorId);
  if (existing) {
    return { status: 'exists', indicatorId };
  }

  const adapter = getProviderAdapter(providerId);
  const fetcher = metaOverride ?? adapter?.fetchIndicatorMetadata?.bind(adapter);
  if (!fetcher) {
    return { status: 'missing', indicatorId };
  }

  const metadata = await fetcher(sourceIndicatorId);
  if (!metadata) {
    return { status: 'missing', indicatorId };
  }

  upsertIndicators([metadata]);
  rebuildIndicatorFts();
  return { status: 'registered', indicatorId: metadata.id };
}

export async function runPriorityObservationIngestion(
  providerId: string,
  options: {
    limit?: number;
    indicatorCodes?: string[];
    entityIds?: string[];
    startYear?: number;
    endYear?: number;
    resume?: boolean;
    maxDbMb?: number;
    minFreeMb?: number;
    shouldStop?: () => boolean;
    onProgress?: (info: {
      index: number;
      total: number;
      code: string;
      status: 'ok' | 'skipped_checkpoint' | 'failed' | 'stopped';
      metadataStatus?: 'exists' | 'registered' | 'missing';
      seriesUpserted: number;
      inserted: number;
      updated: number;
      rejected: number;
      breakdown: ObservationRejectionBreakdown;
      error?: string;
    }) => void;
    _fetchOverride?: (params: {
      sourceIndicatorId: string;
      entityIds?: string[];
      startYear?: number;
      endYear?: number;
    }) => ReturnType<NonNullable<NonNullable<ReturnType<typeof getProviderAdapter>>['fetchObservations']>>;
    _metaOverride?: (code: string) => Promise<DiscoveredIndicator | null>;
  } = {}
): Promise<{
  jobId: string;
  resumedFromJobId: string | null;
  codesPlanned: number;
  codesProcessed: number;
  skippedAlreadyCompleted: number;
  seriesUpserted: number;
  observationsUpserted: number;
  inserted: number;
  updated: number;
  rejected: number;
  breakdown: ObservationRejectionBreakdown;
  metadataRegistered: string[];
  failedIndicators: string[];
  stoppedEarly: boolean;
  stoppedReason: string | null;
}> {
  ensureEconomiaInitialized();
  const adapter = getProviderAdapter(providerId);
  if (!options._fetchOverride && (!adapter || !adapter.fetchObservations)) {
    throw new Error(`Provider '${providerId}' does not support bulk observation ingestion.`);
  }

  const allCodes =
    options.indicatorCodes && options.indicatorCodes.length > 0
      ? options.indicatorCodes
      : getPriorityIndicatorCodes(providerId);
  const codes =
    options.limit !== undefined && options.limit > 0
      ? allCodes.slice(0, Math.min(options.limit, allCodes.length))
      : allCodes;

  const maxDbBytes = options.maxDbMb ? Math.round(options.maxDbMb * 1024 * 1024) : undefined;
  const minFreeBytes = options.minFreeMb ? Math.round(options.minFreeMb * 1024 * 1024) : undefined;

  const priorJob = options.resume ? getLatestResumableJob(providerId, 'priority_macro_ingestion') : null;
  const priorCheckpoint = priorJob ? parseCheckpointJson<ObservationCheckpoint>(priorJob.checkpointJson) : null;
  const completedSet = new Set<string>(priorCheckpoint?.completedCodes ?? []);
  const failedSet = new Set<string>();
  const metadataRegistered: string[] = [];
  const totalBreakdown = emptyRejectionBreakdown();

  const jobId = createIngestionJob(providerId, 'priority_macro_ingestion');

  let seriesUpserted = 0;
  let observationsUpserted = 0;
  let inserted = 0;
  let updated = 0;
  let rejected = 0;
  let codesProcessed = 0;
  let skippedAlreadyCompleted = 0;
  let stoppedEarly = false;
  let stoppedReason: string | null = null;

  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i];

    if (options.resume && completedSet.has(code)) {
      skippedAlreadyCompleted += 1;
      options.onProgress?.({
        index: i + 1,
        total: codes.length,
        code,
        status: 'skipped_checkpoint',
        seriesUpserted: 0,
        inserted: 0,
        updated: 0,
        rejected: 0,
        breakdown: emptyRejectionBreakdown(),
      });
      continue;
    }

    if (options.shouldStop?.()) {
      stoppedEarly = true;
      stoppedReason = 'Interrupted by operator signal (SIGINT/SIGTERM).';
      options.onProgress?.({
        index: i + 1,
        total: codes.length,
        code,
        status: 'stopped',
        seriesUpserted: 0,
        inserted: 0,
        updated: 0,
        rejected: 0,
        breakdown: emptyRejectionBreakdown(),
        error: stoppedReason,
      });
      break;
    }

    const storage = getEconomiaStorageStats({ maxDbBytes, minFreeBytes });
    if (!storage.canIngest) {
      stoppedEarly = true;
      stoppedReason = storage.reason;
      options.onProgress?.({
        index: i + 1,
        total: codes.length,
        code,
        status: 'stopped',
        seriesUpserted: 0,
        inserted: 0,
        updated: 0,
        rejected: 0,
        breakdown: emptyRejectionBreakdown(),
        error: stoppedReason ?? 'Storage safeguard triggered',
      });
      break;
    }

    try {
      const metaCheck = await ensureIndicatorMetadataExists(providerId, code, options._metaOverride);
      if (metaCheck.status === 'registered') {
        metadataRegistered.push(code);
      }

      const fetchFn = options._fetchOverride ?? adapter!.fetchObservations!.bind(adapter);
      const batches = await fetchFn({
        sourceIndicatorId: code,
        entityIds: options.entityIds,
        startYear: options.startYear ?? (providerId === 'eurostat' ? 2015 : 2000),
        endYear: options.endYear,
      });
      const stats = upsertObservationBatches(batches);
      seriesUpserted += stats.seriesUpserted;
      observationsUpserted += stats.observationsUpserted;
      inserted += stats.inserted;
      updated += stats.updated;
      rejected += stats.rejected;
      addBreakdown(totalBreakdown, stats.breakdown);
      codesProcessed += 1;

      // Never treat a 100% persistence rejection as a successful completion
      const completeRejection = stats.observationsUpserted === 0 && stats.rejected > 0;
      if (completeRejection) {
        failedSet.add(code);
        const reasons: string[] = [];
        if (stats.breakdown.missingIndicatorMapping > 0) reasons.push(`missingIndicatorMapping=${stats.breakdown.missingIndicatorMapping}`);
        if (stats.breakdown.invalidCountryMapping > 0) reasons.push(`invalidCountryMapping=${stats.breakdown.invalidCountryMapping}`);
        if (stats.breakdown.invalidPeriod > 0) reasons.push(`invalidPeriod=${stats.breakdown.invalidPeriod}`);
        if (stats.breakdown.invalidUnit > 0) reasons.push(`invalidUnit=${stats.breakdown.invalidUnit}`);
        if (stats.breakdown.constraintFailure > 0) reasons.push(`constraintFailure=${stats.breakdown.constraintFailure}`);
        if (stats.breakdown.otherValidationFailure > 0) reasons.push(`otherValidationFailure=${stats.breakdown.otherValidationFailure}`);
        options.onProgress?.({
          index: i + 1,
          total: codes.length,
          code,
          status: 'failed',
          metadataStatus: metaCheck.status,
          seriesUpserted: 0,
          inserted: 0,
          updated: 0,
          rejected: stats.rejected,
          breakdown: stats.breakdown,
          error: `All ${stats.rejected} observations failed validation (${reasons.join(', ')})`,
        });
      } else {
        completedSet.add(code);
        failedSet.delete(code);
        options.onProgress?.({
          index: i + 1,
          total: codes.length,
          code,
          status: 'ok',
          metadataStatus: metaCheck.status,
          seriesUpserted: stats.seriesUpserted,
          inserted: stats.inserted,
          updated: stats.updated,
          rejected: stats.rejected,
          breakdown: stats.breakdown,
        });
      }
    } catch (err) {
      failedSet.add(code);
      codesProcessed += 1;
      options.onProgress?.({
        index: i + 1,
        total: codes.length,
        code,
        status: 'failed',
        seriesUpserted: 0,
        inserted: 0,
        updated: 0,
        rejected: 0,
        breakdown: emptyRejectionBreakdown(),
        error: (err as Error).message,
      });
    }

    const checkpoint: ObservationCheckpoint = {
      providerId,
      phase: 'observations',
      completedCodes: Array.from(completedSet),
      failedCodes: Array.from(failedSet),
      skippedAlreadyCompleted,
      stoppedReason,
    };
    updateIngestionJobCheckpoint(jobId, {
      recordsDiscovered: codes.length,
      recordsDownloaded: totalBreakdown.recordsReceived,
      recordsValidated: observationsUpserted,
      recordsRejected: rejected,
      errorDetails: failedSet.size ? `Failed indicators: ${Array.from(failedSet).join(', ')}` : null,
      checkpointJson: JSON.stringify(checkpoint),
    });
  }

  markProviderIngested(providerId);

  const now = new Date().toISOString();
  if (observationsUpserted > 0 && adapter) {
    upsertDevelopment({
      id: `dev:ingest:${providerId}:${now.slice(0, 10)}`,
      providerId,
      kind: 'statistical_release',
      title: `${adapter.meta.shortName} macro series updated (${observationsUpserted.toLocaleString()} observations)`,
      summary: `Upserted ${seriesUpserted.toLocaleString()} country and aggregate time series (${inserted.toLocaleString()} inserted, ${updated.toLocaleString()} updated).`,
      categoryId: 'national-accounts',
      referencePeriod: now.slice(0, 7),
      eventDate: now,
      sourceUrl: adapter.meta.officialUrl,
      entitySlug: null,
    });
  }

  const failedIndicators = Array.from(failedSet);
  const finalCheckpoint: ObservationCheckpoint = {
    providerId,
    phase: 'observations',
    completedCodes: Array.from(completedSet),
    failedCodes: failedIndicators,
    skippedAlreadyCompleted,
    stoppedReason,
  };

  const finalStatus: 'completed' | 'partial' | 'failed' =
    stoppedEarly
      ? 'partial'
      : failedIndicators.length === 0
        ? 'completed'
        : seriesUpserted > 0 || skippedAlreadyCompleted > 0
          ? 'partial'
          : 'failed';

  finishIngestionJob(jobId, {
    status: finalStatus,
    recordsDiscovered: codes.length,
    recordsDownloaded: totalBreakdown.recordsReceived,
    recordsValidated: observationsUpserted,
    recordsRejected: rejected,
    errorDetails:
      stoppedReason ??
      (failedIndicators.length ? `Failed indicators: ${failedIndicators.join(', ')}` : null),
    checkpointJson: JSON.stringify(finalCheckpoint),
  });

  return {
    jobId,
    resumedFromJobId: priorJob?.id ?? null,
    codesPlanned: codes.length,
    codesProcessed,
    skippedAlreadyCompleted,
    seriesUpserted,
    observationsUpserted,
    inserted,
    updated,
    rejected,
    breakdown: totalBreakdown,
    metadataRegistered,
    failedIndicators,
    stoppedEarly,
    stoppedReason,
  };
}

const lazyFetchTimestamps: number[] = [];
const lazyFetchInFlight = new Map<string, Promise<{ fetched: boolean; observationsAdded: number }>>();
const lazyFetchNegativeCache = new Map<string, number>();

export function _resetLazyFetchStateForTests(): void {
  lazyFetchTimestamps.length = 0;
  lazyFetchInFlight.clear();
  lazyFetchNegativeCache.clear();
}

export async function lazyFetchIndicatorIfMissing(
  indicatorId: string,
  entityIds?: string[],
  options: {
    _fetchOverride?: (params: {
      sourceIndicatorId: string;
      entityIds?: string[];
      startYear?: number;
    }) => ReturnType<NonNullable<NonNullable<ReturnType<typeof getProviderAdapter>>['fetchObservations']>>;
  } = {}
): Promise<{ fetched: boolean; observationsAdded: number; rateLimited?: boolean; cachedNegative?: boolean }> {
  ensureEconomiaInitialized();
  const indicator = getIndicatorById(indicatorId);
  if (!indicator) return { fetched: false, observationsAdded: 0 };

  const adapter = getProviderAdapter(indicator.providerId);
  if (!options._fetchOverride && (!adapter || !adapter.fetchObservations)) {
    return { fetched: false, observationsAdded: 0 };
  }

  const dedupKey = `${indicatorId}:${(entityIds ?? ['all']).slice().sort().join(',')}`;
  const now = Date.now();
  const negExpiry = lazyFetchNegativeCache.get(dedupKey);
  if (negExpiry && negExpiry > now) {
    return { fetched: false, observationsAdded: 0, cachedNegative: true };
  }
  if (negExpiry) {
    lazyFetchNegativeCache.delete(dedupKey);
  }

  const existing = lazyFetchInFlight.get(dedupKey);
  if (existing) {
    return existing;
  }

  // Enforce rolling 60-second global budget for Profile C on-demand calls
  const cutoff = now - 60_000;
  while (lazyFetchTimestamps.length > 0 && lazyFetchTimestamps[0] < cutoff) {
    lazyFetchTimestamps.shift();
  }
  if (lazyFetchTimestamps.length >= ON_DEMAND_POLICY.maxLiveCallsPerMinute) {
    return { fetched: false, observationsAdded: 0, rateLimited: true };
  }
  lazyFetchTimestamps.push(now);

  const task = (async () => {
    try {
      const fetchFn = options._fetchOverride ?? adapter!.fetchObservations!.bind(adapter);
      const batches = await fetchFn({
        sourceIndicatorId: indicator.sourceIndicatorId,
        entityIds,
        startYear: ON_DEMAND_POLICY.defaultStartYear,
      });
      if (!batches.length) {
        lazyFetchNegativeCache.set(dedupKey, Date.now() + ON_DEMAND_POLICY.negativeCacheTtlMs);
        return { fetched: true, observationsAdded: 0 };
      }
      const stats = upsertObservationBatches(batches);
      if (stats.observationsUpserted === 0) {
        lazyFetchNegativeCache.set(dedupKey, Date.now() + ON_DEMAND_POLICY.negativeCacheTtlMs);
      }
      return { fetched: true, observationsAdded: stats.observationsUpserted };
    } catch {
      lazyFetchNegativeCache.set(dedupKey, Date.now() + ON_DEMAND_POLICY.negativeCacheTtlMs);
      return { fetched: false, observationsAdded: 0 };
    } finally {
      lazyFetchInFlight.delete(dedupKey);
    }
  })();

  lazyFetchInFlight.set(dedupKey, task);
  return task;
}

export function getOverviewPayload(): EconomiaOverviewPayload {
  ensureEconomiaInitialized();
  const cached = getCache<EconomiaOverviewPayload>('overview_v3');
  if (cached) return cached;

  const totals = getGlobalTotals();
  const worldEntity = getEntityBySlugOrId('wld');
  const rawGlobalSnapshot = worldEntity
    ? getCountryHeadlineMetrics(worldEntity.id, GLOBAL_SNAPSHOT_INDICATORS, {
        includeHistory: true,
        historyLimit: 12,
      })
    : [];

  const normalizePercentUnit = (unit: string | null, label: string): string | null => {
    const labelLower = label.toLowerCase();
    const impliesPct =
      labelLower.includes('(%)') ||
      labelLower.includes('(% of') ||
      labelLower.includes('annual %') ||
      labelLower.includes('percent');
    if ((!unit || /^(modeled|modelled|estimate)/i.test(unit.trim())) && impliesPct) {
      return '%';
    }
    return unit;
  };

  const globalSnapshot = rawGlobalSnapshot.map((m) => ({
    ...m,
    unit: normalizePercentUnit(m.unit, m.label),
  }));

  const leaderDefs: Array<{ indicatorId: string; title: string; direction: 'desc' | 'asc' }> = [
    { indicatorId: 'world_bank:NY.GDP.MKTP.CD', title: 'Largest Economies (GDP, current US$)', direction: 'desc' },
    { indicatorId: 'world_bank:NY.GDP.MKTP.KD.ZG', title: 'Fastest Growing Economies (%)', direction: 'desc' },
    { indicatorId: 'world_bank:FP.CPI.TOTL.ZG', title: 'Lowest CPI Inflation (%)', direction: 'asc' },
    { indicatorId: 'world_bank:SL.UEM.TOTL.ZS', title: 'Lowest Unemployment Rate (%)', direction: 'asc' },
  ];

  const leaderGroups: EconomiaLeaderGroup[] = [];
  for (const def of leaderDefs) {
    const res = getRankingRows(def.indicatorId, { direction: def.direction, limit: 30 });
    if (res.indicator && res.entries.length > 0) {
      const normalizedUnit = normalizePercentUnit(res.indicator.unit, res.indicator.title || def.title);
      leaderGroups.push({
        indicatorId: res.indicator.id,
        title: def.title,
        unit: normalizedUnit,
        referencePeriod: res.resolvedPeriod,
        providerName: res.indicator.providerName ?? res.indicator.providerId,
        direction: def.direction,
        entries: res.entries.map((e) => ({
          ...e,
          unit: normalizePercentUnit(e.unit, res.indicator!.title || def.title),
        })),
      });
    }
  }

  const mapIndicators = MAP_INDICATORS.map((m) => {
    const ind = getIndicatorById(m.indicatorId);
    return {
      indicatorId: m.indicatorId,
      label: m.label,
      unit: normalizePercentUnit(ind?.unit ?? null, m.label),
      providerName: ind?.providerName ?? 'World Bank',
      description: m.description,
    };
  });

  const featuredSlugs = new Set([
    'united-states',
    'china',
    'india',
    'germany',
    'japan',
    'australia',
    'brazil',
    'south-africa',
  ]);
  const featuredEconomies = listCountries({ entityType: 'countries', sortBy: 'gdp' })
    .filter((c) => featuredSlugs.has(c.slug))
    .slice(0, 8);

  const insights = getEconomicInsightsFromStore();

  // Only surface genuine economic releases/revisions — exclude internal ingestion/catalogue sync logs
  const recentDevelopments = listDevelopments(8, { excludeInternalSync: true });

  const payload: EconomiaOverviewPayload = {
    totals,
    globalSnapshot,
    leaderGroups,
    mapIndicators,
    recentDevelopments,
    insights,
    featuredEconomies,
    coverageNote:
      'Economia separates sovereign countries, territories, and regional/world aggregates. Missing values indicate unreported observations and are never replaced with zero.',
  };

  setCache('overview_v3', payload, 60_000);
  return payload;
}

export function getWorldMapPayload(indicatorId?: string, period?: string | null): EconomiaWorldMapPayload {
  ensureEconomiaInitialized();
  const targetId = indicatorId?.trim() || 'world_bank:NY.GDP.MKTP.CD';
  const raw = getWorldMapSeriesData(targetId, period);
  return {
    indicator: raw.indicator
      ? {
          id: raw.indicator.id,
          title: raw.indicator.title,
          unit: raw.indicator.unit,
          providerId: raw.indicator.providerId,
          providerName: raw.indicator.providerName ?? raw.indicator.providerId,
          frequency: raw.indicator.frequency,
          attributionText: raw.indicator.attributionText,
          licenseLabel: raw.indicator.licenseLabel,
        }
      : null,
    referencePeriod: raw.referencePeriod,
    requestedPeriod: raw.requestedPeriod,
    availablePeriods: raw.availablePeriods,
    mixedPeriods: raw.mixedPeriods,
    coverageNote: raw.coverageNote,
    min: raw.min,
    max: raw.max,
    countriesWithData: raw.countriesWithData,
    countriesTotal: raw.countriesTotal,
    data: raw.data,
  };
}

export function getCountriesDirectory(params: {
  q?: string;
  region?: string;
  incomeLevel?: string;
  entityType?: 'countries' | 'territories' | 'aggregates' | 'all';
  sortBy?: 'name' | 'gdp' | 'population' | 'series';
  hasDataOnly?: boolean;
}) {
  ensureEconomiaInitialized();
  return {
    items: listCountries(params),
    regions: getDistinctRegions(),
    incomeLevels: getDistinctIncomeLevels(),
    totals: getGlobalTotals(),
  };
}

export function getCountryDetail(slug: string): EconomiaCountryDetailPayload | null {
  ensureEconomiaInitialized();
  const entity = getEntityBySlugOrId(slug);
  if (!entity) return null;
  const coverage = getCountryCoverage(entity.id);
  const headlineMetrics: EconomiaSnapshotMetric[] = getCountryHeadlineMetrics(
    entity.id,
    COUNTRY_HEADLINE_INDICATORS,
    { includeHistory: true, historyLimit: 12 }
  );
  const seriesInfo = getCountrySeries(entity.id, { page: 1, pageSize: 60 });
  return {
    entity,
    coverage,
    headlineMetrics,
    seriesTotal: seriesInfo.total,
    seriesSample: seriesInfo.items,
    availableProviders: seriesInfo.availableProviders,
    availableFrequencies: seriesInfo.availableFrequencies,
  };
}

export async function getIndicatorDetailWithLazyFetch(
  indicatorId: string,
  entitySlug?: string
) {
  ensureEconomiaInitialized();
  let indicator = getIndicatorById(indicatorId);
  if (!indicator) return null;

  let lazyFetched = false;
  if (indicator.seriesCount === 0) {
    const targetEntity = entitySlug ? getEntityBySlugOrId(entitySlug) : null;
    const res = await lazyFetchIndicatorIfMissing(
      indicator.id,
      targetEntity?.iso3 ? [targetEntity.iso3] : undefined
    );
    lazyFetched = res.fetched && res.observationsAdded > 0;
    if (lazyFetched) {
      indicator = getIndicatorById(indicator.id) ?? indicator;
    }
  }

  const seriesList = getIndicatorSeriesList(indicator.id, { limit: 220 });
  let selectedSeries: EconomiaSeriesRecord | null = null;
  let observations: EconomiaObservationRecord[] = [];

  if (entitySlug) {
    const ent = getEntityBySlugOrId(entitySlug);
    if (ent) {
      const found = getEntitySeriesForIndicator(indicator.id, ent.id);
      if (found) {
        selectedSeries = found.series;
        observations = found.observations;
      } else {
        // Attempt lazy fetch for this specific entity
        const res = await lazyFetchIndicatorIfMissing(indicator.id, ent.iso3 ? [ent.iso3] : undefined);
        if (res.observationsAdded > 0) {
          const refound = getEntitySeriesForIndicator(indicator.id, ent.id);
          if (refound) {
            selectedSeries = refound.series;
            observations = refound.observations;
            indicator = getIndicatorById(indicator.id) ?? indicator;
          }
        }
      }
    }
  }

  if (!selectedSeries && seriesList.length > 0) {
    const preferred =
      seriesList.find((s) => s.entityIso3 === 'USA') ??
      seriesList.find((s) => s.entityIso3 === 'IND') ??
      seriesList.find((s) => s.entityIso3 === 'AUS') ??
      seriesList[0];
    selectedSeries = preferred;
    observations = getSeriesObservations(preferred.id, 200);
  }

  const relatedIndicators = getRelatedIndicators(indicator.id, 6);

  return {
    indicator,
    seriesList,
    selectedSeries,
    observations,
    relatedIndicators,
    lazyFetched,
  };
}

export function buildComparisonWarnings(seriesList: EconomiaComparisonSeries[]): {
  warnings: EconomiaComparisonWarning[];
  comparable: boolean;
} {
  const warnings: EconomiaComparisonWarning[] = [];
  const available = seriesList.filter((s) => s.available);
  const missing = seriesList.filter((s) => !s.available);

  if (missing.length > 0 && available.length > 0) {
    warnings.push({
      severity: 'info',
      code: 'MISSING_DATA',
      message: `Observations are not currently available for ${missing.map((m) => m.entity.name).join(', ')}. Missing values are left blank rather than treated as zero.`,
    });
  }

  if (available.length < 2) {
    return { warnings, comparable: true };
  }

  const units = new Set(available.map((s) => (s.series.unit ?? 'unspecified').toLowerCase()));
  if (units.size > 1) {
    warnings.push({
      severity: 'warning',
      code: 'MIXED_UNITS',
      message: `Selected series use different units (${[...units].join(' vs ')}). Interpret raw levels with caution.`,
    });
  }

  const currencies = new Set(
    available.map((s) => s.series.currency?.trim().toUpperCase()).filter((c): c is string => Boolean(c))
  );
  if (currencies.size > 1) {
    warnings.push({
      severity: 'warning',
      code: 'MIXED_CURRENCIES',
      message: `Selected series are reported in different currencies (${[...currencies].join(' vs ')}).`,
    });
  }

  const freqs = new Set(available.map((s) => s.series.frequency.toLowerCase()));
  if (freqs.size > 1) {
    warnings.push({
      severity: 'warning',
      code: 'MIXED_FREQUENCY',
      message: `Selected series use different reporting frequencies (${[...freqs].join(' vs ')}).`,
    });
  }

  const entityCategories = new Set(
    available.map((s) =>
      s.entity.entityType === 'country' || s.entity.entityType === 'territory' || s.entity.entityType === 'other_area'
        ? 'sovereign_or_territory'
        : 'aggregate'
    )
  );
  if (entityCategories.size > 1) {
    warnings.push({
      severity: 'warning',
      code: 'MIXED_GEOGRAPHY_TYPES',
      message: 'This comparison mixes sovereign economies/territories with regional, economic-group, or world aggregates.',
    });
  }

  const latestPeriods = new Set(
    available.map((s) => s.series.latestPeriod).filter((p): p is string => Boolean(p))
  );
  if (latestPeriods.size > 1) {
    warnings.push({
      severity: 'info',
      code: 'MIXED_LATEST_PERIODS',
      message: `Latest available observations differ by economy (${[...latestPeriods].sort().join(', ')}).`,
    });
  }

  const hasProjections = available.some((s) =>
    s.observations.some((o) => o.statusFlag === 'projection' || o.statusFlag === 'forecast')
  );
  if (hasProjections) {
    warnings.push({
      severity: 'info',
      code: 'CONTAINS_PROJECTIONS',
      message: 'One or more series include official provider projections or forecasts for recent/future periods.',
    });
  }

  const hasModelled = available.some((s) => /estimate/i.test(s.series.title));
  if (hasModelled) {
    warnings.push({
      severity: 'info',
      code: 'MODELLED_ESTIMATE',
      message: 'This indicator includes modelled estimates (e.g. harmonised international estimates).',
    });
  }

  return {
    warnings,
    comparable: units.size <= 1 && freqs.size <= 1 && currencies.size <= 1,
  };
}

export async function compareCountries(
  indicatorId: string,
  entitySlugs: string[]
): Promise<EconomiaComparisonPayload | null> {
  ensureEconomiaInitialized();
  const indicator = getIndicatorById(indicatorId);
  if (!indicator) return null;

  const cleanSlugs = [...new Set(entitySlugs.map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 10);
  const seriesResults: EconomiaComparisonSeries[] = [];
  const periodSet = new Set<string>();

  for (const slug of cleanSlugs) {
    const entity = getEntityBySlugOrId(slug);
    if (!entity) continue;

    let found = getEntitySeriesForIndicator(indicator.id, entity.id);
    if (!found && indicator.seriesCount === 0) {
      await lazyFetchIndicatorIfMissing(indicator.id, entity.iso3 ? [entity.iso3] : undefined);
      found = getEntitySeriesForIndicator(indicator.id, entity.id);
    }

    if (found) {
      for (const o of found.observations) {
        if (o.valueNum !== null) periodSet.add(o.period);
      }
      seriesResults.push({
        entity,
        series: found.series,
        observations: found.observations,
        available: true,
      });
    } else {
      seriesResults.push({
        entity,
        series: {
          id: `${indicator.id}:${entity.id}:missing`,
          indicatorId: indicator.id,
          entityId: entity.id,
          entityName: entity.name,
          entitySlug: entity.slug,
          entityIso3: entity.iso3,
          providerId: indicator.providerId,
          providerName: indicator.providerName,
          sourceSeriesId: `${indicator.sourceIndicatorId}.${entity.iso3 ?? entity.id.toUpperCase()}`,
          title: `${indicator.title} — ${entity.name}`,
          frequency: indicator.frequency,
          unit: indicator.unit,
          currency: null,
          seasonalAdjustment: null,
          methodology: indicator.methodology,
          dimensions: {},
          earliestPeriod: null,
          latestPeriod: null,
          latestValue: null,
          latestValueText: null,
          observationsCount: 0,
          rightsClassification: indicator.rightsClassification,
          canExport: indicator.canExport,
          attributionText: indicator.attributionText,
          lastRetrievedAt: null,
        },
        observations: [],
        available: false,
        note: `No published observation available from ${indicator.providerName ?? indicator.providerId} for ${entity.name}.`,
      });
    }
  }

  const { warnings, comparable } = buildComparisonWarnings(seriesResults);
  const periods = [...periodSet].sort();

  return {
    indicator,
    series: seriesResults,
    warnings,
    comparable,
    periods,
  };
}

export async function compareMultipleIndicators(
  indicatorIds: string[],
  entitySlugs: string[]
): Promise<EconomiaMultiComparePayload> {
  ensureEconomiaInitialized();
  const cleanInds = [...new Set(indicatorIds.map((id) => id.trim()).filter(Boolean))].slice(0, 4);
  const cleanSlugs = [...new Set(entitySlugs.map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 10);

  const comparisons: EconomiaComparisonPayload[] = [];
  for (const indId of cleanInds) {
    const res = await compareCountries(indId, cleanSlugs);
    if (res) comparisons.push(res);
  }

  const warnings: EconomiaComparisonWarning[] = [];
  const unitSet = new Set(
    comparisons.map((c) => (c.indicator.unit ?? 'unspecified').toLowerCase())
  );
  if (comparisons.length > 1 && unitSet.size > 1) {
    warnings.push({
      severity: 'info',
      code: 'SEPARATE_AXES_REQUIRED',
      message: 'Selected indicators use incompatible units and are plotted on separate charts to avoid misleading shared numerical axes.',
    });
  }

  return {
    entities: cleanSlugs,
    comparisons,
    warnings,
  };
}

export function getRankingsPayload(
  indicatorId: string,
  opts: { direction?: 'desc' | 'asc'; region?: string; period?: string | null; limit?: number } = {}
): EconomiaRankingPayload {
  ensureEconomiaInitialized();
  const dir = opts.direction === 'asc' ? 'asc' : 'desc';
  const region = opts.region ?? 'all';
  const requested = opts.period && opts.period !== 'latest' ? opts.period : null;
  const raw = getRankingRows(indicatorId, {
    direction: dir,
    region,
    period: requested,
    limit: opts.limit ?? 150,
  });
  return {
    indicator: raw.indicator,
    direction: dir,
    region,
    mode: requested ? 'common' : 'latest',
    requestedPeriod: requested,
    resolvedPeriod: raw.resolvedPeriod,
    previousPeriod: raw.previousPeriod,
    mixedPeriods: raw.mixedPeriods,
    periodBreakdown: raw.periodBreakdown,
    availablePeriods: raw.availablePeriods,
    availableRegions: raw.availableRegions,
    entries: raw.entries,
    totalRanked: raw.totalRanked,
    excludedAggregates: raw.excludedAggregates,
  };
}

export function neutralizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection in spreadsheet tools
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSeriesCsv(seriesId: string): {
  allowed: boolean;
  filename?: string;
  csv?: string;
  reason?: string;
} {
  ensureEconomiaInitialized();
  const series = getSeriesById(seriesId);
  if (!series) return { allowed: false, reason: 'Series not found.' };
  if (!series.canExport) {
    return {
      allowed: false,
      reason: `Bulk/CSV export is restricted under ${series.providerName ?? series.providerId} licensing terms.`,
    };
  }
  const obs = getSeriesObservations(series.id, 500);
  const header = ['Series ID', 'Entity', 'Period', 'Value', 'Unit', 'Status', 'Retrieved At', 'Attribution'];
  const lines = [header.map(neutralizeCsvCell).join(',')];
  for (const o of obs) {
    lines.push(
      [
        series.sourceSeriesId,
        series.entityName ?? series.entityId,
        o.period,
        o.valueNum ?? o.valueText ?? '',
        o.unit ?? series.unit ?? '',
        o.statusFlag,
        o.retrievedAt,
        series.attributionText,
      ]
        .map(neutralizeCsvCell)
        .join(',')
    );
  }
  const safeName = series.sourceSeriesId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return {
    allowed: true,
    filename: `northman-economia-${safeName}.csv`,
    csv: lines.join('\n'),
  };
}

export function getSourcesPayload(): { providers: EconomiaPublicProviderItem[] } {
  ensureEconomiaInitialized();
  const providers: EconomiaPublicProviderItem[] = listProviders().map((p) => {
    const availabilityLabel: EconomiaPublicProviderItem['availabilityLabel'] =
      p.operationalState === 'observations_ingested'
        ? 'Observations available'
        : p.operationalState === 'temporarily_unavailable'
          ? 'Temporarily unavailable'
          : p.operationalState === 'metadata_only'
            ? 'Metadata only'
            : 'Not yet ingested';
    return {
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      description: p.description,
      officialUrl: p.officialUrl,
      termsUrl: p.termsUrl,
      licenseLabel: p.licenseLabel,
      attributionText: p.attributionText,
      canPublicDisplay: p.canPublicDisplay,
      canExport: p.canExport,
      availabilityLabel,
    };
  });
  return { providers };
}

export function getAdminSourcesDiagnosticsPayload() {
  ensureEconomiaInitialized();
  return {
    totals: getGlobalTotals(),
    providers: listProviders(),
    datasets: listDatasets(),
    recentJobs: listRecentJobs(25),
  };
}

export {
  getCountrySeries,
  getSeriesById,
  getSeriesObservations,
  listDevelopments,
  listRecentJobs,
  searchIndicators,
  setProviderEnabled,
};

/**
 * Clean backend query helpers ready for NorthMan AI tool integration.
 */
export function searchEconomiaIndicatorsForAi(query: string, limit = 8) {
  ensureEconomiaInitialized();
  return searchIndicators({ q: query, page: 1, pageSize: Math.min(limit, 20), hasDataOnly: true });
}

export function getEconomiaCountryMetricForAi(countrySlug: string, indicatorId: string) {
  ensureEconomiaInitialized();
  const ent = getEntityBySlugOrId(countrySlug);
  const ind = getIndicatorById(indicatorId);
  if (!ent || !ind) return null;
  const found = getEntitySeriesForIndicator(ind.id, ent.id);
  if (!found) return null;
  return { entity: ent, indicator: ind, series: found.series, observations: found.observations.slice(-10) };
}
