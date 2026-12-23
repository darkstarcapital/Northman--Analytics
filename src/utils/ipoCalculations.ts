/**
 * Deterministic financial & valuation calculation engine for NorthMan IPO Intelligence Centre.
 * Every helper safely handles null, undefined, NaN, zero denominators, and negative earnings.
 * Never fabricates missing numbers or computes misleading multiples on negative bases.
 */

export interface MetricResult {
  value: number | null;
  note: string;
}

function isFiniteNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function round(v: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function computeRevenueGrowthPct(
  current: number | null | undefined,
  prior: number | null | undefined
): MetricResult {
  if (!isFiniteNum(current) || !isFiniteNum(prior)) {
    return { value: null, note: 'Missing revenue input for current or prior period.' };
  }
  if (prior <= 0) {
    return { value: null, note: 'Growth % is not meaningful when prior-period revenue is zero or negative.' };
  }
  return {
    value: round(((current - prior) / prior) * 100, 2),
    note: '((Current period revenue - Prior period revenue) / Prior period revenue) × 100',
  };
}

export function computeMarginPct(
  numerator: number | null | undefined,
  revenue: number | null | undefined
): MetricResult {
  if (!isFiniteNum(numerator) || !isFiniteNum(revenue)) {
    return { value: null, note: 'Missing profit or revenue input.' };
  }
  if (revenue <= 0) {
    return { value: null, note: 'Margin % is not meaningful when revenue is zero or negative.' };
  }
  return {
    value: round((numerator / revenue) * 100, 2),
    note: '(Metric / Revenue) × 100',
  };
}

export function computeDebtToEquity(
  totalBorrowings: number | null | undefined,
  totalEquity: number | null | undefined
): MetricResult {
  if (!isFiniteNum(totalBorrowings) || !isFiniteNum(totalEquity)) {
    return { value: null, note: 'Missing total borrowings or equity input.' };
  }
  if (totalEquity <= 0) {
    return { value: null, note: 'Debt-to-Equity is not meaningful when net worth/equity is zero or negative.' };
  }
  return {
    value: round(totalBorrowings / totalEquity, 2),
    note: 'Total Borrowings / Total Equity (Net Worth)',
  };
}

export function computeNetDebt(
  totalBorrowings: number | null | undefined,
  cashAndEquivalents: number | null | undefined
): MetricResult {
  if (!isFiniteNum(totalBorrowings) || !isFiniteNum(cashAndEquivalents)) {
    return { value: null, note: 'Requires both total borrowings and cash & equivalents.' };
  }
  return {
    value: round(totalBorrowings - cashAndEquivalents, 2),
    note: 'Total Borrowings - Cash & Cash Equivalents (negative value indicates net cash).',
  };
}

export function computeFreeCashFlow(
  cfo: number | null | undefined,
  capex: number | null | undefined
): MetricResult {
  if (!isFiniteNum(cfo) || !isFiniteNum(capex)) {
    return { value: null, note: 'Requires both operating cash flow and capital expenditure disclosures.' };
  }
  // Treat capex as positive outflow magnitude if supplied positively
  const capexOutflow = Math.abs(capex);
  return {
    value: round(cfo - capexOutflow, 2),
    note: 'Cash Flow from Operations - Capital Expenditure (absolute outflow).',
  };
}

export function computeRoePct(
  pat: number | null | undefined,
  totalEquity: number | null | undefined
): MetricResult {
  if (!isFiniteNum(pat) || !isFiniteNum(totalEquity)) {
    return { value: null, note: 'Requires PAT and Total Equity (Net Worth).' };
  }
  if (totalEquity <= 0) {
    return { value: null, note: 'ROE is not meaningful when equity is zero or negative.' };
  }
  return {
    value: round((pat / totalEquity) * 100, 2),
    note: '(Profit After Tax / Closing Net Worth) × 100. Closing equity basis used when average equity is unavailable.',
  };
}

export function computeRocePct(
  ebit: number | null | undefined,
  capitalEmployed: number | null | undefined
): MetricResult {
  if (!isFiniteNum(ebit) || !isFiniteNum(capitalEmployed)) {
    return { value: null, note: 'Requires EBIT and Capital Employed disclosures.' };
  }
  if (capitalEmployed <= 0) {
    return { value: null, note: 'ROCE is not meaningful when capital employed is zero or negative.' };
  }
  return {
    value: round((ebit / capitalEmployed) * 100, 2),
    note: '(EBIT / Capital Employed) × 100',
  };
}

export function computePostIssueMarketCapCr(
  issuePrice: number | null | undefined,
  postIssueSharesCr: number | null | undefined
): number | null {
  if (!isFiniteNum(issuePrice) || !isFiniteNum(postIssueSharesCr)) return null;
  if (issuePrice <= 0 || postIssueSharesCr <= 0) return null;
  return round(issuePrice * postIssueSharesCr, 2);
}

export function computePeRatio(
  price: number | null | undefined,
  eps: number | null | undefined
): MetricResult {
  if (!isFiniteNum(price) || !isFiniteNum(eps)) {
    return { value: null, note: 'Requires both issue price and disclosed EPS.' };
  }
  if (price <= 0) {
    return { value: null, note: 'Price must be positive.' };
  }
  if (eps <= 0) {
    return {
      value: null,
      note: 'Not meaningful (N/M): P/E is suppressed when earnings per share are zero or negative.',
    };
  }
  return {
    value: round(price / eps, 2),
    note: 'Issue Price / EPS for the disclosed reporting period.',
  };
}

export function computePbRatio(
  price: number | null | undefined,
  navPerShare: number | null | undefined
): MetricResult {
  if (!isFiniteNum(price) || !isFiniteNum(navPerShare)) {
    return { value: null, note: 'Requires both issue price and Net Asset Value (book value) per share.' };
  }
  if (price <= 0 || navPerShare <= 0) {
    return {
      value: null,
      note: 'Not meaningful (N/M): P/B requires positive price and positive net asset value per share.',
    };
  }
  return {
    value: round(price / navPerShare, 2),
    note: 'Issue Price / Net Asset Value (Book Value) per Share.',
  };
}

export function computeEnterpriseValueCr(
  postIssueMarketCapCr: number | null | undefined,
  totalBorrowingsCr: number | null | undefined,
  cashAndEquivalentsCr: number | null | undefined
): MetricResult {
  if (
    !isFiniteNum(postIssueMarketCapCr) ||
    !isFiniteNum(totalBorrowingsCr) ||
    !isFiniteNum(cashAndEquivalentsCr)
  ) {
    return { value: null, note: 'Requires post-issue market cap, total borrowings, and cash & equivalents.' };
  }
  return {
    value: round(postIssueMarketCapCr + totalBorrowingsCr - cashAndEquivalentsCr, 2),
    note: 'Post-Issue Market Cap + Total Borrowings - Cash & Cash Equivalents.',
  };
}

export function computeEvEbitda(
  evCr: number | null | undefined,
  ebitdaCr: number | null | undefined
): MetricResult {
  if (!isFiniteNum(evCr) || !isFiniteNum(ebitdaCr)) {
    return { value: null, note: 'Requires Enterprise Value and EBITDA.' };
  }
  if (ebitdaCr <= 0) {
    return {
      value: null,
      note: 'Not meaningful (N/M): EV/EBITDA is suppressed when EBITDA is zero or negative.',
    };
  }
  return {
    value: round(evCr / ebitdaCr, 2),
    note: 'Enterprise Value / EBITDA.',
  };
}

export function computeListingGainPct(
  listingOpenPrice: number | null | undefined,
  issuePrice: number | null | undefined
): number | null {
  if (!isFiniteNum(listingOpenPrice) || !isFiniteNum(issuePrice) || issuePrice <= 0 || listingOpenPrice <= 0) {
    return null;
  }
  return round(((listingOpenPrice / issuePrice) - 1) * 100, 2);
}

export function computeFirstDayCloseReturnPct(
  firstDayClosePrice: number | null | undefined,
  issuePrice: number | null | undefined
): number | null {
  if (!isFiniteNum(firstDayClosePrice) || !isFiniteNum(issuePrice) || issuePrice <= 0 || firstDayClosePrice <= 0) {
    return null;
  }
  return round(((firstDayClosePrice / issuePrice) - 1) * 100, 2);
}

export function computeSinceListingReturnPct(
  currentPrice: number | null | undefined,
  issuePrice: number | null | undefined
): number | null {
  if (!isFiniteNum(currentPrice) || !isFiniteNum(issuePrice) || issuePrice <= 0 || currentPrice <= 0) {
    return null;
  }
  return round(((currentPrice / issuePrice) - 1) * 100, 2);
}

export function reconcileFreshAndOfs(
  totalIssueCr: number | null | undefined,
  freshIssueCr: number | null | undefined,
  ofsCr: number | null | undefined
): {
  totalIssueCr: number | null;
  freshIssueCr: number | null;
  ofsCr: number | null;
  freshPct: number | null;
  ofsPct: number | null;
  reconciled: boolean;
  differenceCr: number | null;
  note: string;
} {
  const total = isFiniteNum(totalIssueCr) ? round(totalIssueCr, 2) : null;
  const fresh = isFiniteNum(freshIssueCr) ? round(freshIssueCr, 2) : null;
  const ofs = isFiniteNum(ofsCr) ? round(ofsCr, 2) : null;

  if (total === null || total <= 0 || fresh === null || ofs === null) {
    return {
      totalIssueCr: total,
      freshIssueCr: fresh,
      ofsCr: ofs,
      freshPct: null,
      ofsPct: null,
      reconciled: false,
      differenceCr: null,
      note: 'Incomplete Fresh Issue / OFS breakdown — cannot reconcile.',
    };
  }

  const diff = round(total - (fresh + ofs), 2);
  const reconciled = Math.abs(diff) <= Math.max(1, total * 0.005); // allow rounding tolerance <= 0.5% or ₹1 Cr
  return {
    totalIssueCr: total,
    freshIssueCr: fresh,
    ofsCr: ofs,
    freshPct: round((fresh / total) * 100, 1),
    ofsPct: round((ofs / total) * 100, 1),
    reconciled,
    differenceCr: diff,
    note: reconciled
      ? 'Fresh issue and OFS reconcile to total issue size (within rounding tolerance).'
      : `Discrepancy of ₹${diff} Cr between total issue and Fresh + OFS components.`,
  };
}

export function reconcileUseOfProceeds(
  freshIssueCr: number | null | undefined,
  items: Array<{ amountCr: number | null }>
): {
  allocatedTotalCr: number | null;
  freshIssueCr: number | null;
  reconciled: boolean | null;
  differenceCr: number | null;
  note: string;
} {
  const fresh = isFiniteNum(freshIssueCr) ? round(freshIssueCr, 2) : null;
  const validAmounts = items.map((i) => i.amountCr).filter(isFiniteNum);
  if (validAmounts.length === 0) {
    return {
      allocatedTotalCr: null,
      freshIssueCr: fresh,
      reconciled: null,
      differenceCr: null,
      note: fresh === 0
        ? '100% Offer for Sale — the issuing company receives ₹0 fresh proceeds.'
        : 'Itemized object-of-issue amounts are not yet verified from the offer document.',
    };
  }

  const sum = round(validAmounts.reduce((acc, n) => acc + n, 0), 2);
  if (fresh === null || fresh <= 0) {
    return {
      allocatedTotalCr: sum,
      freshIssueCr: fresh,
      reconciled: null,
      differenceCr: null,
      note: 'Fresh issue total unavailable for reconciliation.',
    };
  }

  const diff = round(fresh - sum, 2);
  const reconciled = Math.abs(diff) <= Math.max(1, fresh * 0.01);
  return {
    allocatedTotalCr: sum,
    freshIssueCr: fresh,
    reconciled,
    differenceCr: diff,
    note: reconciled
      ? 'Itemized objects reconcile to fresh issue proceeds (issue expenses may account for small variance).'
      : `Difference of ₹${diff} Cr between fresh issue gross size and itemized net proceeds.`,
  };
}

export function validateDateSequence(dates: {
  openDate?: string | null;
  closeDate?: string | null;
  allotmentDate?: string | null;
  listingDate?: string | null;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const parse = (d?: string | null): number | null => {
    if (!d) return null;
    const ms = Date.parse(d);
    return Number.isFinite(ms) ? ms : null;
  };
  const open = parse(dates.openDate);
  const close = parse(dates.closeDate);
  const allot = parse(dates.allotmentDate);
  const list = parse(dates.listingDate);

  if (open !== null && close !== null && open > close) {
    errors.push('Opening date cannot be after closing date.');
  }
  if (close !== null && allot !== null && close > allot) {
    errors.push('Closing date cannot be after allotment date.');
  }
  if (allot !== null && list !== null && allot > list) {
    errors.push('Allotment date cannot be after listing date.');
  }
  if (close !== null && list !== null && close > list) {
    errors.push('Closing date cannot be after listing date.');
  }
  return { valid: errors.length === 0, errors };
}

export function formatIpoDateIST(
  isoDate: string | null | undefined,
  isConfirmed = true
): string {
  if (!isoDate) return 'Awaited';
  const ms = Date.parse(isoDate);
  if (!Number.isFinite(ms)) return isoDate;
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
  return isConfirmed ? formatted : `${formatted} (Tentative)`;
}

export function containsProhibitedGreyMarketTerms(text: string): boolean {
  return /\b(gmp|grey\s*market|gray\s*market|kostak|subject\s*to\s*sauda|sauda\s*rate|unofficial\s*premium)\b/i.test(
    text
  );
}
