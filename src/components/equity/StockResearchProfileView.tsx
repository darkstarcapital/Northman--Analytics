import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ExternalLink,
  Globe,
  MapPin,
  Plus,
} from 'lucide-react';
import {
  fetchGlobalIndexDetail,
  fetchStockChart,
  fetchStockResearchProfile,
} from '../../hooks/useEquityData';
import { useTerminalData } from '../../hooks/useTerminalData';
import {
  isQuoteNewerOrEqual,
  mapFreshnessToFeedStatus,
} from '../../lib/liveQuotePipeline';
import { useMacroReferenceData } from '../../hooks/useMacroReferenceData';
import type { StockChartPoint, StockResearchProfile } from '../../types/equity';
import {
  AnalyticsToggleBar,
  BehavioralInsightsCard,
  DrawdownPatienceCard,
  MacroRegimeCard,
  SipSwpPanel,
  VerdictCard,
  type AnalyticsToggleState,
} from '../analytics/NorthManAnalyticsCards';
import {
  CatalystStrip,
  MacroSensitivityCard,
  QuarterlySignalChips,
  ReverseValuationCard,
  VisualPeerBattleCard,
  WhoOwnsItCard,
} from './EquityIntelligenceCards';
import { SupplyChainExplorer } from './SupplyChainExplorer';
import { getSupplyChainForSymbol } from '../../data/supplyChain';
import { hasRealVariance, normalizeSeries, type TimeSeriesPoint } from '../../lib/northmanEngine';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedNumber,
  formatTimestampIST,
} from '../../utils/formatters';
import { ChangeIndicator, FeedStatusLabel } from '../ui/StatusText';
import { StockPriceChart } from './StockPriceChart';
import { FinancialStatementsPanel } from './FinancialStatementsPanel';
import { RatiosDashboard } from './RatiosDashboard';
import { PeersTablePanel, ValuationPanel } from './ValuationPeersPanel';
import { ShareholdingPanel } from './ShareholdingPanel';
import { CorporateActionsPanel, OperatingAndRiskRayPanel } from './CorporateActionsAndOpsPanel';
import { StockInstitutionalActivityPanel } from '../sharklens/StockInstitutionalActivityPanel';
import { AskNorthManAiButton } from '../ai/AskNorthManAiButton';
import { LearnTermButton } from '../learning/LearnTermButton';
import { normalizeSsrPath, useSsrData } from '../../context/SsrDataContext';
import { useNmReducedMotion } from '../../motion';
import { cn } from '../../utils/cn';

const EASE = [0.22, 1, 0.36, 1] as const;

type ProfileTab = 'overview' | 'value-chain' | 'valuation' | 'risk';

const PROFILE_TABS: { id: ProfileTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'value-chain', label: 'Value Chain' },
  { id: 'valuation', label: 'Valuation & Peers' },
  { id: 'risk', label: 'Risk & Macro' },
];

export function StockResearchProfileView({
  symbolOrIsin,
  showBackBar = true,
}: {
  symbolOrIsin: string;
  showBackBar?: boolean;
}) {
  const reducedMotion = useNmReducedMotion();
  const ssrData = useSsrData();
  const expectedPath = normalizeSsrPath(`/stocks/${encodeURIComponent(symbolOrIsin)}`);
  const expectedRawPath = normalizeSsrPath(`/stocks/${symbolOrIsin}`);
  const matchesSsrRoute =
    ssrData !== null &&
    (normalizeSsrPath(ssrData.path).toLowerCase() === expectedPath.toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() === expectedRawPath.toLowerCase());
  const ssrProfile = matchesSsrRoute ? (ssrData.stockProfile ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace, getLiveQuote, marketOpenIndia } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const [profile, setProfile] = useState<StockResearchProfile | null>(ssrProfile);
  const [loading, setLoading] = useState(!ssrProfile && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Security '${symbolOrIsin}' could not be loaded from NSE/BSE equity master.` : null
  );
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [chartPoints5Y, setChartPoints5Y] = useState<StockChartPoint[]>([]);
  const [sp500Series, setSp500Series] = useState<TimeSeriesPoint[]>([]);
  const [benchmarkName, setBenchmarkName] = useState<string>('NIFTY 50');

  // Progressive disclosure toggles (simple first, depth on tap)
  const [showOverviewDetails, setShowOverviewDetails] = useState(false);
  const [overviewDetailView, setOverviewDetailView] = useState<'financials' | 'ratios' | 'actions' | 'business'>('financials');
  const [showValDetails, setShowValDetails] = useState(false);
  const [valDetailView, setValDetailView] = useState<'multiples' | 'holders' | 'institutional' | 'peers'>('peers');

  const macro = useMacroReferenceData('2016-01-01');
  const [lens, setLens] = useState<AnalyticsToggleState>({
    realInflation: false,
    postTax: false,
    currencyUsd: false,
  });

  useEffect(() => {
    if (!symbolOrIsin) return;
    if (ssrNotFound) return;
    const controller = new AbortController();
    if (!ssrProfile || ssrProfile.security.primarySymbol.toUpperCase() !== symbolOrIsin.toUpperCase()) {
      setLoading(true);
    }
    setError(null);
    setActiveTab('overview');
    setChartPoints5Y([]);
    fetchStockResearchProfile(symbolOrIsin, controller.signal)
      .then((res) => {
        setProfile(res);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setError(`Security '${symbolOrIsin}' could not be loaded from NSE/BSE equity master.`);
      })
      .finally(() => {
        setLoading(false);
      });
    fetchStockChart(symbolOrIsin, '5Y', controller.signal)
      .then((res) => {
        setChartPoints5Y(res.points ?? []);
        if (res.benchmarkName) setBenchmarkName(res.benchmarkName);
      })
      .catch(() => {
        // Non-fatal: quantitative cards cleanly hide if chart feed is unavailable
      });
    fetchGlobalIndexDetail('sp500', '5Y', controller.signal)
      .then((res) => {
        const norm = normalizeSeries(
          (res.points ?? []).map((p) => ({ date: p.time.slice(0, 10), value: p.close }))
        );
        if (norm.length >= 25) setSp500Series(norm);
      })
      .catch(() => {
        // Non-fatal: S&P 500 macro driver omits cleanly when unavailable
      });
    return () => controller.abort();
  }, [symbolOrIsin, ssrNotFound]);

  const { stockSeries, stockBenchSeries, stockCagrPct, stockVolPct, benchVolPct } = useMemo(() => {
    const stock = normalizeSeries(
      chartPoints5Y.map((p) => ({ date: p.time.slice(0, 10), value: p.close }))
    );
    const benchRaw: TimeSeriesPoint[] = normalizeSeries(
      chartPoints5Y
        .filter((p) => typeof p.benchmarkClose === 'number' && p.benchmarkClose > 0)
        .map((p) => ({ date: p.time.slice(0, 10), value: p.benchmarkClose as number }))
    );
    const bench = benchRaw.length >= 2 && hasRealVariance(benchRaw) ? benchRaw : undefined;

    const calcAnnVol = (s: TimeSeriesPoint[]) => {
      if (s.length < 20) return null;
      const rets: number[] = [];
      for (let i = 1; i < s.length; i += 1) {
        rets.push((s[i].value - s[i - 1].value) / s[i - 1].value);
      }
      const mean = rets.reduce((acc, r) => acc + r, 0) / rets.length;
      const variance = rets.reduce((acc, r) => acc + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1);
      return Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
    };

    let cagr: number | null = null;
    if (stock.length >= 2) {
      const first = stock[0];
      const last = stock[stock.length - 1];
      const spanDays = (Date.parse(last.date) - Date.parse(first.date)) / 86_400_000;
      if (spanDays >= 350 && first.value > 0 && last.value > 0) {
        cagr = Number(((Math.pow(last.value / first.value, 365.25 / spanDays) - 1) * 100).toFixed(2));
      }
    }

    return {
      stockSeries: stock,
      stockBenchSeries: bench,
      stockCagrPct: cagr,
      stockVolPct: calcAnnVol(stock),
      benchVolPct: bench ? calcAnnVol(bench) : null,
    };
  }, [chartPoints5Y]);

  const fmtNum = (val: number | null, d = 2) => {
    if (val === null || !Number.isFinite(val)) return '—';
    return numFmt === 'indian' ? formatIndianNumber(val, d) : formatInternationalNumber(val, d);
  };

  if (loading && !profile) {
    return (
      <div className="space-y-4 pb-24">
        <div className="h-36 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-10 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-80 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Security Not Found</div>
        <p className="text-xs text-nm-text-secondary">
          {error ?? 'No active NSE or BSE ordinary equity matched that symbol or ISIN.'}
        </p>
        <Link to="/markets?tab=stocks" className="inline-flex items-center gap-1.5 text-xs text-nm-blue hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Browse All Indian Equities</span>
        </Link>
      </div>
    );
  }

  const {
    security: baseSecurity,
    companyProfile,
    marketMetrics: baseMarketMetrics,
    statements,
    ratios,
    valuation,
    shareholding,
    peers,
    corporateActions,
    operatingMetrics,
    riskRay,
  } = profile;

  const liveTick = getLiveQuote({
    isin: baseSecurity.isin,
    symbol: baseSecurity.nseSymbol ?? baseSecurity.primarySymbol,
  });
  const applyLiveTick = isQuoteNewerOrEqual(baseMarketMetrics.lastUpdated, liveTick);
  const security = applyLiveTick && liveTick
    ? {
        ...baseSecurity,
        price: liveTick.price,
        previousClose: liveTick.previousClose ?? baseSecurity.previousClose,
        changeAbs: liveTick.changeAbs ?? baseSecurity.changeAbs,
        changePercent: liveTick.changePercent ?? baseSecurity.changePercent,
        quoteUpdatedAt: liveTick.sourceTimestamp ?? baseSecurity.quoteUpdatedAt,
        quoteStatus: mapFreshnessToFeedStatus(liveTick.freshness, marketOpenIndia),
      }
    : baseSecurity;
  const marketMetrics = applyLiveTick && liveTick
    ? {
        ...baseMarketMetrics,
        price: liveTick.price,
        previousClose: liveTick.previousClose ?? baseMarketMetrics.previousClose,
        changeAbs: liveTick.changeAbs ?? baseMarketMetrics.changeAbs,
        changePercent: liveTick.changePercent ?? baseMarketMetrics.changePercent,
        lastUpdated: liveTick.sourceTimestamp ?? baseMarketMetrics.lastUpdated,
        feedStatus: mapFreshnessToFeedStatus(liveTick.freshness, marketOpenIndia),
      }
    : baseMarketMetrics;

  const primaryWatchlist = workspace.watchlists[0];
  const isWatched = primaryWatchlist?.symbols.includes(security.primarySymbol) ?? false;

  const roeVal = ratios.groups[0]?.items.find((i) => i.key === 'roe')?.formatted ?? 'Unavailable';
  const peVal = ratios.groups[1]?.items.find((i) => i.key === 'pe')?.formatted ?? 'Unavailable';
  const pbVal = ratios.groups[1]?.items.find((i) => i.key === 'pb')?.formatted ?? 'Unavailable';
  const divVal = ratios.groups[1]?.items.find((i) => i.key === 'dividendYield')?.formatted ?? 'Unavailable';
  const numericPe = valuation.currentMultiples.find((m) => m.key === 'pe')?.value ?? security.pe ?? null;

  const supplyChainMeta = getSupplyChainForSymbol(security.primarySymbol);

  return (
    <div className="space-y-4 pb-24">
      {/* Compact Header Identification & Live Quote Strip */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5">
        {showBackBar && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <Link to="/markets?tab=stocks" className="inline-flex items-center gap-1 text-nm-blue hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Indian Equities</span>
            </Link>
            <span aria-hidden="true">/</span>
            <span>{security.macroSector}</span>
            <span aria-hidden="true">/</span>
            <Link
              to={`/markets/industries/${encodeURIComponent(security.industrySlug)}`}
              className="text-nm-text-secondary hover:text-nm-green"
            >
              {security.industry}
            </Link>
          </div>
        )}

        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-400">
              <span className="font-semibold text-nm-green">{security.primarySymbol}</span>
              <span aria-hidden="true">·</span>
              <span>{security.exchanges}</span>
              <span aria-hidden="true">·</span>
              <span className={security.marketSegment === 'SME' ? 'text-nm-amber' : 'text-slate-400'}>
                {security.marketSegment}
              </span>
              {security.northmanIndexId && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    to={`/index/${security.northmanIndexId}`}
                    className="text-nm-blue hover:underline"
                  >
                    NorthMan {security.northmanIndexId.toUpperCase()}
                  </Link>
                </>
              )}
            </div>

            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              {security.name}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <FeedStatusLabel
                status={marketMetrics.feedStatus === 'unavailable' ? 'unavailable' : marketMetrics.feedStatus}
                compact
              />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatTimestampIST(marketMetrics.lastUpdated)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">ISIN {security.isin}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            <div className="lg:text-right">
              <div className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {marketMetrics.price !== null
                  ? formatINR(marketMetrics.price, 2, numFmt)
                  : 'Price Unavailable'}
              </div>
              {marketMetrics.changePercent !== null ? (
                <ChangeIndicator
                  percent={marketMetrics.changePercent}
                  absText={
                    marketMetrics.changeAbs !== null
                      ? formatSignedNumber(marketMetrics.changeAbs, 2, numFmt)
                      : undefined
                  }
                  size="sm"
                />
              ) : (
                <span className="text-xs text-slate-400">No intraday change feed</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!primaryWatchlist) return;
                  if (isWatched) {
                    workspace.removeSymbolFromWatchlist(primaryWatchlist.id, security.primarySymbol);
                  } else {
                    workspace.addSymbolToWatchlist(primaryWatchlist.id, security.primarySymbol);
                  }
                }}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 min-h-[40px] md:min-h-0 md:py-2 text-xs font-medium cursor-pointer whitespace-nowrap transition-transform active:scale-[0.98]',
                  isWatched
                    ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-primary hover:border-nm-green'
                )}
              >
                {isWatched ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{isWatched ? 'Watching' : 'Watchlist'}</span>
              </button>
              <AskNorthManAiButton
                context={{
                  sourcePage: 'Indian Equity Research',
                  assetClass: 'equity',
                  market: 'india',
                  symbolOrId: security.primarySymbol,
                  label: security.name,
                  suggestedPrompt: `Investigate ${security.primarySymbol} (${security.name}): live quote, valuation, value chain risks, technical trend, and Shark Lens flows.`,
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Compact Segmented Tab Bar */}
      <nav
        aria-label="Stock research tabs"
        className="sticky top-[56px] z-20 -mx-1 px-1 py-2 bg-[#0A0A0A]/90 backdrop-blur-md border-b border-nm-border-subtle"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {PROFILE_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'relative rounded-md border px-3.5 min-h-[38px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]',
                  active
                    ? 'border-nm-green/40 text-nm-green'
                    : 'border-nm-border-subtle bg-nm-bg-card text-slate-400 hover:text-nm-text-primary'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="stock-detail-active-tab"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.26, ease: EASE }}
                    className="absolute inset-0 rounded-[5px] bg-nm-green/10"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ================= TAB 1: OVERVIEW ================= */}
      {activeTab === 'overview' && (
        <motion.div
          key="tab-overview"
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE }}
          className="space-y-4"
        >
          {/* Event & Catalyst Strip (auto-hides if empty) */}
          <CatalystStrip
            corporateActions={corporateActions}
            northmanIndexId={security.northmanIndexId}
          />

          {/* Price Chart */}
          <StockPriceChart symbol={security.primarySymbol} numberFormat={numFmt} />

          {/* 3-Bullet Plain-English Verdict */}
          {stockSeries.length >= 10 && (
            <VerdictCard
              series={stockSeries}
              benchmarkSeries={stockBenchSeries}
              volatilityPct={stockVolPct}
              benchmarkVolatilityPct={benchVolPct}
            />
          )}

          {/* Compact Analytics Return Lens Toggle Pills */}
          <AnalyticsToggleBar
            value={lens}
            onChange={setLens}
            cpiAvailable={macro.cpiAvailable}
            fxAvailable={macro.fxAvailable}
            assetType="equity"
            nominalCagrPct={stockCagrPct}
            cpiSeries={macro.cpiSeries}
            series={stockSeries}
            usdInrSeries={macro.usdInrSeries}
          />

          {/* Quick Stats (3x2 crisp grid) */}
          <section
            aria-label="Key stock statistics"
            className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 font-mono tabular-nums"
          >
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="inline-flex items-center gap-1 font-sans text-[11px] text-slate-400">
                <span>Market Cap</span>
                <LearnTermButton term="Market Capitalization" />
              </div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {marketMetrics.marketCapCr !== null
                  ? formatCrores(marketMetrics.marketCapCr, numFmt)
                  : 'Unavailable'}
              </div>
              <div className="text-[10px] text-slate-400">{security.marketCapCategory}</div>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="inline-flex items-center gap-1 font-sans text-[11px] text-slate-400">
                <span>P/E · P/B</span>
                <LearnTermButton term="P/E" />
              </div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {peVal} · {pbVal}
              </div>
              <div className="text-[10px] text-slate-400">Div Yield {divVal}</div>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="inline-flex items-center gap-1 font-sans text-[11px] text-slate-400">
                <span>Return on Equity</span>
                <LearnTermButton term="ROE" />
              </div>
              <div className="mt-1 text-sm font-semibold text-nm-green">{roeVal}</div>
              <div className="text-[10px] text-slate-400">
                EPS ₹{fmtNum(marketMetrics.epsTtm)}
              </div>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="font-sans text-[11px] text-slate-400">Enterprise Value</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {companyProfile.isBankOrFinancial
                  ? 'N/A (Bank/Fin)'
                  : marketMetrics.enterpriseValueCr !== null
                    ? formatCrores(marketMetrics.enterpriseValueCr, numFmt)
                    : 'Unavailable'}
              </div>
              <div className="text-[10px] text-slate-400">Beta {fmtNum(marketMetrics.beta)}</div>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="font-sans text-[11px] text-slate-400">Day Range</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {marketMetrics.dayLow !== null && marketMetrics.dayHigh !== null
                  ? `${fmtNum(marketMetrics.dayLow, 0)} – ${fmtNum(marketMetrics.dayHigh, 0)}`
                  : 'Unavailable'}
              </div>
              <div className="text-[10px] text-slate-400">
                Prev {fmtNum(marketMetrics.previousClose)}
              </div>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="font-sans text-[11px] text-slate-400">52W Range</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {marketMetrics.week52Low !== null && marketMetrics.week52High !== null
                  ? `${fmtNum(marketMetrics.week52Low, 0)} – ${fmtNum(marketMetrics.week52High, 0)}`
                  : 'Unavailable'}
              </div>
              <div className="text-[10px] text-slate-400">
                Vol {marketMetrics.volume !== null ? fmtNum(marketMetrics.volume, 0) : '—'}
              </div>
            </div>
          </section>

          {/* Progressive Disclosure: Deep Statements, Ratios, Actions, Business Profile */}
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOverviewDetails((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-medium text-nm-text-primary hover:bg-nm-bg-secondary/60 cursor-pointer"
            >
              <span>Deep Dive: Financials, Ratios, Corporate Actions &amp; Profile</span>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <span>{showOverviewDetails ? 'Hide' : 'Details'}</span>
                <ChevronDown className={cn('h-4 w-4 transition-transform', showOverviewDetails && 'rotate-180')} />
              </span>
            </button>

            {showOverviewDetails && (
              <div className="border-t border-nm-border-subtle p-4 space-y-4">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      ['financials', 'Financial Statements'],
                      ['ratios', 'Ratios'],
                      ['actions', 'Dividends & Actions'],
                      ['business', 'Business & RiskRay'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setOverviewDetailView(id)}
                      className={cn(
                        'rounded border px-3 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer',
                        overviewDetailView === id
                          ? 'border-nm-green/45 bg-nm-green/10 text-nm-green'
                          : 'border-nm-border-subtle bg-nm-bg-secondary text-slate-400 hover:text-nm-text-primary'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {overviewDetailView === 'financials' && (
                  <FinancialStatementsPanel statements={statements} numberFormat={numFmt} />
                )}
                {overviewDetailView === 'ratios' && <RatiosDashboard ratios={ratios} />}
                {overviewDetailView === 'actions' && (
                  <CorporateActionsPanel corporateActions={corporateActions} />
                )}
                {overviewDetailView === 'business' && (
                  <div className="space-y-4">
                    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                          <Building2 className="h-4 w-4 text-nm-blue" />
                          <span>Business Overview</span>
                        </div>
                        <span className="text-[10.5px] font-mono text-slate-400">
                          {companyProfile.quality.source}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300">
                        {companyProfile.description ??
                          `${security.name} operates in the ${security.industry} industry under NSE/BSE Indian equity classification.`}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                        <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
                          <div className="text-[10.5px] text-slate-400 flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            <span>Headquarters</span>
                          </div>
                          <div className="mt-0.5 text-nm-text-primary font-medium">
                            {companyProfile.headquarters ?? 'Unavailable'}
                          </div>
                        </div>
                        <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
                          <div className="text-[10.5px] text-slate-400 flex items-center gap-1">
                            <Globe className="h-3 w-3" />
                            <span>Website</span>
                          </div>
                          <div className="mt-0.5 truncate">
                            {companyProfile.website ? (
                              <a
                                href={companyProfile.website}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                              >
                                <span className="truncate">{companyProfile.website.replace(/^https?:\/\//, '')}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-slate-400">Unavailable</span>
                            )}
                          </div>
                        </div>
                        <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
                          <div className="text-[10.5px] text-slate-400">Employees</div>
                          <div className="mt-0.5 font-mono text-nm-text-primary font-medium">
                            {companyProfile.fullTimeEmployees !== null
                              ? companyProfile.fullTimeEmployees.toLocaleString('en-IN')
                              : 'Unavailable'}
                          </div>
                        </div>
                        <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
                          <div className="text-[10.5px] text-slate-400">Listing</div>
                          <div className="mt-0.5 font-mono text-nm-text-primary font-medium">
                            {companyProfile.incorporationOrListing ?? `${security.exchanges} (${security.marketSegment})`}
                          </div>
                        </div>
                      </div>
                    </div>
                    <OperatingAndRiskRayPanel
                      operatingMetrics={operatingMetrics}
                      riskRay={riskRay}
                      companyName={security.name}
                    />
                  </div>
                )}
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* ================= TAB 2: VALUE CHAIN ================= */}
      {activeTab === 'value-chain' && (
        <motion.div
          key="tab-value-chain"
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE }}
        >
          <SupplyChainExplorer
            symbol={security.primarySymbol}
            companyName={security.name}
            sector={security.sector}
            industry={security.industry}
            macroSector={security.macroSector}
            basicIndustry={security.basicIndustry}
            country="India"
            fallbackPriceLabel={
              marketMetrics.price !== null ? formatINR(marketMetrics.price, 2, numFmt) : null
            }
          />
        </motion.div>
      )}

      {/* ================= TAB 3: VALUATION & PEERS ================= */}
      {activeTab === 'valuation' && (
        <motion.div
          key="tab-valuation"
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE }}
          className="space-y-4"
        >
          <ReverseValuationCard
            price={marketMetrics.price}
            currentPe={numericPe}
            currencySymbol="₹"
          />

          <QuarterlySignalChips signals={supplyChainMeta?.signals} />

          <WhoOwnsItCard shareholding={shareholding} />

          <VisualPeerBattleCard currentSymbol={security.primarySymbol} peers={peers.rows} />

          {/* Progressive Disclosure: Full Valuation, Shareholding, Institutional Activity & Peer Table */}
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowValDetails((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-medium text-nm-text-primary hover:bg-nm-bg-secondary/60 cursor-pointer"
            >
              <span>Deep Dive: Full Peer Table, Multiples &amp; Institutional Activity</span>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <span>{showValDetails ? 'Hide' : 'Details'}</span>
                <ChevronDown className={cn('h-4 w-4 transition-transform', showValDetails && 'rotate-180')} />
              </span>
            </button>

            {showValDetails && (
              <div className="border-t border-nm-border-subtle p-4 space-y-4">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      ['peers', 'Peer Table'],
                      ['multiples', 'Valuation Multiples'],
                      ['holders', 'Full Shareholding'],
                      ['institutional', 'Institutional Activity'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setValDetailView(id)}
                      className={cn(
                        'rounded border px-3 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer',
                        valDetailView === id
                          ? 'border-nm-green/45 bg-nm-green/10 text-nm-green'
                          : 'border-nm-border-subtle bg-nm-bg-secondary text-slate-400 hover:text-nm-text-primary'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {valDetailView === 'peers' && (
                  <PeersTablePanel
                    peers={peers}
                    industrySlug={security.industrySlug}
                    numberFormat={numFmt}
                  />
                )}
                {valDetailView === 'multiples' && (
                  <ValuationPanel valuation={valuation} industrySlug={security.industrySlug} />
                )}
                {valDetailView === 'holders' && <ShareholdingPanel shareholding={shareholding} />}
                {valDetailView === 'institutional' && (
                  <StockInstitutionalActivityPanel market="india" symbol={security.primarySymbol} />
                )}
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* ================= TAB 4: RISK & MACRO ================= */}
      {activeTab === 'risk' && (
        <motion.div
          key="tab-risk"
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE }}
          className="space-y-4"
        >
          {stockSeries.length < 15 ? (
            <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-center space-y-1.5">
              <h2 className="text-sm font-semibold text-nm-text-primary">Risk &amp; Macro — Coverage expanding</h2>
              <p className="text-xs text-slate-400">
                Sufficient daily historical price data is not yet available to compute drawdowns, macro sensitivity, or SIP simulations for {security.primarySymbol}.
              </p>
            </section>
          ) : (
            <>
              <DrawdownPatienceCard series={stockSeries} />

              <MacroSensitivityCard
                stockSeries={stockSeries}
                benchmarkSeries={stockBenchSeries}
                usdInrSeries={macro.usdInrSeries}
                sp500Series={sp500Series}
                benchmarkLabel={benchmarkName}
              />

              <MacroRegimeCard series={stockSeries} cpiSeries={macro.cpiSeries} />

              <SipSwpPanel
                series={stockSeries}
                showSwp={false}
                idPrefix={`stk-${security.primarySymbol}`}
              />

              <BehavioralInsightsCard series={stockSeries} />
            </>
          )}
        </motion.div>
      )}
    </div>
  );
}
