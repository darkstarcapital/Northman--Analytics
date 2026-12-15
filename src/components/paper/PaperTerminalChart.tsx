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
  type ISeriesApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  Activity,
  BookmarkCheck,
  Minus,
  MousePointer,
  Pause,
  Play,
  RotateCcw,
  Save,
  SkipForward,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  ChartDrawing,
  ChartPreferences,
  ChartTimeframe,
  DrawingToolType,
  IndicatorConfig,
  OhlcvBar,
  PaperOrder,
} from '../../types/paper';
import {
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  computeVWAP,
} from '../../utils/technicalIndicators';
import { usePaperTrading } from '../../hooks/usePaperTrading';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';
import { DEFAULT_CHART_PREFS } from './chartDefaults';

const TIMEFRAMES: ChartTimeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W', '1M'];

function normalizeBars(raw: OhlcvBar[]): OhlcvBar[] {
  const seen = new Set<number>();
  const out: OhlcvBar[] = [];
  for (const b of [...raw].sort((a, b) => a.time - b.time)) {
    if (!seen.has(b.time) && b.close > 0 && b.high >= b.low) {
      seen.add(b.time);
      out.push(b);
    }
  }
  return out;
}

export function PaperTerminalChart({
  ticker,
  workingOrders,
  replayMode,
  onToggleReplayMode,
  onActiveReplayBarChange,
  onReplayStepBar,
}: {
  ticker: string;
  workingOrders: PaperOrder[];
  replayMode: boolean;
  onToggleReplayMode: (enabled: boolean) => void;
  onActiveReplayBarChange: (bar: OhlcvBar | null) => void;
  onReplayStepBar: (bar: OhlcvBar) => Promise<void>;
}) {
  const { fetchChartBars, loadChartPrefs, saveChartPrefs } = usePaperTrading();
  const { chartPalette } = useResolvedTheme();

  const [prefs, setPrefs] = useState<ChartPreferences>(DEFAULT_CHART_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [bars, setBars] = useState<OhlcvBar[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('Historical OHLCV');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [indicatorPanelOpen, setIndicatorPanelOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<'pointer' | DrawingToolType>('pointer');
  const [trendDraftStart, setTrendDraftStart] = useState<{ time: number; price: number } | null>(null);
  const [hoverBar, setHoverBar] = useState<OhlcvBar | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  // Replay Controls
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5>(1);

  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const oscContainerRef = useRef<HTMLDivElement | null>(null);
  const mainChartRef = useRef<IChartApi | null>(null);

  // Refs for stable drawing click handler without re-creating chart
  const activeToolRef = useRef(activeTool);
  const trendDraftRef = useRef(trendDraftStart);
  const tickerRef = useRef(ticker);
  activeToolRef.current = activeTool;
  trendDraftRef.current = trendDraftStart;
  tickerRef.current = ticker;

  useEffect(() => {
    void loadChartPrefs().then((p) => {
      if (p) setPrefs(p);
      setPrefsLoaded(true);
    });
  }, [loadChartPrefs]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setReplayPlaying(false);
    setTrendDraftStart(null);

    fetchChartBars(ticker, prefs.timeframe)
      .then((res) => {
        if (!active) return;
        const clean = normalizeBars(res.bars);
        setBars(clean);
        setSourceLabel(res.source);
        const startIdx = Math.max(Math.min(20, clean.length), clean.length - 35);
        setReplayIndex(startIdx);
      })
      .catch((err) => {
        if (!active) return;
        setError((err as Error).message || 'Chart bars unavailable.');
        setBars([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ticker, prefs.timeframe, fetchChartBars]);

  const displayedBars = useMemo(() => {
    if (!replayMode) return bars;
    if (bars.length === 0) return [];
    const idx = Math.max(1, Math.min(replayIndex, bars.length));
    return bars.slice(0, idx);
  }, [bars, replayMode, replayIndex]);

  const currentReplayBar = useMemo(() => {
    if (!replayMode || displayedBars.length === 0) return null;
    return displayedBars[displayedBars.length - 1];
  }, [replayMode, displayedBars]);

  useEffect(() => {
    onActiveReplayBarChange(currentReplayBar);
  }, [currentReplayBar, onActiveReplayBarChange]);

  // Replay Auto-Play Timer
  useEffect(() => {
    if (!replayMode || !replayPlaying || bars.length === 0) return;
    if (replayIndex >= bars.length) {
      setReplayPlaying(false);
      return;
    }
    const intervalMs = replaySpeed === 5 ? 450 : replaySpeed === 2 ? 900 : 1600;
    const id = setInterval(() => {
      setReplayIndex((prev) => {
        const next = Math.min(bars.length, prev + 1);
        const steppedBar = bars[next - 1];
        if (steppedBar) {
          void onReplayStepBar(steppedBar);
        }
        if (next >= bars.length) {
          setReplayPlaying(false);
        }
        return next;
      });
    }, intervalMs);
    return () => clearInterval(id);
  }, [replayMode, replayPlaying, replaySpeed, replayIndex, bars, onReplayStepBar]);

  const handleManualStep = () => {
    if (bars.length === 0 || replayIndex >= bars.length) return;
    const next = Math.min(bars.length, replayIndex + 1);
    setReplayIndex(next);
    const bar = bars[next - 1];
    if (bar) void onReplayStepBar(bar);
  };

  const handleResetReplay = () => {
    setReplayPlaying(false);
    setReplayIndex(Math.max(Math.min(20, bars.length), bars.length - 35));
  };

  const symbolDrawings = useMemo(
    () => prefs.drawings.filter((d) => d.symbol === ticker),
    [prefs.drawings, ticker]
  );

  const hasRsi = prefs.indicators.some((i) => i.type === 'RSI' && i.enabled);
  const hasMacd = prefs.indicators.some((i) => i.type === 'MACD' && i.enabled);
  const hasAtr = prefs.indicators.some((i) => i.type === 'ATR' && i.enabled);
  const hasOscillator = hasRsi || hasMacd || hasAtr;

  // Render Main Price + Overlays + Drawings Chart
  useEffect(() => {
    const el = mainContainerRef.current;
    if (!el || displayedBars.length === 0) return;

    const intraday = ['1m', '5m', '15m', '30m', '1h', '4h'].includes(prefs.timeframe);
    const chart = createChart(el, {
      width: el.clientWidth,
      height: hasOscillator ? 340 : 420,
      layout: {
        background: { type: ColorType.Solid, color: chartPalette.surface },
        textColor: chartPalette.textSecondary,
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
        scaleMargins: { top: 0.08, bottom: 0.2 },
      },
      timeScale: {
        borderColor: chartPalette.grid,
        timeVisible: intraday,
        secondsVisible: false,
      },
    });
    mainChartRef.current = chart;

    const barMap = new Map<number, OhlcvBar>();
    for (const b of displayedBars) barMap.set(b.time, b);

    let mainSeries: ISeriesApi<'Candlestick' | 'Line' | 'Area'>;

    if (prefs.chartStyle === 'line') {
      const s = chart.addSeries(LineSeries, {
        color: chartPalette.green,
        lineWidth: 2,
      });
      s.setData(
        displayedBars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
      );
      mainSeries = s;
    } else if (prefs.chartStyle === 'area') {
      const first = displayedBars[0].close;
      const last = displayedBars[displayedBars.length - 1].close;
      const pos = last >= first;
      const s = chart.addSeries(AreaSeries, {
        lineColor: pos ? chartPalette.green : chartPalette.red,
        topColor: pos
          ? chartPalette.areaTop
          : chartPalette.isDark
            ? 'rgba(255, 69, 103, 0.22)'
            : 'rgba(220, 38, 38, 0.16)',
        bottomColor: pos
          ? chartPalette.areaBottom
          : chartPalette.isDark
            ? 'rgba(255, 69, 103, 0.01)'
            : 'rgba(220, 38, 38, 0.0)',
        lineWidth: 2,
      });
      s.setData(
        displayedBars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close }))
      );
      mainSeries = s;
    } else {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: chartPalette.green,
        downColor: chartPalette.red,
        borderUpColor: chartPalette.green,
        borderDownColor: chartPalette.red,
        wickUpColor: chartPalette.green,
        wickDownColor: chartPalette.red,
      });
      s.setData(
        displayedBars.map((b) => ({
          time: b.time as UTCTimestamp,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
      mainSeries = s;
    }

    // Overlays: Volume, SMA, EMA, VWAP, Bollinger
    const volCfg = prefs.indicators.find((i) => i.type === 'VOLUME' && i.enabled);
    if (volCfg) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volSeries.setData(
        displayedBars.map((b) => ({
          time: b.time as UTCTimestamp,
          value: b.volume,
          color: b.close >= b.open ? 'rgba(0, 208, 132, 0.24)' : 'rgba(255, 69, 103, 0.24)',
        }))
      );
    }

    for (const ind of prefs.indicators) {
      if (!ind.enabled) continue;
      if (ind.type === 'SMA') {
        const pts = computeSMA(displayedBars, ind.period);
        if (pts.length > 0) {
          const line = chart.addSeries(LineSeries, { color: ind.color, lineWidth: 1, title: `SMA ${ind.period}` });
          line.setData(pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        }
      } else if (ind.type === 'EMA') {
        const pts = computeEMA(displayedBars, ind.period);
        if (pts.length > 0) {
          const line = chart.addSeries(LineSeries, { color: ind.color, lineWidth: 1, title: `EMA ${ind.period}` });
          line.setData(pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        }
      } else if (ind.type === 'VWAP') {
        const pts = computeVWAP(displayedBars);
        if (pts.length > 0) {
          const line = chart.addSeries(LineSeries, { color: ind.color, lineWidth: 1, lineStyle: 1, title: 'VWAP' });
          line.setData(pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        }
      } else if (ind.type === 'BOLLINGER') {
        const bb = computeBollingerBands(displayedBars, ind.period, ind.stdDev ?? 2);
        if (bb.length > 0) {
          const up = chart.addSeries(LineSeries, { color: ind.color, lineWidth: 1, lineStyle: 2 });
          const lo = chart.addSeries(LineSeries, { color: ind.color, lineWidth: 1, lineStyle: 2 });
          up.setData(bb.map((p) => ({ time: p.time as UTCTimestamp, value: p.upper })));
          lo.setData(bb.map((p) => ({ time: p.time as UTCTimestamp, value: p.lower })));
        }
      }
    }

    // Working Orders plotted directly on price chart
    for (const ord of workingOrders) {
      const priceLevel = ord.limitPrice ?? ord.stopPrice ?? ord.stopLossPrice ?? ord.takeProfitPrice;
      if (!priceLevel) continue;
      const isBuy = ord.side === 'BUY' || ord.side === 'COVER';
      mainSeries.createPriceLine({
        price: priceLevel,
        color: isBuy ? '#00D084' : '#FF4567',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `${ord.side} ${ord.orderType} x${ord.remainingQuantity}`,
      });
    }

    // Persisted User Chart Drawings (Horizontal lines, Trendlines, Annotations)
    for (const drw of symbolDrawings) {
      if (drw.type === 'horizontal') {
        mainSeries.createPriceLine({
          price: drw.p1Price,
          color: drw.color,
          lineWidth: 1,
          lineStyle: 0,
          axisLabelVisible: true,
          title: drw.label || `Line $${drw.p1Price.toFixed(2)}`,
        });
      } else if (drw.type === 'annotation') {
        mainSeries.createPriceLine({
          price: drw.p1Price,
          color: '#F5B942',
          lineWidth: 1,
          lineStyle: 3,
          axisLabelVisible: true,
          title: `Note: ${drw.label || 'Level'}`,
        });
      } else if (drw.type === 'trendline' && drw.p2Time && drw.p2Price !== undefined) {
        const pts = [
          { time: drw.p1Time as UTCTimestamp, value: drw.p1Price },
          { time: drw.p2Time as UTCTimestamp, value: drw.p2Price },
        ].sort((a, b) => Number(a.time) - Number(b.time));
        if (pts[0].time !== pts[1].time) {
          const tl = chart.addSeries(LineSeries, {
            color: drw.color,
            lineWidth: 2,
            lastValueVisible: false,
            priceLineVisible: false,
          });
          tl.setData(pts);
        }
      }
    }

    chart.subscribeCrosshairMove((param: MouseEventParams<Time>) => {
      if (!param.time) {
        setHoverBar(null);
        return;
      }
      const b = barMap.get(Number(param.time));
      setHoverBar(b ?? null);
    });

    chart.subscribeClick((param: MouseEventParams<Time>) => {
      const tool = activeToolRef.current;
      if (tool === 'pointer' || !param.point || !param.time) return;
      const clickedPrice = mainSeries.coordinateToPrice(param.point.y);
      const clickedTime = Number(param.time);
      if (clickedPrice === null || !Number.isFinite(clickedPrice) || !Number.isFinite(clickedTime)) return;
      const roundedPrice = Number(clickedPrice.toFixed(2));

      if (tool === 'horizontal') {
        const newDrawing: ChartDrawing = {
          id: `drw-${Date.now()}`,
          symbol: tickerRef.current,
          type: 'horizontal',
          p1Time: clickedTime,
          p1Price: roundedPrice,
          color: '#3185FF',
        };
        setPrefs((prev) => ({ ...prev, drawings: [...prev.drawings, newDrawing] }));
        setActiveTool('pointer');
      } else if (tool === 'annotation') {
        const newDrawing: ChartDrawing = {
          id: `drw-${Date.now()}`,
          symbol: tickerRef.current,
          type: 'annotation',
          p1Time: clickedTime,
          p1Price: roundedPrice,
          label: `Key $${roundedPrice.toFixed(2)}`,
          color: '#F5B942',
        };
        setPrefs((prev) => ({ ...prev, drawings: [...prev.drawings, newDrawing] }));
        setActiveTool('pointer');
      } else if (tool === 'trendline') {
        const start = trendDraftRef.current;
        if (!start) {
          setTrendDraftStart({ time: clickedTime, price: roundedPrice });
        } else {
          const newDrawing: ChartDrawing = {
            id: `drw-${Date.now()}`,
            symbol: tickerRef.current,
            type: 'trendline',
            p1Time: start.time,
            p1Price: start.price,
            p2Time: clickedTime,
            p2Price: roundedPrice,
            color: '#00D084',
          };
          setPrefs((prev) => ({ ...prev, drawings: [...prev.drawings, newDrawing] }));
          setTrendDraftStart(null);
          setActiveTool('pointer');
        }
      }
    });

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0) {
          chart.applyOptions({ width: e.contentRect.width });
          chart.timeScale().fitContent();
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      mainChartRef.current = null;
    };
  }, [displayedBars, prefs.chartStyle, prefs.timeframe, prefs.indicators, symbolDrawings, workingOrders, hasOscillator, chartPalette]);

  // Render Oscillator Sub-Chart (RSI / MACD / ATR) when enabled
  useEffect(() => {
    const el = oscContainerRef.current;
    if (!el || !hasOscillator || displayedBars.length < 30) return;

    const intraday = ['1m', '5m', '15m', '30m', '1h', '4h'].includes(prefs.timeframe);
    const osc = createChart(el, {
      width: el.clientWidth,
      height: 120,
      layout: {
        background: { type: ColorType.Solid, color: chartPalette.surface },
        textColor: chartPalette.textSecondary,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
      },
      grid: { vertLines: { color: chartPalette.grid }, horzLines: { color: chartPalette.grid } },
      rightPriceScale: { borderColor: chartPalette.grid },
      timeScale: { borderColor: chartPalette.grid, timeVisible: intraday },
    });

    const rsiCfg = prefs.indicators.find((i) => i.type === 'RSI' && i.enabled);
    const macdCfg = prefs.indicators.find((i) => i.type === 'MACD' && i.enabled);
    const atrCfg = prefs.indicators.find((i) => i.type === 'ATR' && i.enabled);

    if (macdCfg) {
      const m = computeMACD(
        displayedBars,
        macdCfg.fastPeriod ?? 12,
        macdCfg.slowPeriod ?? 26,
        macdCfg.signalPeriod ?? 9
      );
      if (m.length > 0) {
        const hist = osc.addSeries(HistogramSeries, { priceScaleId: 'right' });
        hist.setData(
          m.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.histogram,
            color: p.histogram >= 0 ? 'rgba(0, 208, 132, 0.5)' : 'rgba(255, 69, 103, 0.5)',
          }))
        );
        const ml = osc.addSeries(LineSeries, { color: '#3185FF', lineWidth: 1, title: 'MACD' });
        const sl = osc.addSeries(LineSeries, { color: '#F5B942', lineWidth: 1, title: 'Sig' });
        ml.setData(m.map((p) => ({ time: p.time as UTCTimestamp, value: p.macd })));
        sl.setData(m.map((p) => ({ time: p.time as UTCTimestamp, value: p.signal })));
      }
    } else if (rsiCfg) {
      const r = computeRSI(displayedBars, rsiCfg.period);
      if (r.length > 0) {
        const line = osc.addSeries(LineSeries, { color: rsiCfg.color, lineWidth: 2, title: `RSI(${rsiCfg.period})` });
        line.setData(r.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        line.createPriceLine({ price: 70, color: '#FF4567', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        line.createPriceLine({ price: 30, color: '#00D084', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
      }
    } else if (atrCfg) {
      const a = computeATR(displayedBars, atrCfg.period);
      if (a.length > 0) {
        const line = osc.addSeries(LineSeries, { color: atrCfg.color, lineWidth: 2, title: `ATR(${atrCfg.period})` });
        line.setData(a.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      }
    }

    osc.timeScale().fitContent();
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0) {
          osc.applyOptions({ width: e.contentRect.width });
          osc.timeScale().fitContent();
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      osc.remove();
    };
  }, [displayedBars, hasOscillator, prefs.indicators, prefs.timeframe, chartPalette]);

  const toggleIndicator = (id: string) => {
    setPrefs((prev) => ({
      ...prev,
      indicators: prev.indicators.map((ind) =>
        ind.id === id ? { ...ind, enabled: !ind.enabled } : ind
      ),
    }));
  };

  const updateIndicatorPeriod = (id: string, period: number) => {
    const clean = Math.max(2, Math.min(200, Math.floor(period)));
    setPrefs((prev) => ({
      ...prev,
      indicators: prev.indicators.map((ind) => (ind.id === id ? { ...ind, period: clean } : ind)),
    }));
  };

  const handleSavePreferences = async () => {
    await saveChartPrefs(prefs);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const activeBar = hoverBar ?? displayedBars[displayedBars.length - 1] ?? null;

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 space-y-2.5">
      {/* Top Chart Controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-nm-border-subtle pb-2">
        {/* Timeframe Selector */}
        <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, timeframe: tf }))}
              className={cn(
                'rounded px-1.5 h-7 font-mono text-[11px] font-medium cursor-pointer whitespace-nowrap',
                prefs.timeframe === tf
                  ? 'bg-nm-bg-elevated text-nm-green border border-nm-green/40'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              {tf}
            </button>
          ))}
        </div>

        {/* Style, Indicators, Drawings, Save, Replay Toggle */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
            {(['candlestick', 'line', 'area'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPrefs((p) => ({ ...p, chartStyle: st }))}
                className={cn(
                  'rounded px-1.5 h-6 text-[11px] capitalize cursor-pointer',
                  prefs.chartStyle === st
                    ? 'bg-nm-bg-elevated text-nm-text-primary'
                    : 'text-nm-text-muted hover:text-nm-text-primary'
                )}
              >
                {st === 'candlestick' ? 'Candles' : st}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIndicatorPanelOpen((o) => !o)}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded border px-1.5 text-[11px] cursor-pointer',
              indicatorPanelOpen
                ? 'border-nm-blue/50 bg-nm-bg-elevated text-nm-blue'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Indicators</span>
          </button>

          {/* Drawing Tools */}
          <div className="inline-flex items-center rounded border border-nm-border bg-nm-bg-secondary p-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveTool('pointer');
                setTrendDraftStart(null);
              }}
              title="Inspect Crosshair"
              className={cn(
                'rounded px-1.5 h-6 cursor-pointer',
                activeTool === 'pointer' ? 'bg-nm-bg-elevated text-nm-green' : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              <MousePointer className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTool('horizontal');
                setTrendDraftStart(null);
              }}
              title="Draw Horizontal Price Line (Click chart)"
              className={cn(
                'rounded px-1.5 h-6 cursor-pointer',
                activeTool === 'horizontal' ? 'bg-nm-bg-elevated text-nm-blue' : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTool('trendline');
                setTrendDraftStart(null);
              }}
              title="Draw Trendline (Click start then end)"
              className={cn(
                'rounded px-1.5 h-6 cursor-pointer',
                activeTool === 'trendline' ? 'bg-nm-bg-elevated text-nm-green' : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              <TrendingUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTool('annotation');
                setTrendDraftStart(null);
              }}
              title="Pin Price Note (Click chart)"
              className={cn(
                'rounded px-1.5 h-6 cursor-pointer',
                activeTool === 'annotation' ? 'bg-nm-bg-elevated text-nm-amber' : 'text-nm-text-muted hover:text-nm-text-primary'
              )}
            >
              <StickyNote className="h-3 w-3" />
            </button>
            {symbolDrawings.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setPrefs((p) => ({
                    ...p,
                    drawings: p.drawings.filter((d) => d.symbol !== ticker),
                  }))
                }
                title="Clear Drawings on Symbol"
                className="rounded px-1.5 h-6 text-nm-text-muted hover:text-nm-red cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>

          {prefsLoaded && (
            <button
              type="button"
              onClick={() => void handleSavePreferences()}
              title="Persist Chart Style, Indicators & Drawings"
              className="inline-flex h-7 items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2 text-[11px] text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              {savedToast ? (
                <BookmarkCheck className="h-3 w-3 text-nm-green" />
              ) : (
                <Save className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">{savedToast ? 'Saved' : 'Save Layout'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleReplayMode(!replayMode)}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium cursor-pointer',
              replayMode
                ? 'border-nm-amber/60 bg-nm-amber/15 text-nm-amber'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            <Activity className="h-3 w-3" />
            <span>{replayMode ? 'Replay ON' : 'Bar Replay'}</span>
          </button>
        </div>
      </div>

      {/* Indicator Configurator Drawer */}
      {indicatorPanelOpen && (
        <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {prefs.indicators.map((ind: IndicatorConfig) => (
            <div
              key={ind.id}
              className="flex items-center justify-between gap-2 rounded border border-nm-border-subtle bg-nm-bg-card px-2 py-1.5 text-[11px]"
            >
              <label className="flex items-center gap-1.5 cursor-pointer text-nm-text-primary">
                <input
                  type="checkbox"
                  checked={ind.enabled}
                  onChange={() => toggleIndicator(ind.id)}
                  className="accent-nm-green"
                />
                <span>{ind.type}</span>
              </label>
              {ind.type !== 'VWAP' && ind.type !== 'VOLUME' && (
                <input
                  type="number"
                  min={2}
                  max={200}
                  value={ind.period}
                  onChange={(e) => updateIndicatorPeriod(ind.id, Number(e.target.value))}
                  aria-label={`${ind.type} period`}
                  className="w-12 rounded border border-nm-border bg-nm-bg-secondary px-1 py-0.5 text-right font-mono text-[10px] text-nm-text-primary"
                />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Historical Replay Controls Bar */}
      {replayMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-nm-amber/40 bg-nm-amber/10 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2 font-mono text-[11px] text-nm-amber">
            <span className="font-semibold">HISTORICAL REPLAY MODE</span>
            <span className="text-nm-text-secondary">
              Bar {Math.min(replayIndex, bars.length)}/{bars.length}
              {currentReplayBar &&
                ` · ${new Date(currentReplayBar.time * 1000).toISOString().slice(0, 16).replace('T', ' ')} · Close $${currentReplayBar.close.toFixed(2)}`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReplayPlaying((p) => !p)}
              className="inline-flex h-7 items-center gap-1 rounded border border-nm-amber/50 bg-nm-bg-secondary px-2.5 text-[11px] text-nm-amber hover:bg-nm-bg-elevated cursor-pointer"
            >
              {replayPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span>{replayPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={handleManualStep}
              disabled={replayIndex >= bars.length}
              className="inline-flex h-7 items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-[11px] text-nm-text-primary hover:border-nm-green disabled:opacity-40 cursor-pointer"
            >
              <SkipForward className="h-3 w-3" />
              <span>Step +1 Bar</span>
            </button>
            <button
              type="button"
              onClick={() => setReplaySpeed((s) => (s === 1 ? 2 : s === 2 ? 5 : 1))}
              className="inline-flex h-7 items-center rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-[11px] text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              {replaySpeed}x
            </button>
            <button
              type="button"
              onClick={handleResetReplay}
              title="Reset replay window"
              className="inline-flex h-7 items-center rounded border border-nm-border bg-nm-bg-secondary px-2 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Drawing Hint */}
      {activeTool !== 'pointer' && (
        <div className="rounded border border-nm-blue/40 bg-nm-blue/10 px-2.5 py-1 text-[11px] text-nm-blue">
          {activeTool === 'horizontal' && 'Click anywhere on the chart to place a Horizontal Price Line.'}
          {activeTool === 'annotation' && 'Click anywhere on the chart to pin a Price Annotation.'}
          {activeTool === 'trendline' &&
            (trendDraftStart
              ? `Start locked at $${trendDraftStart.price.toFixed(2)} — click second point to draw trendline.`
              : 'Click first point on the chart to start Trendline.')}
        </div>
      )}

      {/* OHLC Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
        {activeBar ? (
          <div className="flex flex-wrap items-center gap-3 text-nm-text-secondary">
            <span className="text-nm-text-muted">
              {new Date(activeBar.time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC
            </span>
            <span>
              O <strong className="text-nm-text-primary">${activeBar.open.toFixed(2)}</strong>
            </span>
            <span>
              H <strong className="text-nm-green">${activeBar.high.toFixed(2)}</strong>
            </span>
            <span>
              L <strong className="text-nm-red">${activeBar.low.toFixed(2)}</strong>
            </span>
            <span>
              C <strong className="text-nm-text-primary">${activeBar.close.toFixed(2)}</strong>
            </span>
            <span>
              Vol <strong className="text-nm-text-secondary">{activeBar.volume.toLocaleString('en-US')}</strong>
            </span>
          </div>
        ) : (
          <span className="text-nm-text-muted">Loading OHLCV series...</span>
        )}
        <span className="font-sans text-[10px] text-nm-text-muted">{sourceLabel}</span>
      </div>

      {/* Main Chart Container */}
      {loading && bars.length === 0 ? (
        <div className="h-[420px] rounded border border-nm-border-subtle bg-nm-bg-secondary animate-pulse" />
      ) : error || displayedBars.length === 0 ? (
        <div className="h-[360px] flex items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted">
          {error ?? 'No historical bars available for this timeframe.'}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div
            ref={mainContainerRef}
            className="w-full overflow-hidden rounded border border-nm-border-subtle bg-nm-bg-secondary"
            style={{ height: hasOscillator ? 340 : 420 }}
          />
          {hasOscillator && (
            <div
              ref={oscContainerRef}
              className="w-full overflow-hidden rounded border border-nm-border-subtle bg-nm-bg-secondary"
              style={{ height: 120 }}
            />
          )}
        </div>
      )}
    </div>
  );
}
