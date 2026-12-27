import { classifyEconomiaIndicator, computePeriodSortKey } from '../economiaCategories.ts';
import { economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  DiscoveredObservationBatch,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const EUROSTAT_BASE = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

export const EUROSTAT_META: EconomiaProviderMeta = {
  id: 'eurostat',
  name: 'Eurostat (Statistical Office of the European Union)',
  shortName: 'Eurostat',
  description:
    'Official European macroeconomic, labour, inflation (HICP), government debt, and regional statistics via Eurostat Statistics API 1.0 (JSON-stat 2.0).',
  officialUrl: 'https://ec.europa.eu/eurostat',
  docsUrl: 'https://wikis.ec.europa.eu/display/EUROSTATHELP/API+Statistics+-+data+query',
  termsUrl: 'https://ec.europa.eu/eurostat/web/main/help/copyright-notice',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live',
  rightsClassification: 'open_redistribution',
  canPublicDisplay: true,
  canExport: true,
  licenseLabel: 'CC BY 4.0 (Eurostat)',
  attributionText: 'Source: Eurostat, © European Union, CC BY 4.0.',
  rateLimitNote: 'Public JSON-stat 2.0 API; European economies and EU aggregates.',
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

const EUROSTAT_ISO2_TO_ENTITY_ID: Record<string, string> = {
  DE: 'deu', FR: 'fra', IT: 'ita', ES: 'esp', NL: 'nld', BE: 'bel', AT: 'aut', IE: 'irl',
  FI: 'fin', PT: 'prt', EL: 'grc', PL: 'pol', SE: 'swe', DK: 'dnk', NO: 'nor', CH: 'che',
  CZ: 'cze', HU: 'hun', RO: 'rou', BG: 'bgr', HR: 'hrv', SK: 'svk', SI: 'svn', EE: 'est',
  LV: 'lva', LT: 'ltu', LU: 'lux', MT: 'mlt', CY: 'cyp', IS: 'isl',
};

export const CURATED_EUROSTAT_INDICATORS: Array<{
  code: string;
  dataset: string;
  query: string;
  title: string;
  unit: string;
  frequency: string;
  categoryHint: string;
}> = [
  {
    code: 'nama_10_gdp',
    dataset: 'nama_10_gdp',
    query: 'na_item=B1GQ&unit=CP_MEUR',
    title: 'GDP at Market Prices (Current Prices, Million EUR)',
    unit: 'Million EUR',
    frequency: 'Annual',
    categoryHint: 'gdp national accounts',
  },
  {
    code: 'prc_hicp_aind',
    dataset: 'prc_hicp_aind',
    query: 'coicop=CP00&unit=RCH_A_AVG',
    title: 'HICP Annual Average Inflation Rate (%)',
    unit: '%',
    frequency: 'Annual',
    categoryHint: 'inflation hicp consumer price',
  },
  {
    code: 'une_rt_a',
    dataset: 'une_rt_a',
    query: 'sex=T&age=TOTAL&unit=PC_ACT',
    title: 'Unemployment Rate, Total (Annual, % of Active Population)',
    unit: '%',
    frequency: 'Annual',
    categoryHint: 'unemployment labour',
  },
  {
    code: 'gov_10dd_edpt1',
    dataset: 'gov_10dd_edpt1',
    query: 'na_item=GD&sector=S13&unit=PC_GDP',
    title: 'General Government Gross Debt (% of GDP)',
    unit: '% of GDP',
    frequency: 'Annual',
    categoryHint: 'government debt fiscal',
  },
  {
    code: 'gov_10a_main_te',
    dataset: 'gov_10a_main',
    query: 'na_item=TE&sector=S13&unit=PC_GDP',
    title: 'General Government Total Expenditure (% of GDP)',
    unit: '% of GDP',
    frequency: 'Annual',
    categoryHint: 'government expenditure fiscal',
  },
  {
    code: 'gov_10a_main_tr',
    dataset: 'gov_10a_main',
    query: 'na_item=TR&sector=S13&unit=PC_GDP',
    title: 'General Government Total Revenue (% of GDP)',
    unit: '% of GDP',
    frequency: 'Annual',
    categoryHint: 'government revenue fiscal',
  },
  {
    code: 'gov_10a_main_b9',
    dataset: 'gov_10a_main',
    query: 'na_item=B9&sector=S13&unit=PC_GDP',
    title: 'General Government Net Lending (+) / Borrowing (-) (% of GDP)',
    unit: '% of GDP',
    frequency: 'Annual',
    categoryHint: 'fiscal balance deficit government',
  },
  {
    code: 'demo_pjan',
    dataset: 'demo_pjan',
    query: 'sex=T&age=TOTAL',
    title: 'Population on 1 January (Total)',
    unit: 'persons',
    frequency: 'Annual',
    categoryHint: 'population demographics',
  },
  {
    code: 'nrg_ind_ren',
    dataset: 'nrg_ind_ren',
    query: 'nrg_bal=REN&unit=PC',
    title: 'Share of Renewable Energy in Gross Final Energy Consumption (%)',
    unit: '%',
    frequency: 'Annual',
    categoryHint: 'renewable energy environment',
  },
  {
    code: 'nama_10_exi_p6',
    dataset: 'nama_10_exi',
    query: 'na_item=P6&unit=PC_GDP',
    title: 'Exports of Goods and Services (% of GDP)',
    unit: '% of GDP',
    frequency: 'Annual',
    categoryHint: 'exports trade',
  },
];

const EUROSTAT_ENTITY_ID_TO_ISO2: Record<string, string> = Object.fromEntries(
  Object.entries(EUROSTAT_ISO2_TO_ENTITY_ID).map(([iso2, id]) => [id, iso2])
);

function mapEurostatIndicator(d: (typeof CURATED_EUROSTAT_INDICATORS)[number]): DiscoveredIndicator {
  return {
    id: `eurostat:${d.code}`,
    providerId: EUROSTAT_META.id,
    datasetId: `eurostat:${d.dataset}`,
    sourceIndicatorId: d.code,
    title: d.title,
    description: `Eurostat harmonized European statistic (${d.dataset}: ${d.query}). Covers EU/EEA economies.`,
    unit: d.unit,
    unitConcept: d.unit,
    categoryId: classifyEconomiaIndicator(d.title, d.categoryHint, 'Eurostat', d.code),
    subcategory: 'European Union / EEA',
    frequency: d.frequency,
    comparabilityGroup: d.code.toLowerCase(),
    methodology: 'Eurostat ESA 2010 / JSON-stat 2.0',
    limitations: 'Coverage is EU member states and EEA economies (aggregates excluded from sovereign rankings).',
    isModelledEstimate: false,
    sourceUrl: `https://ec.europa.eu/eurostat/databrowser/view/${d.dataset}/default/table`,
    rightsClassification: EUROSTAT_META.rightsClassification,
    canPublicDisplay: true,
    canExport: true,
    licenseLabel: EUROSTAT_META.licenseLabel,
    attributionText: EUROSTAT_META.attributionText,
    aliases: ['eurostat', 'eu', 'europe', d.code, d.dataset],
    dimensionsAvailable: [],
  };
}

export const eurostatAdapter: EconomiaProviderAdapter = {
  meta: EUROSTAT_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(
        EUROSTAT_META.id,
        `${EUROSTAT_BASE}/nama_10_gdp?lang=EN&geo=DE&na_item=B1GQ&unit=CP_MEUR&time=2023`,
        { timeoutMs: 10_000, maxRetries: 1 }
      );
      const json = (await res.json()) as { value?: Record<string, unknown> };
      const ok = Boolean(json && json.value && Object.keys(json.value).length > 0);
      return {
        ok,
        status: ok ? 'verified_live' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: ok ? 'Eurostat JSON-stat 2.0 API operational' : 'Unexpected empty payload',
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
    const seen = new Set<string>();
    const out: DiscoveredDataset[] = [];
    for (const d of CURATED_EUROSTAT_INDICATORS) {
      if (seen.has(d.dataset)) continue;
      seen.add(d.dataset);
      out.push({
        id: `eurostat:${d.dataset}`,
        providerId: EUROSTAT_META.id,
        sourceDatasetId: d.dataset,
        title: d.title,
        description: `Official Eurostat dataset '${d.dataset}' via Statistics API 1.0.`,
        updateFrequency: d.frequency,
        sourceUpdatedAt: null,
        rightsClassification: EUROSTAT_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: EUROSTAT_META.licenseLabel,
        attributionText: EUROSTAT_META.attributionText,
        sourceUrl: `https://ec.europa.eu/eurostat/databrowser/view/${d.dataset}/default/table`,
      });
    }
    return out;
  },

  async fetchIndicatorMetadata(sourceIndicatorId: string): Promise<DiscoveredIndicator | null> {
    const spec = CURATED_EUROSTAT_INDICATORS.find((d) => d.code === sourceIndicatorId);
    return spec ? mapEurostatIndicator(spec) : null;
  },

  async discoverIndicators(): Promise<{
    indicators: DiscoveredIndicator[];
    totalAvailable: number;
    pagesFetched: number;
    truncated: boolean;
  }> {
    const indicators = CURATED_EUROSTAT_INDICATORS.map(mapEurostatIndicator);
    return {
      indicators,
      totalAvailable: indicators.length,
      pagesFetched: 1,
      truncated: false,
    };
  },

  async fetchObservations({ sourceIndicatorId, entityIds, startYear = 2015, endYear }) {
    const spec = CURATED_EUROSTAT_INDICATORS.find((i) => i.code === sourceIndicatorId);
    if (!spec) return [];

    let geos = Object.keys(EUROSTAT_ISO2_TO_ENTITY_ID);
    if (entityIds && entityIds.length > 0) {
      const requested = new Set(entityIds.map((e) => e.trim().toLowerCase()));
      const filtered = geos.filter((iso2) => {
        const entId = EUROSTAT_ISO2_TO_ENTITY_ID[iso2];
        return requested.has(iso2.toLowerCase()) || requested.has(entId);
      });
      if (filtered.length > 0) geos = filtered;
      else {
        const mapped = entityIds
          .map((e) => EUROSTAT_ENTITY_ID_TO_ISO2[e.trim().toLowerCase()])
          .filter(Boolean);
        if (mapped.length === 0) return [];
        geos = mapped;
      }
    }

    const geoParams = geos.map((g) => `geo=${g}`).join('&');
    const endParam = endYear ? `&untilTimePeriod=${endYear}` : '';
    const url = `${EUROSTAT_BASE}/${encodeURIComponent(spec.dataset)}?lang=EN&${spec.query}&${geoParams}&sinceTimePeriod=${startYear}${endParam}`;

    const res = await economiaFetch(EUROSTAT_META.id, url, { timeoutMs: 20_000 });
    const json = (await res.json()) as {
      id?: string[];
      size?: number[];
      value?: Record<string, number>;
      status?: Record<string, string>;
      dimension?: Record<string, { category?: { index?: Record<string, number>; label?: Record<string, string> } }>;
      updated?: string;
    };

    const dimIds = json.id ?? [];
    const sizes = json.size ?? [];
    const values = json.value ?? {};
    const geoIdx = dimIds.indexOf('geo');
    const timeIdx = dimIds.indexOf('time');
    if (geoIdx < 0 || timeIdx < 0) return [];

    const geoCat = json.dimension?.geo?.category?.index ?? {};
    const timeCat = json.dimension?.time?.category?.index ?? {};
    const geoCodes = Object.entries(geoCat).sort((a, b) => a[1] - b[1]).map((e) => e[0]);
    const timeCodes = Object.entries(timeCat).sort((a, b) => a[1] - b[1]).map((e) => e[0]);

    const strides = new Array(sizes.length).fill(1);
    for (let i = sizes.length - 2; i >= 0; i -= 1) {
      strides[i] = strides[i + 1] * sizes[i + 1];
    }

    const batches: DiscoveredObservationBatch[] = [];
    for (let gi = 0; gi < geoCodes.length; gi += 1) {
      const iso2 = geoCodes[gi];
      const entityId = EUROSTAT_ISO2_TO_ENTITY_ID[iso2];
      if (!entityId) continue;

      const obs: DiscoveredObservationBatch['observations'] = [];
      for (let ti = 0; ti < timeCodes.length; ti += 1) {
        const flatIdx = gi * strides[geoIdx] + ti * strides[timeIdx];
        const rawVal = values[String(flatIdx)];
        const val =
          rawVal === undefined || rawVal === null
            ? null
            : Number.isFinite(Number(rawVal))
              ? Number(rawVal)
              : Number.NaN;
        const obsFlag = json.status?.[String(flatIdx)]?.trim() || null;
        const flagLower = obsFlag?.toLowerCase() ?? '';
        const statusFlag: DiscoveredObservationBatch['observations'][number]['statusFlag'] =
          flagLower.includes('p')
            ? 'provisional'
            : flagLower.includes('e')
              ? 'estimate'
              : flagLower.includes('f')
                ? 'forecast'
                : flagLower.includes('r')
                  ? 'revised'
                  : obsFlag
                    ? 'unknown'
                    : 'official';
        const period = timeCodes[ti];
        obs.push({
          period,
          periodSort: computePeriodSortKey(period),
          valueNum: val,
          valueText: null,
          unit: spec.unit,
          currency: spec.unit.includes('EUR') ? 'EUR' : null,
          statusFlag,
          obsFlags: obsFlag,
          publicationDate: json.updated ?? null,
          vintageId: 'latest',
        });
      }

      if (!obs.length) continue;
      batches.push({
        series: {
          id: `eurostat:${spec.code}:${entityId}`,
          indicatorId: `eurostat:${spec.code}`,
          entityId,
          providerId: EUROSTAT_META.id,
          sourceSeriesId: `${spec.dataset}.${iso2}`,
          title: `${spec.title} — ${iso2}`,
          frequency: spec.frequency,
          unit: spec.unit,
          currency: spec.unit.includes('EUR') ? 'EUR' : null,
          seasonalAdjustment: null,
          methodology: 'Eurostat ESA 2010 / JSON-stat 2.0',
          dimensions: { geo: iso2 },
          rightsClassification: EUROSTAT_META.rightsClassification,
          canExport: true,
          attributionText: EUROSTAT_META.attributionText,
        },
        observations: obs,
      });
    }

    return batches;
  },
};
