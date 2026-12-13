import type {
  ChangeClassification,
  InstitutionalConsensusItem,
  InstitutionalHoldingRow,
  InstitutionalMovementRecord,
} from '../types/sharkLens';

export interface RawInfotableEntry {
  cusip: string;
  issuerName: string;
  symbol: string;
  sector?: string;
  shares: number;
  marketValueUsd: number;
  putCall?: 'PUT' | 'CALL' | null;
}

/**
 * Pure holding-change classification engine.
 * Strict Financial Honesty Invariant:
 * Never classifies absent previous-period holdings as REPORTED_EXIT unless `bothPeriodsComplete` is strictly true.
 */
export function classifyHoldingChange(params: {
  previousShares: number | null;
  currentShares: number | null;
  bothPeriodsComplete: boolean;
}): {
  changeType: ChangeClassification;
  sharesDelta: number | null;
  sharesDeltaPercent: number | null;
} {
  const { previousShares, currentShares, bothPeriodsComplete } = params;

  if (!bothPeriodsComplete && (previousShares === null || currentShares === null)) {
    return {
      changeType: 'INCOMPLETE_DATA',
      sharesDelta: null,
      sharesDeltaPercent: null,
    };
  }

  const prev = previousShares ?? 0;
  const curr = currentShares ?? 0;

  if (prev === 0 && curr > 0) {
    return {
      changeType: 'NEW_POSITION',
      sharesDelta: curr,
      sharesDeltaPercent: null,
    };
  }

  if (prev > 0 && curr === 0) {
    if (!bothPeriodsComplete) {
      return {
        changeType: 'INCOMPLETE_DATA',
        sharesDelta: null,
        sharesDeltaPercent: null,
      };
    }
    return {
      changeType: 'REPORTED_EXIT',
      sharesDelta: -prev,
      sharesDeltaPercent: -100,
    };
  }

  if (prev === 0 && curr === 0) {
    return {
      changeType: 'UNCHANGED',
      sharesDelta: 0,
      sharesDeltaPercent: 0,
    };
  }

  const delta = curr - prev;
  const pct = (delta / prev) * 100;

  if (Math.abs(pct) < 0.05) {
    return {
      changeType: 'UNCHANGED',
      sharesDelta: delta,
      sharesDeltaPercent: Number(pct.toFixed(2)),
    };
  }

  return {
    changeType: delta > 0 ? 'INCREASED' : 'REDUCED',
    sharesDelta: delta,
    sharesDeltaPercent: Number(pct.toFixed(2)),
  };
}

function aggregateByKey(entries: RawInfotableEntry[]): Map<string, RawInfotableEntry> {
  const map = new Map<string, RawInfotableEntry>();
  for (const e of entries) {
    const cleanCusip = (e.cusip || '').trim().toUpperCase();
    const putCallKey = e.putCall ?? 'EQ';
    const key = `${cleanCusip || e.issuerName.toUpperCase()}::${putCallKey}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...e, cusip: cleanCusip });
    } else {
      existing.shares += e.shares;
      existing.marketValueUsd += e.marketValueUsd;
    }
  }
  return map;
}

export function computeQuarterlyHoldingsDiff(params: {
  currentEntries: RawInfotableEntry[];
  previousEntries: RawInfotableEntry[] | null;
  currentReportPeriod: string;
  previousReportPeriod: string | null;
  filingDate: string;
  sourceUrl: string;
}): {
  rows: InstitutionalHoldingRow[];
  totalValueUsd: number;
  counts: { newPositions: number; increased: number; reduced: number; exited: number };
  bothPeriodsComplete: boolean;
} {
  const bothPeriodsComplete =
    Array.isArray(params.previousEntries) && params.previousEntries.length > 0;
  const currMap = aggregateByKey(params.currentEntries);
  const prevMap = bothPeriodsComplete ? aggregateByKey(params.previousEntries!) : new Map();

  let totalValueUsd = 0;
  for (const item of currMap.values()) {
    totalValueUsd += item.marketValueUsd;
  }

  const allKeys = new Set<string>([...currMap.keys(), ...prevMap.keys()]);
  const rows: InstitutionalHoldingRow[] = [];
  const counts = { newPositions: 0, increased: 0, reduced: 0, exited: 0 };

  for (const key of allKeys) {
    const curr = currMap.get(key);
    const prev = prevMap.get(key);

    const { changeType, sharesDelta, sharesDeltaPercent } = classifyHoldingChange({
      previousShares: bothPeriodsComplete ? (prev?.shares ?? 0) : null,
      currentShares: curr?.shares ?? 0,
      bothPeriodsComplete,
    });

    if (changeType === 'NEW_POSITION') counts.newPositions += 1;
    else if (changeType === 'INCREASED') counts.increased += 1;
    else if (changeType === 'REDUCED') counts.reduced += 1;
    else if (changeType === 'REPORTED_EXIT') counts.exited += 1;

    const base = curr ?? prev!;
    const mv = curr ? curr.marketValueUsd : 0;
    const weight = totalValueUsd > 0 && curr ? Number(((mv / totalValueUsd) * 100).toFixed(2)) : 0;

    rows.push({
      cusip: base.cusip || null,
      symbol: base.symbol,
      issuerName: base.issuerName,
      sector: base.sector ?? 'Equities',
      country: 'United States',
      market: 'US',
      shares: curr ? curr.shares : 0,
      previousShares: bothPeriodsComplete ? (prev?.shares ?? 0) : null,
      sharesDelta,
      sharesDeltaPercent,
      marketValueUsd: mv,
      weightPercent: weight,
      putCall: base.putCall ?? null,
      changeType,
      reportingPeriod: params.currentReportPeriod,
      previousPeriod: params.previousReportPeriod,
      filingDate: params.filingDate,
      sourceUrl: params.sourceUrl,
    });
  }

  rows.sort((a, b) => (b.marketValueUsd ?? 0) - (a.marketValueUsd ?? 0));

  return {
    rows,
    totalValueUsd,
    counts,
    bothPeriodsComplete,
  };
}

export function computeInstitutionalConsensus(
  movements: InstitutionalMovementRecord[]
): InstitutionalConsensusItem[] {
  const bySymbol = new Map<
    string,
    {
      symbol: string;
      companyName: string;
      market: 'US' | 'India' | 'Global';
      country: string;
      sector: string;
      buying: Set<string>;
      selling: Set<string>;
      latestPeriod: string | null;
    }
  >();

  for (const m of movements) {
    if (!m.symbol || m.changeType === 'INCOMPLETE_DATA' || m.changeType === 'UNCHANGED') continue;
    const key = `${m.market}:${m.symbol.toUpperCase()}`;
    let entry = bySymbol.get(key);
    if (!entry) {
      entry = {
        symbol: m.symbol.toUpperCase(),
        companyName: m.companyName,
        market: m.market,
        country: m.country,
        sector: m.sector,
        buying: new Set(),
        selling: new Set(),
        latestPeriod: m.meta.reportingPeriod ?? m.meta.filingDate ?? null,
      };
      bySymbol.set(key, entry);
    }

    if (m.changeType === 'NEW_POSITION' || m.changeType === 'INCREASED') {
      entry.buying.add(m.institutionName);
    } else if (m.changeType === 'REDUCED' || m.changeType === 'REPORTED_EXIT') {
      entry.selling.add(m.institutionName);
    }
  }

  const out: InstitutionalConsensusItem[] = [];
  for (const item of bySymbol.values()) {
    const buyCount = item.buying.size;
    const sellCount = item.selling.size;
    const total = buyCount + sellCount;
    if (total < 2) continue;

    let direction: InstitutionalConsensusItem['direction'] = 'MIXED';
    if (buyCount >= 2 && buyCount > sellCount) direction = 'NET ACCUMULATION';
    else if (sellCount >= 2 && sellCount > buyCount) direction = 'NET DISTRIBUTION';

    out.push({
      symbol: item.symbol,
      companyName: item.companyName,
      market: item.market,
      country: item.country,
      sector: item.sector,
      direction,
      bullishInstitutionsCount: buyCount,
      bearishInstitutionsCount: sellCount,
      totalTrackedInstitutions: total,
      institutionsBuying: Array.from(item.buying),
      institutionsSelling: Array.from(item.selling),
      evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL',
      basisNote: `Derived across ${total} disclosed regulatory holding updates (${buyCount} accumulation vs ${sellCount} reduction/exit).`,
      latestReportPeriod: item.latestPeriod,
    });
  }

  out.sort((a, b) => b.totalTrackedInstitutions - a.totalTrackedInstitutions);
  return out;
}

export function filterMovements(
  movements: InstitutionalMovementRecord[],
  filters: {
    q?: string;
    market?: string;
    sector?: string;
    category?: string;
    evidenceClass?: string;
    changeType?: string;
  }
): InstitutionalMovementRecord[] {
  const q = (filters.q ?? '').trim().toLowerCase();
  return movements.filter((m) => {
    if (filters.market && filters.market !== 'All' && m.market !== filters.market) return false;
    if (filters.sector && filters.sector !== 'All' && m.sector !== filters.sector) return false;
    if (filters.category && filters.category !== 'All' && m.investorCategory !== filters.category) return false;
    if (
      filters.evidenceClass &&
      filters.evidenceClass !== 'All' &&
      m.meta.evidenceClass !== filters.evidenceClass
    ) {
      return false;
    }
    if (filters.changeType && filters.changeType !== 'All' && m.changeType !== filters.changeType) {
      return false;
    }
    if (q) {
      const hay = `${m.symbol} ${m.companyName} ${m.institutionName} ${m.amcName ?? ''} ${m.schemeName ?? ''} ${m.sector}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
