import React from 'react';
import { Link } from 'react-router-dom';
import type { StockResearchProfile } from '../../types/equity';
import {
  formatCrores,
  formatIndianNumber,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import { LearnTermButton } from '../learning/LearnTermButton';
import { cn } from '../../utils/cn';

export function ValuationPanel({
  valuation,
  industrySlug,
}: {
  valuation: StockResearchProfile['valuation'];
  industrySlug: string;
}) {
  const pe = valuation.currentMultiples.find((m) => m.key === 'pe')?.value ?? null;
  const pb = valuation.currentMultiples.find((m) => m.key === 'pb')?.value ?? null;
  const divY = valuation.currentMultiples.find((m) => m.key === 'dividendYield')?.value ?? null;

  const compareRow = (
    label: string,
    stockVal: number | null,
    medianVal: number | null,
    suffix: string
  ) => {
    const diff =
      stockVal !== null && medianVal !== null && medianVal > 0
        ? ((stockVal - medianVal) / medianVal) * 100
        : null;
    return (
      <tr key={label} className="hover:bg-nm-bg-elevated/60">
        <td className="py-2.5 pr-3 text-nm-text-primary font-medium">
          <span className="inline-flex items-center gap-1">
            <span>{label}</span>
            <LearnTermButton term={label} />
          </span>
        </td>
        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
          {stockVal !== null ? `${stockVal.toFixed(2)}${suffix}` : 'Unavailable'}
        </td>
        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
          {medianVal !== null ? `${medianVal.toFixed(2)}${suffix}` : 'Unavailable'}
        </td>
        <td
          className={cn(
            'py-2.5 pl-3 text-right font-mono tabular-nums',
            diff === null ? 'text-nm-text-muted' : diff > 0 ? 'text-nm-amber' : 'text-nm-green'
          )}
        >
          {diff !== null ? `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}% vs median` : '—'}
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
          <div>
            <h3 className="text-sm font-semibold text-nm-text-primary">
              Relative Valuation vs Industry Medians
            </h3>
            <p className="text-xs text-nm-text-muted">
              Benchmarked against {valuation.peerBenchmarks.peerCount} leading peers in{' '}
              <Link
                to={`/markets/industries/${encodeURIComponent(industrySlug)}`}
                className="text-nm-blue hover:underline"
              >
                {valuation.peerBenchmarks.industryName}
              </Link>
              . No synthetic fair-value targets are generated.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2 pr-3">Multiple</th>
                <th className="py-2 px-3 text-right">Company</th>
                <th className="py-2 px-3 text-right">Industry Median</th>
                <th className="py-2 pl-3 text-right">Premium / Discount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {compareRow('Trailing P/E Ratio', pe, valuation.peerBenchmarks.medianPe, 'x')}
              {compareRow('Price / Book Value (P/B)', pb, valuation.peerBenchmarks.medianPb, 'x')}
              {compareRow('Dividend Yield', divY, valuation.peerBenchmarks.medianDivYield, '%')}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {valuation.currentMultiples.map((m) => (
          <div key={m.key} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-1">
            <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
              <span>{m.label}</span>
              <LearnTermButton term={m.label} />
            </div>
            <div className="font-mono text-base font-semibold tabular-nums text-nm-text-primary">
              {m.formatted}
            </div>
            <div className="text-[11px] text-nm-text-muted">{m.methodology}</div>
          </div>
        ))}
      </section>

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 text-xs text-nm-text-muted">
        {valuation.historicalRangeNote}
      </div>
    </div>
  );
}

export function PeersTablePanel({
  peers,
  industrySlug,
  numberFormat,
}: {
  peers: StockResearchProfile['peers'];
  industrySlug: string;
  numberFormat: 'indian' | 'international';
}) {
  const fmtNum = (val: number | null, suffix = '') => {
    if (val === null || !Number.isFinite(val)) return '—';
    const num =
      numberFormat === 'indian' ? formatIndianNumber(val, 1) : formatInternationalNumber(val, 1);
    return `${num}${suffix}`;
  };

  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
        <div>
          <h3 className="text-sm font-semibold text-nm-text-primary">
            Industry Peer Comparison ({peers.industryName})
          </h3>
          <p className="text-xs text-nm-text-muted">
            Select any peer row to open its full fundamental research dossier.
          </p>
        </div>
        <Link
          to={`/markets/industries/${encodeURIComponent(industrySlug)}`}
          className="text-xs text-nm-blue hover:underline whitespace-nowrap"
        >
          View Full Industry Page →
        </Link>
      </div>

      {peers.rows.length === 0 ? (
        <div className="py-6 text-xs text-nm-text-muted">
          No peer competitors identified in this industry group yet.
        </div>
      ) : (
        <>
          <div className="md:hidden space-y-2.5">
            {peers.rows.map((row) => (
              <Link
                key={`mob-${row.isin}`}
                to={`/stocks/${encodeURIComponent(row.symbol)}`}
                className="block rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-nm-text-primary">{row.symbol}</span>
                  <span className="font-mono text-xs text-nm-text-secondary">
                    {row.marketCapCr !== null ? formatCrores(row.marketCapCr, numberFormat) : '—'}
                  </span>
                </div>
                <div className="truncate text-[11px] text-nm-text-secondary">{row.name}</div>
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-nm-text-muted">
                  <span>P/E {row.pe !== null ? `${row.pe.toFixed(1)}x` : '—'}</span>
                  <span>P/B {row.pb !== null ? `${row.pb.toFixed(1)}x` : '—'}</span>
                  <span>ROE {row.roePct !== null ? `${row.roePct.toFixed(1)}%` : '—'}</span>
                </div>
              </Link>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="py-2 pr-3">Company</th>
                  <th className="py-2 px-3 text-right">Market Cap</th>
                  <th className="py-2 px-3 text-right">Revenue</th>
                  <th className="py-2 px-3 text-right">Rev Gr %</th>
                  <th className="py-2 px-3 text-right">EBITDA %</th>
                  <th className="py-2 px-3 text-right">Net %</th>
                  <th className="py-2 px-3 text-right">ROE %</th>
                  <th className="py-2 px-3 text-right">D/E</th>
                  <th className="py-2 px-3 text-right">P/E</th>
                  <th className="py-2 pl-3 text-right">P/B</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {peers.rows.map((p) => (
                  <tr key={p.isin} className="hover:bg-nm-bg-elevated/60">
                    <td className="py-2.5 pr-3 max-w-[220px]">
                      <Link
                        to={`/stocks/${encodeURIComponent(p.symbol)}`}
                        className="font-mono font-semibold text-nm-text-primary hover:text-nm-green"
                      >
                        {p.symbol}
                      </Link>
                      <div className="truncate text-[11px] text-nm-text-secondary">{p.name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary whitespace-nowrap">
                      {p.marketCapCr !== null ? formatCrores(p.marketCapCr, numberFormat) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary whitespace-nowrap">
                      {p.revenueCr !== null ? formatCrores(p.revenueCr, numberFormat) : '—'}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-3 text-right font-mono tabular-nums',
                        p.revenueGrowthPct === null
                          ? 'text-nm-text-muted'
                          : p.revenueGrowthPct >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      )}
                    >
                      {p.revenueGrowthPct !== null ? formatSignedPercent(p.revenueGrowthPct) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {fmtNum(p.ebitdaMarginPct, '%')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {fmtNum(p.netMarginPct, '%')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-green">
                      {fmtNum(p.roePct, '%')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {p.debtToEquity !== null ? p.debtToEquity.toFixed(2) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {p.pe !== null ? `${p.pe.toFixed(1)}x` : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {p.pb !== null ? `${p.pb.toFixed(1)}x` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
