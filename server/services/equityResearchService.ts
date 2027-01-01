import { ALL_CONSTITUENTS } from '../../src/data/indicesData.ts';
import type {
  CorporateActionItem,
  FinancialLineItem,
  FinancialStatementBlock,
  IndianBenchmarkQuote,
  IndianEquitySummary,
  IndianMarketOverviewData,
  IndustryDetailResponse,
  IndustryExplorerResponse,
  IndustryHierarchyNode,
  IndustryOperatingMetric,
  InstitutionalHolderRow,
  PeerComparisonRow,
  SectorPerformanceEntry,
  StockChartPeriod,
  StockChartPoint,
  StockChartResponse,
  StockResearchProfile,
} from '../../src/types/equity.ts';
import type { DataFeedStatus, SeriesPoint } from '../../src/types/terminal.ts';
import {
  computeFinancialRatioSuite,
  computeMedian,
  parseYahooField,
  safeDivide,
} from '../../src/utils/financialCalculations.ts';
import {
  getSectorBenchmarkSymbol,
  mapToNorthManIndustryHierarchy,
} from '../../src/utils/industryTaxonomy.ts';
import { securityMaster } from './securityMaster.ts';
import {
  getLiveFeedSummary,
  getLiveQuoteForStock,
  overlayLiveQuoteOnEquity,
} from './marketData/liveQuoteOverlay.ts';
import {
  fetchYahooBatchQuotes,
  fetchYahooChart,
  fetchYahooFundamentalsTimeseries,
  fetchYahooQuoteSummary,
  type YahooQuoteRaw,
} from './yahooSession.ts';

function isIndianMarketOpenIST(now = new Date()): boolean {
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);
  const day = istDate.getDay();
  if (day === 0 || day === 6) return false;
  const minutes = istDate.getHours() * 60 + istDate.getMinutes();
  return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30;
}

const BENCHMARK_DEFINITIONS: {
  id: string;
  symbol: string;
  yahooSymbol: string;
  name: string;
  category: IndianBenchmarkQuote['category'];
}[] = [
  { id: 'nifty50', symbol: 'NIFTY 50', yahooSymbol: '^NSEI', name: 'NIFTY 50 Index', category: 'Headline' },
  { id: 'sensex', symbol: 'SENSEX', yahooSymbol: '^BSESN', name: 'BSE SENSEX', category: 'Headline' },
  { id: 'banknifty', symbol: 'NIFTY BANK', yahooSymbol: '^NSEBANK', name: 'NIFTY Bank', category: 'Headline' },
  { id: 'niftyit', symbol: 'NIFTY IT', yahooSymbol: '^CNXIT', name: 'NIFTY IT', category: 'Headline' },
  { id: 'niftynext50', symbol: 'NIFTY NEXT 50', yahooSymbol: '^NSMIDCP', name: 'NIFTY Next 50', category: 'Headline' },
  { id: 'nifty100', symbol: 'NIFTY 100', yahooSymbol: '^CNX100', name: 'NIFTY 100', category: 'Broader' },
  { id: 'midcap50', symbol: 'NIFTY MIDCAP 50', yahooSymbol: '^NSEMDCP50', name: 'NIFTY Midcap 50', category: 'Broader' },
  { id: 'smallcap100', symbol: 'NIFTY SMLCAP 100', yahooSymbol: '^CNXSC', name: 'NIFTY Smallcap 100', category: 'Broader' },
  { id: 'nifty500', symbol: 'NIFTY 500', yahooSymbol: '^CRSLDX', name: 'NIFTY 500', category: 'Broader' },
  { id: 'cnxauto', symbol: 'NIFTY AUTO', yahooSymbol: '^CNXAUTO', name: 'NIFTY Auto', category: 'Sector' },
  { id: 'cnxpharma', symbol: 'NIFTY PHARMA', yahooSymbol: '^CNXPHARMA', name: 'NIFTY Pharma', category: 'Sector' },
  { id: 'cnxenergy', symbol: 'NIFTY ENERGY', yahooSymbol: '^CNXENERGY', name: 'NIFTY Energy', category: 'Sector' },
  { id: 'cnxmetal', symbol: 'NIFTY METAL', yahooSymbol: '^CNXMETAL', name: 'NIFTY Metal', category: 'Sector' },
  { id: 'cnxfmcg', symbol: 'NIFTY FMCG', yahooSymbol: '^CNXFMCG', name: 'NIFTY FMCG', category: 'Sector' },
  { id: 'cnxinfra', symbol: 'NIFTY INFRA', yahooSymbol: '^CNXINFRA', name: 'NIFTY Infra', category: 'Sector' },
  { id: 'cnxrealty', symbol: 'NIFTY REALTY', yahooSymbol: '^CNXREALTY', name: 'NIFTY Realty', category: 'Sector' },
  { id: 'cnxpsubank', symbol: 'NIFTY PSU BANK', yahooSymbol: '^CNXPSUBANK', name: 'NIFTY PSU Bank', category: 'Sector' },
];

const SECTOR_TO_BENCHMARK: Record<string, { yahooSymbol: string; symbol: string }> = {
  'Financial Services': { yahooSymbol: '^NSEBANK', symbol: 'NIFTY BANK' },
  'Information Technology': { yahooSymbol: '^CNXIT', symbol: 'NIFTY IT' },
  Healthcare: { yahooSymbol: '^CNXPHARMA', symbol: 'NIFTY PHARMA' },
  'Automobile & Auto Components': { yahooSymbol: '^CNXAUTO', symbol: 'NIFTY AUTO' },
  'Oil, Gas & Utilities': { yahooSymbol: '^CNXENERGY', symbol: 'NIFTY ENERGY' },
  Utilities: { yahooSymbol: '^CNXENERGY', symbol: 'NIFTY ENERGY' },
  'Metals, Mining & Materials': { yahooSymbol: '^CNXMETAL', symbol: 'NIFTY METAL' },
  'Fast Moving Consumer Goods': { yahooSymbol: '^CNXFMCG', symbol: 'NIFTY FMCG' },
  'Construction & Capital Goods': { yahooSymbol: '^CNXINFRA', symbol: 'NIFTY INFRA' },
  'Capital Goods': { yahooSymbol: '^CNXINFRA', symbol: 'NIFTY INFRA' },
  'Realty, Hospitality & Retail': { yahooSymbol: '^CNXREALTY', symbol: 'NIFTY REALTY' },
  Realty: { yahooSymbol: '^CNXREALTY', symbol: 'NIFTY REALTY' },
};

const ALL_TIMESERIES_KEYS = [
  // Annual Income Statement
  'annualTotalRevenue',
  'annualOperatingRevenue',
  'annualCostOfRevenue',
  'annualGrossProfit',
  'annualOperatingExpense',
  'annualOperatingIncome',
  'annualEBITDA',
  'annualNormalizedEBITDA',
  'annualEBIT',
  'annualInterestIncome',
  'annualInterestExpense',
  'annualNetInterestIncome',
  'annualPretaxIncome',
  'annualTaxProvision',
  'annualNetIncome',
  'annualBasicEPS',
  'annualDilutedEPS',
  'annualResearchAndDevelopment',
  // Quarterly Income Statement
  'quarterlyTotalRevenue',
  'quarterlyOperatingRevenue',
  'quarterlyCostOfRevenue',
  'quarterlyGrossProfit',
  'quarterlyOperatingExpense',
  'quarterlyOperatingIncome',
  'quarterlyEBITDA',
  'quarterlyEBIT',
  'quarterlyInterestIncome',
  'quarterlyInterestExpense',
  'quarterlyNetInterestIncome',
  'quarterlyPretaxIncome',
  'quarterlyTaxProvision',
  'quarterlyNetIncome',
  'quarterlyBasicEPS',
  'quarterlyDilutedEPS',
  // Annual Balance Sheet
  'annualTotalAssets',
  'annualCurrentAssets',
  'annualCashAndCashEquivalents',
  'annualCashCashEquivalentsAndShortTermInvestments',
  'annualAccountsReceivable',
  'annualInventory',
  'annualNetPPE',
  'annualTotalLiabilitiesNetMinorityInterest',
  'annualCurrentLiabilities',
  'annualAccountsPayable',
  'annualTotalDebt',
  'annualLongTermDebt',
  'annualStockholdersEquity',
  'annualOrdinarySharesNumber',
  // Quarterly Balance Sheet
  'quarterlyTotalAssets',
  'quarterlyCurrentAssets',
  'quarterlyCashAndCashEquivalents',
  'quarterlyAccountsReceivable',
  'quarterlyInventory',
  'quarterlyTotalLiabilitiesNetMinorityInterest',
  'quarterlyCurrentLiabilities',
  'quarterlyAccountsPayable',
  'quarterlyTotalDebt',
  'quarterlyStockholdersEquity',
  // Annual Cash Flow
  'annualOperatingCashFlow',
  'annualCapitalExpenditure',
  'annualFreeCashFlow',
  'annualInvestingCashFlow',
  'annualFinancingCashFlow',
  'annualCashDividendsPaid',
  // Quarterly Cash Flow
  'quarterlyOperatingCashFlow',
  'quarterlyCapitalExpenditure',
  'quarterlyFreeCashFlow',
  'quarterlyInvestingCashFlow',
  'quarterlyFinancingCashFlow',
];

let marketOverviewCache: { fetchedAt: number; data: IndianMarketOverviewData } | null = null;
const profileCache = new Map<string, { fetchedAt: number; data: StockResearchProfile }>();
const peerFinancialSummaryCache = new Map<
  string,
  {
    fetchedAt: number;
    revenueCr: number | null;
    revenueGrowthPct: number | null;
    ebitdaMarginPct: number | null;
    netMarginPct: number | null;
    roePct: number | null;
    debtToEquity: number | null;
  }
>();

function toCr(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return Number((val / 1e7).toFixed(2));
}

function normalizePct(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  // Yahoo financialData percentages come in decimal form (e.g. 0.145 for 14.5%)
  return Number((val * 100).toFixed(2));
}

function collectPeriods(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  keys: string[],
  limit = 5
): string[] {
  const dateSet = new Set<string>();
  for (const k of keys) {
    const arr = ts.get(k);
    if (!arr) continue;
    for (const pt of arr) {
      dateSet.add(pt.asOfDate);
    }
  }
  return Array.from(dateSet)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, limit);
}

function buildTimeseriesRows(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  periods: string[],
  spec: { key: string; fallbackKey?: string; label: string; unit: 'INR Cr' | 'INR'; scale?: 'cr' | 'raw'; isHighlighted?: boolean }[]
): FinancialLineItem[] {
  return spec.map((row) => {
    const valuesByPeriod: Record<string, number | null> = {};
    const primaryArr = ts.get(row.key) ?? [];
    const fallbackArr = row.fallbackKey ? ts.get(row.fallbackKey) ?? [] : [];
    const primaryMap = new Map(primaryArr.map((p) => [p.asOfDate, p.value]));
    const fallbackMap = new Map(fallbackArr.map((p) => [p.asOfDate, p.value]));

    for (const p of periods) {
      const raw = primaryMap.has(p) ? primaryMap.get(p)! : fallbackMap.get(p) ?? null;
      if (raw === null || !Number.isFinite(raw)) {
        valuesByPeriod[p] = null;
      } else if (row.scale === 'raw') {
        valuesByPeriod[p] = Number(raw.toFixed(2));
      } else {
        valuesByPeriod[p] = Number((raw / 1e7).toFixed(2));
      }
    }

    return {
      key: row.key,
      label: row.label,
      unit: row.unit,
      valuesByPeriod,
      isHighlighted: row.isHighlighted,
    };
  });
}

function mergeSummaryFallbackIntoAnnualIncome(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  summary: Record<string, unknown> | null,
  isBank: boolean
): FinancialStatementBlock {
  const keys = isBank
    ? [
        'annualInterestIncome',
        'annualInterestExpense',
        'annualNetInterestIncome',
        'annualTotalRevenue',
        'annualOperatingExpense',
        'annualPretaxIncome',
        'annualTaxProvision',
        'annualNetIncome',
        'annualDilutedEPS',
      ]
    : [
        'annualOperatingRevenue',
        'annualTotalRevenue',
        'annualCostOfRevenue',
        'annualGrossProfit',
        'annualOperatingExpense',
        'annualOperatingIncome',
        'annualEBITDA',
        'annualInterestExpense',
        'annualPretaxIncome',
        'annualTaxProvision',
        'annualNetIncome',
        'annualDilutedEPS',
      ];

  let periods = collectPeriods(ts, keys, 5);

  // Fallback to v10 quoteSummary incomeStatementHistory if timeseries returned nothing
  const histContainer = summary?.incomeStatementHistory as
    | { incomeStatementHistory?: Record<string, unknown>[] }
    | undefined;
  const histRows = histContainer?.incomeStatementHistory ?? [];

  if (periods.length === 0 && histRows.length > 0) {
    const temp = new Map<string, { asOfDate: string; value: number }[]>();
    const addPt = (k: string, d: string, v: number | null) => {
      if (v === null) return;
      const arr = temp.get(k) ?? [];
      arr.push({ asOfDate: d, value: v });
      temp.set(k, arr);
    };
    for (const r of histRows) {
      const endDate = r.endDate as { fmt?: string } | undefined;
      const d = endDate?.fmt;
      if (!d) continue;
      addPt('annualTotalRevenue', d, parseYahooField(r.totalRevenue));
      addPt('annualCostOfRevenue', d, parseYahooField(r.costOfRevenue));
      addPt('annualGrossProfit', d, parseYahooField(r.grossProfit));
      addPt('annualOperatingIncome', d, parseYahooField(r.operatingIncome));
      addPt('annualInterestExpense', d, parseYahooField(r.interestExpense));
      addPt('annualPretaxIncome', d, parseYahooField(r.incomeBeforeTax));
      addPt('annualTaxProvision', d, parseYahooField(r.incomeTaxExpense));
      addPt('annualNetIncome', d, parseYahooField(r.netIncome));
    }
    periods = collectPeriods(temp, ['annualTotalRevenue', 'annualNetIncome'], 5);
    const rows = buildTimeseriesRows(temp, periods, [
      { key: 'annualTotalRevenue', label: 'Total Revenue', unit: 'INR Cr', isHighlighted: true },
      { key: 'annualCostOfRevenue', label: 'Cost of Materials & Services', unit: 'INR Cr' },
      { key: 'annualGrossProfit', label: 'Gross Profit', unit: 'INR Cr' },
      { key: 'annualOperatingIncome', label: 'Operating Profit (EBIT)', unit: 'INR Cr', isHighlighted: true },
      { key: 'annualInterestExpense', label: 'Finance Costs', unit: 'INR Cr' },
      { key: 'annualPretaxIncome', label: 'Profit Before Tax (PBT)', unit: 'INR Cr' },
      { key: 'annualTaxProvision', label: 'Tax Expense', unit: 'INR Cr' },
      { key: 'annualNetIncome', label: 'Net Profit (PAT)', unit: 'INR Cr', isHighlighted: true },
    ]);
    return {
      statementType: 'income',
      title: 'Consolidated Profit & Loss (Annual)',
      frequency: 'Annual',
      basis: 'Consolidated',
      periods,
      rows,
      quality: {
        source: 'Yahoo Finance Corporate Filings (Consolidated)',
        reportingPeriod: periods[0] ? `FY ending ${periods[0]}` : 'Unavailable',
        lastUpdated: new Date().toISOString(),
        frequency: 'Annual',
        unit: 'INR Crores (₹ Cr) except EPS in INR',
        status: periods.length > 0 ? 'Available' : 'Insufficient data',
      },
    };
  }

  const spec = isBank
    ? [
        { key: 'annualInterestIncome', label: 'Interest Earned', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'annualInterestExpense', label: 'Interest Expended', unit: 'INR Cr' as const },
        { key: 'annualNetInterestIncome', label: 'Net Interest Income (NII)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'annualTotalRevenue', label: 'Total Income (NII + Non-Interest)', unit: 'INR Cr' as const },
        { key: 'annualOperatingExpense', label: 'Operating Expenses', unit: 'INR Cr' as const },
        { key: 'annualPretaxIncome', label: 'Profit Before Tax (PBT)', unit: 'INR Cr' as const },
        { key: 'annualTaxProvision', label: 'Tax Provision', unit: 'INR Cr' as const },
        { key: 'annualNetIncome', label: 'Net Profit (PAT)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'annualDilutedEPS', fallbackKey: 'annualBasicEPS', label: 'Diluted EPS (₹)', unit: 'INR' as const, scale: 'raw' as const },
      ]
    : [
        { key: 'annualOperatingRevenue', fallbackKey: 'annualTotalRevenue', label: 'Revenue from Operations', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'annualTotalRevenue', label: 'Total Income', unit: 'INR Cr' as const },
        { key: 'annualCostOfRevenue', label: 'Cost of Materials & Direct Expenses', unit: 'INR Cr' as const },
        { key: 'annualGrossProfit', label: 'Gross Profit', unit: 'INR Cr' as const },
        { key: 'annualOperatingExpense', label: 'Operating & SG&A Expenses', unit: 'INR Cr' as const },
        { key: 'annualEBITDA', fallbackKey: 'annualNormalizedEBITDA', label: 'EBITDA', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'annualOperatingIncome', fallbackKey: 'annualEBIT', label: 'Operating Profit (EBIT)', unit: 'INR Cr' as const },
        { key: 'annualInterestExpense', label: 'Finance Costs', unit: 'INR Cr' as const },
        { key: 'annualPretaxIncome', label: 'Profit Before Tax (PBT)', unit: 'INR Cr' as const },
        { key: 'annualTaxProvision', label: 'Tax Expense', unit: 'INR Cr' as const },
        { key: 'annualNetIncome', label: 'Net Profit (PAT)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'annualDilutedEPS', fallbackKey: 'annualBasicEPS', label: 'Diluted EPS (₹)', unit: 'INR' as const, scale: 'raw' as const },
      ];

  const rows = buildTimeseriesRows(ts, periods, spec);
  return {
    statementType: 'income',
    title: 'Consolidated Profit & Loss (Annual)',
    frequency: 'Annual',
    basis: 'Consolidated',
    periods,
    rows,
    quality: {
      source: 'Yahoo Finance Audited Fundamentals Timeseries',
      reportingPeriod: periods[0] ? `FY ending ${periods[0]}` : 'Unavailable',
      lastUpdated: new Date().toISOString(),
      frequency: 'Annual',
      unit: 'INR Crores (₹ Cr) except EPS in INR',
      status: periods.length > 0 ? 'Available' : 'Insufficient data',
    },
  };
}

function buildQuarterlyIncomeStatement(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  summary: Record<string, unknown> | null,
  isBank: boolean
): FinancialStatementBlock {
  const keys = isBank
    ? [
        'quarterlyInterestIncome',
        'quarterlyInterestExpense',
        'quarterlyNetInterestIncome',
        'quarterlyTotalRevenue',
        'quarterlyOperatingExpense',
        'quarterlyPretaxIncome',
        'quarterlyTaxProvision',
        'quarterlyNetIncome',
        'quarterlyDilutedEPS',
      ]
    : [
        'quarterlyOperatingRevenue',
        'quarterlyTotalRevenue',
        'quarterlyCostOfRevenue',
        'quarterlyGrossProfit',
        'quarterlyEBITDA',
        'quarterlyOperatingIncome',
        'quarterlyInterestExpense',
        'quarterlyPretaxIncome',
        'quarterlyTaxProvision',
        'quarterlyNetIncome',
        'quarterlyDilutedEPS',
      ];
  let periods = collectPeriods(ts, keys, 5);

  if (periods.length === 0) {
    const qContainer = summary?.incomeStatementHistoryQuarterly as
      | { incomeStatementHistory?: Record<string, unknown>[] }
      | undefined;
    const qRows = qContainer?.incomeStatementHistory ?? [];
    if (qRows.length > 0) {
      const temp = new Map<string, { asOfDate: string; value: number }[]>();
      const addPt = (k: string, d: string, v: number | null) => {
        if (v === null) return;
        const arr = temp.get(k) ?? [];
        arr.push({ asOfDate: d, value: v });
        temp.set(k, arr);
      };
      for (const r of qRows) {
        const endDate = r.endDate as { fmt?: string } | undefined;
        const d = endDate?.fmt;
        if (!d) continue;
        addPt('quarterlyTotalRevenue', d, parseYahooField(r.totalRevenue));
        addPt('quarterlyGrossProfit', d, parseYahooField(r.grossProfit));
        addPt('quarterlyOperatingIncome', d, parseYahooField(r.operatingIncome));
        addPt('quarterlyPretaxIncome', d, parseYahooField(r.incomeBeforeTax));
        addPt('quarterlyNetIncome', d, parseYahooField(r.netIncome));
      }
      periods = collectPeriods(temp, ['quarterlyTotalRevenue', 'quarterlyNetIncome'], 5);
      const rows = buildTimeseriesRows(temp, periods, [
        { key: 'quarterlyTotalRevenue', label: 'Total Revenue', unit: 'INR Cr', isHighlighted: true },
        { key: 'quarterlyGrossProfit', label: 'Gross Profit', unit: 'INR Cr' },
        { key: 'quarterlyOperatingIncome', label: 'Operating Profit (EBIT)', unit: 'INR Cr', isHighlighted: true },
        { key: 'quarterlyPretaxIncome', label: 'Profit Before Tax', unit: 'INR Cr' },
        { key: 'quarterlyNetIncome', label: 'Net Profit (PAT)', unit: 'INR Cr', isHighlighted: true },
      ]);
      return {
        statementType: 'income',
        title: 'Consolidated Quarterly Results',
        frequency: 'Quarterly',
        basis: 'Consolidated',
        periods,
        rows,
        quality: {
          source: 'Yahoo Finance Quarterly Filings',
          reportingPeriod: periods[0] ? `Quarter ending ${periods[0]}` : 'Unavailable',
          lastUpdated: new Date().toISOString(),
          frequency: 'Quarterly',
          unit: 'INR Crores (₹ Cr)',
          status: periods.length > 0 ? 'Available' : 'Insufficient data',
        },
      };
    }
  }

  const spec = isBank
    ? [
        { key: 'quarterlyInterestIncome', label: 'Interest Earned', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'quarterlyInterestExpense', label: 'Interest Expended', unit: 'INR Cr' as const },
        { key: 'quarterlyNetInterestIncome', label: 'Net Interest Income (NII)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'quarterlyTotalRevenue', label: 'Total Income', unit: 'INR Cr' as const },
        { key: 'quarterlyOperatingExpense', label: 'Operating Expenses', unit: 'INR Cr' as const },
        { key: 'quarterlyPretaxIncome', label: 'Profit Before Tax (PBT)', unit: 'INR Cr' as const },
        { key: 'quarterlyTaxProvision', label: 'Tax Expense', unit: 'INR Cr' as const },
        { key: 'quarterlyNetIncome', label: 'Net Profit (PAT)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'quarterlyDilutedEPS', fallbackKey: 'quarterlyBasicEPS', label: 'Diluted EPS (₹)', unit: 'INR' as const, scale: 'raw' as const },
      ]
    : [
        { key: 'quarterlyOperatingRevenue', fallbackKey: 'quarterlyTotalRevenue', label: 'Revenue from Operations', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'quarterlyTotalRevenue', label: 'Total Income', unit: 'INR Cr' as const },
        { key: 'quarterlyCostOfRevenue', label: 'Direct Cost of Revenue', unit: 'INR Cr' as const },
        { key: 'quarterlyEBITDA', label: 'EBITDA', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'quarterlyOperatingIncome', fallbackKey: 'quarterlyEBIT', label: 'Operating Profit (EBIT)', unit: 'INR Cr' as const },
        { key: 'quarterlyInterestExpense', label: 'Finance Costs', unit: 'INR Cr' as const },
        { key: 'quarterlyPretaxIncome', label: 'Profit Before Tax (PBT)', unit: 'INR Cr' as const },
        { key: 'quarterlyTaxProvision', label: 'Tax Expense', unit: 'INR Cr' as const },
        { key: 'quarterlyNetIncome', label: 'Net Profit (PAT)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: 'quarterlyDilutedEPS', fallbackKey: 'quarterlyBasicEPS', label: 'Diluted EPS (₹)', unit: 'INR' as const, scale: 'raw' as const },
      ];

  const rows = buildTimeseriesRows(ts, periods, spec);
  return {
    statementType: 'income',
    title: 'Consolidated Quarterly Results',
    frequency: 'Quarterly',
    basis: 'Consolidated',
    periods,
    rows,
    quality: {
      source: 'Yahoo Finance Quarterly Fundamentals Timeseries',
      reportingPeriod: periods[0] ? `Quarter ending ${periods[0]}` : 'Unavailable',
      lastUpdated: new Date().toISOString(),
      frequency: 'Quarterly',
      unit: 'INR Crores (₹ Cr) except EPS in INR',
      status: periods.length > 0 ? 'Available' : 'Insufficient data',
    },
  };
}

function buildBalanceSheet(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  frequency: 'Annual' | 'Quarterly',
  isBank: boolean
): FinancialStatementBlock {
  const prefix = frequency === 'Annual' ? 'annual' : 'quarterly';
  const keys = [
    `${prefix}StockholdersEquity`,
    `${prefix}TotalDebt`,
    `${prefix}LongTermDebt`,
    `${prefix}CurrentLiabilities`,
    `${prefix}AccountsPayable`,
    `${prefix}TotalLiabilitiesNetMinorityInterest`,
    `${prefix}TotalAssets`,
    `${prefix}CurrentAssets`,
    `${prefix}CashAndCashEquivalents`,
    `${prefix}CashCashEquivalentsAndShortTermInvestments`,
    `${prefix}AccountsReceivable`,
    `${prefix}Inventory`,
    `${prefix}NetPPE`,
  ];
  const periods = collectPeriods(ts, [`${prefix}TotalAssets`, `${prefix}StockholdersEquity`], 5);
  const spec = isBank
    ? [
        { key: `${prefix}StockholdersEquity`, label: 'Shareholders Funds (Equity)', unit: 'INR Cr' as const, isHighlighted: true },
        { key: `${prefix}TotalDebt`, label: 'Borrowings & Debt Obligations', unit: 'INR Cr' as const },
        { key: `${prefix}TotalLiabilitiesNetMinorityInterest`, label: 'Total Liabilities (incl. Deposits)', unit: 'INR Cr' as const },
        { key: `${prefix}CashAndCashEquivalents`, label: 'Cash & Balances with RBI / Banks', unit: 'INR Cr' as const },
        { key: `${prefix}NetPPE`, label: 'Fixed & Tangible Assets', unit: 'INR Cr' as const },
        { key: `${prefix}TotalAssets`, label: 'Total Assets', unit: 'INR Cr' as const, isHighlighted: true },
      ]
    : [
        { key: `${prefix}StockholdersEquity`, label: 'Shareholders Equity', unit: 'INR Cr' as const, isHighlighted: true },
        { key: `${prefix}TotalDebt`, label: 'Total Borrowings', unit: 'INR Cr' as const },
        { key: `${prefix}CurrentLiabilities`, label: 'Current Liabilities', unit: 'INR Cr' as const },
        { key: `${prefix}AccountsPayable`, label: 'Trade Payables', unit: 'INR Cr' as const },
        { key: `${prefix}TotalLiabilitiesNetMinorityInterest`, label: 'Total Liabilities', unit: 'INR Cr' as const },
        { key: `${prefix}CashAndCashEquivalents`, fallbackKey: `${prefix}CashCashEquivalentsAndShortTermInvestments`, label: 'Cash & Cash Equivalents', unit: 'INR Cr' as const },
        { key: `${prefix}AccountsReceivable`, label: 'Trade Receivables', unit: 'INR Cr' as const },
        { key: `${prefix}Inventory`, label: 'Inventories', unit: 'INR Cr' as const },
        { key: `${prefix}CurrentAssets`, label: 'Total Current Assets', unit: 'INR Cr' as const },
        { key: `${prefix}NetPPE`, label: 'Property, Plant & Equipment (Net)', unit: 'INR Cr' as const },
        { key: `${prefix}TotalAssets`, label: 'Total Assets', unit: 'INR Cr' as const, isHighlighted: true },
      ];

  const rows = buildTimeseriesRows(ts, periods, spec.filter((s) => keys.includes(s.key) || !s.fallbackKey));
  return {
    statementType: 'balance',
    title: `Consolidated Balance Sheet (${frequency})`,
    frequency,
    basis: 'Consolidated',
    periods,
    rows,
    quality: {
      source: 'Yahoo Finance Audited Fundamentals Timeseries',
      reportingPeriod: periods[0] ? `As of ${periods[0]}` : 'Unavailable',
      lastUpdated: new Date().toISOString(),
      frequency,
      unit: 'INR Crores (₹ Cr)',
      status: periods.length > 0 ? 'Available' : 'Insufficient data',
    },
  };
}

function buildCashFlowStatement(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  frequency: 'Annual' | 'Quarterly'
): FinancialStatementBlock {
  const prefix = frequency === 'Annual' ? 'annual' : 'quarterly';
  const periods = collectPeriods(ts, [`${prefix}OperatingCashFlow`, `${prefix}FreeCashFlow`], 5);
  const spec = [
    { key: `${prefix}OperatingCashFlow`, label: 'Cash Flow from Operating Activities (CFO)', unit: 'INR Cr' as const, isHighlighted: true },
    { key: `${prefix}InvestingCashFlow`, label: 'Cash Flow from Investing Activities (CFI)', unit: 'INR Cr' as const },
    { key: `${prefix}CapitalExpenditure`, label: 'Capital Expenditure (Capex)', unit: 'INR Cr' as const },
    { key: `${prefix}FinancingCashFlow`, label: 'Cash Flow from Financing Activities (CFF)', unit: 'INR Cr' as const },
    { key: `${prefix}CashDividendsPaid`, label: 'Dividends Paid', unit: 'INR Cr' as const },
    { key: `${prefix}FreeCashFlow`, label: 'Free Cash Flow (FCF)', unit: 'INR Cr' as const, isHighlighted: true },
  ];
  const rows = buildTimeseriesRows(ts, periods, spec);
  return {
    statementType: 'cashflow',
    title: `Consolidated Cash Flow Statement (${frequency})`,
    frequency,
    basis: 'Consolidated',
    periods,
    rows,
    quality: {
      source: 'Yahoo Finance Audited Fundamentals Timeseries',
      reportingPeriod: periods[0] ? `Period ending ${periods[0]}` : 'Unavailable',
      lastUpdated: new Date().toISOString(),
      frequency,
      unit: 'INR Crores (₹ Cr)',
      status: periods.length > 0 ? 'Available' : 'Insufficient data',
    },
  };
}

function latestValCr(
  ts: Map<string, { asOfDate: string; value: number }[]>,
  key: string,
  fallbackKey?: string
): number | null {
  const arr = ts.get(key) ?? (fallbackKey ? ts.get(fallbackKey) : undefined);
  if (!arr || arr.length === 0) return null;
  return toCr(arr[0].value);
}

function buildOperatingMetrics(params: {
  industry: string;
  isBank: boolean;
  ts: Map<string, { asOfDate: string; value: number }[]>;
  fullTimeEmployees: number | null;
  summary: Record<string, unknown> | null;
}): StockResearchProfile['operatingMetrics'] {
  const { industry, isBank, ts, fullTimeEmployees } = params;
  const revCr = latestValCr(ts, 'annualOperatingRevenue', 'annualTotalRevenue');
  const netIncCr = latestValCr(ts, 'annualNetIncome');
  const rdCr = latestValCr(ts, 'annualResearchAndDevelopment');
  const capexCr = latestValCr(ts, 'annualCapitalExpenditure');
  const niiCr = latestValCr(ts, 'annualNetInterestIncome');
  const intIncCr = latestValCr(ts, 'annualInterestIncome');
  const intExpCr = latestValCr(ts, 'annualInterestExpense');
  const opExCr = latestValCr(ts, 'annualOperatingExpense');
  const assetsCr = latestValCr(ts, 'annualTotalAssets');
  const debtCr = latestValCr(ts, 'annualTotalDebt');
  const totalIncomeCr = latestValCr(ts, 'annualTotalRevenue');
  const latestAnnualDate = collectPeriods(ts, ['annualTotalRevenue', 'annualTotalAssets'], 1)[0];

  if (isBank) {
    const costToIncome = safeDivide(opExCr, totalIncomeCr);
    const nimAssetProxy = safeDivide(niiCr, assetsCr);
    const creditCostToRev = safeDivide(intExpCr, intIncCr);

    return {
      sectorTemplate: 'Banking & Financial Services',
      metrics: [
        {
          label: 'Net Interest Income (NII)',
          value: niiCr !== null ? `₹${niiCr.toLocaleString('en-IN')} Cr` : 'Unavailable',
          classification: niiCr !== null ? 'Reported' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Audited annual Net Interest Income',
        },
        {
          label: 'NII / Total Assets (Proxy NIM)',
          value: nimAssetProxy !== null ? `${(nimAssetProxy * 100).toFixed(2)}%` : 'Unavailable',
          classification: nimAssetProxy !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Derived from Net Interest Income divided by Year-End Total Assets',
        },
        {
          label: 'Cost-to-Income Ratio (Derived)',
          value: costToIncome !== null ? `${(costToIncome * 100).toFixed(2)}%` : 'Unavailable',
          classification: costToIncome !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Operating Expenses divided by Total Income',
        },
        {
          label: 'Interest Expended / Interest Earned',
          value: creditCostToRev !== null ? `${(creditCostToRev * 100).toFixed(2)}%` : 'Unavailable',
          classification: creditCostToRev !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Measures funding cost absorption relative to gross interest yield',
        },
        {
          label: 'Total Borrowings',
          value: debtCr !== null ? `₹${debtCr.toLocaleString('en-IN')} Cr` : 'Unavailable',
          classification: debtCr !== null ? 'Reported' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Reported institutional & market borrowings on balance sheet',
        },
        {
          label: 'GNPA % / NNPA % / CASA % / PCR',
          value: 'Unavailable',
          classification: 'Unavailable',
          note: 'Requires direct RBI/NSE Basel III Pillar 3 & quarterly asset-quality XBRL ingestion.',
        },
      ],
      quality: {
        source: 'Audited Bank Annual Filings & Derived Ratios',
        reportingPeriod: latestAnnualDate ?? 'Unavailable',
        lastUpdated: new Date().toISOString(),
        frequency: 'Annual',
        unit: 'INR Crores / %',
        status: niiCr !== null ? 'Available' : 'Insufficient data',
      },
    };
  }

  if (/it|software|technology|electronics/i.test(industry)) {
    const revPerEmpLakhs =
      revCr !== null && fullTimeEmployees !== null && fullTimeEmployees > 0
        ? ((revCr * 100) / fullTimeEmployees).toFixed(2)
        : null;
    return {
      sectorTemplate: 'Information Technology',
      metrics: [
        {
          label: 'Full-Time Headcount',
          value: fullTimeEmployees ? fullTimeEmployees.toLocaleString('en-IN') : 'Unavailable',
          classification: fullTimeEmployees ? 'Reported' : 'Unavailable',
          note: 'Latest disclosed global employee count',
        },
        {
          label: 'Revenue per Employee',
          value: revPerEmpLakhs !== null ? `₹${revPerEmpLakhs} L` : 'Unavailable',
          classification: revPerEmpLakhs !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Annual Consolidated Revenue divided by total headcount',
        },
        {
          label: 'R&D / Platform Engineering Spend',
          value: rdCr !== null ? `₹${rdCr.toLocaleString('en-IN')} Cr` : 'Unavailable',
          classification: rdCr !== null ? 'Reported' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Reported R&D expenditure where separately disclosed',
        },
        {
          label: 'Attrition %, Utilization & Constant-Currency TCV',
          value: 'Unavailable',
          classification: 'Unavailable',
          note: 'Operational KPIs disclosed in quarterly earnings press releases require PDF/XBRL parsing.',
        },
      ],
      quality: {
        source: 'Company Annual Filing & Asset Profile',
        reportingPeriod: latestAnnualDate ?? 'Current',
        lastUpdated: new Date().toISOString(),
        frequency: 'Annual',
        unit: 'Headcount / ₹ Lakhs / ₹ Cr',
        status: fullTimeEmployees || revCr !== null ? 'Available' : 'Insufficient data',
      },
    };
  }

  if (/pharma|healthcare/i.test(industry)) {
    const rdPct = safeDivide(rdCr, revCr);
    return {
      sectorTemplate: 'Pharmaceuticals & Healthcare',
      metrics: [
        {
          label: 'R&D Expenditure',
          value: rdCr !== null ? `₹${rdCr.toLocaleString('en-IN')} Cr` : 'Unavailable',
          classification: rdCr !== null ? 'Reported' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Audited annual research and formulation development expenditure',
        },
        {
          label: 'R&D Intensity (% of Revenue)',
          value: rdPct !== null ? `${(rdPct * 100).toFixed(2)}%` : 'Unavailable',
          classification: rdPct !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'R&D Spend / Revenue from Operations',
        },
        {
          label: 'Capex Intensity (% of Revenue)',
          value:
            capexCr !== null && revCr !== null && revCr > 0
              ? `${((Math.abs(capexCr) / revCr) * 100).toFixed(2)}%`
              : 'Unavailable',
          classification: capexCr !== null && revCr !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Manufacturing & facility capex relative to sales',
        },
        {
          label: 'ANDA Pipeline, USFDA Status & Geographic Revenue Split',
          value: 'Unavailable',
          classification: 'Unavailable',
          note: 'Requires regulatory filing & earnings presentation ingestion.',
        },
      ],
      quality: {
        source: 'Audited Pharma Filings',
        reportingPeriod: latestAnnualDate ?? 'Unavailable',
        lastUpdated: new Date().toISOString(),
        frequency: 'Annual',
        unit: 'INR Crores / %',
        status: revCr !== null ? 'Available' : 'Insufficient data',
      },
    };
  }

  if (/defense|defence|aerospace|infra|engineering|construction|capital goods/i.test(industry)) {
    const template: StockResearchProfile['operatingMetrics']['sectorTemplate'] =
      'Infrastructure, Defence & Capital Goods';
    const fixedAssetTurn = safeDivide(revCr, latestValCr(ts, 'annualNetPPE'));
    return {
      sectorTemplate: template,
      metrics: [
        {
          label: 'Fixed Asset Turnover',
          value: fixedAssetTurn !== null ? `${fixedAssetTurn.toFixed(2)}x` : 'Unavailable',
          classification: fixedAssetTurn !== null ? 'Derived' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Revenue from Operations / Net Property, Plant & Equipment',
        },
        {
          label: 'Annual Capital Expenditure',
          value: capexCr !== null ? `₹${Math.abs(capexCr).toLocaleString('en-IN')} Cr` : 'Unavailable',
          classification: capexCr !== null ? 'Reported' : 'Unavailable',
          period: latestAnnualDate,
          note: 'Cash capital expenditure for plant, yards, and industrial capacity',
        },
        {
          label: 'Order Book Backlog & Book-to-Bill Ratio',
          value: 'Unavailable',
          classification: 'Unavailable',
          note: 'Unexecuted order book backlog is published in quarterly investor briefings and BSE disclosures.',
        },
      ],
      quality: {
        source: 'Audited Industrial Filings',
        reportingPeriod: latestAnnualDate ?? 'Unavailable',
        lastUpdated: new Date().toISOString(),
        frequency: 'Annual',
        unit: 'INR Crores / Multiples',
        status: revCr !== null ? 'Available' : 'Insufficient data',
      },
    };
  }

  const template: StockResearchProfile['operatingMetrics']['sectorTemplate'] =
    /auto/i.test(industry)
      ? 'Automobiles & Components'
      : /oil|energy|power|utilities/i.test(industry)
        ? 'Energy & Utilities'
        : 'General Corporates';

  const patMargin = safeDivide(netIncCr, revCr);
  return {
    sectorTemplate: template,
    metrics: [
      {
        label: 'Capital Expenditure (Capex)',
        value: capexCr !== null ? `₹${Math.abs(capexCr).toLocaleString('en-IN')} Cr` : 'Unavailable',
        classification: capexCr !== null ? 'Reported' : 'Unavailable',
        period: latestAnnualDate,
        note: 'Audited cash outflow for tangible & intangible asset additions',
      },
      {
        label: 'Net Profit Margin (Latest FY)',
        value: patMargin !== null ? `${(patMargin * 100).toFixed(2)}%` : 'Unavailable',
        classification: patMargin !== null ? 'Derived' : 'Unavailable',
        period: latestAnnualDate,
        note: 'Net Profit / Revenue from Operations',
      },
      {
        label: 'Employee Count',
        value: fullTimeEmployees ? fullTimeEmployees.toLocaleString('en-IN') : 'Unavailable',
        classification: fullTimeEmployees ? 'Reported' : 'Unavailable',
        note: 'Reported full-time workforce',
      },
      {
        label: 'Capacity Utilisation & Volume Dispatch KPIs',
        value: 'Unavailable',
        classification: 'Unavailable',
        note: 'Plant-level volumes and utilisation require segment note / presentation extraction.',
      },
    ],
    quality: {
      source: 'Audited Corporate Filings',
      reportingPeriod: latestAnnualDate ?? 'Unavailable',
      lastUpdated: new Date().toISOString(),
      frequency: 'Annual',
      unit: 'INR Crores / %',
      status: revCr !== null || fullTimeEmployees !== null ? 'Available' : 'Insufficient data',
    },
  };
}

class EquityResearchService {
  public async getIndianMarketOverview(): Promise<IndianMarketOverviewData> {
    const liveSummary = getLiveFeedSummary();
    const overviewTtlMs = liveSummary.hasFreshLiveTicks ? 5_000 : 60_000;
    if (marketOverviewCache && Date.now() - marketOverviewCache.fetchedAt < overviewTtlMs) {
      return marketOverviewCache.data;
    }

    await securityMaster.ensureInitialized();
    const baseRecords = securityMaster.getAllRecords();

    // Ensure NorthMan constituents + priority market leaders have fundamentals/quotes if missing from Upstox
    const unquotedLeaders = baseRecords
      .filter((r) => r.northmanIndexId || r.marketCapCategory === 'Large Cap')
      .slice(0, 55);
    await securityMaster.enrichRecordsWithQuotes(unquotedLeaders, true);

    const allRecords = securityMaster.getAllRecordsWithLiveQuotes();

    const benchMap = await fetchYahooBatchQuotes(BENCHMARK_DEFINITIONS.map((b) => b.yahooSymbol));
    const indiaOpen = isIndianMarketOpenIST();
    const feedStatus: DataFeedStatus = liveSummary.hasFreshLiveTicks
      ? 'live'
      : benchMap.size > 0
        ? indiaOpen
          ? 'delayed'
          : 'closed'
        : 'snapshot';

    const mapBenchmark = (def: (typeof BENCHMARK_DEFINITIONS)[number]): IndianBenchmarkQuote | null => {
      const q = benchMap.get(def.yahooSymbol);
      if (!q || typeof q.regularMarketPrice !== 'number') return null;
      const price = Number(q.regularMarketPrice.toFixed(2));
      const prev = q.regularMarketPreviousClose ?? price;
      const changeAbs = Number((q.regularMarketChange ?? price - prev).toFixed(2));
      const changePercent = Number(
        (q.regularMarketChangePercent ?? (prev > 0 ? (changeAbs / prev) * 100 : 0)).toFixed(2)
      );
      return {
        id: def.id,
        symbol: def.symbol,
        name: def.name,
        category: def.category,
        price,
        changeAbs,
        changePercent,
        dayHigh: typeof q.regularMarketDayHigh === 'number' ? Number(q.regularMarketDayHigh.toFixed(2)) : null,
        dayLow: typeof q.regularMarketDayLow === 'number' ? Number(q.regularMarketDayLow.toFixed(2)) : null,
        week52High: typeof q.fiftyTwoWeekHigh === 'number' ? Number(q.fiftyTwoWeekHigh.toFixed(2)) : null,
        week52Low: typeof q.fiftyTwoWeekLow === 'number' ? Number(q.fiftyTwoWeekLow.toFixed(2)) : null,
        status: feedStatus,
      };
    };

    const allBench = BENCHMARK_DEFINITIONS.map(mapBenchmark).filter(
      (b): b is IndianBenchmarkQuote => b !== null
    );
    const headlineIndices = allBench.filter((b) => b.category === 'Headline');
    const broaderIndices = allBench.filter((b) => b.category === 'Broader');
    const sectorIndices = allBench.filter((b) => b.category === 'Sector');

    let nseListedCount = 0;
    let bseListedCount = 0;
    let dualListedCount = 0;
    let mainboardCount = 0;
    let smeCount = 0;
    let surveillanceCount = 0;
    let quotedSampleCount = 0;
    let trackedMarketCapCr = 0;
    let advances = 0;
    let declines = 0;
    let unchanged = 0;

    const sectorBuckets = new Map<string, IndianEquitySummary[]>();

    for (const r of allRecords) {
      if (r.exchanges === 'NSE' || r.exchanges === 'Both') nseListedCount += 1;
      if (r.exchanges === 'BSE' || r.exchanges === 'Both') bseListedCount += 1;
      if (r.exchanges === 'Both') dualListedCount += 1;
      if (r.marketSegment === 'SME') smeCount += 1;
      else mainboardCount += 1;
      if (r.listingStatus === 'Surveillance') surveillanceCount += 1;

      if (r.price !== null) {
        quotedSampleCount += 1;
        if (r.marketCapCr !== null) trackedMarketCapCr += r.marketCapCr;
        if (r.changePercent !== null) {
          if (r.changePercent > 0.01) advances += 1;
          else if (r.changePercent < -0.01) declines += 1;
          else unchanged += 1;
        }
      }

      const arr = sectorBuckets.get(r.sector) ?? [];
      arr.push(r);
      sectorBuckets.set(r.sector, arr);
    }

    const quotedRecords = allRecords.filter((r) => r.price !== null && r.changePercent !== null);
    const topGainers = quotedRecords
      .filter((r) => (r.changePercent ?? 0) > 0)
      .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0))
      .slice(0, 8);
    const topLosers = quotedRecords
      .filter((r) => (r.changePercent ?? 0) < 0)
      .sort((a, b) => (a.changePercent ?? 0) - (b.changePercent ?? 0))
      .slice(0, 8);
    const mostActive = allRecords
      .filter((r) => r.price !== null && (r.volume ?? 0) > 0)
      .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
      .slice(0, 8);

    const sectorPerformance: SectorPerformanceEntry[] = [];
    for (const [sector, members] of sectorBuckets.entries()) {
      if (sector === 'Broad Listed Equities') continue;
      const quotedMembers = members.filter((m) => m.price !== null);
      let aggregateMarketCapCr = 0;
      let hasMcap = false;
      for (const m of quotedMembers) {
        if (m.marketCapCr !== null) {
          hasMcap = true;
          aggregateMarketCapCr += m.marketCapCr;
        }
      }

      const sortedByPerf = quotedMembers
        .filter((m) => m.changePercent !== null)
        .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0));
      const top = sortedByPerf[0]
        ? {
            symbol: sortedByPerf[0].primarySymbol,
            name: sortedByPerf[0].name,
            changePercent: sortedByPerf[0].changePercent!,
          }
        : null;
      const worst =
        sortedByPerf.length > 1
          ? {
              symbol: sortedByPerf[sortedByPerf.length - 1].primarySymbol,
              name: sortedByPerf[sortedByPerf.length - 1].name,
              changePercent: sortedByPerf[sortedByPerf.length - 1].changePercent!,
            }
          : null;

      const benchDef = SECTOR_TO_BENCHMARK[sector];
      const benchQuote = benchDef ? benchMap.get(benchDef.yahooSymbol) : undefined;
      let sectorChangePct: number | null =
        typeof benchQuote?.regularMarketChangePercent === 'number'
          ? Number(benchQuote.regularMarketChangePercent.toFixed(2))
          : null;

      if (sectorChangePct === null && sortedByPerf.length > 0) {
        const avg =
          sortedByPerf.reduce((acc, item) => acc + (item.changePercent ?? 0), 0) /
          sortedByPerf.length;
        sectorChangePct = Number(avg.toFixed(2));
      }

      const firstIndustrySlug = members[0]?.industrySlug ?? 'market';
      sectorPerformance.push({
        macroSector: members[0]?.macroSector ?? sector,
        sector,
        slug: firstIndustrySlug,
        benchmarkSymbol: benchDef?.symbol,
        benchmarkName: benchDef?.symbol,
        changePercent: sectorChangePct,
        totalListedCount: members.length,
        quotedCount: quotedMembers.length,
        aggregateMarketCapCr: hasMcap ? Number(aggregateMarketCapCr.toFixed(2)) : null,
        topPerformer: top,
        worstPerformer: worst,
      });
    }

    sectorPerformance.sort(
      (a, b) => (b.aggregateMarketCapCr ?? 0) - (a.aggregateMarketCapCr ?? 0)
    );

    const evaluatedCount = advances + declines + unchanged;
    const { masterSyncedAt, quotesSyncedAt } = securityMaster.getTimestamps();
    const data: IndianMarketOverviewData = {
      marketOpenIndia: indiaOpen,
      feedStatus,
      lastUpdated: quotesSyncedAt ?? '',
      masterSyncedAt: masterSyncedAt ?? '',
      universeStats: {
        totalListedCompanies: allRecords.length,
        nseListedCount,
        bseListedCount,
        dualListedCount,
        mainboardCount,
        smeCount,
        surveillanceCount,
        quotedSampleCount,
        trackedMarketCapCr: trackedMarketCapCr > 0 ? Number(trackedMarketCapCr.toFixed(0)) : null,
      },
      headlineIndices,
      broaderIndices,
      sectorIndices,
      breadth: {
        advances,
        declines,
        unchanged,
        evaluatedCount,
        advanceRatio: evaluatedCount > 0 ? Number(((advances / evaluatedCount) * 100).toFixed(1)) : 0,
      },
      topGainers,
      topLosers,
      mostActive,
      sectorPerformance,
      quality: {
        source: 'NSE EQUITY_L & SME Masters + BSE Equity Master + Yahoo Finance Exchange Quotes',
        reportingPeriod: 'Current Market Session',
        lastUpdated: new Date().toISOString(),
        frequency: 'Real-Time / Intraday',
        unit: 'INR / INR Crores',
        status: headlineIndices.length > 0 ? 'Available' : 'Stale data',
        note: 'Universe breadth and market-cap aggregates reflect active ordinary equities currently quoted in cache and expand dynamically as stocks are browsed.',
      },
    };

    marketOverviewCache = { fetchedAt: Date.now(), data };
    return data;
  }

  public async getIndustryExplorer(): Promise<IndustryExplorerResponse> {
    await securityMaster.ensureInitialized();
    const allRecords = securityMaster.getAllRecords();

    const byIndustry = new Map<string, IndianEquitySummary[]>();
    const byMacro = new Map<string, { sectors: Set<string>; industries: Set<string>; members: IndianEquitySummary[] }>();

    for (const r of allRecords) {
      const indList = byIndustry.get(r.industrySlug) ?? [];
      indList.push(r);
      byIndustry.set(r.industrySlug, indList);

      const mEntry = byMacro.get(r.macroSector) ?? {
        sectors: new Set<string>(),
        industries: new Set<string>(),
        members: [],
      };
      mEntry.sectors.add(r.sector);
      mEntry.industries.add(r.industry);
      mEntry.members.push(r);
      byMacro.set(r.macroSector, mEntry);
    }

    const industries: IndustryHierarchyNode[] = [];
    const sectorSet = new Set<string>();

    for (const [slug, members] of byIndustry.entries()) {
      const sample = members[0];
      sectorSet.add(sample.sector);
      const basics = Array.from(new Set(members.map((m) => m.basicIndustry))).slice(0, 4);
      const quoted = members.filter((m) => m.price !== null);
      let mcapSum = 0;
      let hasMcap = false;
      for (const m of quoted) {
        if (m.marketCapCr !== null) {
          hasMcap = true;
          mcapSum += m.marketCapCr;
        }
      }
      const withChange = quoted
        .filter((m) => m.changePercent !== null)
        .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0));
      const changePercent =
        withChange.length > 0
          ? Number(
              (
                withChange.reduce((acc, item) => acc + (item.changePercent ?? 0), 0) /
                withChange.length
              ).toFixed(2)
            )
          : null;

      industries.push({
        macroSector: sample.macroSector,
        sector: sample.sector,
        industry: sample.industry,
        basicIndustries: basics,
        slug,
        listedCount: members.length,
        quotedCount: quoted.length,
        aggregateMarketCapCr: hasMcap ? Number(mcapSum.toFixed(0)) : null,
        changePercent,
        topPerformer: withChange[0]
          ? {
              symbol: withChange[0].primarySymbol,
              name: withChange[0].name,
              changePercent: withChange[0].changePercent!,
            }
          : null,
        worstPerformer:
          withChange.length > 1
            ? {
                symbol: withChange[withChange.length - 1].primarySymbol,
                name: withChange[withChange.length - 1].name,
                changePercent: withChange[withChange.length - 1].changePercent!,
              }
            : null,
      });
    }

    industries.sort(
      (a, b) =>
        (b.aggregateMarketCapCr ?? 0) - (a.aggregateMarketCapCr ?? 0) ||
        b.listedCount - a.listedCount
    );

    const macroSectors = Array.from(byMacro.entries())
      .map(([name, info]) => {
        const quoted = info.members.filter((m) => m.price !== null && m.changePercent !== null);
        let mcap = 0;
        let hasMcap = false;
        for (const m of quoted) {
          if (m.marketCapCr !== null) {
            hasMcap = true;
            mcap += m.marketCapCr;
          }
        }
        const chg =
          quoted.length > 0
            ? Number(
                (
                  quoted.reduce((acc, item) => acc + (item.changePercent ?? 0), 0) / quoted.length
                ).toFixed(2)
              )
            : null;
        return {
          name,
          listedCount: info.members.length,
          sectorCount: info.sectors.size,
          industryCount: info.industries.size,
          aggregateMarketCapCr: hasMcap ? Number(mcap.toFixed(0)) : null,
          changePercent: chg,
        };
      })
      .sort((a, b) => (b.aggregateMarketCapCr ?? 0) - (a.aggregateMarketCapCr ?? 0));

    return {
      totalMacroSectors: macroSectors.length,
      totalSectors: sectorSet.size,
      totalIndustries: industries.length,
      totalListedCompanies: allRecords.length,
      macroSectors,
      industries,
      quality: {
        source: 'NorthMan 4-Level Sector Classification & NSE/BSE Universe',
        reportingPeriod: 'Current Universe Directory',
        lastUpdated: new Date().toISOString(),
        frequency: 'Daily',
        unit: 'Listed Securities / INR Crores',
        status: 'Available',
        note: 'Equities lacking exchange/Yahoo sector disclosures remain honestly grouped under Unclassified / Pending Industry Sync until viewed or enriched.',
      },
    };
  }

  public async getIndustryDetail(slug: string): Promise<IndustryDetailResponse | null> {
    await securityMaster.ensureInitialized();
    const allRecords = securityMaster.getAllRecords();
    const members = allRecords.filter((r) => r.industrySlug === slug);
    if (members.length === 0) return null;

    // Prioritize market-cap leaders & NSE listings first, hydrate top 55 live quotes
    const sorted = [...members].sort(
      (a, b) =>
        (b.marketCapCr ?? -1) - (a.marketCapCr ?? -1) ||
        (a.northmanIndexId ? -1 : 1) - (b.northmanIndexId ? -1 : 1) ||
        a.name.localeCompare(b.name)
    );

    const hydrateTargets = sorted.slice(0, 55);
    await securityMaster.enrichRecordsWithQuotes(hydrateTargets, true);

    // Re-sort after hydration so ranked market leaders float naturally to top
    sorted.sort(
      (a, b) => (b.marketCapCr ?? -1) - (a.marketCapCr ?? -1) || a.name.localeCompare(b.name)
    );

    const sample = sorted[0];
    const quoted = sorted.filter((m) => m.price !== null);
    let mcapSum = 0;
    let hasMcap = false;
    for (const m of quoted) {
      if (m.marketCapCr !== null) {
        hasMcap = true;
        mcapSum += m.marketCapCr;
      }
    }

    const byChange = quoted
      .filter((m) => m.changePercent !== null)
      .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0));

    const bench = getSectorBenchmarkSymbol(sample.industry);
    const chartRes = await fetchYahooChart(bench.symbol, '6mo', '1d');
    const performanceSeries: SeriesPoint[] = [];
    if (chartRes?.timestamp && chartRes.indicators?.quote?.[0]?.close) {
      const closes = chartRes.indicators.quote[0].close;
      for (let i = 0; i < chartRes.timestamp.length; i += 1) {
        const tsSec = chartRes.timestamp[i];
        const cl = closes[i];
        if (typeof tsSec === 'number' && typeof cl === 'number' && Number.isFinite(cl)) {
          performanceSeries.push({
            time: new Date(tsSec * 1000).toISOString().slice(0, 10),
            value: Number(cl.toFixed(2)),
          });
        }
      }
    }

    const changePctAvg =
      byChange.length > 0
        ? Number(
            (byChange.reduce((acc, item) => acc + (item.changePercent ?? 0), 0) / byChange.length).toFixed(2)
          )
        : null;

    const node: IndustryHierarchyNode = {
      macroSector: sample.macroSector,
      sector: sample.sector,
      industry: sample.industry,
      basicIndustries: Array.from(new Set(sorted.map((m) => m.basicIndustry))).slice(0, 6),
      slug,
      listedCount: sorted.length,
      quotedCount: quoted.length,
      aggregateMarketCapCr: hasMcap ? Number(mcapSum.toFixed(0)) : null,
      changePercent: changePctAvg,
      topPerformer: byChange[0]
        ? {
            symbol: byChange[0].primarySymbol,
            name: byChange[0].name,
            changePercent: byChange[0].changePercent!,
          }
        : null,
      worstPerformer:
        byChange.length > 1
          ? {
              symbol: byChange[byChange.length - 1].primarySymbol,
              name: byChange[byChange.length - 1].name,
              changePercent: byChange[byChange.length - 1].changePercent!,
            }
          : null,
    };

    const isBanking = /bank|financial|insurance/i.test(sample.industry);
    return {
      industry: node,
      benchmarkSymbol: bench.symbol,
      benchmarkName: bench.name,
      performanceSeries,
      gainers: byChange.filter((m) => (m.changePercent ?? 0) > 0).slice(0, 6),
      losers: [...byChange]
        .filter((m) => (m.changePercent ?? 0) < 0)
        .reverse()
        .slice(0, 6),
      constituents: sorted.slice(0, 150),
      fundamentalAggregates: {
        medianPe: computeMedian(quoted.map((m) => (m.pe && m.pe > 0 && m.pe < 250 ? m.pe : null))),
        medianPb: computeMedian(quoted.map((m) => (m.pb && m.pb > 0 && m.pb < 50 ? m.pb : null))),
        medianRoe: computeMedian(quoted.map((m) => m.roe)),
        totalMarketCapCr: hasMcap ? Number(mcapSum.toFixed(0)) : null,
        listedCompanies: sorted.length,
        quotedCompanies: quoted.length,
      },
      sectorMetricsNote: isBanking
        ? 'Financial entities in this industry are evaluated on P/B, ROE, ROA, and Net Interest Income rather than industrial EBITDA or working-capital ratios.'
        : 'Aggregate valuation medians and constituents are computed from quoted ordinary equities within this industry.',
      quality: {
        source: `Yahoo Finance (${bench.name}) + Listed Equity Directory`,
        reportingPeriod: 'Current Session & 6M Benchmark History',
        lastUpdated: new Date().toISOString(),
        frequency: 'Daily',
        unit: 'INR / Multiples / INR Crores',
        status: quoted.length > 0 ? 'Available' : 'Insufficient data',
      },
    };
  }

  public async getStockChart(
    identifier: string,
    period: StockChartPeriod = '1Y'
  ): Promise<StockChartResponse | null> {
    const rec = await securityMaster.findByIdentifier(identifier);
    if (!rec) return null;

    const specMap: Record<StockChartPeriod, { range: string; interval: string; intraday: boolean }> = {
      '1D': { range: '1d', interval: '5m', intraday: true },
      '1W': { range: '5d', interval: '15m', intraday: true },
      '1M': { range: '1mo', interval: '1d', intraday: false },
      '3M': { range: '3mo', interval: '1d', intraday: false },
      '6M': { range: '6mo', interval: '1d', intraday: false },
      '1Y': { range: '1y', interval: '1d', intraday: false },
      '3Y': { range: '3y', interval: '1wk', intraday: false },
      '5Y': { range: '5y', interval: '1wk', intraday: false },
      ALL: { range: 'max', interval: '1mo', intraday: false },
    };

    const spec = specMap[period] ?? specMap['1Y'];
    const bench = getSectorBenchmarkSymbol(rec.industry);

    const [stockRes, benchRes] = await Promise.all([
      fetchYahooChart(rec.yahooTicker, spec.range, spec.interval),
      fetchYahooChart(bench.symbol, spec.range, spec.interval),
    ]);

    const benchByKey = new Map<string, number>();
    if (benchRes?.timestamp && benchRes.indicators?.quote?.[0]?.close) {
      const bCloses = benchRes.indicators.quote[0].close;
      for (let i = 0; i < benchRes.timestamp.length; i += 1) {
        const tsSec = benchRes.timestamp[i];
        const cl = bCloses[i];
        if (typeof tsSec === 'number' && typeof cl === 'number' && Number.isFinite(cl)) {
          const key = spec.intraday
            ? String(tsSec)
            : new Date(tsSec * 1000).toISOString().slice(0, 10);
          benchByKey.set(key, Number(cl.toFixed(2)));
        }
      }
    }

    const points: StockChartPoint[] = [];
    const seenTimes = new Set<string>();
    const tsArr = stockRes?.timestamp ?? [];
    const q = stockRes?.indicators?.quote?.[0];

    if (q) {
      for (let i = 0; i < tsArr.length; i += 1) {
        const tsSec = tsArr[i];
        const close = q.close?.[i];
        if (typeof tsSec !== 'number' || typeof close !== 'number' || !Number.isFinite(close)) {
          continue;
        }
        const timeKey = spec.intraday
          ? String(tsSec)
          : new Date(tsSec * 1000).toISOString().slice(0, 10);
        if (seenTimes.has(timeKey)) continue;
        seenTimes.add(timeKey);

        const open = typeof q.open?.[i] === 'number' && Number.isFinite(q.open[i]!) ? q.open[i]! : close;
        const high = typeof q.high?.[i] === 'number' && Number.isFinite(q.high[i]!) ? q.high[i]! : close;
        const low = typeof q.low?.[i] === 'number' && Number.isFinite(q.low[i]!) ? q.low[i]! : close;
        const vol = typeof q.volume?.[i] === 'number' && Number.isFinite(q.volume[i]!) ? q.volume[i]! : null;

        points.push({
          time: timeKey,
          open: Number(open.toFixed(2)),
          high: Number(high.toFixed(2)),
          low: Number(low.toFixed(2)),
          close: Number(close.toFixed(2)),
          volume: vol,
          benchmarkClose: benchByKey.get(timeKey),
        });
      }
    }

    return {
      symbol: rec.primarySymbol,
      period,
      benchmarkSymbol: bench.symbol,
      benchmarkName: bench.name,
      points,
      status: points.length > 0 ? (isIndianMarketOpenIST() ? 'delayed' : 'closed') : 'unavailable',
      lastUpdated: new Date().toISOString(),
    };
  }

  public async getStockResearchProfile(identifier: string): Promise<StockResearchProfile | null> {
    const rec = await securityMaster.findByIdentifier(identifier);
    if (!rec) return null;

    const applyLiveUpstoxToProfile = (base: StockResearchProfile): StockResearchProfile => {
      const liveQuote = getLiveQuoteForStock({
        isin: base.security.isin,
        symbol: base.security.nseSymbol ?? base.security.primarySymbol,
      });
      if (!liveQuote || liveQuote.ltp === null) return base;

      const summary = getLiveFeedSummary();
      const livePrice = Number(liveQuote.ltp.toFixed(2));
      const livePrevClose =
        liveQuote.previousClose !== null && liveQuote.previousClose > 0
          ? Number(liveQuote.previousClose.toFixed(2))
          : base.marketMetrics.previousClose;
      const liveChangeAbs =
        liveQuote.changeAbs !== null
          ? Number(liveQuote.changeAbs.toFixed(2))
          : livePrevClose !== null
            ? Number((livePrice - livePrevClose).toFixed(2))
            : base.marketMetrics.changeAbs;
      const liveChangePct =
        liveQuote.changePercent !== null
          ? Number(liveQuote.changePercent.toFixed(2))
          : liveChangeAbs !== null && livePrevClose !== null && livePrevClose > 0
            ? Number(((liveChangeAbs / livePrevClose) * 100).toFixed(2))
            : base.marketMetrics.changePercent;
      const incomingTsMs =
        liveQuote.lastTradedTimeMs && liveQuote.lastTradedTimeMs > 0
          ? liveQuote.lastTradedTimeMs
          : liveQuote.feedTimestamp
            ? Date.parse(liveQuote.feedTimestamp)
            : NaN;
      const existingTsMs = base.marketMetrics.lastUpdated ? Date.parse(base.marketMetrics.lastUpdated) : NaN;
      if (
        base.marketMetrics.price !== null &&
        Number.isFinite(existingTsMs) &&
        existingTsMs > 0 &&
        (!Number.isFinite(incomingTsMs) || incomingTsMs < existingTsMs)
      ) {
        return base;
      }

      const liveUpdated =
        Number.isFinite(incomingTsMs) && incomingTsMs > 0
          ? new Date(incomingTsMs).toISOString()
          : base.marketMetrics.lastUpdated;
      const liveFeedStatus: DataFeedStatus =
        liveQuote.freshness === 'LIVE'
          ? 'live'
          : !summary.marketOpenIST || liveQuote.freshness === 'MARKET CLOSED'
            ? 'closed'
            : 'delayed';

      return {
        ...base,
        security: overlayLiveQuoteOnEquity(base.security),
        marketMetrics: {
          ...base.marketMetrics,
          price: livePrice,
          previousClose: livePrevClose,
          changeAbs: liveChangeAbs,
          changePercent: liveChangePct,
          feedStatus: liveFeedStatus,
          lastUpdated: liveUpdated,
        },
      };
    };

    const cached = profileCache.get(rec.isin);
    if (cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
      return applyLiveUpstoxToProfile(cached.data);
    }

    const [quoteMap, summary, ts, chartEvents] = await Promise.all([
      fetchYahooBatchQuotes([rec.yahooTicker]),
      fetchYahooQuoteSummary(rec.yahooTicker, [
        'assetProfile',
        'summaryDetail',
        'financialData',
        'defaultKeyStatistics',
        'incomeStatementHistory',
        'incomeStatementHistoryQuarterly',
        'majorHoldersBreakdown',
        'institutionOwnership',
        'fundOwnership',
        'calendarEvents',
      ]),
      fetchYahooFundamentalsTimeseries(rec.yahooTicker, ALL_TIMESERIES_KEYS),
      fetchYahooChart(rec.yahooTicker, '5y', '1wk', true),
    ]);

    const quote = quoteMap.get(rec.yahooTicker);
    const assetProfile = (summary?.assetProfile ?? {}) as Record<string, unknown>;
    const summaryDetail = (summary?.summaryDetail ?? {}) as Record<string, unknown>;
    const financialData = (summary?.financialData ?? {}) as Record<string, unknown>;
    const keyStats = (summary?.defaultKeyStatistics ?? {}) as Record<string, unknown>;
    const majorHolders = (summary?.majorHoldersBreakdown ?? {}) as Record<string, unknown>;
    const instOwnership = (summary?.institutionOwnership ?? {}) as { ownershipList?: Record<string, unknown>[] };
    const fundOwnership = (summary?.fundOwnership ?? {}) as { ownershipList?: Record<string, unknown>[] };
    const calendarEvents = (summary?.calendarEvents ?? {}) as Record<string, unknown>;

    const yahooSector = typeof assetProfile.sector === 'string' ? assetProfile.sector : undefined;
    const yahooIndustry = typeof assetProfile.industry === 'string' ? assetProfile.industry : undefined;
    const northmanConstituent = ALL_CONSTITUENTS.find((c) => c.symbol === rec.nseSymbol);

    const updatedCls = mapToNorthManIndustryHierarchy({
      companyName: rec.name,
      yahooSector,
      yahooIndustry,
      northmanSector: northmanConstituent?.sector,
      northmanIndexId: rec.northmanIndexId,
    });

    const isBankOrFinancial =
      /financial services/i.test(updatedCls.macroSector) ||
      /bank|insurance|nbfc|credit|capital markets/i.test(updatedCls.industry);

    // Compute core audited values in INR Crores for Ratio Suite
    const revenueCr =
      latestValCr(ts, 'annualOperatingRevenue', 'annualTotalRevenue') ??
      toCr(parseYahooField(financialData.totalRevenue));
    const grossProfitCr =
      latestValCr(ts, 'annualGrossProfit') ?? toCr(parseYahooField(financialData.grossProfits));
    const ebitdaCr =
      latestValCr(ts, 'annualEBITDA', 'annualNormalizedEBITDA') ??
      toCr(parseYahooField(financialData.ebitda));
    const ebitCr = latestValCr(ts, 'annualOperatingIncome', 'annualEBIT');
    const interestExpenseCr = latestValCr(ts, 'annualInterestExpense');
    const netInterestIncomeCr = latestValCr(ts, 'annualNetInterestIncome');
    const netIncomeCr = latestValCr(ts, 'annualNetIncome');
    const totalAssetsCr = latestValCr(ts, 'annualTotalAssets');
    const currentAssetsCr = latestValCr(ts, 'annualCurrentAssets');
    const currentLiabilitiesCr = latestValCr(ts, 'annualCurrentLiabilities');
    const stockholdersEquityCr = latestValCr(ts, 'annualStockholdersEquity');
    const totalDebtCr =
      latestValCr(ts, 'annualTotalDebt') ?? toCr(parseYahooField(financialData.totalDebt));
    const cashCr =
      latestValCr(ts, 'annualCashAndCashEquivalents', 'annualCashCashEquivalentsAndShortTermInvestments') ??
      toCr(parseYahooField(financialData.totalCash));
    const inventoryCr = latestValCr(ts, 'annualInventory');
    const receivablesCr = latestValCr(ts, 'annualAccountsReceivable');
    const payablesCr = latestValCr(ts, 'annualAccountsPayable');
    const costOfRevenueCr = latestValCr(ts, 'annualCostOfRevenue');

    const currentPrice =
      quote?.regularMarketPrice ?? parseYahooField(financialData.currentPrice) ?? rec.price;
    const marketCapCr =
      quote?.marketCap !== undefined
        ? toCr(quote.marketCap)
        : toCr(parseYahooField(summaryDetail.marketCap)) ?? rec.marketCapCr;
    const enterpriseValueCr = toCr(parseYahooField(keyStats.enterpriseValue));
    const trailingPe =
      quote?.trailingPE ?? parseYahooField(summaryDetail.trailingPE) ?? rec.pe;
    const priceToBook =
      quote?.priceToBook ?? parseYahooField(keyStats.priceToBook) ?? rec.pb;
    const divYieldRaw =
      quote?.trailingAnnualDividendYield ??
      quote?.dividendYield ??
      parseYahooField(summaryDetail.trailingAnnualDividendYield) ??
      parseYahooField(summaryDetail.dividendYield);
    const dividendYieldPct =
      divYieldRaw !== null
        ? Number((divYieldRaw > 1 ? divYieldRaw : divYieldRaw * 100).toFixed(2))
        : rec.dividendYield;

    const reportedRoePct = normalizePct(parseYahooField(financialData.returnOnEquity));
    const reportedRoaPct = normalizePct(parseYahooField(financialData.returnOnAssets));
    const reportedCurrentRatio = parseYahooField(financialData.currentRatio);
    const reportedQuickRatio = parseYahooField(financialData.quickRatio);
    const rawDte = parseYahooField(financialData.debtToEquity);
    const reportedDebtToEquity = rawDte !== null ? Number((rawDte / 100).toFixed(2)) : null;

    const ratioBlocks = computeFinancialRatioSuite({
      isFinancialSector: isBankOrFinancial,
      price: currentPrice !== null ? Number(currentPrice.toFixed(2)) : null,
      marketCapCr,
      enterpriseValueCr,
      trailingPe: trailingPe !== null ? Number(trailingPe.toFixed(2)) : null,
      priceToBook: priceToBook !== null ? Number(priceToBook.toFixed(2)) : null,
      dividendYieldPct,
      revenueCr,
      grossProfitCr,
      ebitdaCr,
      ebitCr,
      interestExpenseCr,
      netInterestIncomeCr,
      netIncomeCr,
      totalAssetsCr,
      currentAssetsCr,
      currentLiabilitiesCr,
      stockholdersEquityCr,
      totalDebtCr,
      cashAndEquivalentsCr: cashCr,
      inventoryCr,
      receivablesCr,
      payablesCr,
      costOfRevenueCr,
      reportedRoePct,
      reportedRoaPct,
      reportedCurrentRatio,
      reportedQuickRatio,
      reportedDebtToEquity,
      reportedGrossMarginPct: normalizePct(parseYahooField(financialData.grossMargins)),
      reportedOperatingMarginPct: normalizePct(parseYahooField(financialData.operatingMargins)),
      reportedEbitdaMarginPct: normalizePct(parseYahooField(financialData.ebitdaMargins)),
      reportedNetMarginPct: normalizePct(parseYahooField(financialData.profitMargins)),
    });

    const roeRatio = ratioBlocks[0].items.find((i) => i.key === 'roe')?.value ?? null;
    const roceRatio = ratioBlocks[0].items.find((i) => i.key === 'roce')?.value ?? null;
    const dteRatio = ratioBlocks[2].items.find((i) => i.key === 'debtToEquity')?.value ?? null;
    const revGrowthPct = normalizePct(parseYahooField(financialData.revenueGrowth));
    const earnGrowthPct = normalizePct(parseYahooField(financialData.earningsGrowth));

    // Persist enriched metrics back into Security Master so screener / directory improves organically
    if (quote) {
      securityMaster.mergeYahooQuoteIntoRecord(rec, quote, {
        yahooSector,
        yahooIndustry,
        roe: roeRatio,
        roce: roceRatio,
        debtToEquity: dteRatio,
        revenueGrowth: revGrowthPct,
        profitGrowth: earnGrowthPct,
      });
    } else if (yahooSector || yahooIndustry || roeRatio !== null || dteRatio !== null) {
      securityMaster.updateClassificationAndFundamentals(rec, {
        yahooSector,
        yahooIndustry,
        roe: roeRatio,
        roce: roceRatio,
        debtToEquity: dteRatio,
        revenueGrowth: revGrowthPct,
        profitGrowth: earnGrowthPct,
      });
    }

    // Build Peer Comparison (top 8 companies in same industry excluding target)
    const allRecords = securityMaster.getAllRecords();
    const peerCandidates = allRecords
      .filter((r) => r.industrySlug === rec.industrySlug && r.isin !== rec.isin)
      .sort(
        (a, b) =>
          (b.marketCapCr ?? -1) - (a.marketCapCr ?? -1) ||
          (a.northmanIndexId ? -1 : 1) - (b.northmanIndexId ? -1 : 1) ||
          a.name.localeCompare(b.name)
      )
      .slice(0, 8);

    await securityMaster.enrichRecordsWithQuotes(peerCandidates, true);

    // Fetch lightweight financialData summary for top 5 uncached peers in parallel
    await Promise.allSettled(
      peerCandidates.slice(0, 5).map(async (peer) => {
        const prev = peerFinancialSummaryCache.get(peer.isin);
        if (prev && Date.now() - prev.fetchedAt < 10 * 60 * 1000) return;
        const pSum = await fetchYahooQuoteSummary(peer.yahooTicker, ['financialData']);
        const pFd = (pSum?.financialData ?? {}) as Record<string, unknown>;
        const rev = toCr(parseYahooField(pFd.totalRevenue));
        const revGr = normalizePct(parseYahooField(pFd.revenueGrowth));
        const ebitdaM = normalizePct(parseYahooField(pFd.ebitdaMargins));
        const netM = normalizePct(parseYahooField(pFd.profitMargins));
        const roe = normalizePct(parseYahooField(pFd.returnOnEquity));
        const rawDtePeer = parseYahooField(pFd.debtToEquity);
        const dte = rawDtePeer !== null ? Number((rawDtePeer / 100).toFixed(2)) : null;

        peerFinancialSummaryCache.set(peer.isin, {
          fetchedAt: Date.now(),
          revenueCr: rev,
          revenueGrowthPct: revGr,
          ebitdaMarginPct: ebitdaM,
          netMarginPct: netM,
          roePct: roe,
          debtToEquity: dte,
        });
        securityMaster.updateClassificationAndFundamentals(peer, {
          roe,
          debtToEquity: dte,
          revenueGrowth: revGr,
        });
      })
    );

    const peerRows: PeerComparisonRow[] = peerCandidates.map((p) => {
      const f = peerFinancialSummaryCache.get(p.isin);
      return {
        symbol: p.primarySymbol,
        isin: p.isin,
        name: p.name,
        industry: p.industry,
        marketCapCr: p.marketCapCr,
        revenueCr: f?.revenueCr ?? null,
        revenueGrowthPct: f?.revenueGrowthPct ?? p.revenueGrowth,
        ebitdaMarginPct: f?.ebitdaMarginPct ?? null,
        netMarginPct: f?.netMarginPct ?? null,
        roePct: f?.roePct ?? p.roe,
        rocePct: p.roce,
        debtToEquity: f?.debtToEquity ?? p.debtToEquity,
        pe: p.pe,
        pb: p.pb,
      };
    });

    // Shareholding breakdown
    const insiderPctRaw = parseYahooField(majorHolders.insidersPercentHeld);
    const instPctRaw = parseYahooField(majorHolders.institutionsPercentHeld);
    const instFloatRaw = parseYahooField(majorHolders.institutionsFloatPercentHeld);
    const instCountRaw = parseYahooField(majorHolders.institutionsCount);
    const promoterPct = insiderPctRaw !== null ? Number((insiderPctRaw * 100).toFixed(2)) : null;
    const institutionsPct = instPctRaw !== null ? Number((instPctRaw * 100).toFixed(2)) : null;
    const publicAndOtherPct =
      promoterPct !== null && institutionsPct !== null
        ? Number(Math.max(0, 100 - promoterPct - institutionsPct).toFixed(2))
        : null;

    const mapHolder = (h: Record<string, unknown>): InstitutionalHolderRow => ({
      organization: typeof h.organization === 'string' ? h.organization : 'Disclosed Holder',
      pctHeld: parseYahooField(h.pctHeld) !== null ? Number((parseYahooField(h.pctHeld)! * 100).toFixed(2)) : null,
      shares: parseYahooField(h.position),
      reportDate: (h.reportDate as { fmt?: string } | undefined)?.fmt ?? null,
      pctChange: parseYahooField(h.pctChange) !== null ? Number((parseYahooField(h.pctChange)! * 100).toFixed(2)) : null,
    });

    const topInstitutions = (instOwnership.ownershipList ?? []).slice(0, 8).map(mapHolder);
    const topMutualFunds = (fundOwnership.ownershipList ?? []).slice(0, 8).map(mapHolder);

    // Corporate Actions (Dividends & Splits from 5y chart events)
    const actions: CorporateActionItem[] = [];
    const dividendsObj = chartEvents?.events?.dividends ?? {};
    for (const [k, d] of Object.entries(dividendsObj)) {
      if (typeof d?.date === 'number' && typeof d?.amount === 'number') {
        const exDate = new Date(d.date * 1000).toISOString().slice(0, 10);
        actions.push({
          id: `div-${k}`,
          type: 'Dividend',
          exDate,
          description: `Cash Dividend Declared`,
          valueText: `₹${d.amount.toFixed(2)} / share`,
          source: 'Exchange Corporate Action History',
        });
      }
    }
    const splitsObj = chartEvents?.events?.splits ?? {};
    for (const [k, s] of Object.entries(splitsObj)) {
      if (typeof s?.date === 'number') {
        const exDate = new Date(s.date * 1000).toISOString().slice(0, 10);
        actions.push({
          id: `spl-${k}`,
          type: 'Stock Split',
          exDate,
          description: `Equity Face-Value Split`,
          valueText: s.splitRatio || `${s.numerator ?? 1}:${s.denominator ?? 1}`,
          source: 'Exchange Corporate Action History',
        });
      }
    }
    actions.sort((a, b) => b.exDate.localeCompare(a.exDate));

    const exDivFmt = (calendarEvents.exDividendDate as { fmt?: string } | undefined)?.fmt ?? null;
    const divRate = parseYahooField(summaryDetail.dividendRate);

    // Description & HQ
    const description =
      typeof assetProfile.longBusinessSummary === 'string' && assetProfile.longBusinessSummary.trim().length > 0
        ? assetProfile.longBusinessSummary.trim()
        : null;
    const hqParts = [assetProfile.city, assetProfile.state, assetProfile.country].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    const headquarters = hqParts.length > 0 ? hqParts.join(', ') : null;
    const website = typeof assetProfile.website === 'string' ? assetProfile.website : null;
    const fullTimeEmployees =
      typeof assetProfile.fullTimeEmployees === 'number' && Number.isFinite(assetProfile.fullTimeEmployees)
        ? assetProfile.fullTimeEmployees
        : null;

    const activities: string[] = [];
    if (updatedCls.basicIndustry) activities.push(updatedCls.basicIndustry);
    if (yahooIndustry && yahooIndustry !== updatedCls.basicIndustry) activities.push(yahooIndustry);
    if (northmanConstituent?.category) activities.push(`NorthMan Category: ${northmanConstituent.category}`);

    const prevClose = quote?.regularMarketPreviousClose ?? parseYahooField(summaryDetail.previousClose) ?? rec.previousClose;
    const changeAbs =
      quote?.regularMarketChange !== undefined
        ? Number(quote.regularMarketChange.toFixed(2))
        : currentPrice !== null && prevClose !== null
          ? Number((currentPrice - prevClose).toFixed(2))
          : rec.changeAbs;
    const changePercent =
      quote?.regularMarketChangePercent !== undefined
        ? Number(quote.regularMarketChangePercent.toFixed(2))
        : changeAbs !== null && prevClose !== null && prevClose > 0
          ? Number(((changeAbs / prevClose) * 100).toFixed(2))
          : rec.changePercent;

    const standaloneAvailabilityNote =
      'Standalone Indian Accounting Standards (Ind AS) filings are currently unavailable because upstream fundamental feeds distribute Consolidated financial statements only. Direct NSE/BSE XBRL standalone ingestion is required to populate standalone tabs.';

    const profile: StockResearchProfile = {
      security: { ...rec },
      companyProfile: {
        description,
        activities,
        segments: [updatedCls.macroSector, updatedCls.sector, updatedCls.industry],
        headquarters,
        website,
        fullTimeEmployees,
        incorporationOrListing: rec.listingDate ? `Listed on NSE: ${rec.listingDate}` : null,
        isBankOrFinancial,
        quality: {
          source: description ? 'Yahoo Finance Company Asset Profile + NSE/BSE Security Master' : 'NSE/BSE Security Master',
          reportingPeriod: 'Current Corporate Profile',
          lastUpdated: new Date().toISOString(),
          frequency: 'Periodic Master Sync',
          unit: 'Corporate Metadata',
          status: description ? 'Available' : 'Insufficient data',
        },
      },
      marketMetrics: {
        price: currentPrice !== null ? Number(currentPrice.toFixed(2)) : null,
        changeAbs,
        changePercent,
        previousClose: prevClose !== null ? Number(prevClose.toFixed(2)) : null,
        open:
          quote?.regularMarketOpen ??
          parseYahooField(summaryDetail.open) ??
          null,
        dayHigh:
          quote?.regularMarketDayHigh ??
          parseYahooField(summaryDetail.dayHigh) ??
          null,
        dayLow:
          quote?.regularMarketDayLow ??
          parseYahooField(summaryDetail.dayLow) ??
          null,
        marketCapCr,
        enterpriseValueCr,
        week52High:
          quote?.fiftyTwoWeekHigh ??
          parseYahooField(summaryDetail.fiftyTwoWeekHigh) ??
          rec.week52High,
        week52Low:
          quote?.fiftyTwoWeekLow ??
          parseYahooField(summaryDetail.fiftyTwoWeekLow) ??
          rec.week52Low,
        volume:
          quote?.regularMarketVolume ??
          parseYahooField(summaryDetail.volume) ??
          rec.volume,
        avgVolume:
          quote?.averageDailyVolume3Month ??
          parseYahooField(summaryDetail.averageVolume) ??
          null,
        beta: parseYahooField(keyStats.beta),
        epsTtm:
          quote?.epsTrailingTwelveMonths ??
          parseYahooField(keyStats.trailingEps) ??
          null,
        bookValuePerShare:
          quote?.bookValue ??
          parseYahooField(keyStats.bookValue) ??
          null,
        feedStatus:
          currentPrice !== null
            ? isIndianMarketOpenIST()
              ? 'delayed'
              : 'closed'
            : 'unavailable',
        lastUpdated:
          typeof quote?.regularMarketTime === 'number' &&
          Number.isFinite(quote.regularMarketTime) &&
          quote.regularMarketTime > 1_000_000_000
            ? new Date(quote.regularMarketTime * 1000).toISOString()
            : rec.quoteUpdatedAt ?? '',
      },
      statements: {
        consolidatedAnnualIncome: mergeSummaryFallbackIntoAnnualIncome(ts, summary, isBankOrFinancial),
        consolidatedQuarterlyIncome: buildQuarterlyIncomeStatement(ts, summary, isBankOrFinancial),
        consolidatedAnnualBalance: buildBalanceSheet(ts, 'Annual', isBankOrFinancial),
        consolidatedQuarterlyBalance: buildBalanceSheet(ts, 'Quarterly', isBankOrFinancial),
        consolidatedAnnualCashflow: buildCashFlowStatement(ts, 'Annual'),
        consolidatedQuarterlyCashflow: buildCashFlowStatement(ts, 'Quarterly'),
        standaloneAvailabilityNote,
      },
      ratios: {
        isFinancialSector: isBankOrFinancial,
        groups: ratioBlocks,
        quality: {
          source: 'Audited Consolidated Filings & Live Market Quotes',
          reportingPeriod: 'Trailing 12M / Latest Annual Filing',
          lastUpdated: new Date().toISOString(),
          frequency: 'Quarterly',
          unit: '%, Multiples (x), Days',
          status: ratioBlocks[0].items.some((i) => i.value !== null) ? 'Available' : 'Insufficient data',
        },
      },
      valuation: {
        currentMultiples: ratioBlocks[1].items,
        peerBenchmarks: {
          peerCount: peerRows.length,
          medianPe: computeMedian(peerRows.map((r) => (r.pe && r.pe > 0 && r.pe < 250 ? r.pe : null))),
          medianPb: computeMedian(peerRows.map((r) => (r.pb && r.pb > 0 && r.pb < 50 ? r.pb : null))),
          medianDivYield: computeMedian(peerCandidates.map((p) => p.dividendYield)),
          industryName: updatedCls.industry,
        },
        historicalRangeNote:
          'Historical 3Y/5Y trailing P/E and EV/EBITDA bands require point-in-time historical EPS & share count timeseries and are marked unavailable rather than approximated.',
        quality: {
          source: 'Exchange Quotes & Industry Peer Medians',
          reportingPeriod: 'Current Market Multiples',
          lastUpdated: new Date().toISOString(),
          frequency: 'Daily',
          unit: 'Multiples (x) / %',
          status: trailingPe !== null || priceToBook !== null ? 'Available' : 'Insufficient data',
        },
      },
      shareholding: {
        promoterPct,
        institutionsPct,
        institutionsFloatPct: instFloatRaw !== null ? Number((instFloatRaw * 100).toFixed(2)) : null,
        institutionsCount: instCountRaw !== null ? Math.round(instCountRaw) : null,
        publicAndOtherPct,
        topInstitutions,
        topMutualFunds,
        historicalAvailabilityNote:
          'Quarter-by-quarter FII/DII/Promoter shareholding timeseries requires SEBI Regulation 31 XBRL filing ingestion; current ownership breakdown and top disclosed institutional/mutual fund holders are shown below.',
        pledgeAvailabilityNote:
          'Promoter share pledge / encumbrance disclosures under SAST Regulations require exchange filing ingestion and are currently unavailable.',
        quality: {
          source: 'Yahoo Finance Institutional & Insider Ownership Registry',
          reportingPeriod: topInstitutions[0]?.reportDate ? `As of ${topInstitutions[0].reportDate}` : 'Latest Disclosed',
          lastUpdated: new Date().toISOString(),
          frequency: 'Quarterly',
          unit: '% of Share Capital',
          status: promoterPct !== null || institutionsPct !== null || topInstitutions.length > 0 ? 'Available' : 'Insufficient data',
        },
      },
      peers: {
        industryName: updatedCls.industry,
        rows: peerRows,
        quality: {
          source: 'NorthMan Industry Peers + Financial Summaries',
          reportingPeriod: 'Current Session',
          lastUpdated: new Date().toISOString(),
          frequency: 'Daily',
          unit: 'INR Crores / % / Multiples',
          status: peerRows.length > 0 ? 'Available' : 'Insufficient data',
        },
      },
      corporateActions: {
        events: actions,
        upcomingExDividendDate: exDivFmt,
        upcomingDividendRate: divRate,
        bonusRightsBuybackNote:
          '5-year Cash Dividend and Stock Split events are synced from historical exchange action logs. Bonus issues, rights issues, buybacks, and board meeting PDF circulars require NSE/BSE corporate announcements feeds.',
        quality: {
          source: 'Historical Exchange Dividend & Split Registry',
          reportingPeriod: 'Trailing 5 Years',
          lastUpdated: new Date().toISOString(),
          frequency: 'Event-Driven',
          unit: 'INR per Share / Split Ratio',
          status: actions.length > 0 || exDivFmt !== null ? 'Available' : 'Insufficient data',
        },
      },
      operatingMetrics: buildOperatingMetrics({
        industry: updatedCls.industry,
        isBank: isBankOrFinancial,
        ts,
        fullTimeEmployees,
        summary,
      }),
      riskRay: {
        status: 'In Development',
        applicableLayerCount: 8,
        note: `No synthetic RiskRay scores are generated. Structural factor mapping across Market, Financial, Valuation, Governance, Business, Regulatory, Macro, and Capital layers for ${rec.name} is prepared for engine activation.`,
      },
    };

    profileCache.set(rec.isin, { fetchedAt: Date.now(), data: profile });
    return applyLiveUpstoxToProfile(profile);
  }
}

export const equityResearchService = new EquityResearchService();
