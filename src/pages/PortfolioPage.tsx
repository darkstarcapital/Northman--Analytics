import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Plus, Trash2 } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import { isQuoteNewerOrEqual } from '../lib/liveQuotePipeline';
import { fetchStockResearchProfile } from '../hooks/useEquityData';
import {
  formatINR,
  formatSignedNumber,
  formatSignedPercent,
} from '../utils/formatters';
import { calculatePortfolioMetrics } from '../utils/marketMath';
import { DonutBreakdown } from '../components/ui/DonutBreakdown';
import { EmptyStatePanel } from '../components/ui/StateViews';
import { cn } from '../utils/cn';

const PALETTE = ['#00D084', '#3185FF', '#F5B942', '#A0A5AC', '#686E76'];

export function PortfolioPage() {
  const { allConstituents, liveQuotesBySymbol, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const [showForm, setShowForm] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState(allConstituents[0]?.symbol ?? 'HAL');
  const [quantityStr, setQuantityStr] = useState('');
  const [avgPriceStr, setAvgPriceStr] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [extraCatalog, setExtraCatalog] = useState<
    Record<string, { price: number; changePercent: number; sector: string; lastUpdated?: string | null }>
  >({});

  // Hydrate any portfolio holdings outside NorthMan index constituents via /api/stocks/:id (Upstox V3 first)
  useEffect(() => {
    const constituentSet = new Set(allConstituents.map((c) => c.symbol.toUpperCase()));
    const missing = workspace.holdings
      .map((h) => h.symbol.toUpperCase())
      .filter((sym) => !constituentSet.has(sym) && !extraCatalog[sym]);
    if (missing.length === 0) return;

    const uniqueMissing = Array.from(new Set(missing));
    void Promise.allSettled(
      uniqueMissing.map(async (sym) => {
        const p = await fetchStockResearchProfile(sym);
        return { sym, p };
      })
    ).then((results) => {
      const next: Record<string, { price: number; changePercent: number; sector: string; lastUpdated?: string | null }> = {};
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        const { sym, p } = r.value;
        if (p.marketMetrics.price !== null) {
          next[sym] = {
            price: p.marketMetrics.price,
            changePercent: p.marketMetrics.changePercent ?? 0,
            sector: p.security.sector || 'Broad Listed Equities',
            lastUpdated: p.marketMetrics.lastUpdated,
          };
        }
      }
      if (Object.keys(next).length > 0) {
        setExtraCatalog((prev) => ({ ...prev, ...next }));
      }
    });
  }, [workspace.holdings, allConstituents, extraCatalog]);

  const marketCatalog = useMemo(() => {
    const map: Record<string, { price: number; changePercent: number; sector: string; lastUpdated?: string | null }> = {
      ...extraCatalog,
    };
    for (const c of allConstituents) {
      map[c.symbol] = {
        price: c.price,
        changePercent: c.changePercent,
        sector: c.sector,
        lastUpdated: map[c.symbol]?.lastUpdated ?? null,
      };
    }
    for (const [sym, tick] of Object.entries(liveQuotesBySymbol)) {
      if (map[sym] && isQuoteNewerOrEqual(map[sym].lastUpdated, tick)) {
        map[sym] = {
          ...map[sym],
          price: tick.price,
          changePercent: tick.changePercent ?? map[sym].changePercent,
          lastUpdated: tick.sourceTimestamp ?? map[sym].lastUpdated,
        };
      }
    }
    return map;
  }, [allConstituents, extraCatalog, liveQuotesBySymbol]);

  const summary = useMemo(
    () => calculatePortfolioMetrics(workspace.holdings, marketCatalog),
    [workspace.holdings, marketCatalog]
  );

  const allocationSlices = useMemo(
    () =>
      summary.sectorAllocation.map((s, idx) => ({
        name: s.sector,
        weight: Number(s.weight.toFixed(1)),
        color: PALETTE[idx % PALETTE.length],
      })),
    [summary.sectorAllocation]
  );

  const handleSymbolPick = (sym: string) => {
    setSelectedSymbol(sym);
    const match = allConstituents.find((c) => c.symbol === sym);
    if (match && !avgPriceStr) {
      setAvgPriceStr(String(match.price));
    }
  };

  const handleAddHolding = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const qty = Number(quantityStr);
    const avg = Number(avgPriceStr);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Enter a valid positive share quantity.');
      return;
    }
    if (!Number.isFinite(avg) || avg <= 0) {
      setFormError('Enter a valid positive average buy price.');
      return;
    }
    const found = allConstituents.find((c) => c.symbol === selectedSymbol);
    workspace.addHolding({
      symbol: selectedSymbol,
      name: found?.name ?? selectedSymbol,
      quantity: qty,
      avgPrice: avg,
    });
    setQuantityStr('');
    setAvgPriceStr('');
    setShowForm(false);
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex flex-col gap-3 border-b border-nm-border-subtle pb-4 md:pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Portfolio
          </h1>
          <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
            Holdings valuation, cost basis tracking, and sector allocation stored locally in your workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowForm((v) => !v);
            setFormError(null);
            const match = allConstituents.find((c) => c.symbol === selectedSymbol);
            if (match && !avgPriceStr) setAvgPriceStr(String(match.price));
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-nm-green px-3.5 min-h-[44px] md:min-h-0 md:py-2 w-full sm:w-auto text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showForm ? 'Close Form' : 'Add Holding'}</span>
        </button>
      </section>

      {showForm && (
        <form
          onSubmit={handleAddHolding}
          className="rounded-md border border-nm-border bg-nm-bg-card p-4 md:p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">Log Portfolio Position</h2>
            <span className="text-[11px] text-nm-text-muted">Saved locally · No trade execution</span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="portfolio-symbol"
                className="block text-xs font-medium text-nm-text-secondary mb-1.5"
              >
                Security
              </label>
              <select
                id="portfolio-symbol"
                value={selectedSymbol}
                onChange={(e) => handleSymbolPick(e.target.value)}
                className="h-11 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-base md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
              >
                {allConstituents.map((c) => (
                  <option key={`${c.indexId}-${c.symbol}`} value={c.symbol}>
                    {c.symbol} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="portfolio-qty"
                className="block text-xs font-medium text-nm-text-secondary mb-1.5"
              >
                Quantity (Shares)
              </label>
              <input
                id="portfolio-qty"
                type="number"
                step="any"
                min="0.01"
                value={quantityStr}
                onChange={(e) => setQuantityStr(e.target.value)}
                placeholder="e.g. 25"
                className="h-11 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary px-3 font-mono text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="portfolio-avg"
                className="block text-xs font-medium text-nm-text-secondary mb-1.5"
              >
                Avg. Buy Price (₹)
              </label>
              <input
                id="portfolio-avg"
                type="number"
                step="any"
                min="0.01"
                value={avgPriceStr}
                onChange={(e) => setAvgPriceStr(e.target.value)}
                placeholder="e.g. 1420.00"
                className="h-11 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary px-3 font-mono text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <div className="text-xs text-nm-red" role="alert">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-md border border-nm-border bg-nm-bg-secondary px-3.5 min-h-[44px] md:min-h-0 md:py-1.5 text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-nm-green px-4 min-h-[44px] md:min-h-0 md:py-1.5 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 cursor-pointer"
            >
              Save Holding
            </button>
          </div>
        </form>
      )}

      {summary.holdingsCount === 0 ? (
        <EmptyStatePanel
          icon={<Briefcase className="h-5 w-5" />}
          title="No holdings recorded yet"
          description="Your NorthMan portfolio starts clean with no fabricated positions. Add your equity holdings to compute invested value, current market valuation, P&L, and sector exposure."
          action={
            <button
              type="button"
              onClick={() => {
                setShowForm(true);
                const match = allConstituents.find((c) => c.symbol === selectedSymbol);
                if (match && !avgPriceStr) setAvgPriceStr(String(match.price));
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-4 min-h-[44px] md:min-h-0 md:py-2 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add First Holding</span>
            </button>
          }
        />
      ) : (
        <>
          {/* Summary Strip */}
          <section className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4">
              <div className="text-xs text-nm-text-muted">Total Invested</div>
              <div className="mt-1 font-mono text-lg md:text-xl font-semibold tabular-nums text-nm-text-primary">
                {formatINR(summary.totalInvested, 2, numFmt)}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4">
              <div className="text-xs text-nm-text-muted">Current Market Value</div>
              <div className="mt-1 font-mono text-lg md:text-xl font-semibold tabular-nums text-nm-text-primary">
                {formatINR(summary.currentValue, 2, numFmt)}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4">
              <div className="text-xs text-nm-text-muted">Total Gain / Loss</div>
              <div
                className={cn(
                  'mt-1 font-mono text-lg md:text-xl font-semibold tabular-nums',
                  summary.totalPnlAbs >= 0 ? 'text-nm-green' : 'text-nm-red'
                )}
              >
                {formatSignedNumber(summary.totalPnlAbs, 2, numFmt)}
              </div>
              <div
                className={cn(
                  'font-mono text-xs tabular-nums',
                  summary.totalPnlPercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                )}
              >
                {formatSignedPercent(summary.totalPnlPercent)}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4">
              <div className="text-xs text-nm-text-muted">Day&apos;s MTM P&amp;L</div>
              <div
                className={cn(
                  'mt-1 font-mono text-lg md:text-xl font-semibold tabular-nums',
                  summary.dayPnlAbs >= 0 ? 'text-nm-green' : 'text-nm-red'
                )}
              >
                {formatSignedNumber(summary.dayPnlAbs, 2, numFmt)}
              </div>
              <div className="text-xs text-nm-text-muted">
                {summary.holdingsCount} active position{summary.holdingsCount === 1 ? '' : 's'}
              </div>
            </div>
          </section>

          {/* Holdings List (Mobile Cards < md, Desktop Table >= md) + Sector Allocation */}
          <section className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12 items-start">
            {/* Mobile Structured Holding Cards (< md) */}
            <div className="md:hidden space-y-3">
              {summary.valuations.map((row) => (
                <div
                  key={`mob-${row.id}`}
                  className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/research?symbol=${encodeURIComponent(row.symbol)}`}
                      className="min-w-0"
                    >
                      <div className="font-mono text-sm font-semibold text-nm-text-primary">
                        {row.symbol}
                      </div>
                      <div className="truncate text-[11px] text-nm-text-muted">{row.name}</div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => workspace.removeHolding(row.id)}
                      aria-label={`Remove ${row.symbol} holding`}
                      className="inline-flex h-11 w-11 -mr-1 -mt-1 items-center justify-center rounded border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-red cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-nm-border-subtle pt-2 text-xs">
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">Qty · Avg</div>
                      <div className="font-mono tabular-nums text-nm-text-primary">
                        {row.quantity} @ {formatINR(row.avgPrice, 0, numFmt)}
                      </div>
                      <div className="text-[10px] font-mono text-nm-text-muted">
                        LTP {formatINR(row.currentPrice, 2, numFmt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">Value</div>
                      <div className="font-mono tabular-nums font-medium text-nm-text-primary">
                        {formatINR(row.currentValue, 2, numFmt)}
                      </div>
                      <div className="text-[10px] font-mono text-nm-text-muted">
                        Wt {row.allocationPercent.toFixed(1)}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-[0.04em] text-nm-text-muted">P&amp;L</div>
                      <div
                        className={cn(
                          'font-mono tabular-nums font-medium',
                          row.pnlAbs >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        {formatSignedNumber(row.pnlAbs, 0, numFmt)}
                      </div>
                      <div
                        className={cn(
                          'text-[10px] font-mono tabular-nums',
                          row.pnlAbs >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        {formatSignedPercent(row.pnlPercent)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block xl:col-span-8 overflow-x-auto rounded-md border border-nm-border-subtle bg-nm-bg-card">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                    <th className="py-2.5 px-3.5">Holding</th>
                    <th className="py-2.5 px-3.5 text-right">Qty</th>
                    <th className="py-2.5 px-3.5 text-right">Avg. Price</th>
                    <th className="py-2.5 px-3.5 text-right">Current</th>
                    <th className="py-2.5 px-3.5 text-right">Value</th>
                    <th className="py-2.5 px-3.5 text-right">P&amp;L</th>
                    <th className="py-2.5 px-3.5 text-right">Weight</th>
                    <th className="py-2.5 px-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle text-[13px]">
                  {summary.valuations.map((row) => (
                    <tr key={row.id} className="hover:bg-nm-bg-hover/70">
                      <td className="py-2.5 px-3.5">
                        <Link
                          to={`/research?symbol=${encodeURIComponent(row.symbol)}`}
                          className="font-mono text-xs font-semibold text-nm-text-primary hover:text-nm-green"
                        >
                          {row.symbol}
                        </Link>
                        <div className="text-[11px] text-nm-text-muted truncate max-w-[160px]">
                          {row.name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-nm-text-primary">
                        {row.quantity}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-nm-text-secondary">
                        {formatINR(row.avgPrice, 2, numFmt)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-nm-text-primary">
                        {formatINR(row.currentPrice, 2, numFmt)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-medium text-nm-text-primary">
                        {formatINR(row.currentValue, 2, numFmt)}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3.5 text-right font-mono tabular-nums',
                          row.pnlAbs >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        <div>{formatSignedNumber(row.pnlAbs, 2, numFmt)}</div>
                        <div className="text-[11px]">{formatSignedPercent(row.pnlPercent)}</div>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-nm-text-secondary">
                        {row.allocationPercent.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => workspace.removeHolding(row.id)}
                          aria-label={`Remove ${row.symbol} holding`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-red hover:border-nm-red/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="xl:col-span-4 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5">
              <h2 className="text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2.5 mb-4">
                Sector Allocation
              </h2>
              <DonutBreakdown
                slices={allocationSlices}
                centerValue={summary.holdingsCount}
                centerLabel="Holdings"
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
