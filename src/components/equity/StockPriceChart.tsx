import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { fetchStockChart } from '../../hooks/useEquityData';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import type { StockChartPeriod, StockChartResponse } from '../../types/equity';
import {
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import { cn } from '../../utils/cn';

const PERIODS: StockChartPeriod[] = ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', 'ALL'];

function parseChartTime(raw: string): Time {
  if (/^\d+$/.test(raw)) {
    return Number(raw) as UTCTimestamp;
  }
  return raw as Time;
}

function formatHoverDate(time: Time | undefined, period: StockChartPeriod): string {
  if (time === undefined) return '';
  if (typeof time === 'number') {
    const d = new Date(time * 1000);
    if (period === '1D' || period === '1W') {
      return (
        d.toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }) + ' IST'
      );
    }
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return String(time);
}

export function StockPriceChart({
  symbol,
  numberFormat = 'indian',
}: {
  symbol: string;
  numberFormat?: 'indian' | 'international';
}) {
  const { chartPalette } = useResolvedTheme();
  const [period, setPeriod] = useState<StockChartPeriod>('1Y');
  const [chartType, setChartType] = useState<'area' | 'candle'>('area');
  const [showBenchmark, setShowBenchmark] = useState(false);
  const [chartData, setChartData] = useState<StockChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    time: string;
    close: number;
    open?: number;
    high?: number;
    low?: number;
    volume?: number | null;
    benchPct?: number | null;
    stockPct?: number | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchStockChart(symbol, period, controller.signal)
      .then((res) => {
        setChartData(res);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setError('Historical price series unavailable for this security.');
      })
      .finally(() => {
        setLoading(false);
      });
    return () => controller.abort();
  }, [symbol, period]);

  const periodStats = useMemo(() => {
    const pts = chartData?.points ?? [];
    if (pts.length === 0) return null;
    const first = pts[0].close;
    const last = pts[pts.length - 1].close;
    let hi = -Infinity;
    let lo = Infinity;
    for (const p of pts) {
      if (p.high > hi) hi = p.high;
      if (p.low < lo) lo = p.low;
    }
    const pct = first > 0 ? ((last - first) / first) * 100 : 0;
    return { first, last, high: hi, low: lo, pct };
  }, [chartData]);

  useEffect(() => {
    const container = containerRef.current;
    const pts = chartData?.points ?? [];
    if (!container || pts.length === 0) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 340,
      layout: {
        background: { type: ColorType.Solid, color: chartPalette.background },
        textColor: chartPalette.textMuted,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: chartPalette.grid },
        horzLines: { color: chartPalette.grid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: chartPalette.crosshair, width: 1, style: 2, labelBackgroundColor: chartPalette.crosshairLabelBg },
        horzLine: { color: chartPalette.crosshair, width: 1, style: 2, labelBackgroundColor: chartPalette.crosshairLabelBg },
      },
      rightPriceScale: {
        borderColor: chartPalette.grid,
        scaleMargins: { top: 0.1, bottom: showBenchmark ? 0.1 : 0.24 },
      },
      timeScale: {
        borderColor: chartPalette.grid,
        timeVisible: period === '1D' || period === '1W',
        secondsVisible: false,
      },
    });
    chartRef.current = chart;

    const firstStock = pts[0].close;
    const firstBench = pts.find((p) => typeof p.benchmarkClose === 'number')?.benchmarkClose;

    const stockSeriesLookup = new Map<string, (typeof pts)[number]>();
    for (const p of pts) {
      stockSeriesLookup.set(p.time, p);
    }

    if (showBenchmark && firstBench && firstBench > 0) {
      const stockLine = chart.addSeries(LineSeries, {
        color: chartPalette.green,
        lineWidth: 2,
        priceFormat: {
          type: 'custom',
          formatter: (val: number) => `${val >= 0 ? '+' : ''}${val.toFixed(1)}%`,
        },
      });
      stockLine.setData(
        pts.map((p) => ({
          time: parseChartTime(p.time),
          value: Number((((p.close - firstStock) / firstStock) * 100).toFixed(2)),
        }))
      );

      const benchPts = pts.filter((p) => typeof p.benchmarkClose === 'number');
      if (benchPts.length > 0) {
        const benchLine = chart.addSeries(LineSeries, {
          color: chartPalette.blue,
          lineWidth: 2,
          lineStyle: 2,
          priceFormat: {
            type: 'custom',
            formatter: (val: number) => `${val >= 0 ? '+' : ''}${val.toFixed(1)}%`,
          },
        });
        benchLine.setData(
          benchPts.map((p) => ({
            time: parseChartTime(p.time),
            value: Number((((p.benchmarkClose! - firstBench) / firstBench) * 100).toFixed(2)),
          }))
        );
      }

      chart.subscribeCrosshairMove((param) => {
        if (!param.time) {
          setHoverInfo(null);
          return;
        }
        const key = String(param.time);
        const pt = stockSeriesLookup.get(key);
        if (!pt) {
          setHoverInfo(null);
          return;
        }
        setHoverInfo({
          time: formatHoverDate(param.time, period),
          close: pt.close,
          volume: pt.volume,
          stockPct: ((pt.close - firstStock) / firstStock) * 100,
          benchPct:
            pt.benchmarkClose && firstBench
              ? ((pt.benchmarkClose - firstBench) / firstBench) * 100
              : null,
        });
      });
    } else {
      const positive = (periodStats?.pct ?? 0) >= 0;
      const stroke = positive ? chartPalette.green : chartPalette.red;

      if (chartType === 'candle') {
        const candles = chart.addSeries(CandlestickSeries, {
          upColor: chartPalette.green,
          downColor: chartPalette.red,
          borderUpColor: chartPalette.green,
          borderDownColor: chartPalette.red,
          wickUpColor: chartPalette.green,
          wickDownColor: chartPalette.red,
        });
        candles.setData(
          pts.map((p) => ({
            time: parseChartTime(p.time),
            open: p.open,
            high: p.high,
            low: p.low,
            close: p.close,
          }))
        );
      } else {
        const area = chart.addSeries(AreaSeries, {
          lineColor: stroke,
          topColor: positive
            ? chartPalette.areaTop
            : chartPalette.isDark
              ? 'rgba(255, 69, 103, 0.22)'
              : 'rgba(220, 38, 38, 0.16)',
          bottomColor: positive
            ? chartPalette.areaBottom
            : chartPalette.isDark
              ? 'rgba(255, 69, 103, 0.01)'
              : 'rgba(220, 38, 38, 0.0)',
          lineWidth: 2,
        });
        area.setData(
          pts.map((p) => ({
            time: parseChartTime(p.time),
            value: p.close,
          }))
        );
      }

      const volPts = pts.filter((p) => typeof p.volume === 'number' && p.volume > 0);
      if (volPts.length > 0) {
        const volSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: 'volume' },
          priceScaleId: '',
        });
        volSeries.priceScale().applyOptions({
          scaleMargins: { top: 0.8, bottom: 0 },
        });
        volSeries.setData(
          volPts.map((p) => ({
            time: parseChartTime(p.time),
            value: p.volume!,
            color: p.close >= p.open ? chartPalette.volumeUp : chartPalette.volumeDown,
          }))
        );
      }

      chart.subscribeCrosshairMove((param) => {
        if (!param.time) {
          setHoverInfo(null);
          return;
        }
        const key = String(param.time);
        const pt = stockSeriesLookup.get(key);
        if (!pt) {
          setHoverInfo(null);
          return;
        }
        setHoverInfo({
          time: formatHoverDate(param.time, period),
          close: pt.close,
          open: pt.open,
          high: pt.high,
          low: pt.low,
          volume: pt.volume,
        });
      });
    }

    chart.timeScale().fitContent();

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
          chart.timeScale().fitContent();
        }
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      setHoverInfo(null);
    };
  }, [chartData, period, chartType, showBenchmark, periodStats, chartPalette]);

  const fmtNum = (val: number) =>
    numberFormat === 'indian' ? formatIndianNumber(val, 2) : formatInternationalNumber(val, 2);

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5">
      {/* Top Toolbar: Period Selector + Style & Benchmark Toggle */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={cn(
                'rounded px-2.5 h-9 md:h-7 font-mono text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                period === p
                  ? 'bg-nm-bg-elevated text-nm-green border border-nm-green/40'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
            <button
              type="button"
              onClick={() => {
                setChartType('area');
                setShowBenchmark(false);
              }}
              className={cn(
                'rounded px-2.5 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                !showBenchmark && chartType === 'area'
                  ? 'bg-nm-bg-elevated text-nm-text-primary'
                  : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              Line / Area
            </button>
            <button
              type="button"
              onClick={() => {
                setChartType('candle');
                setShowBenchmark(false);
              }}
              className={cn(
                'rounded px-2.5 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                !showBenchmark && chartType === 'candle'
                  ? 'bg-nm-bg-elevated text-nm-text-primary'
                  : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              OHLC Candles
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBenchmark((b) => !b)}
            className={cn(
              'rounded border px-2.5 h-8 md:h-7 text-[11px] font-medium cursor-pointer whitespace-nowrap',
              showBenchmark
                ? 'border-nm-blue/50 bg-nm-bg-elevated text-nm-blue'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            vs {chartData?.benchmarkName ?? 'Benchmark'}
          </button>
        </div>
      </div>

      {/* Live Hover / Period Summary Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-nm-text-secondary">
        {hoverInfo ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-nm-text-muted">{hoverInfo.time}</span>
            <span className="text-nm-text-primary font-semibold">
              {formatINR(hoverInfo.close, 2, numberFormat)}
            </span>
            {showBenchmark && hoverInfo.stockPct !== undefined && hoverInfo.stockPct !== null && (
              <>
                <span className="text-nm-green">
                  {symbol}: {formatSignedPercent(hoverInfo.stockPct)}
                </span>
                {hoverInfo.benchPct !== null && hoverInfo.benchPct !== undefined && (
                  <span className="text-nm-blue">
                    {chartData?.benchmarkName}: {formatSignedPercent(hoverInfo.benchPct)}
                  </span>
                )}
              </>
            )}
            {!showBenchmark && hoverInfo.high !== undefined && hoverInfo.low !== undefined && (
              <span className="text-[11px] text-nm-text-muted">
                H {fmtNum(hoverInfo.high)} · L {fmtNum(hoverInfo.low)}
              </span>
            )}
          </div>
        ) : periodStats ? (
          <div className="flex flex-wrap items-center gap-3">
            <span>Period Return ({period}):</span>
            <span className={periodStats.pct >= 0 ? 'text-nm-green' : 'text-nm-red'}>
              {formatSignedPercent(periodStats.pct)}
            </span>
            <span className="text-nm-text-muted">
              Range {fmtNum(periodStats.low)} – {fmtNum(periodStats.high)}
            </span>
          </div>
        ) : (
          <span>Price &amp; Volume History</span>
        )}

        {showBenchmark && (
          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-nm-green">— {symbol} (%)</span>
            <span className="text-nm-blue">-- {chartData?.benchmarkName} (%)</span>
          </div>
        )}
      </div>

      {/* Chart Canvas */}
      {loading && !chartData ? (
        <div className="h-[340px] rounded-md border border-nm-border-subtle bg-nm-bg-secondary animate-pulse" />
      ) : error || !chartData || chartData.points.length === 0 ? (
        <div className="h-[240px] flex items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted">
          {error ?? 'Price history unavailable for this timeframe or listing.'}
        </div>
      ) : (
        <div
          ref={containerRef}
          data-testid="stock-price-chart"
          className="w-full overflow-hidden rounded-md border border-nm-border-subtle bg-nm-bg-card"
          style={{ height: 340 }}
        />
      )}
    </div>
  );
}
