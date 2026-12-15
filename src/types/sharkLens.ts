export type EvidenceClass =
  | 'CONFIRMED DISCLOSED TRANSACTION'
  | 'REPORTED HOLDING CHANGE'
  | 'AGGREGATE MARKET FLOW'
  | 'DERIVED INSTITUTIONAL SIGNAL';

export type AvailabilityStatus =
  | 'Available'
  | 'Delayed'
  | 'Incomplete'
  | 'Not Disclosed'
  | 'Not Applicable'
  | 'Unverified';

export type ChangeClassification =
  | 'NEW_POSITION'
  | 'INCREASED'
  | 'REDUCED'
  | 'REPORTED_EXIT'
  | 'UNCHANGED'
  | 'INCOMPLETE_DATA';

export type InvestorCategory =
  | 'Hedge Fund'
  | 'Institutional Manager'
  | 'Mutual Fund'
  | 'AMC Scheme'
  | 'FII / FPI'
  | 'DII'
  | 'Corporate Insider'
  | 'Substantial Shareholder';

export interface DisclosureMetadata {
  evidenceClass: EvidenceClass;
  availabilityStatus: AvailabilityStatus;
  reportingPeriod: string | null;
  filingDate: string | null;
  retrievedAt: string;
  sourceName: string;
  sourceUrl: string;
  isPeriodicFiling: boolean;
  lagNotice?: string | null;
  methodologyNote?: string | null;
}

export interface InstitutionalHoldingRow {
  cusip?: string | null;
  symbol: string;
  issuerName: string;
  sector: string | null;
  country: string;
  market: 'US' | 'India' | 'Global';
  shares: number | null;
  previousShares: number | null;
  sharesDelta: number | null;
  sharesDeltaPercent: number | null;
  marketValueUsd: number | null;
  weightPercent: number | null;
  putCall?: 'PUT' | 'CALL' | null;
  changeType: ChangeClassification;
  reportingPeriod: string;
  previousPeriod: string | null;
  filingDate: string;
  sourceUrl: string;
}

export interface InstitutionalMovementRecord {
  id: string;
  institutionId: string | null;
  institutionName: string;
  investorCategory: InvestorCategory;
  amcName?: string | null;
  schemeName?: string | null;
  symbol: string;
  companyName: string;
  market: 'India' | 'US' | 'Global';
  country: string;
  sector: string;
  changeType: ChangeClassification;
  signalLabel:
    | 'NEW POSITIONS'
    | 'INCREASED HOLDINGS'
    | 'REDUCED HOLDINGS'
    | 'REPORTED EXITS'
    | 'HIGH INSTITUTIONAL INTEREST'
    | 'HEAVY INSTITUTIONAL SELLING';
  sharesBefore: number | null;
  sharesAfter: number | null;
  sharesDelta: number | null;
  pctChange: number | null;
  valueDisplay: string | null;
  pctHeld: number | null;
  meta: DisclosureMetadata;
}

export interface CorporateInsiderTransaction {
  id: string;
  symbol: string;
  companyName: string;
  market: 'US' | 'India' | 'Global';
  insiderName: string;
  insiderRole: string;
  transactionType: 'BUY' | 'SELL' | 'AWARD_OR_TAX' | 'OTHER';
  shares: number | null;
  pricePerShare: number | null;
  totalValue: number | null;
  currency: string;
  transactionDate: string;
  filingDate: string | null;
  meta: DisclosureMetadata;
}

export interface FiiDiiFlowRow {
  category: 'FII / FPI' | 'DII';
  date: string;
  buyValueCr: number | null;
  sellValueCr: number | null;
  netValueCr: number | null;
  sourceName: string;
  sourceUrl: string;
}

export interface IndiaBulkBlockDeal {
  id: string;
  dealType: 'BULK' | 'BLOCK';
  exchange: 'NSE' | 'BSE';
  symbol: string;
  companyName: string;
  clientName: string;
  side: 'BUY' | 'SELL';
  quantity: number | null;
  tradePrice: number | null;
  date: string;
  meta: DisclosureMetadata;
}

export interface IndiaAmfiSummary {
  status: AvailabilityStatus;
  retrievedAt: string;
  sourceUrl: string;
  totalSchemesParsed: number;
  totalAmcCount: number;
  latestNavDate: string | null;
  topAmcs: Array<{
    amcName: string;
    schemeCount: number;
    sampleSchemes: Array<{ schemeCode: string; schemeName: string; nav: number; navDate: string }>;
  }>;
  coverageNote: string;
}

export interface InstitutionSummary {
  id: string;
  name: string;
  cik: string | null;
  country: string;
  investorCategory: InvestorCategory;
  latestFormType: string | null;
  latestReportPeriod: string | null;
  latestFilingDate: string | null;
  previousReportPeriod: string | null;
  officialTotalValueUsd: number | null;
  officialPositionsCount: number | null;
  bothPeriodsComplete: boolean;
  availabilityStatus: AvailabilityStatus;
  sourceName: string;
  sourceUrl: string;
  filingHistory: Array<{
    accessionNumber: string;
    form: string;
    filingDate: string;
    reportDate: string;
    url: string;
  }>;
  holdings: InstitutionalHoldingRow[];
  counts: {
    newPositions: number;
    increased: number;
    reduced: number;
    exited: number;
  };
  disclaimer: string;
}

export interface InstitutionalConsensusItem {
  symbol: string;
  companyName: string;
  market: 'US' | 'India' | 'Global';
  country: string;
  sector: string;
  direction: 'NET ACCUMULATION' | 'NET DISTRIBUTION' | 'MIXED';
  bullishInstitutionsCount: number;
  bearishInstitutionsCount: number;
  totalTrackedInstitutions: number;
  institutionsBuying: string[];
  institutionsSelling: string[];
  evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL';
  basisNote: string;
  latestReportPeriod: string | null;
}

export interface GlobalSourceCountrySpec {
  country: string;
  code: string;
  regulator: string;
  primaryFilings: string;
  reportingFrequency: string;
  typicalFilingLag: string;
  investorTypesCovered: string;
  availabilityStatus: AvailabilityStatus;
  limitations: string;
  officialLinks: Array<{ label: string; url: string }>;
}

export interface SharkLensOverviewResponse {
  retrievedAt: string;
  india: {
    fiiDiiStatus: AvailabilityStatus;
    fiiDiiRows: FiiDiiFlowRow[];
    fiiDiiNotice: string;
    fiiDiiSourceUrl: string;
    bulkBlockStatus: AvailabilityStatus;
    bulkBlockDeals: IndiaBulkBlockDeal[];
    bulkBlockNotice: string;
    amfi: IndiaAmfiSummary;
  };
  us: {
    secStatus: AvailabilityStatus;
    institutionsTracked: Array<Omit<InstitutionSummary, 'holdings'>>;
    recent13FMovements: InstitutionalMovementRecord[];
    recent13DGOrForm4: Array<{
      id: string;
      symbol: string;
      companyName: string;
      formType: string;
      filingDate: string;
      description: string;
      sourceUrl: string;
      evidenceClass: EvidenceClass;
    }>;
  };
  consensus: InstitutionalConsensusItem[];
  movements: InstitutionalMovementRecord[];
  globalSources: GlobalSourceCountrySpec[];
}

export interface StockInstitutionalActivityResponse {
  symbol: string;
  companyName: string;
  market: 'India' | 'global';
  country: string;
  currency: string;
  retrievedAt: string;
  summary: {
    institutionsPctHeld: number | null;
    insidersPctHeld: number | null;
    institutionsFloatPctHeld: number | null;
    institutionsCount: number | null;
    signalBadge: 'HIGH INSTITUTIONAL INTEREST' | 'HEAVY INSTITUTIONAL SELLING' | 'BALANCED / NEUTRAL' | 'INSUFFICIENT DATA';
    evidenceClass: EvidenceClass;
    availabilityStatus: AvailabilityStatus;
    note: string;
  };
  institutionalHolders: Array<{
    holderName: string;
    institutionId: string | null;
    category: InvestorCategory;
    shares: number | null;
    pctHeld: number | null;
    pctChange: number | null;
    value: number | null;
    reportDate: string | null;
    changeType: ChangeClassification;
    meta: DisclosureMetadata;
  }>;
  mutualFundHolders: Array<{
    fundName: string;
    shares: number | null;
    pctHeld: number | null;
    pctChange: number | null;
    value: number | null;
    reportDate: string | null;
    changeType: ChangeClassification;
    meta: DisclosureMetadata;
  }>;
  secTrackedFilerChanges: InstitutionalMovementRecord[];
  significantFilings: Array<{
    form: string;
    filingDate: string;
    reportDate: string | null;
    description: string;
    sourceUrl: string;
    meta: DisclosureMetadata;
  }>;
  insiderTransactions: CorporateInsiderTransaction[];
  bulkBlockNotice: {
    status: AvailabilityStatus;
    note: string;
    sourceUrl: string;
  } | null;
}
