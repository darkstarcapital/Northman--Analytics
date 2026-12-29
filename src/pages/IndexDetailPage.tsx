import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  legacyCreateColumnHelper,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Eye, FileSearch, Plus, Search } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import type { Constituent, IndexId, Timeframe } from '../types/terminal';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedNumber,
  formatSignedPercent,
  formatTimestampIST,
} from '../utils/formatters';
import { computeTopMovers, filterConstituents } from '../utils/marketMath';
import { cn } from '../utils/cn';
import { ChangeIndicator, FeedStatusLabel } from '../components/ui/StatusText';
import { FinancialAreaChart } from '../components/ui/FinancialAreaChart';
import { DonutBreakdown } from '../components/ui/DonutBreakdown';
import { BenchmarkComparisonChart } from '../components/ui/BenchmarkComparisonChart';
import { DataTable } from '../components/ui/DataTable';
import { EmptyStatePanel, UnavailableStatePanel } from '../components/ui/StateViews';
import { LearnTermButton } from '../components/learning/LearnTermButton';
import {
  AnalyticsToggleBar,
  BehavioralInsightsCard,
  DrawdownPatienceCard,
  MacroRegimeCard,
  SipSwpPanel,
  VerdictCard,
  type AnalyticsToggleState,
} from '../components/analytics/NorthManAnalyticsCards';
import { hasRealVariance, normalizeSeries, type TimeSeriesPoint } from '../lib/northmanEngine';
import { useMacroReferenceData } from '../hooks/useMacroReferenceData';

const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', 'ALL'];
const MOBILE_PAGE_SIZE = 10;

const columnHelper = legacyCreateColumnHelper<Constituent>();

export function IndexDetailPage({ forcedIndexId }: { forcedIndexId?: IndexId }) {
  const params = useParams<{ id: string }>();
  const rawId = (forcedIndexId ?? params.id ?? 'defense') as IndexId;
  const { indices, workspace } = useTerminalData();
  const indexData = indices[rawId];

  const [timeframe, setTimeframe] = useState<Timeframe>(
    workspace.settings.defaultTimeframe
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [showMethodologyModal, setShowMethodologyModal] = useState(false);
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);
  const [mobilePage, setMobilePage] = useState(0);
  const macro = useMacroReferenceData('2016-01-01');
  const [lens, setLens] = useState<AnalyticsToggleState>({
    realInflation: false,
    postTax: false,
    currencyUsd: false,
  });

  const numFmt = workspace.settings.numberFormat;
  const formatNum = (v: number) =>
    numFmt === 'indian' ? formatIndianNumber(v, 2) : formatInternationalNumber(v, 2);

  if (!indexData) {
    return (
      <UnavailableStatePanel
        title="Proprietary Index Not Found"
        message={`No NorthMan index matches '${rawId}'. Select Defense, Bank, or IT from the navigation menu.`}
      />
    );
  }

  const categories = useMemo(
    () => ['All', ...indexData.breakdown.map((b) => b.name)],
    [indexData.breakdown]
  );

  const filteredConstituents = useMemo(
    () => filterConstituents(indexData.constituents, searchQuery, activeCategory),
    [indexData.constituents, searchQuery, activeCategory]
  );

  const mobilePageCount = Math.max(
    1,
    Math.ceil(filteredConstituents.length / MOBILE_PAGE_SIZE)
  );
  const safeMobilePage = Math.min(mobilePage, mobilePageCount - 1);
  const mobileSlice = filteredConstituents.slice(
    safeMobilePage * MOBILE_PAGE_SIZE,
    (safeMobilePage + 1) * MOBILE_PAGE_SIZE
  );

  const { gainers, losers } = useMemo(
    () => computeTopMovers(indexData.constituents, 3),
    [indexData.constituents]
  );

  const primaryWatchlist = workspace.watchlists[0];
  const watchlistSymbols = new Set(primaryWatchlist?.symbols ?? []);

  const columns = useMemo<LegacyColumnDef<Constituent, unknown>[]>(
    () => [
      columnHelper.accessor('symbol', {
        header: 'Symbol',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex flex-col">
              <Link
                to={`/research?symbol=${encodeURIComponent(row.symbol)}`}
                className="font-mono text-xs font-semibold text-nm-text-primary hover:text-nm-green transition-colors"
              >
                {row.symbol}
              </Link>
              {row.isin && (
                <span className="font-mono text-[10px] text-nm-text-muted">{row.isin}</span>
              )}
            </div>
          );
        },
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.accessor('name', {
        header: 'Company',
        cell: (info) => (
          <div className="max-w-[240px] truncate font-medium text-nm-text-primary">
            {info.getValue()}
          </div>
        ),
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.accessor('category', {
        header: 'Classification',
        cell: (info) => (
          <span className="text-xs text-nm-text-secondary">{info.getValue()}</span>
        ),
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.accessor('price', {
        header: 'Price (₹)',
        meta: { align: 'right' },
        cell: (info) => formatINR(info.getValue(), 2, numFmt),
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.accessor('changePercent', {
        header: '1D Change',
        meta: { align: 'right' },
        cell: (info) => {
          const val = info.getValue();
          return (
            <span className={val >= 0 ? 'text-nm-green' : 'text-nm-red'}>
              {formatSignedPercent(val)}
            </span>
          );
        },
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.accessor('weight', {
        header: 'Weight',
        meta: { align: 'right' },
        cell: (info) => `${info.getValue().toFixed(2)}%`,
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.accessor('marketCapCr', {
        header: 'Market Cap',
        meta: { align: 'right' },
        cell: (info) => formatCrores(info.getValue(), numFmt),
      }) as LegacyColumnDef<Constituent, unknown>,
      columnHelper.display({
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        cell: (info) => {
          const row = info.row.original;
          const inWatchlist = watchlistSymbols.has(row.symbol);
          return (
            <div className="inline-flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!primaryWatchlist) return;
                  if (inWatchlist) {
                    workspace.removeSymbolFromWatchlist(primaryWatchlist.id, row.symbol);
                  } else {
                    workspace.addSymbolToWatchlist(primaryWatchlist.id, row.symbol);
                  }
                }}
                aria-label={
                  inWatchlist
                    ? `Remove ${row.symbol} from watchlist`
                    : `Add ${row.symbol} to watchlist`
                }
                title={inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                className={cn(
                  'inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] transition-colors cursor-pointer',
                  inWatchlist
                    ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {inWatchlist ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                <span>{inWatchlist ? 'Saved' : 'Watch'}</span>
              </button>
              <Link
                to={`/research?symbol=${encodeURIComponent(row.symbol)}`}
                aria-label={`Research ${row.name}`}
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-blue"
              >
                <FileSearch className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        },
      }) as LegacyColumnDef<Constituent, unknown>,
    ],
    [numFmt, primaryWatchlist, watchlistSymbols, workspace]
  );

  const chartSeries = indexData.historyByTimeframe[timeframe] ?? indexData.historyByTimeframe['1Y'];

  const { engineSeries, engineBenchSeries, engineCagrPct, engineVolPct, engineBenchVolPct } = useMemo(() => {
    const raw =
      (indexData.historyByTimeframe.ALL?.length ?? 0) >= 30
        ? indexData.historyByTimeframe.ALL
        : (indexData.historyByTimeframe['3Y']?.length ?? 0) >= 30
          ? indexData.historyByTimeframe['3Y']
          : indexData.historyByTimeframe['1Y'] ?? [];

    const s = normalizeSeries(raw.map((p) => ({ date: p.time.slice(0, 10), value: p.value })));
    const bRaw = normalizeSeries(
      raw
        .filter((p) => typeof p.benchmark === 'number' && p.benchmark > 0)
        .map((p) => ({ date: p.time.slice(0, 10), value: p.benchmark as number }))
    );
    const b = bRaw.length >= 2 && hasRealVariance(bRaw) ? bRaw : undefined;

    const calcVol = (arr: TimeSeriesPoint[]) => {
      if (arr.length < 20) return null;
      const rets: number[] = [];
      for (let i = 1; i < arr.length; i += 1) {
        rets.push((arr[i].value - arr[i - 1].value) / arr[i - 1].value);
      }
      const mean = rets.reduce((acc, r) => acc + r, 0) / rets.length;
      const variance = rets.reduce((acc, r) => acc + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1);
      return Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
    };

    let cagr: number | null = Number.isFinite(indexData.indexReturn1Y) ? indexData.indexReturn1Y : null;
    if (s.length >= 2) {
      const spanDays = (Date.parse(s[s.length - 1].date) - Date.parse(s[0].date)) / 86_400_000;
      if (spanDays >= 350 && s[0].value > 0 && s[s.length - 1].value > 0) {
        cagr = Number(((Math.pow(s[s.length - 1].value / s[0].value, 365.25 / spanDays) - 1) * 100).toFixed(2));
      }
    }

    return {
      engineSeries: s,
      engineBenchSeries: b,
      engineCagrPct: cagr,
      engineVolPct: calcVol(s),
      engineBenchVolPct: b ? calcVol(b) : null,
    };
  }, [indexData.historyByTimeframe, indexData.indexReturn1Y]);

  const sharedAnalyticsBlocks = (prefix: string) =>
    engineSeries.length >= 15 ? (
      <div className="space-y-4">
        <VerdictCard
          series={engineSeries}
          benchmarkSeries={engineBenchSeries}
          volatilityPct={engineVolPct}
          benchmarkVolatilityPct={engineBenchVolPct}
        />
        <AnalyticsToggleBar
          value={lens}
          onChange={setLens}
          cpiAvailable={macro.cpiAvailable}
          fxAvailable={macro.fxAvailable}
          assetType="equity"
          nominalCagrPct={engineCagrPct}
          cpiSeries={macro.cpiSeries}
          series={engineSeries}
          usdInrSeries={macro.usdInrSeries}
        />
        <DrawdownPatienceCard series={engineSeries} />
        <SipSwpPanel
          series={engineSeries}
          showSwp={false}
          idPrefix={`${prefix}-idx-${indexData.id}`}
        />
        <BehavioralInsightsCard series={engineSeries} />
        <MacroRegimeCard series={engineSeries} cpiSeries={macro.cpiSeries} />
      </div>
    ) : null;

  return (
    <>
      {/* ================= MOBILE INDEX DETAIL (< md) ================= */}
      <div className="md:hidden space-y-4 pb-24">
        {/* Compact Index Header */}
        <section className="space-y-2.5 border-b border-nm-border-subtle pb-4">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-nm-text-muted">
            <span className="uppercase tracking-[0.06em] font-semibold text-nm-text-secondary">
              NorthMan Index
            </span>
            <span aria-hidden="true">·</span>
            <FeedStatusLabel status={indexData.marketStatus} compact />
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatTimestampIST(indexData.lastUpdated)}
            </span>
          </div>

          <h1 className="text-lg font-semibold tracking-tight text-nm-text-primary uppercase">
            {indexData.name}
          </h1>
          <p className="text-xs leading-relaxed text-nm-text-secondary">{indexData.description}</p>
          <div className="rounded-md border border-nm-amber/30 bg-nm-amber/[0.06] px-2.5 py-1.5 text-[11px] text-nm-text-secondary">
            Reference snapshot awaiting approved constituent &amp; divisor workbook validation.
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowMethodologyModal(true)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary"
            >
              <BookOpen className="h-3.5 w-3.5 text-nm-blue" />
              <span>Methodology</span>
            </button>
            <Link
              to="/indices"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 text-xs font-medium text-nm-text-secondary"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Compare All</span>
            </Link>
          </div>
        </section>

        {/* Value + Scrollable Timeframes + Interactive Chart + Key Stats */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3.5">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {formatNum(indexData.value)}
              </span>
              <ChangeIndicator
                percent={indexData.changePercent}
                absText={formatSignedNumber(indexData.changeAbs, 2, numFmt)}
                size="sm"
              />
            </div>
            <div className="mt-1 text-xs text-nm-text-muted">{indexData.tagline}</div>
          </div>

          {/* Scrollable Timeframe Selector */}
          <div
            className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-1"
            role="tablist"
            aria-label="Chart timeframe"
          >
            {TIMEFRAMES.map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTimeframe(tf)}
                  className={cn(
                    'min-h-[38px] min-w-[44px] shrink-0 px-2.5 font-mono text-xs rounded transition-colors cursor-pointer whitespace-nowrap',
                    active
                      ? indexData.accentColor === 'green'
                        ? 'bg-nm-green/15 text-nm-green border border-nm-green/40'
                        : 'bg-nm-blue/15 text-nm-blue border border-nm-blue/40'
                      : 'text-nm-text-secondary border border-transparent'
                  )}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          <FinancialAreaChart
            data={chartSeries}
            timeframe={timeframe}
            accentColor={indexData.accentColor}
            height={230}
            numberFormat={numFmt}
            seriesLabel={indexData.shortName}
          />

          {/* Compact Key Statistics */}
          <div className="grid grid-cols-3 gap-x-2 gap-y-3 border-t border-nm-border-subtle pt-3">
            <div>
              <div className="text-[11px] text-nm-text-muted">High</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-nm-text-primary">
                {formatNum(indexData.intradayHigh)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Low</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-nm-text-primary">
                {formatNum(indexData.intradayLow)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Open</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-nm-text-primary">
                {formatNum(indexData.open)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Prev. Close</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-nm-text-primary">
                {formatNum(indexData.prevClose)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Mkt Cap</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-nm-text-primary">
                {formatCrores(indexData.totalMarketCapCr, numFmt)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-nm-text-muted">Stocks</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-nm-text-primary">
                {indexData.constituentCount}
              </div>
            </div>
          </div>
        </section>

        {/* Benchmark Comparison */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2">
            Performance vs Benchmark (1Y)
          </h2>
          <BenchmarkComparisonChart
            series={indexData.benchmarkSeries}
            indexLabel={`NorthMan ${indexData.shortName.replace(' Index', '')}`}
            indexReturn1Y={indexData.indexReturn1Y}
            benchmarkLabel={indexData.benchmarkName}
            benchmarkReturn1Y={indexData.benchmarkReturn1Y}
            alpha1Y={indexData.benchmarkAlpha1Y}
            accentColor={indexData.accentColor}
          />
        </section>

        {sharedAnalyticsBlocks('mob')}

        {/* Index Allocation */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
            <h2 className="text-sm font-semibold text-nm-text-primary">Index Allocation</h2>
            <span className="font-mono text-xs text-nm-text-muted">
              {indexData.constituentCount} Companies
            </span>
          </div>
          <DonutBreakdown
            slices={indexData.breakdown}
            centerValue={indexData.constituentCount}
            centerLabel="Constituents"
          />
        </section>

        {/* Index Intelligence Metrics */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2">
            Index Intelligence
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {indexData.intelligenceMetrics.map((m) => (
              <div key={m.label} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
                  <span>{m.label}</span>
                  <LearnTermButton term={m.label} />
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                  {m.value}
                </div>
                {m.subtext && (
                  <div
                    className={cn(
                      'mt-0.5 font-mono text-[11px]',
                      m.tone === 'positive'
                        ? 'text-nm-green'
                        : m.tone === 'negative'
                          ? 'text-nm-red'
                          : 'text-nm-text-secondary'
                    )}
                  >
                    {m.subtext}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Structured Mobile Constituents List */}
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Constituents ({filteredConstituents.length})
            </h2>
            <p className="text-xs text-nm-text-muted">
              Tap any company row for ISIN, market cap, watchlist, and research
            </p>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nm-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setMobilePage(0);
              }}
              placeholder="Search symbol, company, ISIN..."
              aria-label="Search constituents"
              className="h-11 w-full rounded-lg border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-base text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            role="tablist"
            aria-label="Mobile constituent category filter"
          >
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveCategory(cat);
                    setMobilePage(0);
                  }}
                  className={cn(
                    'min-h-[40px] shrink-0 rounded-md border px-3 text-xs font-medium whitespace-nowrap transition-colors',
                    active
                      ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary'
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {mobileSlice.length === 0 ? (
            <EmptyStatePanel
              title="No constituents match your filter"
              description="Clear the search input or switch back to All classifications."
            />
          ) : (
            <div className="space-y-2">
              {mobileSlice.map((row) => {
                const isExpanded = expandedSymbol === row.symbol;
                const inWatchlist = watchlistSymbols.has(row.symbol);
                const isPos = row.changePercent >= 0;
                return (
                  <div
                    key={row.symbol}
                    className="rounded-lg border border-nm-border-subtle bg-nm-bg-card overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSymbol((prev) => (prev === row.symbol ? null : row.symbol))
                      }
                      aria-expanded={isExpanded}
                      className="flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left active:bg-nm-bg-elevated"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-nm-text-primary">
                            {row.symbol}
                          </span>
                          <span className="font-mono text-[11px] text-nm-text-muted">
                            {row.weight.toFixed(2)}% wt
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-nm-text-secondary">{row.name}</div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-xs font-medium text-nm-text-primary">
                            {formatINR(row.price, 2, numFmt)}
                          </div>
                          <div
                            className={cn(
                              'text-[11px]',
                              isPos ? 'text-nm-green' : 'text-nm-red'
                            )}
                          >
                            {formatSignedPercent(row.changePercent)}
                          </div>
                        </div>
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 text-nm-text-muted transition-transform',
                            isExpanded && 'rotate-180 text-nm-text-primary'
                          )}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-nm-border-subtle bg-nm-bg-secondary px-3.5 py-3 space-y-3">
                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <div>
                            <div className="text-[11px] text-nm-text-muted">Classification</div>
                            <div className="mt-0.5 text-nm-text-primary">{row.category}</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-nm-text-muted">Market Cap</div>
                            <div className="mt-0.5 font-mono tabular-nums text-nm-text-primary">
                              {formatCrores(row.marketCapCr, numFmt)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-nm-text-muted">Trailing P/E</div>
                            <div className="mt-0.5 font-mono tabular-nums text-nm-text-primary">
                              {row.pe ? `${row.pe.toFixed(1)}x` : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-nm-text-muted">ISIN</div>
                            <div className="mt-0.5 font-mono text-[11px] text-nm-text-secondary">
                              {row.isin ?? '—'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (!primaryWatchlist) return;
                              if (inWatchlist) {
                                workspace.removeSymbolFromWatchlist(primaryWatchlist.id, row.symbol);
                              } else {
                                workspace.addSymbolToWatchlist(primaryWatchlist.id, row.symbol);
                              }
                            }}
                            className={cn(
                              'inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border text-xs font-medium',
                              inWatchlist
                                ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                                : 'border-nm-border bg-nm-bg-card text-nm-text-primary'
                            )}
                          >
                            {inWatchlist ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                            <span>{inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}</span>
                          </button>

                          <Link
                            to={`/research?symbol=${encodeURIComponent(row.symbol)}`}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card text-xs font-medium text-nm-blue"
                          >
                            <FileSearch className="h-3.5 w-3.5" />
                            <span>Research</span>
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {filteredConstituents.length > MOBILE_PAGE_SIZE && (
            <div className="flex items-center justify-between pt-1 text-xs text-nm-text-muted">
              <span className="font-mono tabular-nums">
                Page {safeMobilePage + 1} of {mobilePageCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeMobilePage === 0}
                  onClick={() => setMobilePage((p) => Math.max(0, p - 1))}
                  aria-label="Previous constituents page"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-nm-border bg-nm-bg-card text-nm-text-secondary disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safeMobilePage >= mobilePageCount - 1}
                  onClick={() => setMobilePage((p) => Math.min(mobilePageCount - 1, p + 1))}
                  aria-label="Next constituents page"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-nm-border bg-nm-bg-card text-nm-text-secondary disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Movers Summary on Mobile */}
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-nm-text-primary">
            {indexData.shortName} Session Movers
          </h2>
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-nm-green">
              Top Gainers
            </div>
            <div className="divide-y divide-nm-border-subtle">
              {gainers.map((g) => (
                <Link
                  key={g.symbol}
                  to={`/research?symbol=${encodeURIComponent(g.symbol)}`}
                  className="flex min-h-[48px] items-center justify-between py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-nm-text-primary">{g.symbol}</span>
                    <span className="ml-2 text-nm-text-muted truncate">{g.name}</span>
                  </div>
                  <span className="font-mono font-medium tabular-nums text-nm-green shrink-0 ml-2">
                    {formatSignedPercent(g.changePercent)}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="border-t border-nm-border-subtle pt-3 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-nm-red">
              Top Losers
            </div>
            {losers.length === 0 ? (
              <div className="py-2 text-xs text-nm-text-muted">
                No constituents closed negative in this snapshot.
              </div>
            ) : (
              <div className="divide-y divide-nm-border-subtle">
                {losers.map((l) => (
                  <Link
                    key={l.symbol}
                    to={`/research?symbol=${encodeURIComponent(l.symbol)}`}
                    className="flex min-h-[48px] items-center justify-between py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-nm-text-primary">{l.symbol}</span>
                      <span className="ml-2 text-nm-text-muted truncate">{l.name}</span>
                    </div>
                    <span className="font-mono font-medium tabular-nums text-nm-red shrink-0 ml-2">
                      {formatSignedPercent(l.changePercent)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ================= DESKTOP INDEX DETAIL (>= md, preserved) ================= */}
      <div className="hidden md:block space-y-6 pb-24">
        {/* A. Index Overview Header */}
        <section className="flex flex-col gap-4 border-b border-nm-border-subtle pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
              <span className="uppercase tracking-[0.06em] font-semibold text-nm-text-secondary">
                NorthMan Proprietary Index
              </span>
              <span aria-hidden="true">·</span>
              <FeedStatusLabel status={indexData.marketStatus} />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatTimestampIST(indexData.lastUpdated)}
              </span>
            </div>

            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-nm-text-primary uppercase">
              {indexData.name}
            </h1>
            <p className="mt-1 text-sm text-nm-text-secondary">{indexData.description}</p>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded border border-nm-amber/35 bg-nm-amber/10 px-2.5 py-1 text-[11px] text-nm-amber">
              Reference snapshot awaiting approved constituent &amp; divisor workbook validation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowMethodologyModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-blue transition-colors cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-nm-blue" />
              <span>Index Methodology</span>
            </button>
            <Link
              to="/indices"
              className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 py-1.5 text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary transition-colors"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Compare Indices</span>
            </Link>
          </div>
        </section>

        {/* B. Main Chart + Right Composition / Benchmark Rail */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
          {/* Main Chart Panel */}
          <div className="xl:col-span-8 rounded-md border border-nm-border-subtle bg-nm-bg-card p-5 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="font-mono text-3xl font-semibold tabular-nums text-nm-text-primary">
                    {formatNum(indexData.value)}
                  </span>
                  <ChangeIndicator
                    percent={indexData.changePercent}
                    absText={`${formatSignedNumber(indexData.changeAbs, 2, numFmt)} Today`}
                    size="md"
                  />
                </div>
                <div className="mt-1 text-xs text-nm-text-muted">{indexData.tagline}</div>
              </div>

              {/* Timeframe Selector */}
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-1"
                role="tablist"
                aria-label="Chart timeframe"
              >
                {TIMEFRAMES.map((tf) => {
                  const active = timeframe === tf;
                  return (
                    <button
                      key={tf}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTimeframe(tf)}
                      className={cn(
                        'px-2.5 py-1 font-mono text-xs rounded transition-colors cursor-pointer whitespace-nowrap',
                        active
                          ? indexData.accentColor === 'green'
                            ? 'bg-nm-green/15 text-nm-green border border-nm-green/40'
                            : 'bg-nm-blue/15 text-nm-blue border border-nm-blue/40'
                          : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                      )}
                    >
                      {tf}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* C. Key Index Statistics Strip */}
            <div className="grid grid-cols-2 gap-3 border-y border-nm-border-subtle py-3 sm:grid-cols-4 lg:grid-cols-6">
              <div>
                <div className="text-[11px] text-nm-text-muted">Intraday High</div>
                <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-nm-text-primary">
                  {formatNum(indexData.intradayHigh)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-nm-text-muted">Intraday Low</div>
                <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-nm-text-primary">
                  {formatNum(indexData.intradayLow)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-nm-text-muted">Today&apos;s Open</div>
                <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-nm-text-primary">
                  {formatNum(indexData.open)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-nm-text-muted">Prev. Close</div>
                <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-nm-text-primary">
                  {formatNum(indexData.prevClose)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-nm-text-muted">Market Cap</div>
                <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-nm-text-primary">
                  {formatCrores(indexData.totalMarketCapCr, numFmt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-nm-text-muted">Constituents</div>
                <div className="mt-0.5 font-mono text-sm font-medium tabular-nums text-nm-text-primary">
                  {indexData.constituentCount}
                </div>
              </div>
            </div>

            <FinancialAreaChart
              data={chartSeries}
              timeframe={timeframe}
              accentColor={indexData.accentColor}
              height={340}
              numberFormat={numFmt}
              seriesLabel={indexData.shortName}
            />
          </div>

          {/* Right Panel: Composition Breakdown & Benchmark Comparison */}
          <div className="xl:col-span-4 space-y-5">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
              <div className="mb-4 flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Index Composition
                </h2>
                <span className="font-mono text-xs text-nm-text-muted">
                  {indexData.constituentCount} Companies
                </span>
              </div>
              <DonutBreakdown
                slices={indexData.breakdown}
                centerValue={indexData.constituentCount}
                centerLabel="Constituents"
              />
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
              <div className="mb-3 border-b border-nm-border-subtle pb-2.5">
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Performance vs Benchmark (1Y)
                </h2>
              </div>
              <BenchmarkComparisonChart
                series={indexData.benchmarkSeries}
                indexLabel={`NorthMan ${indexData.shortName.replace(' Index', '')}`}
                indexReturn1Y={indexData.indexReturn1Y}
                benchmarkLabel={indexData.benchmarkName}
                benchmarkReturn1Y={indexData.benchmarkReturn1Y}
                alpha1Y={indexData.benchmarkAlpha1Y}
                accentColor={indexData.accentColor}
              />
            </div>
          </div>
        </section>

        {/* D. Index Intelligence */}
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
          <div className="mb-4 flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">Index Intelligence</h2>
            <span className="text-xs text-nm-text-muted">
              Methodology &amp; Fundamental Aggregates
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {indexData.intelligenceMetrics.map((m) => (
              <div key={m.label} className="space-y-0.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
                  <span>{m.label}</span>
                  <LearnTermButton term={m.label} />
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                  {m.value}
                </div>
                {m.subtext && (
                  <div
                    className={cn(
                      'font-mono text-[11px]',
                      m.tone === 'positive'
                        ? 'text-nm-green'
                        : m.tone === 'negative'
                          ? 'text-nm-red'
                          : 'text-nm-text-secondary'
                    )}
                  >
                    {m.subtext}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {sharedAnalyticsBlocks('desk')}

        {/* E. Index Market Pulse */}
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5">
          <div className="mb-4 flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <div>
              <h2 className="text-sm font-semibold text-nm-text-primary">
                {indexData.shortName} Movers
              </h2>
              <p className="text-xs text-nm-text-muted">
                Strongest positive and negative constituent sessions
              </p>
            </div>
            <FeedStatusLabel status={indexData.marketStatus} />
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <div className="mb-2 text-xs font-medium text-nm-green">Top Gainers</div>
              <div className="space-y-1.5">
                {gainers.map((g) => (
                  <Link
                    key={g.symbol}
                    to={`/research?symbol=${encodeURIComponent(g.symbol)}`}
                    className="flex items-center justify-between rounded border border-nm-border-subtle bg-nm-bg-secondary px-3.5 py-2.5 text-xs hover:border-nm-border transition-colors"
                  >
                    <div>
                      <span className="font-mono font-semibold text-nm-text-primary">{g.symbol}</span>
                      <span className="ml-2 text-nm-text-muted">{g.name}</span>
                    </div>
                    <span className="font-mono font-medium tabular-nums text-nm-green">
                      {formatSignedPercent(g.changePercent)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-nm-red">Top Losers</div>
              {losers.length === 0 ? (
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-3.5 py-5 text-center text-xs text-nm-text-muted">
                  No constituents closed negative in this snapshot.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {losers.map((l) => (
                    <Link
                      key={l.symbol}
                      to={`/research?symbol=${encodeURIComponent(l.symbol)}`}
                      className="flex items-center justify-between rounded border border-nm-border-subtle bg-nm-bg-secondary px-3.5 py-2.5 text-xs hover:border-nm-border transition-colors"
                    >
                      <div>
                        <span className="font-mono font-semibold text-nm-text-primary">{l.symbol}</span>
                        <span className="ml-2 text-nm-text-muted">{l.name}</span>
                      </div>
                      <span className="font-mono font-medium tabular-nums text-nm-red">
                        {formatSignedPercent(l.changePercent)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* F. Constituents Table */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-nm-text-primary">
                Constituents in {indexData.name}
              </h2>
              <p className="text-xs text-nm-text-muted">
                Showing {filteredConstituents.length} tracked equities ({indexData.constituentCount} total index constituents)
              </p>
            </div>
          </div>

          <DataTable
            data={filteredConstituents}
            columns={columns}
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search symbol, company, ISIN..."
            categories={categories}
            activeCategory={activeCategory}
            onCategoryChange={setActiveCategory}
            pageSize={10}
            compact={workspace.settings.compactTables}
            emptyTitle="No constituents match your filter"
            emptyDescription="Clear the search input or switch back to All classifications."
          />
        </section>

        {/* G. Inline Methodology Section */}
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Methodology &amp; Construction Rules
            </h2>
            <span className="font-mono text-xs text-nm-text-muted">
              Base Value {indexData.methodology.baseValue.toLocaleString('en-IN')} · {indexData.methodology.baseDate}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-3 text-xs leading-relaxed text-nm-text-secondary">
              <div>
                <h3 className="font-semibold text-nm-text-primary mb-1">Eligibility Criteria</h3>
                <ul className="list-disc pl-4 space-y-1">
                  {indexData.methodology.eligibility.map((rule, idx) => (
                    <li key={idx}>{rule}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-nm-text-primary mb-1">Index Construction</h3>
                <p>{indexData.methodology.construction}</p>
              </div>
            </div>
            <div className="space-y-3 text-xs leading-relaxed text-nm-text-secondary">
              <div>
                <h3 className="font-semibold text-nm-text-primary mb-1">Weighting Methodology</h3>
                <p>{indexData.methodology.weighting}</p>
              </div>
              <div>
                <h3 className="font-semibold text-nm-text-primary mb-1">Rebalancing Rules</h3>
                <p>{indexData.methodology.rebalancing}</p>
              </div>
              <div>
                <h3 className="font-semibold text-nm-text-primary mb-1">Calculation Formula</h3>
                <p>{indexData.methodology.calculation}</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Methodology Modal (Mobile & Desktop) */}
      {showMethodologyModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 dark:bg-slate-950/80 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${indexData.name} Methodology`}
          onClick={() => setShowMethodologyModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-t-2xl sm:rounded-lg border border-nm-border bg-nm-bg-card p-5 sm:p-6 space-y-4 pb-safe shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-nm-border-subtle pb-3">
              <div>
                <h3 className="text-base font-semibold text-nm-text-primary">
                  {indexData.name} — Methodology Brief
                </h3>
                <p className="text-xs text-nm-text-muted">
                  {indexData.weightingMethod} · Base {indexData.methodology.baseValue} ({indexData.methodology.baseDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMethodologyModal(false)}
                className="inline-flex min-h-[40px] items-center rounded border border-nm-border px-3 py-1 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-3 text-xs leading-relaxed text-nm-text-secondary">
              <div>
                <strong className="text-nm-text-primary block mb-1">Eligibility</strong>
                <ul className="list-disc pl-4 space-y-1">
                  {indexData.methodology.eligibility.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong className="text-nm-text-primary block mb-1">Construction &amp; Weighting</strong>
                <p>{indexData.methodology.construction} {indexData.methodology.weighting}</p>
              </div>
              <div>
                <strong className="text-nm-text-primary block mb-1">Rebalancing &amp; Calculation</strong>
                <p>{indexData.methodology.rebalancing} {indexData.methodology.calculation}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
