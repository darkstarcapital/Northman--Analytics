import React, { useState } from 'react';
import { BarChart3, Maximize2, X } from 'lucide-react';
import type { AiChartSpec } from '../../types/northmanAi';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface Props {
  chart: AiChartSpec;
}

function ChartBody({ chart, expanded }: { chart: AiChartSpec; expanded?: boolean }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { chartPalette } = useResolvedTheme();

  const w = 680;
  const h = expanded ? 320 : 220;
  const padL = 54;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  if (chart.type === 'price_candlestick') {
    const candles = chart.candles;
    if (candles.length === 0) {
      return <div className="py-8 text-center text-xs text-nm-text-muted">No OHLCV bars available.</div>;
    }
    const allPrices = candles.flatMap((c) => [c.high, c.low]);
    const sma20Map = new Map((chart.sma20 ?? []).map((p) => [p.date, p.value]));
    const sma50Map = new Map((chart.sma50 ?? []).map((p) => [p.date, p.value]));
    const minP = Math.min(...allPrices) * 0.992;
    const maxP = Math.max(...allPrices) * 1.008;
    const span = Math.max(1e-6, maxP - minP);
    const toX = (i: number) => padL + ((i + 0.5) / candles.length) * plotW;
    const toY = (v: number) => padT + ((maxP - v) / span) * plotH;
    const candleW = Math.max(2.5, Math.min(9, (plotW / candles.length) * 0.65));

    const buildLinePath = (map: Map<string, number>) => {
      const pts: string[] = [];
      candles.forEach((c, idx) => {
        const val = map.get(c.date);
        if (val !== undefined) {
          pts.push(`${pts.length === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(val).toFixed(1)}`);
        }
      });
      return pts.join(' ');
    };

    const hovered = hoverIdx !== null ? candles[hoverIdx] : candles[candles.length - 1];

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-nm-text-secondary">
          <div className="flex items-center gap-3">
            <span>{hovered.date}</span>
            <span>O: <strong className="text-nm-text-primary">{hovered.open.toFixed(2)}</strong></span>
            <span>H: <strong className="text-nm-green">{hovered.high.toFixed(2)}</strong></span>
            <span>L: <strong className="text-nm-red">{hovered.low.toFixed(2)}</strong></span>
            <span>C: <strong className="text-nm-text-primary">{hovered.close.toFixed(2)}</strong></span>
          </div>
          <div className="flex items-center gap-3 text-[10.5px]">
            {chart.sma20 && chart.sma20.length > 0 && (
              <span className="flex items-center gap-1 text-nm-blue">
                <span className="h-0.5 w-3 bg-nm-blue" /> SMA 20
              </span>
            )}
            {chart.sma50 && chart.sma50.length > 0 && (
              <span className="flex items-center gap-1 text-nm-amber">
                <span className="h-0.5 w-3 bg-nm-amber" /> SMA 50
              </span>
            )}
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + frac * plotH;
            const val = maxP - frac * span;
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke={chartPalette.grid} strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
                  {val >= 1000 ? val.toFixed(0) : val.toFixed(2)}
                </text>
              </g>
            );
          })}
          {candles.map((c, idx) => {
            const x = toX(idx);
            const up = c.close >= c.open;
            const col = up ? chartPalette.green : chartPalette.red;
            const bodyTop = toY(Math.max(c.open, c.close));
            const bodyBot = toY(Math.min(c.open, c.close));
            return (
              <g
                key={c.date}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              >
                <line x1={x} y1={toY(c.high)} x2={x} y2={toY(c.low)} stroke={col} strokeWidth="1" />
                <rect
                  x={x - candleW / 2}
                  y={bodyTop}
                  width={candleW}
                  height={Math.max(1.5, bodyBot - bodyTop)}
                  fill={col}
                  opacity={hoverIdx === idx ? 1 : 0.85}
                />
                <rect x={x - plotW / candles.length / 2} y={padT} width={plotW / candles.length} height={plotH} fill="transparent" />
              </g>
            );
          })}
          {chart.sma20 && chart.sma20.length > 1 && (
            <path d={buildLinePath(sma20Map)} fill="none" stroke={chartPalette.blue} strokeWidth="1.4" />
          )}
          {chart.sma50 && chart.sma50.length > 1 && (
            <path d={buildLinePath(sma50Map)} fill="none" stroke={chartPalette.amber} strokeWidth="1.4" />
          )}
          <text x={padL} y={h - 10} fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
            {candles[0]?.date}
          </text>
          <text x={w - padR} y={h - 10} textAnchor="end" fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
            {candles[candles.length - 1]?.date}
          </text>
        </svg>
      </div>
    );
  }

  if (chart.type === 'line_comparison') {
    const validSeries = chart.series.filter((s) => s.points.length > 0);
    if (validSeries.length === 0) return null;
    const allVals = validSeries.flatMap((s) => s.points.map((p) => p.value));
    const minV = Math.min(...allVals) * 0.99;
    const maxV = Math.max(...allVals) * 1.01;
    const span = Math.max(1e-6, maxV - minV);
    const maxLen = Math.max(...validSeries.map((s) => s.points.length));

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {validSeries.map((s) => {
            const lastPt = hoverIdx !== null && s.points[hoverIdx] ? s.points[hoverIdx] : s.points[s.points.length - 1];
            return (
              <div key={s.id} className="flex items-center gap-1.5 text-nm-text-secondary">
                <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: s.color }} />
                <span>{s.label}:</span>
                <strong className="font-mono tabular-nums text-nm-text-primary">{lastPt?.value.toFixed(2)}</strong>
              </div>
            );
          })}
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + frac * plotH;
            const val = maxV - frac * span;
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke={chartPalette.grid} strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
                  {val.toFixed(1)}
                </text>
              </g>
            );
          })}
          {validSeries.map((s) => {
            const d = s.points
              .map((p, idx) => {
                const x = padL + (idx / Math.max(1, s.points.length - 1)) * plotW;
                const y = padT + ((maxV - p.value) / span) * plotH;
                return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <path
                key={s.id}
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeDasharray={s.dashed ? '4 4' : undefined}
              />
            );
          })}
          {Array.from({ length: Math.min(maxLen, 50) }).map((_, step) => {
            const idx = Math.round((step / Math.max(1, Math.min(maxLen, 50) - 1)) * (maxLen - 1));
            const x = padL + (idx / Math.max(1, maxLen - 1)) * plotW;
            return (
              <rect
                key={step}
                x={x - plotW / 100}
                y={padT}
                width={plotW / 50}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}
          <text x={padL} y={h - 10} fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
            {validSeries[0].points[0]?.date}
          </text>
          <text x={w - padR} y={h - 10} textAnchor="end" fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
            {validSeries[0].points[validSeries[0].points.length - 1]?.date}
          </text>
        </svg>
      </div>
    );
  }

  if (chart.type === 'yield_curve') {
    const curves = chart.curves.filter((c) => c.points.length > 0);
    if (curves.length === 0) return null;
    const allYields = curves.flatMap((c) => c.points.map((p) => p.yieldPct));
    const minY = Math.max(0, Math.floor((Math.min(...allYields) - 0.3) * 10) / 10);
    const maxY = Math.ceil((Math.max(...allYields) + 0.3) * 10) / 10;
    const spanY = Math.max(0.5, maxY - minY);
    const maxYears = Math.max(...curves.flatMap((c) => c.points.map((p) => p.years)), 10);

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          {curves.map((c) => (
            <div key={c.id} className="flex items-center gap-1.5 text-nm-text-secondary">
              <span className="h-2 w-3 rounded-xs" style={{ backgroundColor: c.color }} />
              <span>{c.label}</span>
            </div>
          ))}
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + frac * plotH;
            const val = maxY - frac * spanY;
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke={chartPalette.grid} strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">
                  {val.toFixed(2)}%
                </text>
              </g>
            );
          })}
          {curves.map((c) => {
            const pts = c.points.map((p) => ({
              ...p,
              x: padL + (Math.sqrt(Math.max(0.02, p.years)) / Math.sqrt(maxYears)) * plotW,
              y: padT + ((maxY - p.yieldPct) / spanY) * plotH,
            }));
            const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
            return (
              <g key={c.id}>
                <path d={d} fill="none" stroke={c.color} strokeWidth="2" strokeDasharray={c.dashed ? '5 4' : undefined} />
                {pts.map((p) => (
                  <g key={`${c.id}-${p.tenor}`}>
                    <circle cx={p.x} cy={p.y} r="3.2" fill={c.color} />
                    <text x={p.x} y={p.y - 7} textAnchor="middle" fontSize="8.5" fill={chartPalette.textSecondary} fontFamily="monospace">
                      {p.yieldPct.toFixed(2)}%
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
          <text x={padL} y={h - 10} fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">Short End (O/N – 1Y)</text>
          <text x={w - padR} y={h - 10} textAnchor="end" fontSize="9.5" fill={chartPalette.textMuted} fontFamily="monospace">Long End (10Y – 30Y)</text>
        </svg>
      </div>
    );
  }

  if (chart.type === 'allocation_breakdown') {
    const total = Math.max(1e-6, chart.slices.reduce((s, x) => s + Math.max(0, x.pct), 0));
    let runningPct = 0;
    const radius = 58;
    const circumference = 2 * Math.PI * radius;

    return (
      <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
        <svg viewBox="0 0 160 160" className="h-36 w-36 shrink-0">
          <circle cx="80" cy="80" r={radius} fill="none" stroke={chartPalette.grid} strokeWidth="18" />
          {chart.slices.map((s) => {
            const frac = Math.max(0, s.pct) / total;
            const dash = frac * circumference;
            const offset = -runningPct * circumference;
            runningPct += frac;
            return (
              <circle
                key={s.label}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={s.color}
                strokeWidth="18"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                transform="rotate(-90 80 80)"
              />
            );
          })}
          <text x="80" y="77" textAnchor="middle" fontSize="11" fontWeight="600" fill={chartPalette.text}>
            {chart.slices.length}
          </text>
          <text x="80" y="91" textAnchor="middle" fontSize="9" fill={chartPalette.textSecondary}>
            Buckets
          </text>
        </svg>
        <div className="flex-1 w-full space-y-2">
          {chart.slices.map((s) => (
            <div key={s.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-nm-text-secondary">
                  <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: s.color }} />
                  {s.label}
                </span>
                <span className="font-mono tabular-nums font-medium text-nm-text-primary">
                  {s.valueDisplay ?? `${s.pct.toFixed(1)}%`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-nm-bg-elevated overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, s.pct))}%`, backgroundColor: s.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (chart.type === 'scenario_impact') {
    const maxAbs = Math.max(...chart.scenarios.map((s) => Math.abs(s.pctChange)), 1);
    return (
      <div className="space-y-2 py-1">
        {chart.scenarios.map((sc) => {
          const widthPct = Math.min(100, Math.max(4, (Math.abs(sc.pctChange) / maxAbs) * 100));
          const pos = sc.pctChange >= 0;
          return (
            <div key={sc.label} className="grid grid-cols-12 items-center gap-3 text-xs">
              <div className="col-span-3 font-mono text-nm-text-secondary">{sc.label}</div>
              <div className="col-span-5 flex items-center gap-2">
                <div className="h-2.5 flex-1 rounded-xs bg-nm-bg-elevated overflow-hidden">
                  <div
                    className={`h-full rounded-xs ${pos ? 'bg-nm-green' : 'bg-nm-red'}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
              <div className={`col-span-2 text-right font-mono tabular-nums font-semibold ${pos ? 'text-nm-green' : 'text-nm-red'}`}>
                {pos ? '+' : ''}{sc.pctChange.toFixed(2)}%
              </div>
              <div className="col-span-2 text-right font-mono tabular-nums text-nm-text-secondary">
                {sc.price !== undefined ? sc.price.toFixed(2) : sc.yieldPct !== undefined ? `${sc.yieldPct.toFixed(2)}%` : '—'}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // bar_comparison
  const maxAbsBar = Math.max(...chart.bars.map((b) => Math.abs(b.value)), 1);
  return (
    <div className="space-y-2.5 py-1">
      {chart.bars.map((b) => {
        const widthPct = Math.min(100, Math.max(3, (Math.abs(b.value) / maxAbsBar) * 100));
        const pos = b.value >= 0;
        const barColor = b.color ?? (pos ? chartPalette.green : chartPalette.red);
        return (
          <div key={b.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-nm-text-secondary" title={b.note || b.label}>
                {b.label}
                {b.note ? <span className="ml-2 text-[10.5px] text-nm-text-muted">({b.note})</span> : null}
              </span>
              <span className="shrink-0 font-mono tabular-nums font-semibold text-nm-text-primary">
                {pos && chart.unit === '%' ? '+' : ''}
                {b.value.toFixed(2)}
                {chart.unit === '%' ? '%' : ` ${chart.unit}`}
              </span>
            </div>
            <div className="h-2 w-full rounded-xs bg-nm-bg-elevated overflow-hidden">
              <div className="h-full rounded-xs transition-all" style={{ width: `${widthPct}%`, backgroundColor: barColor }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AiChartRenderer({ chart }: Props) {
  const [expanded, setExpanded] = useState(false);

  const header = (isModal = false) => (
    <div className="flex items-start justify-between gap-3 border-b border-nm-border-subtle pb-2.5 mb-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-3.5 w-3.5 text-nm-green shrink-0" aria-hidden="true" />
          <h4 className="truncate text-[13px] font-semibold text-nm-text-primary">{chart.title}</h4>
        </div>
        {chart.subtitle && (
          <p className="mt-0.5 truncate text-[11.5px] text-nm-text-secondary">{chart.subtitle}</p>
        )}
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <span className="font-mono text-[10.5px] text-nm-text-muted">{chart.dataStatus}</span>
        {!isModal ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            title="Expand chart"
            aria-label="Expand chart"
            className="rounded-md border border-nm-border bg-nm-bg-elevated p-1 text-nm-text-secondary hover:border-nm-blue hover:text-nm-text-primary transition-colors cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Close expanded chart"
            className="rounded-md border border-nm-border bg-nm-bg-elevated p-1 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );

  React.useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  return (
    <>
      <div className="rounded-xl border border-nm-border bg-nm-bg-card p-4">
        {header(false)}
        <ChartBody chart={chart} />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-nm-border-subtle pt-2 text-[10.5px] text-nm-text-muted">
          <span>{chart.sourceLabel}</span>
          <span className="font-mono">
            {chart.unit} · {chart.dateRange}
          </span>
        </div>
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-4xl rounded-xl border border-nm-border bg-nm-bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {header(true)}
            <ChartBody chart={chart} expanded />
            <div className="mt-3 flex items-center justify-between border-t border-nm-border-subtle pt-2.5 text-[11px] text-nm-text-muted">
              <span>{chart.sourceLabel}</span>
              <span className="font-mono">
                {chart.unit} · {chart.dateRange}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
