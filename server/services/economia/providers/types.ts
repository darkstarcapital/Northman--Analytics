import type {
  DataRightsClassification,
  EconomiaCategoryId,
  EconomiaEntityType,
  EconomiaProviderStatus,
} from '../../../../src/types/economia.ts';

export interface ProviderHealthResult {
  ok: boolean;
  status: EconomiaProviderStatus;
  latencyMs: number;
  message: string;
}

export interface DiscoveredEntity {
  id: string;
  slug: string;
  name: string;
  iso2: string | null;
  iso3: string | null;
  isoNumeric: string | null;
  m49Code: string | null;
  region: string | null;
  subregion: string | null;
  incomeLevel: string | null;
  capital: string | null;
  currencyCode: string | null;
  currencyName: string | null;
  flagEmoji: string | null;
  entityType: EconomiaEntityType;
  alternateNames: string[];
  sourceKey: string;
  sourceCode: string;
}

export interface DiscoveredDataset {
  id: string;
  providerId: string;
  sourceDatasetId: string;
  title: string;
  description: string | null;
  updateFrequency: string | null;
  sourceUpdatedAt: string | null;
  rightsClassification: DataRightsClassification;
  canPublicDisplay: boolean;
  canExport: boolean;
  licenseLabel: string;
  attributionText: string;
  sourceUrl: string | null;
}

export interface DiscoveredIndicator {
  id: string;
  providerId: string;
  datasetId: string | null;
  sourceIndicatorId: string;
  title: string;
  description: string | null;
  unit: string | null;
  unitConcept: string | null;
  categoryId: EconomiaCategoryId;
  subcategory: string | null;
  frequency: string;
  comparabilityGroup: string | null;
  methodology: string | null;
  limitations: string | null;
  isModelledEstimate: boolean;
  sourceUrl: string | null;
  rightsClassification: DataRightsClassification;
  canPublicDisplay: boolean;
  canExport: boolean;
  licenseLabel: string;
  attributionText: string;
  aliases: string[];
  dimensionsAvailable: string[];
}

export interface DiscoveredObservationBatch {
  series: {
    id: string;
    indicatorId: string;
    entityId: string;
    providerId: string;
    sourceSeriesId: string;
    title: string;
    frequency: string;
    unit: string | null;
    currency: string | null;
    seasonalAdjustment: string | null;
    methodology: string | null;
    dimensions: Record<string, string>;
    rightsClassification: DataRightsClassification;
    canExport: boolean;
    attributionText: string;
  };
  observations: Array<{
    period: string;
    periodSort: number;
    valueNum: number | null;
    valueText: string | null;
    unit: string | null;
    currency: string | null;
    statusFlag: 'official' | 'estimate' | 'forecast' | 'projection' | 'provisional' | 'revised' | 'missing' | 'unknown';
    obsFlags: string | null;
    publicationDate: string | null;
    vintageId: string;
  }>;
}

export interface EconomiaProviderMeta {
  id: string;
  name: string;
  shortName: string;
  description: string;
  officialUrl: string;
  docsUrl: string;
  termsUrl: string;
  authRequirement: 'none' | 'optional_free_key' | 'required_free_key' | 'token_or_portal';
  envVarName: string | null;
  defaultStatus: EconomiaProviderStatus;
  rightsClassification: DataRightsClassification;
  canPublicDisplay: boolean;
  canExport: boolean;
  licenseLabel: string;
  attributionText: string;
  rateLimitNote: string;
  capabilities: {
    healthCheck: boolean;
    datasetDiscovery: boolean;
    dataflowDiscovery?: boolean;
    indicatorDiscovery: boolean;
    countryDiscovery: boolean;
    seriesDiscovery?: boolean;
    observationFetch: boolean;
    pagination?: boolean;
    historicalSelection?: boolean;
    incrementalRefresh: boolean;
    provenanceMetadata?: boolean;
  };
}

export interface ObservationRejectionBreakdown {
  recordsReceived: number;
  validRecords: number;
  inserted: number;
  updated: number;
  missingOrNull: number;
  invalidCountryMapping: number;
  missingIndicatorMapping: number;
  invalidUnit: number;
  invalidPeriod: number;
  constraintFailure: number;
  otherValidationFailure: number;
}

export function emptyRejectionBreakdown(): ObservationRejectionBreakdown {
  return {
    recordsReceived: 0,
    validRecords: 0,
    inserted: 0,
    updated: 0,
    missingOrNull: 0,
    invalidCountryMapping: 0,
    missingIndicatorMapping: 0,
    invalidUnit: 0,
    invalidPeriod: 0,
    constraintFailure: 0,
    otherValidationFailure: 0,
  };
}

export interface EconomiaProviderAdapter {
  meta: EconomiaProviderMeta;
  checkHealth(): Promise<ProviderHealthResult>;
  discoverDatasets?(): Promise<DiscoveredDataset[]>;
  discoverCountries?(): Promise<DiscoveredEntity[]>;
  fetchIndicatorMetadata?(sourceIndicatorId: string): Promise<DiscoveredIndicator | null>;
  discoverIndicators?(options?: {
    maxPages?: number;
    pageSize?: number;
    startPage?: number;
    shouldStop?: () => boolean;
    onPageChunk?: (chunk: {
      pagesCompleted: number[];
      nextPage: number;
      indicators: DiscoveredIndicator[];
      totalAvailable: number;
      failedPages: number[];
    }) => void;
  }): Promise<{
    indicators: DiscoveredIndicator[];
    totalAvailable?: number;
    pagesFetched?: number;
    nextPage?: number;
    failedPages?: number[];
    stoppedEarly?: boolean;
    truncated?: boolean;
  }>;
  discoverDataflows?(): Promise<DiscoveredDataset[]>;
  discoverSeries?(options: {
    sourceIndicatorId: string;
    entityIds?: string[];
  }): Promise<Array<{ sourceSeriesId: string; entityId: string; dimensions?: Record<string, string> }>>;
  fetchObservations?(params: {
    sourceIndicatorId: string;
    entityIds?: string[];
    startYear?: number;
    endYear?: number;
    maxPages?: number;
  }): Promise<DiscoveredObservationBatch[]>;
}
