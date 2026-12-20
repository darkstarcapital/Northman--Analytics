import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Briefcase, Plus, Trash2 } from 'lucide-react';
import type {
  CouponFrequency,
  DebtCategory,
  FixedIncomeAnalyticsResponse,
  FixedIncomeResearchHoldingInput,
} from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { HorizontalBarBreakdown, YieldCurveChart } from '../../components/multiasset/TerminalCharts';
import { MultiAssetSharkLensPanel } from '../../components/multiasset/MultiAssetSharkLensPanel';
import { computeFixedIncomePortfolioAnalytics } from '../../utils/multiAssetCalculations';
import { AskNorthManAiButton } from '../../components/ai/AskNorthManAiButton';
import { LearnTermButton } from '../../components/learning/LearnTermButton';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';

const STORAGE_KEY = 'northman_fi_research_portfolio_v1';

function loadSavedHoldings(): FixedIncomeResearchHoldingInput[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FixedIncomeResearchHoldingInput[]) : [];
  } catch {
    return [];
  }
}

export function FixedIncomeAnalyticsPage() {
  const { chartPalette } = useResolvedTheme();
  const [data, setData] = useState<FixedIncomeAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeCurve, setActiveCurve] = useState<'india' | 'us'>('india');

  // Guest Research-Only Fixed Income Portfolio Builder (stored in localStorage; separate from Paper Trading)
  const [holdings, setHoldings] = useState<FixedIncomeResearchHoldingInput[]>(() => loadSavedHoldings());
  const [showAddForm, setShowAddForm] = useState(false);
  const [formIsin, setFormIsin] = useState('IN0020240126');
  const [formName, setFormName] = useState('GOI 6.79% 2034');
  const [formIssuer, setFormIssuer] = useState('Government of India');
  const [formCategory, setFormCategory] = useState<DebtCategory>('G-Sec');
  const [formRating, setFormRating] = useState('SOV');
  const [formQty, setFormQty] = useState('100');
  const [formFace, setFormFace] = useState('100');
  const [formCoupon, setFormCoupon] = useState('6.79');
  const [formFreq, setFormFreq] = useState<CouponFrequency>(2);
  const [formMatDate, setFormMatDate] = useState('2034-10-07');
  const [formCleanPrice, setFormCleanPrice] = useState('100.00');
  const [formYtm, setFormYtm] = useState('6.79');

  useEffect(() => {
    fetch('/api/multi-asset/fixed-income')
      .then((r) => (r.ok ? (r.json() as Promise<FixedIncomeAnalyticsResponse>) : null))
      .then((res) => {
        if (res) setData(res);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(holdings));
    } catch {
      // Ignore storage quota issues cleanly
    }
  }, [holdings]);

  const portfolio = useMemo(() => computeFixedIncomePortfolioAnalytics(holdings), [holdings]);

  const handleAddPosition = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(formQty);
    const face = Number(formFace);
    const coupon = Number(formCoupon);
    const clean = Number(formCleanPrice);
    const ytm = Number(formYtm);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(face) || face <= 0) return;

    const item: FixedIncomeResearchHoldingInput = {
      id: `${formIsin}-${Date.now()}`,
      isin: formIsin.trim().toUpperCase(),
      name: formName.trim() || formIsin.trim().toUpperCase(),
      issuerName: formIssuer.trim() || 'Fixed Income Issuer',
      category: formCategory,
      creditRating: formRating.trim() || 'Unrated',
      quantityUnits: qty,
      faceValue: face,
      couponRatePct: Number.isFinite(coupon) ? coupon : 0,
      couponFrequency: formFreq,
      maturityDate: formMatDate,
      cleanPricePer100: Number.isFinite(clean) && clean > 0 ? clean : 100,
      ytmPct: Number.isFinite(ytm) ? ytm : 7.0,
    };
    setHoldings((prev) => [...prev, item]);
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex flex-col gap-3 border-b border-nm-border-subtle pb-4 md:pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/asset-intelligence"
            className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Asset Intelligence Overview</span>
          </Link>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Fixed Income Macro, Yield Curves &amp; Portfolio Analytics
          </h1>
          <p className="mt-1 max-w-3xl text-xs md:text-sm text-nm-text-secondary">
            Verified RBI policy rates, T-Bill auction cut-offs, US Treasury par yield curves, and guest-accessible fixed-income duration, maturity ladder, and shock analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <AskNorthManAiButton
            context={{
              sourcePage: 'Fixed Income Analytics',
              assetClass: 'fixed_income',
              label: 'RBI & US Treasury Yield Curves',
              suggestedPrompt:
                'Compare the Indian sovereign/T-Bill curve and RBI policy rates against the US Treasury par yield curve, 2s10s spread, and duration positioning.',
            }}
          />
          <ProvenanceTag status="LIVE" />
          <span className="font-mono text-xs text-nm-text-muted">Guest Research Module · Zero Trade Execution</span>
        </div>
      </section>

      {/* Macro Policy & Benchmark Rates Grid */}
      {loading && !data ? (
        <div className="h-32 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      ) : (
        data && (
          <>
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.macroIndicators.map((m) => (
                <div key={m.id} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-medium text-nm-text-secondary">{m.name}</div>
                    <ProvenanceTag status={m.status} />
                  </div>
                  <div className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                    {m.valuePct !== null ? `${m.valuePct.toFixed(2)}%` : 'UNAVAILABLE'}
                  </div>
                  <p className="text-[11px] text-nm-text-muted">{m.note}</p>
                  <div className="flex items-center justify-between text-[10px] text-nm-text-muted border-t border-nm-border-subtle pt-1.5">
                    <span>{m.sourceName}</span>
                    <span className="font-mono">
                      {m.observationDate ?? 'N/A'} · {m.frequency}
                    </span>
                  </div>
                </div>
              ))}
            </section>

            {/* Yield Curve Switcher & Interactive Curve Chart */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full pb-0.5 md:pb-0">
                  <button
                    type="button"
                    onClick={() => setActiveCurve('india')}
                    className={cn(
                      'rounded-md border px-3 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
                      activeCurve === 'india'
                        ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                        : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary'
                    )}
                  >
                    India Sovereign Anchors (RBI)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCurve('us')}
                    className={cn(
                      'rounded-md border px-3 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
                      activeCurve === 'us'
                        ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                        : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary'
                    )}
                  >
                    US Treasury Daily Par Curve (1M–30Y)
                  </button>
                </div>

                {activeCurve === 'us' ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                    <span className="text-nm-text-secondary">
                      Shape: <strong className="text-nm-text-primary">{data.usTreasuryCurve.curveShape}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-nm-text-secondary">
                      <span>10Y–2Y:</span>
                      <LearnTermButton term="2s10s Spread" />
                      <strong className="text-nm-green">
                        {data.usTreasuryCurve.spread10YMinus2YBps !== null
                          ? `${data.usTreasuryCurve.spread10YMinus2YBps > 0 ? '+' : ''}${data.usTreasuryCurve.spread10YMinus2YBps} bps`
                          : '—'}
                      </strong>
                    </span>
                    <span className="text-nm-text-secondary">
                      10Y–3M:{' '}
                      <strong>
                        {data.usTreasuryCurve.spread10YMinus3MBps !== null
                          ? `${data.usTreasuryCurve.spread10YMinus3MBps > 0 ? '+' : ''}${data.usTreasuryCurve.spread10YMinus3MBps} bps`
                          : '—'}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div className="text-xs font-mono text-nm-text-secondary">
                    Shape: <strong className="text-nm-text-primary">{data.indiaCurve.curveShape}</strong> · Long–91D:{' '}
                    <strong className="text-nm-green">
                      {data.indiaCurve.spread10YMinus3MBps !== null
                        ? `${data.indiaCurve.spread10YMinus3MBps > 0 ? '+' : ''}${data.indiaCurve.spread10YMinus3MBps} bps`
                        : '—'}
                    </strong>
                  </div>
                )}
              </div>

              {activeCurve === 'india' ? (
                <>
                  <YieldCurveChart
                    title={data.indiaCurve.title}
                    subtitle={`Observed RBI rates & primary T-Bill auction cut-offs (${data.indiaCurve.benchmarkDate ?? 'Latest'})`}
                    points={data.indiaCurve.points}
                    accentColor={chartPalette.green}
                  />
                  <div className="text-[11px] text-nm-text-muted">{data.indiaCurve.coverageNote}</div>
                </>
              ) : (
                <YieldCurveChart
                  title={data.usTreasuryCurve.title}
                  subtitle={`Official US Treasury XML (${data.usTreasuryCurve.benchmarkDate ?? 'Latest'}) vs 1M & 1Y Prior`}
                  points={data.usTreasuryCurve.points}
                  accentColor={chartPalette.blue}
                />
              )}
            </section>
          </>
        )
      )}

      {/* Research-Only Fixed-Income Portfolio Analytics */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-nm-green" />
              <span>Research-Only Fixed-Income Portfolio Analytics</span>
            </h2>
            <p className="text-xs text-nm-text-muted">
              Analyze yield, weighted average maturity, duration, convexity, maturity ladder, and rate-shock sensitivity. Stored locally in browser — separate from Paper Trading.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded bg-nm-green px-3 py-1.5 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{showAddForm ? 'Close Form' : 'Add Debt Holding'}</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form onSubmit={handleAddPosition} className="rounded border border-nm-border bg-nm-bg-secondary p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-nm-text-secondary mb-1">ISIN</label>
                <input value={formIsin} onChange={(e) => setFormIsin(e.target.value)} className="h-10 md:h-8 w-full rounded border border-nm-border bg-nm-bg-card px-2.5 font-mono text-base md:text-xs text-nm-text-primary" />
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Bond Name</label>
                <input value={formName} onChange={(e) => setFormName(e.target.value)} className="h-10 md:h-8 w-full rounded border border-nm-border bg-nm-bg-card px-2.5 text-base md:text-xs text-nm-text-primary" />
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Issuer</label>
                <input value={formIssuer} onChange={(e) => setFormIssuer(e.target.value)} className="h-10 md:h-8 w-full rounded border border-nm-border bg-nm-bg-card px-2.5 text-base md:text-xs text-nm-text-primary" />
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Category &amp; Rating</label>
                <div className="flex gap-1.5">
                  <select value={formCategory} onChange={(e) => setFormCategory(e.target.value as DebtCategory)} className="h-10 md:h-8 flex-1 rounded border border-nm-border bg-nm-bg-card px-2 text-base md:text-xs text-nm-text-primary">
                    <option value="G-Sec">G-Sec</option>
                    <option value="T-Bill">T-Bill</option>
                    <option value="SDL">SDL</option>
                    <option value="Corporate Bond / NCD">Corp NCD</option>
                    <option value="Tax-Free Bond">Tax-Free</option>
                  </select>
                  <input value={formRating} onChange={(e) => setFormRating(e.target.value)} className="h-10 md:h-8 w-16 rounded border border-nm-border bg-nm-bg-card px-2 font-mono text-base md:text-xs text-nm-text-primary" />
                </div>
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Units</label>
                <input type="number" value={formQty} onChange={(e) => setFormQty(e.target.value)} className="h-10 md:h-8 w-full rounded border border-nm-border bg-nm-bg-card px-2.5 font-mono text-base md:text-xs text-nm-text-primary" />
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Face Value (₹)</label>
                <input type="number" value={formFace} onChange={(e) => setFormFace(e.target.value)} className="h-10 md:h-8 w-full rounded border border-nm-border bg-nm-bg-card px-2.5 font-mono text-base md:text-xs text-nm-text-primary" />
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Coupon % &amp; Freq</label>
                <div className="flex gap-1.5">
                  <input type="number" step="0.01" value={formCoupon} onChange={(e) => setFormCoupon(e.target.value)} className="h-10 md:h-8 flex-1 rounded border border-nm-border bg-nm-bg-card px-2 font-mono text-base md:text-xs text-nm-text-primary" />
                  <select value={formFreq} onChange={(e) => setFormFreq(Number(e.target.value) as CouponFrequency)} className="h-10 md:h-8 w-20 rounded border border-nm-border bg-nm-bg-card px-1.5 text-base md:text-xs text-nm-text-primary">
                    <option value={2}>Semi</option>
                    <option value={1}>Annual</option>
                    <option value={0}>Zero</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-nm-text-secondary mb-1">Maturity &amp; Clean/100</label>
                <div className="flex gap-1.5">
                  <input type="date" value={formMatDate} onChange={(e) => setFormMatDate(e.target.value)} className="h-10 md:h-8 flex-1 rounded border border-nm-border bg-nm-bg-card px-1.5 font-mono text-base md:text-xs text-nm-text-primary" />
                  <input type="number" step="0.01" value={formCleanPrice} onChange={(e) => setFormCleanPrice(e.target.value)} className="h-10 md:h-8 w-20 rounded border border-nm-border bg-nm-bg-card px-2 font-mono text-base md:text-xs text-nm-text-primary" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="submit" className="rounded bg-nm-green px-4 min-h-[40px] md:min-h-0 md:py-1.5 w-full sm:w-auto text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer">
                Add To Research Portfolio
              </button>
            </div>
          </form>
        )}

        {portfolio.holdingsCount === 0 ? (
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-6 text-center space-y-2">
            <div className="text-xs font-medium text-nm-text-primary">No fixed-income research holdings added yet</div>
            <p className="text-xs text-nm-text-muted max-w-xl mx-auto">
              Start clean with zero fabricated positions. Add G-Secs, T-Bills, or Corporate NCDs above to compute portfolio YTM, modified duration, convexity, maturity ladder, and rate-shock impact.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono tabular-nums">
              {[
                ['Market Value', `₹${portfolio.totalMarketValue.toLocaleString('en-IN')}`],
                ['Weighted YTM', portfolio.weightedAvgYtmPct !== null ? `${portfolio.weightedAvgYtmPct.toFixed(2)}%` : '—'],
                ['WAM (Years)', portfolio.weightedAvgMaturityYears !== null ? `${portfolio.weightedAvgMaturityYears.toFixed(2)}y` : '—'],
                ['Mod. Duration', portfolio.portfolioModifiedDuration !== null ? `${portfolio.portfolioModifiedDuration.toFixed(2)}y` : '—'],
                ['Convexity', portfolio.portfolioConvexity !== null ? String(portfolio.portfolioConvexity) : '—'],
                ['Portfolio DV01', portfolio.portfolioDv01 !== null ? `₹${portfolio.portfolioDv01.toFixed(2)}` : '—'],
              ].map(([label, val]) => (
                <div key={label} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                  <div className="inline-flex items-center gap-1 font-sans text-[11px] text-nm-text-muted">
                    <span>{label}</span>
                    <LearnTermButton term={label === 'Mod. Duration' ? 'Modified Duration' : label} />
                  </div>
                  <div className="mt-1 text-sm font-semibold text-nm-text-primary">{val}</div>
                </div>
              ))}
            </div>

            {/* Mobile Holding Rows (< md) */}
            <div className="md:hidden rounded border border-nm-border-subtle divide-y divide-nm-border-subtle">
              {portfolio.evaluatedHoldings.map((h) => (
                <div key={`mob-${h.id}`} className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link to={`/asset-intelligence/debt/${encodeURIComponent(h.isin)}`} className="font-mono text-xs font-semibold text-nm-blue hover:underline">
                        {h.isin}
                      </Link>
                      <div className="text-[11px] text-nm-text-secondary truncate">{h.name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHoldings((prev) => prev.filter((x) => x.id !== h.id))}
                      aria-label={`Remove ${h.isin}`}
                      className="inline-flex h-10 w-10 -mr-1 -mt-1 items-center justify-center rounded border border-nm-border bg-nm-bg-secondary text-nm-text-muted hover:text-nm-red cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums border-t border-nm-border-subtle pt-2">
                    <div>
                      <div className="text-[10px] font-sans text-nm-text-muted">Rating</div>
                      <div className="text-nm-text-primary">{h.creditRating}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-nm-text-muted">Mkt Val</div>
                      <div className="text-nm-text-primary">₹{h.marketValue.toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-nm-text-muted">Wt / Dur</div>
                      <div className="text-nm-text-primary">{h.weightPct.toFixed(1)}% · {h.modifiedDuration ?? '—'}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-sans text-nm-text-muted">Rem. Yrs</div>
                      <div className="text-nm-text-primary">{h.remainingYears ?? '—'}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto rounded border border-nm-border-subtle">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-nm-text-muted">
                    <th className="py-2 px-3">ISIN / Bond</th>
                    <th className="py-2 px-3">Rating</th>
                    <th className="py-2 px-3 text-right">Market Val</th>
                    <th className="py-2 px-3 text-right">Weight</th>
                    <th className="py-2 px-3 text-right">Mod. Dur</th>
                    <th className="py-2 px-3 text-right">Rem. Yrs</th>
                    <th className="py-2 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                  {portfolio.evaluatedHoldings.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 px-3 font-sans">
                        <Link to={`/asset-intelligence/debt/${encodeURIComponent(h.isin)}`} className="font-mono text-nm-blue hover:underline">
                          {h.isin}
                        </Link>
                        <div className="text-[11px] text-nm-text-secondary">{h.name}</div>
                      </td>
                      <td className="py-2 px-3">{h.creditRating}</td>
                      <td className="py-2 px-3 text-right">₹{h.marketValue.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-right">{h.weightPct.toFixed(1)}%</td>
                      <td className="py-2 px-3 text-right">{h.modifiedDuration ?? '—'}</td>
                      <td className="py-2 px-3 text-right">{h.remainingYears ?? '—'}</td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setHoldings((prev) => prev.filter((x) => x.id !== h.id))}
                          aria-label={`Remove ${h.isin}`}
                          className="text-nm-text-muted hover:text-nm-red cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <HorizontalBarBreakdown
                title="Maturity Ladder"
                color={chartPalette.green}
                items={portfolio.maturityLadder.map((b) => ({
                  label: b.bucket,
                  value: b.weightPct,
                  displayRight: `${b.weightPct.toFixed(1)}%`,
                }))}
              />
              <HorizontalBarBreakdown
                title="Credit Rating Breakdown"
                color={chartPalette.blue}
                items={portfolio.ratingBreakdown.map((r) => ({
                  label: r.rating,
                  value: r.weightPct,
                  displayRight: `${r.weightPct.toFixed(1)}%`,
                }))}
              />
              <HorizontalBarBreakdown
                title="Parallel Rate-Shock Impact (Estimated)"
                color={chartPalette.amber}
                items={portfolio.stressScenarios.map((s) => ({
                  label: s.label,
                  value: Math.abs(s.estimatedReturnPct),
                  displayRight: `${s.estimatedReturnPct > 0 ? '+' : ''}${s.estimatedReturnPct.toFixed(2)}%`,
                  color: s.estimatedReturnPct >= 0 ? chartPalette.green : chartPalette.red,
                }))}
              />
            </div>
          </div>
        )}
      </section>

      {data && <MultiAssetSharkLensPanel panel={data.sharkLens} />}
    </div>
  );
}
