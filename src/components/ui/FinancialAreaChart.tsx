import React, { useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { SeriesPoint, Timeframe } from '../../types/terminal';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { formatIndianNumber, formatInternationalNumber } from '../../utils/formatters';

interface FinancialAreaChartProps {
  data: SeriesPoint[];
  timeframe: Timeframe;
  accentColor?: 'green' | 'blue';
  height?: number;
  numberFormat?: 'indian' | 'international';
  seriesLabel?: string;
}

function parseChartTime(raw: string): Time {
  if (/^\d+$/.test(raw)) {
    return Number(raw) as UTCTimestamp;
  }
  return raw as Time;
}

function formatTooltipTime(time: Time | undefined, timeframe: Timeframe): string {
  if (time === undefined) return '';
  if (typeof time === 'number') {
    const date = new Date(time * 1000);
    if (timeframe === '1D') {
      return (
        date.toLocaleTimeString('en-IN', {
          timeZone: 'UTC',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }) + ' IST'
      );
    }
    return date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return String(time);
}

export function FinancialAreaChart({
  data,
  timeframe,
  accentColor = 'green',
  height = 330,
  numberFormat = 'indian',
  seriesLabel = 'Index Level',
}: FinancialAreaChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const { chartPalette } = useResolvedTheme();
  const [hoverReadout, setHoverReadout] = useState<{
    time: string;
    value: number;
  } | null>(null);

  const strokeColor = accentColor === 'green' ? chartPalette.green : chartPalette.blue;
  const topColor =
    accentColor === 'green'
      ? chartPalette.areaTop
      : chartPalette.isDark
        ? 'rgba(49, 133, 255, 0.22)'
        : 'rgba(37, 99, 235, 0.16)';
  const bottomColor =
    accentColor === 'green'
      ? chartPalette.areaBottom
      : chartPalette.isDark
        ? 'rgba(49, 133, 255, 0.01)'
        : 'rgba(37, 99, 235, 0.0)';

  useEffect(() => {
    const container = containerRef.current;
    if (!container || data.length === 0) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height,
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
        vertLine: {
          color: chartPalette.crosshair,
          width: 1,
          style: 2,
          labelBackgroundColor: chartPalette.crosshairLabelBg,
        },
        horzLine: {
          color: chartPalette.crosshair,
          width: 1,
          style: 2,
          labelBackgroundColor: chartPalette.crosshairLabelBg,
        },
      },
      rightPriceScale: {
        borderColor: chartPalette.grid,
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: chartPalette.grid,
        timeVisible: timeframe === '1D',
        secondsVisible: false,
      },
      handleScroll: false,
      handleScale: false,
    });

    chartRef.current = chart;

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: strokeColor,
      topColor,
      bottomColor,
      lineWidth: 2,
      priceLineVisible: true,
      lastValueVisible: true,
      crosshairMarkerRadius: 4,
      crosshairMarkerBorderColor: chartPalette.background,
      crosshairMarkerBackgroundColor: strokeColor,
    });
    seriesRef.current = areaSeries;

    const formatted = data.map((d) => ({
      time: parseChartTime(d.time),
      value: d.value,
    }));

    areaSeries.setData(formatted);
    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoverReadout(null);
        return;
      }
      const point = param.seriesData.get(areaSeries) as { value?: number } | undefined;
      if (point && typeof point.value === 'number') {
        setHoverReadout({
          time: formatTooltipTime(param.time, timeframe),
          value: point.value,
        });
      } else {
        setHoverReadout(null);
      }
    });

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
      seriesRef.current = null;
      setHoverReadout(null);
    };
    // Theme palette updates are applied dynamically via applyOptions below without resetting zoom
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, timeframe, height, accentColor]);

  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart) return;

    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: chartPalette.background },
        textColor: chartPalette.textMuted,
      },
      grid: {
        vertLines: { color: chartPalette.grid },
        horzLines: { color: chartPalette.grid },
      },
      crosshair: {
        vertLine: {
          color: chartPalette.crosshair,
          labelBackgroundColor: chartPalette.crosshairLabelBg,
        },
        horzLine: {
          color: chartPalette.crosshair,
          labelBackgroundColor: chartPalette.crosshairLabelBg,
        },
      },
      rightPriceScale: { borderColor: chartPalette.grid },
      timeScale: { borderColor: chartPalette.grid },
    });

    if (series) {
      series.applyOptions({
        lineColor: strokeColor,
        topColor,
        bottomColor,
        crosshairMarkerBorderColor: chartPalette.background,
        crosshairMarkerBackgroundColor: strokeColor,
      });
    }
  }, [chartPalette, strokeColor, topColor, bottomColor]);

  const latest = data[data.length - 1];
  const displayValue = hoverReadout ? hoverReadout.value : latest?.value ?? 0;
  const formattedVal =
    numberFormat === 'indian'
      ? formatIndianNumber(displayValue, 2)
      : formatInternationalNumber(displayValue, 2);

  return (
    <div className="relative w-full" data-testid="financial-area-chart">
      <div className="mb-2 flex items-center justify-between text-xs text-nm-text-muted">
        <span>
          {seriesLabel} · {timeframe}
        </span>
        <span className="font-mono tabular-nums text-nm-text-secondary">
          {hoverReadout ? `${hoverReadout.time} · ` : 'Close · '}
          <span className="text-nm-text-primary font-medium">{formattedVal}</span>
        </span>
      </div>
      <div
        ref={containerRef}
        className="nm-chart-reveal w-full overflow-hidden rounded-md border border-nm-border-subtle bg-nm-bg-card"
        style={{ height }}
      />
    </div>
  );
}
