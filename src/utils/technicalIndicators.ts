import type { MarketSessionInfo, MarketSessionPhase, OhlcvBar } from '../types/paper.ts';

// US NYSE/NASDAQ scheduled market holidays (2025-2027)
const US_MARKET_HOLIDAYS: Record<string, string> = {
  '2025-01-01': "New Year's Day",
  '2025-01-20': 'Martin Luther King Jr. Day',
  '2025-02-17': "Washington's Birthday",
  '2025-04-18': 'Good Friday',
  '2025-05-26': 'Memorial Day',
  '2025-06-19': 'Juneteenth National Independence Day',
  '2025-07-04': 'Independence Day',
  '2025-09-01': 'Labor Day',
  '2025-11-27': 'Thanksgiving Day',
  '2025-12-25': 'Christmas Day',
  '2026-01-01': "New Year's Day",
  '2026-01-19': 'Martin Luther King Jr. Day',
  '2026-02-16': "Washington's Birthday",
  '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day',
  '2026-06-19': 'Juneteenth National Independence Day',
  '2026-07-03': 'Independence Day (Observed)',
  '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving Day',
  '2026-12-25': 'Christmas Day',
  '2027-01-01': "New Year's Day",
  '2027-01-18': 'Martin Luther King Jr. Day',
  '2027-02-15': "Washington's Birthday",
  '2027-03-26': 'Good Friday',
  '2027-05-31': 'Memorial Day',
  '2027-06-18': 'Juneteenth (Observed)',
  '2027-07-05': 'Independence Day (Observed)',
  '2027-09-06': 'Labor Day',
  '2027-11-25': 'Thanksgiving Day',
  '2027-12-24': 'Christmas Day (Observed)',
};

/**
 * Computes exact US Equity market session state using America/New_York (automatic EST/EDT DST)
 * alongside converted Indian Standard Time (IST) display strings.
 */
export function getUsMarketSessionInfo(now = new Date()): MarketSessionInfo {
  const etParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).formatToParts(now);

  const partMap = new Map(etParts.map((p) => [p.type, p.value]));
  const year = partMap.get('year') ?? '2026';
  const month = partMap.get('month') ?? '01';
  const day = partMap.get('day') ?? '01';
  const weekday = partMap.get('weekday') ?? 'Mon';
  const hour = Number(partMap.get('hour') ?? '0');
  const minute = Number(partMap.get('minute') ?? '0');
  const tzName = partMap.get('timeZoneName') ?? 'ET';

  const etDateStr = `${year}-${month}-${day}`;
  const holidayName = US_MARKET_HOLIDAYS[etDateStr] ?? null;
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  const isHoliday = Boolean(holidayName);
  const mins = hour * 60 + minute;

  let phase: MarketSessionPhase = 'CLOSED';
  let label = 'Market Closed';
  let nextTransitionLabel = 'Next regular open 09:30 ET';

  if (!isWeekend && !isHoliday) {
    if (mins >= 4 * 60 && mins < 9 * 60 + 30) {
      phase = 'PRE_MARKET';
      label = 'Pre-Market Session';
      nextTransitionLabel = 'Regular open 09:30 ET';
    } else if (mins >= 9 * 60 + 30 && mins < 16 * 60) {
      phase = 'REGULAR';
      label = 'Regular Trading Hours';
      nextTransitionLabel = 'Regular close 16:00 ET';
    } else if (mins >= 16 * 60 && mins < 20 * 60) {
      phase = 'AFTER_HOURS';
      label = 'After-Hours Session';
      nextTransitionLabel = 'Extended close 20:00 ET';
    }
  } else if (isHoliday) {
    label = `Closed · ${holidayName}`;
  } else {
    label = 'Weekend · Market Closed';
  }

  const etTimeFormatted = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${tzName}`;
  const istTimeFormatted = `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)} IST`;

  return {
    phase,
    label,
    isOpenRegular: phase === 'REGULAR',
    isExtendedHours: phase === 'PRE_MARKET' || phase === 'AFTER_HOURS',
    etTimeFormatted,
    istTimeFormatted,
    etDateStr,
    nextTransitionLabel,
    isHoliday,
    holidayName,
  };
}

export interface LineIndicatorPoint {
  time: number;
  value: number;
}

export function computeSMA(bars: OhlcvBar[], period: number): LineIndicatorPoint[] {
  if (period <= 0 || bars.length < period) return [];
  const out: LineIndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) {
      out.push({ time: bars[i].time, value: Number((sum / period).toFixed(4)) });
    }
  }
  return out;
}

export function computeEMA(bars: OhlcvBar[], period: number): LineIndicatorPoint[] {
  if (period <= 0 || bars.length < period) return [];
  const k = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i++) seed += bars[i].close;
  let ema = seed / period;
  const out: LineIndicatorPoint[] = [{ time: bars[period - 1].time, value: Number(ema.toFixed(4)) }];
  for (let i = period; i < bars.length; i++) {
    ema = bars[i].close * k + ema * (1 - k);
    out.push({ time: bars[i].time, value: Number(ema.toFixed(4)) });
  }
  return out;
}

export function computeVWAP(bars: OhlcvBar[]): LineIndicatorPoint[] {
  if (bars.length === 0) return [];
  const out: LineIndicatorPoint[] = [];
  let cumPv = 0;
  let cumVol = 0;
  let activeDayKey = '';

  for (const b of bars) {
    const dayKey = new Date(b.time * 1000).toISOString().slice(0, 10);
    if (dayKey !== activeDayKey) {
      activeDayKey = dayKey;
      cumPv = 0;
      cumVol = 0;
    }
    const typical = (b.high + b.low + b.close) / 3;
    const vol = b.volume > 0 ? b.volume : 1;
    cumPv += typical * vol;
    cumVol += vol;
    out.push({ time: b.time, value: Number((cumPv / cumVol).toFixed(4)) });
  }
  return out;
}

export function computeRSI(bars: OhlcvBar[], period = 14): LineIndicatorPoint[] {
  if (period <= 0 || bars.length <= period) return [];
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const delta = bars[i].close - bars[i - 1].close;
    if (delta >= 0) gainSum += delta;
    else lossSum += Math.abs(delta);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const out: LineIndicatorPoint[] = [];

  const calcRsi = (g: number, l: number) => {
    if (l === 0) return 100;
    if (g === 0) return 0;
    const rs = g / l;
    return Number((100 - 100 / (1 + rs)).toFixed(2));
  };

  out.push({ time: bars[period].time, value: calcRsi(avgGain, avgLoss) });

  for (let i = period + 1; i < bars.length; i++) {
    const delta = bars[i].close - bars[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? Math.abs(delta) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out.push({ time: bars[i].time, value: calcRsi(avgGain, avgLoss) });
  }
  return out;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export function computeMACD(
  bars: OhlcvBar[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MacdPoint[] {
  if (bars.length < slowPeriod + signalPeriod) return [];
  const fast = computeEMA(bars, fastPeriod);
  const slow = computeEMA(bars, slowPeriod);
  const fastMap = new Map(fast.map((p) => [p.time, p.value]));

  const macdLine: LineIndicatorPoint[] = [];
  for (const s of slow) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdLine.push({ time: s.time, value: Number((f - s.value).toFixed(4)) });
    }
  }
  if (macdLine.length < signalPeriod) return [];

  const k = 2 / (signalPeriod + 1);
  let seed = 0;
  for (let i = 0; i < signalPeriod; i++) seed += macdLine[i].value;
  let sig = seed / signalPeriod;

  const out: MacdPoint[] = [
    {
      time: macdLine[signalPeriod - 1].time,
      macd: macdLine[signalPeriod - 1].value,
      signal: Number(sig.toFixed(4)),
      histogram: Number((macdLine[signalPeriod - 1].value - sig).toFixed(4)),
    },
  ];

  for (let i = signalPeriod; i < macdLine.length; i++) {
    sig = macdLine[i].value * k + sig * (1 - k);
    out.push({
      time: macdLine[i].time,
      macd: macdLine[i].value,
      signal: Number(sig.toFixed(4)),
      histogram: Number((macdLine[i].value - sig).toFixed(4)),
    });
  }
  return out;
}

export interface BollingerPoint {
  time: number;
  middle: number;
  upper: number;
  lower: number;
}

export function computeBollingerBands(
  bars: OhlcvBar[],
  period = 20,
  stdDevMult = 2
): BollingerPoint[] {
  if (period <= 1 || bars.length < period) return [];
  const out: BollingerPoint[] = [];
  for (let i = period - 1; i < bars.length; i++) {
    const window = bars.slice(i - period + 1, i + 1);
    const mean = window.reduce((s, b) => s + b.close, 0) / period;
    const variance = window.reduce((s, b) => s + (b.close - mean) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    out.push({
      time: bars[i].time,
      middle: Number(mean.toFixed(4)),
      upper: Number((mean + stdDevMult * sd).toFixed(4)),
      lower: Number((mean - stdDevMult * sd).toFixed(4)),
    });
  }
  return out;
}

export function computeATR(bars: OhlcvBar[], period = 14): LineIndicatorPoint[] {
  if (period <= 0 || bars.length <= period) return [];
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i];
    const prevClose = bars[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  if (trs.length < period) return [];
  let atr = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  const out: LineIndicatorPoint[] = [{ time: bars[period].time, value: Number(atr.toFixed(4)) }];
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out.push({ time: bars[i + 1].time, value: Number(atr.toFixed(4)) });
  }
  return out;
}

/**
 * Resamples hourly OHLCV bars cleanly into 4-hour bars using UTC bucket boundaries.
 */
export function resampleToFourHourBars(hourlyBars: OhlcvBar[]): OhlcvBar[] {
  if (hourlyBars.length === 0) return [];
  const bucketSize = 4 * 3600;
  const buckets = new Map<number, OhlcvBar>();
  for (const bar of hourlyBars) {
    const bucketKey = Math.floor(bar.time / bucketSize) * bucketSize;
    const existing = buckets.get(bucketKey);
    if (!existing) {
      buckets.set(bucketKey, { ...bar, time: bucketKey });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}
