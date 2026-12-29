import {
  classifyEconomiaIndicator,
  computePeriodSortKey,
} from '../economiaCategories.ts';
import {
  COUNTRY_ALIASES,
  ISO2_TO_CURRENCY,
  ISO2_TO_NUMERIC,
  classifyWorldBankEntityType,
  iso2ToFlagEmoji,
  slugifyEntityName,
} from '../economiaCountrySeed.ts';
import { economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredEntity,
  DiscoveredIndicator,
  DiscoveredObservationBatch,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const WB_BASE = 'https://api.worldbank.org/v2';

export const WORLD_BANK_META: EconomiaProviderMeta = {
  id: 'world_bank',
  name: 'World Bank Open Data',
  shortName: 'World Bank',
  description:
    'Primary open global macroeconomic, demographic, trade, finance, energy, social development, and environmental indicators across sovereign countries, territories, and regional aggregates.',
  officialUrl: 'https://data.worldbank.org/',
  docsUrl: 'https://datahelpdesk.worldbank.org/knowledgebase/articles/889392',
  termsUrl: 'https://www.worldbank.org/en/about/legal/terms-of-use-for-datasets',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live',
  rightsClassification: 'open_redistribution',
  canPublicDisplay: true,
  canExport: true,
  licenseLabel: 'CC BY 4.0',
  attributionText: 'Source: World Bank Open Data (World Development Indicators & related databases), licensed CC BY 4.0.',
  rateLimitNote: 'Public API; polite batched pagination with retry/backoff.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    dataflowDiscovery: false,
    indicatorDiscovery: true,
    countryDiscovery: true,
    seriesDiscovery: true,
    observationFetch: true,
    pagination: true,
    historicalSelection: true,
    incrementalRefresh: true,
    provenanceMetadata: true,
  },
};

function inferUnitFromTitle(title: string): string | null {
  const matches = [...title.matchAll(/\(([^)]{1,60})\)/g)];
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const candidate = matches[i][1].trim();
    if (!candidate) continue;
    // Skip methodological suffixes such as "(modeled ILO estimate)" or "(projected)"
    if (/^(modeled|modelled|estimate|estimated|ilo estimate|projected|preliminary|provisional)/i.test(candidate)) {
      continue;
    }
    return candidate;
  }
  return null;
}

function inferFrequencyFromIdOrText(sourceId: string, text: string): string {
  const lower = `${sourceId} ${text}`.toLowerCase();
  if (lower.includes('monthly') || lower.includes('month-on-month')) return 'Monthly';
  if (lower.includes('quarterly')) return 'Quarterly';
  return 'Annual';
}

export function mapWorldBankIndicatorRow(r: Record<string, unknown>): DiscoveredIndicator | null {
  const sourceIndicatorId = r?.id ? String(r.id).trim() : '';
  const title = r?.name ? String(r.name).trim() : '';
  if (!sourceIndicatorId || !title) return null;

  const sourceObj = r.source as { id?: string; value?: string } | undefined;
  const topicsArr = Array.isArray(r.topics) ? (r.topics as Array<{ value?: string }>) : [];
  const topicStr = topicsArr
    .map((t) => (t?.value ? String(t.value).trim() : ''))
    .filter(Boolean)
    .join('; ');
  const note = r.sourceNote ? String(r.sourceNote).trim() : null;
  const rawUnit = r.unit ? String(r.unit).trim() : '';
  const unit = rawUnit || inferUnitFromTitle(title);
  const categoryId = classifyEconomiaIndicator(title, note, topicStr, sourceIndicatorId);

  return {
    id: `world_bank:${sourceIndicatorId}`,
    providerId: WORLD_BANK_META.id,
    datasetId: sourceObj?.id ? `world_bank:source_${String(sourceObj.id).trim()}` : null,
    sourceIndicatorId,
    title,
    description: note,
    unit,
    unitConcept: unit,
    categoryId,
    subcategory: topicStr || null,
    frequency: inferFrequencyFromIdOrText(sourceIndicatorId, title),
    comparabilityGroup: sourceIndicatorId.toLowerCase(),
    methodology: r.sourceOrganization ? String(r.sourceOrganization).trim() || null : null,
    limitations: null,
    isModelledEstimate: /ilo estimate|modelled/i.test(`${title} ${note ?? ''}`),
    sourceUrl: `https://data.worldbank.org/indicator/${encodeURIComponent(sourceIndicatorId)}`,
    rightsClassification: WORLD_BANK_META.rightsClassification,
    canPublicDisplay: true,
    canExport: true,
    licenseLabel: WORLD_BANK_META.licenseLabel,
    attributionText: r.sourceOrganization
      ? `Source: World Bank (${String(r.sourceOrganization).trim()}), CC BY 4.0.`
      : WORLD_BANK_META.attributionText,
    aliases: topicStr ? [topicStr] : [],
    dimensionsAvailable: /female/i.test(title)
      ? ['sex:female']
      : /male/i.test(title)
        ? ['sex:male']
        : /youth|15-24/i.test(title)
          ? ['age:15-24']
          : [],
  };
}

export function normalizeWorldBankObservationRow(
  r: Record<string, unknown>,
  sourceIndicatorId: string,
  lastUpdated: string | null = null
): {
  seriesId: string;
  entityId: string;
  indicatorId: string;
  sourceSeriesId: string;
  countryName: string;
  indicatorTitle: string;
  frequency: string;
  unit: string | null;
  currency: string | null;
  period: string;
  periodSort: number;
  valueNum: number | null;
  isInvalidNumber: boolean;
  statusFlag: 'official' | 'estimate' | 'forecast' | 'projection' | 'provisional' | 'revised';
  obsFlags: string | null;
  publicationDate: string | null;
} {
  const iso3 = r?.countryiso3code ? String(r.countryiso3code).trim().toLowerCase() : '';
  const rawCountryId = (r?.country as { id?: string } | undefined)?.id?.trim().toLowerCase() ?? '';
  const entityId = iso3 || rawCountryId;
  const countryName = (r?.country as { value?: string } | undefined)?.value?.trim() || entityId.toUpperCase();

  const period = r?.date ? String(r.date).trim() : '';
  const periodSort = period ? computePeriodSortKey(period) : 0;

  const rawVal = r?.value;
  let valueNum: number | null = null;
  let isInvalidNumber = false;
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    valueNum = null;
  } else {
    const parsed = Number(rawVal);
    if (Number.isFinite(parsed)) {
      valueNum = parsed;
    } else {
      isInvalidNumber = true;
    }
  }

  const indicatorTitle =
    (r?.indicator as { value?: string } | undefined)?.value?.trim() || sourceIndicatorId;
  const rawUnit = r?.unit ? String(r.unit).trim() : '';
  const unit = rawUnit || inferUnitFromTitle(indicatorTitle);
  const currency = unit && /US\$|USD|current US/i.test(unit) ? 'USD' : null;
  const indicatorCode =
    (r?.indicator as { id?: string } | undefined)?.id?.trim() || sourceIndicatorId;
  const obsFlag = r?.obs_status ? String(r.obs_status).trim() || null : null;
  const flagUpper = obsFlag?.toUpperCase() ?? '';
  const statusFlag: 'official' | 'estimate' | 'forecast' | 'projection' | 'provisional' | 'revised' =
    flagUpper === 'F'
      ? 'forecast'
      : flagUpper === 'P'
        ? 'provisional'
        : flagUpper === 'E'
          ? 'estimate'
          : flagUpper === 'R'
            ? 'revised'
            : /estimate/i.test(indicatorTitle)
              ? 'estimate'
              : 'official';

  return {
    seriesId: `world_bank:${indicatorCode}:${entityId}`,
    entityId,
    indicatorId: `world_bank:${indicatorCode}`,
    sourceSeriesId: `${indicatorCode}.${entityId.toUpperCase()}`,
    countryName,
    indicatorTitle,
    frequency: inferFrequencyFromIdOrText(indicatorCode, indicatorTitle),
    unit,
    currency,
    period,
    periodSort,
    valueNum,
    isInvalidNumber,
    statusFlag,
    obsFlags: obsFlag,
    publicationDate: lastUpdated,
  };
}

export const worldBankAdapter: EconomiaProviderAdapter = {
  meta: WORLD_BANK_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(
        WORLD_BANK_META.id,
        `${WB_BASE}/country?format=json&per_page=1`,
        { timeoutMs: 8000, maxRetries: 1 }
      );
      const data = (await res.json()) as unknown[];
      const latencyMs = Date.now() - start;
      const valid = Array.isArray(data) && data.length >= 2;
      return {
        ok: valid,
        status: valid ? 'verified_live' : 'temporarily_unavailable',
        latencyMs,
        message: valid ? 'World Bank V2 API operational' : 'Unexpected response format',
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
    const res = await economiaFetch(WORLD_BANK_META.id, `${WB_BASE}/source?format=json&per_page=120`, {
      timeoutMs: 12_000,
    });
    const json = (await res.json()) as [unknown, Array<Record<string, unknown>>];
    const rows = Array.isArray(json?.[1]) ? json[1] : [];
    return rows
      .filter((r) => r && r.id && r.name)
      .map((r) => {
        const sid = String(r.id).trim();
        return {
          id: `world_bank:source_${sid}`,
          providerId: WORLD_BANK_META.id,
          sourceDatasetId: sid,
          title: String(r.name).trim(),
          description: r.description ? String(r.description).trim() || null : null,
          updateFrequency: r.updatefrequency ? String(r.updatefrequency).trim() || null : null,
          sourceUpdatedAt: r.lastupdated ? String(r.lastupdated).trim() || null : null,
          rightsClassification: WORLD_BANK_META.rightsClassification,
          canPublicDisplay: true,
          canExport: true,
          licenseLabel: WORLD_BANK_META.licenseLabel,
          attributionText: WORLD_BANK_META.attributionText,
          sourceUrl: r.url ? String(r.url).trim() || 'https://data.worldbank.org/' : 'https://data.worldbank.org/',
        };
      });
  },

  async discoverCountries(): Promise<DiscoveredEntity[]> {
    const res = await economiaFetch(WORLD_BANK_META.id, `${WB_BASE}/country?format=json&per_page=400`, {
      timeoutMs: 12_000,
    });
    const json = (await res.json()) as [unknown, Array<Record<string, unknown>>];
    const rows = Array.isArray(json?.[1]) ? json[1] : [];
    return rows
      .filter((r) => r && r.id && r.name)
      .map((r) => {
        const iso3 = String(r.id).trim().toUpperCase();
        const iso2Raw = r.iso2Code ? String(r.iso2Code).trim().toUpperCase() : '';
        const iso2 = /^[A-Z]{2}$/.test(iso2Raw) ? iso2Raw : null;
        const name = String(r.name).trim();
        const regionObj = r.region as { id?: string; value?: string } | undefined;
        const incomeObj = r.incomeLevel as { value?: string } | undefined;
        const entityType = classifyWorldBankEntityType(iso3, regionObj?.id, regionObj?.value, name);
        const currency = iso2 ? ISO2_TO_CURRENCY[iso2] : undefined;

        return {
          id: iso3.toLowerCase(),
          slug: slugifyEntityName(name) || iso3.toLowerCase(),
          name,
          iso2,
          iso3,
          isoNumeric: iso2 ? ISO2_TO_NUMERIC[iso2] ?? null : null,
          m49Code: null,
          region: regionObj?.value && regionObj.value !== 'Aggregates' ? regionObj.value.trim() : regionObj?.value?.trim() ?? null,
          subregion: null,
          incomeLevel:
            incomeObj?.value && incomeObj.value !== 'Aggregates' ? incomeObj.value.trim() : null,
          capital: r.capitalCity ? String(r.capitalCity).trim() || null : null,
          currencyCode: currency?.code ?? null,
          currencyName: currency?.name ?? null,
          flagEmoji: iso2 ? iso2ToFlagEmoji(iso2) : null,
          entityType,
          alternateNames: COUNTRY_ALIASES[iso3] ?? [],
          sourceKey: 'world_bank',
          sourceCode: iso3,
        };
      });
  },

  async fetchIndicatorMetadata(sourceIndicatorId: string): Promise<DiscoveredIndicator | null> {
    const clean = sourceIndicatorId.trim();
    if (!clean) return null;
    const res = await economiaFetch(
      WORLD_BANK_META.id,
      `${WB_BASE}/indicator/${encodeURIComponent(clean)}?format=json`,
      { timeoutMs: 12_000, maxRetries: 2 }
    );
    const json = (await res.json()) as [unknown, Array<Record<string, unknown>>];
    const row = Array.isArray(json?.[1]) ? json[1][0] : undefined;
    if (!row) return null;
    return mapWorldBankIndicatorRow(row);
  },

  async discoverIndicators(options = {}) {
    const pageSize = Math.min(Math.max(100, options.pageSize ?? 1000), 1000);
    const maxPages = Math.min(Math.max(1, options.maxPages ?? 35), 40);
    const startPage = Math.min(Math.max(1, options.startPage ?? 1), maxPages);

    const mapRawIndicators = (rows: Array<Record<string, unknown>>, seen: Set<string>): DiscoveredIndicator[] => {
      const batch: DiscoveredIndicator[] = [];
      for (const r of rows) {
        const mapped = mapWorldBankIndicatorRow(r);
        if (!mapped || seen.has(mapped.sourceIndicatorId)) continue;
        seen.add(mapped.sourceIndicatorId);
        batch.push(mapped);
      }
      return batch;
    };

    const firstRes = await economiaFetch(
      WORLD_BANK_META.id,
      `${WB_BASE}/indicator?format=json&per_page=${pageSize}&page=${startPage}`,
      { timeoutMs: 20_000 }
    );
    const firstJson = (await firstRes.json()) as [
      { pages?: number; total?: number },
      Array<Record<string, unknown>>,
    ];
    const meta = firstJson?.[0] ?? {};
    const apiTotalPages = Number(meta.pages ?? startPage);
    const totalPages = Math.min(apiTotalPages, maxPages);
    const totalAvailable = Number(meta.total ?? 0);

    const seen = new Set<string>();
    const indicators: DiscoveredIndicator[] = [];
    const failedPages: number[] = [];
    let pagesFetched = 0;
    let nextPage = startPage + 1;
    let stoppedEarly = false;

    const firstRows = Array.isArray(firstJson?.[1]) ? firstJson[1] : [];
    const firstBatch = mapRawIndicators(firstRows, seen);
    indicators.push(...firstBatch);
    pagesFetched += 1;
    options.onPageChunk?.({
      pagesCompleted: [startPage],
      nextPage: startPage + 1,
      indicators: firstBatch,
      totalAvailable,
      failedPages: [...failedPages],
    });

    // Controlled concurrency of 4 pages at a time to be polite to World Bank API
    const pageNums: number[] = [];
    for (let p = startPage + 1; p <= totalPages; p += 1) pageNums.push(p);

    for (let i = 0; i < pageNums.length; i += 4) {
      if (options.shouldStop?.()) {
        stoppedEarly = true;
        nextPage = pageNums[i];
        break;
      }
      const chunk = pageNums.slice(i, i + 4);
      const chunkCompleted: number[] = [];
      const chunkRows: Array<Record<string, unknown>> = [];
      const results = await Promise.all(
        chunk.map(async (page) => {
          try {
            const res = await economiaFetch(
              WORLD_BANK_META.id,
              `${WB_BASE}/indicator?format=json&per_page=${pageSize}&page=${page}`,
              { timeoutMs: 20_000, maxRetries: 2 }
            );
            const json = (await res.json()) as [unknown, Array<Record<string, unknown>>];
            return { page, ok: true, rows: Array.isArray(json?.[1]) ? json[1] : [] };
          } catch {
            return { page, ok: false, rows: [] as Array<Record<string, unknown>> };
          }
        })
      );
      for (const r of results) {
        if (r.ok) {
          chunkCompleted.push(r.page);
          chunkRows.push(...r.rows);
          pagesFetched += 1;
        } else {
          failedPages.push(r.page);
        }
      }
      const chunkIndicators = mapRawIndicators(chunkRows, seen);
      indicators.push(...chunkIndicators);
      nextPage = chunk[chunk.length - 1] + 1;
      options.onPageChunk?.({
        pagesCompleted: chunkCompleted,
        nextPage,
        indicators: chunkIndicators,
        totalAvailable,
        failedPages: [...failedPages],
      });
    }

    return {
      indicators,
      totalAvailable,
      pagesFetched,
      nextPage,
      failedPages,
      stoppedEarly,
      truncated: totalPages < apiTotalPages || failedPages.length > 0 || stoppedEarly,
    };
  },

  async fetchObservations({ sourceIndicatorId, entityIds, startYear = 2000, endYear = new Date().getFullYear(), maxPages = 10 }) {
    const targetEntities =
      entityIds && entityIds.length > 0 && entityIds.length <= 60
        ? entityIds.map((e) => e.toUpperCase()).join(';')
        : 'all';

    const perPage = targetEntities === 'all' ? 4000 : 1000;
    const baseUrl = `${WB_BASE}/country/${targetEntities}/indicator/${encodeURIComponent(
      sourceIndicatorId
    )}?format=json&date=${startYear}:${endYear}&per_page=${perPage}`;

    const firstRes = await economiaFetch(WORLD_BANK_META.id, `${baseUrl}&page=1`, { timeoutMs: 20_000 });
    const firstJson = (await firstRes.json()) as [
      { pages?: number; lastupdated?: string },
      Array<Record<string, unknown>>,
    ];
    const header = firstJson?.[0] ?? {};
    const lastUpdated = header.lastupdated ? String(header.lastupdated) : null;
    const pages = Math.min(Number(header.pages ?? 1), Math.max(1, maxPages));

    const rows: Array<Record<string, unknown>> = Array.isArray(firstJson?.[1]) ? [...firstJson[1]] : [];

    for (let p = 2; p <= pages; p += 1) {
      const res = await economiaFetch(WORLD_BANK_META.id, `${baseUrl}&page=${p}`, {
        timeoutMs: 20_000,
      });
      const json = (await res.json()) as [unknown, Array<Record<string, unknown>>];
      if (Array.isArray(json?.[1])) rows.push(...json[1]);
    }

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
            providerId: WORLD_BANK_META.id,
            sourceSeriesId: norm.sourceSeriesId,
            title: `${norm.indicatorTitle} — ${norm.countryName}`,
            frequency: norm.frequency,
            unit: norm.unit,
            currency: norm.currency,
            seasonalAdjustment: null,
            methodology: null,
            dimensions: {},
            rightsClassification: WORLD_BANK_META.rightsClassification,
            canExport: true,
            attributionText: WORLD_BANK_META.attributionText,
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
  },
};
