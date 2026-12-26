import { classifyEconomiaIndicator } from '../economiaCategories.ts';
import { economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const ILO_TOC_URL = 'https://rplumber.ilo.org/metadata/toc/indicator/?lang=en&type=label&format=.csv';

export const ILOSTAT_META: EconomiaProviderMeta = {
  id: 'ilostat',
  name: 'International Labour Organization (ILOSTAT)',
  shortName: 'ILOSTAT',
  description:
    'Authoritative global labour statistics catalogue covering employment, unemployment, youth/gender/age/education/occupation/industry breakdowns, wages, working hours, and informal employment.',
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
  rateLimitNote: 'Metadata TOC CSV live; bulk indicator observation CSVs are large and fetched selectively.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    indicatorDiscovery: true,
    countryDiscovery: false,
    observationFetch: false,
    incrementalRefresh: false,
  },
};

function parseCsvLine(line: string): string[] {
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
          'Metadata catalogue of ILOSTAT labour market indicators indexed across sex, age, education, occupation, and economic activity.',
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

  async discoverIndicators() {
    const res = await economiaFetch(ILOSTAT_META.id, ILO_TOC_URL, {
      timeoutMs: 20_000,
      maxRetries: 1,
      expectJson: false,
    });
    const csv = await res.text();
    const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return { indicators: [], totalAvailable: 0, pagesFetched: 1, truncated: false };

    const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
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
      const cols = parseCsvLine(lines[i]);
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
        methodology: 'ILOSTAT metadata catalogue (bulk observation downloads staged separately to protect bandwidth).',
        limitations: 'Observations are not bulk-mirrored in this build; metadata is live from ILOSTAT.',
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
};
