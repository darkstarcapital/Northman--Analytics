import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import {
  computeEnterpriseValueCr,
  computeEvEbitda,
  computeListingGainPct,
  computePbRatio,
  computePeRatio,
  computePostIssueMarketCapCr,
  reconcileFreshAndOfs,
} from '../../utils/ipoCalculations';

function num(val: string): number | null {
  if (!val.trim()) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function IpoCalculatorPanel() {
  const [issuePrice, setIssuePrice] = useState('');
  const [postSharesCr, setPostSharesCr] = useState('');
  const [eps, setEps] = useState('');
  const [bookValuePerShare, setBookValuePerShare] = useState('');
  const [totalDebtCr, setTotalDebtCr] = useState('');
  const [cashCr, setCashCr] = useState('');
  const [ebitdaCr, setEbitdaCr] = useState('');
  const [totalIssueCr, setTotalIssueCr] = useState('');
  const [freshCr, setFreshCr] = useState('');
  const [ofsCr, setOfsCr] = useState('');
  const [listingOpen, setListingOpen] = useState('');

  const results = useMemo(() => {
    const p = num(issuePrice);
    const shares = num(postSharesCr);
    const mcap = computePostIssueMarketCapCr(p, shares);
    const pe = computePeRatio(p, num(eps));
    const pb = computePbRatio(p, num(bookValuePerShare));
    const ev = computeEnterpriseValueCr(mcap, num(totalDebtCr), num(cashCr));
    const evEbitda = computeEvEbitda(ev.value, num(ebitdaCr));
    const freshOfs = reconcileFreshAndOfs(num(totalIssueCr), num(freshCr), num(ofsCr));
    const listingGain = computeListingGainPct(num(listingOpen), p);
    return { mcap, pe, pb, ev, evEbitda, freshOfs, listingGain };
  }, [
    issuePrice,
    postSharesCr,
    eps,
    bookValuePerShare,
    totalDebtCr,
    cashCr,
    ebitdaCr,
    totalIssueCr,
    freshCr,
    ofsCr,
    listingOpen,
  ]);

  const inputCls =
    'h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none';

  return (
    <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-nm-border-subtle pb-3">
        <div>
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
            <Calculator className="h-4 w-4 text-nm-blue" />
            <span>Interactive RHP Valuation &amp; Reconciliation Calculator</span>
          </h2>
          <p className="mt-0.5 text-xs text-nm-text-secondary">
            Enter verified figures directly from any official DRHP/RHP PDF to run deterministic calculations locally in your browser. Nothing is stored or uploaded.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIssuePrice('');
            setPostSharesCr('');
            setEps('');
            setBookValuePerShare('');
            setTotalDebtCr('');
            setCashCr('');
            setEbitdaCr('');
            setTotalIssueCr('');
            setFreshCr('');
            setOfsCr('');
            setListingOpen('');
          }}
          className="text-xs text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
        >
          Clear inputs
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Issue Price (₹)</span>
            <input type="number" value={issuePrice} onChange={(e) => setIssuePrice(e.target.value)} placeholder="e.g. 70" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Post-Issue Shares (Cr)</span>
            <input type="number" value={postSharesCr} onChange={(e) => setPostSharesCr(e.target.value)} placeholder="e.g. 832.85" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">EPS (₹)</span>
            <input type="number" value={eps} onChange={(e) => setEps(e.target.value)} placeholder="Can be negative" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Book Value / Sh (₹)</span>
            <input type="number" value={bookValuePerShare} onChange={(e) => setBookValuePerShare(e.target.value)} placeholder="NAV per share" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Total Debt (₹ Cr)</span>
            <input type="number" value={totalDebtCr} onChange={(e) => setTotalDebtCr(e.target.value)} placeholder="Optional" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Cash &amp; Equiv. (₹ Cr)</span>
            <input type="number" value={cashCr} onChange={(e) => setCashCr(e.target.value)} placeholder="Optional" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">EBITDA (₹ Cr)</span>
            <input type="number" value={ebitdaCr} onChange={(e) => setEbitdaCr(e.target.value)} placeholder="Optional" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Total Issue (₹ Cr)</span>
            <input type="number" value={totalIssueCr} onChange={(e) => setTotalIssueCr(e.target.value)} placeholder="Optional" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Fresh Issue (₹ Cr)</span>
            <input type="number" value={freshCr} onChange={(e) => setFreshCr(e.target.value)} placeholder="0 if 100% OFS" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">OFS Component (₹ Cr)</span>
            <input type="number" value={ofsCr} onChange={(e) => setOfsCr(e.target.value)} placeholder="Optional" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-nm-text-muted">Listing Open (₹)</span>
            <input type="number" value={listingOpen} onChange={(e) => setListingOpen(e.target.value)} placeholder="For return check" className={inputCls} />
          </label>
        </div>

        <div className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2.5 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-nm-text-muted">
            Calculated Outputs (Deterministic)
          </div>
          <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
              <div className="font-sans text-[10px] text-nm-text-muted">Post-Issue Market Cap</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {results.mcap !== null ? `₹${results.mcap.toLocaleString('en-IN')} Cr` : '—'}
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
              <div className="font-sans text-[10px] text-nm-text-muted">P/E Ratio</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {results.pe.value !== null ? `${results.pe.value}x` : 'N/M / —'}
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
              <div className="font-sans text-[10px] text-nm-text-muted">P/B Ratio</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {results.pb.value !== null ? `${results.pb.value}x` : 'N/M / —'}
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2.5">
              <div className="font-sans text-[10px] text-nm-text-muted">EV / EBITDA</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {results.evEbitda.value !== null ? `${results.evEbitda.value}x` : 'N/M / —'}
              </div>
            </div>
          </div>

          <div className="space-y-1 border-t border-nm-border-subtle pt-2 text-[11px] text-nm-text-secondary">
            <div>
              <span className="font-medium text-nm-text-primary">Fresh vs OFS:</span>{' '}
              {results.freshOfs.freshPct !== null && results.freshOfs.ofsPct !== null
                ? `${results.freshOfs.freshPct}% Fresh / ${results.freshOfs.ofsPct}% OFS (${results.freshOfs.reconciled ? 'Reconciled' : `Diff ₹${results.freshOfs.differenceCr} Cr`})`
                : results.freshOfs.note}
            </div>
            <div>
              <span className="font-medium text-nm-text-primary">Listing Open Return:</span>{' '}
              {results.listingGain !== null
                ? `${results.listingGain > 0 ? '+' : ''}${results.listingGain.toFixed(2)}%`
                : 'Enter Issue Price and Listing Open Price'}
            </div>
            {num(eps) !== null && (num(eps) ?? 0) <= 0 && (
              <div className="text-nm-amber">{results.pe.note}</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
