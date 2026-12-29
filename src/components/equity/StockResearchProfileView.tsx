import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Building2, Check, ExternalLink, Globe, MapPin, Plus } from 'lucide-react';
import { fetchStockChart, fetchStockResearchProfile } from '../../hooks/useEquityData';
import { useTerminalData } from '../../hooks/useTerminalData';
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
import { cn } from '../../utils/cn';

type ProfileTab =
  | 'overview'
  | 'financials'
  | 'ratios'
  | 'valuation'
  | 'shareholding'
  | 'institutional'
  | 'peers'
  | 'actions';

const PROFILE_TABS: { id: ProfileTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'financials', label: 'Financials' },
  { id: 'ratios', label: 'Ratios' },
  { id: 'valuation', label: 'Valuation' },
  { id: 'shareholding', label: 'Shareholding' },
  { id: 'institutional', label: 'Institutional Activity' },
  { id: 'peers', label: 'Peers' },
  { id: 'actions', label: 'Corporate Actions' },
];

export function StockResearchProfileView({
  symbolOrIsin,
  showBackBar = true,
}: {
  symbolOrIsin: string;
  showBackBar?: boolean;
}) {
  const ssrData = useSsrData();
  const expectedPath = normalizeSsrPath(`/stocks/${encodeURIComponent(symbolOrIsin)}`);
  const expectedRawPath = normalizeSsrPath(`/stocks/${symbolOrIsin}`);
  const matchesSsrRoute =
    ssrData !== null &&
    (normalizeSsrPath(ssrData.path).toLowerCase() === expectedPath.toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() === expectedRawPath.toLowerCase());
  const ssrProfile = matchesSsrRoute ? (ssrData.stockProfile ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const [profile, setProfile] = useState<StockResearchProfile | null>(ssrProfile);
  const [loading, setLoading] = useState(!ssrProfile && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Security '${symbolOrIsin}' could not be loaded from NSE/BSE equity master.` : null
  );
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [chartPoints5Y, setChartPoints5Y] = useState<StockChartPoint[]>([]);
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
      })
      .catch(() => {
        // Non-fatal: quantitative cards simply hide if chart feed is unavailable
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
      const spanDays =
        (Date.parse(last.date) - Date.parse(first.date)) / 86_400_000;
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
      <div className="space-y-4">
        <div className="h-36 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-96 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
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

  const { security, companyProfile, marketMetrics, statements, ratios, valuation, shareholding, peers, corporateActions, operatingMetrics, riskRay } =
    profile;

  const primaryWatchlist = workspace.watchlists[0];
  const isWatched = primaryWatchlist?.symbols.includes(security.primarySymbol) ?? false;

  const roeVal = ratios.groups[0]?.items.find((i) => i.key === 'roe')?.formatted ?? 'Unavailable';
  const peVal = ratios.groups[1]?.items.find((i) => i.key === 'pe')?.formatted ?? 'Unavailable';
  const pbVal = ratios.groups[1]?.items.find((i) => i.key === 'pb')?.formatted ?? 'Unavailable';
  const divVal = ratios.groups[1]?.items.find((i) => i.key === 'dividendYield')?.formatted ?? 'Unavailable';

  return (
    <div className="space-y-5 pb-24">
      {/* Header Identification & Live Market Strip */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-6 space-y-4">
        {showBackBar && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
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

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-nm-text-secondary">
              <span className="font-semibold text-nm-green">{security.primarySymbol}</span>
              <span aria-hidden="true">·</span>
              <span>ISIN {security.isin}</span>
              {security.nseSymbol && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>NSE: {security.nseSymbol} ({security.nseSeries ?? 'EQ'})</span>
                </>
              )}
              {security.bseCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>BSE: {security.bseCode}{security.bseGroup ? ` · Grp ${security.bseGroup}` : ''}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className={security.marketSegment === 'SME' ? 'text-nm-amber' : 'text-nm-text-secondary'}>
                {security.marketSegment}
              </span>
              {security.listingStatus === 'Surveillance' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-nm-red">Surveillance</span>
                </>
              )}
              {security.northmanIndexId && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    to={`/index/${security.northmanIndexId}`}
                    className="text-nm-blue hover:underline"
                  >
                    NorthMan {security.northmanIndexId.toUpperCase()} Index
                  </Link>
                </>
              )}
            </div>

            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              {security.name}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
              <span>{security.basicIndustry}</span>
              <span aria-hidden="true">·</span>
              <FeedStatusLabel status={marketMetrics.feedStatus === 'unavailable' ? 'unavailable' : marketMetrics.feedStatus} compact />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatTimestampIST(marketMetrics.lastUpdated)}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0">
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
                <span className="text-xs text-nm-text-muted">No intraday change feed</span>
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
                  'inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 min-h-[42px] md:min-h-0 md:py-2 text-xs font-medium cursor-pointer whitespace-nowrap',
                  isWatched
                    ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-primary hover:border-nm-green'
                )}
              >
                {isWatched ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{isWatched ? 'In Watchlist' : 'Watchlist'}</span>
              </button>
              <AskNorthManAiButton
                context={{
                  sourcePage: 'Indian Equity Research',
                  assetClass: 'equity',
                  market: 'india',
                  symbolOrId: security.primarySymbol,
                  label: security.name,
                  suggestedPrompt: `Investigate ${security.primarySymbol} (${security.name}): live quote, sector & index context, fundamentals, technical trend (SMA/RSI/MACD), news, and Shark Lens flows.`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Key Fundamental Snapshot Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 font-mono tabular-nums">
          <div>
            <div className="flex items-center gap-1 text-[11px] font-sans text-nm-text-muted">
              <span>Market Cap</span>
              <LearnTermButton term="Market Capitalization" />
            </div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {marketMetrics.marketCapCr !== null
                ? formatCrores(marketMetrics.marketCapCr, numFmt)
                : 'Unavailable'}
            </div>
            <div className="text-[10px] text-nm-text-muted">{security.marketCapCategory}</div>
          </div>

          <div>
            <div className="flex items-center gap-1 text-[11px] font-sans text-nm-text-muted">
              <span>P/E · P/B</span>
              <LearnTermButton term="P/E" />
              <LearnTermButton term="P/B" />
            </div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {peVal} · {pbVal}
            </div>
            <div className="text-[10px] text-nm-text-muted">Div Yield {divVal}</div>
          </div>

          <div>
            <div className="flex items-center gap-1 text-[11px] font-sans text-nm-text-muted">
              <span>Return on Equity</span>
              <LearnTermButton term="ROE" />
            </div>
            <div className="mt-0.5 text-sm font-semibold text-nm-green">{roeVal}</div>
            <div className="text-[10px] text-nm-text-muted">
              EPS ₹{fmtNum(marketMetrics.epsTtm)} · BV ₹{fmtNum(marketMetrics.bookValuePerShare)}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1 text-[11px] font-sans text-nm-text-muted">
              <span>Enterprise Value</span>
              <LearnTermButton term="Enterprise Value" />
            </div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {companyProfile.isBankOrFinancial
                ? 'N/A (Bank/Fin)'
                : marketMetrics.enterpriseValueCr !== null
                  ? formatCrores(marketMetrics.enterpriseValueCr, numFmt)
                  : 'Unavailable'}
            </div>
            <div className="text-[10px] text-nm-text-muted">Beta {fmtNum(marketMetrics.beta)}</div>
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">Day High / Low</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {marketMetrics.dayLow !== null && marketMetrics.dayHigh !== null
                ? `${fmtNum(marketMetrics.dayLow, 0)} – ${fmtNum(marketMetrics.dayHigh, 0)}`
                : 'Unavailable'}
            </div>
            <div className="text-[10px] text-nm-text-muted">
              Open {fmtNum(marketMetrics.open)} · Prev {fmtNum(marketMetrics.previousClose)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">52W High / Low</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {marketMetrics.week52Low !== null && marketMetrics.week52High !== null
                ? `${fmtNum(marketMetrics.week52Low, 0)} – ${fmtNum(marketMetrics.week52High, 0)}`
                : 'Unavailable'}
            </div>
            <div className="text-[10px] text-nm-text-muted">
              Vol {marketMetrics.volume !== null ? fmtNum(marketMetrics.volume, 0) : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Sub-Navigation Section Tabs */}
      <nav
        aria-label="Company research sections"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-nm-border-subtle pb-2"
      >
        {PROFILE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={cn(
              'rounded-md border px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
              activeTab === t.id
                ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Active Tab Body */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <StockPriceChart symbol={security.primarySymbol} numberFormat={numFmt} />

          {stockSeries.length >= 15 && (
            <div className="space-y-4">
              <VerdictCard
                series={stockSeries}
                benchmarkSeries={stockBenchSeries}
                volatilityPct={stockVolPct}
                benchmarkVolatilityPct={benchVolPct}
              />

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

              <DrawdownPatienceCard series={stockSeries} />

              <SipSwpPanel
                series={stockSeries}
                showSwp={false}
                idPrefix={`stk-${security.primarySymbol}`}
              />

              <BehavioralInsightsCard series={stockSeries} />

              <MacroRegimeCard series={stockSeries} cpiSeries={macro.cpiSeries} />
            </div>
          )}

          {/* Company Profile & Business Overview */}
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                <Building2 className="h-4 w-4 text-nm-blue" />
                <span>Business Overview &amp; Classification</span>
              </div>
              <span className="text-[11px] font-mono text-nm-text-muted">
                {companyProfile.quality.source}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-nm-text-secondary">
              {companyProfile.description ??
                `${security.name} operates in the ${security.industry} space under NSE/BSE Indian equity classification. Detailed corporate profile summary is pending exchange filing text ingestion.`}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-[11px] text-nm-text-muted flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  <span>Headquarters</span>
                </div>
                <div className="mt-1 text-nm-text-primary font-medium">
                  {companyProfile.headquarters ?? 'Unavailable'}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-[11px] text-nm-text-muted flex items-center gap-1">
                  <Globe className="h-3 w-3" />
                  <span>Corporate Website</span>
                </div>
                <div className="mt-1 truncate">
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
                    <span className="text-nm-text-muted">Unavailable</span>
                  )}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-[11px] text-nm-text-muted">Employees</div>
                <div className="mt-1 font-mono text-nm-text-primary font-medium">
                  {companyProfile.fullTimeEmployees !== null
                    ? companyProfile.fullTimeEmployees.toLocaleString('en-IN')
                    : 'Unavailable'}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-[11px] text-nm-text-muted">Exchange Listing</div>
                <div className="mt-1 font-mono text-nm-text-primary font-medium">
                  {companyProfile.incorporationOrListing ??
                    `${security.exchanges} (${security.marketSegment})`}
                </div>
              </div>
            </div>
          </section>

          <OperatingAndRiskRayPanel
            operatingMetrics={operatingMetrics}
            riskRay={riskRay}
            companyName={security.name}
          />
        </div>
      )}

      {activeTab === 'financials' && (
        <FinancialStatementsPanel statements={statements} numberFormat={numFmt} />
      )}

      {activeTab === 'ratios' && <RatiosDashboard ratios={ratios} />}

      {activeTab === 'valuation' && (
        <ValuationPanel valuation={valuation} industrySlug={security.industrySlug} />
      )}

      {activeTab === 'shareholding' && <ShareholdingPanel shareholding={shareholding} />}

      {activeTab === 'institutional' && (
        <StockInstitutionalActivityPanel market="india" symbol={security.primarySymbol} />
      )}

      {activeTab === 'peers' && (
        <PeersTablePanel
          peers={peers}
          industrySlug={security.industrySlug}
          numberFormat={numFmt}
        />
      )}

      {activeTab === 'actions' && <CorporateActionsPanel corporateActions={corporateActions} />}
    </div>
  );
}
