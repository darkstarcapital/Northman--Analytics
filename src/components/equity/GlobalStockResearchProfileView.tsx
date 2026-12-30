import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Check,
  ExternalLink,
  FileText,
  Globe,
  MapPin,
  Plus,
} from 'lucide-react';
import { fetchGlobalStockResearchProfile } from '../../hooks/useEquityData';
import { useTerminalData } from '../../hooks/useTerminalData';
import type { GlobalStockResearchProfile } from '../../types/global';
import {
  formatCrores,
  formatIndianNumber,
  formatInternationalNumber,
  formatSignedNumber,
  formatTimestampIST,
} from '../../utils/formatters';
import {
  formatCompactMarketCap,
  formatCurrencyAmount,
} from '../../utils/globalCalculations';
import { cn } from '../../utils/cn';
import { DualCurrencyPrice } from '../ui/DualCurrencyPrice';
import { ChangeIndicator, FeedStatusLabel } from '../ui/StatusText';
import { GlobalStockPriceChart } from './GlobalStockPriceChart';
import { FinancialStatementsPanel } from './FinancialStatementsPanel';
import { RatiosDashboard } from './RatiosDashboard';
import { ShareholdingPanel } from './ShareholdingPanel';
import { CorporateActionsPanel } from './CorporateActionsAndOpsPanel';
import { StockInstitutionalActivityPanel } from '../sharklens/StockInstitutionalActivityPanel';
import { AskNorthManAiButton } from '../ai/AskNorthManAiButton';
import { SupplyChainExplorer } from './SupplyChainExplorer';
import { normalizeSsrPath, useSsrData } from '../../context/SsrDataContext';

type GlobalProfileTab =
  | 'overview'
  | 'value-chain'
  | 'financials'
  | 'ratios'
  | 'valuation'
  | 'ownership'
  | 'institutional'
  | 'actions'
  | 'filings'
  | 'peers';

const TABS: { id: GlobalProfileTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'value-chain', label: 'Value Chain' },
  { id: 'financials', label: 'Financials' },
  { id: 'ratios', label: 'Ratios' },
  { id: 'valuation', label: 'Valuation' },
  { id: 'ownership', label: 'Ownership' },
  { id: 'institutional', label: 'Institutional Activity' },
  { id: 'actions', label: 'Dividends & Splits' },
  { id: 'filings', label: 'SEC Filings' },
  { id: 'peers', label: 'Peers' },
];

export function GlobalStockResearchProfileView({
  symbol,
  showBackBar = true,
  onSelectPeerSymbol,
}: {
  symbol: string;
  showBackBar?: boolean;
  onSelectPeerSymbol?: (peerSym: string) => void;
}) {
  const ssrData = useSsrData();
  const expectedPath = normalizeSsrPath(`/global/stocks/${encodeURIComponent(symbol)}`);
  const expectedRawPath = normalizeSsrPath(`/global/stocks/${symbol}`);
  const matchesSsrRoute =
    ssrData !== null &&
    (normalizeSsrPath(ssrData.path).toLowerCase() === expectedPath.toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() === expectedRawPath.toLowerCase());
  const ssrProfile = matchesSsrRoute ? (ssrData.globalStockProfile ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;
  const currencyMode = workspace.settings.currencyDisplay ?? 'both';

  const [profile, setProfile] = useState<GlobalStockResearchProfile | null>(ssrProfile);
  const [loading, setLoading] = useState(!ssrProfile && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Global security '${symbol}' could not be loaded.` : null
  );
  const [activeTab, setActiveTab] = useState<GlobalProfileTab>('overview');

  useEffect(() => {
    if (!symbol || ssrNotFound) return;
    const controller = new AbortController();
    if (!ssrProfile || ssrProfile.security.symbol.toUpperCase() !== symbol.toUpperCase()) {
      setLoading(true);
    }
    setError(null);
    setActiveTab('overview');
    fetchGlobalStockResearchProfile(symbol, controller.signal)
      .then((res) => setProfile(res))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError(`Global security '${symbol}' could not be loaded.`);
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [symbol, ssrNotFound]);

  if (loading && !profile) {
    return (
      <div className="space-y-4">
        <div className="h-40 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-96 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Global Equity Not Found</div>
        <p className="text-xs text-nm-text-secondary">{error ?? 'Security unavailable.'}</p>
        <Link to="/markets?region=global" className="inline-flex items-center gap-1.5 text-xs text-nm-blue hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to International Markets</span>
        </Link>
      </div>
    );
  }

  const {
    security,
    fxQuote,
    companyProfile,
    marketMetrics,
    statements,
    ratios,
    valuation,
    ownership,
    corporateActions,
    filings,
    peers,
  } = profile;

  const primaryWatchlist = workspace.watchlists[0];
  const watchKey = `GLOBAL:${security.symbol}`;
  const isWatched = primaryWatchlist?.symbols.includes(watchKey) ?? false;

  const fmtNum = (val: number | null, d = 2) => {
    if (val === null || !Number.isFinite(val)) return '—';
    return numFmt === 'indian' ? formatIndianNumber(val, d) : formatInternationalNumber(val, d);
  };

  const adaptedStatements = {
    consolidatedAnnualIncome: statements.annualIncome,
    consolidatedQuarterlyIncome: statements.quarterlyIncome,
    consolidatedAnnualBalance: statements.annualBalance,
    consolidatedQuarterlyBalance: statements.quarterlyBalance,
    consolidatedAnnualCashflow: statements.annualCashflow,
    consolidatedQuarterlyCashflow: statements.quarterlyCashflow,
    standaloneAvailabilityNote: statements.dataSourceNote,
  };

  const roeStr = ratios.groups[0]?.items.find((i) => i.key === 'roe')?.formatted ?? 'Unavailable';
  const peStr = ratios.groups[1]?.items.find((i) => i.key === 'pe')?.formatted ?? 'Unavailable';
  const pbStr = ratios.groups[1]?.items.find((i) => i.key === 'pb')?.formatted ?? 'Unavailable';
  const divStr = ratios.groups[1]?.items.find((i) => i.key === 'dividendYield')?.formatted ?? 'Unavailable';

  return (
    <div className="space-y-5">
      {/* Header Identification & Dual-Currency Market Strip */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-nm-text-muted">
          <div className="flex flex-wrap items-center gap-2">
            {showBackBar && (
              <>
                <Link to="/markets?region=global" className="inline-flex items-center gap-1 text-nm-blue hover:underline">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>International Markets</span>
                </Link>
                <span>/</span>
              </>
            )}
            <span>{security.country}</span>
            <span>/</span>
            <span className="text-nm-text-secondary">{security.sector}</span>
          </div>

          <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 text-[11px]">
            {(
              [
                { id: 'both', label: `${marketMetrics.reportingCurrency} + INR` },
                { id: 'original', label: marketMetrics.reportingCurrency },
                { id: 'inr', label: 'INR' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => workspace.updateSettings({ currencyDisplay: opt.id })}
                className={cn(
                  'rounded px-2 py-0.5 font-medium cursor-pointer whitespace-nowrap',
                  currencyMode === opt.id ? 'bg-nm-bg-elevated text-nm-blue' : 'text-nm-text-muted hover:text-nm-text-primary'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-nm-text-secondary">
              <span className="font-semibold text-nm-blue">{security.displayTicker}</span>
              <span>·</span>
              <span>{security.exchange}</span>
              <span>·</span>
              <span>Currency: {marketMetrics.reportingCurrency}</span>
              <span>·</span>
              <span className={security.securityType === 'ADR' ? 'text-nm-amber' : 'text-nm-text-secondary'}>
                {security.securityType}
              </span>
              {security.cik && (
                <>
                  <span>·</span>
                  <span>CIK {security.cik}</span>
                </>
              )}
            </div>

            <h2 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              {security.name}
            </h2>

            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
              <span>{security.industry}</span>
              <span>·</span>
              <FeedStatusLabel
                status={marketMetrics.feedStatus === 'unavailable' ? 'unavailable' : marketMetrics.feedStatus}
                compact
              />
              <span>·</span>
              <span className="font-mono tabular-nums">{formatTimestampIST(marketMetrics.lastUpdated)}</span>
              {fxQuote && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums text-nm-text-secondary">
                    {fxQuote.pair} = ₹{fxQuote.rate.toFixed(2)} ({fxQuote.delayNote})
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-row items-center justify-between lg:justify-end gap-4 shrink-0">
            <div>
              <DualCurrencyPrice
                amount={marketMetrics.price}
                currency={marketMetrics.reportingCurrency}
                amountInr={marketMetrics.priceInr}
                displayMode={currencyMode}
                numberFormat={numFmt}
                size="lg"
                align="responsive-right"
              />
              {marketMetrics.changePercent !== null && (
                <div className="mt-0.5 flex justify-start sm:justify-end">
                  <ChangeIndicator
                    percent={marketMetrics.changePercent}
                    absText={
                      marketMetrics.changeAbs !== null
                        ? formatSignedNumber(marketMetrics.changeAbs, 2, 'international')
                        : undefined
                    }
                    size="sm"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!primaryWatchlist) return;
                  if (isWatched) {
                    workspace.removeSymbolFromWatchlist(primaryWatchlist.id, watchKey);
                  } else {
                    workspace.addSymbolToWatchlist(primaryWatchlist.id, watchKey);
                  }
                }}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 min-h-[44px] md:min-h-0 md:py-2 text-xs font-medium cursor-pointer whitespace-nowrap',
                  isWatched
                    ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-primary hover:border-nm-blue'
                )}
              >
                {isWatched ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{isWatched ? 'In Watchlist' : 'Watchlist'}</span>
              </button>
              <AskNorthManAiButton
                context={{
                  sourcePage: 'Global Equity Research',
                  assetClass: 'equity',
                  market: 'global',
                  symbolOrId: security.displayTicker,
                  label: security.name,
                  suggestedPrompt: `Investigate ${security.displayTicker} (${security.name}): live USD & INR quote, SEC fundamentals, technical indicators, news, and Shark Lens 13F/insider filings.`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Fundamental Snapshot Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 font-mono tabular-nums">
          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">Market Cap</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {currencyMode === 'inr' && marketMetrics.marketCapInrCr !== null
                ? formatCrores(marketMetrics.marketCapInrCr, numFmt)
                : formatCompactMarketCap(marketMetrics.marketCap, marketMetrics.reportingCurrency, numFmt)}
            </div>
            {currencyMode !== 'original' && (
              <div className="text-[10px] text-nm-text-muted">
                {currencyMode === 'inr'
                  ? formatCompactMarketCap(marketMetrics.marketCap, marketMetrics.reportingCurrency, numFmt)
                  : marketMetrics.marketCapInrCr !== null
                    ? `≈ ${formatCrores(marketMetrics.marketCapInrCr, numFmt)}`
                    : 'INR Unavailable'}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">P/E · P/B</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {peStr} · {pbStr}
            </div>
            <div className="text-[10px] text-nm-text-muted">Div Yield {divStr}</div>
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">Return on Equity</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-green">{roeStr}</div>
            <div className="text-[10px] text-nm-text-muted">
              EPS {formatCurrencyAmount(marketMetrics.epsTtm, marketMetrics.reportingCurrency, numFmt)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">Enterprise Value</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {companyProfile.isBankOrFinancial
                ? 'N/A (Fin)'
                : formatCompactMarketCap(marketMetrics.enterpriseValue, marketMetrics.reportingCurrency, numFmt)}
            </div>
            <div className="text-[10px] text-nm-text-muted">Beta {fmtNum(marketMetrics.beta)}</div>
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">Day Range</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {marketMetrics.dayLow !== null && marketMetrics.dayHigh !== null
                ? `${fmtNum(marketMetrics.dayLow)} – ${fmtNum(marketMetrics.dayHigh)}`
                : 'Unavailable'}
            </div>
            <div className="text-[10px] text-nm-text-muted">
              Open {fmtNum(marketMetrics.open)} · Prev {fmtNum(marketMetrics.previousClose)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-sans text-nm-text-muted">52W Range</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {marketMetrics.week52Low !== null && marketMetrics.week52High !== null
                ? `${fmtNum(marketMetrics.week52Low)} – ${fmtNum(marketMetrics.week52High)}`
                : 'Unavailable'}
            </div>
            <div className="text-[10px] text-nm-text-muted">
              Vol {marketMetrics.volume !== null ? formatInternationalNumber(marketMetrics.volume, 0) : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Section Tabs */}
      <nav
        aria-label="Global equity research sections"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-nm-border-subtle pb-2"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={cn(
              'rounded-md border px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
              activeTab === t.id
                ? 'border-nm-blue/50 bg-nm-bg-elevated text-nm-blue'
                : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Active Tab Content */}
      {activeTab === 'value-chain' && (
        <div className="pb-24">
          <SupplyChainExplorer
            symbol={security.symbol}
            companyName={security.name}
            sector={security.sector}
            industry={security.industry || profile.companyProfile.sicDescription}
            country={security.country || profile.companyProfile.country}
            description={profile.companyProfile.description}
            fallbackPriceLabel={
              marketMetrics.price !== null
                ? formatCurrencyAmount(marketMetrics.price, marketMetrics.reportingCurrency, numFmt)
                : null
            }
          />
        </div>
      )}

      {activeTab === 'overview' && (
        <div className="space-y-5">
          <GlobalStockPriceChart
            symbol={security.symbol}
            currency={marketMetrics.reportingCurrency}
            numberFormat={numFmt}
          />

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
                `${security.name} (${security.displayTicker}) is listed on ${security.exchange} and classified under ${security.sector}.`}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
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
                  <span>Website</span>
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
                    ? formatInternationalNumber(companyProfile.fullTimeEmployees, 0)
                    : 'Unavailable'}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-[11px] text-nm-text-muted">SIC / Fiscal Year End</div>
                <div className="mt-1 font-mono text-nm-text-primary font-medium truncate">
                  {companyProfile.sicDescription ?? security.industry}
                  {companyProfile.fiscalYearEnd ? ` · FYE ${companyProfile.fiscalYearEnd}` : ''}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'financials' && (
        <FinancialStatementsPanel
          statements={adaptedStatements}
          numberFormat={marketMetrics.reportingCurrency === 'INR' ? numFmt : 'international'}
          unitLabel={`Line Item (${statements.annualIncome.quality.unit || `${statements.reportingCurrency} Millions`})`}
          showStandaloneToggle={false}
        />
      )}

      {activeTab === 'ratios' && <RatiosDashboard ratios={ratios} />}

      {activeTab === 'valuation' && (
        <section className="space-y-4">
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
            <h3 className="text-sm font-semibold text-nm-text-primary">
              Valuation Multiples vs {valuation.peerBenchmarks.sectorName} Peers ({valuation.peerBenchmarks.peerCount})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {valuation.currentMultiples.map((m) => (
                <div key={m.key} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
                  <div className="text-[11px] text-nm-text-muted">{m.label}</div>
                  <div className="font-mono text-base font-semibold text-nm-text-primary">{m.formatted}</div>
                  <div className="text-[11px] text-nm-text-muted">{m.methodology}</div>
                </div>
              ))}
            </div>
            <div className="text-xs text-nm-text-secondary border-t border-nm-border-subtle pt-3">
              Sector Peer Medians: P/E{' '}
              <span className="font-mono text-nm-text-primary">
                {valuation.peerBenchmarks.medianPe !== null
                  ? `${valuation.peerBenchmarks.medianPe.toFixed(1)}x`
                  : 'Unavailable'}
              </span>{' '}
              · P/B{' '}
              <span className="font-mono text-nm-text-primary">
                {valuation.peerBenchmarks.medianPb !== null
                  ? `${valuation.peerBenchmarks.medianPb.toFixed(1)}x`
                  : 'Unavailable'}
              </span>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'ownership' && <ShareholdingPanel shareholding={ownership} />}

      {activeTab === 'institutional' && (
        <StockInstitutionalActivityPanel market="global" symbol={security.symbol} />
      )}

      {activeTab === 'actions' && (
        <CorporateActionsPanel
          corporateActions={{
            ...corporateActions,
            bonusRightsBuybackNote:
              'Cash dividends and historical stock split ratios extracted directly from exchange event records.',
          }}
        />
      )}

      {activeTab === 'filings' && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <FileText className="h-4 w-4 text-nm-blue" />
              <span>Regulatory SEC EDGAR Filings</span>
            </div>
            <span className="font-mono text-[11px] text-nm-text-muted">
              {filings.cik ? `CIK ${filings.cik}` : filings.quality.source}
            </span>
          </div>

          {filings.items.length === 0 ? (
            <div className="py-8 text-xs text-nm-text-muted">
              {filings.quality.note ?? 'No SEC EDGAR filings found for this listing.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                    <th className="py-2 pr-3">Form</th>
                    <th className="py-2 px-3">Filing Date</th>
                    <th className="py-2 px-3">Report Period</th>
                    <th className="py-2 px-3">Description</th>
                    <th className="py-2 pl-3 text-right">Document</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {filings.items.map((f) => (
                    <tr key={f.accessionNumber} className="hover:bg-nm-bg-elevated/60">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-nm-green">{f.form}</td>
                      <td className="py-2.5 px-3 font-mono text-nm-text-primary">{f.filingDate}</td>
                      <td className="py-2.5 px-3 font-mono text-nm-text-secondary">{f.reportDate ?? '—'}</td>
                      <td className="py-2.5 px-3 text-nm-text-secondary">{f.description}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <a
                          href={f.documentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                        >
                          <span>SEC.gov</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'peers' && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <h3 className="text-sm font-semibold text-nm-text-primary">
            Sector Peers ({peers.sectorName})
          </h3>
          {peers.rows.length === 0 ? (
            <div className="py-6 text-xs text-nm-text-muted">No peer companies matched in this sector.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 px-3">Company</th>
                    <th className="py-2 px-3">Currency</th>
                    <th className="py-2 px-3 text-right">Market Cap (B)</th>
                    <th className="py-2 px-3 text-right">P/E</th>
                    <th className="py-2 pl-3 text-right">P/B</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {peers.rows.map((p) => (
                    <tr key={p.symbol} className="hover:bg-nm-bg-elevated/60">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-nm-blue">
                        {onSelectPeerSymbol ? (
                          <button
                            type="button"
                            onClick={() => onSelectPeerSymbol(p.symbol)}
                            className="hover:underline cursor-pointer"
                          >
                            {p.symbol}
                          </button>
                        ) : (
                          <Link to={`/global/stocks/${encodeURIComponent(p.symbol)}`} className="hover:underline">
                            {p.symbol}
                          </Link>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-nm-text-primary">{p.name}</td>
                      <td className="py-2.5 px-3 font-mono text-nm-text-muted">{p.isin}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                        {p.marketCapCr !== null ? `${p.marketCapCr.toFixed(1)}B` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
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
          )}
        </section>
      )}
    </div>
  );
}
