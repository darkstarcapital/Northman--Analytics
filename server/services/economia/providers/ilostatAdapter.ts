import { classifyEconomiaIndicator, computePeriodSortKey } from '../economiaCategories.ts';
import { ProviderQuotaGuard, economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  DiscoveredObservationBatch,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const ILO_TOC_URL = 'https://rplumber.ilo.org/metadata/toc/indicator/?lang=en&type=label&format=.csv';
const ILO_DATA_BASE = 'https://rplumber.ilo.org/data/indicator/';
const iloQuota = new ProviderQuotaGuard('ilostat', 1_000, undefined, 20);

export interface IlostatSeriesSpec {
  code: string; // canonical sourceIndicatorId stored in Economia
  datasetId: string; // ILOSTAT indicator ID passed to rplumber
  title: string;
  unit: string;
  currency: string | null;
  categoryHint: string;
  filters: Record<string, string>;
  isModelledEstimate?: boolean;
}

export const CURATED_ILOSTAT_SERIES: IlostatSeriesSpec[] = [
  {
    code: 'UNE_DEAP_SEX_AGE_RT_A',
    datasetId: 'UNE_DEAP_SEX_AGE_RT_A',
    title: 'Unemployment rate, total (15+, annual %)',
    unit: '%',
    currency: null,
    categoryHint: 'unemployment labour',
    filters: { sex: 'SEX_T', classif1: 'AGE_YTHADULT_YGE15' },
  },
  {
    code: 'UNE_DEAP_SEX_AGE_RT_A__Y15_24',
    datasetId: 'UNE_DEAP_SEX_AGE_RT_A',
    title: 'Youth unemployment rate (ages 15-24, annual %)',
    unit: '%',
    currency: null,
    categoryHint: 'youth unemployment labour',
    filters: { sex: 'SEX_T', classif1: 'AGE_YTHADULT_Y15-24' },
  },
  {
    code: 'EAP_DWAP_SEX_AGE_RT_A',
    datasetId: 'EAP_DWAP_SEX_AGE_RT_A',
    title: 'Labour force participation rate (15+, annual %)',
    unit: '%',
    currency: null,
    categoryHint: 'labour force participation employment',
    filters: { sex: 'SEX_T', classif1: 'AGE_YTHADULT_YGE15' },
  },
  {
    code: 'EMP_DWAP_SEX_AGE_RT_A',
    datasetId: 'EMP_DWAP_SEX_AGE_RT_A',
    title: 'Employment-to-population ratio (15+, annual %)',
    unit: '%',
    currency: null,
    categoryHint: 'employment population ratio labour',
    filters: { sex: 'SEX_T', classif1: 'AGE_YTHADULT_YGE15' },
  },
  {
    code: 'EAR_EMTA_SEX_CUR_NB_A',
    datasetId: 'EAR_EMTA_SEX_CUR_NB_A',
    title: 'Mean nominal monthly earnings of employees (USD)',
    unit: 'USD/month',
    currency: 'USD',
    categoryHint: 'wages earnings labour',
    filters: { sex: 'SEX_T', classif1: 'CUR_TYPE_USD' },
  },
];

export const ILOSTAT_META: EconomiaProviderMeta = {
  id: 'ilostat',
  name: 'International Labour Organization (ILOSTAT)',
  shortName: 'ILOSTAT',
  description:
    'Authoritative global labour statistics covering employment, unemployment, youth/gender/age breakdowns, labour-force participation, and wages via ILOSTAT metadata TOC and filtered CSV API.',
  officialUrl: 'https://ilostat.ilo.org/',
  docsUrl: 'https://ilostat.ilo.org/data/bulk/',
  termsUrl: 'https://www.ilo.org/rights-and-permissions',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live_with_limits',
  rightsClassification: 'redistributable_with_attribution',
  canPublicDisplay: true,
  canExport: true,
  licenseLabel: 'CC BY 4.0 (ILO Terms)',
  attributionText: 'Source: ILOSTAT, International Labour Organization (CC BY 4.0 where applicable; verify per series).',
  rateLimitNote: 'Metadata TOC CSV + filtered annual series CSVs (1s polite spacing; skips massive multi-dimensional bulk dumps).',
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

export function parseIlostatCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseIlostatObservationCsv(
  csv: string,
  spec: IlostatSeriesSpec,
  options: { entityIds?: string[]; startYear?: number; endYear?: number } = {}
): DiscoveredObservationBatch[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = parseIlostatCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idxArea = headers.indexOf('ref_area');
  const idxTime = headers.indexOf('time');
  const idxVal = headers.indexOf('obs_value');
  const idxStatus = headers.indexOf('obs_status');
  const idxSource = headers.indexOf('source');
  if (idxArea < 0 || idxTime < 0 || idxVal < 0) return [];

  const filterSet =
    options.entityIds && options.entityIds.length > 0
      ? new Set(options.entityIds.map((e) => e.toUpperCase()))
      : null;
  const startYear = options.startYear ?? 2000;
  const endYear = options.endYear ?? new Date().getFullYear();

  const grouped = new Map<string, DiscoveredObservationBatch>();
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseIlostatCsvLine(lines[i]);
    const refArea = (cols[idxArea] ?? '').trim().toUpperCase();
    const period = (cols[idxTime] ?? '').trim();
    if (!refArea || !period) continue;
    if (filterSet && !filterSet.has(refArea)) continue;

    const yr = Number(period.slice(0, 4));
    if (Number.isFinite(yr) && (yr < startYear || yr > endYear)) continue;

    const rawVal = (cols[idxVal] ?? '').trim();
    let valueNum: number | null = null;
    if (rawVal === '' || rawVal.toLowerCase() === 'na') {
      valueNum = null;
    } else {
      const parsed = Number(rawVal);
      valueNum = Number.isFinite(parsed) ? parsed : Number.NaN;
    }

    const entityId = refArea.toLowerCase();
    const seriesId = `ilostat:${spec.code}:${entityId}`;
    let batch = grouped.get(seriesId);
    if (!batch) {
      batch = {
        series: {
          id: seriesId,
          indicatorId: `ilostat:${spec.code}`,
          entityId,
          providerId: ILOSTAT_META.id,
          sourceSeriesId: `${spec.datasetId}.${refArea}`,
          title: `${spec.title} — ${refArea}`,
          frequency: 'Annual',
          unit: spec.unit,
          currency: spec.currency,
          seasonalAdjustment: null,
          methodology: `ILOSTAT rplumber CSV (${idxSource >= 0 && cols[idxSource] ? cols[idxSource].trim() : 'national/harmonised series'})`,
          dimensions: { ...spec.filters },
          rightsClassification: ILOSTAT_META.rightsClassification,
          canExport: true,
          attributionText: ILOSTAT_META.attributionText,
        },
        observations: [],
      };
      grouped.set(seriesId, batch);
    }

    const obsFlag = idxStatus >= 0 ? (cols[idxStatus] ?? '').trim() || null : null;
    const flagUpper = obsFlag?.toUpperCase() ?? '';
    const statusFlag: DiscoveredObservationBatch['observations'][number]['statusFlag'] =
      spec.isModelledEstimate || flagUpper === 'E'
        ? 'estimate'
        : flagUpper === 'P'
          ? 'provisional'
          : flagUpper === 'R'
            ? 'revised'
            : flagUpper === 'F'
              ? 'forecast'
              : flagUpper === 'A'
                ? 'official'
                : 'unknown';
    batch.observations.push({
      period,
      periodSort: computePeriodSortKey(period),
      valueNum,
      valueText: null,
      unit: spec.unit,
      currency: spec.currency,
      statusFlag,
      obsFlags: obsFlag,
      publicationDate: null,
      vintageId: 'latest',
    });
  }

  return [...grouped.values()];
}

export const ilostatAdapter: EconomiaProviderAdapter = {
  meta: ILOSTAT_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(ILOSTAT_META.id, ILO_TOC_URL, {
        timeoutMs: 12_000,
        maxRetries: 1,
        expectJson: false,
      });
      const text = await res.text();
      const lines = text.split(/\r?\n/).filter(Boolean).length;
      return {
        ok: lines > 10,
        status: lines > 10 ? 'verified_live_with_limits' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: lines > 10 ? `ILOSTAT metadata TOC live (${lines - 1} entries)` : 'Unexpected TOC response',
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
        id: 'ilostat:toc_indicators',
        providerId: ILOSTAT_META.id,
        sourceDatasetId: 'ILOSTAT_INDICATORS',
        title: 'ILOSTAT Global Labour Indicator Catalogue',
        description:
          'Metadata catalogue and filtered annual observation series covering unemployment, youth unemployment, participation, employment ratio, and earnings.',
        updateFrequency: 'Quarterly / Annual',
        sourceUpdatedAt: null,
        rightsClassification: ILOSTAT_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: ILOSTAT_META.licenseLabel,
        attributionText: ILOSTAT_META.attributionText,
        sourceUrl: 'https://ilostat.ilo.org/data/',
      },
    ];
  },

  async fetchIndicatorMetadata(sourceIndicatorId: string): Promise<DiscoveredIndicator | null> {
    const spec = CURATED_ILOSTAT_SERIES.find((s) => s.code === sourceIndicatorId);
    if (!spec) return null;
    return {
      id: `ilostat:${spec.code}`,
      providerId: ILOSTAT_META.id,
      datasetId: 'ilostat:toc_indicators',
      sourceIndicatorId: spec.code,
      title: spec.title,
      description: `ILOSTAT filtered annual labour statistic (${spec.datasetId}).`,
      unit: spec.unit,
      unitConcept: spec.unit,
      categoryId: classifyEconomiaIndicator(spec.title, spec.categoryHint, 'ILOSTAT', spec.code),
      subcategory: 'Labour Statistics',
      frequency: 'Annual',
      comparabilityGroup: spec.code.toLowerCase(),
      methodology: `ILOSTAT rplumber CSV (${Object.entries(spec.filters).map(([k, v]) => `${k}=${v}`).join(', ')})`,
      limitations: 'Filtered to total/standard slice to keep storage compact; full multi-dimensional cubes stay on-demand.',
      isModelledEstimate: Boolean(spec.isModelledEstimate),
      sourceUrl: `https://rplumber.ilo.org/data/indicator/?id=${encodeURIComponent(spec.datasetId)}&lang=en&format=.csv`,
      rightsClassification: ILOSTAT_META.rightsClassification,
      canPublicDisplay: true,
      canExport: true,
      licenseLabel: ILOSTAT_META.licenseLabel,
      attributionText: ILOSTAT_META.attributionText,
      aliases: ['ilostat', 'labour', spec.datasetId],
      dimensionsAvailable: Object.keys(spec.filters),
    };
  },

  async discoverIndicators() {
    const res = await economiaFetch(ILOSTAT_META.id, ILO_TOC_URL, {
      timeoutMs: 20_000,
      maxRetries: 1,
      expectJson: false,
    });
    const csv = await res.text();
    const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return { indicators: [], totalAvailable: 0, pagesFetched: 1, truncated: false };

    const headers = parseIlostatCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const idxId = headers.findIndex((h) => h === 'id' || h === 'indicator');
    const idxLabel = headers.findIndex((h) => h.includes('indicator.label') || h === 'label');
    const idxFreq = headers.findIndex((h) => h.includes('freq'));
    const idxSex = headers.findIndex((h) => h.includes('sex'));
    const idxAge = headers.findIndex((h) => h.includes('age'));
    const idxEco = headers.findIndex((h) => h.includes('eco'));
    const idxOcu = headers.findIndex((h) => h.includes('ocu'));
    const idxLast = headers.findIndex((h) => h.includes('last.update'));

    const seen = new Set<string>();
    const indicators: DiscoveredIndicator[] = [];

    for (let i = 1; i < lines.length; i += 1) {
      const cols = parseIlostatCsvLine(lines[i]);
      const id = idxId >= 0 ? (cols[idxId] ?? '').trim() : '';
      const label = idxLabel >= 0 ? (cols[idxLabel] ?? '').trim() : id;
      if (!id || !label || seen.has(id)) continue;
      seen.add(id);

      const dims: string[] = [];
      if (idxSex >= 0 && cols[idxSex] && /yes|true|1|sex/i.test(cols[idxSex])) dims.push('sex');
      if (idxAge >= 0 && cols[idxAge] && /yes|true|1|age/i.test(cols[idxAge])) dims.push('age');
      if (idxEco >= 0 && cols[idxEco] && /yes|true|1|eco/i.test(cols[idxEco])) dims.push('industry');
      if (idxOcu >= 0 && cols[idxOcu] && /yes|true|1|ocu/i.test(cols[idxOcu])) dims.push('occupation');
      if (/_SEX/i.test(id) && !dims.includes('sex')) dims.push('sex');
      if (/_AGE/i.test(id) && !dims.includes('age')) dims.push('age');
      if (/_ECO/i.test(id) && !dims.includes('industry')) dims.push('industry');
      if (/_OCU/i.test(id) && !dims.includes('occupation')) dims.push('occupation');
      if (/_EDU/i.test(id)) dims.push('education');

      const freq =
        idxFreq >= 0 && /m/i.test(cols[idxFreq] ?? '')
          ? 'Monthly'
          : idxFreq >= 0 && /q/i.test(cols[idxFreq] ?? '')
            ? 'Quarterly'
            : 'Annual';

      const lastUpd = idxLast >= 0 ? (cols[idxLast] ?? '').trim() : '';

      indicators.push({
        id: `ilostat:${id}`,
        providerId: ILOSTAT_META.id,
        datasetId: 'ilostat:toc_indicators',
        sourceIndicatorId: id,
        title: label,
        description: lastUpd ? `ILOSTAT series catalogue entry (last updated ${lastUpd}).` : 'ILOSTAT labour market indicator.',
        unit: /rate|%/i.test(label) ? '%' : null,
        unitConcept: /rate|%/i.test(label) ? 'Percentage' : null,
        categoryId: classifyEconomiaIndicator(label, 'ilostat labour market', null, id),
        subcategory: dims.length ? `Breakdowns: ${dims.join(', ')}` : 'Labour Statistics',
        frequency: freq,
        comparabilityGroup: id.toLowerCase(),
        methodology: 'ILOSTAT metadata catalogue with selective filtered observation ingestion.',
        limitations: 'Full multi-dimensional CSV archives are not bulk-mirrored to protect Railway volume storage.',
        isModelledEstimate: /modelled|estimate/i.test(`${id} ${label}`),
        sourceUrl: `https://rplumber.ilo.org/data/indicator/?id=${encodeURIComponent(id)}&lang=en&format=.csv`,
        rightsClassification: ILOSTAT_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: ILOSTAT_META.licenseLabel,
        attributionText: ILOSTAT_META.attributionText,
        aliases: ['ilostat', 'labour', ...dims],
        dimensionsAvailable: dims,
      });
    }

    return {
      indicators,
      totalAvailable: indicators.length,
      pagesFetched: 1,
      truncated: false,
    };
  },

  async fetchObservations({ sourceIndicatorId, entityIds, startYear = 2005, endYear = new Date().getFullYear() }) {
    const spec = CURATED_ILOSTAT_SERIES.find((s) => s.code === sourceIndicatorId);
    if (!spec) return [];

    const qs = new URLSearchParams({
      id: spec.datasetId,
      timefrom: String(startYear),
      timeto: String(endYear),
      format: '.csv',
      ...spec.filters,
    });
    if (entityIds && entityIds.length > 0 && entityIds.length <= 20) {
      qs.set('ref_area', entityIds.map((e) => e.toUpperCase()).join('+'));
    }

    const csv = await iloQuota.run(async () => {
      const res = await economiaFetch(ILOSTAT_META.id, `${ILO_DATA_BASE}?${qs.toString()}`, {
        timeoutMs: 22_000,
        maxRetries: 2,
        expectJson: false,
      });
      return res.text();
    });

    return parseIlostatObservationCsv(csv, spec, { entityIds, startYear, endYear });
  },
};
