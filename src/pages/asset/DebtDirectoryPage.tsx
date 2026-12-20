import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import type { DebtSecuritySummary } from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { cn } from '../../utils/cn';

interface DebtDirectoryResponse {
  counts: {
    totalIsinsIndexed: number;
    gsecCount: number;
    sdlCount: number;
    tbillCount: number;
    corporateBondCount: number;
    sgbCount: number;
  };
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: DebtSecuritySummary[];
  facets: { categories: string[] };
}

export function DebtDirectoryPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DebtDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);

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
      fetch(`/api/multi-asset/debt?${sp.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? (r.json() as Promise<DebtDirectoryResponse>) : null))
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
            Debt Securities Research (ISIN Master)
          </h1>
          <p className="mt-1 max-w-3xl text-xs md:text-sm text-nm-text-secondary">
            Indian G-Secs, SDLs, Treasury Bills, Sovereign Gold Bonds, and Corporate Bonds/NCDs — strictly keyed by ISIN so distinct maturities and seniorities never merge.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ProvenanceTag status="DISCLOSED" />
          <span className="text-xs font-mono text-nm-text-muted">
            {data ? `${data.counts.totalIsinsIndexed.toLocaleString('en-IN')} Active Debt ISINs` : 'Loading...'}
          </span>
        </div>
      </section>

      {data && (
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            ['G-Secs (Central)', data.counts.gsecCount, 'G-Sec'],
            ['Treasury Bills', data.counts.tbillCount, 'T-Bill'],
            ['Corporate Bonds / NCD', data.counts.corporateBondCount, 'Corporate Bond / NCD'],
            ['State Loans (SDLs)', data.counts.sdlCount, 'SDL'],
            ['Sovereign Gold Bonds', data.counts.sgbCount, 'Sovereign Gold Bond'],
          ].map(([label, cnt, catVal]) => (
            <button
              key={String(label)}
              type="button"
              onClick={() => {
                setCategory(String(catVal));
                setPage(1);
              }}
              className={cn(
                'rounded-md border p-3 text-left transition-colors cursor-pointer',
                category === catVal
                  ? 'border-nm-green/45 bg-nm-green/10'
                  : 'border-nm-border-subtle bg-nm-bg-card hover:border-nm-border'
              )}
            >
              <div className="text-[11px] text-nm-text-muted">{label}</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-nm-text-primary">
                {Number(cnt).toLocaleString('en-IN')}
              </div>
            </button>
          ))}
        </section>
      )}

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
              placeholder="Search ISIN (IN00..., INE053...), issuer (IRFC, GOI), or symbol..."
              className="h-10 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-sm md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['All', ...(data?.facets.categories ?? ['G-Sec', 'T-Bill', 'Corporate Bond / NCD', 'SDL', 'Sovereign Gold Bond'])].map(
              (c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCategory(c);
                    setPage(1);
                  }}
                  className={cn(
                    'rounded border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap',
                    category === c
                      ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                      : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
                  )}
                >
                  {c}
                </button>
              )
            )}
          </div>
        </div>
      </section>

      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 text-xs text-nm-text-secondary">
          <span>{loading ? 'Loading ISIN registry...' : `${data?.totalMatching.toLocaleString('en-IN') ?? 0} matching ISINs`}</span>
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
              <span>Page {page} / {data.totalPages}</span>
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

        {/* Mobile Debt ISIN Rows (< md) */}
        <div className="md:hidden divide-y divide-nm-border-subtle">
          {(data?.items ?? []).map((item) => (
            <Link
              key={`mob-${item.isin}`}
              to={`/asset-intelligence/debt/${encodeURIComponent(item.isin)}`}
              className="block p-3.5 space-y-1.5 active:bg-nm-bg-elevated hover:bg-nm-bg-hover/70"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono">
                    <span className="text-[12.5px] font-semibold text-nm-blue">{item.isin}</span>
                    <span className="text-[10px] text-nm-text-muted truncate">{item.category}</span>
                  </div>
                  <div className="text-[13px] font-medium text-nm-text-primary leading-snug line-clamp-2">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-nm-text-muted truncate">{item.issuerName}</div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-[13px] font-semibold text-nm-green">
                    {item.couponRatePct !== null ? `${item.couponRatePct.toFixed(2)}%` : '—'}
                  </div>
                  <div className="text-[10px] text-nm-text-muted">Coupon</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-nm-text-muted">
                <span>
                  Mat {item.maturityDate ?? '—'}
                  {item.remainingYears !== null ? ` (${item.remainingYears.toFixed(1)}y)` : ''}
                </span>
                <span>
                  FV ₹{item.faceValue.toLocaleString('en-IN')} · {item.creditRating ?? 'Undisclosed'}
                </span>
              </div>
            </Link>
          ))}
        </div>

        {/* Desktop Table (>= md, preserved) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2.5 px-3">ISIN</th>
                <th className="py-2.5 px-3">Security &amp; Issuer</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Coupon</th>
                <th className="py-2.5 px-3 text-right">Maturity</th>
                <th className="py-2.5 px-3 text-right">Tenor</th>
                <th className="py-2.5 px-3 text-right">Face Val</th>
                <th className="py-2.5 px-3 text-right">Rating / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {(data?.items ?? []).map((item) => (
                <tr key={item.isin} className="hover:bg-nm-bg-hover/70">
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                    <Link
                      to={`/asset-intelligence/debt/${encodeURIComponent(item.isin)}`}
                      className="font-semibold text-nm-blue hover:underline"
                    >
                      {item.isin}
                    </Link>
                    <div className="text-[10px] text-nm-text-muted">{item.exchangeSymbol}</div>
                  </td>
                  <td className="py-2.5 px-3 max-w-[300px]">
                    <Link
                      to={`/asset-intelligence/debt/${encodeURIComponent(item.isin)}`}
                      className="font-medium text-nm-text-primary hover:text-nm-green block truncate"
                    >
                      {item.name}
                    </Link>
                    <div className="text-[11px] text-nm-text-muted truncate">{item.issuerName}</div>
                  </td>
                  <td className="py-2.5 px-3 text-nm-text-secondary whitespace-nowrap">
                    <div>{item.category}</div>
                    <div className="text-[10px] text-nm-text-muted">{item.taxStatus}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-green">
                    {item.couponRatePct !== null ? `${item.couponRatePct.toFixed(2)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary whitespace-nowrap">
                    {item.maturityDate ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                    {item.remainingYears !== null ? `${item.remainingYears.toFixed(1)}y` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                    ₹{item.faceValue.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-[11px] text-nm-text-secondary whitespace-nowrap">
                    {item.creditRating ?? 'Undisclosed'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
