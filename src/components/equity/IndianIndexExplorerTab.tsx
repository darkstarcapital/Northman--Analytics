import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, Layers, Search } from 'lucide-react';
import { fetchIndianIndexDirectory } from '../../hooks/useEquityData';
import type {
  IndianIndexCategory,
  IndianIndexDirectoryResponse,
  IndianIndexSummary,
} from '../../types/global';
import {
  formatIndianNumber,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import { cn } from '../../utils/cn';
import { FeedStatusLabel } from '../ui/StatusText';

type SortKey = 'name' | 'lastValue' | 'changePercent' | 'constituentCount' | 'pe';

const CATEGORIES: Array<'All' | IndianIndexCategory> = [
  'All',
  'Broad Market',
  'Sectoral',
  'Thematic',
  'Strategy & Factor',
  'Volatility',
  'NorthMan Proprietary',
  'Fixed Income & Debt',
];

export function IndianIndexExplorerTab({
  numberFormat = 'indian',
}: {
  numberFormat?: 'indian' | 'international';
}) {
  const [data, setData] = useState<IndianIndexDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | IndianIndexCategory>('All');
  const [exchange, setExchange] = useState<'All' | 'NSE' | 'BSE' | 'NorthMan'>('All');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchIndianIndexDirectory(controller.signal)
      .then((res) => setData(res))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError('Unable to load Indian index directory right now.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const fmtNum = (v: number | null, d = 2) => {
    if (v === null || !Number.isFinite(v)) return 'Unavailable';
    return numberFormat === 'indian' ? formatIndianNumber(v, d) : formatInternationalNumber(v, d);
  };

  const filtered = useMemo<IndianIndexSummary[]>(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const rows = data.items.filter((idx) => {
      if (category !== 'All' && idx.category !== category) return false;
      if (exchange !== 'All' && idx.exchange !== exchange) return false;
      if (
        q &&
        !idx.name.toLowerCase().includes(q) &&
        !idx.symbol.toLowerCase().includes(q) &&
        !idx.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
      const va = a[sortBy];
      const vb = b[sortBy];
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va - vb) * dir;
    });

    return rows;
  }, [data, search, category, exchange, sortBy, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-nm-green" />
    ) : (
      <ArrowDown className="h-3 w-3 text-nm-green" />
    );
  };

  const targetHref = (idx: IndianIndexSummary) =>
    idx.isNorthManProprietary && idx.northmanId
      ? `/index/${idx.northmanId}`
      : `/markets/indices/${encodeURIComponent(idx.slug)}`;

  return (
    <div className="space-y-4">
      {/* Header Summary Bar */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <Layers className="h-4 w-4 text-nm-green" />
              <span>Indian Index Explorer</span>
            </div>
            <p className="mt-1 text-xs text-nm-text-secondary">
              NSE Broad Market, Sectoral, Thematic, Strategy, Volatility, NorthMan Benchmarks &amp; Fixed-Income Categories.
            </p>
          </div>

          {data && (
            <div className="grid grid-cols-3 gap-4 border-t lg:border-t-0 lg:border-l border-nm-border-subtle pt-3 lg:pt-0 lg:pl-5 text-xs font-mono tabular-nums">
              <div>
                <div className="text-[10px] font-sans text-nm-text-muted">Equity &amp; Vol</div>
                <div className="text-sm font-semibold text-nm-text-primary">{data.equityCount}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-nm-text-muted">Live Quoted</div>
                <div className="text-sm font-semibold text-nm-green">{data.liveQuotedCount}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-nm-text-muted">Debt / Fixed Inc.</div>
                <div className="text-sm font-semibold text-nm-text-secondary">{data.fixedIncomeCount}</div>
              </div>
            </div>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between pt-2 border-t border-nm-border-subtle">
          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search NIFTY, SENSEX, Sector, VIX..."
              aria-label="Search Indian indices"
              className="h-10 md:h-8 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-green focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exchange}
              onChange={(e) => setExchange(e.target.value as typeof exchange)}
              aria-label="Filter indices by exchange"
              className="h-10 md:h-8 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="All">All Providers</option>
              <option value="NSE">NSE Indices</option>
              <option value="BSE">BSE Indices</option>
              <option value="NorthMan">NorthMan Proprietary</option>
            </select>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                'rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                category === cat
                  ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-md border border-nm-border bg-nm-bg-card p-4 text-xs text-nm-red">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="h-80 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      ) : (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
          {/* Mobile Cards */}
          <div className="divide-y divide-nm-border-subtle md:hidden">
            {filtered.map((idx) => (
              <Link
                key={idx.slug}
                to={targetHref(idx)}
                className="block p-3.5 min-h-[64px] active:bg-nm-bg-elevated hover:bg-nm-bg-elevated/60 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-nm-text-primary truncate">{idx.name}</div>
                    <div className="text-[11px] font-mono text-nm-text-muted truncate">
                      {idx.symbol} · {idx.exchange} · {idx.category}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-[13px] font-semibold text-nm-text-primary">
                      {fmtNum(idx.lastValue)}
                    </div>
                    {idx.changePercent !== null ? (
                      <div
                        className={cn(
                          'text-[11px]',
                          idx.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        {formatSignedPercent(idx.changePercent)}
                      </div>
                    ) : (
                      <div className="text-[10px] text-nm-text-muted">Unavailable</div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-nm-text-muted">
                  <span>
                    {idx.constituentCount !== null ? `${idx.constituentCount} const.` : '—'}
                    {idx.week52Low !== null && idx.week52High !== null
                      ? ` · 52W ${fmtNum(idx.week52Low, 0)}–${fmtNum(idx.week52High, 0)}`
                      : ''}
                  </span>
                  {idx.status === 'unavailable' ? (
                    <span>Unavailable</span>
                  ) : (
                    <FeedStatusLabel status={idx.status} compact />
                  )}
                </div>
              </Link>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                    >
                      <span>Index Name</span>
                      <SortIcon col="name" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('lastValue')}
                      className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                    >
                      <span>Level</span>
                      <SortIcon col="lastValue" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('changePercent')}
                      className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                    >
                      <span>1D %</span>
                      <SortIcon col="changePercent" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('constituentCount')}
                      className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                    >
                      <span>Constituents</span>
                      <SortIcon col="constituentCount" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">52W Range</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle text-xs">
                {filtered.map((idx) => (
                  <tr key={idx.slug} className="hover:bg-nm-bg-elevated/70 transition-colors">
                    <td className="py-3 px-4">
                      <Link to={targetHref(idx)} className="block group">
                        <div className="font-medium text-nm-text-primary group-hover:text-nm-green transition-colors">
                          {idx.name}
                        </div>
                        <div className="text-[11px] font-mono text-nm-text-muted">
                          {idx.symbol} · {idx.exchange} · {idx.returnType}
                        </div>
                      </Link>
                    </td>
                    <td className="py-3 px-3 text-nm-text-secondary">
                      <span
                        className={cn(
                          'text-[11px]',
                          !idx.isEquityIndex && 'text-nm-amber',
                          idx.isNorthManProprietary && 'text-nm-green'
                        )}
                      >
                        {idx.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-nm-text-primary">
                      {fmtNum(idx.lastValue)}
                    </td>
                    <td
                      className={cn(
                        'py-3 px-3 text-right font-mono tabular-nums',
                        idx.changePercent === null
                          ? 'text-nm-text-muted'
                          : idx.changePercent >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      )}
                    >
                      {idx.changePercent !== null ? formatSignedPercent(idx.changePercent) : 'Unavailable'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {idx.constituentCount !== null ? idx.constituentCount : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[11px] text-nm-text-muted">
                      {idx.week52Low !== null && idx.week52High !== null
                        ? `${fmtNum(idx.week52Low, 0)} – ${fmtNum(idx.week52High, 0)}`
                        : 'Unavailable'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {idx.status === 'unavailable' ? (
                        <span className="font-mono text-[11px] text-nm-text-muted">Unavailable</span>
                      ) : (
                        <FeedStatusLabel status={idx.status} compact />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
