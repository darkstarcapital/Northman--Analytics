import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Maximize2, X } from 'lucide-react';
import {
  ECO_EASE,
  EcoYearBadge,
  formatCompactCountryName,
  formatEcoValue,
  isPercentageIndicator,
  isYearsIndicator,
} from './EconomiaCommon';

export interface EcoChartPoint {
  period: string;
  value: number | null;
  statusFlag?: string;
}

export interface EcoChartSeries {
  id: string;
  label: string;
  color: string;
  points: EcoChartPoint[];
}

export const ECO_SERIES_COLORS = [
  '#356AE6', // Cobalt
  '#16A394', // Teal
  '#B9821F', // Ochre
  '#C94A5A', // Rose
  '#5B5BD6', // Indigo
  '#2D7A4D', // Forest
  '#D96B27', // Amber
  '#0E7490', // Cyan
  '#7C3AED', // Violet
  '#475569', // Slate
];

interface EconomiaChartProps {
  series: EcoChartSeries[];
  unit?: string | null;
  height?: number;
  kind?: 'line' | 'bar';
  emptyMessage?: string;
  title?: string;
  showMarkers?: boolean;
  allowFullscreen?: boolean;
}

function niceNumber(range: number, round: boolean): number {
  if (range <= 0 || !Number.isFinite(range)) return 1;
  const exponent = Math.floor(Math.log10(range));
  const fraction = range / Math.pow(10, exponent);
  let niceFraction: number;
  if (round) {
    if (fraction < 1.5) niceFraction = 1;
    else if (fraction < 3) niceFraction = 2;
    else if (fraction < 7) niceFraction = 5;
    else niceFraction = 10;
  } else {
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
  }
  return niceFraction * Math.pow(10, exponent);
}

function computeNiceTicks(rawMin: number, rawMax: number, targetCount = 5): {
  lo: number;
  hi: number;
  ticks: number[];
} {
  if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
    return { lo: 0, hi: 1, ticks: [0, 0.5, 1] };
  }
  let min = rawMin;
  let max = rawMax;
  if (min === max) {
    const pad = Math.abs(min) * 0.2 || 1;
    min -= pad;
    max += pad;
  }
  const range = niceNumber(max - min, false);
  const step = niceNumber(range / Math.max(2, targetCount - 1), true);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  const safety = 20;
  for (let i = 0; i <= safety; i += 1) {
    const v = lo + i * step;
    // avoid floating point -0 or 1.9999999999
    const clean = Math.abs(v) < step * 1e-6 ? 0 : Number(v.toPrecision(10));
    if (clean > hi + step * 1e-6) break;
    ticks.push(clean);
  }
  return { lo, hi, ticks };
}

function selectXAxisTickIndices(periods: string[], plotW: number, targetCount = 6): number[] {
  const n = periods.length;
  if (n === 0) return [];
  if (n <= 1) return [0];
  if (n <= targetCount) return periods.map((_, i) => i);

  // Estimate min pixel spacing based on label text length (roughly 6.8px per char + generous gap)
  const sampleLen = Math.max(...periods.map((p) => p.length), 4);
  const minGapPx = Math.max(54, sampleLen * 8 + 18);
  const xOf = (idx: number) => (idx / (n - 1)) * plotW;

  const step = Math.max(1, Math.ceil((n - 1) / Math.max(2, targetCount - 1)));
  const indices: number[] = [];
  for (let i = 0; i < n; i += step) {
    indices.push(i);
  }
  const last = n - 1;
  if (indices[indices.length - 1] !== last) {
    const prev = indices[indices.length - 1];
    if (xOf(last) - xOf(prev) < minGapPx && indices.length > 1) {
      // Replace penultimate tick with the final period so labels never collide
      indices[indices.length - 1] = last;
    } else if (xOf(last) - xOf(prev) >= minGapPx) {
      indices.push(last);
    }
  }
  // Final collision sweep left-to-right just in case
  const clean: number[] = [indices[0]];
  for (let k = 1; k < indices.length; k += 1) {
    const curr = indices[k];
    const prev = clean[clean.length - 1];
    if (xOf(curr) - xOf(prev) >= minGapPx) {
      clean.push(curr);
    } else if (k === indices.length - 1 && clean.length > 1) {
      clean[clean.length - 1] = curr;
    }
  }
  return clean;
}

function formatAxisTick(
  val: number,
  unit: string | null | undefined,
  labelHint: string | null | undefined,
  allTicks: number[]
): string {
  if (!Number.isFinite(val)) return '—';
  const rawUnit = (unit ?? '').trim();
  const lowerUnit = rawUnit.toLowerCase();
  const isCurrency =
    lowerUnit.includes('us$') || lowerUnit.includes('usd') || lowerUnit.includes('international $');
  const isEur = lowerUnit.includes('eur');
  const isPct = !isCurrency && !isEur && isPercentageIndicator(rawUnit, labelHint);
  const isYrs = !isCurrency && !isEur && !isPct && isYearsIndicator(rawUnit, labelHint);

  const maxAbs = allTicks.reduce((acc, t) => (Number.isFinite(t) ? Math.max(acc, Math.abs(t)) : acc), 0);

  let scale = 1;
  let suffix = '';
  if (isCurrency) {
    if (maxAbs >= 1e12) {
      scale = 1e12;
      suffix = 'T';
    } else if (maxAbs >= 1e9) {
      scale = 1e9;
      suffix = 'B';
    } else if (maxAbs >= 1e6) {
      scale = 1e6;
      suffix = 'M';
    } else if (maxAbs >= 1e4) {
      scale = 1e3;
      suffix = 'K';
    }
  } else if (isEur) {
    suffix = ' €M';
  } else if (isPct) {
    suffix = '%';
  } else if (isYrs) {
    suffix = ' yrs';
  } else {
    if (maxAbs >= 1e12) {
      scale = 1e12;
      suffix = 'T';
    } else if (maxAbs >= 1e9) {
      scale = 1e9;
      suffix = 'B';
    } else if (maxAbs >= 1e6) {
      scale = 1e6;
      suffix = 'M';
    } else if (maxAbs >= 1e4) {
      scale = 1e3;
      suffix = 'K';
    }
  }

  const scaledTicks = allTicks.filter(Number.isFinite).map((t) => t / scale);
  let decimals = 0;
  for (const d of [0, 1, 2]) {
    const allExact = scaledTicks.every((st) => Math.abs(st - Number(st.toFixed(d))) < 1e-4);
    decimals = d;
    if (allExact) break;
  }

  const scaled = val / scale;
  const normalized = Math.abs(scaled) < 1e-9 ? 0 : scaled;
  const numStr =
    scale === 1 && decimals === 0 && !isPct && !isYrs
      ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(normalized)
      : normalized.toFixed(decimals);

  if (isCurrency) {
    if (normalized === 0) return '$0';
    return normalized < 0 ? `-$${numStr.replace('-', '')}${suffix}` : `$${numStr}${suffix}`;
  }
  return `${numStr}${suffix}`;
}

function EconomiaChartCanvas({
  series,
  unit,
  height = 280,
  kind = 'line',
  emptyMessage = 'No observations available to chart.',
  showMarkers,
  labelHint,
}: Omit<EconomiaChartProps, 'title' | 'allowFullscreen'> & { labelHint?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [measuredW, setMeasuredW] = useState(760);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && Number.isFinite(w) && w > 200) {
        setMeasuredW(Math.round(w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { periods, yMin, yMax, tickValues, matrix, hasEstimateOrProj } = useMemo(() => {
    const pSet = new Set<string>();
    let min = Infinity;
    let max = -Infinity;
    let flagFound = false;

    for (const s of series) {
      for (const pt of s.points) {
        if (pt.value !== null && Number.isFinite(pt.value)) {
          pSet.add(pt.period);
          if (pt.value < min) min = pt.value;
          if (pt.value > max) max = pt.value;
          if (pt.statusFlag === 'projection' || pt.statusFlag === 'forecast' || pt.statusFlag === 'estimate') {
            flagFound = true;
          }
        }
      }
    }

    const sortedPeriods = [...pSet].sort();
    if (!sortedPeriods.length || !Number.isFinite(min) || !Number.isFinite(max)) {
      return {
        periods: [] as string[],
        yMin: 0,
        yMax: 1,
        tickValues: [0, 0.5, 1],
        matrix: [] as Array<Array<EcoChartPoint | null>>,
        hasEstimateOrProj: false,
      };
    }

    if (kind === 'bar' && min > 0) min = 0;
    const { lo, hi, ticks } = computeNiceTicks(min, max, 5);
    const finalLo = kind === 'bar' && min === 0 ? Math.max(0, lo) : lo;

    const rows = series.map((s) => {
      const map = new Map(s.points.map((p) => [p.period, p]));
      return sortedPeriods.map((p) => map.get(p) ?? null);
    });

    return {
      periods: sortedPeriods,
      yMin: finalLo,
      yMax: hi,
      tickValues: ticks.filter((t) => t >= finalLo - 1e-9),
      matrix: rows,
      hasEstimateOrProj: flagFound,
    };
  }, [series, kind]);

  if (!periods.length) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border text-xs py-12"
        style={{
          backgroundColor: 'var(--eco-bg)',
          borderColor: 'var(--eco-border)',
          color: 'var(--eco-muted)',
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  const autoMarkers = showMarkers ?? periods.length <= 24;
  const W = Math.max(300, measuredW);
  const isCompactW = W < 480;
  const H = isCompactW ? Math.min(height, 240) : height;
  const PAD_L = isCompactW ? 52 : 66;
  const PAD_R = isCompactW ? 12 : 24;
  const PAD_T = 16;
  const PAD_B = 30;
  const plotW = Math.max(120, W - PAD_L - PAD_R);
  const plotH = Math.max(100, H - PAD_T - PAD_B);

  const xOf = (idx: number) =>
    periods.length === 1 ? PAD_L + plotW / 2 : PAD_L + (idx / (periods.length - 1)) * plotW;
  const yOf = (val: number) => PAD_T + plotH - ((val - yMin) / (yMax - yMin || 1)) * plotH;

  const xTickIndices = selectXAxisTickIndices(periods, plotW, isCompactW ? 4 : 6);
  const chartAnimKey = `${series.map((s) => s.id).join('|')}-${periods.length}-${periods[0]}-${periods[periods.length - 1]}`;

  return (
    <div className="space-y-2">
      {(series.length > 1 || hasEstimateOrProj) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {series.length > 1 &&
              series.map((s) => (
                <span key={s.id} className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--eco-ink-soft)' }}>
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span>{s.label}</span>
                </span>
              ))}
          </div>
          {hasEstimateOrProj && (
            <span className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
              Solid: actual · Dashed: forecast / projection · Dotted: estimate
            </span>
          )}
        </div>
      )}

      <div ref={wrapRef} className="relative w-full" onMouseLeave={() => setHoverIdx(null)}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block select-none overflow-visible"
          role="img"
          aria-label={`Chart displaying ${series.map((s) => s.label).join(', ')}`}
        >
          {/* Gridlines & Y ticks */}
          {tickValues.map((tv, i) => {
            const y = yOf(tv);
            return (
              <g key={i}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke={Math.abs(tv) < 1e-9 ? '#94a3b8' : '#e2e8f0'}
                  strokeWidth={Math.abs(tv) < 1e-9 ? 1.15 : 0.8}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748b"
                  className="eco-num"
                >
                  {formatAxisTick(tv, unit, labelHint, tickValues)}
                </text>
              </g>
            );
          })}

          {/* Series */}
          {kind === 'bar' && series.length === 1 ? (
            matrix[0].map((pt, idx) => {
              if (!pt || pt.value === null) return null;
              const barW = Math.max(4, Math.min(28, plotW / periods.length - 4));
              const x = xOf(idx) - barW / 2;
              const yZero = yOf(Math.max(0, yMin));
              const yVal = yOf(pt.value);
              const top = Math.min(yZero, yVal);
              const bh = Math.max(1.5, Math.abs(yZero - yVal));
              const isEst = pt.statusFlag === 'projection' || pt.statusFlag === 'forecast' || pt.statusFlag === 'estimate';
              return (
                <rect
                  key={pt.period}
                  x={x}
                  y={top}
                  width={barW}
                  height={bh}
                  rx="2"
                  fill={isEst ? '#769eef' : series[0].color}
                  opacity={hoverIdx === null || hoverIdx === idx ? 0.92 : 0.4}
                />
              );
            })
          ) : (
            series.map((s, sIdx) => {
              const pts = matrix[sIdx];
              const solidSegments: string[] = [];
              const projSegments: string[] = [];
              const estSegments: string[] = [];
              let currentPath = '';
              let currentKind: 'solid' | 'proj' | 'est' = 'solid';
              const areaPoints: string[] = [];

              const flush = () => {
                if (!currentPath) return;
                if (currentKind === 'proj') projSegments.push(currentPath);
                else if (currentKind === 'est') estSegments.push(currentPath);
                else solidSegments.push(currentPath);
                currentPath = '';
              };

              for (let i = 0; i < pts.length; i += 1) {
                const pt = pts[i];
                if (!pt || pt.value === null) {
                  // Strict gap — never interpolate across missing observations
                  flush();
                  continue;
                }
                const x = xOf(i);
                const y = yOf(pt.value);
                const segKind: 'solid' | 'proj' | 'est' =
                  pt.statusFlag === 'projection' || pt.statusFlag === 'forecast'
                    ? 'proj'
                    : pt.statusFlag === 'estimate'
                      ? 'est'
                      : 'solid';
                if (!currentPath) {
                  currentPath = `M${x.toFixed(1)},${y.toFixed(1)}`;
                  currentKind = segKind;
                } else if (segKind !== currentKind) {
                  currentPath += ` L${x.toFixed(1)},${y.toFixed(1)}`;
                  flush();
                  currentPath = `M${x.toFixed(1)},${y.toFixed(1)}`;
                  currentKind = segKind;
                } else {
                  currentPath += ` L${x.toFixed(1)},${y.toFixed(1)}`;
                }
                if (series.length === 1) {
                  areaPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
                }
              }
              flush();

              const firstValidIdx = pts.findIndex((p) => p && p.value !== null);
              let lastValidIdx = -1;
              for (let i = pts.length - 1; i >= 0; i -= 1) {
                if (pts[i] && pts[i]!.value !== null) {
                  lastValidIdx = i;
                  break;
                }
              }

              return (
                <g key={s.id}>
                  {series.length === 1 && areaPoints.length > 1 && firstValidIdx >= 0 && lastValidIdx >= 0 && (
                    <polygon
                      points={`${xOf(firstValidIdx).toFixed(1)},${(PAD_T + plotH).toFixed(1)} ${areaPoints.join(' ')} ${xOf(lastValidIdx).toFixed(1)},${(PAD_T + plotH).toFixed(1)}`}
                      fill={s.color}
                      opacity="0.07"
                    />
                  )}
                  {solidSegments.map((d, k) => (
                    <motion.path
                      key={`${chartAnimKey}-s-${k}`}
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={{ pathLength: 0, opacity: 0.35 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.6, ease: ECO_EASE }}
                    />
                  ))}
                  {estSegments.map((d, k) => (
                    <motion.path
                      key={`${chartAnimKey}-e-${k}`}
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2"
                      strokeDasharray="2 3"
                      strokeLinecap="round"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.45, delay: 0.15, ease: ECO_EASE }}
                    />
                  ))}
                  {projSegments.map((d, k) => (
                    <motion.path
                      key={`${chartAnimKey}-p-${k}`}
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2"
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.45, delay: 0.2, ease: ECO_EASE }}
                    />
                  ))}
                  {autoMarkers &&
                    pts.map((pt, idx) =>
                      pt && pt.value !== null ? (
                        <circle
                          key={`m-${idx}`}
                          cx={xOf(idx)}
                          cy={yOf(pt.value)}
                          r={hoverIdx === idx ? 4.2 : 2.3}
                          fill={pt.statusFlag === 'projection' || pt.statusFlag === 'forecast' ? '#ffffff' : s.color}
                          stroke={s.color}
                          strokeWidth={pt.statusFlag === 'projection' || pt.statusFlag === 'forecast' ? 1.8 : 0.8}
                        />
                      ) : null
                    )}
                  {!autoMarkers && hoverIdx !== null && pts[hoverIdx] && pts[hoverIdx]!.value !== null && (
                    <circle
                      cx={xOf(hoverIdx)}
                      cy={yOf(pts[hoverIdx]!.value!)}
                      r="4"
                      fill="#ffffff"
                      stroke={s.color}
                      strokeWidth="2.2"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* Hover vertical guideline */}
          {hoverIdx !== null && (
            <line
              x1={xOf(hoverIdx)}
              y1={PAD_T}
              x2={xOf(hoverIdx)}
              y2={PAD_T + plotH}
              stroke="#68778a"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.6"
            />
          )}

          {/* X-axis period labels */}
          {xTickIndices.map((idx) => {
            const p = periods[idx];
            const isLast = idx === periods.length - 1;
            const isFirst = idx === 0;
            const anchor = isLast && periods.length > 1 ? 'end' : isFirst && periods.length > 1 ? 'start' : 'middle';
            const xPos = xOf(idx);
            return (
              <text
                key={`${p}-${idx}`}
                x={xPos}
                y={H - 10}
                textAnchor={anchor}
                fontSize="11"
                fill="#64748b"
                className="eco-num"
              >
                {p}
              </text>
            );
          })}

          {/* Invisible interaction columns */}
          {periods.map((p, idx) => {
            const colW = periods.length === 1 ? plotW : plotW / (periods.length - 1);
            return (
              <rect
                key={`hit-${p}`}
                x={xOf(idx) - colW / 2}
                y={PAD_T}
                width={colW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>

        {/* Crosshair Tooltip */}
        {hoverIdx !== null && (
          <div
            className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-xs eco-num"
            style={{
              backgroundColor: 'var(--eco-surface-alt)',
              borderColor: 'var(--eco-border)',
            }}
          >
            <span className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
              Period {periods[hoverIdx]}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {series.map((s, sIdx) => {
                const pt = matrix[sIdx][hoverIdx];
                return (
                  <span key={s.id} className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                    <span style={{ color: 'var(--eco-ink-soft)' }}>{s.label}:</span>
                    <strong style={{ color: 'var(--eco-ink)' }}>
                      {pt && pt.value !== null ? formatEcoValue(pt.value, unit, false, labelHint) : 'No data'}
                    </strong>
                    {(pt?.statusFlag === 'projection' || pt?.statusFlag === 'forecast' || pt?.statusFlag === 'estimate') && (
                      <span className="text-[10px] font-medium capitalize" style={{ color: 'var(--eco-ochre)' }}>
                        ({pt.statusFlag})
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function EconomiaChart({
  allowFullscreen = false,
  title,
  ...props
}: EconomiaChartProps) {
  const [fullscreen, setFullscreen] = useState(false);

  return (
    <div className="relative">
      {allowFullscreen && (
        <div className="flex justify-end mb-1">
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            aria-label="Expand chart fullscreen"
            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer hover:bg-[#f0f3f8]"
            style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-muted)' }}
          >
            <Maximize2 className="h-3 w-3" />
            <span>Expand</span>
          </button>
        </div>
      )}

      <EconomiaChartCanvas {...props} labelHint={title} />

      {fullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title ?? 'Expanded chart'}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
          style={{ backgroundColor: 'rgba(20, 36, 58, 0.55)' }}
          onClick={() => setFullscreen(false)}
        >
          <div
            className="eco-card w-full max-w-6xl p-5 sm:p-7 space-y-4 max-h-[92vh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b pb-3" style={{ borderColor: 'var(--eco-border)' }}>
              <div>
                <h3 className="text-base sm:text-lg font-semibold" style={{ color: 'var(--eco-ink)' }}>
                  {title ?? 'Expanded Series View'}
                </h3>
                {props.unit && (
                  <div className="text-xs" style={{ color: 'var(--eco-muted)' }}>
                    Unit: {props.unit}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                aria-label="Close expanded chart"
                className="eco-btn-secondary inline-flex h-8 w-8 items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <EconomiaChartCanvas {...props} labelHint={title} height={440} />
          </div>
        </div>
      )}
    </div>
  );
}

export function EconomiaHorizontalBarChart({
  items,
  unit,
  labelHint,
  referenceYear,
  limit = 12,
}: {
  items: Array<{
    id: string;
    label: string;
    flagEmoji?: string | null;
    value: number;
    period?: string | null;
    statusFlag?: string | null;
  }>;
  unit?: string | null;
  labelHint?: string | null;
  referenceYear?: number;
  limit?: number;
}) {
  const slice = items.slice(0, limit);
  if (!slice.length) return null;
  const maxAbs = Math.max(...slice.map((i) => Math.abs(i.value)), 1e-9);

  return (
    <div className="space-y-2.5">
      {slice.map((item) => {
        const pct = Math.max(2, Math.min(100, (Math.abs(item.value) / maxAbs) * 100));
        return (
          <div key={item.id} className="grid grid-cols-[minmax(98px,156px)_1fr_auto] items-center gap-2.5 sm:gap-3 text-xs">
            <div className="truncate font-medium flex items-center gap-1.5" style={{ color: 'var(--eco-ink)' }}>
              {item.flagEmoji && <span className="shrink-0">{item.flagEmoji}</span>}
              <span className="truncate">{formatCompactCountryName(item.label)}</span>
            </div>
            <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--eco-surface-alt)' }}>
              <motion.div
                className="h-full rounded-full"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.55, ease: ECO_EASE }}
                style={{
                  width: `${pct}%`,
                  transformOrigin: 'left center',
                  backgroundColor: item.value < 0 ? 'var(--eco-rose)' : 'var(--eco-cobalt)',
                }}
              />
            </div>
            <div className="text-right eco-num font-semibold whitespace-nowrap inline-flex items-center justify-end gap-1.5" style={{ color: 'var(--eco-ink)' }}>
              <span>{formatEcoValue(item.value, unit, true, labelHint)}</span>
              {item.period && (
                <EcoYearBadge
                  period={item.period}
                  statusFlag={item.statusFlag}
                  referenceYear={referenceYear}
                  compact
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
