import { classifyEconomiaIndicator, computePeriodSortKey } from '../economiaCategories.ts';
import { economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  DiscoveredObservationBatch,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const IMF_DM_BASE = 'https://www.imf.org/external/datamapper/api/v1';

export const IMF_META: EconomiaProviderMeta = {
  id: 'imf',
  name: 'International Monetary Fund (IMF DataMapper & SDMX)',
  shortName: 'IMF',
  description:
    'Global macroeconomic series including World Economic Outlook historical data and official projections (GDP growth, inflation, fiscal balances, public debt, unemployment, and current account).',
  officialUrl: 'https://www.imf.org/en/Data',
  docsUrl: 'https://www.imf.org/external/datamapper/api/help',
  termsUrl: 'https://www.imf.org/external/terms.htm',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live',
  rightsClassification: 'redistributable_with_attribution',
  canPublicDisplay: true,
  canExport: false, // IMF terms include attribution/commercial/third-party caveats — keep export gated pending legal review
  licenseLabel: 'IMF Terms (Display w/ Attribution)',
  attributionText:
    'Source: International Monetary Fund (IMF DataMapper / World Economic Outlook). Projections labeled separately from historical outcomes.',
  rateLimitNote: 'Public DataMapper v1 endpoint; polite batch retrieval.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    dataflowDiscovery: false,
    indicatorDiscovery: true,
    countryDiscovery: false,
    seriesDiscovery: false,
    observationFetch: true,
    pagination: false,
    historicalSelection: true,
    incrementalRefresh: true,
    provenanceMetadata: true,
  },
};

let imfIndicatorCache: Record<string, DiscoveredIndicator> | null = null;

export const imfAdapter: EconomiaProviderAdapter = {
  meta: IMF_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(IMF_META.id, `${IMF_DM_BASE}/indicators`, {
        timeoutMs: 9000,
        maxRetries: 1,
      });
      const json = (await res.json()) as { indicators?: Record<string, unknown> };
      const count = json?.indicators ? Object.keys(json.indicators).length : 0;
      return {
        ok: count > 0,
        status: count > 0 ? 'verified_live' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: count > 0 ? `IMF DataMapper operational (${count} indicators)` : 'Empty indicator payload',
      };
    } catch (err) {
      return {
        ok: false,
        status: 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: (err as Error).message,
      };
    }
  },

  async discoverDatasets(): Promise<DiscoveredDataset[]> {
    return [
      {
        id: 'imf:datamapper_weo',
        providerId: IMF_META.id,
        sourceDatasetId: 'WEO_DATAMAPPER',
        title: 'IMF DataMapper Macroeconomic Indicators (incl. WEO Projections)',
        description:
          'Historical macroeconomic series and official IMF staff projections across countries and regions.',
        updateFrequency: 'Semi-annual / Annual',
        sourceUpdatedAt: null,
        rightsClassification: IMF_META.rightsClassification,
        canPublicDisplay: true,
        canExport: false,
        licenseLabel: IMF_META.licenseLabel,
        attributionText: IMF_META.attributionText,
        sourceUrl: 'https://www.imf.org/external/datamapper/',
      },
    ];
  },

  async fetchIndicatorMetadata(sourceIndicatorId: string): Promise<DiscoveredIndicator | null> {
    if (!imfIndicatorCache) {
      const res = await this.discoverIndicators!();
      imfIndicatorCache = {};
      for (const ind of res.indicators) {
        imfIndicatorCache[ind.sourceIndicatorId] = ind;
      }
    }
    return imfIndicatorCache[sourceIndicatorId] ?? null;
  },

  async discoverIndicators() {
    const res = await economiaFetch(IMF_META.id, `${IMF_DM_BASE}/indicators`, { timeoutMs: 12_000 });
    const json = (await res.json()) as {
      indicators?: Record<
        string,
        { label?: string; description?: string; source?: string; unit?: string; dataset?: string }
      >;
    };
    const entries = Object.entries(json?.indicators ?? {});
    const indicators: DiscoveredIndicator[] = [];
    const cache: Record<string, DiscoveredIndicator> = {};

    for (const [code, meta] of entries) {
      const title = meta?.label?.trim() || code;
      const desc = meta?.description?.trim() || null;
      const unit = meta?.unit?.trim() || null;
      const sourceNote = meta?.source?.trim() || null;
      const item: DiscoveredIndicator = {
        id: `imf:${code}`,
        providerId: IMF_META.id,
        datasetId: 'imf:datamapper_weo',
        sourceIndicatorId: code,
        title,
        description: desc,
        unit,
        unitConcept: unit,
        categoryId: classifyEconomiaIndicator(title, desc, meta?.dataset ?? null, code),
        subcategory: meta?.dataset?.trim() || null,
        frequency: 'Annual',
        comparabilityGroup: code.toLowerCase(),
        methodology: sourceNote,
        limitations: 'IMF DataMapper combines historical observations with IMF staff projections for recent/future years.',
        isModelledEstimate: false,
        sourceUrl: `https://www.imf.org/external/datamapper/${encodeURIComponent(code)}`,
        rightsClassification: IMF_META.rightsClassification,
        canPublicDisplay: true,
        canExport: false,
        licenseLabel: IMF_META.licenseLabel,
        attributionText: sourceNote
          ? `Source: IMF (${sourceNote}). Attribution required.`
          : IMF_META.attributionText,
        aliases: meta?.dataset ? [meta.dataset, code] : [code],
        dimensionsAvailable: [],
      };
      indicators.push(item);
      cache[code] = item;
    }

    imfIndicatorCache = cache;

    return {
      indicators,
      totalAvailable: indicators.length,
      pagesFetched: 1,
      truncated: false,
    };
  },

  async fetchObservations({ sourceIndicatorId, entityIds, startYear = 2000, endYear = new Date().getFullYear() + 2 }) {
    const meta = await this.fetchIndicatorMetadata?.(sourceIndicatorId).catch(() => null);
    const unit = meta?.unit ?? null;
    const currency = unit && /US\s?\$|USD|dollar/i.test(unit) ? 'USD' : null;
    const res = await economiaFetch(
      IMF_META.id,
      `${IMF_DM_BASE}/${encodeURIComponent(sourceIndicatorId)}`,
      { timeoutMs: 18_000 }
    );
    const json = (await res.json()) as {
      values?: Record<string, Record<string, Record<string, number | string | null>>>;
    };
    const byCountry = json?.values?.[sourceIndicatorId];
    if (!byCountry || typeof byCountry !== 'object') return [];

    const currentYear = new Date().getFullYear();
    const filterSet =
      entityIds && entityIds.length > 0 ? new Set(entityIds.map((e) => e.toUpperCase())) : null;

    const batches: DiscoveredObservationBatch[] = [];

    for (const [countryCodeRaw, yearMap] of Object.entries(byCountry)) {
      const code = countryCodeRaw.toUpperCase();
      if (filterSet && !filterSet.has(code)) continue;
      if (!yearMap || typeof yearMap !== 'object') continue;
      if (!/^[A-Z]{3}$/.test(code)) continue;

      const entityId = code.toLowerCase();
      const seriesId = `imf:${sourceIndicatorId}:${entityId}`;
      const obs: DiscoveredObservationBatch['observations'] = [];

      for (const [yrStr, rawVal] of Object.entries(yearMap)) {
        const yr = Number(yrStr);
        if (!Number.isFinite(yr) || yr < startYear || yr > endYear) continue;
        let val: number | null = null;
        if (rawVal === null || rawVal === undefined || rawVal === '') {
          val = null;
        } else {
          const parsed = Number(rawVal);
          val = Number.isFinite(parsed) ? parsed : Number.NaN;
        }

        obs.push({
          period: String(yr),
          periodSort: computePeriodSortKey(String(yr)),
          valueNum: val,
          valueText: null,
          unit,
          currency,
          // IMF DataMapper does not emit per-cell actual/projection flags; disclose the year-based heuristic honestly.
          statusFlag: yr > currentYear ? 'projection' : yr === currentYear ? 'estimate' : 'unknown',
          obsFlags:
            yr > currentYear
              ? 'IMF WEO horizon (> current year; classified as projection)'
              : yr === currentYear
                ? 'IMF current-year figure (may include staff estimate)'
                : 'IMF DataMapper historical series (per-cell actual/revised flag not provided by endpoint)',
          publicationDate: null,
          vintageId: 'latest',
        });
      }

      if (!obs.length) continue;
      batches.push({
        series: {
          id: seriesId,
          indicatorId: `imf:${sourceIndicatorId}`,
          entityId,
          providerId: IMF_META.id,
          sourceSeriesId: `${sourceIndicatorId}.${code}`,
          title: `${meta?.title ?? sourceIndicatorId} — ${code}`,
          frequency: 'Annual',
          unit,
          currency,
          seasonalAdjustment: null,
          methodology: 'IMF DataMapper v1',
          dimensions: {},
          rightsClassification: IMF_META.rightsClassification,
          canExport: false,
          attributionText: meta?.attributionText ?? IMF_META.attributionText,
        },
        observations: obs,
      });
    }

    return batches;
  },
};
