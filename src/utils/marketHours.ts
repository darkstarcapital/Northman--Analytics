export interface ExchangeMarketStatus {
  country: string;
  isOpen: boolean;
  label: 'Open' | 'Closed';
}

interface ExchangeSchedule {
  country: string;
  timeZone: string;
  sessions: ReadonlyArray<readonly [number, number]>;
}

const WEEKDAY_SET = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

function resolveExchangeSchedule(
  id?: string,
  symbol?: string,
  region?: string
): ExchangeSchedule | null {
  const cleanId = (id ?? '').trim().toLowerCase();
  const cleanSym = (symbol ?? '').trim().toUpperCase();
  const cleanRegion = (region ?? '').trim().toUpperCase();

  if (
    cleanId === 'nifty50' ||
    cleanId === 'sensex' ||
    cleanId === 'banknifty' ||
    cleanId === 'niftyit' ||
    cleanSym.includes('NIFTY') ||
    cleanSym.includes('SENSEX') ||
    cleanRegion === 'INDIA' ||
    cleanRegion === 'IN' ||
    cleanRegion === 'NSE' ||
    cleanRegion === 'BSE'
  ) {
    return {
      country: 'India',
      timeZone: 'Asia/Kolkata',
      sessions: [[9 * 60 + 15, 15 * 60 + 30]],
    };
  }

  if (
    cleanId === 'sp500' ||
    cleanId === 'nasdaq' ||
    cleanId === 'dowjones' ||
    cleanSym.includes('S&P') ||
    cleanSym.includes('NASDAQ') ||
    cleanSym.includes('DOW') ||
    cleanRegion === 'US' ||
    cleanRegion === 'USA' ||
    cleanRegion === 'NYSE'
  ) {
    return {
      country: 'US',
      timeZone: 'America/New_York',
      sessions: [[9 * 60 + 30, 16 * 60]],
    };
  }

  if (
    cleanId === 'ftse100' ||
    cleanSym.includes('FTSE') ||
    cleanRegion === 'UK' ||
    cleanRegion === 'GB' ||
    cleanRegion === 'LSE'
  ) {
    return {
      country: 'UK',
      timeZone: 'Europe/London',
      sessions: [[8 * 60, 16 * 60 + 30]],
    };
  }

  if (
    cleanId === 'nikkei225' ||
    cleanSym.includes('NIKKEI') ||
    cleanRegion === 'JP' ||
    cleanRegion === 'JAPAN' ||
    cleanRegion === 'TSE'
  ) {
    return {
      country: 'Japan',
      timeZone: 'Asia/Tokyo',
      sessions: [
        [9 * 60, 11 * 60 + 30],
        [12 * 60 + 30, 15 * 60 + 30],
      ],
    };
  }

  return null;
}

/**
 * Evaluates whether a major exchange index is currently in its regular local
 * trading session using DST-aware IANA timezones.
 */
export function getExchangeMarketStatus(
  id: string | undefined,
  symbol: string | undefined,
  region: string | undefined,
  nowMs: number
): ExchangeMarketStatus {
  const fallbackCountry = region?.trim() || 'Global';
  const schedule = resolveExchangeSchedule(id, symbol, region);
  if (!schedule || !Number.isFinite(nowMs)) {
    return { country: fallbackCountry, isOpen: false, label: 'Closed' };
  }

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: schedule.timeZone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));

    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? 'NaN');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 'NaN');
    const hour = hourRaw === 24 ? 0 : hourRaw;

    if (!WEEKDAY_SET.has(weekday) || !Number.isFinite(hour) || !Number.isFinite(minute)) {
      return { country: schedule.country, isOpen: false, label: 'Closed' };
    }

    const totalMinutes = hour * 60 + minute;
    const isOpen = schedule.sessions.some(([start, end]) => totalMinutes >= start && totalMinutes < end);

    return {
      country: schedule.country,
      isOpen,
      label: isOpen ? 'Open' : 'Closed',
    };
  } catch {
    return { country: schedule.country, isOpen: false, label: 'Closed' };
  }
}
