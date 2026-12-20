import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckSquare, GitCompare, Search, Square } from 'lucide-react';
import type { EtfSummary } from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { cn } from '../../utils/cn';

interface EtfDirectoryResponse {
  totalEtfs: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: EtfSummary[];
  facets: { categories: string[] };
}

export function EtfsDirectoryPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<EtfDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [compareSymbols, setCompareSymbols] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      const sp = new URLSearchParams({
        q: query.trim(),
        category,
        page: String(page),
        pageSize: '25',
      });
      fetch(`/api/multi-asset/etfs?${sp.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? (r.json() as Promise<EtfDirectoryResponse>) : null))
        .then((res) => {
          if (res && !controller.signal.aborted) setData(res);
        })
        .catch((err) => {
          if ((err as Error)?.name === 'AbortError') return;
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, category, page]);

  const toggleCompare = (sym: string) => {
    setCompareSymbols((prev) => {
      if (prev.includes(sym)) return prev.filter((s) => s !== sym);
      if (prev.length >= 5) return prev;
      return [...prev, sym];
    });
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
            ETF Research &amp; Liquidity Screener
          </h1>
          <p className="mt-1 max-w-3xl text-xs md:text-sm text-nm-text-secondary">
            Exchange-traded funds across equity, sectoral, debt/gilt, gold/silver, and international indices — comparing live/delayed Market Price strictly against Official AMFI NAV.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ProvenanceTag status="DELAYED" />
          <span className="text-xs font-mono text-nm-text-muted">
            {data ? `${data.totalEtfs} NSE Listed ETFs` : 'Loading catalog...'}
          </span>
        </div>
      </section>

      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-nm-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search ETF symbol (NIFTYBEES), ISIN (INF...), or AMC..."
              className="h-10 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-sm md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['All', ...(data?.facets.categories ?? ['Broad Equity', 'Sectoral / Thematic', 'Debt / Liquid / Gilt', 'Commodity (Gold / Silver)', 'International'])].map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    setPage(1);
                  }}
                  className={cn(
                    'rounded border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap',
                    category === cat
                      ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                      : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
                  )}
                >
                  {cat}
                </button>
              )
            )}
          </div>
        </div>

        {compareSymbols.length > 0 && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/asset-intelligence/etfs/${encodeURIComponent(compareSymbols[0])}?compare=${encodeURIComponent(
                    compareSymbols.join(',')
                  )}`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-3 py-1.5 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer whitespace-nowrap"
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span>Compare ETFs ({compareSymbols.length}/5)</span>
            </button>
          </div>
        )}
      </section>

      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 text-xs text-nm-text-secondary">
          <span>{loading ? 'Loading ETFs...' : `${data?.totalMatching ?? 0} matching ETFs`}</span>
          {data && data.totalPages > 1 && (
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-nm-border px-2 py-0.5 disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span>
                Page {page} / {data.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="rounded border border-nm-border px-2 py-0.5 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Mobile ETF Rows (< md) */}
        <div className="md:hidden divide-y divide-nm-border-subtle">
          {(data?.items ?? []).map((item) => {
            const checked = compareSymbols.includes(item.symbol);
            return (
              <div key={`mob-${item.isin}`} className="flex items-start gap-2.5 p-3.5">
                <button
                  type="button"
                  onClick={() => toggleCompare(item.symbol)}
                  aria-label={`Select ${item.symbol}`}
                  className="inline-flex min-h-[40px] min-w-[36px] items-center justify-center text-nm-text-secondary hover:text-nm-green shrink-0 cursor-pointer"
                >
                  {checked ? <CheckSquare className="h-4 w-4 text-nm-green" /> : <Square className="h-4 w-4" />}
                </button>
                <Link
                  to={`/asset-intelligence/etfs/${encodeURIComponent(item.symbol)}`}
                  className="min-w-0 flex-1 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className="text-[13px] font-semibold text-nm-blue">{item.symbol}</span>
                        <span className="text-[10px] text-nm-text-muted truncate">{item.category}</span>
                      </div>
                      <div className="text-xs font-medium text-nm-text-primary truncate">{item.name}</div>
                      <div className="text-[10.5px] text-nm-text-muted truncate">{item.underlyingBenchmark}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-[13px] font-semibold text-nm-text-primary">
                        {item.marketPrice !== null ? `₹${item.marketPrice.toFixed(2)}` : '—'}
                      </div>
                      {item.changePercent !== null && (
                        <div className={item.changePercent >= 0 ? 'text-[10.5px] text-nm-green' : 'text-[10.5px] text-nm-red'}>
                          {item.changePercent > 0 ? '+' : ''}
                          {item.changePercent.toFixed(2)}%
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-nm-text-muted">
                    <span>
                      NAV {item.officialNav !== null ? `₹${item.officialNav.toFixed(2)}` : '—'}
                      {' · '}
                      <span
                        className={cn(
                          item.premiumDiscountPct === null
                            ? 'text-nm-text-muted'
                            : Math.abs(item.premiumDiscountPct) <= 0.35
                              ? 'text-nm-green'
                              : 'text-nm-amber'
                        )}
                      >
                        P/D{' '}
                        {item.premiumDiscountPct !== null
                          ? `${item.premiumDiscountPct > 0 ? '+' : ''}${item.premiumDiscountPct.toFixed(2)}%`
                          : '—'}
                      </span>
                    </span>
                    <span>Vol {item.volume !== null ? item.volume.toLocaleString('en-IN') : '—'}</span>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>

        {/* Desktop Table (>= md, preserved) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2.5 px-3 w-10">Cmp</th>
                <th className="py-2.5 px-3">Symbol / ISIN</th>
                <th className="py-2.5 px-3">ETF Name &amp; Benchmark</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Market Price</th>
                <th className="py-2.5 px-3 text-right">Official NAV</th>
                <th className="py-2.5 px-3 text-right">Prem / Disc</th>
                <th className="py-2.5 px-3 text-right">Day Vol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {(data?.items ?? []).map((item) => {
                const checked = compareSymbols.includes(item.symbol);
                return (
                  <tr key={item.isin} className="hover:bg-nm-bg-hover/70">
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => toggleCompare(item.symbol)}
                        aria-label={`Select ${item.symbol}`}
                        className="text-nm-text-secondary hover:text-nm-green cursor-pointer"
                      >
                        {checked ? <CheckSquare className="h-4 w-4 text-nm-green" /> : <Square className="h-4 w-4" />}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <Link
                        to={`/asset-intelligence/etfs/${encodeURIComponent(item.symbol)}`}
                        className="font-semibold text-nm-blue hover:underline"
                      >
                        {item.symbol}
                      </Link>
                      <div className="text-[10px] text-nm-text-muted">{item.isin}</div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[300px]">
                      <Link
                        to={`/asset-intelligence/etfs/${encodeURIComponent(item.symbol)}`}
                        className="font-medium text-nm-text-primary hover:text-nm-green block truncate"
                      >
                        {item.name}
                      </Link>
                      <div className="text-[11px] text-nm-text-muted truncate">
                        Index: {item.underlyingBenchmark}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-nm-text-secondary whitespace-nowrap">{item.category}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-nm-text-primary">
                        {item.marketPrice !== null ? `₹${item.marketPrice.toFixed(2)}` : '—'}
                      </div>
                      {item.changePercent !== null && (
                        <div className={item.changePercent >= 0 ? 'text-[10px] text-nm-green' : 'text-[10px] text-nm-red'}>
                          {item.changePercent > 0 ? '+' : ''}
                          {item.changePercent.toFixed(2)}%
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {item.officialNav !== null ? `₹${item.officialNav.toFixed(2)}` : '—'}
                      <div className="text-[10px] text-nm-text-muted">{item.officialNavDate ?? ''}</div>
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-3 text-right font-mono tabular-nums',
                        item.premiumDiscountPct === null
                          ? 'text-nm-text-muted'
                          : Math.abs(item.premiumDiscountPct) <= 0.35
                            ? 'text-nm-green'
                            : 'text-nm-amber'
                      )}
                    >
                      {item.premiumDiscountPct !== null
                        ? `${item.premiumDiscountPct > 0 ? '+' : ''}${item.premiumDiscountPct.toFixed(2)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {item.volume !== null ? item.volume.toLocaleString('en-IN') : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
