import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart2, Landmark, Layers, PieChart, Search } from 'lucide-react';
import type { FixedIncomeAnalyticsResponse, MultiAssetSearchHit } from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';

interface OverviewCounts {
  mutualFundsTotal: number;
  mutualFundsAmcs: number;
  latestNavDate: string | null;
  etfsTotal: number;
  debtTotal: number;
  gsecCount: number;
  corporateBondCount: number;
}

export function AssetIntelligenceOverviewPage() {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<MultiAssetSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [fiData, setFiData] = useState<FixedIncomeAnalyticsResponse | null>(null);
  const [counts, setCounts] = useState<OverviewCounts | null>(null);

  useEffect(() => {
    Promise.allSettled([
      fetch('/api/multi-asset/overview').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/multi-asset/fixed-income').then((r) => (r.ok ? r.json() : null)),
    ]).then(([ovRes, fiRes]) => {
      if (ovRes.status === 'fulfilled' && ovRes.value) setCounts(ovRes.value);
      if (fiRes.status === 'fulfilled' && fiRes.value) setFiData(fiRes.value);
    });
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setHits([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(`/api/multi-asset/search?q=${encodeURIComponent(clean)}&limit=16`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((res: { items?: MultiAssetSearchHit[] } | null) => {
          if (res?.items && !controller.signal.aborted) setHits(res.items);
        })
        .catch((err) => {
          if ((err as Error)?.name === 'AbortError') return;
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const repoRate = fiData?.macroIndicators.find((m) => m.id === 'rbi-repo')?.valuePct;
  const gsecRate = fiData?.macroIndicators.find((m) => m.id === 'rbi-gsec')?.valuePct;
  const us10Rate = fiData?.macroIndicators.find((m) => m.id === 'us-10y')?.valuePct;

  return (
    <div className="space-y-5 md:space-y-6">
      <section className="flex flex-col gap-3 border-b border-nm-border-subtle pb-4 md:pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-green">
            NorthMan Multi-Asset Intelligence
          </div>
          <h1 className="mt-1 text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Asset Intelligence &amp; Fixed Income Terminal
          </h1>
          <p className="mt-1 max-w-3xl text-xs md:text-sm text-nm-text-secondary">
            Unified institutional research across Indian Mutual Funds, Exchange-Traded Funds, ISIN-keyed Debt Securities, Sovereign Yield Curves, and Asset-Specific RiskRay models.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ProvenanceTag status="LIVE" />
          <span className="text-xs font-mono text-nm-text-muted">Zero Fabricated Data · Guest Accessible</span>
        </div>
      </section>

      {/* Unified Multi-Asset Search */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-nm-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Stocks, Mutual Funds, ETFs, or Debt ISINs..."
            className="h-11 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-10 pr-24 text-base md:text-sm text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
          />
          {searching && (
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-nm-text-muted">
              Searching...
            </span>
          )}
        </div>

        {hits.length > 0 && (
          <div className="divide-y divide-nm-border-subtle rounded border border-nm-border-subtle bg-nm-bg-secondary max-h-[340px] overflow-y-auto">
            {hits.map((h) => (
              <Link
                key={h.id}
                to={h.route}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-nm-bg-hover transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] rounded border border-nm-border bg-nm-bg-card px-1.5 py-0.5 text-nm-blue">
                      {h.badge}
                    </span>
                    <span className="text-xs font-medium text-nm-text-primary truncate">{h.title}</span>
                  </div>
                  <div className="text-[11px] text-nm-text-muted truncate mt-0.5">{h.subtitle}</div>
                </div>
                <div className="text-right shrink-0 font-mono tabular-nums">
                  {h.metricRight && <div className="text-xs text-nm-text-primary">{h.metricRight}</div>}
                  {h.metricSub && <div className="text-[10px] text-nm-text-muted">{h.metricSub}</div>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Live Macro & Coverage Strip */}
      <section className="grid grid-cols-2 gap-2.5 md:gap-3 lg:grid-cols-4 font-mono tabular-nums">
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 md:p-4">
          <div className="font-sans text-[11px] md:text-xs text-nm-text-muted">AMFI Mutual Funds</div>
          <div className="mt-1 text-lg md:text-xl font-semibold text-nm-text-primary">
            {counts ? counts.mutualFundsTotal.toLocaleString('en-IN') : '—'}
          </div>
          <div className="font-sans text-[10.5px] md:text-[11px] text-nm-text-muted mt-1 truncate">
            {counts ? `${counts.mutualFundsAmcs} AMCs · NAV ${counts.latestNavDate ?? ''}` : 'Loading AMFI registry'}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 md:p-4">
          <div className="font-sans text-[11px] md:text-xs text-nm-text-muted">NSE Listed ETFs</div>
          <div className="mt-1 text-lg md:text-xl font-semibold text-nm-text-primary">
            {counts ? counts.etfsTotal.toLocaleString('en-IN') : '—'}
          </div>
          <div className="font-sans text-[10.5px] md:text-[11px] text-nm-text-muted mt-1">Market Price vs AMFI NAV</div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 md:p-4">
          <div className="font-sans text-[11px] md:text-xs text-nm-text-muted">Active Debt ISINs</div>
          <div className="mt-1 text-lg md:text-xl font-semibold text-nm-text-primary">
            {counts ? counts.debtTotal.toLocaleString('en-IN') : '—'}
          </div>
          <div className="font-sans text-[10.5px] md:text-[11px] text-nm-text-muted mt-1 truncate">
            {counts ? `${counts.gsecCount} G-Secs · ${counts.corporateBondCount} Corp NCDs` : 'Loading ISINs'}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 md:p-4">
          <div className="font-sans text-[11px] md:text-xs text-nm-text-muted">RBI Repo / Long G-Sec</div>
          <div className="mt-1 text-base md:text-lg font-semibold text-nm-green">
            {repoRate != null ? `${repoRate.toFixed(2)}%` : '—'} · {gsecRate != null ? `${gsecRate.toFixed(2)}%` : '—'}
          </div>
          <div className="font-sans text-[10.5px] md:text-[11px] text-nm-text-muted mt-1">
            US 10Y: {us10Rate != null ? `${us10Rate.toFixed(2)}%` : '—'}
          </div>
        </div>
      </section>

      {/* Four Pillar Module Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          {
            title: 'Mutual Fund Research',
            to: '/asset-intelligence/mutual-funds',
            icon: <PieChart className="h-5 w-5 text-nm-green" />,
            desc: 'Screen all SEBI-categorized AMFI schemes keeping Direct vs Regular and Growth vs IDCW distinct. Analyze trailing CAGR, rolling returns, Sharpe, Sortino, drawdown recovery, RiskRay MF, and compare up to 5 schemes.',
            quickLinks: [
              { label: 'Parag Parikh Flexi Cap Direct (122639)', to: '/asset-intelligence/mutual-funds/122639' },
              { label: 'HDFC Mid-Cap Direct (118989)', to: '/asset-intelligence/mutual-funds/118989' },
            ],
          },
          {
            title: 'ETF Research & Execution Monitor',
            to: '/asset-intelligence/etfs',
            icon: <Layers className="h-5 w-5 text-nm-blue" />,
            desc: 'Evaluate equity, sectoral, debt/gilt, gold/silver, and global ETFs with strict separation of Exchange Price, Official AMFI NAV, and iNAV, plus tracking error, tracking difference, and turnover liquidity.',
            quickLinks: [
              { label: 'NIFTYBEES (Nippon Nifty 50 ETF)', to: '/asset-intelligence/etfs/NIFTYBEES' },
              { label: 'GOLDBEES (Nippon Gold ETF)', to: '/asset-intelligence/etfs/GOLDBEES' },
            ],
          },
          {
            title: 'Debt Securities Research (ISIN Master)',
            to: '/asset-intelligence/debt',
            icon: <Landmark className="h-5 w-5 text-nm-amber" />,
            desc: 'Analyze G-Secs, SDLs, Treasury Bills, SGBs, and Corporate NCDs strictly keyed by ISIN. Run exact Newton-Raphson YTM, clean/dirty pricing, Macaulay/Modified duration, convexity, and ±25/±50/±100 bps shock scenarios.',
            quickLinks: [
              { label: 'GOI 6.79% 2034 (IN0020240126)', to: '/asset-intelligence/debt/IN0020240126' },
              { label: 'IRFC 7.37% 2029 (INE053F08411)', to: '/asset-intelligence/debt/INE053F08411' },
            ],
          },
          {
            title: 'Fixed Income Macro & Portfolio Analytics',
            to: '/asset-intelligence/fixed-income',
            icon: <BarChart2 className="h-5 w-5 text-nm-green" />,
            desc: 'Inspect RBI Policy & T-Bill auction curves, live US Treasury 1M–30Y par yield curves vs 1M/1Y history, curve inversions, and guest fixed-income portfolio duration, maturity ladders, and cash-flow calendars.',
            quickLinks: [
              { label: 'Open Yield Curves & Portfolio Builder', to: '/asset-intelligence/fixed-income' },
            ],
          },
        ].map((card) => (
          <div key={card.title} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 flex flex-col justify-between space-y-3.5 md:space-y-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0">{card.icon}</span>
                  <h2 className="text-[15px] md:text-base font-semibold text-nm-text-primary">{card.title}</h2>
                </div>
                <Link
                  to={card.to}
                  className="inline-flex min-h-[36px] md:min-h-0 items-center gap-1 text-xs font-medium text-nm-green hover:underline whitespace-nowrap shrink-0"
                >
                  <span>Open</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <p className="text-xs leading-relaxed text-nm-text-secondary">{card.desc}</p>
            </div>

            <div className="border-t border-nm-border-subtle pt-3 flex flex-wrap gap-2">
              {card.quickLinks.map((ql) => (
                <Link
                  key={ql.to}
                  to={ql.to}
                  className="inline-flex min-h-[36px] md:min-h-0 items-center rounded border border-nm-border bg-nm-bg-secondary px-2.5 py-1 text-[11px] text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-blue/40"
                >
                  {ql.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
