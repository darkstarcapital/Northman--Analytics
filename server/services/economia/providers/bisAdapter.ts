import { economiaFetch } from '../httpClient.ts';
import type { EconomiaProviderAdapter, EconomiaProviderMeta } from './types.ts';

export const BIS_META: EconomiaProviderMeta = {
  id: 'bis',
  name: 'Bank for International Settlements (BIS Statistics)',
  shortName: 'BIS',
  description:
    'Central bank policy rates, real/nominal effective exchange rates, residential property prices, credit-to-GDP gaps, and international banking statistics via SDMX v2.',
  officialUrl: 'https://data.bis.org/',
  docsUrl: 'https://stats.bis.org/api-doc/v2/',
  termsUrl: 'https://www.bis.org/terms_conditions.htm',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'temporarily_unavailable',
  rightsClassification: 'redistributable_with_attribution',
  canPublicDisplay: true,
  canExport: false,
  licenseLabel: 'BIS Terms (Attribution)',
  attributionText: 'Source: Bank for International Settlements (BIS), https://data.bis.org/.',
  rateLimitNote: 'SDMX v2 API monitored; marks temporarily unavailable if upstream returns 5xx.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: false,
    indicatorDiscovery: false,
    countryDiscovery: false,
    observationFetch: false,
    incrementalRefresh: false,
  },
};

export const bisAdapter: EconomiaProviderAdapter = {
  meta: BIS_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(
        BIS_META.id,
        'https://stats.bis.org/api/v2/structure/dataflow/BIS',
        { timeoutMs: 9000, maxRetries: 1, expectJson: false }
      );
      const ok = res.ok;
      return {
        ok,
        status: ok ? 'verified_live_with_limits' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: ok ? 'BIS SDMX v2 API responding' : `HTTP ${res.status}`,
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
};
