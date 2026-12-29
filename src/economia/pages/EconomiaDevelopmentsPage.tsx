import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText } from 'lucide-react';
import type { EconomiaDevelopmentItem } from '../../types/economia';
import { getEconomiaDevelopments } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoDate,
} from '../components/EconomiaCommon';

const CATEGORY_OPTIONS = [
  { id: 'all', label: 'All economic domains' },
  { id: 'national-accounts', label: 'National Accounts & GDP' },
  { id: 'inflation-prices', label: 'Inflation & Prices' },
  { id: 'labour-markets', label: 'Labour Markets' },
  { id: 'public-finance', label: 'Public Finance & Debt' },
  { id: 'monetary-banking-policy', label: 'Monetary Policy & Banking' },
  { id: 'external-trade', label: 'External Trade' },
  { id: 'demographics', label: 'Demographics & Population' },
  { id: 'infrastructure-energy', label: 'Energy & Infrastructure' },
];

const KIND_LABELS: Record<string, string> = {
  statistical_release: 'Official Statistical Release',
  data_revision: 'Data Revision',
  catalogue_update: 'Catalogue Publication',
};

export function EconomiaDevelopmentsPage() {
  const [kind, setKind] = useState('all');
  const [category, setCategory] = useState('all');
  const [country, setCountry] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [items, setItems] = useState<EconomiaDevelopmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaDevelopments({
        limit: 60,
        kind,
        category,
        country: country.trim() || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      setItems(res.items);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 180);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, category, country, fromDate, toDate]);

  const hasFilters = Boolean(kind !== 'all' || category !== 'all' || country.trim() || fromDate || toDate);

  const resetFilters = () => {
    setKind('all');
    setCategory('all');
    setCountry('');
    setFromDate('');
    setToDate('');
  };

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Official Releases &amp; Announcements
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Economic Developments
          </h1>
          <p className="mt-1 text-sm max-w-2xl" style={{ color: 'var(--eco-muted)' }}>
            Verified macroeconomic releases, institutional publications, and major statistical revisions. Internal system maintenance and data-sync logs are intentionally excluded.
          </p>
        </div>

        {/* Filter Bar */}
        <div className="eco-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            aria-label="Filter by release type"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="eco-input h-9 px-3 text-xs"
          >
            <option value="all">All release types</option>
            <option value="statistical_release">Official statistical releases</option>
            <option value="data_revision">Data revisions</option>
            <option value="catalogue_update">Catalogue publications</option>
          </select>

          <select
            aria-label="Filter by economic domain"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="eco-input h-9 px-3 text-xs"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>{opt.label}</option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Filter by country slug"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder="Economy (e.g. india)"
            className="eco-input h-9 px-3 text-xs"
          />

          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="eco-input h-9 px-3 text-xs"
          />

          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="eco-input h-9 px-3 text-xs"
          />
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--eco-muted)' }}>
            <span>Showing filtered economic developments</span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold hover:underline cursor-pointer"
              style={{ color: 'var(--eco-cobalt)' }}
            >
              Clear filters
            </button>
          </div>
        )}

        {loading && <EcoLoadingPanel label="Loading economic developments..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}
        {!loading && !error && items.length === 0 && (
          <EcoEmptyPanel
            title="No verified economic developments published yet"
            description={
              hasFilters
                ? 'No indexed statistical releases match your current filters. Try broadening the date range or clearing filters.'
                : 'NorthMan Economia only publishes verified macroeconomic releases and major statistical revisions. Explore Countries, Indicators, and Rankings to investigate the latest historical observations.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="eco-btn-secondary px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Clear filters
                </button>
              ) : (
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/economia/indicators" className="eco-btn-primary px-4 py-2 text-xs font-semibold">
                    Browse Indicators
                  </Link>
                  <Link to="/economia/rankings" className="eco-btn-secondary px-4 py-2 text-xs font-semibold">
                    View Rankings
                  </Link>
                </div>
              )
            }
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="space-y-3">
            {items.map((item) => (
              <article key={item.id} className="eco-card p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <FileText className="h-3.5 w-3.5" style={{ color: 'var(--eco-cobalt)' }} />
                    <span className="font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--eco-cobalt)' }}>
                      {item.providerName}
                    </span>
                    <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                    <span style={{ color: 'var(--eco-teal)' }}>
                      {KIND_LABELS[item.kind] ?? item.kind.replace(/_/g, ' ')}
                    </span>
                    {item.referencePeriod && (
                      <>
                        <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                        <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>
                          Period: {item.referencePeriod}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>
                    {formatEcoDate(item.eventDate)}
                  </span>
                </div>
                <h2 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                  {item.title}
                </h2>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--eco-ink-soft)' }}>
                  {item.summary}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                  {item.entitySlug && (
                    <Link
                      to={`/economia/countries/${encodeURIComponent(item.entitySlug)}`}
                      className="font-semibold hover:underline"
                      style={{ color: 'var(--eco-cobalt)' }}
                    >
                      View economy profile
                    </Link>
                  )}
                  {item.sourceUrl && (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold hover:underline"
                      style={{ color: 'var(--eco-cobalt)' }}
                    >
                      <span>Official source</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </EconomiaShell>
  );
}
