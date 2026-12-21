import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Globe, Layers } from 'lucide-react';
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

const OFFICIAL_SHORTCUTS = [
  { label: 'NIFTY 50', to: '/markets/indices/nifty-50', region: 'NSE' },
  { label: 'SENSEX', to: '/markets/indices/sensex', region: 'BSE' },
  { label: 'NIFTY Bank', to: '/markets/indices/nifty-bank', region: 'NSE' },
  { label: 'NIFTY IT', to: '/markets/indices/nifty-it', region: 'NSE' },
  { label: 'S&P 500', to: '/global/indices/sp500', region: 'US' },
  { label: 'NASDAQ Composite', to: '/global/indices/nasdaq', region: 'US' },
];

export function ExploreIndicesPage() {
  const { indices, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;
  const formatNum = (v: number) =>
    numFmt === 'indian' ? formatIndianNumber(v, 2) : formatInternationalNumber(v, 2);

  const indexList = [indices.defense, indices.bank, indices.it];
  const comparisonRows = buildIndexComparisonRows(indexList);

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-nm-border-subtle pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold text-nm-text-primary">
            NorthMan Indices
          </h1>
          <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
            Proprietary thematic sector benchmarks alongside verified Indian and global index workspaces.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/markets?tab=indices"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary hover:border-nm-green/50 transition-colors"
          >
            <Layers className="h-3.5 w-3.5 text-nm-green" />
            <span>Indian Index Explorer</span>
          </Link>
          <Link
            to="/markets?region=global"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary hover:border-nm-blue/50 transition-colors"
          >
            <Globe className="h-3.5 w-3.5 text-nm-blue" />
            <span>Global Indices</span>
          </Link>
        </div>
      </section>

      {/* Honest Data Validation Status Banner for Proprietary Indices */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-nm-amber/30 bg-nm-amber/[0.06] px-3.5 py-2.5 text-xs text-nm-text-secondary"
      >
        <AlertCircle className="h-4 w-4 shrink-0 text-nm-amber mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-nm-text-primary">Validation Notice:</strong>{' '}
          NorthMan Defense, Bank, and IT benchmarks currently display reference snapshot levels and anchored deterministic curves while awaiting the approved constituent &amp; divisor workbook for independent audit. For live official benchmark history, open the Indian or Global Index Explorer below.
        </p>
      </div>

      {/* Proprietary Index Cards */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {indexList.map((idx) => (
          <Link
            key={idx.id}
            to={`/index/${idx.id}`}
            className="group flex flex-col justify-between rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5 hover:border-nm-green/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green transition-colors"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-nm-text-muted">
                <span>
                  {idx.weightingMethod} · {idx.constituentCount} Constituents
                </span>
                <span className="font-mono text-nm-amber">Snapshot</span>
              </div>
              <h2 className="mt-1.5 text-base md:text-lg font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors">
                {idx.name}
              </h2>
              <div className="mt-3 flex items-baseline justify-between">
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

            <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-elevated min-h-[40px] text-xs font-medium text-nm-text-primary group-hover:border-nm-green/50 group-hover:text-nm-green transition-colors">
              <span>Inspect Index</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        ))}
      </section>

      {/* Official Benchmarks Quick Access */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-nm-text-primary">
          Official Indian &amp; Global Benchmarks
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {OFFICIAL_SHORTCUTS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2.5 hover:border-nm-green/50 transition-colors"
            >
              <div className="font-mono text-[10px] text-nm-text-muted">{item.region}</div>
              <div className="mt-0.5 text-xs font-semibold text-nm-text-primary truncate">
                {item.label}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Side-by-Side Proprietary Comparison Matrix */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-nm-text-primary">
          NorthMan Snapshot Comparison
        </h2>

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
                  <div className="text-[10px] text-nm-text-muted">Level</div>
                  <div className="font-mono tabular-nums text-nm-text-primary font-medium">
                    {formatNum(row.value)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-nm-text-muted">1Y Return</div>
                  <div className="font-mono tabular-nums text-nm-green">
                    {formatSignedPercent(row.return1Y, 1)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-nm-text-muted">Alpha</div>
                  <div className="font-mono tabular-nums text-nm-blue">
                    {formatSignedPercent(row.benchmarkAlpha1Y, 1)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-nm-text-muted">Index P/E</div>
                  <div className="font-mono tabular-nums text-nm-text-primary">
                    {row.pe.toFixed(1)}x
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] text-nm-text-muted">Market Cap</div>
                  <div className="font-mono tabular-nums text-nm-text-primary">
                    {formatCrores(row.marketCapCr, numFmt)}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.03em] text-nm-text-muted">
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
