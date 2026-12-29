import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import type { IndexId } from '../types/terminal';
import { formatCrores, formatINR, formatSignedPercent } from '../utils/formatters';
import { buildIndexComparisonRows, computeMarketBreadth } from '../utils/marketMath';
import { CompareExtrasCard } from '../components/analytics/NorthManAnalyticsCards';
import { normalizeSeries } from '../lib/northmanEngine';
import { cn } from '../utils/cn';

export function AnalyticsPage() {
  const { indices, allConstituents, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;
  const [selectedIndex, setSelectedIndex] = useState<IndexId>('defense');
  const [compareA, setCompareA] = useState<IndexId>('defense');
  const [compareB, setCompareB] = useState<IndexId>('bank');

  const indexList = useMemo(() => [indices.defense, indices.bank, indices.it], [indices]);
  const comparisonRows = useMemo(() => buildIndexComparisonRows(indexList), [indexList]);

  const activeIndex = indices[selectedIndex];
  const topWeighted = useMemo(
    () => [...activeIndex.constituents].sort((a, b) => b.weight - a.weight).slice(0, 8),
    [activeIndex]
  );

  const valuationLeaders = useMemo(() => {
    return [...allConstituents]
      .filter((c) => typeof c.pe === 'number')
      .sort((a, b) => (a.pe ?? 999) - (b.pe ?? 999))
      .slice(0, 8);
  }, [allConstituents]);

  const seriesForIndex = (id: IndexId) => {
    const idx = indices[id];
    const raw =
      (idx.historyByTimeframe.ALL?.length ?? 0) >= 30
        ? idx.historyByTimeframe.ALL
        : (idx.historyByTimeframe['3Y']?.length ?? 0) >= 30
          ? idx.historyByTimeframe['3Y']
          : idx.historyByTimeframe['1Y'] ?? [];
    return normalizeSeries(raw.map((p) => ({ date: p.time.slice(0, 10), value: p.value })));
  };

  const compareSeriesA = useMemo(() => seriesForIndex(compareA), [indices, compareA]);
  const compareSeriesB = useMemo(() => seriesForIndex(compareB), [indices, compareB]);

  return (
    <div className="space-y-4 md:space-y-6 pb-24">
      <section className="border-b border-nm-border-subtle pb-4 md:pb-5">
        <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
          Analytics
        </h1>
        <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
          Cross-index performance attribution, constituent concentration, and sector valuation screening.
        </p>
      </section>

      {/* Index Comparison Matrix */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
          <h2 className="text-sm font-semibold text-nm-text-primary">
            NorthMan Index Benchmark Comparison
          </h2>
          <span className="text-xs text-nm-text-muted">1Y Return vs NIFTY 50 (+12.0%)</span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:gap-4 md:grid-cols-3">
          {comparisonRows.map((row) => {
            const breadth = computeMarketBreadth(indices[row.id as IndexId].constituents);
            return (
              <div
                key={row.id}
                className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3.5 md:p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to={`/index/${row.id}`}
                    className="text-sm font-semibold text-nm-text-primary hover:text-nm-green"
                  >
                    {row.name}
                  </Link>
                  <span className="font-mono text-xs text-nm-green shrink-0">
                    {formatSignedPercent(row.benchmarkAlpha1Y, 1)} Alpha
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-nm-text-muted">1Y Return</div>
                    <div className="font-mono font-semibold text-nm-green">
                      {formatSignedPercent(row.return1Y, 1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-nm-text-muted">Index P/E</div>
                    <div className="font-mono font-semibold text-nm-text-primary">
                      {row.pe.toFixed(1)}x
                    </div>
                  </div>
                  <div>
                    <div className="text-nm-text-muted">Market Cap</div>
                    <div className="font-mono text-nm-text-secondary">
                      {formatCrores(row.marketCapCr, numFmt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-nm-text-muted">Breadth</div>
                    <div className="font-mono text-nm-text-secondary">
                      {breadth.advances}A / {breadth.declines}D
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cross-Index Correlation & 50/50 Annual Rebalance Bonus */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-nm-text-secondary">
            Pairwise Index Diversification Lab
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="inline-flex items-center gap-1 rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
              <span className="px-1.5 text-slate-400">A</span>
              {(['defense', 'bank', 'it'] as IndexId[]).map((id) => (
                <button
                  key={`a-${id}`}
                  type="button"
                  onClick={() => {
                    setCompareA(id);
                    if (id === compareB) {
                      const nextB = (['defense', 'bank', 'it'] as IndexId[]).find((x) => x !== id)!;
                      setCompareB(nextB);
                    }
                  }}
                  className={cn(
                    'rounded px-2 py-0.5 capitalize cursor-pointer',
                    compareA === id ? 'bg-nm-bg-elevated text-nm-green' : 'text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {id}
                </button>
              ))}
            </div>
            <span className="text-slate-500">vs</span>
            <div className="inline-flex items-center gap-1 rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
              <span className="px-1.5 text-slate-400">B</span>
              {(['defense', 'bank', 'it'] as IndexId[]).map((id) => (
                <button
                  key={`b-${id}`}
                  type="button"
                  disabled={id === compareA}
                  onClick={() => setCompareB(id)}
                  className={cn(
                    'rounded px-2 py-0.5 capitalize',
                    compareB === id
                      ? 'bg-nm-bg-elevated text-nm-blue cursor-pointer'
                      : id === compareA
                        ? 'text-slate-600 cursor-not-allowed'
                        : 'text-nm-text-secondary hover:text-nm-text-primary cursor-pointer'
                  )}
                >
                  {id}
                </button>
              ))}
            </div>
          </div>
        </div>
        <CompareExtrasCard
          labelA={indices[compareA].shortName}
          seriesA={compareSeriesA}
          labelB={indices[compareB].shortName}
          seriesB={compareSeriesB}
        />
      </section>

      {/* Weight Concentration & Valuation Screen */}
      <section className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Top Constituent Weight Concentration
            </h2>
            <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
              {(['defense', 'bank', 'it'] as IndexId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedIndex(id)}
                  className={cn(
                    'px-3 md:px-2.5 min-h-[38px] md:min-h-0 md:py-1 text-xs md:text-[11px] font-medium rounded capitalize cursor-pointer',
                    selectedIndex === id
                      ? 'bg-nm-bg-elevated text-nm-green'
                      : 'text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {id}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {topWeighted.map((c) => (
              <div key={c.symbol} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <Link
                    to={`/research?symbol=${encodeURIComponent(c.symbol)}`}
                    className="font-medium text-nm-text-primary hover:text-nm-green truncate min-w-0"
                  >
                    <span className="font-mono mr-2">{c.symbol}</span>
                    <span className="text-nm-text-secondary">{c.name}</span>
                  </Link>
                  <span className="font-mono tabular-nums text-nm-text-primary shrink-0">
                    {c.weight.toFixed(2)}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-xs bg-nm-bg-elevated overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-xs',
                      selectedIndex === 'defense' ? 'bg-nm-green' : 'bg-nm-blue'
                    )}
                    style={{ width: `${Math.min(100, c.weight * 3.2)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
          <div className="border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Lowest P/E Constituents Across Coverage
            </h2>
            <p className="text-xs text-nm-text-muted">
              Sorted ascending by trailing P/E multiple across Defense, Bank, and IT
            </p>
          </div>

          {/* Mobile Structured List (< md) */}
          <div className="md:hidden divide-y divide-nm-border-subtle">
            {valuationLeaders.map((c) => (
              <Link
                key={`mob-${c.indexId}-${c.symbol}`}
                to={`/research?symbol=${encodeURIComponent(c.symbol)}`}
                className="flex items-center justify-between gap-2 min-h-[52px] py-2.5 text-xs hover:bg-nm-bg-elevated/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-nm-text-primary">{c.symbol}</span>
                    <span className="text-[11px] uppercase text-nm-text-muted">{c.indexId}</span>
                  </div>
                  <div className="truncate text-[11px] text-nm-text-secondary">{c.name}</div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-nm-blue font-semibold">P/E {c.pe?.toFixed(1)}x</div>
                  <div className="text-[11px]">
                    <span className="text-nm-text-primary mr-2">{formatINR(c.price, 2, numFmt)}</span>
                    <span className={c.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                      {formatSignedPercent(c.changePercent)}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="py-2 pr-3">Symbol</th>
                  <th className="py-2 px-3">Index</th>
                  <th className="py-2 px-3 text-right">Price</th>
                  <th className="py-2 px-3 text-right">P/E</th>
                  <th className="py-2 pl-3 text-right">1D %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle text-xs">
                {valuationLeaders.map((c) => (
                  <tr key={`${c.indexId}-${c.symbol}`} className="hover:bg-nm-bg-elevated/60">
                    <td className="py-2 pr-3 font-mono font-semibold text-nm-text-primary">
                      <Link
                        to={`/research?symbol=${encodeURIComponent(c.symbol)}`}
                        className="hover:text-nm-green"
                      >
                        {c.symbol}
                      </Link>
                    </td>
                    <td className="py-2 px-3 capitalize text-nm-text-secondary">{c.indexId}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatINR(c.price, 2, numFmt)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-nm-blue">
                      {c.pe?.toFixed(1)}x
                    </td>
                    <td
                      className={cn(
                        'py-2 pl-3 text-right font-mono tabular-nums',
                        c.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                      )}
                    >
                      {formatSignedPercent(c.changePercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Upcoming Modules Notice */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5 mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
            <BarChart3 className="h-4 w-4 text-nm-blue" />
            <span>Analytical Roadmap Modules</span>
          </div>
          <span className="font-mono text-[11px] text-nm-amber">Upcoming</span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs text-nm-text-secondary">
          <div>
            <div className="font-semibold text-nm-text-primary">Cross-Asset Correlation Matrix</div>
            <p className="mt-1">Rolling 90D &amp; 1Y return correlations between Defense, Bank, IT, and Nifty 50.</p>
          </div>
          <div>
            <div className="font-semibold text-nm-text-primary">Quarterly Earnings Attribution</div>
            <p className="mt-1">Revenue growth and EBITDA margin decomposition weighted by index share.</p>
          </div>
          <div>
            <div className="font-semibold text-nm-text-primary">RiskRay Factor Overlay</div>
            <p className="mt-1">Direct quantitative integration with NorthMan’s developing RiskRay risk scoring engine.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
