import { XMLParser } from 'fast-xml-parser';
import { classifyEconomiaIndicator } from '../economiaCategories.ts';
import { economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const OECD_BASE = 'https://sdmx.oecd.org/public/rest';

export const OECD_META: EconomiaProviderMeta = {
  id: 'oecd',
  name: 'OECD Data Explorer (SDMX REST)',
  shortName: 'OECD',
  description:
    'Organisation for Economic Co-operation and Development SDMX API covering national accounts, labour, productivity, prices, taxation, and trade across OECD member and partner economies.',
  officialUrl: 'https://data-explorer.oecd.org/',
  docsUrl: 'https://data.oecd.org/api/sdmx-json-documentation/',
  termsUrl: 'https://www.oecd.org/termsandconditions/',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live_with_limits',
  rightsClassification: 'redistributable_with_attribution',
  canPublicDisplay: true,
  canExport: false, // OECD Terms require attribution & specific commercial review
  licenseLabel: 'OECD Terms (Attribution)',
  attributionText: 'Source: OECD Data Explorer (SDMX REST API). Verify commercial reuse rights per dataset.',
  rateLimitNote: 'Strict rate limits; SDMX dataflow metadata discovery enabled. Observation queries require exact DSD dimension key count.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    dataflowDiscovery: true,
    indicatorDiscovery: true,
    countryDiscovery: false,
    seriesDiscovery: false,
    observationFetch: false,
    pagination: false,
    historicalSelection: false,
    incrementalRefresh: false,
    provenanceMetadata: true,
  },
};

function extractEnglishName(nameField: unknown): string {
  if (typeof nameField === 'string') return nameField.trim();
  if (Array.isArray(nameField)) {
    const en = nameField.find((n) => n?.['@_xml:lang'] === 'en' || n?.['@_lang'] === 'en');
    const chosen = en ?? nameField[0];
    return typeof chosen === 'string' ? chosen.trim() : String(chosen?.['#text'] ?? '').trim();
  }
  if (nameField && typeof nameField === 'object') {
    return String((nameField as Record<string, unknown>)['#text'] ?? '').trim();
  }
  return '';
}

export const oecdAdapter: EconomiaProviderAdapter = {
  meta: OECD_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(
        OECD_META.id,
        `${OECD_BASE}/dataflow/OECD.SDD.NAD/all?detail=allstubs`,
        { timeoutMs: 12_000, maxRetries: 1, expectJson: false }
      );
      const xml = await res.text();
      const ok = xml.includes('Dataflow');
      return {
        ok,
        status: ok ? 'verified_live_with_limits' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: ok ? 'OECD SDMX REST API operational' : 'Unexpected XML response',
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
    const res = await economiaFetch(
      OECD_META.id,
      `${OECD_BASE}/dataflow/OECD.SDD.NAD/all?detail=allstubs`,
      { timeoutMs: 14_000, expectJson: false }
    );
    const xml = await res.text();
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
    const parsed = parser.parse(xml) as Record<string, any>;
    const flowsRaw =
      parsed?.['message:Structure']?.['message:Structures']?.['structure:Dataflows']?.['structure:Dataflow'] ??
      [];
    const flows = Array.isArray(flowsRaw) ? flowsRaw : [flowsRaw];
    const datasets: DiscoveredDataset[] = [];

    for (const f of flows.slice(0, 60)) {
      const id = String(f?.['@_id'] ?? '').trim();
      const title = extractEnglishName(f?.['common:Name']) || id;
      if (!id) continue;
      datasets.push({
        id: `oecd:${id}`,
        providerId: OECD_META.id,
        sourceDatasetId: id,
        title,
        description: `OECD National Accounts SDMX dataflow (${id}).`,
        updateFrequency: 'Quarterly / Annual',
        sourceUpdatedAt: null,
        rightsClassification: OECD_META.rightsClassification,
        canPublicDisplay: true,
        canExport: false,
        licenseLabel: OECD_META.licenseLabel,
        attributionText: OECD_META.attributionText,
        sourceUrl: 'https://data-explorer.oecd.org/',
      });
    }
    return datasets;
  },

  async discoverDataflows(): Promise<DiscoveredDataset[]> {
    return this.discoverDatasets!();
  },

  async discoverIndicators() {
    const datasets = await this.discoverDatasets!();
    const indicators: DiscoveredIndicator[] = datasets.map((d) => ({
      id: `oecd:${d.sourceDatasetId}`,
      providerId: OECD_META.id,
      datasetId: d.id,
      sourceIndicatorId: d.sourceDatasetId,
      title: d.title,
      description: `OECD SDMX dataflow metadata entry (${d.sourceDatasetId}).`,
      unit: null,
      unitConcept: null,
      categoryId: classifyEconomiaIndicator(d.title, 'oecd national accounts', null, d.sourceDatasetId),
      subcategory: 'OECD SDMX Dataflows',
      frequency: 'Quarterly / Annual',
      comparabilityGroup: d.sourceDatasetId.toLowerCase(),
      methodology: 'OECD SDMX REST (OECD.SDD.NAD)',
      limitations: 'Metadata dataflow discovered; full observation extraction requires targeted dimension queries.',
      isModelledEstimate: false,
      sourceUrl: 'https://data-explorer.oecd.org/',
      rightsClassification: OECD_META.rightsClassification,
      canPublicDisplay: true,
      canExport: false,
      licenseLabel: OECD_META.licenseLabel,
      attributionText: OECD_META.attributionText,
      aliases: ['oecd', 'sdmx', d.sourceDatasetId],
      dimensionsAvailable: [],
    }));

    return {
      indicators,
      totalAvailable: indicators.length,
      pagesFetched: 1,
      truncated: false,
    };
  },
};
