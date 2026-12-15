import type {
  IndianEquitySummary,
  RatioCategoryBlock,
  RatioItem,
  StockUniverseQuery,
} from '../types/equity.ts';

/**
 * Yahoo Finance sometimes emits `{ raw: 0, fmt: null }` when an audited filing field
 * is not disclosed. Missing fields must NEVER be coerced to 0.
 */
export function parseYahooField(obj: unknown): number | null {
  if (typeof obj === 'number') {
    return Number.isFinite(obj) ? obj : null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as { raw?: unknown; fmt?: unknown };
  if (typeof rec.raw !== 'number' || !Number.isFinite(rec.raw)) return null;
  if (rec.raw === 0 && (rec.fmt === null || rec.fmt === undefined || rec.fmt === '')) {
    return null;
  }
  return rec.raw;
}

export function safeDivide(numerator: number | null | undefined, denominator: number | null | undefined): number | null {
  if (
    numerator === null ||
    numerator === undefined ||
    denominator === null ||
    denominator === undefined ||
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator === 0
  ) {
    return null;
  }
  const out = numerator / denominator;
  return Number.isFinite(out) ? out : null;
}

export function computeMedian(values: (number | null | undefined)[]): number | null {
  const nums = values
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2 === 0) {
    return Number(((nums[mid - 1] + nums[mid]) / 2).toFixed(2));
  }
  return Number(nums[mid].toFixed(2));
}

export interface FinancialRatioInput {
  isFinancialSector: boolean;
  price: number | null;
  marketCapCr: number | null;
  enterpriseValueCr: number | null;
  trailingPe: number | null;
  priceToBook: number | null;
  dividendYieldPct: number | null;

  // Audited / LTM figures in INR Crores
  revenueCr: number | null;
  grossProfitCr: number | null;
  ebitdaCr: number | null;
  ebitCr: number | null;
  interestExpenseCr: number | null;
  netInterestIncomeCr?: number | null;
  netIncomeCr: number | null;
  totalAssetsCr: number | null;
  currentAssetsCr: number | null;
  currentLiabilitiesCr: number | null;
  stockholdersEquityCr: number | null;
  totalDebtCr: number | null;
  cashAndEquivalentsCr: number | null;
  inventoryCr: number | null;
  receivablesCr: number | null;
  payablesCr: number | null;
  costOfRevenueCr: number | null;

  // Direct API percentage/ratio overrides when filing fields are absent
  reportedRoePct?: number | null;
  reportedRoaPct?: number | null;
  reportedCurrentRatio?: number | null;
  reportedQuickRatio?: number | null;
  reportedDebtToEquity?: number | null;
  reportedGrossMarginPct?: number | null;
  reportedOperatingMarginPct?: number | null;
  reportedEbitdaMarginPct?: number | null;
  reportedNetMarginPct?: number | null;
}

function fmtMetric(
  val: number | null,
  suffix: string,
  decimals = 2
): { formatted: string; status: RatioItem['status'] } {
  if (val === null || !Number.isFinite(val)) {
    return { formatted: 'Unavailable', status: 'Insufficient data' };
  }
  return { formatted: `${val.toFixed(decimals)}${suffix}`, status: 'Available' };
}

function makeRatio(
  key: string,
  label: string,
  val: number | null,
  unit: string,
  methodology: string,
  decimals = 2,
  notApplicableReason?: string
): RatioItem {
  if (notApplicableReason) {
    return {
      key,
      label,
      value: null,
      formatted: 'N/A',
      unit,
      status: 'Not applicable',
      methodology: notApplicableReason,
    };
  }
  const { formatted, status } = fmtMetric(val, unit === '%' ? '%' : unit === 'x' ? 'x' : unit === 'days' ? ' d' : '', decimals);
  return {
    key,
    label,
    value: val !== null && Number.isFinite(val) ? Number(val.toFixed(decimals)) : null,
    formatted,
    unit,
    status,
    methodology,
  };
}

export function computeFinancialRatioSuite(input: FinancialRatioInput): RatioCategoryBlock[] {
  const isBank = input.isFinancialSector;

  const grossMarginPct =
    safeDivide(input.grossProfitCr, input.revenueCr) !== null
      ? safeDivide(input.grossProfitCr, input.revenueCr)! * 100
      : input.reportedGrossMarginPct ?? null;

  const operatingMarginPct =
    safeDivide(input.ebitCr, input.revenueCr) !== null
      ? safeDivide(input.ebitCr, input.revenueCr)! * 100
      : input.reportedOperatingMarginPct ?? null;

  const ebitdaMarginPct =
    safeDivide(input.ebitdaCr, input.revenueCr) !== null
      ? safeDivide(input.ebitdaCr, input.revenueCr)! * 100
      : input.reportedEbitdaMarginPct ?? null;

  const netMarginPct =
    safeDivide(input.netIncomeCr, input.revenueCr) !== null
      ? safeDivide(input.netIncomeCr, input.revenueCr)! * 100
      : input.reportedNetMarginPct ?? null;

  const roePct =
    safeDivide(input.netIncomeCr, input.stockholdersEquityCr) !== null
      ? safeDivide(input.netIncomeCr, input.stockholdersEquityCr)! * 100
      : input.reportedRoePct ?? null;

  const roaPct =
    safeDivide(input.netIncomeCr, input.totalAssetsCr) !== null
      ? safeDivide(input.netIncomeCr, input.totalAssetsCr)! * 100
      : input.reportedRoaPct ?? null;

  const capitalEmployedCr =
    input.totalAssetsCr !== null && input.currentLiabilitiesCr !== null
      ? input.totalAssetsCr - input.currentLiabilitiesCr
      : input.stockholdersEquityCr !== null && input.totalDebtCr !== null
        ? input.stockholdersEquityCr + input.totalDebtCr
        : null;

  const rocePct =
    !isBank && input.ebitCr !== null && capitalEmployedCr !== null && capitalEmployedCr > 0
      ? (input.ebitCr / capitalEmployedCr) * 100
      : null;

  const netDebtCr =
    input.totalDebtCr !== null && input.cashAndEquivalentsCr !== null
      ? input.totalDebtCr - input.cashAndEquivalentsCr
      : null;

  const evToEbitda = !isBank ? safeDivide(input.enterpriseValueCr, input.ebitdaCr) : null;
  const evToSales = !isBank ? safeDivide(input.enterpriseValueCr, input.revenueCr) : null;
  const priceToSales = safeDivide(input.marketCapCr, input.revenueCr);
  const earningsYieldPct =
    input.trailingPe !== null && input.trailingPe > 0 ? (1 / input.trailingPe) * 100 : null;

  const debtToEquity =
    safeDivide(input.totalDebtCr, input.stockholdersEquityCr) !== null
      ? safeDivide(input.totalDebtCr, input.stockholdersEquityCr)!
      : input.reportedDebtToEquity ?? null;

  const netDebtToEbitda = !isBank ? safeDivide(netDebtCr, input.ebitdaCr) : null;
  const interestCoverage = !isBank ? safeDivide(input.ebitCr, input.interestExpenseCr) : null;
  const debtToAssets = safeDivide(input.totalDebtCr, input.totalAssetsCr);

  const currentRatio = !isBank
    ? safeDivide(input.currentAssetsCr, input.currentLiabilitiesCr) ?? input.reportedCurrentRatio ?? null
    : null;

  const quickAssetsCr =
    input.currentAssetsCr !== null && input.inventoryCr !== null
      ? input.currentAssetsCr - input.inventoryCr
      : null;

  const quickRatio = !isBank
    ? safeDivide(quickAssetsCr, input.currentLiabilitiesCr) ?? input.reportedQuickRatio ?? null
    : null;

  const cashRatio = !isBank
    ? safeDivide(input.cashAndEquivalentsCr, input.currentLiabilitiesCr)
    : null;

  const assetTurnover = !isBank ? safeDivide(input.revenueCr, input.totalAssetsCr) : null;
  const inventoryTurnover = !isBank ? safeDivide(input.costOfRevenueCr, input.inventoryCr) : null;
  const receivableDays =
    !isBank && input.receivablesCr !== null && input.revenueCr !== null && input.revenueCr > 0
      ? (input.receivablesCr / input.revenueCr) * 365
      : null;
  const inventoryDays =
    !isBank && input.inventoryCr !== null && input.costOfRevenueCr !== null && input.costOfRevenueCr > 0
      ? (input.inventoryCr / input.costOfRevenueCr) * 365
      : null;
  const payableDays =
    !isBank && input.payablesCr !== null && input.costOfRevenueCr !== null && input.costOfRevenueCr > 0
      ? (input.payablesCr / input.costOfRevenueCr) * 365
      : null;
  const cashConversionCycle =
    receivableDays !== null && inventoryDays !== null && payableDays !== null
      ? receivableDays + inventoryDays - payableDays
      : null;

  const nimProxyPct =
    isBank && input.netInterestIncomeCr !== undefined && input.netInterestIncomeCr !== null && input.totalAssetsCr !== null && input.totalAssetsCr > 0
      ? (input.netInterestIncomeCr / input.totalAssetsCr) * 100
      : null;

  return [
    {
      category: 'Profitability',
      items: [
        makeRatio('roe', 'Return on Equity (ROE)', roePct, '%', 'Net Profit / Shareholders Equity'),
        makeRatio(
          'roce',
          'Return on Capital Employed (ROCE)',
          rocePct,
          '%',
          'EBIT / (Total Assets - Current Liabilities)',
          2,
          isBank ? 'ROCE is omitted for banks/NBFCs because customer deposits constitute operating funding rather than industrial capital.' : undefined
        ),
        makeRatio('roa', 'Return on Assets (ROA)', roaPct, '%', 'Net Profit / Total Assets'),
        makeRatio(
          'grossMargin',
          isBank ? 'Net Interest / Assets (Derived)' : 'Gross Profit Margin',
          isBank ? nimProxyPct : grossMarginPct,
          '%',
          isBank ? 'Net Interest Income / Total Assets' : 'Gross Profit / Revenue from Operations'
        ),
        makeRatio(
          'operatingMargin',
          'Operating Margin (EBIT %)',
          operatingMarginPct,
          '%',
          'Operating Income / Revenue',
          2,
          isBank ? 'Operating margin is replaced by NII & cost-to-income analysis for banking entities.' : undefined
        ),
        makeRatio(
          'ebitdaMargin',
          'EBITDA Margin',
          ebitdaMarginPct,
          '%',
          'EBITDA / Revenue',
          2,
          isBank ? 'EBITDA is not structurally meaningful for financial intermediaries.' : undefined
        ),
        makeRatio('netMargin', 'Net Profit Margin', netMarginPct, '%', 'Profit After Tax / Revenue'),
      ],
    },
    {
      category: 'Valuation',
      items: [
        makeRatio('pe', 'Price / Earnings (P/E)', input.trailingPe, 'x', 'Current Price / Trailing 12M EPS'),
        makeRatio('pb', 'Price / Book Value (P/B)', input.priceToBook, 'x', 'Market Capitalisation / Book Value of Equity'),
        makeRatio(
          'evEbitda',
          'EV / EBITDA',
          evToEbitda,
          'x',
          'Enterprise Value / Trailing EBITDA',
          2,
          isBank ? 'EV/EBITDA is not applicable to banks/NBFCs where debt is raw inventory.' : undefined
        ),
        makeRatio(
          'evSales',
          'EV / Sales',
          evToSales,
          'x',
          'Enterprise Value / Revenue',
          2,
          isBank ? 'EV/Sales is not applicable to financial lenders.' : undefined
        ),
        makeRatio('priceToSales', 'Price / Sales', priceToSales, 'x', 'Market Capitalisation / Annual Revenue'),
        makeRatio('dividendYield', 'Dividend Yield', input.dividendYieldPct, '%', 'Annual Dividend per Share / Current Price'),
        makeRatio('earningsYield', 'Earnings Yield', earningsYieldPct, '%', 'Trailing EPS / Current Price (1 / P/E)'),
      ],
    },
    {
      category: 'Leverage & Solvency',
      items: [
        makeRatio('debtToEquity', 'Debt / Equity', debtToEquity, 'x', 'Total Borrowings / Shareholders Equity'),
        makeRatio(
          'netDebtEbitda',
          'Net Debt / EBITDA',
          netDebtToEbitda,
          'x',
          '(Total Debt - Cash & Equivalents) / EBITDA',
          2,
          isBank ? 'Net Debt/EBITDA is not applicable to banking balance sheets.' : undefined
        ),
        makeRatio(
          'interestCoverage',
          'Interest Coverage Ratio',
          interestCoverage,
          'x',
          'EBIT / Finance Costs',
          2,
          isBank ? 'Interest expense is core cost of funds for banks rather than corporate debt service.' : undefined
        ),
        makeRatio('debtToAssets', 'Total Debt / Assets', debtToAssets, 'x', 'Total Borrowings / Total Assets'),
      ],
    },
    {
      category: 'Liquidity',
      items: [
        makeRatio(
          'currentRatio',
          'Current Ratio',
          currentRatio,
          'x',
          'Current Assets / Current Liabilities',
          2,
          isBank ? 'Banks follow RBI CRR/SLR/LCR liquidity norms instead of working-capital current ratio.' : undefined
        ),
        makeRatio(
          'quickRatio',
          'Quick Ratio',
          quickRatio,
          'x',
          '(Current Assets - Inventory) / Current Liabilities',
          2,
          isBank ? 'Not applicable to financial institutions.' : undefined
        ),
        makeRatio(
          'cashRatio',
          'Cash Ratio',
          cashRatio,
          'x',
          'Cash & Equivalents / Current Liabilities',
          2,
          isBank ? 'Not applicable to financial institutions.' : undefined
        ),
      ],
    },
    {
      category: 'Efficiency',
      items: [
        makeRatio(
          'assetTurnover',
          'Asset Turnover',
          assetTurnover,
          'x',
          'Revenue / Total Assets',
          2,
          isBank ? 'Replaced by Credit-to-Deposit & Yield-on-Assets in banking operating metrics.' : undefined
        ),
        makeRatio(
          'inventoryTurnover',
          'Inventory Turnover',
          inventoryTurnover,
          'x',
          'Cost of Revenue / Inventory',
          2,
          isBank ? 'Banks do not hold physical inventory.' : undefined
        ),
        makeRatio('receivableDays', 'Receivable Days', receivableDays, 'days', '(Receivables / Revenue) × 365', 0, isBank ? 'Not applicable to banks.' : undefined),
        makeRatio('inventoryDays', 'Inventory Days', inventoryDays, 'days', '(Inventory / Cost of Revenue) × 365', 0, isBank ? 'Not applicable to banks.' : undefined),
        makeRatio('payableDays', 'Payable Days', payableDays, 'days', '(Payables / Cost of Revenue) × 365', 0, isBank ? 'Not applicable to banks.' : undefined),
        makeRatio('ccc', 'Cash Conversion Cycle', cashConversionCycle, 'days', 'Receivable Days + Inventory Days - Payable Days', 0, isBank ? 'Not applicable to banks.' : undefined),
      ],
    },
  ];
}

export function filterAndSortUniverseStocks(
  items: IndianEquitySummary[],
  query: StockUniverseQuery
): IndianEquitySummary[] {
  const q = query.q?.trim().toLowerCase() ?? '';
  const statusMode = query.status ?? 'ActiveOnly';

  const filtered = items.filter((item) => {
    if (statusMode === 'ActiveOnly' && (item.listingStatus === 'Suspended' || item.listingStatus === 'Delisted')) {
      return false;
    }

    if (q) {
      const hitName = item.name.toLowerCase().includes(q);
      const hitNse = item.nseSymbol?.toLowerCase().includes(q) ?? false;
      const hitBseCode = item.bseCode?.toLowerCase().includes(q) ?? false;
      const hitBseSym = item.bseSymbol?.toLowerCase().includes(q) ?? false;
      const hitIsin = item.isin.toLowerCase().includes(q);
      if (!hitName && !hitNse && !hitBseCode && !hitBseSym && !hitIsin) {
        return false;
      }
    }

    if (query.exchange && query.exchange !== 'All') {
      if (query.exchange === 'NSE' && item.exchanges !== 'NSE' && item.exchanges !== 'Both') return false;
      if (query.exchange === 'BSE' && item.exchanges !== 'BSE' && item.exchanges !== 'Both') return false;
      if (query.exchange === 'Both' && item.exchanges !== 'Both') return false;
    }

    if (query.segment && query.segment !== 'All' && item.marketSegment !== query.segment) return false;
    if (query.macroSector && query.macroSector !== 'All' && item.macroSector !== query.macroSector) return false;
    if (query.sector && query.sector !== 'All' && item.sector !== query.sector) return false;
    if (query.industry && query.industry !== 'All' && item.industry !== query.industry) return false;
    if (query.mcapCategory && query.mcapCategory !== 'All' && item.marketCapCategory !== query.mcapCategory) return false;

    if (query.movement === 'Gainers' && (item.changePercent === null || item.changePercent <= 0)) return false;
    if (query.movement === 'Losers' && (item.changePercent === null || item.changePercent >= 0)) return false;

    if (query.minPrice !== undefined && (item.price === null || item.price < query.minPrice)) return false;
    if (query.maxPrice !== undefined && (item.price === null || item.price > query.maxPrice)) return false;
    if (query.maxPe !== undefined && (item.pe === null || item.pe <= 0 || item.pe > query.maxPe)) return false;
    if (query.maxPb !== undefined && (item.pb === null || item.pb <= 0 || item.pb > query.maxPb)) return false;
    if (query.minRoe !== undefined && (item.roe === null || item.roe < query.minRoe)) return false;
    if (query.maxDebtToEquity !== undefined && (item.debtToEquity === null || item.debtToEquity > query.maxDebtToEquity)) return false;
    if (query.minDivYield !== undefined && (item.dividendYield === null || item.dividendYield < query.minDivYield)) return false;
    if (query.minRevGrowth !== undefined && (item.revenueGrowth === null || item.revenueGrowth < query.minRevGrowth)) return false;

    return true;
  });

  const sortBy = query.sortBy ?? 'marketCapCr';
  const sortDir = query.sortDir ?? 'desc';
  const dirMult = sortDir === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    // Exact symbol / BSE code match floats to top when searching
    if (q) {
      const aExact =
        a.primarySymbol.toLowerCase() === q ||
        a.nseSymbol?.toLowerCase() === q ||
        a.bseCode?.toLowerCase() === q ||
        a.isin.toLowerCase() === q;
      const bExact =
        b.primarySymbol.toLowerCase() === q ||
        b.nseSymbol?.toLowerCase() === q ||
        b.bseCode?.toLowerCase() === q ||
        b.isin.toLowerCase() === q;
      if (aExact !== bExact) return aExact ? -1 : 1;
    }

    if (sortBy === 'name' || sortBy === 'primarySymbol' || sortBy === 'industry' || sortBy === 'exchange') {
      const av = sortBy === 'exchange' ? a.exchanges : a[sortBy];
      const bv = sortBy === 'exchange' ? b.exchanges : b[sortBy];
      return av.localeCompare(bv) * dirMult;
    }

    const av = a[sortBy];
    const bv = b[sortBy];
    if (av === null && bv === null) {
      return a.name.localeCompare(b.name);
    }
    if (av === null) return 1; // Push unquoted rows cleanly below quoted rows regardless of asc/desc
    if (bv === null) return -1;
    if (av === bv) return a.name.localeCompare(b.name);
    return (av - bv) * dirMult;
  });

  return filtered;
}
