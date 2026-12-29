import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { NavPoint } from '../../types/multiAsset';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { useNmReducedMotion } from '../../motion';
import { cn } from '../../utils/cn';

const CHART_EASE = [0.22, 1, 0.36, 1] as const;

export interface MultiLineSeriesInput {
  id: string;
  label: string;
  color: string;
  points: NavPoint[];
  dashed?: boolean;
}

const CHART_HEIGHT = 260;

/**
 * Interactive multi-line comparison chart with normalized base-100 toggle,
 * range zoom, legend toggles, and responsive SVG hover crosshair.
 */
export function MultiSeriesLineChart({
  title,
  subtitle,
  series,
  normalizeDefault = true,
  ySuffix = '',
  sourceLabel,
  notice,
}: {
  title: string;
  subtitle?: string;
  series: MultiLineSeriesInput[];
  normalizeDefault?: boolean;
  ySuffix?: string;
  sourceLabel?: string;
  notice?: string;
}) {
  const { chartPalette } = useResolvedTheme();
  const reducedMotion = useNmReducedMotion();
  const [range, setRange] = useState<'3M' | '6M' | '1Y' | '3Y' | 'ALL'>('1Y');
  const [normalized, setNormalized] = useState(normalizeDefault);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const activeSeries = useMemo(
    () => series.filter((s) => !hiddenIds.has(s.id) && s.points.length >= 2),
    [series, hiddenIds]
  );

  // Determine common date grid from first active series within selected range
  const { dates, plotted } = useMemo(() => {
    if (activeSeries.length === 0) return { dates: [] as string[], plotted: [] as Array<{ id: string; label: string; color: string; dashed?: boolean; values: Array<number | null> }> };

    const allDatesSet = new Set<string>();
    for (const s of activeSeries) {
      for (const p of s.points) allDatesSet.add(p.date);
    }
    const sortedDates = Array.from(allDatesSet).sort();
    const latestStr = sortedDates[sortedDates.length - 1];
    const latestMs = Date.parse(latestStr);
    const daysMap: Record<typeof range, number> = {
      '3M': 92,
      '6M': 183,
      '1Y': 366,
      '3Y': 366 * 3,
      ALL: 366 * 50,
    };
    const cutoffMs = latestMs - daysMap[range] * 86_400_000;
    const rangedDates = sortedDates.filter((d) => Date.parse(d) >= cutoffMs);

    // Downsample evenly to <= 180 points for crisp SVG rendering
    const step = Math.max(1, Math.floor(rangedDates.length / 180));
    const sampledDates = rangedDates.filter((_, i) => i % step === 0 || i === rangedDates.length - 1);

    const plottedSeries = activeSeries.map((s) => {
      const map = new Map<string, number>();
      for (const p of s.points) map.set(p.date, p.value);

      // Carry-forward nearest prior value within sampled grid
      let lastKnown: number | null = null;
      let baseVal: number | null = null;
      const values: Array<number | null> = [];

      // Seed lastKnown from just before sampledDates[0]
      const firstDate = sampledDates[0];
      for (let i = s.points.length - 1; i >= 0; i -= 1) {
        if (s.points[i].date <= firstDate) {
          lastKnown = s.points[i].value;
          break;
        }
      }

      for (const d of sampledDates) {
        const direct = map.get(d);
        if (direct !== undefined) lastKnown = direct;
        if (lastKnown === null) {
          values.push(null);
          continue;
        }
        if (baseVal === null) baseVal = lastKnown;
        const val = normalized && baseVal > 0 ? (lastKnown / baseVal) * 100 : lastKnown;
        values.push(Number(val.toFixed(2)));
      }
      return { id: s.id, label: s.label, color: s.color, dashed: s.dashed, values };
    });

    return { dates: sampledDates, plotted: plottedSeries };
  }, [activeSeries, range, normalized]);

  const { minVal, maxVal } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const s of plotted) {
      for (const v of s.values) {
        if (v !== null) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { minVal: 0, maxVal: 100 };
    const pad = Math.max(0.5, (max - min) * 0.08);
    return { minVal: min - pad, maxVal: max + pad };
  }, [plotted]);

  const width = 760;
  const padL = 54;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = CHART_HEIGHT - padT - padB;

  const yToPx = (val: number) => {
    if (maxVal === minVal) return padT + innerH / 2;
    return padT + ((maxVal - val) / (maxVal - minVal)) * innerH;
  };
  const xToPx = (idx: number) => {
    if (dates.length <= 1) return padL;
    return padL + (idx / (dates.length - 1)) * innerW;
  };

  const toggleSeries = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (series.length - next.size > 1) next.add(id);
      return next;
    });
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * (maxVal - minVal));

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-nm-text-primary">{title}</h3>
          {subtitle && <p className="text-[11px] text-nm-text-muted">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNormalized((n) => !n)}
            className={cn(
              'rounded border px-2 py-1 text-[11px] font-mono whitespace-nowrap shrink-0 cursor-pointer',
              normalized
                ? 'border-nm-blue/50 bg-nm-blue/15 text-nm-blue'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
            )}
          >
            {normalized ? 'Rebased = 100' : 'Raw Value'}
          </button>
          <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
            {(['3M', '6M', '1Y', '3Y', 'ALL'] as const).map((r) => {
              const active = range === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={cn(
                    'relative px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer whitespace-nowrap shrink-0 transition-colors',
                    active ? 'text-nm-green' : 'text-nm-text-muted hover:text-nm-text-primary'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={`chart-range-${title.replace(/\s+/g, '-')}`}
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: CHART_EASE }}
                      className="absolute inset-0 rounded bg-nm-bg-elevated"
                    />
                  )}
                  <span className="relative z-10">{r}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded border border-nm-amber/30 bg-nm-amber/10 px-2.5 py-1.5 text-[11px] text-nm-amber">
          {notice}
        </div>
      )}

      {/* Interactive Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px]">
        {series.map((s) => {
          const isHidden = hiddenIds.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleSeries(s.id)}
              className={cn(
                'inline-flex items-center gap-1.5 cursor-pointer transition-opacity whitespace-nowrap',
                isHidden ? 'opacity-40' : 'opacity-100'
              )}
            >
              <span
                className="h-2 w-4 rounded-xs inline-block"
                style={{ backgroundColor: s.color }}
              />
              <span className="text-nm-text-secondary">{s.label}</span>
            </button>
          );
        })}
      </div>

      {dates.length < 2 ? (
        <div className="h-[220px] flex items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted">
          Historical series unavailable for this window.
        </div>
      ) : (
        <div className="relative w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
            className="w-full h-[205px] sm:h-[240px] select-none touch-pan-y"
            onMouseLeave={() => setHoverIdx(null)}
            onTouchEnd={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * width;
              const clamped = Math.max(padL, Math.min(width - padR, relX));
              const idx = Math.round(((clamped - padL) / innerW) * (dates.length - 1));
              setHoverIdx(Math.max(0, Math.min(dates.length - 1, idx)));
            }}
            onTouchStart={(e) => {
              const touch = e.touches[0];
              if (!touch) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((touch.clientX - rect.left) / rect.width) * width;
              const clamped = Math.max(padL, Math.min(width - padR, relX));
              const idx = Math.round(((clamped - padL) / innerW) * (dates.length - 1));
              setHoverIdx(Math.max(0, Math.min(dates.length - 1, idx)));
            }}
            onTouchMove={(e) => {
              const touch = e.touches[0];
              if (!touch) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((touch.clientX - rect.left) / rect.width) * width;
              const clamped = Math.max(padL, Math.min(width - padR, relX));
              const idx = Math.round(((clamped - padL) / innerW) * (dates.length - 1));
              setHoverIdx(Math.max(0, Math.min(dates.length - 1, idx)));
            }}
          >
            {yTicks.map((tv, i) => {
              const py = yToPx(tv);
              return (
                <g key={i}>
                  <line x1={padL} y1={py} x2={width - padR} y2={py} stroke={chartPalette.grid} strokeWidth="1" />
                  <text
                    x={padL - 6}
                    y={py + 3}
                    textAnchor="end"
                    fill={chartPalette.textMuted}
                    fontSize="10"
                    fontFamily="ui-monospace, monospace"
                  >
                    {tv.toFixed(normalized ? 0 : 2)}
                    {!normalized ? ySuffix : ''}
                  </text>
                </g>
              );
            })}

            {plotted.map((s) => {
              const dParts: string[] = [];
              let penDown = false;
              s.values.forEach((v, idx) => {
                if (v === null) {
                  penDown = false;
                  return;
                }
                const px = xToPx(idx).toFixed(1);
                const py = yToPx(v).toFixed(1);
                dParts.push(`${penDown ? 'L' : 'M'}${px},${py}`);
                penDown = true;
              });
              return (
                <motion.path
                  key={`${s.id}-${range}-${normalized ? 'n' : 'r'}`}
                  d={dParts.join(' ')}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="1.8"
                  strokeDasharray={s.dashed ? '4 3' : undefined}
                  initial={reducedMotion || s.dashed ? false : { pathLength: 0, opacity: 0.4 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.55, ease: CHART_EASE }}
                />
              );
            })}

            {hoverIdx !== null && (
              <line
                x1={xToPx(hoverIdx)}
                y1={padT}
                x2={xToPx(hoverIdx)}
                y2={CHART_HEIGHT - padB}
                stroke={chartPalette.crosshair}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* X-axis dates */}
            {[0, Math.floor(dates.length / 2), dates.length - 1].map((idx) => (
              <text
                key={idx}
                x={xToPx(idx)}
                y={CHART_HEIGHT - 8}
                textAnchor={idx === 0 ? 'start' : idx === dates.length - 1 ? 'end' : 'middle'}
                fill={chartPalette.textMuted}
                fontSize="10"
                fontFamily="ui-monospace, monospace"
              >
                {dates[idx]}
              </text>
            ))}
          </svg>

          {hoverIdx !== null && (
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-nm-border-subtle bg-nm-bg-secondary px-3 py-1.5 text-[11px] font-mono tabular-nums">
              <span className="text-nm-text-secondary">{dates[hoverIdx]}</span>
              {plotted.map((s) => (
                <span key={s.id} style={{ color: s.color }}>
                  {s.label}: {s.values[hoverIdx] !== null ? `${s.values[hoverIdx]?.toFixed(2)}${normalized ? '' : ySuffix}` : '—'}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {sourceLabel && <div className="text-[10px] text-nm-text-muted">Source: {sourceLabel}</div>}
    </div>
  );
}

/**
 * Drawdown Area Chart showing historical underwater capital losses.
 */
export function DrawdownAreaChart({
  title,
  drawdownSeries,
}: {
  title: string;
  drawdownSeries: Array<{ date: string; drawdownPct: number }>;
}) {
  const { chartPalette } = useResolvedTheme();
  const width = 760;
  const height = 180;
  const padL = 48;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const sampled = useMemo(() => {
    const step = Math.max(1, Math.floor(drawdownSeries.length / 160));
    return drawdownSeries.filter((_, i) => i % step === 0 || i === drawdownSeries.length - 1);
  }, [drawdownSeries]);

  if (sampled.length < 2) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 text-xs text-nm-text-muted">
        {title}: Insufficient series depth for drawdown analysis.
      </div>
    );
  }

  const minDd = Math.min(-2, ...sampled.map((d) => d.drawdownPct));
  const yToPx = (v: number) => padT + ((0 - v) / (0 - minDd)) * innerH;
  const xToPx = (i: number) => padL + (i / (sampled.length - 1)) * innerW;

  const linePath = sampled
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xToPx(i).toFixed(1)},${yToPx(pt.drawdownPct).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xToPx(sampled.length - 1).toFixed(1)},${padT} L${padL},${padT} Z`;

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-nm-text-primary">{title}</h3>
        <span className="font-mono text-xs text-nm-red">
          Max DD {Math.min(...sampled.map((d) => d.drawdownPct)).toFixed(2)}%
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[170px]">
        {[0, minDd / 2, minDd].map((tick, idx) => (
          <g key={idx}>
            <line x1={padL} y1={yToPx(tick)} x2={width - padR} y2={yToPx(tick)} stroke={chartPalette.grid} />
            <text
              x={padL - 6}
              y={yToPx(tick) + 3}
              textAnchor="end"
              fill={chartPalette.textMuted}
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {tick.toFixed(0)}%
            </text>
          </g>
        ))}
        <path d={areaPath} fill={chartPalette.red} fillOpacity="0.16" />
        <path d={linePath} fill="none" stroke={chartPalette.red} strokeWidth="1.5" />
        <text x={padL} y={height - 6} fill={chartPalette.textMuted} fontSize="10" fontFamily="ui-monospace, monospace">
          {sampled[0].date}
        </text>
        <text x={width - padR} y={height - 6} textAnchor="end" fill={chartPalette.textMuted} fontSize="10" fontFamily="ui-monospace, monospace">
          {sampled[sampled.length - 1].date}
        </text>
      </svg>
    </div>
  );
}

/**
 * Interactive Yield Curve & Historical Comparison Chart.
 */
export function YieldCurveChart({
  title,
  subtitle,
  points,
  accentColor,
}: {
  title: string;
  subtitle?: string;
  points: Array<{
    tenorLabel: string;
    tenorYears: number;
    yieldPct: number | null;
    previousDayYieldPct?: number | null;
    oneMonthAgoYieldPct?: number | null;
    oneYearAgoYieldPct?: number | null;
    isInterpolated?: boolean;
  }>;
  accentColor?: string;
}) {
  const { chartPalette } = useResolvedTheme();
  const resolvedAccent = accentColor ?? chartPalette.green;
  const [show1M, setShow1M] = useState(true);
  const [show1Y, setShow1Y] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const valid = points.filter((p) => p.yieldPct !== null);
  if (valid.length === 0) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 text-xs text-nm-text-muted">
        {title}: Yield curve observations unavailable.
      </div>
    );
  }

  const allVals: number[] = [];
  for (const p of points) {
    if (p.yieldPct !== null) allVals.push(p.yieldPct);
    if (show1M && p.oneMonthAgoYieldPct != null) allVals.push(p.oneMonthAgoYieldPct);
    if (show1Y && p.oneYearAgoYieldPct != null) allVals.push(p.oneYearAgoYieldPct);
  }
  const minY = Math.floor((Math.min(...allVals) - 0.25) * 4) / 4;
  const maxY = Math.ceil((Math.max(...allVals) + 0.25) * 4) / 4;

  const width = 760;
  const height = 250;
  const padL = 48;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const xAt = (idx: number) =>
    points.length <= 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW;
  const yAt = (y: number) =>
    maxY === minY ? padT + innerH / 2 : padT + ((maxY - y) / (maxY - minY)) * innerH;

  const buildPath = (getter: (p: (typeof points)[number]) => number | null | undefined) => {
    const parts: string[] = [];
    let down = false;
    points.forEach((p, idx) => {
      const v = getter(p);
      if (v === null || v === undefined) {
        down = false;
        return;
      }
      parts.push(`${down ? 'L' : 'M'}${xAt(idx).toFixed(1)},${yAt(v).toFixed(1)}`);
      down = true;
    });
    return parts.join(' ');
  };

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-nm-text-primary">{title}</h3>
          {subtitle && <p className="text-[11px] text-nm-text-muted">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setShow1M((v) => !v)}
            className={cn(
              'rounded border px-2 py-0.5 font-mono cursor-pointer whitespace-nowrap',
              show1M
                ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-muted'
            )}
          >
            1M Ago
          </button>
          <button
            type="button"
            onClick={() => setShow1Y((v) => !v)}
            className={cn(
              'rounded border px-2 py-0.5 font-mono cursor-pointer whitespace-nowrap',
              show1Y
                ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-muted'
            )}
          >
            1Y Ago
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[200px] sm:h-[230px] select-none touch-pan-y"
        onMouseLeave={() => setHoverIdx(null)}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          if (!touch || points.length <= 1) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((touch.clientX - rect.left) / rect.width) * width;
          const clamped = Math.max(padL, Math.min(width - padR, relX));
          const idx = Math.round(((clamped - padL) / innerW) * (points.length - 1));
          setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
        }}
        onTouchMove={(e) => {
          const touch = e.touches[0];
          if (!touch || points.length <= 1) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((touch.clientX - rect.left) / rect.width) * width;
          const clamped = Math.max(padL, Math.min(width - padR, relX));
          const idx = Math.round(((clamped - padL) / innerW) * (points.length - 1));
          setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
        }}
      >
        {[0, 0.33, 0.66, 1].map((t, i) => {
          const val = minY + t * (maxY - minY);
          const py = yAt(val);
          return (
            <g key={i}>
              <line x1={padL} y1={py} x2={width - padR} y2={py} stroke={chartPalette.grid} />
              <text
                x={padL - 6}
                y={py + 3}
                textAnchor="end"
                fill={chartPalette.textMuted}
                fontSize="10"
                fontFamily="ui-monospace, monospace"
              >
                {val.toFixed(2)}%
              </text>
            </g>
          );
        })}

        {show1Y && (
          <path
            d={buildPath((p) => p.oneYearAgoYieldPct)}
            fill="none"
            stroke={chartPalette.amber}
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        )}
        {show1M && (
          <path
            d={buildPath((p) => p.oneMonthAgoYieldPct)}
            fill="none"
            stroke={chartPalette.blue}
            strokeWidth="1.5"
            strokeDasharray="2 2"
          />
        )}
        <path d={buildPath((p) => p.yieldPct)} fill="none" stroke={resolvedAccent} strokeWidth="2.2" />

        {points.map((p, idx) => {
          const cx = xAt(idx);
          return (
            <g key={p.tenorLabel} onMouseEnter={() => setHoverIdx(idx)} onClick={() => setHoverIdx(idx)}>
              {p.yieldPct !== null && (
                <circle
                  cx={cx}
                  cy={yAt(p.yieldPct)}
                  r={hoverIdx === idx ? 5 : 3.5}
                  fill={p.isInterpolated ? chartPalette.background : resolvedAccent}
                  stroke={resolvedAccent}
                  strokeWidth="1.8"
                />
              )}
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                fill={hoverIdx === idx ? chartPalette.text : chartPalette.textMuted}
                fontSize="10"
                fontFamily="ui-monospace, monospace"
              >
                {p.tenorLabel}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && points[hoverIdx] && (
        <div className="flex flex-wrap items-center gap-4 rounded border border-nm-border-subtle bg-nm-bg-secondary px-3 py-1.5 text-[11px] font-mono tabular-nums">
          <span className="text-nm-text-primary">Tenor: {points[hoverIdx].tenorLabel}</span>
          <span style={{ color: resolvedAccent }}>
            Current: {points[hoverIdx].yieldPct !== null ? `${points[hoverIdx].yieldPct?.toFixed(3)}%` : '—'}
            {points[hoverIdx].isInterpolated ? ' (Estimated)' : ''}
          </span>
          {points[hoverIdx].oneMonthAgoYieldPct != null && (
            <span className="text-nm-blue">1M Ago: {points[hoverIdx].oneMonthAgoYieldPct?.toFixed(3)}%</span>
          )}
          {points[hoverIdx].oneYearAgoYieldPct != null && (
            <span className="text-nm-amber">1Y Ago: {points[hoverIdx].oneYearAgoYieldPct?.toFixed(3)}%</span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Horizontal Stacked / Allocation Bar Chart for Sector Weights, Ratings, or Maturity Ladder.
 */
export function HorizontalBarBreakdown({
  title,
  subtitle,
  items,
  valueSuffix = '%',
  color,
}: {
  title: string;
  subtitle?: string;
  items: Array<{ label: string; value: number; displayRight?: string; color?: string }>;
  valueSuffix?: string;
  color?: string;
}) {
  const { chartPalette } = useResolvedTheme();
  const barColor = color ?? chartPalette.blue;
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-nm-text-primary">{title}</h3>
        {subtitle && <p className="text-[11px] text-nm-text-muted">{subtitle}</p>}
      </div>
      {items.length === 0 ? (
        <div className="text-xs text-nm-text-muted py-6 text-center">Breakdown data unavailable.</div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-nm-text-secondary truncate pr-3">{item.label}</span>
                <span className="font-mono tabular-nums text-nm-text-primary shrink-0">
                  {item.displayRight ?? `${item.value.toFixed(1)}${valueSuffix}`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-nm-bg-elevated overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(2, (item.value / maxVal) * 100))}%`,
                    backgroundColor: item.color ?? barColor,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
