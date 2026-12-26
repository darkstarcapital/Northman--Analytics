import React, { useMemo, useState } from 'react';
import { formatEcoValue } from './EconomiaCommon';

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
];

interface EconomiaChartProps {
  series: EcoChartSeries[];
  unit?: string | null;
  height?: number;
  kind?: 'line' | 'bar';
  emptyMessage?: string;
}

export function EconomiaChart({
  series,
  unit,
  height = 280,
  kind = 'line',
  emptyMessage = 'No observations available to chart.',
}: EconomiaChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { periods, yMin, yMax, matrix } = useMemo(() => {
    const pSet = new Set<string>();
    let min = Infinity;
    let max = -Infinity;

    for (const s of series) {
      for (const pt of s.points) {
        if (pt.value !== null && Number.isFinite(pt.value)) {
          pSet.add(pt.period);
          if (pt.value < min) min = pt.value;
          if (pt.value > max) max = pt.value;
        }
      }
    }

    const sortedPeriods = [...pSet].sort();
    if (!sortedPeriods.length || !Number.isFinite(min) || !Number.isFinite(max)) {
      return { periods: [] as string[], yMin: 0, yMax: 1, matrix: [] as Array<Array<EcoChartPoint | null>> };
    }

    if (kind === 'bar' && min > 0) min = 0;
    const span = max - min || Math.abs(max) * 0.2 || 1;
    const pad = span * 0.1;
    const lo = min === 0 && kind === 'bar' ? 0 : min - pad;
    const hi = max + pad;

    const rows = series.map((s) => {
      const map = new Map(s.points.map((p) => [p.period, p]));
      return sortedPeriods.map((p) => map.get(p) ?? null);
    });

    return { periods: sortedPeriods, yMin: lo, yMax: hi, matrix: rows };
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

  const W = 760;
  const H = height;
  const PAD_L = 58;
  const PAD_R = 18;
  const PAD_T = 18;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const xOf = (idx: number) =>
    periods.length === 1 ? PAD_L + plotW / 2 : PAD_L + (idx / (periods.length - 1)) * plotW;
  const yOf = (val: number) => PAD_T + plotH - ((val - yMin) / (yMax - yMin || 1)) * plotH;

  const yTicks = 4;
  const tickValues = Array.from({ length: yTicks + 1 }, (_, i) => yMin + ((yMax - yMin) * i) / yTicks);

  const labelStep = Math.max(1, Math.ceil(periods.length / 7));

  return (
    <div className="space-y-2">
      {/* Legend when multiple series */}
      {series.length > 1 && (
        <div className="flex flex-wrap items-center gap-4 px-1 text-xs">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--eco-ink-soft)' }}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      )}

      <div
        className="relative w-full"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none overflow-visible">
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
                  stroke={tv === 0 ? '#9eb0c6' : '#e4eaf1'}
                  strokeWidth={tv === 0 ? 1.1 : 0.8}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10.5"
                  fill="#68778a"
                  className="eco-num"
                >
                  {formatEcoValue(tv, unit)}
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
              return (
                <rect
                  key={pt.period}
                  x={x}
                  y={top}
                  width={barW}
                  height={bh}
                  rx="2"
                  fill={pt.statusFlag === 'projection' ? '#769eef' : series[0].color}
                  opacity={hoverIdx === null || hoverIdx === idx ? 0.92 : 0.45}
                />
              );
            })
          ) : (
            series.map((s, sIdx) => {
              const pts = matrix[sIdx];
              const solidSegments: string[] = [];
              const projSegments: string[] = [];
              let currentPath = '';
              let currentIsProj = false;
              const areaPoints: string[] = [];

              for (let i = 0; i < pts.length; i += 1) {
                const pt = pts[i];
                if (!pt || pt.value === null) {
                  if (currentPath) {
                    (currentIsProj ? projSegments : solidSegments).push(currentPath);
                    currentPath = '';
                  }
                  continue;
                }
                const x = xOf(i);
                const y = yOf(pt.value);
                const isProj = pt.statusFlag === 'projection';
                if (!currentPath) {
                  currentPath = `M${x.toFixed(1)},${y.toFixed(1)}`;
                  currentIsProj = isProj;
                } else if (isProj !== currentIsProj) {
                  currentPath += ` L${x.toFixed(1)},${y.toFixed(1)}`;
                  (currentIsProj ? projSegments : solidSegments).push(currentPath);
                  currentPath = `M${x.toFixed(1)},${y.toFixed(1)}`;
                  currentIsProj = isProj;
                } else {
                  currentPath += ` L${x.toFixed(1)},${y.toFixed(1)}`;
                }
                if (series.length === 1) {
                  areaPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
                }
              }
              if (currentPath) {
                (currentIsProj ? projSegments : solidSegments).push(currentPath);
              }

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
                      opacity="0.08"
                    />
                  )}
                  {solidSegments.map((d, k) => (
                    <path
                      key={`s-${k}`}
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))}
                  {projSegments.map((d, k) => (
                    <path
                      key={`p-${k}`}
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2"
                      strokeDasharray="5 4"
                      strokeLinecap="round"
                    />
                  ))}
                  {hoverIdx !== null && pts[hoverIdx] && pts[hoverIdx]!.value !== null && (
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
          {periods.map((p, idx) => {
            if (idx % labelStep !== 0 && idx !== periods.length - 1) return null;
            return (
              <text
                key={p}
                x={xOf(idx)}
                y={H - 10}
                textAnchor="middle"
                fontSize="10.5"
                fill="#68778a"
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
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span style={{ color: 'var(--eco-ink-soft)' }}>{s.label}:</span>
                    <strong style={{ color: 'var(--eco-ink)' }}>
                      {pt && pt.value !== null ? formatEcoValue(pt.value, unit, false) : '—'}
                    </strong>
                    {pt?.statusFlag === 'projection' && (
                      <span className="text-[10px] font-medium" style={{ color: 'var(--eco-ochre)' }}>
                        (proj.)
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
