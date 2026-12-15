import type { HistoricalFxPoint, IndianIndexPerformanceStats } from '../types/global.ts';
import type { FinancialLineItem, StockChartPoint } from '../types/equity.ts';
import { formatIndianNumber, formatInternationalNumber } from './formatters.ts';

const CURRENCY_SYMBOL_MAP: Record<string, string> = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CHF: 'CHF ',
  CAD: 'C$',
  AUD: 'A$',
  HKD: 'HK$',
  SGD: 'S$',
  SEK: 'SEK ',
  DKK: 'DKK ',
  NOK: 'NOK ',
  KRW: '₩',
  CNY: '¥',
};

export function getCurrencySymbol(currency: string): string {
  const code = (currency || 'USD').toUpperCase();
  return CURRENCY_SYMBOL_MAP[code] ?? `${code} `;
}

export function formatCurrencyAmount(
  value: number | null | undefined,
  currency = 'USD',
  numberFormat: 'indian' | 'international' = 'international',
  decimals?: number
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unavailable';
  const code = (currency || 'USD').toUpperCase();
  const resolvedDecimals = decimals ?? (code === 'JPY' || code === 'KRW' ? 0 : 2);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const useIndianDigits = code === 'INR' && numberFormat === 'indian';
  const formatted = useIndianDigits
    ? formatIndianNumber(abs, resolvedDecimals)
    : formatInternationalNumber(abs, resolvedDecimals);
  return `${sign}${getCurrencySymbol(code)}${formatted}`;
}

export function formatInrEquivalent(
  inrAmount: number | null | undefined,
  numberFormat: 'indian' | 'international' = 'indian',
  decimals = 2,
  prefixApprox = true
): string {
  if (inrAmount === null || inrAmount === undefined || !Number.isFinite(inrAmount)) {
    return 'INR Unavailable';
  }
  const formatted = formatCurrencyAmount(inrAmount, 'INR', numberFormat, decimals);
  return prefixApprox ? `≈ ${formatted}` : formatted;
}

export function formatCompactMarketCap(
  rawAmount: number | null | undefined,
  currency = 'USD',
  numberFormat: 'indian' | 'international' = 'international'
): string {
  if (rawAmount === null || rawAmount === undefined || !Number.isFinite(rawAmount) || rawAmount <= 0) {
    return 'Unavailable';
  }
  const code = (currency || 'USD').toUpperCase();
  if (code === 'INR') {
    const cr = rawAmount / 1e7;
    const formatted =
      numberFormat === 'indian'
        ? formatIndianNumber(cr, 0)
        : formatInternationalNumber(cr, 0);
    return `₹${formatted} Cr`;
  }
  const sym = getCurrencySymbol(code);
  if (rawAmount >= 1e12) return `${sym}${(rawAmount / 1e12).toFixed(2)}T`;
  if (rawAmount >= 1e9) return `${sym}${(rawAmount / 1e9).toFixed(2)}B`;
  if (rawAmount >= 1e6) return `${sym}${(rawAmount / 1e6).toFixed(1)}M`;
  return `${sym}${formatInternationalNumber(rawAmount, 0)}`;
}

export function convertAmountToInr(
  amount: number | null | undefined,
  fxRateToInr: number | null | undefined
): number | null {
  if (
    amount === null ||
    amount === undefined ||
    fxRateToInr === null ||
    fxRateToInr === undefined ||
    !Number.isFinite(amount) ||
    !Number.isFinite(fxRateToInr) ||
    fxRateToInr <= 0
  ) {
    return null;
  }
  return Number((amount * fxRateToInr).toFixed(2));
}

export function convertRawMarketCapToInrCr(
  rawMarketCap: number | null | undefined,
  fxRateToInr: number | null | undefined
): number | null {
  if (
    rawMarketCap === null ||
    rawMarketCap === undefined ||
    fxRateToInr === null ||
    fxRateToInr === undefined ||
    !Number.isFinite(rawMarketCap) ||
    !Number.isFinite(fxRateToInr) ||
    rawMarketCap <= 0 ||
    fxRateToInr <= 0
  ) {
    return null;
  }
  return Number(((rawMarketCap * fxRateToInr) / 1e7).toFixed(2));
}

function toIsoDate(rawTime: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(rawTime)) {
    return rawTime.slice(0, 10);
  }
  if (/^\d+$/.test(rawTime)) {
    const ms = Number(rawTime) * 1000;
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }
  const parsed = Date.parse(rawTime);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return rawTime;
}

export interface HistoricalInrSeriesResult {
  pointsInr: Array<
    StockChartPoint & {
      closeInr: number | null;
      fxRateAtDate: number | null;
    }
  >;
  originalReturnPct: number | null;
  inrReturnPct: number | null;
  fxImpactPct: number | null;
  startFxRate: number | null;
  endFxRate: number | null;
  alignedCount: number;
}

/**
 * Converts a historical equity price series into date-matched INR values
 * using historical FX rates (causal backward lookup on market holidays — never future FX,
 * never applying a single today's spot FX backwards).
 */
export function computeHistoricalInrSeries(
  points: StockChartPoint[],
  fxPoints: HistoricalFxPoint[]
): HistoricalInrSeriesResult {
  if (points.length === 0) {
    return {
      pointsInr: [],
      originalReturnPct: null,
      inrReturnPct: null,
      fxImpactPct: null,
      startFxRate: null,
      endFxRate: null,
      alignedCount: 0,
    };
  }

  const sortedFx = [...fxPoints]
    .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f.date) && Number.isFinite(f.rate) && f.rate > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sortedFx.length === 0) {
    const firstOrig = points[0].close;
    const lastOrig = points[points.length - 1].close;
    const origRet = firstOrig > 0 ? Number((((lastOrig - firstOrig) / firstOrig) * 100).toFixed(2)) : null;
    return {
      pointsInr: points.map((p) => ({ ...p, closeInr: null, fxRateAtDate: null })),
      originalReturnPct: origRet,
      inrReturnPct: null,
      fxImpactPct: null,
      startFxRate: null,
      endFxRate: null,
      alignedCount: 0,
    };
  }

  let fxIdx = 0;
  let alignedCount = 0;
  let firstInr: number | null = null;
  let lastInr: number | null = null;
  let startFxRate: number | null = null;
  let endFxRate: number | null = null;

  const pointsInr = points.map((p) => {
    const d = toIsoDate(p.time);
    while (fxIdx + 1 < sortedFx.length && sortedFx[fxIdx + 1].date <= d) {
      fxIdx += 1;
    }

    // Only align when FX date is on or before point date, OR within a 5-day initial gap at start of window
    const candidate = sortedFx[fxIdx];
    const diffDays = (Date.parse(d) - Date.parse(candidate.date)) / 86_400_000;
    const rate =
      candidate.date <= d || (diffDays >= -5 && diffDays <= 5) ? candidate.rate : null;

    if (rate !== null && rate > 0) {
      const closeInr = Number((p.close * rate).toFixed(2));
      alignedCount += 1;
      if (firstInr === null) {
        firstInr = closeInr;
        startFxRate = rate;
      }
      lastInr = closeInr;
      endFxRate = rate;
      return {
        ...p,
        closeInr,
        fxRateAtDate: Number(rate.toFixed(4)),
      };
    }

    return {
      ...p,
      closeInr: null,
      fxRateAtDate: null,
    };
  });

  const firstOrig = points[0].close;
  const lastOrig = points[points.length - 1].close;
  const originalReturnPct =
    firstOrig > 0 ? Number((((lastOrig - firstOrig) / firstOrig) * 100).toFixed(2)) : null;
  const inrReturnPct =
    firstInr !== null && lastInr !== null && firstInr > 0
      ? Number((((lastInr - firstInr) / firstInr) * 100).toFixed(2))
      : null;
  const fxImpactPct =
    originalReturnPct !== null && inrReturnPct !== null
      ? Number((inrReturnPct - originalReturnPct).toFixed(2))
      : null;

  return {
    pointsInr,
    originalReturnPct,
    inrReturnPct,
    fxImpactPct,
    startFxRate,
    endFxRate,
    alignedCount,
  };
}

/**
 * Computes institutional performance & risk metrics from a daily close series.
 * Assumes chronological order (oldest -> newest).
 */
export function computeIndexPerformanceStats(
  series: Array<{ time: string; close: number; high?: number; low?: number }>
): IndianIndexPerformanceStats {
  const valid = series.filter((p) => Number.isFinite(p.close) && p.close > 0);
  if (valid.length < 2) {
    return {
      return1D: null,
      return1W: null,
      return1M: null,
      return3M: null,
      return6M: null,
      return1Y: null,
      cagr3Y: null,
      cagr5Y: null,
      volatilityAnnualizedPct: null,
      maxDrawdownPct: null,
      high52W: valid[0]?.close ?? null,
      low52W: valid[0]?.close ?? null,
    };
  }

  const latest = valid[valid.length - 1];
  const latestMs = Date.parse(toIsoDate(latest.time));

  const returnFromDaysAgo = (days: number): number | null => {
    if (!Number.isFinite(latestMs)) return null;
    const targetMs = latestMs - days * 86_400_000;
    // Find closest point at or before targetMs (if span covers at least 75% of requested window)
    const oldestMs = Date.parse(toIsoDate(valid[0].time));
    if (!Number.isFinite(oldestMs) || latestMs - oldestMs < days * 0.75 * 86_400_000) {
      return null;
    }
    let chosen = valid[0];
    for (let i = valid.length - 1; i >= 0; i--) {
      const ms = Date.parse(toIsoDate(valid[i].time));
      if (ms <= targetMs) {
        chosen = valid[i];
        break;
      }
    }
    if (chosen.close <= 0) return null;
    return Number((((latest.close - chosen.close) / chosen.close) * 100).toFixed(2));
  };

  const cagrOverYears = (years: number): number | null => {
    if (!Number.isFinite(latestMs)) return null;
    const oldestMs = Date.parse(toIsoDate(valid[0].time));
    if (!Number.isFinite(oldestMs) || latestMs - oldestMs < years * 365 * 0.8 * 86_400_000) {
      return null;
    }
    const targetMs = latestMs - years * 365.25 * 86_400_000;
    let chosen = valid[0];
    for (let i = valid.length - 1; i >= 0; i--) {
      const ms = Date.parse(toIsoDate(valid[i].time));
      if (ms <= targetMs) {
        chosen = valid[i];
        break;
      }
    }
    const actualYears = (latestMs - Date.parse(toIsoDate(chosen.time))) / (365.25 * 86_400_000);
    if (chosen.close <= 0 || actualYears <= 0.5) return null;
    const cagr = (Math.pow(latest.close / chosen.close, 1 / actualYears) - 1) * 100;
    return Number(cagr.toFixed(2));
  };

  // 1Y slice for 52W High/Low, Vol, and Max Drawdown
  const oneYearAgoMs = Number.isFinite(latestMs) ? latestMs - 365 * 86_400_000 : 0;
  const trailing1Y = valid.filter((p) => {
    const ms = Date.parse(toIsoDate(p.time));
    return Number.isFinite(ms) && ms >= oneYearAgoMs;
  });
  const volSlice = trailing1Y.length >= 20 ? trailing1Y : valid;

  const dailyReturns: number[] = [];
  for (let i = 1; i < volSlice.length; i++) {
    const prev = volSlice[i - 1].close;
    const curr = volSlice[i].close;
    if (prev > 0) dailyReturns.push((curr - prev) / prev);
  }

  let volatilityAnnualizedPct: number | null = null;
  if (dailyReturns.length >= 15) {
    const mean = dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length;
    const variance =
      dailyReturns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) /
      (dailyReturns.length - 1);
    volatilityAnnualizedPct = Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
  }

  let peak = -Infinity;
  let maxDrawdown = 0;
  for (const p of volSlice) {
    if (p.close > peak) peak = p.close;
    const dd = peak > 0 ? ((p.close - peak) / peak) * 100 : 0;
    if (dd < maxDrawdown) maxDrawdown = dd;
  }

  let high52W = -Infinity;
  let low52W = Infinity;
  for (const p of volSlice) {
    const h = p.high ?? p.close;
    const l = p.low ?? p.close;
    if (h > high52W) high52W = h;
    if (l < low52W) low52W = l;
  }

  const prev = valid[valid.length - 2];
  const return1D = prev.close > 0 ? Number((((latest.close - prev.close) / prev.close) * 100).toFixed(2)) : null;

  return {
    return1D,
    return1W: returnFromDaysAgo(7),
    return1M: returnFromDaysAgo(30),
    return3M: returnFromDaysAgo(91),
    return6M: returnFromDaysAgo(182),
    return1Y: returnFromDaysAgo(365),
    cagr3Y: cagrOverYears(3),
    cagr5Y: cagrOverYears(5),
    volatilityAnnualizedPct,
    maxDrawdownPct: Number(maxDrawdown.toFixed(2)),
    high52W: Number.isFinite(high52W) ? Number(high52W.toFixed(2)) : null,
    low52W: Number.isFinite(low52W) ? Number(low52W.toFixed(2)) : null,
  };
}

// ---- SEC EDGAR XBRL CompanyFacts Extraction Helpers ----

interface SecFactEntry {
  end?: string;
  val?: number;
  form?: string;
  fp?: string;
  frame?: string;
}

export interface SecNormalizedStatements {
  annualPeriods: string[];
  quarterlyPeriods: string[];
  annualIncome: FinancialLineItem[];
  quarterlyIncome: FinancialLineItem[];
  annualBalance: FinancialLineItem[];
  quarterlyBalance: FinancialLineItem[];
  annualCashflow: FinancialLineItem[];
  quarterlyCashflow: FinancialLineItem[];
}

function extractFactMap(
  usGaap: Record<string, { units?: Record<string, SecFactEntry[]> }> | undefined,
  concepts: string[],
  unitKey: 'USD' | 'USD/shares',
  forms: Set<string>,
  scaleDivisor: number
): Map<string, number> {
  const result = new Map<string, number>();
  if (!usGaap) return result;

  for (const concept of concepts) {
    const entries = usGaap[concept]?.units?.[unitKey];
    if (!Array.isArray(entries)) continue;
    for (const item of entries) {
      if (!item.end || typeof item.val !== 'number' || !Number.isFinite(item.val)) continue;
      if (!item.form || !forms.has(item.form)) continue;
      // For annual flow concepts prefer full year frames (CYxxxx without Q) or 10-K entries
      if (forms.has('10-K') && item.frame && /Q\d/.test(item.frame)) continue;
      if (!result.has(item.end)) {
        result.set(item.end, Number((item.val / scaleDivisor).toFixed(2)));
      }
    }
    if (result.size >= 4) break;
  }
  return result;
}

export function normalizeSecCompanyFacts(factsPayload: {
  facts?: { 'us-gaap'?: Record<string, { units?: Record<string, SecFactEntry[]> }> };
}): SecNormalizedStatements {
  const usGaap = factsPayload?.facts?.['us-gaap'];
  const annualForms = new Set(['10-K', '20-F', '40-F']);
  const quarterlyForms = new Set(['10-Q', '6-K']);
  const MILLION = 1e6;

  const buildBlock = (
    defs: Array<{
      key: string;
      label: string;
      concepts: string[];
      unitKey: 'USD' | 'USD/shares';
      unit: 'INR Cr' | 'INR' | '%';
      divisor: number;
      highlight?: boolean;
    }>,
    forms: Set<string>
  ): { periods: string[]; rows: FinancialLineItem[] } => {
    const periodSet = new Set<string>();
    const rawMaps = defs.map((d) => {
      const m = extractFactMap(usGaap, d.concepts, d.unitKey, forms, d.divisor);
      for (const p of m.keys()) periodSet.add(p);
      return { def: d, map: m };
    });

    const periods = Array.from(periodSet).sort((a, b) => b.localeCompare(a)).slice(0, 5);
    const rows: FinancialLineItem[] = rawMaps.map(({ def, map }) => {
      const valuesByPeriod: Record<string, number | null> = {};
      for (const p of periods) {
        valuesByPeriod[p] = map.get(p) ?? null;
      }
      return {
        key: def.key,
        label: def.label,
        unit: def.unit,
        valuesByPeriod,
        isHighlighted: def.highlight,
      };
    });

    return { periods, rows };
  };

  const incomeDefs = [
    {
      key: 'revenue',
      label: 'Total Revenue',
      concepts: [
        'RevenueFromContractWithCustomerExcludingAssessedTax',
        'Revenues',
        'SalesRevenueNet',
        'InterestAndDividendIncomeOperating',
      ],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
      highlight: true,
    },
    {
      key: 'grossProfit',
      label: 'Gross Profit',
      concepts: ['GrossProfit'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
    },
    {
      key: 'operatingIncome',
      label: 'Operating Income (EBIT)',
      concepts: ['OperatingIncomeLoss'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
      highlight: true,
    },
    {
      key: 'netIncome',
      label: 'Net Income',
      concepts: ['NetIncomeLoss', 'ProfitLoss'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
      highlight: true,
    },
    {
      key: 'epsDiluted',
      label: 'Diluted EPS (USD)',
      concepts: ['EarningsPerShareDiluted'],
      unitKey: 'USD/shares' as const,
      unit: 'INR' as const,
      divisor: 1,
    },
  ];

  const balanceDefs = [
    {
      key: 'totalAssets',
      label: 'Total Assets',
      concepts: ['Assets'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
      highlight: true,
    },
    {
      key: 'cashAndEquiv',
      label: 'Cash & Short-Term Investments',
      concepts: ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
    },
    {
      key: 'totalLiabilities',
      label: 'Total Liabilities',
      concepts: ['Liabilities'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
    },
    {
      key: 'longTermDebt',
      label: 'Long-Term Debt',
      concepts: ['LongTermDebtNoncurrent', 'LongTermDebt'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
    },
    {
      key: 'equity',
      label: 'Stockholders Equity',
      concepts: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
      highlight: true,
    },
  ];

  const cashflowDefs = [
    {
      key: 'operatingCashFlow',
      label: 'Operating Cash Flow',
      concepts: ['NetCashProvidedByUsedInOperatingActivities'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
      highlight: true,
    },
    {
      key: 'capex',
      label: 'Capital Expenditures',
      concepts: ['PaymentsToAcquirePropertyPlantAndEquipment'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
    },
    {
      key: 'dividendsPaid',
      label: 'Dividends Paid',
      concepts: ['PaymentsOfDividends', 'PaymentsOfDividendsCommonStock'],
      unitKey: 'USD' as const,
      unit: 'INR Cr' as const,
      divisor: MILLION,
    },
  ];

  const annInc = buildBlock(incomeDefs, annualForms);
  const qtrInc = buildBlock(incomeDefs, quarterlyForms);
  const annBal = buildBlock(balanceDefs, annualForms);
  const qtrBal = buildBlock(balanceDefs, quarterlyForms);
  const annCf = buildBlock(cashflowDefs, annualForms);
  const qtrCf = buildBlock(cashflowDefs, quarterlyForms);

  return {
    annualPeriods: annInc.periods.length > 0 ? annInc.periods : annBal.periods,
    quarterlyPeriods: qtrInc.periods.length > 0 ? qtrInc.periods : qtrBal.periods,
    annualIncome: annInc.rows,
    quarterlyIncome: qtrInc.rows,
    annualBalance: annBal.rows,
    quarterlyBalance: qtrBal.rows,
    annualCashflow: annCf.rows,
    quarterlyCashflow: qtrCf.rows,
  };
}
