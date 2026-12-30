export type AssetClassId = 'equity' | 'mutual_fund' | 'etf' | 'debt';

export type ProvenanceStatus =
  | 'LIVE'
  | 'DELAYED'
  | 'HISTORICAL'
  | 'DISCLOSED'
  | 'CALCULATED'
  | 'ESTIMATED'
  | 'UNAVAILABLE';

export type ProvenanceFrequency =
  | 'Real-time'
  | 'Delayed Intraday'
  | 'Daily'
  | 'Weekly'
  | 'Monthly'
  | 'Quarterly'
  | 'Event-driven'
  | 'On-demand';

export interface ProvenanceMeta {
  sourceName: string;
  sourceUrl?: string;
  observationDate: string | null;
  publicationDate?: string | null;
  retrievedAt: string;
  frequency: ProvenanceFrequency;
  status: ProvenanceStatus;
  methodology?: string;
  unit?: string;
  note?: string;
}

export interface NavPoint {
  date: string; // ISO YYYY-MM-DD ascending
  value: number;
}

export type RiskRayBand = 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Incomplete Data';

export interface RiskRayFactorAssessment {
  id: string;
  name: string;
  category: string;
  weight: number;
  score: number | null; // 0 (lowest risk) to 100 (highest risk), null when unavailable
  valueDisplay: string;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  explanation: string;
  source: string;
  asOfDate: string | null;
}

export interface MultiAssetRiskRayAssessment {
  assetClass: 'mutual_fund' | 'etf' | 'corporate_bond' | 'gsec_tbill';
  modelName: string;
  modelVersion: string;
  overallScore: number | null;
  riskBand: RiskRayBand;
  dataCompletenessPct: number;
  status: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
  summary: string;
  factors: RiskRayFactorAssessment[];
  methodologyNote: string;
  calculatedAt: string;
}

export interface MultiAssetSharkLensItem {
  id: string;
  title: string;
  actorOrSource: string;
  evidenceClass:
    | 'CONFIRMED DISCLOSED TRANSACTION'
    | 'REPORTED HOLDING CHANGE'
    | 'AGGREGATE MARKET FLOW'
    | 'DERIVED INSTITUTIONAL SIGNAL';
  direction: 'INFLOW / ACCUMULATION' | 'OUTFLOW / REDUCTION' | 'DISCLOSED POSITION' | 'NEUTRAL';
  metricValue: string;
  reportDate: string | null;
  filingLag: string;
  sourceName: string;
  sourceUrl?: string;
  summary: string;
}

export interface MultiAssetSharkLensPanel {
  assetClass: AssetClassId;
  instrumentLabel: string;
  retrievedAt: string;
  availabilityNote: string;
  items: MultiAssetSharkLensItem[];
}

// ============================================================================
// MUTUAL FUNDS
// ============================================================================
export type MutualFundPlan = 'Direct' | 'Regular' | 'Other';
export type MutualFundOption = 'Growth' | 'IDCW' | 'Bonus' | 'Other';

export interface MutualFundSummary {
  schemeCode: string;
  schemeName: string;
  amcName: string;
  schemeType: string; // e.g. Open Ended Schemes
  sebiCategory: string; // e.g. Equity Scheme - Flexi Cap Fund
  broadCategory: 'Equity' | 'Debt' | 'Hybrid' | 'Solution Oriented' | 'Index / FoF' | 'Other';
  plan: MutualFundPlan;
  option: MutualFundOption;
  isinGrowth: string | null;
  isinReinvestment: string | null;
  nav: number | null;
  navDate: string | null;
  navProvenance: ProvenanceMeta;
  isEtf?: boolean;
  return1YPct?: number | null;
  return3YPct?: number | null;
}

export type TopPerformerBucketId = 'best_equity_3y' | 'top_elss' | 'top_debt' | 'lowest_volatility';

export interface MutualFundTopPerformer {
  bucketId: TopPerformerBucketId;
  bucketLabel: string;
  schemeCode: string;
  schemeName: string;
  amcName: string;
  broadCategory: MutualFundSummary['broadCategory'];
  plan: MutualFundPlan;
  option: MutualFundOption;
  return3YPct: number | null;
  return1YPct: number | null;
  volatilityPct: number | null;
  sparkline: number[];
}

export interface MutualFundHoldingEntry {
  instrumentName: string;
  isin?: string | null;
  symbol?: string | null;
  assetType: 'Equity' | 'Debt / Sovereign' | 'Cash & TREPS' | 'Other';
  sectorOrRating: string;
  weightPct: number;
}

export interface MutualFundPeriodReturn {
  label: string;
  days: number;
  type: 'Absolute' | 'CAGR';
  fundReturnPct: number | null;
  benchmarkReturnPct: number | null;
  excessReturnPct: number | null;
  status: ProvenanceStatus;
  note?: string;
}

export interface MutualFundRollingStat {
  horizonLabel: '1Y Rolling' | '3Y Rolling' | '5Y Rolling';
  observations: number;
  meanPct: number | null;
  medianPct: number | null;
  minPct: number | null;
  maxPct: number | null;
  pctPositive: number | null;
  pctBeatBenchmark: number | null;
}

export interface MutualFundRiskMetrics {
  volatilityPct: number | null;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  maxDrawdownPct: number | null;
  maxDrawdownPeakDate: string | null;
  maxDrawdownTroughDate: string | null;
  recoveryDays: number | null;
  beta: number | null;
  alphaPct: number | null;
  rSquared: number | null;
  informationRatio: number | null;
  trackingErrorPct: number | null;
  upsideCapturePct: number | null;
  downsideCapturePct: number | null;
  riskFreeRateUsedPct: number;
  observationCount: number;
  windowLabel: string;
}

export interface DirectRegularCounterpart {
  directSchemeCode: string;
  directSchemeName: string;
  regularSchemeCode: string;
  regularSchemeName: string;
  horizonYearsUsed: number;
  directCagrPct: number;
  regularCagrPct: number;
  annualGapPct: number;
  estimated10YSipImpactInr: number;
  overlapStartDate: string;
  overlapEndDate: string;
}

export interface MutualFundDetailResponse {
  scheme: MutualFundSummary;
  benchmark: {
    symbol: string;
    name: string;
    provenance: ProvenanceMeta;
    isUnavailable?: boolean;
    unavailableNote?: string;
  };
  directRegularCounterpart?: DirectRegularCounterpart | null;
  navSeries: NavPoint[];
  benchmarkSeries: NavPoint[];
  periodicReturns: MutualFundPeriodReturn[];
  calendarYearReturns: Array<{
    year: number;
    fundReturnPct: number | null;
    benchmarkReturnPct: number | null;
  }>;
  rollingReturns: MutualFundRollingStat[];
  riskMetrics: MutualFundRiskMetrics;
  schemeDetails: {
    expenseRatioPct: number | null;
    expenseRatioStatus: ProvenanceStatus;
    aumCr: number | null;
    aumStatus: ProvenanceStatus;
    exitLoad: string | null;
    fundManager: string | null;
    disclosedAsOf: string | null;
    sourceNote: string;
  };
  portfolioDisclosure: {
    status: ProvenanceStatus;
    asOfDate: string | null;
    sourceName: string;
    equityPct: number | null;
    debtPct: number | null;
    cashPct: number | null;
    topHoldings: MutualFundHoldingEntry[];
    sectorWeights: Array<{ sector: string; weightPct: number }>;
    marketCapWeights: Array<{ bucket: 'Large Cap' | 'Mid Cap' | 'Small Cap' | 'Debt/Cash'; weightPct: number }>;
    creditWeights: Array<{ rating: string; weightPct: number }>;
    unavailableReason?: string;
  };
  categoryPeers: Array<{
    schemeCode: string;
    schemeName: string;
    amcName: string;
    plan: MutualFundPlan;
    option: MutualFundOption;
    nav: number | null;
    navDate: string | null;
  }>;
  riskRay: MultiAssetRiskRayAssessment;
  sharkLens: MultiAssetSharkLensPanel;
}

export interface MutualFundComparisonResponse {
  schemes: MutualFundDetailResponse[];
  categoryMismatchWarning: string | null;
  planMismatchWarning: string | null;
  correlationMatrix: Array<{
    schemeA: string;
    schemeB: string;
    correlation: number | null;
  }>;
  overlapAnalysis: Array<{
    schemeA: string;
    schemeB: string;
    overlapPct: number | null;
    note: string;
  }>;
}

// ============================================================================
// ETFs
// ============================================================================
export type EtfAssetCategory =
  | 'Broad Equity'
  | 'Sectoral / Thematic'
  | 'Debt / Liquid / Gilt'
  | 'Commodity (Gold / Silver)'
  | 'International';

export interface EtfSummary {
  symbol: string;
  exchangeSymbol: string;
  yahooTicker: string;
  isin: string;
  name: string;
  amcName: string;
  category: EtfAssetCategory;
  underlyingBenchmark: string;
  benchmarkYahooTicker: string;
  amfiSchemeCode: string | null;
  marketPrice: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  previousClose: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  week52High: number | null;
  week52Low: number | null;
  volume: number | null;
  avgVolume3M: number | null;
  officialNav: number | null;
  officialNavDate: string | null;
  iNav: number | null;
  iNavStatus: ProvenanceStatus;
  premiumDiscountPct: number | null;
  trackingDifference1YPct: number | null;
  trackingError1YPct: number | null;
  priceProvenance: ProvenanceMeta;
  navProvenance: ProvenanceMeta;
}

export interface EtfDetailResponse {
  etf: EtfSummary;
  priceSeries: NavPoint[];
  navSeries: NavPoint[];
  benchmarkSeries: NavPoint[];
  premiumDiscountSeries: Array<{
    date: string;
    marketPrice: number;
    nav: number;
    premiumDiscountPct: number;
  }>;
  periodicReturns: MutualFundPeriodReturn[];
  riskMetrics: MutualFundRiskMetrics;
  trackingMetrics: {
    trackingDifference1YPct: number | null;
    trackingDifference3YPct: number | null;
    trackingError1YPct: number | null;
    avgAbsPremiumDiscountPct: number | null;
    latestPremiumDiscountPct: number | null;
    avgDailyTurnoverInr: number | null;
    observations: number;
  };
  holdings: {
    status: ProvenanceStatus;
    asOfDate: string | null;
    sourceName: string;
    items: MutualFundHoldingEntry[];
    sectorWeights: Array<{ sector: string; weightPct: number }>;
    unavailableReason?: string;
  };
  riskRay: MultiAssetRiskRayAssessment;
  sharkLens: MultiAssetSharkLensPanel;
}

// ============================================================================
// DEBT SECURITIES (ISIN-KEYED)
// ============================================================================
export type DebtCategory =
  | 'G-Sec'
  | 'SDL'
  | 'T-Bill'
  | 'Corporate Bond / NCD'
  | 'Tax-Free Bond'
  | 'Sovereign Gold Bond'
  | 'CP / CD';

export type DayCountConvention = 'ACT/ACT' | 'ACT/365' | '30/360';
export type CouponFrequency = 0 | 1 | 2 | 4 | 12;

export interface DebtCashFlow {
  date: string;
  label: string;
  couponAmount: number;
  principalAmount: number;
  totalCashFlow: number;
  yearFraction: number;
}

export interface DebtYieldShockScenario {
  shockBps: number;
  label: string;
  newYieldPct: number;
  estimatedDirtyPrice: number;
  estimatedCleanPrice: number;
  priceChangeAbs: number;
  priceChangePct: number;
  status: 'ESTIMATED';
}

export interface DebtValuationMetrics {
  settlementDate: string;
  faceValue: number;
  cleanPrice: number | null;
  accruedInterest: number | null;
  dirtyPrice: number | null;
  ytmPct: number | null;
  currentYieldPct: number | null;
  ytcPct: number | null;
  ytpPct: number | null;
  macaulayDurationYears: number | null;
  modifiedDurationYears: number | null;
  dv01Per100: number | null;
  convexity: number | null;
  benchmarkTenorYieldPct: number | null;
  creditSpreadBps: number | null;
  dayCountConvention: DayCountConvention;
  priceProvenanceStatus: ProvenanceStatus;
  valuationMethodNote: string;
}

export interface DebtSecuritySummary {
  isin: string;
  exchangeSymbol: string;
  name: string;
  issuerName: string;
  issuerEquitySymbol: string | null;
  category: DebtCategory;
  seniority: string; // Sovereign / Senior Secured / Unsecured / Subordinate / Zero-Coupon
  securityType: string;
  couponRatePct: number | null;
  couponFrequency: CouponFrequency;
  faceValue: number;
  issueDate: string | null;
  maturityDate: string | null;
  remainingYears: number | null;
  callablePuttable: string;
  creditRating: string | null;
  ratingAgency: string | null;
  ratingAsOfDate: string | null;
  taxStatus: 'Taxable' | 'Tax-Free Coupon' | 'Zero-Coupon Discount';
  exchangeListing: string;
  marketPriceClean: number | null;
  indicativeYtmPct: number | null;
  creditSpreadBps: number | null;
  priceStatus: ProvenanceStatus;
  provenance: ProvenanceMeta;
}

export interface DebtIssuerCreditSnapshot {
  issuerName: string;
  linkedEquitySymbol: string | null;
  linkedEquityMarket: 'india' | 'us' | null;
  status: ProvenanceStatus;
  asOfDate: string | null;
  sourceName: string;
  debtToEquity: number | null;
  interestCoverage: number | null;
  roePct: number | null;
  marketCapCr: number | null;
  revenueCr: number | null;
  operatingMarginPct: number | null;
  note: string;
}

export interface DebtSecurityDetailResponse {
  security: DebtSecuritySummary;
  valuation: DebtValuationMetrics;
  cashFlows: DebtCashFlow[];
  scenarios: DebtYieldShockScenario[];
  issuerCredit: DebtIssuerCreditSnapshot;
  comparableBonds: DebtSecuritySummary[];
  riskRay: MultiAssetRiskRayAssessment;
  sharkLens: MultiAssetSharkLensPanel;
}

// ============================================================================
// FIXED INCOME ANALYTICS & RESEARCH PORTFOLIO
// ============================================================================
export interface YieldCurvePoint {
  tenorLabel: string;
  tenorYears: number;
  yieldPct: number | null;
  previousDayYieldPct: number | null;
  oneMonthAgoYieldPct: number | null;
  oneYearAgoYieldPct: number | null;
  isInterpolated: boolean;
  sourceName: string;
  observationDate: string | null;
  status: ProvenanceStatus;
}

export interface MacroRateIndicator {
  id: string;
  name: string;
  valuePct: number | null;
  unit: string;
  sourceName: string;
  sourceUrl: string;
  observationDate: string | null;
  frequency: ProvenanceFrequency;
  status: ProvenanceStatus;
  note: string;
}

export interface FixedIncomeAnalyticsResponse {
  retrievedAt: string;
  indiaCurve: {
    title: string;
    benchmarkDate: string | null;
    sourceName: string;
    points: YieldCurvePoint[];
    spread10YMinus2YBps: number | null;
    spread10YMinus3MBps: number | null;
    curveShape: 'Normal (Upward)' | 'Flat' | 'Inverted' | 'Unavailable';
    coverageNote: string;
  };
  usTreasuryCurve: {
    title: string;
    benchmarkDate: string | null;
    sourceName: string;
    sourceUrl: string;
    points: YieldCurvePoint[];
    spread10YMinus2YBps: number | null;
    spread10YMinus3MBps: number | null;
    curveShape: 'Normal (Upward)' | 'Flat' | 'Inverted' | 'Unavailable';
  };
  macroIndicators: MacroRateIndicator[];
  debtMarketHighlights: {
    totalIsinsIndexed: number;
    gsecCount: number;
    sdlCount: number;
    tbillCount: number;
    corporateBondCount: number;
    sgbCount: number;
  };
  sharkLens: MultiAssetSharkLensPanel;
}

export interface FixedIncomeResearchHoldingInput {
  id: string;
  isin: string;
  name: string;
  issuerName: string;
  category: DebtCategory;
  creditRating: string;
  quantityUnits: number;
  faceValue: number;
  couponRatePct: number;
  couponFrequency: CouponFrequency;
  maturityDate: string; // YYYY-MM-DD
  cleanPricePer100: number;
  ytmPct: number;
}

export interface FixedIncomePortfolioAnalyticsResult {
  holdingsCount: number;
  totalFaceValue: number;
  totalMarketValue: number;
  weightedAvgYtmPct: number | null;
  weightedAvgCouponPct: number | null;
  weightedAvgMaturityYears: number | null;
  portfolioModifiedDuration: number | null;
  portfolioConvexity: number | null;
  portfolioDv01: number | null;
  maturityLadder: Array<{ bucket: string; marketValue: number; weightPct: number }>;
  ratingBreakdown: Array<{ rating: string; marketValue: number; weightPct: number }>;
  issuerConcentration: Array<{ issuerName: string; marketValue: number; weightPct: number }>;
  scheduledCashFlows: Array<{ quarter: string; couponAmount: number; principalAmount: number; totalAmount: number }>;
  stressScenarios: Array<{ shockBps: number; label: string; estimatedValueChange: number; estimatedReturnPct: number }>;
  evaluatedHoldings: Array<
    FixedIncomeResearchHoldingInput & {
      marketValue: number;
      weightPct: number;
      modifiedDuration: number | null;
      remainingYears: number | null;
    }
  >;
}

export interface MultiAssetSearchHit {
  id: string;
  assetClass: AssetClassId;
  title: string;
  subtitle: string;
  identifier: string;
  badge: string;
  route: string;
  metricRight: string | null;
  metricSub: string | null;
  tone: 'green' | 'red' | 'neutral';
}
