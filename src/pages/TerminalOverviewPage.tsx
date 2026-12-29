import React, { useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, Calendar, Globe2, Layers, Newspaper, ShieldAlert } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedNumber,
  formatSignedPercent,
  formatTimestampIST,
} from '../utils/formatters';
import { getExchangeMarketStatus } from '../utils/marketHours';
import { computeMarketBreadth, computeTopMovers } from '../utils/marketMath';
import { resolveBenchmarkIndexRoute } from '../utils/indexMapping';
import { ChangeIndicator } from '../components/ui/StatusText';
import { Sparkline } from '../components/ui/Sparkline';
import { EmptyStatePanel, SkeletonBlock, UnavailableStatePanel } from '../components/ui/StateViews';
import { SectorHeatmap } from '../components/ui/SectorHeatmap';
import { AutoScrollingNews } from '../components/ui/AutoScrollingNews';
import { QuickAccessLauncher } from '../components/ui/QuickAccessLauncher';
import { LivePriceValue, NM_MOTION_EASE, StaggerGroup, StaggerItem, useNmReducedMotion } from '../motion';

const HOMEPAGE_EXCLUDED_TICKER_IDS = new Set(['banknifty', 'niftyit']);
const HOMEPAGE_EXCLUDED_TICKER_SYMBOLS = new Set(['BANK NIFTY', 'NIFTY BANK', 'NIFTY IT']);

export function TerminalOverviewPage() {
  const {
    indices,
    tickers,
    allConstituents,
    lastUpdated,
    referenceNowMs,
    news,
    newsStatus,
    newsError,
    refreshNews,
    workspace,
  } = useTerminalData();

  const reducedMotion = useNmReducedMotion();
  const numFmt = workspace.settings.numberFormat;
  const formatNum = useCallback(
    (v: number) =>
      numFmt === 'indian' ? formatIndianNumber(v, 2) : formatInternationalNumber(v, 2),
    [numFmt]
  );

  const indexList = useMemo(
    () => [indices.defense, indices.bank, indices.it],
    [indices]
  );

  const totalDeclaredMembers = useMemo(
    () => indexList.reduce((sum, idx) => sum + idx.constituentCount, 0),
    [indexList]
  );

  const breadth = useMemo(
    () => computeMarketBreadth(allConstituents),
    [allConstituents]
  );

  const { gainers, losers } = useMemo(
    () => computeTopMovers(allConstituents, 4),
    [allConstituents]
  );

  const activeMovers = useMemo(() => {
    return [...allConstituents]
      .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
      .slice(0, 6);
  }, [allConstituents]);

  const todayDisplay = useMemo(() => {
    const parsed = Date.parse(lastUpdated);
    const d = Number.isFinite(parsed) ? new Date(parsed) : new Date(referenceNowMs);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  }, [lastUpdated, referenceNowMs]);

  const homepageTickers = useMemo(
    () =>
      tickers.filter((t) => {
        const cleanId = (t.id ?? '').trim().toLowerCase();
        const cleanSym = (t.symbol ?? '').trim().toUpperCase();
        return (
          !HOMEPAGE_EXCLUDED_TICKER_IDS.has(cleanId) &&
          !HOMEPAGE_EXCLUDED_TICKER_SYMBOLS.has(cleanSym)
        );
      }),
    [tickers]
  );

  return (
    <>
      {/* ================= MOBILE TERMINAL OVERVIEW (< md) ================= */}
      <StaggerGroup className="md:hidden space-y-3.5">
        {/* A. Quick-Access Feature Launcher (13 NorthMan products) */}
        <StaggerItem>
          <QuickAccessLauncher />
        </StaggerItem>

        {/* Compact NorthMan Economia Entry Strip */}
        <StaggerItem>
          <Link
            to="/economia/intro?next=/economia"
            className="nm-interactive-blue nm-border-sweep nm-border-sweep-blue flex items-center justify-between gap-2.5 rounded-lg border border-nm-blue/30 bg-nm-blue/[0.06] px-3 py-2 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Globe2 className="h-4 w-4 shrink-0 text-nm-blue" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-nm-text-primary truncate">
                  NorthMan Economia
                </div>
                <div className="text-[10.5px] text-nm-text-secondary dark:text-slate-400 truncate">
                  Global GDP, inflation &amp; 35k+ official indicators
                </div>
              </div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-nm-blue" aria-hidden="true" />
          </Link>
        </StaggerItem>

        {/* B. Compact Major Market Snapshot (6 indices: Nifty 50, Sensex, S&P 500, Nasdaq, FTSE 100, Nikkei 225) */}
        <StaggerItem>
        <section aria-label="Major market indices" className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5 text-[10.5px] text-nm-text-muted dark:text-slate-400">
            <span className="font-semibold text-nm-text-secondary dark:text-slate-300">Markets</span>
            <span className="font-mono tabular-nums truncate">
              {formatTimestampIST(lastUpdated)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 min-[380px]:gap-2" data-testid="homepage-index-grid-mobile">
            {homepageTickers.map((t) => {
              const isPos = t.changePercent > 0;
              const isNeg = t.changePercent < 0;
              const changeTone = isPos
                ? 'text-nm-green'
                : isNeg
                  ? 'text-nm-red'
                  : 'text-nm-text-secondary';
              const absLabel = formatSignedNumber(t.changeAbs, 2, numFmt);
              const mktStatus = getExchangeMarketStatus(t.id, t.symbol, t.region, referenceNowMs);
              return (
                <Link
                  key={t.id}
                  to={resolveBenchmarkIndexRoute(t.id, t.symbol, t.region)}
                  data-testid={`homepage-index-${t.id}`}
                  className="nm-interactive min-w-0 min-h-[48px] rounded-lg border border-nm-border-subtle bg-nm-bg-card px-2.5 py-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
                >
                  <div className="flex items-center justify-between gap-1 text-[10px] leading-tight text-nm-text-muted dark:text-slate-400">
                    <span className="font-semibold text-nm-text-secondary dark:text-slate-200 truncate">
                      {t.symbol}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                      <span>{mktStatus.country}</span>
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${
                          mktStatus.isOpen ? 'bg-nm-green' : 'bg-slate-500/75'
                        }`}
                      />
                      <span className={mktStatus.isOpen ? 'text-nm-green font-medium' : 'text-nm-text-muted dark:text-slate-400'}>
                        {mktStatus.label}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 font-mono tabular-nums leading-tight">
                    <LivePriceValue
                      value={t.value}
                      formatted={formatNum(t.value)}
                      countUp
                      formatFn={formatNum}
                      className="text-[12.5px] font-semibold text-nm-text-primary truncate"
                    />
                    <span className={`text-[10px] font-medium shrink-0 ${changeTone}`}>
                      {formatSignedPercent(t.changePercent)}
                    </span>
                  </div>
                  {Number.isFinite(t.changeAbs) && (
                    <div className={`mt-0.5 hidden min-[400px]:block font-mono text-[9.5px] tabular-nums leading-none ${changeTone} opacity-90`}>
                      {absLabel}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
        </StaggerItem>

        {/* C. NorthMan Indices Compact Comparative Rows */}
        <StaggerItem>
        <section aria-labelledby="mobile-indices-heading" className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h2
              id="mobile-indices-heading"
              className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary"
            >
              NorthMan Indices
            </h2>
            <Link
              to="/indices"
              className="inline-flex min-h-[40px] items-center gap-1 text-xs font-medium text-nm-blue whitespace-nowrap"
            >
              <span>Explore all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-nm-border-subtle overflow-hidden rounded-lg border border-nm-border-subtle bg-nm-bg-card">
            {indexList.map((idx) => {
              const sparkTone = idx.indexReturn1Y >= 0 ? 'green' : 'red';
              const sparkPoints = idx.historyByTimeframe['1Y'].map((p) => p.value);
              const memberLabel =
                idx.loadedConstituentCount < idx.constituentCount
                  ? `${idx.loadedConstituentCount} of ${idx.constituentCount} quoted`
                  : `${idx.constituentCount} stocks`;
              return (
                <Link
                  key={idx.id}
                  to={`/index/${idx.id}`}
                  className="group nm-interactive-subtle block px-3 py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] min-[390px]:text-[13px] font-semibold leading-tight text-nm-text-primary group-hover:text-nm-green transition-colors">
                        {idx.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-mono tabular-nums text-nm-text-muted dark:text-slate-400">
                        <span>{memberLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className={idx.indexReturn1Y >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                          1Y {formatSignedPercent(idx.indexReturn1Y, 1)}
                        </span>
                      </div>
                    </div>

                    <div className="w-[46px] min-[390px]:w-[64px] shrink-0 hidden min-[360px]:flex flex-col items-end gap-0.5">
                      <span className="font-mono text-[8.5px] uppercase leading-none tracking-wide text-slate-400">
                        1Y
                      </span>
                      <Sparkline values={sparkPoints} tone={sparkTone} height={24} />
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-[13.5px] font-semibold tabular-nums text-nm-text-primary">
                        <LivePriceValue
                          value={idx.value}
                          formatted={formatNum(idx.value)}
                          countUp
                          formatFn={formatNum}
                        />
                      </div>
                      <div className="flex justify-end">
                        <ChangeIndicator percent={idx.changePercent} size="xs" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px] font-mono tabular-nums text-nm-text-muted dark:text-slate-400">
                    <span className="truncate">
                      P/E {idx.indexPE.toFixed(1)}x · {formatCrores(idx.totalMarketCapCr, numFmt)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-sans font-medium text-nm-green shrink-0">
                      <span>View</span>
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
        </StaggerItem>

        {/* Sector Performance Heatmap (Mobile) */}
        <StaggerItem>
          <SectorHeatmap indices={indexList} numberFormat={numFmt} compact />
        </StaggerItem>

        {/* D. Market Intelligence & Breadth */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-nm-text-primary">
                Market Intelligence &amp; Breadth
              </h2>
              <p className="text-[11px] font-mono tabular-nums text-nm-text-muted dark:text-slate-400">
                NorthMan Basket · {allConstituents.length} quoted of {totalDeclaredMembers} members
              </p>
            </div>
            <Link
              to="/analytics"
              className="inline-flex min-h-[40px] shrink-0 items-center text-xs font-medium text-nm-blue whitespace-nowrap"
            >
              Analytics
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11.5px] font-mono tabular-nums">
              <span className="text-nm-green">{breadth.advances} Advancing</span>
              <span className="text-nm-text-muted dark:text-slate-400">{breadth.advanceRatio.toFixed(0)}%</span>
              <span className="text-nm-red">{breadth.declines} Declining</span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-sm bg-nm-bg-elevated">
              <motion.div
                className="bg-nm-green h-full origin-left"
                style={{ width: `${breadth.advanceRatio}%` }}
                initial={reducedMotion ? false : { scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.55, ease: NM_MOTION_EASE.out }}
              />
              <motion.div
                className="bg-nm-red h-full origin-left"
                style={{ width: `${100 - breadth.advanceRatio}%` }}
                initial={reducedMotion ? false : { scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.55, delay: 0.08, ease: NM_MOTION_EASE.out }}
              />
            </div>
          </div>

          <div className="space-y-1.5 border-t border-nm-border-subtle pt-2.5">
            <div className="grid grid-cols-3 gap-1.5 min-[360px]:gap-2">
              {indexList.map((idx) => (
                <Link
                  key={idx.id}
                  to={`/index/${idx.id}`}
                  title={`1Y excess return vs ${idx.benchmarkName}`}
                  className="nm-interactive min-w-0 rounded border border-nm-border-subtle bg-nm-bg-secondary px-1.5 py-2 min-[360px]:px-2 min-[390px]:p-2.5 active:scale-[0.97] motion-reduce:active:scale-100"
                >
                  <div className="text-[10.5px] font-medium text-nm-text-secondary dark:text-slate-300 truncate">
                    {idx.shortName.replace(' Index', '')}
                  </div>
                  <div
                    className={`mt-1 font-mono text-[11px] min-[390px]:text-[11.5px] font-semibold tabular-nums whitespace-nowrap ${
                      idx.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                    }`}
                  >
                    {formatSignedPercent(idx.changePercent)}
                  </div>
                  <div className="mt-0.5 font-mono text-[9.5px] min-[390px]:text-[10px] tabular-nums text-nm-blue whitespace-nowrap">
                    {formatSignedPercent(idx.benchmarkAlpha1Y, 1)} 1Y α
                  </div>
                </Link>
              ))}
            </div>
            <p className="text-[10px] text-nm-text-muted dark:text-slate-400">
              α = 1Y excess return vs NIFTY 50
            </p>
          </div>
        </section>

        {/* E. Top Gainers and Top Losers (Compact Mobile Financial Rows) */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3.5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-green">
                Top Gainers
              </h2>
              <span className="text-[11px] text-nm-text-muted dark:text-slate-400">NorthMan Basket · 1D</span>
            </div>
            <div className="divide-y divide-nm-border-subtle">
              {gainers.slice(0, 3).map((g) => (
                <Link
                  key={`${g.indexId}-${g.symbol}`}
                  to={`/research?symbol=${encodeURIComponent(g.symbol)}`}
                  className="nm-interactive-subtle flex min-h-[52px] items-center justify-between gap-3 py-2 px-1 rounded"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-semibold text-nm-text-primary">
                      {g.symbol}
                    </div>
                    <div className="truncate text-xs text-nm-text-muted dark:text-slate-400">{g.name}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-[13px] text-nm-text-primary">
                      {formatINR(g.price, 2, numFmt)}
                    </div>
                    <div className="text-xs font-medium text-nm-green">
                      {formatSignedPercent(g.changePercent)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="border-t border-nm-border-subtle pt-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-red">
                Top Losers
              </h2>
              <span className="text-[11px] text-nm-text-muted dark:text-slate-400">NorthMan Basket · 1D</span>
            </div>
            <div className="divide-y divide-nm-border-subtle">
              {losers.slice(0, 3).map((l) => (
                <Link
                  key={`${l.indexId}-${l.symbol}`}
                  to={`/research?symbol=${encodeURIComponent(l.symbol)}`}
                  className="nm-interactive-subtle flex min-h-[52px] items-center justify-between gap-3 py-2 px-1 rounded"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-semibold text-nm-text-primary">
                      {l.symbol}
                    </div>
                    <div className="truncate text-xs text-nm-text-muted dark:text-slate-400">{l.name}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-[13px] text-nm-text-primary">
                      {formatINR(l.price, 2, numFmt)}
                    </div>
                    <div className="text-xs font-medium text-nm-red">
                      {formatSignedPercent(l.changePercent)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* F. Latest Market News */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-nm-text-secondary">
              Latest Market News
            </h2>
            <Link
              to="/news"
              className="inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-nm-blue whitespace-nowrap"
            >
              <span>All News</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {newsStatus === 'loading' ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2">
                  <SkeletonBlock className="h-3 w-28 nm-shimmer" />
                  <SkeletonBlock className="h-4 w-full nm-shimmer" />
                </div>
              ))}
            </div>
          ) : newsStatus === 'unavailable' ? (
            <UnavailableStatePanel
              title="Live News Feed Unavailable"
              message={newsError ?? 'RSS news feeds could not be fetched.'}
              onRetry={() => void refreshNews()}
            />
          ) : news.length === 0 ? (
            <EmptyStatePanel
              title="No Market Headlines Available"
              description="Live market news articles will appear here once published."
            />
          ) : (
            <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-card px-3.5 overflow-hidden">
              <AutoScrollingNews
                articles={news}
                visibleCount={2}
                compact
                referenceNowMs={referenceNowMs}
              />
            </div>
          )}
        </section>

        {/* G. RiskRay & Governance Summary */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-nm-amber" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-nm-text-primary">RiskRay &amp; Governance</h2>
            </div>
            <span className="font-mono text-[11px] text-nm-amber">In Development</span>
          </div>
          <div className="space-y-1.5 text-xs text-nm-text-secondary dark:text-slate-300">
            <div className="flex items-center justify-between">
              <span>Defense &amp; Bank Rebalance</span>
              <span className="font-mono text-nm-text-muted dark:text-slate-400">Mar / Sep</span>
            </div>
            <div className="flex items-center justify-between">
              <span>IT Index Capping</span>
              <span className="font-mono text-nm-text-muted dark:text-slate-400">Quarterly (62% Top 3)</span>
            </div>
          </div>
          <Link
            to="/riskray"
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-nm-green"
          >
            <span>View Methodology</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      </StaggerGroup>

      {/* ================= DESKTOP TERMINAL OVERVIEW (>= md) ================= */}
      <StaggerGroup className="hidden md:block space-y-5">
        {/* A. Quick-Access Feature Launcher */}
        <StaggerItem>
          <QuickAccessLauncher />
        </StaggerItem>

        {/* Compact NorthMan Economia Entry Strip */}
        <StaggerItem>
          <Link
            to="/economia/intro?next=/economia"
            className="group nm-interactive-blue nm-border-sweep nm-border-sweep-blue flex items-center justify-between gap-4 rounded-md border border-nm-blue/25 bg-nm-blue/[0.05] px-4 py-2.5"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Globe2 className="h-4 w-4 shrink-0 text-nm-blue" aria-hidden="true" />
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-nm-text-primary">
                  NorthMan Economia
                </span>
                <span className="text-xs text-nm-text-secondary dark:text-slate-400 truncate">
                  Understand the World Through Economics — interactive world atlas, 193 countries &amp; 35,000+ official indicators.
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-nm-blue shrink-0">
              <span>Explore Economia</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </Link>
        </StaggerItem>

        {/* B. Compact Major Market Snapshot (6 major indices + per-exchange Open/Closed status) */}
        <StaggerItem>
        <section aria-label="Major market indices" className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs text-nm-text-muted dark:text-slate-400">
            <h1 className="text-xs font-semibold uppercase tracking-[0.08em] text-nm-text-secondary dark:text-slate-300">
              Market Snapshot
            </h1>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span>{todayDisplay}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Updated {formatTimestampIST(lastUpdated)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-6" data-testid="homepage-index-grid-desktop">
            {homepageTickers.map((t) => {
              const isPos = t.changePercent > 0;
              const isNeg = t.changePercent < 0;
              const changeTone = isPos
                ? 'text-nm-green'
                : isNeg
                  ? 'text-nm-red'
                  : 'text-nm-text-secondary';
              const mktStatus = getExchangeMarketStatus(t.id, t.symbol, t.region, referenceNowMs);
              return (
                <Link
                  key={t.id}
                  to={resolveBenchmarkIndexRoute(t.id, t.symbol, t.region)}
                  className="group nm-interactive block rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-1 text-[10.5px] text-nm-text-muted dark:text-slate-400">
                    <span className="font-medium text-nm-text-secondary dark:text-slate-200 group-hover:text-nm-text-primary transition-colors truncate">
                      {t.symbol}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                      <span>{mktStatus.country}</span>
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${
                          mktStatus.isOpen ? 'bg-nm-green' : 'bg-slate-500/75'
                        }`}
                      />
                      <span className={mktStatus.isOpen ? 'text-nm-green font-medium' : ''}>
                        {mktStatus.label}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1.5 font-mono tabular-nums">
                    <LivePriceValue
                      value={t.value}
                      formatted={formatNum(t.value)}
                      countUp
                      formatFn={formatNum}
                      className="text-[13.5px] font-semibold text-nm-text-primary truncate"
                    />
                    <span className={`text-[11px] font-medium shrink-0 ${changeTone}`}>
                      {formatSignedPercent(t.changePercent)}
                    </span>
                  </div>
                  {Number.isFinite(t.changeAbs) && (
                    <div className={`mt-0.5 font-mono text-[10px] tabular-nums ${changeTone} opacity-90`}>
                      {formatSignedNumber(t.changeAbs, 2, numFmt)}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
        </StaggerItem>

        {/* C. NORTHMAN INDICES */}
        <StaggerItem>
        <section aria-labelledby="northman-indices-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2
                id="northman-indices-heading"
                className="text-xs font-semibold uppercase tracking-[0.08em] text-nm-text-secondary"
              >
                NorthMan Indices
              </h2>
            </div>
            <Link
              to="/indices"
              className="inline-flex items-center gap-1 text-xs font-medium text-nm-text-secondary hover:text-nm-green transition-colors whitespace-nowrap"
            >
              <span>Compare all indices</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {indexList.map((idx) => {
              const sparkTone = idx.indexReturn1Y >= 0 ? 'green' : 'red';
              const sparkPoints = idx.historyByTimeframe['1Y'].map((p) => p.value);
              const memberLabel =
                idx.loadedConstituentCount < idx.constituentCount
                  ? `${idx.loadedConstituentCount} of ${idx.constituentCount} quoted`
                  : `${idx.constituentCount} constituents`;
              return (
                <Link
                  key={idx.id}
                  to={`/index/${idx.id}`}
                  className="group nm-interactive flex flex-col justify-between rounded-md border border-nm-border-subtle bg-nm-bg-card p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-nm-text-muted dark:text-slate-400">
                          Proprietary Benchmark · {memberLabel}
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors">
                          {idx.name}
                        </h3>
                      </div>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-nm-text-muted dark:text-slate-400 group-hover:text-nm-text-primary transition-colors"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="mt-4 flex items-baseline justify-between gap-3">
                      <LivePriceValue
                        value={idx.value}
                        formatted={formatNum(idx.value)}
                        countUp
                        formatFn={formatNum}
                        className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary"
                      />
                      <ChangeIndicator
                        percent={idx.changePercent}
                        absText={formatSignedNumber(idx.changeAbs, 2, numFmt)}
                      />
                    </div>
                  </div>

                  <div className="mt-4 space-y-1">
                    <div className="flex items-center justify-end">
                      <span className="font-mono text-[10px] uppercase tracking-wide text-slate-400">
                        1Y History
                      </span>
                    </div>
                    <Sparkline values={sparkPoints} tone={sparkTone} height={44} />
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-nm-border-subtle pt-3 text-xs text-nm-text-muted dark:text-slate-400">
                    <span>Mkt Cap {formatCrores(idx.totalMarketCapCr, numFmt)}</span>
                    <span className="font-mono tabular-nums text-nm-text-secondary dark:text-slate-300">
                      P/E {idx.indexPE.toFixed(1)}x · 1Y{' '}
                      <span className={idx.indexReturn1Y >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                        {formatSignedPercent(idx.indexReturn1Y, 1)}
                      </span>
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
        </StaggerItem>

        {/* Sector Performance Heatmap (Desktop) */}
        <StaggerItem>
          <SectorHeatmap indices={indexList} numberFormat={numFmt} />
        </StaggerItem>

        {/* D. Market Intelligence (2-Column Analytical Layout) */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
          {/* Left Column: Breadth, Sector Performance, Gainers/Losers */}
          <div className="lg:col-span-7 flex flex-col gap-4 rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-3">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Market Intelligence &amp; Breadth
                </h2>
                <p className="text-xs font-mono tabular-nums text-nm-text-muted dark:text-slate-400">
                  NorthMan Basket · {allConstituents.length} quoted of {totalDeclaredMembers} members
                </p>
              </div>
              <Link
                to="/analytics"
                className="text-xs font-medium text-nm-blue hover:underline whitespace-nowrap"
              >
                Open Analytics
              </Link>
            </div>

            {/* Market Breadth Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-nm-text-secondary dark:text-slate-300">Constituent Advance / Decline Ratio</span>
                <span className="font-mono tabular-nums text-nm-text-primary">
                  <span className="text-nm-green">{breadth.advances} Advancing</span>
                  <span className="text-nm-text-muted mx-1.5">·</span>
                  <span className="text-nm-red">{breadth.declines} Declining</span>
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-sm bg-nm-bg-elevated">
                <motion.div
                  className="bg-nm-green h-full origin-left"
                  style={{ width: `${breadth.advanceRatio}%` }}
                  initial={reducedMotion ? false : { scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.55, ease: NM_MOTION_EASE.out }}
                />
                <motion.div
                  className="bg-nm-red h-full origin-left"
                  style={{ width: `${100 - breadth.advanceRatio}%` }}
                  initial={reducedMotion ? false : { scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.55, delay: 0.08, ease: NM_MOTION_EASE.out }}
                />
              </div>
            </div>

            {/* Sector / Index Performance Comparison */}
            <div className="space-y-2 border-t border-nm-border-subtle pt-3.5">
              <div className="text-xs font-medium text-nm-text-secondary">
                NorthMan Sector Index Comparison (1D vs 1Y Alpha)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {indexList.map((idx) => (
                  <Link
                    key={idx.id}
                    to={`/index/${idx.id}`}
                    className="group nm-interactive block rounded border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-nm-text-primary group-hover:text-nm-green transition-colors truncate">
                        {idx.shortName}
                      </span>
                      <ArrowUpRight className="h-3 w-3 text-nm-text-muted group-hover:text-nm-green shrink-0" aria-hidden="true" />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-nm-text-muted">1D</span>
                      <span className={idx.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                        {formatSignedPercent(idx.changePercent)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-nm-text-muted">1Y vs Nifty</span>
                      <span className="text-nm-blue">
                        {formatSignedPercent(idx.benchmarkAlpha1Y, 1)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            {/* Top Gainers & Top Losers */}
            <div className="grid grid-cols-1 gap-4 border-t border-nm-border-subtle pt-3.5 sm:grid-cols-2">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-nm-green">Top Gainers</span>
                  <span className="text-[10.5px] font-mono text-nm-text-muted dark:text-slate-400">NorthMan Basket · 1D</span>
                </div>
                <div className="divide-y divide-nm-border-subtle">
                  {gainers.map((g) => (
                    <Link
                      key={`${g.indexId}-${g.symbol}`}
                      to={`/research?symbol=${encodeURIComponent(g.symbol)}`}
                      className="nm-interactive-subtle flex items-center justify-between py-2 text-xs px-1.5 rounded"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-nm-text-primary">{g.symbol}</div>
                        <div className="truncate text-[11px] text-nm-text-muted dark:text-slate-400">{g.name}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0 ml-2">
                        <div className="text-nm-text-primary">{formatINR(g.price, 2, numFmt)}</div>
                        <div className="text-nm-green">{formatSignedPercent(g.changePercent)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-nm-red">Top Losers</span>
                  <span className="text-[10.5px] font-mono text-nm-text-muted dark:text-slate-400">NorthMan Basket · 1D</span>
                </div>
                <div className="divide-y divide-nm-border-subtle">
                  {losers.map((l) => (
                    <Link
                      key={`${l.indexId}-${l.symbol}`}
                      to={`/research?symbol=${encodeURIComponent(l.symbol)}`}
                      className="nm-interactive-subtle flex items-center justify-between py-2 text-xs px-1.5 rounded"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-nm-text-primary">{l.symbol}</div>
                        <div className="truncate text-[11px] text-nm-text-muted dark:text-slate-400">{l.name}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0 ml-2">
                        <div className="text-nm-text-primary">{formatINR(l.price, 2, numFmt)}</div>
                        <div className="text-nm-red">{formatSignedPercent(l.changePercent)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Latest Market News */}
          <div className="lg:col-span-5 flex flex-col rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-3">
              <div className="flex items-center gap-2">
                <Newspaper className="h-4 w-4 text-nm-blue" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-nm-text-primary">Latest Market News</h2>
              </div>
              <Link
                to="/news"
                className="inline-flex items-center gap-1 text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary"
              >
                <span>View Newsroom</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-2 flex-1 flex flex-col justify-between">
              {newsStatus === 'loading' ? (
                <div className="space-y-3 pt-1">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="space-y-1.5 border-b border-nm-border-subtle pb-3.5">
                      <SkeletonBlock className="h-3 w-28 nm-shimmer" />
                      <SkeletonBlock className="h-4 w-full nm-shimmer" />
                    </div>
                  ))}
                </div>
              ) : newsStatus === 'unavailable' ? (
                <UnavailableStatePanel
                  title="Live News Feed Unavailable"
                  message={newsError ?? 'RSS news feeds could not be fetched.'}
                  onRetry={() => void refreshNews()}
                />
              ) : news.length === 0 ? (
                <EmptyStatePanel
                  title="No Market Headlines Available"
                  description="Live market news articles will appear here once published."
                />
              ) : (
                <>
                  <AutoScrollingNews
                    articles={news}
                    visibleCount={3}
                    referenceNowMs={referenceNowMs}
                  />
                  <div className="mt-2 flex items-center justify-between pt-2 text-[11px] text-nm-text-muted dark:text-slate-400">
                    <span>
                      {news.length} verified wire {news.length === 1 ? 'headline' : 'headlines'}
                    </span>
                    <Link
                      to="/news"
                      className="font-medium text-nm-text-secondary hover:text-nm-green transition-colors"
                    >
                      Open full feed
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* E. Market Pulse & Governance/Research Strip */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-3">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary">Market Pulse</h2>
                <p className="text-xs text-nm-text-muted dark:text-slate-400">
                  Highest absolute daily movers across NorthMan benchmarks
                </p>
              </div>
              <Link
                to="/watchlist"
                className="text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary whitespace-nowrap"
              >
                Manage Watchlist
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {activeMovers.map((stock) => {
                const isPos = stock.changePercent >= 0;
                const miniSeries = [
                  stock.price * (1 - stock.changePercent / 150),
                  stock.price * (1 - stock.changePercent / 220),
                  stock.price * (1 - stock.changePercent / 300),
                  stock.price,
                ];
                return (
                  <Link
                    key={`${stock.indexId}-${stock.symbol}`}
                    to={`/research?symbol=${encodeURIComponent(stock.symbol)}`}
                    className="nm-interactive flex items-center justify-between gap-3 rounded border border-nm-border-subtle bg-nm-bg-secondary p-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-nm-text-primary">{stock.symbol}</div>
                      <div className="truncate text-[11px] text-nm-text-muted">{stock.name}</div>
                      <div className="mt-1.5 font-mono text-xs tabular-nums text-nm-text-primary">
                        {formatINR(stock.price, 2, numFmt)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0 w-20">
                      <span
                        className={`font-mono text-xs font-medium tabular-nums ${
                          isPos ? 'text-nm-green' : 'text-nm-red'
                        }`}
                      >
                        {formatSignedPercent(stock.changePercent)}
                      </span>
                      <Sparkline
                        values={miniSeries}
                        tone={isPos ? 'green' : 'red'}
                        height={22}
                        width={72}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Right: RiskRay & Index Governance Schedule (verified facts only, no fake calendar) */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-4 rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
            <div>
              <div className="flex items-center justify-between border-b border-nm-border-subtle pb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-nm-amber" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-nm-text-primary">
                    RiskRay Intelligence
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-nm-amber">In Development</span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-nm-text-secondary">
                NorthMan’s multi-layer company risk framework spans universal governance,
                conditional FX/concentration, and sector-specific operating exposures.
                Scoring engine integration is underway.
              </p>
              <Link
                to="/riskray"
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-nm-green hover:underline"
              >
                <span>View Methodology</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="border-t border-nm-border-subtle pt-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-nm-text-primary">
                <Calendar className="h-3.5 w-3.5 text-nm-blue" aria-hidden="true" />
                <span>Index Governance Cadence</span>
              </div>
              <div className="space-y-1.5 text-xs text-nm-text-secondary dark:text-slate-300">
                <div className="flex items-center justify-between">
                  <span>Defense &amp; Bank Rebalance</span>
                  <span className="font-mono text-nm-text-muted dark:text-slate-400">Semi-Annual (Mar / Sep)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>IT Index Capping Review</span>
                  <span className="font-mono text-nm-text-muted dark:text-slate-400">Quarterly (62% Top 3)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Index Series Coverage</span>
                  <span className="inline-flex items-center gap-1 font-mono text-nm-text-primary">
                    <Layers className="h-3 w-3 text-nm-green" /> {totalDeclaredMembers} members ({allConstituents.length} quoted)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </StaggerGroup>
    </>
  );
}
