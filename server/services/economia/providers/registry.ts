import { bisAdapter } from './bisAdapter.ts';
import { eurostatAdapter } from './eurostatAdapter.ts';
import { faostatAdapter } from './faostatAdapter.ts';
import { ilostatAdapter } from './ilostatAdapter.ts';
import { imfAdapter } from './imfAdapter.ts';
import { oecdAdapter } from './oecdAdapter.ts';
import type { EconomiaProviderAdapter, EconomiaProviderMeta } from './types.ts';
import { unComtradeAdapter } from './unComtradeAdapter.ts';
import { unStatsAdapter } from './unStatsAdapter.ts';
import { whoAdapter } from './whoAdapter.ts';
import { worldBankAdapter } from './worldBankAdapter.ts';
import { wtoAdapter } from './wtoAdapter.ts';

export const LIVE_PROVIDER_ADAPTERS: EconomiaProviderAdapter[] = [
  worldBankAdapter,
  imfAdapter,
  ilostatAdapter,
  whoAdapter,
  unStatsAdapter,
  eurostatAdapter,
  oecdAdapter,
  bisAdapter,
  unComtradeAdapter,
  wtoAdapter,
  faostatAdapter,
];

/**
 * Planned providers recorded honestly in the Source Registry.
 * Never faked or represented as live until adapters, credentials & licensing checks pass.
 */
export const REGISTERED_NON_LIVE_PROVIDERS: EconomiaProviderMeta[] = [
  {
    id: 'national_offices',
    name: 'National Statistical Offices (ABS, MoSPI/RBI, ONS, BEA/BLS/FRED)',
    shortName: 'National Offices',
    description:
      'Planned direct connectors for high-frequency national accounts, labour, and CPI releases from country statistical agencies.',
    officialUrl: 'https://unstats.un.org/home/nso_sites/',
    docsUrl: 'https://unstats.un.org/home/nso_sites/',
    termsUrl: 'https://unstats.un.org/home/nso_sites/',
    authRequirement: 'optional_free_key',
    envVarName: null,
    defaultStatus: 'planned',
    rightsClassification: 'legal_review_pending',
    canPublicDisplay: false,
    canExport: false,
    licenseLabel: 'Varies by National Agency',
    attributionText: 'Source: Respective National Statistical Office.',
    rateLimitNote: 'Planned phase — not yet connected in this build.',
    capabilities: {
      healthCheck: false,
      datasetDiscovery: false,
      indicatorDiscovery: false,
      countryDiscovery: false,
      observationFetch: false,
      incrementalRefresh: false,
    },
  },
];

export const ALL_PROVIDER_METAS: EconomiaProviderMeta[] = [
  ...LIVE_PROVIDER_ADAPTERS.map((a) => a.meta),
  ...REGISTERED_NON_LIVE_PROVIDERS,
];

export function getProviderAdapter(providerId: string): EconomiaProviderAdapter | null {
  return LIVE_PROVIDER_ADAPTERS.find((a) => a.meta.id === providerId) ?? null;
}
