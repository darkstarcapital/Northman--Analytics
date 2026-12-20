import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { IndianEquitySummary, IndianMarketOverviewData } from '../../types/equity';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedNumber,
  formatSignedPercent,
  formatTimestampIST,
} from '../../utils/formatters';
import { resolveBenchmarkIndexRoute } from '../../utils/indexMapping';
import { ChangeIndicator, FeedStatusLabel } from '../ui/StatusText';
import { cn } from '../../utils/cn';

interface MarketOverviewTabProps {
  data: IndianMarketOverviewData | null;
  loading: boolean;
  error: string | null;
  numberFormat: 'indian' | 'international';
  onOpenAllStocks: (preset?: { movement?: 'Gainers' | 'Losers'; segment?: 'SME' | 'Mainboard' }) => void;
  onOpenIndustries: () => void;
}

function MoverList({
  title,
  subtitle,
  rows,
  mode,
  numberFormat,
  emptyLabel,
  onViewAll,
}: {
  title: string;
  subtitle: string;
  rows: IndianEquitySummary[];
  mode: 'gain' | 'loss' | 'volume';
  numberFormat: 'indian' | 'international';
  emptyLabel: string;
  onViewAll?: () => void;
}) {
  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-nm-text-primary truncate">{title}</h3>
          <div className="text-[11px] text-nm-text-muted">{subtitle}</div>
        </div>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs text-nm-blue hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Screen all
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs text-nm-text-muted">{emptyLabel}</div>
      ) : (
        <div className="divide-y divide-nm-border-subtle">
          {rows.map((item) => {
            const pct = item.changePercent ?? 0;
            return (
              <Link
                key={item.isin}
                to={`/stocks/${encodeURIComponent(item.primarySymbol)}`}
                className="flex items-center justify-between gap-3 py-2.5 min-h-[52px] md:min-h-0 px-1.5 rounded hover:bg-nm-bg-elevated/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-nm-text-primary">
                      {item.primarySymbol}
                    </span>
                    <span className="text-[11px] text-nm-text-muted font-mono">
                      {item.exchanges === 'Both' ? 'NSE·BSE' : item.exchanges}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-nm-text-secondary">{item.name}</div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0 text-xs">
                  <div className="text-nm-text-primary">
                    {item.price !== null ? formatINR(item.price, 2, numberFormat) : 'Unavailable'}
                  </div>
                  {mode === 'volume' && item.volume !== null ? (
                    <div className="text-[11px] text-nm-text-secondary">
                      Vol {(item.volume / 1e5).toFixed(2)}L
                    </div>
                  ) : (
                    <div
                      className={cn(
                        'text-[11px]',
                        pct > 0 ? 'text-nm-green' : pct < 0 ? 'text-nm-red' : 'text-nm-text-secondary'
                      )}
                    >
                      {item.changePercent !== null ? formatSignedPercent(item.changePercent) : '—'}
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MarketOverviewTab({
  data,
  loading,
  error,
  numberFormat,
  onOpenAllStocks,
  onOpenIndustries,
}: MarketOverviewTabProps) {
  const fmtNum = (val: number, d = 2) =>
    numberFormat === 'indian' ? formatIndianNumber(val, d) : formatInternationalNumber(val, d);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 text-xs text-nm-text-secondary">
        {error ?? 'Unable to load Indian market overview right now.'}
      </div>
    );
  }

  const advPct = data.breadth.advanceRatio;
  const decPct =
    data.breadth.evaluatedCount > 0
      ? Number(((data.breadth.declines / data.breadth.evaluatedCount) * 100).toFixed(1))
      : 0;

  return (
    <div className="space-y-5">
      {/* Status & Coverage Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] md:text-xs text-nm-text-muted">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <FeedStatusLabel status={data.feedStatus} compact />
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {fmtNum(data.universeStats.totalListedCompanies, 0)} <span className="hidden sm:inline">ISIN-deduplicated </span>equities
          </span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="font-mono tabular-nums text-[10.5px] md:text-xs">
            Sync {formatTimestampIST(data.lastUpdated)}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAllStocks()}
            className="inline-flex min-h-[36px] md:min-h-0 items-center gap-1 text-xs font-medium text-nm-green hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>Browse All {fmtNum(data.universeStats.totalListedCompanies, 0)} Stocks</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Headline Indian Indices */}
      <section className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-nm-text-muted">
          Headline Indian Benchmarks
        </div>

        {/* Mobile Compact Financial Rows (< md) */}
        <div className="md:hidden divide-y divide-nm-border-subtle overflow-hidden rounded-lg border border-nm-border-subtle bg-nm-bg-card">
          {data.headlineIndices.map((idx) => (
            <Link
              key={`mob-${idx.id}`}
              to={resolveBenchmarkIndexRoute(idx.id, idx.symbol, 'India')}
              className="flex min-h-[54px] items-center justify-between gap-3 px-3.5 py-2.5 active:bg-nm-bg-elevated transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-nm-text-primary truncate">
                    {idx.symbol}
                  </span>
                  <span className="font-mono text-[10px] text-nm-text-muted">INR</span>
                </div>
                <div className="truncate text-[11px] text-nm-text-muted">{idx.name}</div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-[13.5px] font-semibold text-nm-text-primary">
                  {fmtNum(idx.price, 2)}
                </div>
                <div className="flex justify-end">
                  <ChangeIndicator
                    percent={idx.changePercent}
                    absText={formatSignedNumber(idx.changeAbs, 2, numberFormat)}
                    size="xs"
                  />
                </div>
              </div>
            </Link>
          ))}
        </div>

        {/* Desktop Benchmark Grid (>= md, preserved) */}
        <div className="hidden md:grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {data.headlineIndices.map((idx) => (
            <Link
              key={idx.id}
              to={resolveBenchmarkIndexRoute(idx.id, idx.symbol, 'India')}
              className="group block rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4 space-y-1.5 min-w-0 overflow-hidden transition-colors hover:border-nm-green/45 hover:bg-nm-bg-elevated/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
            >
              <div className="flex items-center justify-between text-xs text-nm-text-muted">
                <span className="truncate pr-2">{idx.name}</span>
                <span className="inline-flex items-center gap-1 font-mono shrink-0">
                  <span>INR</span>
                  <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 text-nm-green transition-opacity" aria-hidden="true" />
                </span>
              </div>
              <div className="text-sm font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors truncate">
                {idx.symbol}
              </div>
              <div className="font-mono text-lg font-semibold tabular-nums text-nm-text-primary truncate">
                {fmtNum(idx.price, 2)}
              </div>
              <div className="pt-0.5">
                <ChangeIndicator
                  percent={idx.changePercent}
                  absText={formatSignedNumber(idx.changeAbs, 2, numberFormat)}
                  size="xs"
                />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Broader Market + Universe Listing & Breadth Statistics */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">Broader Market Benchmarks</h2>
            <span className="text-[11px] font-mono text-nm-text-muted">Large / Mid / Small / Broad</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.broaderIndices.map((idx) => (
              <Link
                key={idx.id}
                to={resolveBenchmarkIndexRoute(idx.id, idx.symbol, 'India')}
                className="group flex items-center justify-between min-h-[48px] rounded border border-nm-border-subtle bg-nm-bg-secondary px-3.5 py-3 transition-colors hover:border-nm-green/45 hover:bg-nm-bg-elevated focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
              >
                <div className="min-w-0 pr-2">
                  <div className="text-xs font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors">
                    {idx.symbol}
                  </div>
                  <div className="text-[11px] text-nm-text-muted truncate">{idx.name}</div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-sm font-semibold text-nm-text-primary">{fmtNum(idx.price, 2)}</div>
                  <ChangeIndicator percent={idx.changePercent} size="xs" />
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">NSE &amp; BSE Universe Breadth</h2>
            <span className="font-mono text-xs text-nm-text-secondary">
              {data.breadth.evaluatedCount} quoted
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span className="text-nm-green">{data.breadth.advances} Adv ({advPct}%)</span>
              <span className="text-nm-text-secondary">{data.breadth.unchanged} Flat</span>
              <span className="text-nm-red">{data.breadth.declines} Dec ({decPct}%)</span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded bg-nm-bg-elevated">
              <div style={{ width: `${advPct}%` }} className="bg-nm-green" />
              <div style={{ width: `${decPct}%` }} className="bg-nm-red" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 font-mono tabular-nums">
            <div>
              <div className="text-[11px] text-nm-text-muted">NSE Listed</div>
              <div className="text-sm font-semibold text-nm-text-primary">
                {fmtNum(data.universeStats.nseListedCount, 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">BSE Listed</div>
              <div className="text-sm font-semibold text-nm-text-primary">
                {fmtNum(data.universeStats.bseListedCount, 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Dual Listed</div>
              <div className="text-sm font-semibold text-nm-blue">
                {fmtNum(data.universeStats.dualListedCount, 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Mainboard</div>
              <div className="text-sm font-semibold text-nm-text-primary">
                {fmtNum(data.universeStats.mainboardCount, 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">SME Listings</div>
              <button
                type="button"
                onClick={() => onOpenAllStocks({ segment: 'SME' })}
                className="text-sm font-semibold text-nm-green hover:underline cursor-pointer"
              >
                {fmtNum(data.universeStats.smeCount, 0)}
              </button>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Quoted Sample MCap</div>
              <div className="text-sm font-semibold text-nm-text-primary">
                {data.universeStats.trackedMarketCapCr !== null
                  ? formatCrores(data.universeStats.trackedMarketCapCr, numberFormat)
                  : 'Unavailable'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Top Gainers / Losers / Most Active */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <MoverList
          title="Top Gainers"
          subtitle="Active NSE/BSE equities leading session upside"
          rows={data.topGainers}
          mode="gain"
          numberFormat={numberFormat}
          emptyLabel="No advancing quotes available in current session."
          onViewAll={() => onOpenAllStocks({ movement: 'Gainers' })}
        />
        <MoverList
          title="Top Losers"
          subtitle="Active NSE/BSE equities under selling pressure"
          rows={data.topLosers}
          mode="loss"
          numberFormat={numberFormat}
          emptyLabel="No declining quotes available in current session."
          onViewAll={() => onOpenAllStocks({ movement: 'Losers' })}
        />
        <MoverList
          title="Most Active by Volume"
          subtitle="Highest share turnover across quoted equities"
          rows={data.mostActive}
          mode="volume"
          numberFormat={numberFormat}
          emptyLabel="Volume activity syncs as quotes populate."
        />
      </section>

      {/* Exchange Sector Indices & Sector Performance */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Sectoral Indices &amp; Universe Sector Performance
            </h2>
            <p className="text-xs text-nm-text-muted">
              Official NIFTY sectoral indices alongside tracked listed company breadth per sector.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenIndustries}
            className="text-xs font-medium text-nm-blue hover:underline cursor-pointer whitespace-nowrap"
          >
            Open 4-Level Industry Explorer →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {data.sectorIndices.map((idx) => (
            <Link
              key={idx.id}
              to={resolveBenchmarkIndexRoute(idx.id, idx.symbol, 'India')}
              className="group block rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1 transition-colors hover:border-nm-green/45 hover:bg-nm-bg-elevated focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
            >
              <div className="text-[11px] font-medium text-nm-text-secondary group-hover:text-nm-green transition-colors truncate">
                {idx.symbol}
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-nm-text-primary">
                {fmtNum(idx.price, 1)}
              </div>
              <ChangeIndicator percent={idx.changePercent} size="xs" showIcon={false} />
            </Link>
          ))}
        </div>

        {/* Mobile Sector Performance List (< md) */}
        <div className="md:hidden divide-y divide-nm-border-subtle border-t border-nm-border-subtle">
          {data.sectorPerformance.map((sec) => (
            <div key={`mob-${sec.sector}`} className="py-2.5 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    to={`/markets/industries/${encodeURIComponent(sec.slug)}`}
                    className="font-semibold text-nm-text-primary hover:text-nm-green truncate block"
                  >
                    {sec.sector}
                  </Link>
                  <div className="text-[11px] text-nm-text-muted truncate">
                    {sec.macroSector} · {fmtNum(sec.totalListedCount, 0)} listed
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div
                    className={cn(
                      'font-semibold',
                      sec.changePercent === null
                        ? 'text-nm-text-muted'
                        : sec.changePercent >= 0
                          ? 'text-nm-green'
                          : 'text-nm-red'
                    )}
                  >
                    {sec.changePercent !== null ? formatSignedPercent(sec.changePercent) : 'Unavailable'}
                  </div>
                  <div className="text-[10.5px] text-nm-text-muted">
                    {sec.aggregateMarketCapCr !== null
                      ? formatCrores(sec.aggregateMarketCapCr, numberFormat)
                      : 'MCap —'}
                  </div>
                </div>
              </div>
              {(sec.topPerformer || sec.worstPerformer) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10.5px]">
                  {sec.topPerformer && (
                    <Link
                      to={`/stocks/${encodeURIComponent(sec.topPerformer.symbol)}`}
                      className="text-nm-green hover:underline"
                    >
                      Top: {sec.topPerformer.symbol} ({formatSignedPercent(sec.topPerformer.changePercent)})
                    </Link>
                  )}
                  {sec.worstPerformer && (
                    <Link
                      to={`/stocks/${encodeURIComponent(sec.worstPerformer.symbol)}`}
                      className="text-nm-red hover:underline"
                    >
                      Low: {sec.worstPerformer.symbol} ({formatSignedPercent(sec.worstPerformer.changePercent)})
                    </Link>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Desktop Table (>= md, preserved) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2 pr-3">Sector</th>
                <th className="py-2 px-3 text-right">Perf %</th>
                <th className="py-2 px-3 text-right">Listed</th>
                <th className="py-2 px-3 text-right">Quoted Sample MCap</th>
                <th className="py-2 px-3">Top Performer</th>
                <th className="py-2 pl-3">Worst Performer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle text-xs">
              {data.sectorPerformance.map((sec) => (
                <tr key={sec.sector} className="hover:bg-nm-bg-elevated/60">
                  <td className="py-2.5 pr-3">
                    <Link
                      to={`/markets/industries/${encodeURIComponent(sec.slug)}`}
                      className="font-medium text-nm-text-primary hover:text-nm-green"
                    >
                      {sec.sector}
                    </Link>
                    <div className="text-[11px] text-nm-text-muted">{sec.macroSector}</div>
                  </td>
                  <td
                    className={cn(
                      'py-2.5 px-3 text-right font-mono tabular-nums',
                      sec.changePercent === null
                        ? 'text-nm-text-muted'
                        : sec.changePercent >= 0
                          ? 'text-nm-green'
                          : 'text-nm-red'
                    )}
                  >
                    {sec.changePercent !== null ? formatSignedPercent(sec.changePercent) : 'Unavailable'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                    {fmtNum(sec.totalListedCount, 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                    {sec.aggregateMarketCapCr !== null
                      ? formatCrores(sec.aggregateMarketCapCr, numberFormat)
                      : 'Unavailable'}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    {sec.topPerformer ? (
                      <Link
                        to={`/stocks/${encodeURIComponent(sec.topPerformer.symbol)}`}
                        className="text-nm-green hover:underline"
                      >
                        {sec.topPerformer.symbol} ({formatSignedPercent(sec.topPerformer.changePercent)})
                      </Link>
                    ) : (
                      <span className="text-nm-text-muted">—</span>
                    )}
                  </td>
                  <td className="py-2.5 pl-3 font-mono text-[11px]">
                    {sec.worstPerformer ? (
                      <Link
                        to={`/stocks/${encodeURIComponent(sec.worstPerformer.symbol)}`}
                        className="text-nm-red hover:underline"
                      >
                        {sec.worstPerformer.symbol} ({formatSignedPercent(sec.worstPerformer.changePercent)})
                      </Link>
                    ) : (
                      <span className="text-nm-text-muted">—</span>
                    )}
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
