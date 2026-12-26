import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { BenchmarkSeriesPoint } from '../../types/terminal';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { formatSignedPercent } from '../../utils/formatters';
import { NM_MOTION_EASE, useNmReducedMotion } from '../../motion';

interface BenchmarkComparisonChartProps {
  series: BenchmarkSeriesPoint[];
  indexLabel: string;
  indexReturn1Y: number;
  benchmarkLabel: string;
  benchmarkReturn1Y: number;
  alpha1Y: number;
  accentColor?: 'green' | 'blue';
}

export function BenchmarkComparisonChart({
  series,
  indexLabel,
  indexReturn1Y,
  benchmarkLabel,
  benchmarkReturn1Y,
  alpha1Y,
  accentColor = 'green',
}: BenchmarkComparisonChartProps) {
  const { chartPalette } = useResolvedTheme();
  const reduced = useNmReducedMotion();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 320;
  const height = 140;
  const padLeft = 28;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 22;

  const allVals = series.flatMap((p) => [p.indexReturn, p.benchmarkReturn]);
  const minVal = Math.min(...allVals, 96);
  const maxVal = Math.max(...allVals, 128);
  const span = maxVal - minVal || 1;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toCoord = (i: number, val: number) => {
    const x = padLeft + (i / Math.max(1, series.length - 1)) * plotW;
    const y = padTop + plotH - ((val - minVal) / span) * plotH;
    return { x, y };
  };

  const idxPath = series
    .map((p, i) => {
      const { x, y } = toCoord(i, p.indexReturn);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const benchPath = series
    .map((p, i) => {
      const { x, y } = toCoord(i, p.benchmarkReturn);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const accentHex = accentColor === 'green' ? chartPalette.green : chartPalette.blue;
  const yTicks = [Math.floor(minVal), Math.round((minVal + maxVal) / 2), Math.ceil(maxVal)];
  const activePoint = hoverIdx !== null ? series[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-nm-text-primary">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: accentHex }} />
            <span>{indexLabel}:</span>
            <span className="font-mono tabular-nums font-medium text-nm-green">
              {formatSignedPercent(indexReturn1Y, 1)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-nm-text-secondary">
            <span className="h-2 w-2 rounded-xs bg-nm-text-muted" />
            <span>{benchmarkLabel}:</span>
            <span className="font-mono tabular-nums">
              {formatSignedPercent(benchmarkReturn1Y, 1)}
            </span>
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs border-t border-nm-border-subtle pt-2">
        <span className="text-nm-text-muted">Alpha (Outperformance)</span>
        <span className="font-mono tabular-nums font-medium text-nm-green">
          {formatSignedPercent(alpha1Y, 1)}
        </span>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
          {yTicks.map((t) => {
            const y = padTop + plotH - ((t - minVal) / span) * plotH;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={chartPalette.grid}
                  strokeDasharray="2 3"
                />
                <text
                  x={padLeft - 4}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-nm-text-muted font-mono text-[9px]"
                >
                  {t}
                </text>
              </g>
            );
          })}

          {reduced ? (
            <>
              <path d={benchPath} fill="none" stroke={chartPalette.textMuted} strokeWidth="1.5" />
              <path d={idxPath} fill="none" stroke={accentHex} strokeWidth="2" />
            </>
          ) : (
            <>
              <motion.path
                d={benchPath}
                fill="none"
                stroke={chartPalette.textMuted}
                strokeWidth="1.5"
                initial={{ pathLength: 0, opacity: 0.35 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.62, ease: NM_MOTION_EASE.out }}
              />
              <motion.path
                d={idxPath}
                fill="none"
                stroke={accentHex}
                strokeWidth="2"
                initial={{ pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.72, delay: 0.06, ease: NM_MOTION_EASE.out }}
              />
            </>
          )}

          {series.map((p, i) => {
            const { x, y } = toCoord(i, p.indexReturn);
            const showLabel = i === 0 || i === 3 || i === 6 || i === 9 || i === series.length - 1;
            return (
              <g key={p.label}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 4}
                    textAnchor="middle"
                    className="fill-nm-text-muted font-mono text-[9px]"
                  >
                    {p.label}
                  </text>
                )}
                <rect
                  x={x - plotW / Math.max(1, series.length * 2)}
                  y={padTop}
                  width={plotW / Math.max(1, series.length)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onTouchStart={() => setHoverIdx(i)}
                  onClick={() => setHoverIdx((prev) => (prev === i ? null : i))}
                />
                {hoverIdx === i && (
                  <>
                    <line
                      x1={x}
                      y1={padTop}
                      x2={x}
                      y2={padTop + plotH}
                      stroke={chartPalette.crosshair}
                      strokeWidth="1"
                    />
                    <circle cx={x} cy={y} r="3.5" fill={accentHex} stroke={chartPalette.background} strokeWidth="1.5" />
                  </>
                )}
              </g>
            );
          })}
        </svg>

        <AnimatePresence initial={false}>
          {activePoint && (
            <motion.div
              key="bench-tooltip"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.14, ease: NM_MOTION_EASE.out } }}
              exit={{ opacity: 0, y: 2, transition: { duration: 0.1, ease: NM_MOTION_EASE.exit } }}
              className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-nm-text-secondary bg-nm-bg-elevated border border-nm-border rounded px-2.5 py-1"
            >
              <span>{activePoint.label}</span>
              <span>
                Index {(activePoint.indexReturn - 100 >= 0 ? '+' : '')}
                {(activePoint.indexReturn - 100).toFixed(1)}% · Bench{' '}
                {(activePoint.benchmarkReturn - 100 >= 0 ? '+' : '')}
                {(activePoint.benchmarkReturn - 100).toFixed(1)}%
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
