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
import { fetchGlobalStockChart } from '../../hooks/useEquityData';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import type { StockChartPeriod } from '../../types/equity';
import type { GlobalStockChartResponse } from '../../types/global';
import { formatSignedPercent } from '../../utils/formatters';
import { formatCurrencyAmount } from '../../utils/globalCalculations';
import { cn } from '../../utils/cn';

const PERIODS: Array<StockChartPeriod | '10Y'> = [
  '1D',
  '1W',
  '1M',
  '3M',
  '6M',
  '1Y',
  '3Y',
  '5Y',
  '10Y',
  'ALL',
];

function parseChartTime(raw: string): Time {
  if (/^\d+$/.test(raw)) return Number(raw) as UTCTimestamp;
  return raw as Time;
}

export function GlobalStockPriceChart({
  symbol,
  currency,
  numberFormat = 'indian',
}: {
  symbol: string;
  currency: string;
  numberFormat?: 'indian' | 'international';
}) {
  const { chartPalette } = useResolvedTheme();
  const [period, setPeriod] = useState<StockChartPeriod | '10Y'>('1Y');
  const [chartType, setChartType] = useState<'area' | 'candle'>('area');
  const [returnMode, setReturnMode] = useState<'original' | 'inr'>('original');
  const [showBenchmark, setShowBenchmark] = useState(false);

  const [chartData, setChartData] = useState<GlobalStockChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    time: string;
    value: number;
    fxRate?: number | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchGlobalStockChart(symbol, period, controller.signal)
      .then((res) => setChartData(res))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError('Historical price series unavailable for this global security.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [symbol, period]);

  const activeCurrency = returnMode === 'inr' ? 'INR' : chartData?.currency ?? currency;

  const periodReturnPct = useMemo(() => {
    if (!chartData) return null;
    return returnMode === 'inr'
      ? chartData.fxCoverage.inrReturnPct
      : chartData.fxCoverage.originalReturnPct;
  }, [chartData, returnMode]);

  useEffect(() => {
    const el = containerRef.current;
    const pts = chartData?.points ?? [];
    if (!el || pts.length === 0) return;

    const inrModeReady =
      returnMode === 'inr' && pts.some((p) => p.closeInr !== null && p.closeInr > 0);
    const activePts = inrModeReady
      ? pts.filter((p) => p.closeInr !== null && p.closeInr > 0)
      : pts;

    if (activePts.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 340,
      layout: {
        background: { type: ColorType.Solid, color: chartPalette.background },
        textColor: chartPalette.textMuted,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: { vertLines: { color: chartPalette.grid }, horzLines: { color: chartPalette.grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: chartPalette.crosshair, labelBackgroundColor: chartPalette.crosshairLabelBg },
        horzLine: { color: chartPalette.crosshair, labelBackgroundColor: chartPalette.crosshairLabelBg },
      },
      rightPriceScale: {
        borderColor: chartPalette.grid,
        scaleMargins: { top: 0.1, bottom: showBenchmark ? 0.1 : 0.22 },
      },
      timeScale: {
        borderColor: chartPalette.grid,
        timeVisible: period === '1D' || period === '1W',
      },
    });
    chartRef.current = chart;

    const lookup = new Map<string, (typeof activePts)[number]>();
    for (const p of activePts) lookup.set(p.time, p);

    if (showBenchmark && activePts[0]?.benchmarkClose) {
      const firstStock = inrModeReady ? activePts[0].closeInr! : activePts[0].close;
      const firstBench = activePts[0].benchmarkClose!;

      const stockLine = chart.addSeries(LineSeries, {
        color: chartPalette.green,
        lineWidth: 2,
        priceFormat: {
          type: 'custom',
          formatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
        },
      });
      stockLine.setData(
        activePts.map((p) => ({
          time: parseChartTime(p.time),
          value: Number(
            ((((inrModeReady ? p.closeInr! : p.close) - firstStock) / firstStock) * 100).toFixed(2)
          ),
        }))
      );

      const benchLine = chart.addSeries(LineSeries, {
        color: chartPalette.blue,
        lineWidth: 2,
        lineStyle: 2,
        priceFormat: {
          type: 'custom',
          formatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
        },
      });
      benchLine.setData(
        activePts
          .filter((p) => typeof p.benchmarkClose === 'number')
          .map((p) => ({
            time: parseChartTime(p.time),
            value: Number((((p.benchmarkClose! - firstBench) / firstBench) * 100).toFixed(2)),
          }))
      );
    } else {
      const firstVal = inrModeReady ? activePts[0].closeInr! : activePts[0].close;
      const lastVal = inrModeReady
        ? activePts[activePts.length - 1].closeInr!
        : activePts[activePts.length - 1].close;
      const positive = lastVal >= firstVal;

      if (!inrModeReady && chartType === 'candle') {
        const candles = chart.addSeries(CandlestickSeries, {
          upColor: chartPalette.green,
          downColor: chartPalette.red,
          borderUpColor: chartPalette.green,
          borderDownColor: chartPalette.red,
          wickUpColor: chartPalette.green,
          wickDownColor: chartPalette.red,
        });
        candles.setData(
          activePts.map((p) => ({
            time: parseChartTime(p.time),
            open: p.open,
            high: p.high,
            low: p.low,
            close: p.close,
          }))
        );
      } else {
        const area = chart.addSeries(AreaSeries, {
          lineColor: positive ? chartPalette.green : chartPalette.red,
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
          activePts.map((p) => ({
            time: parseChartTime(p.time),
            value: inrModeReady ? p.closeInr! : p.close,
          }))
        );
      }

      const volPts = activePts.filter((p) => typeof p.volume === 'number' && p.volume > 0);
      if (volPts.length > 0) {
        const volSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: 'volume' },
          priceScaleId: '',
        });
        volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        volSeries.setData(
          volPts.map((p) => ({
            time: parseChartTime(p.time),
            value: p.volume!,
            color: p.close >= p.open ? chartPalette.volumeUp : chartPalette.volumeDown,
          }))
        );
      }
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverInfo(null);
        return;
      }
      const pt = lookup.get(String(param.time));
      if (!pt) {
        setHoverInfo(null);
        return;
      }
      setHoverInfo({
        time: String(param.time),
        value: inrModeReady ? pt.closeInr! : pt.close,
        fxRate: pt.fxRateAtDate,
      });
    });

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
          chart.timeScale().fitContent();
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      setHoverInfo(null);
    };
  }, [chartData, period, chartType, returnMode, showBenchmark, chartPalette]);

  const fxCov = chartData?.fxCoverage;

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5">
      {/* Period & Currency Return View Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={cn(
                'rounded px-2.5 h-8 md:h-7 font-mono text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
                period === p
                  ? 'bg-nm-bg-elevated text-nm-blue border border-nm-blue/40'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Indian Investor Return View Toggle */}
          <div
            className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5"
            role="group"
            aria-label="Return currency basis"
          >
            <button
              type="button"
              onClick={() => setReturnMode('original')}
              className={cn(
                'rounded px-2.5 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                returnMode === 'original'
                  ? 'bg-nm-bg-elevated text-nm-text-primary'
                  : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              {currency} Returns
            </button>
            <button
              type="button"
              onClick={() => setReturnMode('inr')}
              disabled={fxCov ? !fxCov.available : false}
              className={cn(
                'rounded px-2.5 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-40',
                returnMode === 'inr'
                  ? 'bg-nm-bg-elevated text-nm-green'
                  : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              INR Returns (FX-Adj.)
            </button>
          </div>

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
              Area
            </button>
            <button
              type="button"
              onClick={() => {
                setChartType('candle');
                setShowBenchmark(false);
              }}
              disabled={returnMode === 'inr'}
              className={cn(
                'rounded px-2.5 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-40',
                !showBenchmark && chartType === 'candle' && returnMode === 'original'
                  ? 'bg-nm-bg-elevated text-nm-text-primary'
                  : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              OHLC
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

      {/* Period Summary & FX Impact Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
        {hoverInfo ? (
          <div className="flex flex-wrap items-center gap-3 text-nm-text-secondary">
            <span className="text-nm-text-muted">{hoverInfo.time}</span>
            <span className="text-nm-text-primary font-semibold">
              {formatCurrencyAmount(hoverInfo.value, activeCurrency, numberFormat)}
            </span>
            {returnMode === 'inr' && hoverInfo.fxRate && (
              <span className="text-[11px] text-nm-text-muted">
                FX @ ₹{hoverInfo.fxRate.toFixed(2)}
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-nm-text-secondary">
            <span>
              {period} Return ({activeCurrency}):
            </span>
            <span
              className={cn(
                'font-semibold',
                periodReturnPct === null
                  ? 'text-nm-text-muted'
                  : periodReturnPct >= 0
                    ? 'text-nm-green'
                    : 'text-nm-red'
              )}
            >
              {periodReturnPct !== null ? formatSignedPercent(periodReturnPct) : 'Unavailable'}
            </span>
            {fxCov && fxCov.available && fxCov.fxImpactPct !== null && (
              <span className="text-[11px] text-nm-text-muted">
                · FX Impact: {formatSignedPercent(fxCov.fxImpactPct)} (₹{fxCov.startFxRate?.toFixed(2)} → ₹{fxCov.endFxRate?.toFixed(2)})
              </span>
            )}
          </div>
        )}

        {fxCov && (
          <span className="text-[11px] font-sans text-nm-text-muted">{fxCov.source}</span>
        )}
      </div>

      {loading && !chartData ? (
        <div className="h-[340px] rounded-md border border-nm-border-subtle bg-nm-bg-secondary animate-pulse" />
      ) : error || !chartData || chartData.points.length === 0 ? (
        <div className="h-[240px] flex items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted">
          {error ?? 'Price history unavailable.'}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="w-full overflow-hidden rounded-md border border-nm-border-subtle bg-nm-bg-card"
          style={{ height: 340 }}
        />
      )}
    </div>
  );
}
