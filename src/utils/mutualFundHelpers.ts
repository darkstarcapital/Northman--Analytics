import type { NavPoint } from '../types/multiAsset.ts';
import { diffDaysUTC, parseIsoDateUTC } from './multiAssetCalculations.ts';

const ACRONYM_MAP: Record<string, string> = {
  elss: 'ELSS',
  etf: 'ETF',
  fof: 'FoF',
  psu: 'PSU',
  bse: 'BSE',
  nse: 'NSE',
  msci: 'MSCI',
  nifty: 'Nifty',
  sensex: 'Sensex',
  's&p': 'S&P',
  idcw: 'IDCW',
  usd: 'USD',
  inr: 'INR',
  gsec: 'G-Sec',
  'g-sec': 'G-Sec',
  sdl: 'SDL',
  ncd: 'NCD',
  fmp: 'FMP',
  hdfc: 'HDFC',
  icici: 'ICICI',
  sbi: 'SBI',
  uti: 'UTI',
  dsp: 'DSP',
  hsbc: 'HSBC',
  pgim: 'PGIM',
  jm: 'JM',
  ppfas: 'PPFAS',
  absl: 'ABSL',
  lic: 'LIC',
  it: 'IT',
  bfsi: 'BFSI',
  fmcg: 'FMCG',
  esg: 'ESG',
  usa: 'USA',
  us: 'US',
  uk: 'UK',
  ev: 'EV',
  ai: 'AI',
  sip: 'SIP',
  nav: 'NAV',
  reit: 'REIT',
  invit: 'InvIT',
  iifl: 'IIFL',
  aaa: 'AAA',
  aa: 'AA',
  bps: 'BPS',
  cpi: 'CPI',
  crisil: 'CRISIL',
  icra: 'ICRA',
  gdp: 'GDP',
  mnc: 'MNC',
  ipo: 'IPO',
  bse500: 'BSE 500',
  nifty50: 'Nifty 50',
  nifty100: 'Nifty 100',
  nifty200: 'Nifty 200',
  nifty500: 'Nifty 500',
  pms: 'PMS',
  aif: 'AIF',
  sbietf: 'SBI ETF',
  '360one': '360 ONE',
};

const LOWERCASE_WORDS = new Set(['of', 'and', 'for', 'to', 'in', 'on', 'the', 'by', 'at', 'with', 'or']);

/**
 * Normalizes ALL-CAPS AMFI scheme names into clean, readable Title Case while
 * preserving financial acronyms (ELSS, ETF, PSU, BSE, MSCI, Nifty, etc.).
 */
export function formatSchemeName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return raw;

  // Check if mostly uppercase (ignore digits/punctuation)
  const letters = trimmed.replace(/[^A-Za-z]/g, '');
  const upperCount = trimmed.replace(/[^A-Z]/g, '').length;
  const isAllCaps = letters.length >= 6 && upperCount / letters.length > 0.78;

  if (!isAllCaps) {
    // Still fix standalone uppercase brand tokens like "NIFTY" -> "Nifty" only when safe
    return trimmed;
  }

  const tokens = trimmed.split(' ');
  const out = tokens.map((token, idx) => {
    // Preserve hyphenated sub-parts and parenthesized chunks cleanly
    return token.replace(/[A-Za-z0-9&'-]+/g, (word) => {
      const lower = word.toLowerCase();
      if (ACRONYM_MAP[lower]) return ACRONYM_MAP[lower];
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) => {
            const pl = part.toLowerCase();
            if (ACRONYM_MAP[pl]) return ACRONYM_MAP[pl];
            if (!part) return part;
            return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
          })
          .join('-');
      }
      if (word.includes("'")) {
        return word
          .split("'")
          .map((part, pIdx) => {
            if (!part) return part;
            if (pIdx > 0 && part.length <= 2) return part.toLowerCase();
            return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
          })
          .join("'");
      }
      if (/^\d+[A-Za-z]+$/.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    });
  });

  // Ensure "360 One" -> "360 ONE"
  return out.join(' ').replace(/\b360 One\b/g, '360 ONE').replace(/\bNifty\s+50\b/gi, 'Nifty 50');
}

/**
 * Identifies exchange-traded funds (ETFs) inside the AMFI catalog so users
 * can distinguish them from open-ended mutual funds.
 */
export function isEtfScheme(schemeName: string, sebiCategory = ''): boolean {
  const combined = `${schemeName} ${sebiCategory}`.toLowerCase();
  if (combined.includes('etf fof') || combined.includes('fund of fund')) {
    return false;
  }
  return /\betf\b|exchange traded fund/i.test(combined);
}

/**
 * Returns true if a benchmark price series contains meaningful variance
 * rather than being pegged/flat (e.g. unadjusted LIQUIDBEES.NS close = ₹1000).
 */
export function hasBenchmarkVariance(series: NavPoint[], minPointsForCheck = 30): boolean {
  if (series.length < 2) return false;
  let min = Infinity;
  let max = -Infinity;
  for (const pt of series) {
    if (typeof pt.value === 'number' && Number.isFinite(pt.value) && pt.value > 0) {
      if (pt.value < min) min = pt.value;
      if (pt.value > max) max = pt.value;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0) return false;
  const relSpread = (max - min) / min;
  if (series.length >= minPointsForCheck) {
    return relSpread >= 0.0005; // <0.05% spread over 30+ sessions is a dead/flat proxy
  }
  return relSpread > 0;
}

/**
 * Checks whether a scheme's NAV date lags behind the registry's latest NAV date.
 */
export function isStaleNavDate(navDate: string | null, latestNavDate: string | null): boolean {
  if (!navDate || !latestNavDate) return false;
  return navDate < latestNavDate;
}

/**
 * Formats an AMFI category into a compact label such as "Debt · Dynamic Bond".
 */
export function formatShortCategory(broadCategory: string, sebiCategory: string): string {
  const cleaned = sebiCategory
    .replace(/^(Open Ended|Close Ended|Interval)\s+Schemes?\s*[-–]\s*/i, '')
    .replace(/^(Equity|Debt|Hybrid|Other|Solution Oriented)\s+Scheme\s*[-–]\s*/i, '')
    .replace(/\s+Fund$/i, '')
    .trim();
  if (!cleaned || cleaned.toLowerCase() === 'uncategorized' || cleaned.toLowerCase() === broadCategory.toLowerCase()) {
    return broadCategory;
  }
  return `${broadCategory} · ${cleaned}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO date ("2026-12-29") cleanly as "29 Dec 2026".
 */
export function formatShortNavDate(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Unavailable';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  const monthIdx = Number(m[2]) - 1;
  const mon = SHORT_MONTHS[monthIdx];
  if (!mon) return isoDate;
  return `${Number(m[3])} ${mon} ${m[1]}`;
}

/**
 * Normalizes a scheme name to match its Direct <-> Regular counterpart cleanly.
 */
export function buildSchemeBaseKey(amcName: string, schemeName: string, option: string): string {
  const cleanedName = schemeName
    .toLowerCase()
    .replace(/\b(direct|regular)\s+plan\b/g, ' ')
    .replace(/\b(direct|regular)\b/g, ' ')
    .replace(/\b(growth|idcw|dividend|bonus)\s+option\b/g, ' ')
    .replace(/\b(growth|idcw|dividend|payout|reinvestment)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanedAmc = amcName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${cleanedAmc}::${cleanedName}::${option.toLowerCase()}`;
}

export interface SipBacktestResult {
  monthlyAmount: number;
  horizonYears: number;
  monthsCount: number;
  startDate: string;
  endDate: string;
  totalInvested: number;
  currentValue: number;
  absoluteGain: number;
  gainPct: number;
  xirrPct: number | null;
  unitsAccumulated: number;
  latestNav: number;
}

/**
 * Computes approximate/exact XIRR (% annualized) for dated cash flows using
 * Newton-Raphson with a bracketed bisection fallback.
 */
export function computeXirrPct(cashFlows: Array<{ date: string; amount: number }>): number | null {
  if (cashFlows.length < 2) return null;
  const firstMs = parseIsoDateUTC(cashFlows[0].date)?.getTime();
  if (firstMs === undefined) return null;

  const flows = cashFlows
    .map((cf) => {
      const ms = parseIsoDateUTC(cf.date)?.getTime();
      if (ms === undefined) return null;
      return { years: (ms - firstMs) / (365.25 * 86_400_000), amount: cf.amount };
    })
    .filter((x): x is { years: number; amount: number } => x !== null);

  if (flows.length < 2) return null;
  const hasPos = flows.some((f) => f.amount > 0);
  const hasNeg = flows.some((f) => f.amount < 0);
  if (!hasPos || !hasNeg) return null;

  const npv = (rate: number) =>
    flows.reduce((sum, f) => sum + f.amount / Math.pow(1 + rate, f.years), 0);

  // Try Newton-Raphson
  let guess = 0.12;
  for (let i = 0; i < 40; i += 1) {
    const val = npv(guess);
    if (!Number.isFinite(val)) break;
    if (Math.abs(val) < 1e-3) {
      return Number((guess * 100).toFixed(2));
    }
    const eps = 1e-5;
    const deriv = (npv(guess + eps) - npv(guess - eps)) / (2 * eps);
    if (!Number.isFinite(deriv) || Math.abs(deriv) < 1e-9) break;
    const next = guess - val / deriv;
    if (!Number.isFinite(next) || next <= -0.95 || next > 10) break;
    guess = next;
  }

  // Robust bisection fallback (-90% to +500%)
  let lo = -0.9;
  let hi = 5.0;
  let fLo = npv(lo);
  let fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;

  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (!Number.isFinite(fMid)) return null;
    if (Math.abs(fMid) < 1e-2 || Math.abs(hi - lo) < 1e-6) {
      return Number((mid * 100).toFixed(2));
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return Number((((lo + hi) / 2) * 100).toFixed(2));
}

/**
 * Runs a real historical monthly SIP backtest across AMFI daily NAV points.
 * Returns null if the scheme lacks enough history for the requested horizon.
 */
export function computeSipBacktest(
  series: NavPoint[],
  monthlyAmount: number,
  horizonYears: number
): SipBacktestResult | null {
  if (series.length < 15 || !Number.isFinite(monthlyAmount) || monthlyAmount <= 0 || horizonYears <= 0) {
    return null;
  }

  const latest = series[series.length - 1];
  const latestDt = parseIsoDateUTC(latest.date);
  const firstDt = parseIsoDateUTC(series[0].date);
  if (!latestDt || !firstDt) return null;

  const totalSpanDays = diffDaysUTC(series[0].date, latest.date) ?? 0;
  const requiredDays = horizonYears * 365 - 20;
  if (totalSpanDays < requiredDays) return null;

  const startTarget = new Date(Date.UTC(latestDt.getUTCFullYear() - horizonYears, latestDt.getUTCMonth(), latestDt.getUTCDate()));
  const expectedMonths = horizonYears * 12;

  const purchases: Array<{ date: string; nav: number }> = [];
  let cursorIdx = 0;

  for (let m = 0; m < expectedMonths; m += 1) {
    const targetDt = new Date(Date.UTC(startTarget.getUTCFullYear(), startTarget.getUTCMonth() + m, startTarget.getUTCDate()));
    const targetIso = targetDt.toISOString().slice(0, 10);
    if (targetIso >= latest.date) break;

    // Advance pointer to first trading day on or after targetIso
    while (cursorIdx < series.length && series[cursorIdx].date < targetIso) {
      cursorIdx += 1;
    }
    if (cursorIdx >= series.length) break;
    const pt = series[cursorIdx];
    if (pt.value <= 0) continue;

    // Avoid duplicate purchase on the exact same NAV date
    if (purchases.length > 0 && purchases[purchases.length - 1].date === pt.date) {
      continue;
    }
    purchases.push({ date: pt.date, nav: pt.value });
  }

  if (purchases.length < 3) return null;

  let totalUnits = 0;
  const cashFlows: Array<{ date: string; amount: number }> = [];
  for (const p of purchases) {
    totalUnits += monthlyAmount / p.nav;
    cashFlows.push({ date: p.date, amount: -monthlyAmount });
  }

  const totalInvested = purchases.length * monthlyAmount;
  const currentValue = totalUnits * latest.value;
  const absoluteGain = currentValue - totalInvested;
  const gainPct = totalInvested > 0 ? (absoluteGain / totalInvested) * 100 : 0;

  cashFlows.push({ date: latest.date, amount: currentValue });
  const xirrPct = computeXirrPct(cashFlows);

  return {
    monthlyAmount,
    horizonYears,
    monthsCount: purchases.length,
    startDate: purchases[0].date,
    endDate: latest.date,
    totalInvested: Math.round(totalInvested),
    currentValue: Math.round(currentValue),
    absoluteGain: Math.round(absoluteGain),
    gainPct: Number(gainPct.toFixed(2)),
    xirrPct,
    unitsAccumulated: Number(totalUnits.toFixed(3)),
    latestNav: latest.value,
  };
}

/**
 * Estimates future value difference of a monthly SIP (annuity due) over `years`
 * given two annualized CAGR percentages (Direct vs Regular).
 */
export function estimateSipFutureValueGap(
  monthlyAmount: number,
  annualRateHighPct: number,
  annualRateLowPct: number,
  years = 10
): number {
  const n = years * 12;
  const fv = (annualPct: number) => {
    const rMonthly = Math.pow(1 + annualPct / 100, 1 / 12) - 1;
    if (Math.abs(rMonthly) < 1e-8) return monthlyAmount * n;
    return monthlyAmount * ((Math.pow(1 + rMonthly, n) - 1) / rMonthly) * (1 + rMonthly);
  };
  return Math.round(fv(annualRateHighPct) - fv(annualRateLowPct));
}

/**
 * Formats Indian Rupee amounts compactly (e.g. ₹12.4 L, ₹1.18 Cr, ₹85,400).
 */
export function formatInrCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

/**
 * Converts recovery days into clean human copy (e.g., "14 months" or "3.2 months").
 */
export function formatRecoveryDuration(recoveryDays: number | null): string {
  if (recoveryDays === null) return 'Still below peak';
  if (recoveryDays < 30) return `Recovered in ${recoveryDays} days`;
  const months = recoveryDays / 30.4375;
  if (months < 12) return `Recovered in ${months < 3 ? months.toFixed(1) : Math.round(months)} months`;
  const years = months / 12;
  return `Recovered in ${years.toFixed(1)} yrs (${Math.round(months)} mo)`;
}
