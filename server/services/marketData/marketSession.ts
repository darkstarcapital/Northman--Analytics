import type { MarketQuoteFreshness } from '../../../src/types/marketData.ts';

export const STALE_THRESHOLD_MS = 60_000; // 60 seconds during live trading hours
export const DELAYED_THRESHOLD_MS = 180_000; // 3 minutes for delayed feeds

export interface IndianMarketSessionInfo {
  isOpenRegular: boolean;
  isPreOpen: boolean;
  isClosingAuction: boolean;
  dayOfWeek: number;
  istMinutes: number;
  istLabel: string;
}

/**
 * Evaluates IST (Asia/Kolkata) trading session state for NSE cash equities.
 * Pre-open: 09:00–09:15 IST, Regular: 09:15–15:30 IST, Closing session: 15:30–16:00 IST (Mon–Fri).
 */
export function getIndianMarketSessionIST(now: Date = new Date()): IndianMarketSessionInfo {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  const dayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = dayMap[weekday] ?? now.getUTCDay();
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
  const istMinutes = hour * 60 + minute;

  const isPreOpen = isWeekday && istMinutes >= 9 * 60 && istMinutes < 9 * 60 + 15;
  const isOpenRegular = isWeekday && istMinutes >= 9 * 60 + 15 && istMinutes <= 15 * 60 + 30;
  const isClosingAuction = isWeekday && istMinutes > 15 * 60 + 30 && istMinutes <= 16 * 60;

  let istLabel = 'MARKET CLOSED';
  if (isOpenRegular) istLabel = 'OPEN (IST)';
  else if (isPreOpen) istLabel = 'PRE-OPEN (IST)';
  else if (isClosingAuction) istLabel = 'CLOSING (IST)';

  return {
    isOpenRegular,
    isPreOpen,
    isClosingAuction,
    dayOfWeek,
    istMinutes,
    istLabel,
  };
}

/**
 * Computes explicit quote freshness from real source timestamps & market session.
 * Never labels closed-market snapshots or stale timestamps as LIVE.
 */
export function evaluateQuoteFreshness(params: {
  sourceTimestampMs: number | null;
  receiptTimestampMs?: number | null;
  isMarketOpen: boolean;
  isDelayedProvider?: boolean;
  hasPrice: boolean;
  nowMs?: number;
  staleThresholdMs?: number;
  marketStatusCode?: string | null;
}): MarketQuoteFreshness {
  if (!params.hasPrice) {
    return 'UNAVAILABLE';
  }

  // If exchange explicitly reports a closed/ended session, never mark as LIVE
  const status = params.marketStatusCode?.toUpperCase() ?? '';
  if (status === 'NORMAL_CLOSE' || status === 'CLOSING_END') {
    return 'MARKET CLOSED';
  }

  if (!params.isMarketOpen) {
    return 'MARKET CLOSED';
  }

  const nowMs = params.nowMs ?? Date.now();
  const effectiveTs = params.sourceTimestampMs ?? params.receiptTimestampMs ?? null;
  if (effectiveTs === null || !Number.isFinite(effectiveTs) || effectiveTs <= 0) {
    return 'STALE';
  }

  const ageMs = nowMs - effectiveTs;
  const staleLimit =
    params.staleThresholdMs ?? (params.isDelayedProvider ? DELAYED_THRESHOLD_MS : STALE_THRESHOLD_MS);

  if (ageMs > staleLimit) {
    return 'STALE';
  }

  return params.isDelayedProvider ? 'DELAYED' : 'LIVE';
}
