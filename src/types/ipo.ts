/**
 * Core domain types for NorthMan Analytics — IPO Intelligence Centre.
 * Policy invariants:
 * - Zero GMP / Kostak / subject-to-sauda / grey-market fields anywhere in this schema.
 * - Every material fact supports explicit provenance, page references, and verification status.
 * - Distinguishes Issuer, IPO Issue, Regulatory Filing, Document, and Research Profile.
 */

export type IpoMarketSegment = 'mainboard' | 'sme';

export type IpoStatus =
  | 'draft_filed'
  | 'sebi_observations_received'
  | 'rhp_filed'
  | 'announced'
  | 'dates_awaited'
  | 'upcoming'
  | 'open'
  | 'closed'
  | 'allotment_pending'
  | 'allotted'
  | 'listed'
  | 'withdrawn'
  | 'deferred';

export type IpoResearchCompleteness =
  | 'metadata_only'
  | 'documents_available'
  | 'partially_enriched'
  | 'financials_verified'
  | 'research_complete'
  | 'manual_review_required'
  | 'source_unavailable';

export type IpoDataStatus =
  | 'verified'
  | 'awaiting_verification'
  | 'stale'
  | 'unavailable'
  | 'not_applicable'
  | 'source_permission_pending';

export type IpoBasis = 'consolidated' | 'standalone' | 'not_applicable';

export type IpoAuditStatus =
  | 'audited'
  | 'restated_audited'
  | 'reviewed'
  | 'unaudited'
  | 'not_disclosed';

export interface IpoProvenance {
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  publicationDate: string | null;
  documentVersion: string | null;
  pageAndSection: string | null;
  reportingPeriod: string | null;
  basis: IpoBasis;
  auditStatus: IpoAuditStatus;
  unit: string | null;
  currency: string;
  verificationStatus: IpoDataStatus;
  lastValidatedAt: string | null;
}

export interface IpoSourceRegistryItem {
  id: string;
  organization: string;
  sourceName: string;
  officialUrl: string;
  dataCategories: string[];
  accessMethod: 'rss' | 'manual_document' | 'link_only' | 'existing_rss';
  hasOfficialApiOrExport: boolean;
  termsReference: string;
  automatedAccessPermitted: boolean;
  redistributionPermitted: boolean;
  requiredAttribution: string;
  refreshFrequency: string;
  lastSuccessfulCheck: string | null;
  lastError: string | null;
  healthStatus: 'healthy' | 'stale' | 'error' | 'link_only' | 'permission_pending';
  fallbackBehaviour: string;
}

export interface IpoIssuer {
  id: string;
  slug: string;
  legalName: string;
  displayName: string;
  country: string;
  cin: string | null;
  isin?: string | null;
  sector: string;
  industry: string;
  headquarters: string | null;
  foundedYear: number | null;
  websiteUrl: string | null;
  shortSummary: string;
  businessModel: {
    whatItDoes: string | null;
    revenueModel: string | null;
    customerGroups: string | null;
    geography: string | null;
    keySegments: string[];
    operationalScale: string | null;
    subsidiaries: string | null;
    distributionModel: string | null;
    industryPosition: string | null;
    issuerClaimDisclosure: string;
  };
  provenance: IpoProvenance;
}

export interface IpoIssue {
  id: string;
  issuerId: string;
  slug: string;
  displayName: string;
  country: string;
  currency: string;
  marketSegment: IpoMarketSegment;
  issueType: string;
  status: IpoStatus;
  priceBandLow: number | null;
  priceBandHigh: number | null;
  issuePrice: number | null;
  faceValue: number | null;
  lotSize: number | null;
  minApplicationAmount: number | null;
  totalIssueSizeCr: number | null;
  freshIssueCr: number | null;
  ofsCr: number | null;
  postIssueSharesCr: number | null;
  openDate: string | null;
  closeDate: string | null;
  allotmentDate: string | null;
  allotmentDateConfirmed: boolean;
  refundDematDate: string | null;
  refundDematDateConfirmed: boolean;
  listingDate: string | null;
  listingDateConfirmed: boolean;
  exchanges: string[];
  nseSymbol: string | null;
  bseScripCode: string | null;
  leadManagers: string[];
  registrarName: string | null;
  registrarUrl: string | null;
  fiscalYearLabel: string | null;
  dataStatus: IpoDataStatus;
  provenance: IpoProvenance;
  cin?: string | null;
  isin?: string | null;
  completeness?: IpoResearchCompleteness;
  ambiguousMatchFlag?: boolean;
  issueSizeNote?: string | null;
}

export interface IpoFiling {
  id: string;
  issueId: string;
  issuerId: string;
  stage: 'drhp' | 'sebi_observations' | 'rhp' | 'prospectus' | 'addendum' | 'corrigendum' | 'other';
  filingType: string;
  filingDate: string | null;
  title: string;
  sebiHtmlUrl: string;
  pdfUrl: string | null;
  documentVersion: string | null;
  isFinalAuthoritative: boolean;
  dedupMethod: string;
  dedupConfidence: 'high' | 'medium' | 'review_required';
  ambiguousMatchFlag: boolean;
  notes: string | null;
}

export interface IpoBusinessSegment {
  id: string;
  issueId: string;
  segmentName: string;
  description: string | null;
  pageRef: string | null;
  sourceDocId: string | null;
}

export interface IpoTimelineEvent {
  id: string;
  issueId: string;
  eventType:
    | 'drhp_filed'
    | 'sebi_observations'
    | 'rhp_filed'
    | 'issue_open'
    | 'issue_close'
    | 'allotment'
    | 'refund_demat'
    | 'listing'
    | 'update';
  label: string;
  eventDate: string | null;
  isConfirmed: boolean;
  note: string | null;
  sourceUrl: string | null;
}

export interface IpoDocument {
  id: string;
  issueId: string;
  docType: 'DRHP' | 'RHP' | 'Final Prospectus' | 'Anchor Allocation' | 'Addendum' | 'Exchange Notice';
  title: string;
  version: string;
  filingDate: string | null;
  officialUrl: string;
  verificationStatus: IpoDataStatus;
  note: string | null;
  pdfUrl?: string | null;
  pageCount?: number | null;
  fileSizeBytes?: number | null;
  sha256?: string | null;
  extractionStatus?: 'pending' | 'extracted' | 'scanned_or_unreadable' | 'failed' | 'not_attempted';
  isPrimaryAuthoritative?: boolean;
}

export interface IpoFinancialPeriod {
  id: string;
  issueId: string;
  periodLabel: string;
  periodEndDate: string | null;
  isInterim: boolean;
  basis: IpoBasis;
  auditStatus: IpoAuditStatus;
  unit: 'INR Cr';
  originalUnit?: string | null;
  sourcePageRef?: string | null;
  sourceDocId?: string | null;
  revenueFromOperations: number | null;
  otherIncome: number | null;
  totalIncome: number | null;
  ebitda: number | null;
  ebitdaBasisNote: string | null;
  ebit: number | null;
  pbt: number | null;
  pat: number | null;
  epsBasic: number | null;
  epsDiluted: number | null;
  totalAssets: number | null;
  totalEquity: number | null;
  totalBorrowings: number | null;
  cashAndEquivalents: number | null;
  capitalEmployed: number | null;
  cfo: number | null;
  cfi: number | null;
  cff: number | null;
  capex: number | null;
  freeCashFlow?: number | null;
  freeCashFlowFormula?: string | null;
  netDebt?: number | null;
  debtToEquity?: number | null;
  roePct?: number | null;
  rocePct?: number | null;
  ebitdaMarginPct?: number | null;
  patMarginPct?: number | null;
  exceptionalItemNote: string | null;
  provenance: IpoProvenance;
}

export interface IpoFinancialMetric {
  id: string;
  issueId: string;
  periodId: string;
  periodLabel: string;
  basis: IpoBasis;
  auditStatus: IpoAuditStatus;
  metricKey: string;
  metricLabel: string;
  originalValue: number | null;
  originalUnit: string | null;
  normalizedValueCr: number | null;
  displayUnit: string;
  pageRef: string | null;
  sourceDocId: string | null;
}

export interface IpoValuationMetric {
  id: string;
  issueId: string;
  metricKey: string;
  label: string;
  value: number | null;
  unit: string;
  formula: string;
  inputsJson: string;
  periodLabel: string | null;
  pageRefs: string | null;
  status: 'computed' | 'not_meaningful' | 'unavailable';
  note: string;
}

export interface IpoUseOfProceedsItem {
  id: string;
  issueId: string;
  category:
    | 'debt_repayment'
    | 'capex'
    | 'working_capital'
    | 'expansion'
    | 'acquisitions'
    | 'general_corporate'
    | 'other'
    | 'ofs_note';
  label: string;
  amountCr: number | null;
  shareOfFreshIssuePct: number | null;
  pageRef: string | null;
  sourceNote: string | null;
}

export interface IpoRiskFactor {
  id: string;
  issueId: string;
  category: string;
  title: string;
  plainEnglishExplanation: string;
  whyItMatters: string;
  pageAndSection: string | null;
  documentVersion: string | null;
  sourceUrl: string | null;
}

export interface IpoPromoterEntry {
  id: string;
  issueId: string;
  name: string;
  role: string;
  preIssueHoldingPct: number | null;
  postIssueHoldingPct: number | null;
  isSellingShareholder: boolean;
  lockInNote: string | null;
  sourceNote: string | null;
}

export interface IpoOtherDisclosure {
  id: string;
  issueId: string;
  category:
    | 'litigation'
    | 'contingent_liabilities'
    | 'related_party'
    | 'credit_rating'
    | 'capital_structure'
    | 'dividend_history'
    | 'material_contracts'
    | 'indebtedness'
    | 'lock_in'
    | 'auditor_qualification'
    | 'industry_specific';
  title: string;
  summary: string;
  amountCr: number | null;
  pageRef: string | null;
  documentVersion: string | null;
  sourceUrl: string | null;
}

export interface IpoResearchProfile {
  issueId: string;
  completeness: IpoResearchCompleteness;
  completenessReason: string;
  cin: string | null;
  isin: string | null;
  exchangeIdentifier: string | null;
  primaryDocType: string | null;
  primaryDocVersion: string | null;
  sebiHtmlUrl: string | null;
  pdfUrlResolved: string | null;
  pdfPageCount: number | null;
  pdfBytes: number | null;
  pdfSha256: string | null;
  scannedOrUnreadable: boolean;
  extractionStatus: 'not_attempted' | 'extracted' | 'partial' | 'manual_review_required' | 'failed' | 'source_unavailable';
  extractionNotes: string[];
  conflictNotes: string[];
  verifiedFinancialPeriodsCount: number;
  riskFactorsCount: number;
  objectsCount: number;
  promotersCount: number;
  otherDisclosuresCount: number;
  businessModelPopulated: boolean;
  lastExtractedAt: string | null;
  updatedAt: string;
}

export interface IpoExtractionJob {
  id: number;
  issueId: string;
  filingId: string | null;
  sourceUrl: string;
  pdfUrl: string | null;
  status: 'queued' | 'running' | 'completed' | 'partial' | 'manual_review_required' | 'failed' | 'skipped';
  attempts: number;
  pagesParsed: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface IpoDataProvenanceRecord {
  id: string;
  issueId: string;
  entityType: string;
  fieldOrSection: string;
  sourceName: string;
  sourceUrl: string;
  documentVersion: string | null;
  pageRef: string | null;
  reportingPeriod: string | null;
  originalUnit: string | null;
  normalizedUnit: string | null;
  verificationStatus: IpoDataStatus;
  retrievedAt: string;
}

export interface IpoSubscriptionSnapshot {
  id: string;
  issueId: string;
  asOfTimestamp: string | null;
  isFinal: boolean;
  qibTimes: number | null;
  niiTimes: number | null;
  riiTimes: number | null;
  employeeTimes: number | null;
  shareholderTimes: number | null;
  totalTimes: number | null;
  status: IpoDataStatus;
  sourceName: string;
  sourceUrl: string;
  note: string | null;
}

export interface IpoAnchorAllocation {
  id: string;
  issueId: string;
  investorName: string;
  investorCategory: string | null;
  sharesAllocated: number | null;
  amountCr: number | null;
  allocationPrice: number | null;
  allocationDate: string | null;
  documentUrl: string | null;
}

export interface IpoAllotmentInfo {
  issueId: string;
  expectedDate: string | null;
  isConfirmed: boolean;
  registrarName: string | null;
  registrarUrl: string | null;
  nseVerificationUrl: string;
  bseVerificationUrl: string;
  instructions: string;
}

export interface IpoListingPerformance {
  issueId: string;
  issuePrice: number | null;
  listingDate: string | null;
  listingExchange: string | null;
  listingOpenPrice: number | null;
  listingDayClosePrice: number | null;
  referenceCurrentPrice: number | null;
  referencePriceDate: string | null;
  referencePriceStatus: IpoDataStatus;
  sourceName: string;
  sourceUrl: string;
  note: string | null;
}

export interface IpoPeerEntry {
  id: string;
  issueId: string;
  peerName: string;
  selectionBasis: 'issuer_named' | 'northman_selected';
  businessSimilarity: string;
  reportingPeriod: string | null;
  revenueCr: number | null;
  patCr: number | null;
  patMarginPct: number | null;
  eps: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  evEbitda: number | null;
  sourceName: string;
  sourceUrl: string;
}

export interface IpoAnnouncementItem {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string | null;
  category: 'SEBI Regulatory' | 'IPO Filing / News' | 'Listing Update';
  dataStatus: IpoDataStatus;
  retrievedAt: string;
}

export interface IpoSyncLog {
  id: number;
  sourceId: string;
  startedAt: string;
  finishedAt: string;
  status: 'ok' | 'stale_fallback' | 'error' | 'skipped_restricted';
  itemsIngested: number;
  message: string;
}

export interface IpoYearCoverageEntry {
  year: number;
  total: number;
  mainboard: number;
  sme: number;
  prospectusCount: number;
  rhpCount: number;
  drhpCount: number;
  enrichedCount?: number;
  financialsVerifiedCount?: number;
}

export interface IpoEnrichmentProgress {
  totalFilingRecords: number;
  totalUniqueIssues: number;
  totalUniqueIssuers: number;
  totalDocumentsLocated: number;
  totalDocumentsDownloaded: number;
  totalDocumentsParsed: number;
  totalFinancialPeriodsStored: number;
  totalRiskFactorsStored: number;
  totalIssueObjectsStored: number;
  totalPromotersStored: number;
  totalOtherDisclosuresStored: number;
  byCompleteness: Record<IpoResearchCompleteness, number>;
  failedExtractionCount: number;
  manualReviewCount: number;
  ambiguousMatchesCount: number;
  financialYearsCovered: string[];
  lastExtractionAt: string | null;
}

export interface IpoListSummary {
  issue: IpoIssue;
  issuerSummary: string;
  industry: string;
  sector: string;
  listingGainOpenPct: number | null;
  firstDayCloseReturnPct: number | null;
  listingOpenPrice: number | null;
  listingDayClosePrice: number | null;
  hasFinancials: boolean;
  financialPeriodsCount: number;
  riskCount: number;
  documentCount: number;
  filingCount: number;
  completeness: IpoResearchCompleteness;
  hasBusinessOverview: boolean;
  hasValuation: boolean;
  hasProceeds: boolean;
  filingStage: 'drhp' | 'rhp' | 'prospectus' | null;
  latestFilingDate: string | null;
  latestFilingUrl: string | null;
}

export interface IpoBriefPayload {
  mode: 'deterministic_grounded';
  generatedAt: string;
  disclaimer: string;
  whatCompanyDoes: string;
  howItMakesMoney: string;
  financialTrendObservations: string[];
  valuationSummary: string[];
  purposeOfIpo: string[];
  disclosedRisks: string[];
  questionsToInvestigate: string[];
  sourcesReferenced: Array<{ label: string; url: string }>;
}

export interface IpoDetailResponse {
  issuer: IpoIssuer;
  issue: IpoIssue;
  filings: IpoFiling[];
  businessSegments: IpoBusinessSegment[];
  timeline: IpoTimelineEvent[];
  documents: IpoDocument[];
  financialPeriods: IpoFinancialPeriod[];
  financialMetrics: IpoFinancialMetric[];
  valuationMetrics: IpoValuationMetric[];
  useOfProceeds: IpoUseOfProceedsItem[];
  riskFactors: IpoRiskFactor[];
  promoters: IpoPromoterEntry[];
  otherDisclosures: IpoOtherDisclosure[];
  subscriptions: IpoSubscriptionSnapshot[];
  anchorAllocations: IpoAnchorAllocation[];
  allotmentInfo: IpoAllotmentInfo;
  listingPerformance: IpoListingPerformance | null;
  peers: IpoPeerEntry[];
  researchProfile: IpoResearchProfile | null;
  provenanceRecords: IpoDataProvenanceRecord[];
  computed: {
    postIssueMarketCapCr: number | null;
    latestPeriodLabel: string | null;
    latestEps: number | null;
    latestNavPerShare: number | null;
    peRatio: { value: number | null; note: string };
    pbRatio: { value: number | null; note: string };
    evCr: { value: number | null; note: string };
    evEbitda: { value: number | null; note: string };
    roePct: { value: number | null; note: string };
    rocePct: { value: number | null; note: string };
    listingGainOpenPct: number | null;
    firstDayCloseReturnPct: number | null;
    sinceListingReturnPct: number | null;
    freshVsOfs: {
      totalIssueCr: number | null;
      freshIssueCr: number | null;
      ofsCr: number | null;
      freshPct: number | null;
      ofsPct: number | null;
      reconciled: boolean;
      differenceCr: number | null;
      note: string;
    };
    proceedsReconciliation: {
      allocatedTotalCr: number | null;
      freshIssueCr: number | null;
      reconciled: boolean | null;
      differenceCr: number | null;
      note: string;
    };
  };
  brief: IpoBriefPayload;
}

export interface IpoOverviewResponse {
  summary: {
    totalTrackedRecords: number;
    mainboardCount: number;
    smeCount: number;
    openCount: number;
    upcomingCount: number;
    confirmedUpcomingCount: number;
    rhpFiledCount: number;
    draftPipelineCount: number;
    closedCount: number;
    listedCount: number;
    withdrawnCount: number;
    enrichedCount: number;
    financialsVerifiedCount: number;
    sampleCoverageNote: string;
  };
  enrichmentProgress: IpoEnrichmentProgress;
  openIssues: IpoListSummary[];
  upcomingIssues: IpoListSummary[];
  rhpFiledIssues: IpoListSummary[];
  draftPipelineIssues: IpoListSummary[];
  closedIssues: IpoListSummary[];
  listedIssues: IpoListSummary[];
  announcements: IpoAnnouncementItem[];
  announcementsFreshness: {
    status: IpoDataStatus;
    lastUpdated: string | null;
    sebiRssStatus: string;
    newsRssStatus: string;
  };
  sourceHealth: IpoSourceRegistryItem[];
  historicalSnapshot: {
    sampleSize: number;
    listedWithPriceData: number;
    positiveListingOpenCount: number;
    negativeListingOpenCount: number;
    flatListingOpenCount: number;
    totalCapitalRaisedCr: number;
    avgIssueSizeCr: number | null;
    coveragePeriod: string;
    methodologyNote: string;
  };
  yearWiseCoverage: IpoYearCoverageEntry[];
  archiveMetadata: {
    sourceName: string;
    lastIngestedAt: string | null;
    rawRowsFetched: number;
    deduplicatedSebiRecords: number;
    deepCaseStudyCount: number;
    smeCoverageNote: string;
  };
}
