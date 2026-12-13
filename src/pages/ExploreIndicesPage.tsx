import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import {
  formatCrores,
  formatIndianNumber,
  formatInternationalNumber,
  formatSignedPercent,
} from '../utils/formatters';
import { buildIndexComparisonRows } from '../utils/marketMath';
import { ChangeIndicator } from '../components/ui/StatusText';
import { Sparkline } from '../components/ui/Sparkline';

export function ExploreIndicesPage() {
  const { indices, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;
  const formatNum = (v: number) =>
    numFmt === 'indian' ? formatIndianNumber(v, 2) : formatInternationalNumber(v, 2);

  const indexList = [indices.defense, indices.bank, indices.it];
  const comparisonRows = buildIndexComparisonRows(indexList);

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="border-b border-nm-border-subtle pb-4 md:pb-5">
        <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
          Explore NorthMan Indices
        </h1>
        <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
          Proprietary thematic and sector benchmarks constructed with free-float capitalization and constituent capping discipline.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {indexList.map((idx) => (
          <Link
            key={idx.id}
            to={`/index/${idx.id}`}
            className="group flex flex-col justify-between rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5 md:space-y-4 hover:border-nm-green/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green transition-colors"
          >
            <div>
              <div className="text-xs text-nm-text-muted">
                {idx.weightingMethod} · {idx.constituentCount} Constituents
              </div>
              <h2 className="mt-1 text-base md:text-lg font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors">
                {idx.name}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-nm-text-secondary">
                {idx.description}
              </p>
              <div className="mt-3 md:mt-4 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                  {formatNum(idx.value)}
                </span>
                <ChangeIndicator percent={idx.changePercent} />
              </div>
            </div>

            <Sparkline
              values={idx.historyByTimeframe['1Y'].map((p) => p.value)}
              tone={idx.accentColor}
              height={46}
            />

            <div className="space-y-1.5 border-t border-nm-border-subtle pt-3 text-xs">
              {idx.breakdown.map((b) => (
                <div key={b.name} className="flex items-center justify-between">
                  <span className="text-nm-text-secondary">{b.name}</span>
                  <span className="font-mono tabular-nums text-nm-text-primary">{b.weight}%</span>
                </div>
              ))}
            </div>

            <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated min-h-[44px] md:min-h-0 md:py-2 text-xs font-medium text-nm-text-primary group-hover:border-nm-green group-hover:text-nm-green transition-colors">
              <span>Open Index Terminal</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        ))}
      </section>

      {/* Side-by-Side Comparison Matrix */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-nm-text-primary">
          Index Comparison Matrix
        </h2>

        {/* Mobile Structured Comparison Cards (< md) */}
        <div className="space-y-3 md:hidden">
          {comparisonRows.map((row) => (
            <Link
              key={row.id}
              to={`/index/${row.id}`}
              className="block rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-nm-text-primary">{row.name}</span>
                <span
                  className={`font-mono text-xs font-medium tabular-nums ${
                    row.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                  }`}
                >
                  {formatSignedPercent(row.changePercent)} (1D)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-nm-border-subtle pt-2 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">Level</div>
                  <div className="font-mono tabular-nums text-nm-text-primary font-medium">
                    {formatNum(row.value)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">1Y Return</div>
                  <div className="font-mono tabular-nums text-nm-green">
                    {formatSignedPercent(row.return1Y, 1)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">Alpha</div>
                  <div className="font-mono tabular-nums text-nm-blue">
                    {formatSignedPercent(row.benchmarkAlpha1Y, 1)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">Index P/E</div>
                  <div className="font-mono tabular-nums text-nm-text-primary">
                    {row.pe.toFixed(1)}x
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">Market Cap</div>
                  <div className="font-mono tabular-nums text-nm-text-primary">
                    {formatCrores(row.marketCapCr, numFmt)}
                  </div>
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
                <th className="py-2.5 pr-4">Index</th>
                <th className="py-2.5 px-4 text-right">Level</th>
                <th className="py-2.5 px-4 text-right">1D Change</th>
                <th className="py-2.5 px-4 text-right">1Y Return</th>
                <th className="py-2.5 px-4 text-right">Alpha vs Nifty</th>
                <th className="py-2.5 px-4 text-right">Index P/E</th>
                <th className="py-2.5 pl-4 text-right">Market Cap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle text-[13px]">
              {comparisonRows.map((row) => (
                <tr key={row.id} className="hover:bg-nm-bg-elevated/60">
                  <td className="py-3 pr-4 font-medium text-nm-text-primary">
                    <Link to={`/index/${row.id}`} className="hover:text-nm-green">
                      {row.name}
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatNum(row.value)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums ${
                      row.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                    }`}
                  >
                    {formatSignedPercent(row.changePercent)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-nm-green">
                    {formatSignedPercent(row.return1Y, 1)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-nm-blue">
                    {formatSignedPercent(row.benchmarkAlpha1Y, 1)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {row.pe.toFixed(1)}x
                  </td>
                  <td className="py-3 pl-4 text-right font-mono tabular-nums">
                    {formatCrores(row.marketCapCr, numFmt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
