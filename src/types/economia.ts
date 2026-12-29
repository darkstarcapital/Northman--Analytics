/**
 * NorthMan Economia — Canonical TypeScript Types
 * Distinguishes clearly between Datasets, Indicators, Series, Observations, and Dimensions.
 */

export type EconomiaEntityType =
  | 'country'
  | 'territory'
  | 'other_area'
  | 'regional_aggregate'
  | 'economic_group'
  | 'world_aggregate';

export type EconomiaProviderStatus =
  | 'verified_live'
  | 'verified_live_with_limits'
  | 'requires_credentials'
  | 'requires_legal_review'
  | 'temporarily_unavailable'
  | 'disabled'
  | 'planned';

export type DataRightsClassification =
  | 'open_redistribution'
  | 'redistributable_with_attribution'
  | 'restricted_conditions'
  | 'requires_permission'
  | 'third_party_restrictions'
  | 'not_approved_public_display'
  | 'not_approved_export'
  | 'legal_review_pending';

export type EconomiaCategoryId =
  | 'national-accounts'
  | 'labour-markets'
  | 'inflation-prices'
  | 'monetary-banking-policy'
  | 'public-finance'
  | 'external-trade'
  | 'financial-system'
  | 'demographics'
  | 'industry-production'
  | 'infrastructure-energy'
  | 'social-development'
  | 'environment-resources'
  | 'technology-innovation'
  | 'regional-subnational'
  | 'additional-statistics';

export interface EconomiaCategoryMeta {
  id: EconomiaCategoryId;
  code: string;
  label: string;
  shortLabel: string;
  description: string;
}

export interface EconomiaEntity {
  id: string; // e.g. 'aus', 'ind', 'wld'
  slug: string; // e.g. 'australia'
  name: string;
  iso2: string | null;
  iso3: string | null;
  isoNumeric: string | null; // Matches world-atlas Natural Earth ID (e.g. '036')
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
  sourceIds: Record<string, string>;
}

export type EconomiaProviderOperationalState =
  | 'observations_ingested'
  | 'ready_for_ingestion'
  | 'metadata_only'
  | 'requires_credentials'
  | 'temporarily_unavailable'
  | 'planned'
  | 'disabled';

export interface EconomiaProviderRecord {
  id: string;
  name: string;
  shortName: string;
  description: string;
  officialUrl: string;
  docsUrl: string;
  termsUrl: string;
  authRequirement: 'none' | 'optional_free_key' | 'required_free_key' | 'token_or_portal';
  envVarName: string | null;
  credentialsConfigured: boolean;
  status: EconomiaProviderStatus;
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
  apiHealthVerified?: boolean;
  catalogueDiscoveryAvailable?: boolean;
  observationRetrievalSupported?: boolean;
  observationIngestionSuccessful?: boolean;
  metadataOnly?: boolean;
  operationalState?: EconomiaProviderOperationalState;
  statusReason?: string;
  lastHealthCheckAt: string | null;
  lastHealthOk: boolean | null;
  lastHealthLatencyMs: number | null;
  lastHealthMessage: string | null;
  lastIngestionAt: string | null;
  datasetsCount: number;
  indicatorsCount: number;
  seriesCount: number;
  observationsCount: number;
  failedJobsCount: number;
  enabled: boolean;
}

export interface EconomiaDatasetRecord {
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
  indicatorsCount: number;
  lastDiscoveredAt: string;
}

export interface EconomiaIndicatorRecord {
  id: string;
  providerId: string;
  providerName?: string;
  datasetId: string | null;
  sourceIndicatorId: string;
  title: string;
  description: string | null;
  unit: string | null;
  unitConcept: string | null;
  categoryId: EconomiaCategoryId;
  categoryLabel?: string;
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
  seriesCount: number;
  seriesWithObservationsCount?: number;
  observationsCount: number;
  countriesCount: number;
  earliestPeriod: string | null;
  latestPeriod: string | null;
  lastRetrievedAt: string | null;
  unavailableReason?: string | null;
}

export interface EconomiaSeriesRecord {
  id: string;
  indicatorId: string;
  entityId: string;
  entityName?: string;
  entitySlug?: string;
  entityIso3?: string | null;
  providerId: string;
  providerName?: string;
  sourceSeriesId: string;
  title: string;
  frequency: string;
  unit: string | null;
  currency: string | null;
  seasonalAdjustment: string | null;
  methodology: string | null;
  dimensions: Record<string, string>;
  earliestPeriod: string | null;
  latestPeriod: string | null;
  latestValue: number | null;
  latestValueText: string | null;
  observationsCount: number;
  rightsClassification: DataRightsClassification;
  canExport: boolean;
  attributionText: string;
  lastRetrievedAt: string | null;
}

export interface EconomiaObservationRecord {
  id?: number;
  seriesId: string;
  entityId: string;
  indicatorId: string;
  providerId: string;
  period: string;
  periodSort: number;
  valueNum: number | null;
  valueText: string | null;
  unit: string | null;
  currency: string | null;
  statusFlag: 'official' | 'estimate' | 'forecast' | 'projection' | 'provisional' | 'revised' | 'missing' | 'unknown';
  obsFlags: string | null;
  publicationDate: string | null;
  retrievedAt: string;
  vintageId: string;
}

export interface EconomiaIngestionJobRecord {
  id: string;
  providerId: string;
  taskType: string;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  startedAt: string;
  completedAt: string | null;
  recordsDiscovered: number;
  recordsDownloaded: number;
  recordsValidated: number;
  recordsRejected: number;
  errorDetails: string | null;
  checkpointJson: string | null;
  retryCount: number;
}

export interface EconomiaDevelopmentItem {
  id: string;
  providerId: string;
  providerName: string;
  kind: 'statistical_release' | 'catalogue_update' | 'data_revision';
  title: string;
  summary: string;
  categoryId: EconomiaCategoryId | null;
  referencePeriod: string | null;
  eventDate: string;
  sourceUrl: string | null;
  entitySlug: string | null;
}

export interface EconomiaGlobalTotals {
  providersTotal: number;
  providersLive: number;
  countriesCount: number;
  countriesWithDataCount: number;
  countriesMetadataOnlyCount: number;
  territoriesCount: number;
  aggregatesCount: number;
  datasetsCount: number;
  indicatorsCount: number;
  indicatorsWithObservationsCount: number;
  seriesCount: number;
  observationsCount: number;
  categoriesCount: number;
  lastUpdatedAt: string | null;
}

export interface EconomiaSnapshotMetric {
  indicatorId: string;
  sourceIndicatorId: string;
  providerId: string;
  providerName: string;
  label: string;
  value: number | null;
  unit: string | null;
  period: string | null;
  frequency: string;
  statusFlag: 'official' | 'estimate' | 'forecast' | 'projection' | 'provisional' | 'revised' | 'missing' | 'unknown';
  retrievedAt: string | null;
  sourceUrl: string | null;
  attributionText: string;
  canExport: boolean;
  history?: Array<{ period: string; value: number }>;
  previousValue?: number | null;
  previousPeriod?: string | null;
  changeAbs?: number | null;
  changePct?: number | null;
}

export interface EconomiaInsightItem {
  id: string;
  title: string;
  summary: string;
  metricLabel: string;
  indicatorId: string;
  entitySlug: string | null;
  entityName: string;
  flagEmoji: string | null;
  value: number;
  unit: string | null;
  period: string;
  comparisonPeriod?: string | null;
  comparisonValue?: number | null;
  changeLabel?: string | null;
  providerName: string;
  category: 'growth' | 'scale' | 'inflation' | 'labor' | 'shift';
}

export interface EconomiaLeaderEntry {
  rank: number;
  entityId: string;
  entitySlug: string;
  entityName: string;
  iso3: string | null;
  flagEmoji: string | null;
  region: string | null;
  value: number;
  period: string;
  unit: string | null;
  statusFlag: string;
  previousRank?: number | null;
  rankChange?: number | null;
  previousValue?: number | null;
  previousPeriod?: string | null;
  entityType?: EconomiaEntityType;
}

export interface EconomiaLeaderGroup {
  indicatorId: string;
  title: string;
  unit: string | null;
  referencePeriod: string | null;
  providerName: string;
  direction: 'desc' | 'asc';
  entries: EconomiaLeaderEntry[];
}

export interface EconomiaOverviewPayload {
  totals: EconomiaGlobalTotals;
  globalSnapshot: EconomiaSnapshotMetric[];
  leaderGroups: EconomiaLeaderGroup[];
  mapIndicators: Array<{
    indicatorId: string;
    label: string;
    unit: string | null;
    providerName: string;
    description: string | null;
  }>;
  recentDevelopments: EconomiaDevelopmentItem[];
  insights?: EconomiaInsightItem[];
  featuredEconomies?: EconomiaCountrySummary[];
  coverageNote: string;
}

export interface EconomiaWorldMapDatum {
  entityId: string;
  slug: string;
  name: string;
  iso3: string | null;
  isoNumeric: string | null;
  flagEmoji: string | null;
  region: string | null;
  value: number | null;
  period: string | null;
  statusFlag: string | null;
}

export interface EconomiaWorldMapPayload {
  indicator: {
    id: string;
    title: string;
    unit: string | null;
    providerId: string;
    providerName: string;
    frequency: string;
    attributionText: string;
    licenseLabel: string;
  } | null;
  referencePeriod: string | null;
  requestedPeriod?: string | null;
  availablePeriods?: string[];
  mixedPeriods?: boolean;
  coverageNote?: string | null;
  min: number | null;
  max: number | null;
  countriesWithData: number;
  countriesTotal: number;
  data: EconomiaWorldMapDatum[];
}

export interface EconomiaCategoryCoverage {
  categoryId: EconomiaCategoryId;
  code: string;
  label: string;
  shortLabel: string;
  status: 'available' | 'partial' | 'unavailable';
  indicatorsCount: number;
  seriesCount: number;
  observationsCount: number;
}

export interface EconomiaCountryCoverage {
  entityId: string;
  datasetsCount: number;
  indicatorsCount: number;
  seriesCount: number;
  observationsCount: number;
  providersCount: number;
  categoriesWithData: number;
  categoriesPartial: number;
  categoriesUnavailable: number;
  categories: EconomiaCategoryCoverage[];
  lastRefreshedAt: string | null;
}

export interface EconomiaCountrySummary extends EconomiaEntity {
  indicatorsCount: number;
  seriesCount: number;
  observationsCount: number;
  providersCount: number;
  latestGdpUsd: number | null;
  latestGdpPeriod: string | null;
  latestPopulation: number | null;
  latestPopulationPeriod: string | null;
}

export interface EconomiaCountryDetailPayload {
  entity: EconomiaEntity;
  coverage: EconomiaCountryCoverage;
  headlineMetrics: EconomiaSnapshotMetric[];
  seriesTotal: number;
  seriesSample: Array<EconomiaSeriesRecord & { indicatorTitle: string; categoryId: EconomiaCategoryId }>;
  availableProviders: Array<{ id: string; name: string; seriesCount: number }>;
  availableFrequencies: string[];
}

export interface EconomiaIndicatorSearchResult {
  indicator: EconomiaIndicatorRecord;
  matchType: 'exact' | 'title' | 'alias' | 'id' | 'description';
  sampleEntity?: {
    slug: string;
    name: string;
    latestValue: number | null;
    latestPeriod: string | null;
  } | null;
}

export interface EconomiaSearchResponse {
  query: string;
  expandedTerms: string[];
  total: number;
  page: number;
  pageSize: number;
  results: EconomiaIndicatorSearchResult[];
  facets: {
    providers: Array<{ id: string; name: string; count: number }>;
    categories: Array<{ id: EconomiaCategoryId; label: string; count: number }>;
    frequencies: Array<{ value: string; count: number }>;
  };
}

export interface EconomiaComparisonSeries {
  entity: EconomiaEntity;
  series: EconomiaSeriesRecord;
  observations: EconomiaObservationRecord[];
  available: boolean;
  note?: string;
}

export interface EconomiaComparisonWarning {
  severity: 'info' | 'warning';
  code: string;
  message: string;
}

export interface EconomiaComparisonPayload {
  indicator: EconomiaIndicatorRecord;
  series: EconomiaComparisonSeries[];
  warnings: EconomiaComparisonWarning[];
  comparable: boolean;
  periods: string[];
}

export interface EconomiaMultiComparePayload {
  entities: string[];
  comparisons: EconomiaComparisonPayload[];
  warnings: EconomiaComparisonWarning[];
}

export interface EconomiaRankingPayload {
  indicator: EconomiaIndicatorRecord | null;
  direction: 'desc' | 'asc';
  region: string;
  mode?: 'latest' | 'common';
  requestedPeriod: string | null;
  resolvedPeriod: string | null;
  previousPeriod?: string | null;
  mixedPeriods: boolean;
  periodBreakdown: Array<{ period: string; count: number }>;
  availablePeriods: string[];
  availableRegions: string[];
  entries: EconomiaLeaderEntry[];
  totalRanked: number;
  excludedAggregates: number;
}

export interface EconomiaPublicProviderItem {
  id: string;
  name: string;
  shortName: string;
  description: string;
  officialUrl: string;
  termsUrl: string;
  licenseLabel: string;
  attributionText: string;
  canPublicDisplay: boolean;
  canExport: boolean;
  availabilityLabel: 'Observations available' | 'Metadata only' | 'Temporarily unavailable' | 'Not yet ingested';
}

export type EconomiaCampaignProfile = 'core' | 'extended' | 'universal' | 'on_demand';

export type EconomiaCampaignPhase =
  | 'provider_verification'
  | 'catalogue_discovery'
  | 'coverage_assessment'
  | 'priority_planning'
  | 'observation_ingestion'
  | 'validation'
  | 'reporting';

export type EconomiaCampaignStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'stopped_by_storage_limit'
  | 'stopped_by_memory_limit';

export type EconomiaCampaignTaskStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'partial'
  | 'paused'
  | 'failed'
  | 'cancelled'
  | 'skipped';

export interface EconomiaCampaignStorageSnapshot {
  dbPath: string;
  directory: string;
  dbBytes: number;
  walBytes: number;
  shmBytes: number;
  totalEconomiaBytes: number;
  dataDirTotalBytes: number;
  otherDataDirBytes: number;
  freeBytes: number | null;
  maxDbBytes: number;
  minFreeBytes: number;
  utilizationPctOfCap: number;
  status: 'ok' | 'warning' | 'critical';
  canIngest: boolean;
  reason: string | null;
  estimatedBytesPerObservation: number | null;
  estimatedRemainingObservations: number | null;
}

export interface EconomiaProviderQuotaSnapshot {
  providerId: string;
  day: string;
  used: number;
  limit: number | null;
  remaining: number | null;
  credentialsConfigured: boolean;
  authRequirement: 'none' | 'optional_free_key' | 'required_free_key' | 'token_or_portal';
  status: EconomiaProviderStatus;
  observationFetchSupported: boolean;
}

export interface EconomiaCampaignProviderSummary {
  providerId: string;
  status: 'completed' | 'in_progress' | 'queued' | 'partial' | 'failed' | 'skipped';
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  skippedTasks: number;
  recordsReceived: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsRejected: number;
  missingOrNull: number;
}

export interface EconomiaCampaignRecord {
  id: string;
  profile: EconomiaCampaignProfile;
  phase?: EconomiaCampaignPhase | null;
  status: EconomiaCampaignStatus;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  currentProviderId: string | null;
  currentCategoryId: string | null;
  currentIndicatorCode: string | null;
  currentCountry: string | null;
  currentPeriod: string | null;
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  skippedTasks: number;
  recordsReceived: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsRejected: number;
  missingOrNull: number;
  bytesAdded: number;
  lastSuccessAt: string | null;
  errorDetails: string | null;
  stopReason: string | null;
  options: Record<string, unknown>;
}

export interface EconomiaCampaignTaskCounts {
  total: number;
  queued: number;
  running: number;
  completed: number;
  failed: number;
  skipped: number;
  cancelled: number;
}

export interface EconomiaCampaignTaskRecord {
  id: string;
  campaignId: string;
  seq: number;
  priorityScore: number;
  providerId: string;
  taskType: 'health' | 'discovery' | 'observations';
  categoryId: string | null;
  indicatorCode: string | null;
  entityFilter: string[] | null;
  startYear: number | null;
  endYear: number | null;
  status: EconomiaCampaignTaskStatus;
  attempts: number;
  maxAttempts: number;
  recordsReceived: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsRejected: number;
  missingOrNull: number;
  bytesAdded: number;
  startedAt: string | null;
  completedAt: string | null;
  errorDetails: string | null;
}

export interface EconomiaCampaignPlanSummary {
  profile: EconomiaCampaignProfile;
  totalTasks: number;
  byTaskType: Record<string, number>;
  byProvider: Array<{
    providerId: string;
    tasks: number;
    observationTasks: number;
    alreadyPopulated: number;
    eligible: boolean;
    skipReason: string | null;
  }>;
  byCategory: Array<{
    categoryId: string;
    tasks: number;
  }>;
  unavailableProviders: Array<{
    providerId: string;
    reason: string;
  }>;
  storage: EconomiaCampaignStorageSnapshot;
}

export interface EconomiaCampaignStatusPayload {
  activeCampaign: EconomiaCampaignRecord | null;
  latestCampaign: EconomiaCampaignRecord | null;
  lock: {
    active: boolean;
    campaignId: string | null;
    ownerId: string | null;
    pid: number | null;
    heartbeatAt: string | null;
    expiresAt: string | null;
  };
  providers: EconomiaCampaignProviderSummary[];
  completedProviders: string[];
  pendingProviders: string[];
  coverage: {
    countriesWithMetadata: number;
    countriesWithObservations: number;
    territoriesCount: number;
    aggregatesCount: number;
    datasetsCount: number;
    indicatorsCount: number;
    indicatorsWithObservations: number;
    seriesCount: number;
    observationsCount: number;
    historicalPeriodsCount: number;
    earliestPeriod: string | null;
    latestPeriod: string | null;
  };
  storage: EconomiaCampaignStorageSnapshot;
  quotas: EconomiaProviderQuotaSnapshot[];
  memory: {
    rssBytes: number;
    heapUsedBytes: number;
    maxRssBytes: number;
  };
  nextTask: EconomiaCampaignTaskRecord | null;
  recentTasks: EconomiaCampaignTaskRecord[];
  recentCampaigns: EconomiaCampaignRecord[];
  taskCounts?: EconomiaCampaignTaskCounts;
  retryableFailedTasksCount?: number;
  permanentFailedTasksCount?: number;
  backgroundWorkerActive?: boolean;
  batchSize?: number;
  currentBatch?: number;
  currentDataset?: string | null;
  lastCheckpointAt?: string | null;
  unpopulatedEligibleCount?: number;
  auditSummary?: {
    duplicateObservations: number;
    observationsByStatus: Record<string, number>;
    estimatedAdditionalStorageMbForCatalog: number | null;
  };
}

export interface EconomiaIngestionAuditPayload {
  generatedAt: string;
  campaignId: string | null;
  metadataCounts: {
    providersTotal: number;
    datasetsDiscovered: number;
    indicatorsDiscovered: number;
    countriesWithMetadata: number;
    territoriesCount: number;
    aggregatesCount: number;
  };
  observationCounts: {
    seriesPersisted: number;
    observationsPersisted: number;
    populatedIndicators: number;
    countriesWithObservations: number;
    duplicateObservations: number;
    historicalPeriodsCount: number;
    earliestPeriod: string | null;
    latestPeriod: string | null;
    byStatusFlag: Record<string, number>;
  };
  campaignCounters: {
    recordsReceived: number;
    recordsInserted: number;
    recordsUpdated: number;
    missingOrNull: number;
    recordsRejected: number;
    bytesAdded: number;
    reconcilesWithDb: boolean;
    note: string;
  } | null;
  rejectionsByCategory: {
    invalidCountryMapping: number;
    missingIndicatorMapping: number;
    invalidPeriod: number;
    invalidUnit: number;
    constraintFailure: number;
    otherValidationFailure: number;
  };
  byProvider: Array<{
    providerId: string;
    status: EconomiaProviderStatus;
    datasetsCount: number;
    indicatorsMetadataCount: number;
    indicatorsPopulatedCount: number;
    seriesCount: number;
    observationsCount: number;
    earliestPeriod: string | null;
    latestPeriod: string | null;
    observationFetchSupported: boolean;
  }>;
  storage: EconomiaCampaignStorageSnapshot & {
    estimatedAdditionalMbForUnpopulatedTop100: number | null;
  };
}
