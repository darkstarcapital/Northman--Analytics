import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { fetchIndustryDetail } from '../hooks/useEquityData';
import { useTerminalData } from '../hooks/useTerminalData';
import type { IndustryDetailResponse } from '../types/equity';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedPercent,
} from '../utils/formatters';
import { FinancialAreaChart } from '../components/ui/FinancialAreaChart';
import { normalizeSsrPath, useSsrData } from '../context/SsrDataContext';
import { cn } from '../utils/cn';

export function IndustryDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const ssrData = useSsrData();
  const decodedSlug = slug ? decodeURIComponent(slug) : '';
  const matchesSsrRoute =
    ssrData !== null &&
    Boolean(slug) &&
    (normalizeSsrPath(ssrData.path).toLowerCase() === normalizeSsrPath(`/markets/industries/${encodeURIComponent(decodedSlug)}`).toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() === normalizeSsrPath(`/markets/industries/${decodedSlug}`).toLowerCase());
  const ssrDetail = matchesSsrRoute ? (ssrData.industryDetail ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const [detail, setDetail] = useState<IndustryDetailResponse | null>(ssrDetail);
  const [loading, setLoading] = useState(!ssrDetail && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? 'Unable to load industry research view.' : null
  );

  useEffect(() => {
    if (!slug || ssrNotFound) return;
    if (!ssrDetail || ssrDetail.industry.slug.toLowerCase() !== decodedSlug.toLowerCase()) {
      setLoading(true);
    }
    setError(null);
    fetchIndustryDetail(slug)
      .then(setDetail)
      .catch(() => setError('Unable to load industry research view.'))
      .finally(() => setLoading(false));
  }, [slug, ssrNotFound]);

  const fmtNum = (v: number) =>
    numFmt === 'indian' ? formatIndianNumber(v, 0) : formatInternationalNumber(v, 0);

  if (loading && !detail) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-72 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Industry Not Found</div>
        <p className="text-xs text-nm-text-secondary">{error ?? 'No industry directory matches this route.'}</p>
        <Link to="/markets?tab=industries" className="inline-flex items-center gap-1.5 text-xs text-nm-blue hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Industry Explorer</span>
        </Link>
      </div>
    );
  }

  const { industry, fundamentalAggregates, gainers, losers, constituents, performanceSeries } = detail;

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="space-y-2 border-b border-nm-border-subtle pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
          <Link to="/markets?tab=industries" className="inline-flex items-center gap-1 text-nm-blue hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Industries</span>
          </Link>
          <span aria-hidden="true">/</span>
          <span>{industry.macroSector}</span>
          <span aria-hidden="true">/</span>
          <span>{industry.sector}</span>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-nm-green" />
              <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
                {industry.industry}
              </h1>
            </div>
            <p className="mt-1 text-xs text-nm-text-secondary">
              {detail.sectorMetricsNote}
            </p>
          </div>
          <div className="font-mono text-xs text-nm-text-muted">
            {fmtNum(fundamentalAggregates.listedCompanies)} listed ·{' '}
            {fmtNum(fundamentalAggregates.quotedCompanies)} live quoted
          </div>
        </div>
      </div>

      {/* Aggregate KPI Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Total Market Cap</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-nm-text-primary">
            {fundamentalAggregates.totalMarketCapCr !== null
              ? formatCrores(fundamentalAggregates.totalMarketCapCr, numFmt)
              : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Listed Companies</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-nm-text-primary">
            {fmtNum(fundamentalAggregates.listedCompanies)}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Median P/E</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-nm-text-primary">
            {fundamentalAggregates.medianPe !== null ? `${fundamentalAggregates.medianPe.toFixed(1)}x` : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Median P/B</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-nm-text-primary">
            {fundamentalAggregates.medianPb !== null ? `${fundamentalAggregates.medianPb.toFixed(1)}x` : 'Unavailable'}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-nm-text-muted">Median ROE</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-nm-green">
            {fundamentalAggregates.medianRoe !== null ? `${fundamentalAggregates.medianRoe.toFixed(1)}%` : 'Unavailable'}
          </div>
        </div>
      </section>

      {/* Benchmark Chart + Gainers & Losers */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Industry Benchmark Trend ({detail.benchmarkName})
            </h2>
            <span className="font-mono text-[11px] text-nm-text-muted">6 Months · Daily</span>
          </div>
          {performanceSeries.length > 0 ? (
            <FinancialAreaChart
              data={performanceSeries}
              timeframe="6M"
              accentColor="green"
              height={260}
              numberFormat={numFmt}
              seriesLabel={detail.benchmarkName ?? 'Benchmark'}
            />
          ) : (
            <div className="h-[260px] flex items-center justify-center text-xs text-nm-text-muted">
              Benchmark time series temporarily unavailable.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 grid grid-cols-1 gap-4">
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
            <div className="border-b border-nm-border-subtle pb-2 text-xs font-semibold text-nm-green">
              Industry Gainers
            </div>
            {gainers.length === 0 ? (
              <div className="text-xs text-nm-text-muted">No advancing quotes in current sample.</div>
            ) : (
              <div className="divide-y divide-nm-border-subtle">
                {gainers.slice(0, 4).map((g) => (
                  <Link
                    key={g.isin}
                    to={`/stocks/${encodeURIComponent(g.primarySymbol)}`}
                    className="flex items-center justify-between py-2 text-xs hover:bg-nm-bg-elevated px-1 rounded"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-nm-text-primary">{g.primarySymbol}</span>
                      <span className="ml-2 text-[11px] text-nm-text-secondary truncate">{g.name}</span>
                    </div>
                    <span className="font-mono text-nm-green shrink-0">
                      {g.changePercent !== null ? formatSignedPercent(g.changePercent) : '—'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
            <div className="border-b border-nm-border-subtle pb-2 text-xs font-semibold text-nm-red">
              Industry Losers
            </div>
            {losers.length === 0 ? (
              <div className="text-xs text-nm-text-muted">No declining quotes in current sample.</div>
            ) : (
              <div className="divide-y divide-nm-border-subtle">
                {losers.slice(0, 4).map((l) => (
                  <Link
                    key={l.isin}
                    to={`/stocks/${encodeURIComponent(l.primarySymbol)}`}
                    className="flex items-center justify-between py-2 text-xs hover:bg-nm-bg-elevated px-1 rounded"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-nm-text-primary">{l.primarySymbol}</span>
                      <span className="ml-2 text-[11px] text-nm-text-secondary truncate">{l.name}</span>
                    </div>
                    <span className="font-mono text-nm-red shrink-0">
                      {l.changePercent !== null ? formatSignedPercent(l.changePercent) : '—'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Constituents Table */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
          <h2 className="text-sm font-semibold text-nm-text-primary">
            Industry Constituents ({constituents.length} shown)
          </h2>
          <span className="text-[11px] text-nm-text-muted">Click any company for full fundamental profile</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2 pr-3">Symbol / Company</th>
                <th className="py-2 px-3">Exchanges</th>
                <th className="py-2 px-3 text-right">Price</th>
                <th className="py-2 px-3 text-right">1D %</th>
                <th className="py-2 px-3 text-right">Market Cap</th>
                <th className="py-2 px-3 text-right">P/E</th>
                <th className="py-2 pl-3 text-right">P/B</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle text-xs">
              {constituents.map((c) => {
                const pct = c.changePercent;
                return (
                  <tr key={c.isin} className="hover:bg-nm-bg-elevated/70">
                    <td className="py-2.5 pr-3">
                      <Link
                        to={`/stocks/${encodeURIComponent(c.primarySymbol)}`}
                        className="font-mono font-semibold text-nm-text-primary hover:text-nm-green"
                      >
                        {c.primarySymbol}
                      </Link>
                      <div className="text-[11px] text-nm-text-secondary truncate max-w-[240px]">{c.name}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-nm-text-muted">
                      {c.exchanges === 'Both' ? 'NSE · BSE' : c.exchanges}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {c.price !== null ? formatINR(c.price, 2, numFmt) : '—'}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-3 text-right font-mono tabular-nums',
                        pct === null
                          ? 'text-nm-text-muted'
                          : pct >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      )}
                    >
                      {pct !== null ? formatSignedPercent(pct) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {c.marketCapCr !== null ? formatCrores(c.marketCapCr, numFmt) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {c.pe !== null ? `${c.pe.toFixed(1)}x` : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {c.pb !== null ? `${c.pb.toFixed(1)}x` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
