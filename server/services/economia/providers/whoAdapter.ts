import { classifyEconomiaIndicator, computePeriodSortKey } from '../economiaCategories.ts';
import { assertAllowedProviderUrl, economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  DiscoveredObservationBatch,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const WHO_BASE = 'https://ghoapi.azureedge.net/api';

export const WHO_META: EconomiaProviderMeta = {
  id: 'who_gho',
  name: 'World Health Organization (Global Health Observatory)',
  shortName: 'WHO GHO',
  description:
    'Public OData API covering global life expectancy, mortality, healthcare expenditure, sanitation, immunization, and public health indicators.',
  officialUrl: 'https://www.who.int/data/gho',
  docsUrl: 'https://www.who.int/data/gho/info/gho-odata-api',
  termsUrl: 'https://www.who.int/about/policies/publishing/data-policy',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live',
  rightsClassification: 'redistributable_with_attribution',
  canPublicDisplay: true,
  canExport: true,
  licenseLabel: 'CC BY-NC-SA 3.0 IGO (Verify terms)',
  attributionText: 'Source: World Health Organization, Global Health Observatory (GHO OData API).',
  rateLimitNote: 'Public OData API; lazy observation retrieval per indicator/country.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    dataflowDiscovery: false,
    indicatorDiscovery: true,
    countryDiscovery: false,
    seriesDiscovery: false,
    observationFetch: true,
    pagination: true,
    historicalSelection: true,
    incrementalRefresh: true,
    provenanceMetadata: true,
  },
};

export const CURATED_WHO_INDICATORS: Array<{
  code: string;
  title: string;
  unit: string;
  categoryHint: string;
}> = [
  { code: 'WHOSIS_000001', title: 'Life expectancy at birth (years)', unit: 'years', categoryHint: 'life expectancy demographics health' },
  { code: 'MDG_0000000001', title: 'Infant mortality rate (per 1,000 live births)', unit: 'per 1,000 live births', categoryHint: 'infant mortality health development' },
  { code: 'MDG_0000000007', title: 'Under-five mortality rate (per 1,000 live births)', unit: 'per 1,000 live births', categoryHint: 'mortality health development' },
  { code: 'GHED_CHEGDP_SHA2011', title: 'Current health expenditure (% of GDP)', unit: '% of GDP', categoryHint: 'health expenditure development' },
];

export const whoAdapter: EconomiaProviderAdapter = {
  meta: WHO_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(WHO_META.id, `${WHO_BASE}/Indicator?$top=2`, {
        timeoutMs: 9000,
        maxRetries: 1,
      });
      const json = (await res.json()) as { value?: unknown[] };
      const ok = Array.isArray(json?.value) && json.value.length > 0;
      return {
        ok,
        status: ok ? 'verified_live' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: ok ? 'WHO GHO OData API operational' : 'Empty response',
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
        id: 'who_gho:gho_odata',
        providerId: WHO_META.id,
        sourceDatasetId: 'GHO_ODATA',
        title: 'WHO Global Health Observatory Indicators',
        description: 'Official WHO health, mortality, sanitation, nutrition, and health-system indicators.',
        updateFrequency: 'Annual',
        sourceUpdatedAt: null,
        rightsClassification: WHO_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: WHO_META.licenseLabel,
        attributionText: WHO_META.attributionText,
        sourceUrl: 'https://www.who.int/data/gho',
      },
    ];
  },

  async fetchIndicatorMetadata(sourceIndicatorId: string): Promise<DiscoveredIndicator | null> {
    const clean = sourceIndicatorId.trim();
    if (!clean || !/^[A-Za-z0-9_.-]{2,80}$/.test(clean)) return null;
    const curated = CURATED_WHO_INDICATORS.find((i) => i.code === clean);
    if (curated) {
      return {
        id: `who_gho:${curated.code}`,
        providerId: WHO_META.id,
        datasetId: 'who_gho:gho_odata',
        sourceIndicatorId: curated.code,
        title: curated.title,
        description: `WHO Global Health Observatory indicator (${curated.code}).`,
        unit: curated.unit,
        unitConcept: curated.unit,
        categoryId: classifyEconomiaIndicator(curated.title, curated.categoryHint, 'WHO', curated.code),
        subcategory: 'Global Health',
        frequency: 'Annual',
        comparabilityGroup: curated.code.toLowerCase(),
        methodology: 'WHO GHO OData v4',
        limitations: 'Headline series filtered to both sexes (SEX_BTSX) where sex disaggregation is published.',
        isModelledEstimate: false,
        sourceUrl: `https://www.who.int/data/gho/data/indicators/indicator-details/GHO/${encodeURIComponent(curated.code)}`,
        rightsClassification: WHO_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: WHO_META.licenseLabel,
        attributionText: WHO_META.attributionText,
        aliases: ['who', 'health', curated.code],
        dimensionsAvailable: [],
      };
    }

    // Dynamic metadata lookup for any indicator in the WHO GHO catalogue
    try {
      const filter = encodeURIComponent(`IndicatorCode eq '${clean}'`);
      const res = await economiaFetch(
        WHO_META.id,
        `${WHO_BASE}/Indicator?$filter=${filter}&$top=1`,
        { timeoutMs: 10_000, maxRetries: 1 }
      );
      const json = (await res.json()) as {
        value?: Array<{ IndicatorCode?: string; IndicatorName?: string }>;
      };
      const row = json?.value?.[0];
      const name = row?.IndicatorName?.trim();
      if (!name) return null;
      return {
        id: `who_gho:${clean}`,
        providerId: WHO_META.id,
        datasetId: 'who_gho:gho_odata',
        sourceIndicatorId: clean,
        title: name,
        description: `WHO Global Health Observatory indicator (${clean}).`,
        unit: /%|per 1\s?000|per 100\s?000|years/i.test(name)
          ? name.match(/(per 1\s?000|per 100\s?000|%|years)/i)?.[1] ?? null
          : null,
        unitConcept: null,
        categoryId: classifyEconomiaIndicator(name, 'who health mortality', null, clean),
        subcategory: 'Global Health',
        frequency: 'Annual',
        comparabilityGroup: clean.toLowerCase(),
        methodology: 'WHO GHO OData v4',
        limitations: null,
        isModelledEstimate: false,
        sourceUrl: `https://www.who.int/data/gho/data/indicators/indicator-details/GHO/${encodeURIComponent(clean)}`,
        rightsClassification: WHO_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: WHO_META.licenseLabel,
        attributionText: WHO_META.attributionText,
        aliases: ['who', 'health', clean],
        dimensionsAvailable: [],
      };
    } catch {
      return null;
    }
  },

  async discoverIndicators() {
    const res = await economiaFetch(WHO_META.id, `${WHO_BASE}/Indicator`, { timeoutMs: 18_000 });
    const json = (await res.json()) as {
      value?: Array<{ IndicatorCode?: string; IndicatorName?: string; Language?: string }>;
    };
    const raw = Array.isArray(json?.value) ? json.value : [];
    const seen = new Set<string>();
    const indicators: DiscoveredIndicator[] = [];

    for (const item of raw) {
      const code = item.IndicatorCode?.trim();
      const name = item.IndicatorName?.trim();
      if (!code || !name || seen.has(code)) continue;
      seen.add(code);
      indicators.push({
        id: `who_gho:${code}`,
        providerId: WHO_META.id,
        datasetId: 'who_gho:gho_odata',
        sourceIndicatorId: code,
        title: name,
        description: null,
        unit: /%|per 1\s?000|per 100\s?000|years/i.test(name)
          ? name.match(/(per 1\s?000|per 100\s?000|%|years)/i)?.[1] ?? null
          : null,
        unitConcept: null,
        categoryId: classifyEconomiaIndicator(name, 'who health mortality', null, code),
        subcategory: 'Global Health',
        frequency: 'Annual',
        comparabilityGroup: code.toLowerCase(),
        methodology: 'WHO GHO OData v4',
        limitations: null,
        isModelledEstimate: false,
        sourceUrl: `https://www.who.int/data/gho/data/indicators/indicator-details/GHO/${encodeURIComponent(code)}`,
        rightsClassification: WHO_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: WHO_META.licenseLabel,
        attributionText: WHO_META.attributionText,
        aliases: ['who', 'health'],
        dimensionsAvailable: [],
      });
    }

    return {
      indicators,
      totalAvailable: indicators.length,
      pagesFetched: 1,
      truncated: false,
    };
  },

  async fetchObservations({
    sourceIndicatorId,
    entityIds,
    startYear = 2000,
    endYear = new Date().getFullYear(),
    maxPages = 6,
  }) {
    const clauses: string[] = [
      `TimeDim ge ${startYear}`,
      `TimeDim le ${endYear}`,
      `SpatialDimType eq 'COUNTRY'`,
    ];
    if (entityIds && entityIds.length === 1 && /^[A-Za-z]{3}$/.test(entityIds[0])) {
      clauses.push(`SpatialDim eq '${entityIds[0].toUpperCase()}'`);
    }
    // WHO GHO OData v4 enforces a hard maximum of $top=1000 per request (higher values return HTTP 400).
    let nextUrl: string | null = `${WHO_BASE}/${encodeURIComponent(sourceIndicatorId)}?$filter=${encodeURIComponent(clauses.join(' and '))}&$top=1000`;
    const allRows: WhoRawRow[] = [];
    const safeMaxPages = Math.min(Math.max(1, maxPages), 10);

    for (let page = 0; page < safeMaxPages && nextUrl; page += 1) {
      assertAllowedProviderUrl(nextUrl);
      const res = await economiaFetch(WHO_META.id, nextUrl, { timeoutMs: 20_000 });
      const json = (await res.json()) as {
        value?: WhoRawRow[];
        '@odata.nextLink'?: string;
      };
      const pageRows = Array.isArray(json?.value) ? json.value : [];
      allRows.push(...pageRows);
      const candidate = typeof json?.['@odata.nextLink'] === 'string' ? json['@odata.nextLink'].trim() : '';
      if (candidate && pageRows.length >= 1000) {
        try {
          assertAllowedProviderUrl(candidate);
          nextUrl = candidate;
        } catch {
          nextUrl = null;
        }
      } else {
        nextUrl = null;
      }
    }

    return parseWhoObservationRows(allRows, sourceIndicatorId, { entityIds, startYear, endYear });
  },
};

export interface WhoRawRow {
  SpatialDim?: string;
  SpatialDimType?: string;
  TimeDim?: number | string;
  NumericValue?: number | null;
  Dim1?: string | null;
  Dim1Type?: string | null;
  Date?: string | null;
  Comments?: string | null;
}

export function parseWhoObservationRows(
  rows: WhoRawRow[],
  sourceIndicatorId: string,
  options: { entityIds?: string[]; startYear?: number; endYear?: number } = {}
): DiscoveredObservationBatch[] {
  const curated = CURATED_WHO_INDICATORS.find((i) => i.code === sourceIndicatorId);
  const startYear = options.startYear ?? 2000;
  const endYear = options.endYear ?? new Date().getFullYear();
  const filterSet =
    options.entityIds && options.entityIds.length > 0
      ? new Set(options.entityIds.map((e) => e.toUpperCase()))
      : null;
  const grouped = new Map<string, DiscoveredObservationBatch>();
  const seenPeriods = new Map<string, Set<string>>();

  for (const r of rows) {
    if (r.SpatialDimType && r.SpatialDimType !== 'COUNTRY') continue;
    const iso3 = r.SpatialDim?.trim().toUpperCase();
    if (!iso3 || !/^[A-Z]{3}$/.test(iso3)) continue;
    if (filterSet && !filterSet.has(iso3)) continue;
    // Keep only headline both-sexes slice when sex dimension is present
    if (r.Dim1Type === 'SEX' && r.Dim1 && !/BTSX|BOTH/i.test(r.Dim1)) continue;

    const yr = Number(r.TimeDim);
    if (!Number.isFinite(yr) || yr < startYear || yr > endYear) continue;
    const period = String(yr);

    const entityId = iso3.toLowerCase();
    const seriesId = `who_gho:${sourceIndicatorId}:${entityId}`;
    let periodSet = seenPeriods.get(seriesId);
    if (!periodSet) {
      periodSet = new Set();
      seenPeriods.set(seriesId, periodSet);
    }
    if (periodSet.has(period)) continue;
    periodSet.add(period);

    let valueNum: number | null = null;
    if (r.NumericValue === null || r.NumericValue === undefined) {
      valueNum = null;
    } else {
      const parsed = Number(r.NumericValue);
      valueNum = Number.isFinite(parsed) ? parsed : Number.NaN;
    }

    let batch = grouped.get(seriesId);
    if (!batch) {
      batch = {
        series: {
          id: seriesId,
          indicatorId: `who_gho:${sourceIndicatorId}`,
          entityId,
          providerId: WHO_META.id,
          sourceSeriesId: `${sourceIndicatorId}.${iso3}`,
          title: `${curated?.title ?? sourceIndicatorId} — ${iso3}`,
          frequency: 'Annual',
          unit: curated?.unit ?? null,
          currency: null,
          seasonalAdjustment: null,
          methodology: 'WHO GHO OData v4 API',
          dimensions: r.Dim1 ? { breakdown: r.Dim1 } : {},
          rightsClassification: WHO_META.rightsClassification,
          canExport: true,
          attributionText: WHO_META.attributionText,
        },
        observations: [],
      };
      grouped.set(seriesId, batch);
    }

    batch.observations.push({
      period,
      periodSort: computePeriodSortKey(period),
      valueNum,
      valueText: null,
      unit: curated?.unit ?? null,
      currency: null,
      statusFlag: 'unknown',
      obsFlags: [r.Dim1, r.Comments].filter(Boolean).join(' | ') || null,
      publicationDate: r.Date ?? null,
      vintageId: 'latest',
    });
  }

  return [...grouped.values()];
}
