import type { OhlcvBar } from '../types/paper.ts';
import type {
  ResearchPortfolioAnalysisResult,
  ResearchPortfolioHoldingInput,
  TechnicalAnalysisSummary,
} from '../types/northmanAi.ts';
import {
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
} from './technicalIndicators.ts';
import type { NavPoint } from '../types/multiAsset.ts';
import { computeCorrelationBetweenSeries } from './multiAssetCalculations.ts';

/**
 * Sanitizes untrusted text fetched from external news, RSS feeds, or filings
 * before injecting into LLM tool context or rendering.
 */
export function sanitizeUntrustedText(raw: unknown, maxLen = 800): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, '[filtered]')
    .replace(/system\s*prompt/gi, '[filtered]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Ensures external URLs stored in citations use safe http/https protocols only.
 */
export function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function pctReturnOverDays(bars: OhlcvBar[], daysBack: number): number | null {
  if (bars.length < 2) return null;
  const latest = bars[bars.length - 1];
  const targetTime = latest.time - daysBack * 86_400;
  let base: OhlcvBar | null = null;
  for (let i = bars.length - 1; i >= 0; i -= 1) {
    if (bars[i].time <= targetTime) {
      base = bars[i];
      break;
    }
  }
  if (!base && daysBack >= 300 && bars.length >= 220) {
    base = bars[0];
  }
  if (!base || base.close <= 0) return null;
  return Number((((latest.close - base.close) / base.close) * 100).toFixed(2));
}

function annualizedVol(bars: OhlcvBar[], windowBars: number): number | null {
  if (bars.length < windowBars + 1) return null;
  const slice = bars.slice(-(windowBars + 1));
  const rets: number[] = [];
  for (let i = 1; i < slice.length; i += 1) {
    const prev = slice[i - 1].close;
    const cur = slice[i].close;
    if (prev > 0 && cur > 0) {
      rets.push(Math.log(cur / prev));
    }
  }
  if (rets.length < Math.max(5, Math.floor(windowBars * 0.6))) return null;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
}

function computeStochastic(bars: OhlcvBar[], kPeriod = 14, dPeriod = 3): { k: number | null; d: number | null } {
  if (bars.length < kPeriod + dPeriod) return { k: null, d: null };
  const kSeries: number[] = [];
  for (let i = kPeriod - 1; i < bars.length; i += 1) {
    const win = bars.slice(i - kPeriod + 1, i + 1);
    const highest = Math.max(...win.map((b) => b.high));
    const lowest = Math.min(...win.map((b) => b.low));
    const denom = highest - lowest;
    const k = denom > 0 ? ((bars[i].close - lowest) / denom) * 100 : 50;
    kSeries.push(k);
  }
  if (kSeries.length === 0) return { k: null, d: null };
  const latestK = Number(kSeries[kSeries.length - 1].toFixed(2));
  const recentD = kSeries.slice(-dPeriod);
  const latestD = Number((recentD.reduce((a, b) => a + b, 0) / recentD.length).toFixed(2));
  return { k: latestK, d: latestD };
}

function computeADX(bars: OhlcvBar[], period = 14): number | null {
  if (bars.length < period * 2 + 1) return null;
  const trList: number[] = [];
  const plusDm: number[] = [];
  const minusDm: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    plusDm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDm.push(downMove > upMove && downMove > 0 ? downMove : 0);
    trList.push(
      Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close))
    );
  }
  if (trList.length < period * 2) return null;

  let smoothTr = trList.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlus = plusDm.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinus = minusDm.slice(0, period).reduce((a, b) => a + b, 0);

  const dxValues: number[] = [];
  for (let i = period; i < trList.length; i += 1) {
    if (i > period) {
      smoothTr = smoothTr - smoothTr / period + trList[i];
      smoothPlus = smoothPlus - smoothPlus / period + plusDm[i];
      smoothMinus = smoothMinus - smoothMinus / period + minusDm[i];
    }
    const plusDi = smoothTr > 0 ? (100 * smoothPlus) / smoothTr : 0;
    const minusDi = smoothTr > 0 ? (100 * smoothMinus) / smoothTr : 0;
    const diSum = plusDi + minusDi;
    const dx = diSum > 0 ? (100 * Math.abs(plusDi - minusDi)) / diSum : 0;
    dxValues.push(dx);
  }
  if (dxValues.length < period) return null;
  let adx = dxValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxValues.length; i += 1) {
    adx = (adx * (period - 1) + dxValues[i]) / period;
  }
  return Number(adx.toFixed(2));
}

/**
 * Computes institutional technical indicator suite strictly from real OHLCV history.
 */
export function computeTechnicalAnalysisSummary(
  symbol: string,
  barsRaw: OhlcvBar[],
  benchmarkSeries?: NavPoint[]
): TechnicalAnalysisSummary {
  const bars = [...barsRaw]
    .filter((b) => Number.isFinite(b.close) && b.close > 0)
    .sort((a, b) => a.time - b.time);

  const latest = bars[bars.length - 1];
  const prev = bars.length >= 2 ? bars[bars.length - 2] : undefined;
  const latestDate = latest ? new Date(latest.time * 1000).toISOString().slice(0, 10) : null;
  const latestClose = latest ? Number(latest.close.toFixed(2)) : null;
  const previousClose = prev ? Number(prev.close.toFixed(2)) : null;
  const dailyChangePct =
    latestClose !== null && previousClose !== null && previousClose > 0
      ? Number((((latestClose - previousClose) / previousClose) * 100).toFixed(2))
      : null;

  const sma20Series = computeSMA(bars, 20);
  const sma50Series = computeSMA(bars, 50);
  const sma200Series = computeSMA(bars, 200);
  const ema12Series = computeEMA(bars, 12);
  const ema26Series = computeEMA(bars, 26);
  const rsiSeries = computeRSI(bars, 14);
  const macdSeries = computeMACD(bars, 12, 26, 9);
  const bbSeries = computeBollingerBands(bars, 20, 2);
  const atrSeries = computeATR(bars, 14);
  const stoch = computeStochastic(bars, 14, 3);
  const adx14 = computeADX(bars, 14);

  const sma20 = sma20Series[sma20Series.length - 1]?.value ?? null;
  const sma50 = sma50Series[sma50Series.length - 1]?.value ?? null;
  const sma200 = sma200Series[sma200Series.length - 1]?.value ?? null;
  const ema12 = ema12Series[ema12Series.length - 1]?.value ?? null;
  const ema26 = ema26Series[ema26Series.length - 1]?.value ?? null;
  const rsi14 = rsiSeries[rsiSeries.length - 1]?.value ?? null;
  const lastMacd = macdSeries[macdSeries.length - 1];
  const lastBb = bbSeries[bbSeries.length - 1];
  const atr14 = atrSeries[atrSeries.length - 1]?.value ?? null;

  const rsiRegime: TechnicalAnalysisSummary['rsiRegime'] =
    rsi14 === null
      ? 'Unavailable'
      : rsi14 >= 70
        ? 'Overbought (>=70)'
        : rsi14 <= 30
          ? 'Oversold (<=30)'
          : 'Neutral (30-70)';

  const macdCrossover: TechnicalAnalysisSummary['macd']['crossover'] =
    !lastMacd
      ? 'Unavailable'
      : lastMacd.macd >= lastMacd.signal
        ? 'Bullish (MACD > Signal)'
        : 'Bearish (MACD < Signal)';

  const bbBandwidthPct =
    lastBb && lastBb.middle > 0
      ? Number((((lastBb.upper - lastBb.lower) / lastBb.middle) * 100).toFixed(2))
      : null;
  const bbPositionPct =
    lastBb && latestClose !== null && lastBb.upper > lastBb.lower
      ? Number((((latestClose - lastBb.lower) / (lastBb.upper - lastBb.lower)) * 100).toFixed(1))
      : null;

  // Volume stats
  const last20 = bars.slice(-20);
  const validVol20 = last20.map((b) => b.volume).filter((v) => Number.isFinite(v) && v > 0);
  const avgVolume20D =
    validVol20.length > 0
      ? Math.round(validVol20.reduce((a, b) => a + b, 0) / validVol20.length)
      : null;
  const latestVolume = latest && latest.volume > 0 ? Math.round(latest.volume) : null;
  const relativeVolumeRatio =
    latestVolume !== null && avgVolume20D !== null && avgVolume20D > 0
      ? Number((latestVolume / avgVolume20D).toFixed(2))
      : null;

  // Support / Resistance (Prior session pivots + 20D & 52W ranges)
  const pivotBar = prev ?? latest;
  const pivotPoint = pivotBar
    ? Number(((pivotBar.high + pivotBar.low + pivotBar.close) / 3).toFixed(2))
    : null;
  const r1 =
    pivotPoint !== null && pivotBar
      ? Number((2 * pivotPoint - pivotBar.low).toFixed(2))
      : null;
  const s1 =
    pivotPoint !== null && pivotBar
      ? Number((2 * pivotPoint - pivotBar.high).toFixed(2))
      : null;
  const r2 =
    pivotPoint !== null && pivotBar
      ? Number((pivotPoint + (pivotBar.high - pivotBar.low)).toFixed(2))
      : null;
  const s2 =
    pivotPoint !== null && pivotBar
      ? Number((pivotPoint - (pivotBar.high - pivotBar.low)).toFixed(2))
      : null;

  const last252 = bars.slice(-252);
  const high20D = last20.length > 0 ? Number(Math.max(...last20.map((b) => b.high)).toFixed(2)) : null;
  const low20D = last20.length > 0 ? Number(Math.min(...last20.map((b) => b.low)).toFixed(2)) : null;
  const high52W = last252.length > 0 ? Number(Math.max(...last252.map((b) => b.high)).toFixed(2)) : null;
  const low52W = last252.length > 0 ? Number(Math.min(...last252.map((b) => b.low)).toFixed(2)) : null;

  const ret3M = pctReturnOverDays(bars, 91);
  let relativeStrengthVsBenchmarkPct: number | null = null;
  if (ret3M !== null && benchmarkSeries && benchmarkSeries.length >= 20) {
    const bLatest = benchmarkSeries[benchmarkSeries.length - 1];
    const cutoff = new Date(Date.parse(bLatest.date) - 91 * 86_400_000).toISOString().slice(0, 10);
    let bBase = benchmarkSeries[0];
    for (let i = benchmarkSeries.length - 1; i >= 0; i -= 1) {
      if (benchmarkSeries[i].date <= cutoff) {
        bBase = benchmarkSeries[i];
        break;
      }
    }
    if (bBase && bBase.value > 0) {
      const bench3M = ((bLatest.value - bBase.value) / bBase.value) * 100;
      relativeStrengthVsBenchmarkPct = Number((ret3M - bench3M).toFixed(2));
    }
  }

  let primaryTrend = 'Insufficient long-term price history (<200 sessions)';
  if (latestClose !== null && sma200 !== null) {
    primaryTrend =
      latestClose > sma200
        ? `Above 200-DMA (${sma200.toFixed(2)}) — long-term uptrend intact`
        : `Below 200-DMA (${sma200.toFixed(2)}) — long-term downtrend / consolidation`;
  }

  let intermediateTrend = 'Insufficient medium-term history (<50 sessions)';
  if (latestClose !== null && sma50 !== null) {
    intermediateTrend =
      latestClose > sma50
        ? `Trading above 50-DMA (${sma50.toFixed(2)})`
        : `Trading below 50-DMA (${sma50.toFixed(2)})`;
  }

  let shortTermMomentum = 'Mixed / Neutral';
  if (rsi14 !== null && lastMacd) {
    if (rsi14 > 55 && lastMacd.histogram > 0) shortTermMomentum = 'Positive momentum expansion';
    else if (rsi14 < 45 && lastMacd.histogram < 0) shortTermMomentum = 'Negative momentum pressure';
    else shortTermMomentum = 'Range-bound / consolidating momentum';
  }

  let movingAverageAlignment = 'Partial SMAs available';
  if (sma20 !== null && sma50 !== null && sma200 !== null) {
    if (sma20 > sma50 && sma50 > sma200) {
      movingAverageAlignment = 'Bullish alignment (20-DMA > 50-DMA > 200-DMA)';
    } else if (sma20 < sma50 && sma50 < sma200) {
      movingAverageAlignment = 'Bearish alignment (20-DMA < 50-DMA < 200-DMA)';
    } else {
      movingAverageAlignment = 'Mixed crossover alignment (20/50/200-DMA intertwined)';
    }
  }

  return {
    symbol: symbol.toUpperCase(),
    observationCount: bars.length,
    latestDate,
    latestClose,
    previousClose,
    dailyChangePct,
    multiTimeframeReturnsPct: {
      '1W': pctReturnOverDays(bars, 7),
      '1M': pctReturnOverDays(bars, 30),
      '3M': ret3M,
      '6M': pctReturnOverDays(bars, 182),
      '1Y': pctReturnOverDays(bars, 365),
    },
    sma20,
    sma50,
    sma200,
    ema12,
    ema26,
    rsi14,
    rsiRegime,
    macd: {
      line: lastMacd ? Number(lastMacd.macd.toFixed(3)) : null,
      signal: lastMacd ? Number(lastMacd.signal.toFixed(3)) : null,
      histogram: lastMacd ? Number(lastMacd.histogram.toFixed(3)) : null,
      crossover: macdCrossover,
    },
    bollinger20: {
      upper: lastBb ? Number(lastBb.upper.toFixed(2)) : null,
      middle: lastBb ? Number(lastBb.middle.toFixed(2)) : null,
      lower: lastBb ? Number(lastBb.lower.toFixed(2)) : null,
      bandwidthPct: bbBandwidthPct,
      positionPct: bbPositionPct,
    },
    stochastic14: stoch,
    adx14,
    atr14: atr14 !== null ? Number(atr14.toFixed(2)) : null,
    atrPctOfPrice:
      atr14 !== null && latestClose !== null && latestClose > 0
        ? Number(((atr14 / latestClose) * 100).toFixed(2))
        : null,
    annualizedVolatility20DPct: annualizedVol(bars, 20),
    annualizedVolatility60DPct: annualizedVol(bars, 60),
    volumeAnalysis: {
      latestVolume,
      avgVolume20D,
      relativeVolumeRatio,
    },
    supportResistance: {
      pivotPoint,
      r1,
      r2,
      s1,
      s2,
      high20D,
      low20D,
      high52W,
      low52W,
    },
    trendObservations: {
      primaryTrend,
      intermediateTrend,
      shortTermMomentum,
      movingAverageAlignment,
      relativeStrengthVsBenchmarkPct,
    },
    methodologyNote:
      'Indicators calculated deterministically from historical daily OHLCV closes (Wilder RSI-14, EMA 12/26 MACD, 20-period 2-sigma Bollinger Bands, classic floor pivots).',
  };
}

export interface ResolvedPortfolioPositionData {
  input: ResearchPortfolioHoldingInput;
  resolvedName: string;
  assetClass: 'equity' | 'mutual_fund' | 'etf' | 'debt';
  sector: string;
  latestPriceOrNav: number | null;
  currency: string;
  return1YPct: number | null;
  annualizedVolatilityPct: number | null;
  modifiedDurationYears: number | null;
  beta: number | null;
  series: NavPoint[];
}

/**
 * Pure portfolio risk, allocation, correlation, and stress-scenario engine for research portfolios.
 */
export function analyzeResearchPortfolio(
  resolved: ResolvedPortfolioPositionData[],
  unresolvedIdentifiers: string[],
  totalInputCount: number
): ResearchPortfolioAnalysisResult {
  const retrievedAt = new Date().toISOString();
  if (resolved.length === 0) {
    return {
      totalInputCount,
      resolvedCount: 0,
      unresolvedIdentifiers,
      totalWeightPct: 0,
      holdings: [],
      assetClassAllocation: [],
      sectorExposure: [],
      concentration: {
        topHoldingPct: 0,
        top3Pct: 0,
        hhiScore: 0,
        diversificationAssessment: 'Concentrated',
      },
      riskProfile: {
        weightedVolatilityPct: null,
        weightedBeta: null,
        weightedDurationYears: null,
        avgPairwiseCorrelation: null,
      },
      correlationPairs: [],
      scenarios: [],
      overlapNotes: [],
      dataStatus: 'UNAVAILABLE',
      retrievedAt,
    };
  }

  // Normalize weights from weightPct, amountInr, or equal weight fallback
  const hasAmounts = resolved.some((r) => typeof r.input.amountInr === 'number' && r.input.amountInr > 0);
  const hasWeights = resolved.some((r) => typeof r.input.weightPct === 'number' && r.input.weightPct > 0);

  let rawWeights: number[];
  if (hasAmounts) {
    const sumAmt = resolved.reduce((acc, r) => acc + Math.max(0, r.input.amountInr ?? 0), 0);
    rawWeights = resolved.map((r) => (sumAmt > 0 ? ((r.input.amountInr ?? 0) / sumAmt) * 100 : 100 / resolved.length));
  } else if (hasWeights) {
    const sumW = resolved.reduce((acc, r) => acc + Math.max(0, r.input.weightPct ?? 0), 0);
    rawWeights = resolved.map((r) => (sumW > 0 ? ((r.input.weightPct ?? 0) / sumW) * 100 : 100 / resolved.length));
  } else {
    rawWeights = resolved.map(() => 100 / resolved.length);
  }

  const holdings = resolved.map((r, i) => ({
    identifier: r.input.identifier.toUpperCase(),
    resolvedName: r.resolvedName,
    assetClass: r.assetClass,
    sector: r.sector,
    weightPct: Number(rawWeights[i].toFixed(2)),
    latestPriceOrNav: r.latestPriceOrNav,
    currency: r.currency,
    return1YPct: r.return1YPct,
    annualizedVolatilityPct: r.annualizedVolatilityPct,
    modifiedDurationYears: r.modifiedDurationYears,
    beta: r.beta,
  }));

  const assetMap = new Map<string, number>();
  const sectorMap = new Map<string, number>();
  for (const h of holdings) {
    const acLabel =
      h.assetClass === 'mutual_fund'
        ? 'Mutual Funds'
        : h.assetClass === 'etf'
          ? 'ETFs'
          : h.assetClass === 'debt'
            ? 'Debt / Fixed Income'
            : 'Equities';
    assetMap.set(acLabel, (assetMap.get(acLabel) ?? 0) + h.weightPct);
    sectorMap.set(h.sector, (sectorMap.get(h.sector) ?? 0) + h.weightPct);
  }

  const assetClassAllocation = Array.from(assetMap.entries())
    .map(([label, pct]) => ({ label, pct: Number(pct.toFixed(2)) }))
    .sort((a, b) => b.pct - a.pct);

  const sectorExposure = Array.from(sectorMap.entries())
    .map(([label, pct]) => ({ label, pct: Number(pct.toFixed(2)) }))
    .sort((a, b) => b.pct - a.pct);

  const sortedW = [...holdings].sort((a, b) => b.weightPct - a.weightPct);
  const topHoldingPct = sortedW[0]?.weightPct ?? 0;
  const top3Pct = Number(sortedW.slice(0, 3).reduce((acc, h) => acc + h.weightPct, 0).toFixed(2));
  const hhiScore = Math.round(holdings.reduce((acc, h) => acc + h.weightPct * h.weightPct, 0));
  const diversificationAssessment =
    hhiScore >= 2500 ? 'Concentrated' : hhiScore >= 1400 ? 'Moderate' : 'Diversified';

  // Weighted metrics (ignoring missing components cleanly rather than substituting zero)
  const volParts = holdings.filter((h) => h.annualizedVolatilityPct !== null);
  const volWeightSum = volParts.reduce((a, h) => a + h.weightPct, 0);
  const weightedVolatilityPct =
    volWeightSum > 0
      ? Number(
          (
            volParts.reduce((a, h) => a + h.weightPct * (h.annualizedVolatilityPct ?? 0), 0) /
            volWeightSum
          ).toFixed(2)
        )
      : null;

  const betaParts = holdings.filter((h) => h.beta !== null);
  const betaWeightSum = betaParts.reduce((a, h) => a + h.weightPct, 0);
  const weightedBeta =
    betaWeightSum > 0
      ? Number((betaParts.reduce((a, h) => a + h.weightPct * (h.beta ?? 0), 0) / betaWeightSum).toFixed(2))
      : null;

  const debtParts = holdings.filter((h) => h.modifiedDurationYears !== null);
  const debtWeightSum = debtParts.reduce((a, h) => a + h.weightPct, 0);
  const weightedDurationYears =
    debtWeightSum > 0
      ? Number(
          (
            debtParts.reduce((a, h) => a + h.weightPct * (h.modifiedDurationYears ?? 0), 0) /
            debtWeightSum
          ).toFixed(2)
        )
      : null;

  const correlationPairs: Array<{ a: string; b: string; correlation: number | null }> = [];
  for (let i = 0; i < resolved.length && i < 6; i += 1) {
    for (let j = i + 1; j < resolved.length && j < 6; j += 1) {
      const corr =
        resolved[i].series.length >= 25 && resolved[j].series.length >= 25
          ? computeCorrelationBetweenSeries(resolved[i].series, resolved[j].series)
          : null;
      correlationPairs.push({
        a: holdings[i].identifier,
        b: holdings[j].identifier,
        correlation: corr,
      });
    }
  }
  const validCorrs = correlationPairs.map((c) => c.correlation).filter((c): c is number => c !== null);
  const avgPairwiseCorrelation =
    validCorrs.length > 0
      ? Number((validCorrs.reduce((a, b) => a + b, 0) / validCorrs.length).toFixed(2))
      : null;

  // Deterministic stress scenarios
  const equitySideWeightPct = holdings
    .filter((h) => h.assetClass !== 'debt')
    .reduce((a, h) => a + h.weightPct, 0);
  const effectiveBeta = weightedBeta ?? 1.0;
  const eqWeightFrac = equitySideWeightPct / 100;
  const debtWeightFrac = debtWeightSum / 100;

  const scenarios = [
    {
      label: 'Broad Equity Drawdown (-10%)',
      estimatedImpactPct: Number((-10 * eqWeightFrac * effectiveBeta).toFixed(2)),
      rationale: `Applies -10% equity shock across ${equitySideWeightPct.toFixed(1)}% non-debt exposure at ${effectiveBeta.toFixed(2)} beta.`,
    },
    {
      label: 'Severe Equity Stress (-20%)',
      estimatedImpactPct: Number((-20 * eqWeightFrac * effectiveBeta).toFixed(2)),
      rationale: 'Tests downside resilience assuming unchanged correlation in risk-off selloffs.',
    },
    {
      label: 'Rates +50 bps Parallel Shift',
      estimatedImpactPct: Number((-(weightedDurationYears ?? 0) * 0.5 * debtWeightFrac).toFixed(2)),
      rationale:
        debtWeightSum > 0
          ? `Duration approximation (-D_mod * +0.50%) across ${debtWeightSum.toFixed(1)}% fixed-income sleeve.`
          : 'No fixed-income duration exposure specified in portfolio.',
    },
    {
      label: 'Rates +100 bps Parallel Shift',
      estimatedImpactPct: Number((-(weightedDurationYears ?? 0) * 1.0 * debtWeightFrac).toFixed(2)),
      rationale: 'Parallel upward curve shift scenario across debt instruments.',
    },
  ];

  const overlapNotes: string[] = [];
  if (topHoldingPct >= 30) {
    overlapNotes.push(
      `High single-position concentration: ${sortedW[0].identifier} represents ${topHoldingPct.toFixed(1)}% of portfolio weight.`
    );
  }
  if (sectorExposure[0] && sectorExposure[0].pct >= 45) {
    overlapNotes.push(
      `Sector concentration alert: ${sectorExposure[0].label} accounts for ${sectorExposure[0].pct.toFixed(1)}% of weight.`
    );
  }
  for (const pair of correlationPairs) {
    if (pair.correlation !== null && pair.correlation >= 0.78) {
      overlapNotes.push(
        `High return co-movement (${pair.correlation.toFixed(2)}) between ${pair.a} and ${pair.b}; limited incremental diversification.`
      );
    }
  }

  return {
    totalInputCount,
    resolvedCount: holdings.length,
    unresolvedIdentifiers,
    totalWeightPct: Number(holdings.reduce((a, h) => a + h.weightPct, 0).toFixed(2)),
    holdings,
    assetClassAllocation,
    sectorExposure,
    concentration: {
      topHoldingPct,
      top3Pct,
      hhiScore,
      diversificationAssessment,
    },
    riskProfile: {
      weightedVolatilityPct,
      weightedBeta,
      weightedDurationYears,
      avgPairwiseCorrelation,
    },
    correlationPairs,
    scenarios,
    overlapNotes,
    dataStatus: 'CALCULATED',
    retrievedAt,
  };
}
