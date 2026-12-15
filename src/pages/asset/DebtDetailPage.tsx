import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calculator } from 'lucide-react';
import type { DayCountConvention, DebtSecurityDetailResponse } from '../../types/multiAsset';
import { ProvenanceStrip, ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { HorizontalBarBreakdown } from '../../components/multiasset/TerminalCharts';
import { MultiAssetRiskRayPanel } from '../../components/multiasset/MultiAssetRiskRayPanel';
import { MultiAssetSharkLensPanel } from '../../components/multiasset/MultiAssetSharkLensPanel';
import { AskNorthManAiButton } from '../../components/ai/AskNorthManAiButton';
import { LearnTermButton } from '../../components/learning/LearnTermButton';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';

export function DebtDetailPage() {
  const { isin = '' } = useParams<{ isin: string }>();
  const { chartPalette } = useResolvedTheme();
  const [detail, setDetail] = useState<DebtSecurityDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive Calculator inputs
  const [settlementDate, setSettlementDate] = useState(new Date().toISOString().slice(0, 10));
  const [calcMode, setCalcMode] = useState<'ytm' | 'price'>('ytm');
  const [cleanPriceInput, setCleanPriceInput] = useState('');
  const [targetYtmInput, setTargetYtmInput] = useState('');
  const [dayCount, setDayCount] = useState<DayCountConvention>('ACT/365');
  const [repricing, setRepricing] = useState(false);

  useEffect(() => {
    if (!isin) return;
    setLoading(true);
    setError(null);
    fetch(`/api/multi-asset/debt/${encodeURIComponent(isin)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as DebtSecurityDetailResponse;
      })
      .then((d) => {
        setDetail(d);
        if (d.valuation.cleanPrice !== null) setCleanPriceInput(String(d.valuation.cleanPrice));
        if (d.valuation.ytmPct !== null) setTargetYtmInput(String(d.valuation.ytmPct));
      })
      .catch(() => setError('Unable to load debt security dossier.'))
      .finally(() => setLoading(false));
  }, [isin]);

  const handleRecalculate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setRepricing(true);
    const body = {
      isin: detail.security.isin,
      settlementDate,
      dayCount,
      cleanPrice: calcMode === 'price' && cleanPriceInput ? Number(cleanPriceInput) : null,
      targetYtmPct: calcMode === 'ytm' && targetYtmInput ? Number(targetYtmInput) : null,
    };
    fetch('/api/multi-asset/debt/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((r) => (r.ok ? (r.json() as Promise<DebtSecurityDetailResponse>) : null))
      .then((updated) => {
        if (updated) {
          setDetail(updated);
          if (updated.valuation.cleanPrice !== null) setCleanPriceInput(String(updated.valuation.cleanPrice));
          if (updated.valuation.ytmPct !== null) setTargetYtmInput(String(updated.valuation.ytmPct));
        }
      })
      .finally(() => setRepricing(false));
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-64 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-red">{error ?? 'ISIN not found'}</div>
        <Link to="/asset-intelligence/debt" className="text-xs text-nm-blue hover:underline">
          ← Back to Debt Securities Screener
        </Link>
      </div>
    );
  }

  const { security: s, valuation: v, cashFlows, scenarios, issuerCredit, comparableBonds } = detail;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <section className="border-b border-nm-border-subtle pb-4 md:pb-5 space-y-3">
        <Link
          to="/asset-intelligence/debt"
          className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Debt Securities Screener</span>
        </Link>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-secondary">
              <span className="font-mono font-semibold text-nm-blue">ISIN: {s.isin}</span>
              <span>·</span>
              <span className="font-mono">{s.exchangeSymbol}</span>
              <span>·</span>
              <span>{s.category}</span>
              <span>·</span>
              <span>{s.seniority}</span>
              <span>·</span>
              <span>{s.taxStatus}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">{s.name}</h1>
            <div className="text-xs text-nm-text-muted">
              Issuer: <span className="text-nm-text-secondary">{s.issuerName}</span> · Credit Rating:{' '}
              <span className="text-nm-text-primary font-mono">{s.creditRating ?? 'UNAVAILABLE (Check Rating Filing)'}</span> · Face Value:{' '}
              <span className="text-nm-text-primary font-mono">₹{s.faceValue.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 min-[375px]:grid-cols-3 gap-3 sm:gap-4 shrink-0 font-mono tabular-nums border border-nm-border-subtle rounded-md bg-nm-bg-secondary p-3">
            <div>
              <div className="inline-flex items-center gap-1 text-[10px] text-nm-text-muted">
                <span>Yield to Maturity</span>
                <LearnTermButton term="YTM" />
              </div>
              <div className="text-lg font-semibold text-nm-green">
                {v.ytmPct !== null ? `${v.ytmPct.toFixed(2)}%` : '—'}
              </div>
              <ProvenanceTag status={v.priceProvenanceStatus} className="mt-1" />
            </div>
            <div className="border-t pt-2 min-[375px]:border-t-0 min-[375px]:pt-0 min-[375px]:border-l border-nm-border-subtle min-[375px]:pl-3">
              <div className="inline-flex items-center gap-1 text-[10px] text-nm-text-muted">
                <span>Clean / Dirty</span>
                <LearnTermButton term="Clean Price" />
              </div>
              <div className="text-sm font-semibold text-nm-text-primary">
                {v.cleanPrice !== null ? `₹${v.cleanPrice.toFixed(2)}` : '—'}
              </div>
              <div className="text-[10px] text-nm-text-muted">
                Dirty {v.dirtyPrice !== null ? `₹${v.dirtyPrice.toFixed(2)}` : '—'}
              </div>
            </div>
            <div className="border-t pt-2 min-[375px]:border-t-0 min-[375px]:pt-0 min-[375px]:border-l border-nm-border-subtle min-[375px]:pl-3">
              <div className="inline-flex items-center gap-1 text-[10px] text-nm-text-muted">
                <span>Mod. Duration</span>
                <LearnTermButton term="Modified Duration" />
              </div>
              <div className="text-sm font-semibold text-nm-text-primary">
                {v.modifiedDurationYears !== null ? `${v.modifiedDurationYears.toFixed(2)} yrs` : '—'}
              </div>
              <div className="text-[10px] text-nm-text-muted">
                Spread {v.creditSpreadBps !== null ? `${v.creditSpreadBps} bps` : '—'}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <ProvenanceStrip provenance={s.provenance} />
          </div>
          <AskNorthManAiButton
            context={{
              sourcePage: 'Debt Security Dossier',
              assetClass: 'debt',
              market: 'india',
              symbolOrId: s.isin,
              label: s.name,
              suggestedPrompt: `Analyze debt security ${s.isin} (${s.name}): clean/dirty DCF price, YTM %, modified duration, convexity, DV01, and ±100 bps rate shock sensitivity.`,
            }}
          />
        </div>
      </section>

      {/* Core Bond Metrics Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {[
          ['Coupon Rate', s.couponRatePct !== null ? `${s.couponRatePct.toFixed(2)}%` : '0.00% (Zero)'],
          ['Maturity Date', s.maturityDate ?? 'UNAVAILABLE'],
          ['Accrued Interest', v.accruedInterest !== null ? `₹${v.accruedInterest.toFixed(2)}` : '—'],
          ['Current Yield', v.currentYieldPct !== null ? `${v.currentYieldPct.toFixed(2)}%` : '—'],
          ['Macaulay Duration', v.macaulayDurationYears !== null ? `${v.macaulayDurationYears.toFixed(2)} yrs` : '—'],
          ['Convexity / DV01', `${v.convexity ?? '—'} / ${v.dv01Per100?.toFixed(3) ?? '—'}`],
        ].map(([label, val]) => (
          <div key={label} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
            <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
              <span>{label}</span>
              <LearnTermButton term={label === 'Convexity / DV01' ? 'DV01' : label} />
            </div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-nm-text-primary">{val}</div>
          </div>
        ))}
      </section>

      {/* Interactive Settlement & YTM Bond Pricer */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
              <Calculator className="h-4 w-4 text-nm-green" />
              <span>Interactive Bond Valuation &amp; Cash-Flow Pricer</span>
            </h2>
            <p className="text-xs text-nm-text-muted">{v.valuationMethodNote}</p>
          </div>
          <ProvenanceTag status={v.priceProvenanceStatus} />
        </div>

        <form onSubmit={handleRecalculate} className="grid grid-cols-1 gap-3 sm:grid-cols-5 items-end">
          <div>
            <label className="block text-[11px] text-nm-text-secondary mb-1">Solve From</label>
            <select
              value={calcMode}
              onChange={(e) => setCalcMode(e.target.value as 'ytm' | 'price')}
              className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
            >
              <option value="ytm">Target YTM (%) → Price</option>
              <option value="price">Clean Price (₹) → Exact YTM</option>
            </select>
          </div>

          {calcMode === 'ytm' ? (
            <div>
              <label className="block text-[11px] text-nm-text-secondary mb-1">Target YTM (%)</label>
              <input
                type="number"
                step="0.01"
                value={targetYtmInput}
                onChange={(e) => setTargetYtmInput(e.target.value)}
                className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-3 font-mono text-xs text-nm-text-primary"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] text-nm-text-secondary mb-1">Clean Price (₹ per FV)</label>
              <input
                type="number"
                step="0.01"
                value={cleanPriceInput}
                onChange={(e) => setCleanPriceInput(e.target.value)}
                className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-3 font-mono text-xs text-nm-text-primary"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] text-nm-text-secondary mb-1">Settlement Date</label>
            <input
              type="date"
              value={settlementDate}
              onChange={(e) => setSettlementDate(e.target.value)}
              className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary"
            />
          </div>

          <div>
            <label className="block text-[11px] text-nm-text-secondary mb-1">Day Count</label>
            <select
              value={dayCount}
              onChange={(e) => setDayCount(e.target.value as DayCountConvention)}
              className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary"
            >
              <option value="ACT/365">ACT/365</option>
              <option value="ACT/ACT">ACT/ACT</option>
              <option value="30/360">30/360</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={repricing}
            className="h-9 rounded bg-nm-green px-4 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 cursor-pointer"
          >
            {repricing ? 'Calculating...' : 'Recalculate DCF'}
          </button>
        </form>
      </section>

      {/* Yield Shock Scenarios & Cash Flow Schedule */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
          <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
              Yield Shock Sensitivity (±25 / ±50 / ±100 bps)
            </h2>
            <ProvenanceTag status="ESTIMATED" />
          </div>
          <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
            <table className="w-full min-w-[420px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted">
                  <th className="py-2 px-3">Parallel Shift</th>
                  <th className="py-2 px-3 text-right">Shocked Yield</th>
                  <th className="py-2 px-3 text-right">Est. Clean Price</th>
                  <th className="py-2 px-3 text-right">Price Δ (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                {scenarios.map((sc) => (
                  <tr key={sc.shockBps}>
                    <td className="py-2 px-3 text-nm-text-primary">{sc.label}</td>
                    <td className="py-2 px-3 text-right text-nm-text-secondary">{sc.newYieldPct.toFixed(2)}%</td>
                    <td className="py-2 px-3 text-right text-nm-text-primary">₹{sc.estimatedCleanPrice.toFixed(2)}</td>
                    <td
                      className={cn(
                        'py-2 px-3 text-right font-semibold',
                        sc.priceChangePct >= 0 ? 'text-nm-green' : 'text-nm-red'
                      )}
                    >
                      {sc.priceChangePct > 0 ? '+' : ''}
                      {sc.priceChangePct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <HorizontalBarBreakdown
          title="Scheduled Cash Flows (Upcoming Payouts)"
          subtitle="Undiscounted coupon & principal redemption stream per unit face value"
          valueSuffix=""
          color={chartPalette.green}
          items={cashFlows.slice(0, 8).map((cf) => ({
            label: `${cf.date} (${cf.label})`,
            value: cf.totalCashFlow,
            displayRight: `₹${cf.totalCashFlow.toFixed(2)}`,
          }))}
        />
      </div>

      {/* Issuer Credit & Financial Health */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Issuer Credit &amp; Balance-Sheet Profile ({issuerCredit.issuerName})
            </h2>
            <p className="text-xs text-nm-text-muted">{issuerCredit.note}</p>
          </div>
          <ProvenanceTag status={issuerCredit.status} />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-nm-text-muted font-sans">Linked Equity</div>
            <div className="mt-1 text-nm-blue">
              {issuerCredit.linkedEquitySymbol ? (
                <Link to={`/stocks/${issuerCredit.linkedEquitySymbol}`} className="hover:underline">
                  {issuerCredit.linkedEquitySymbol}
                </Link>
              ) : (
                '—'
              )}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-nm-text-muted font-sans">Debt / Equity</div>
            <div className="mt-1 text-nm-text-primary">
              {issuerCredit.debtToEquity !== null ? `${issuerCredit.debtToEquity}x` : 'UNAVAILABLE'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-nm-text-muted font-sans">Interest Coverage</div>
            <div className="mt-1 text-nm-text-primary">
              {issuerCredit.interestCoverage !== null ? `${issuerCredit.interestCoverage}x` : 'UNAVAILABLE'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-nm-text-muted font-sans">Issuer ROE</div>
            <div className="mt-1 text-nm-text-primary">
              {issuerCredit.roePct !== null ? `${issuerCredit.roePct}%` : 'UNAVAILABLE'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-nm-text-muted font-sans">Operating Margin</div>
            <div className="mt-1 text-nm-text-primary">
              {issuerCredit.operatingMarginPct !== null ? `${issuerCredit.operatingMarginPct}%` : 'UNAVAILABLE'}
            </div>
          </div>
        </div>
      </section>

      <MultiAssetRiskRayPanel assessment={detail.riskRay} />
      <MultiAssetSharkLensPanel panel={detail.sharkLens} />

      {comparableBonds.length > 0 && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-nm-text-primary">Same-Category Peer ISINs</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {comparableBonds.map((peer) => (
              <Link
                key={peer.isin}
                to={`/asset-intelligence/debt/${encodeURIComponent(peer.isin)}`}
                className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 hover:border-nm-blue/50 transition-colors"
              >
                <div className="font-mono text-xs text-nm-blue">{peer.isin}</div>
                <div className="text-xs font-medium text-nm-text-primary truncate mt-0.5">{peer.name}</div>
                <div className="text-[11px] text-nm-text-muted mt-1 font-mono">
                  Coupon {peer.couponRatePct ?? 0}% · Mat {peer.maturityDate ?? '—'}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
