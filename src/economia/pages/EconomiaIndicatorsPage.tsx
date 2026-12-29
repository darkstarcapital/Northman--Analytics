import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import type { EconomiaSearchResponse } from '../../types/economia';
import { searchEconomiaIndicators } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAvailabilityText,
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
} from '../components/EconomiaCommon';

const SUGGESTED_QUERIES = [
  'GDP growth',
  'youth unemployment',
  'CPI inflation',
  'public debt',
  'life expectancy',
  'renewable energy',
  'exports',
  'CO2 emissions',
];

export function EconomiaIndicatorsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryInput, setQueryInput] = useState(searchParams.get('q') ?? '');
  const [category, setCategory] = useState(searchParams.get('category') ?? 'all');
  const [provider, setProvider] = useState(searchParams.get('provider') ?? 'all');
  const [frequency, setFrequency] = useState(searchParams.get('frequency') ?? 'all');
  const [hasDataOnly, setHasDataOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<EconomiaSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeQuery = searchParams.get('q') ?? '';

  useEffect(() => {
    setQueryInput(activeQuery);
  }, [activeQuery]);

  const runSearch = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await searchEconomiaIndicators({
        q: activeQuery,
        category,
        provider,
        frequency,
        hasDataOnly,
        page,
        pageSize: 25,
      });
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuery, category, provider, frequency, hasDataOnly, page]);

  const submitQuery = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (queryInput.trim()) next.set('q', queryInput.trim());
    else next.delete('q');
    setSearchParams(next);
  };

  const applySuggestion = (term: string) => {
    setPage(1);
    setQueryInput(term);
    const next = new URLSearchParams(searchParams);
    next.set('q', term);
    setSearchParams(next);
  };

  const clearFilters = () => {
    setCategory('all');
    setProvider('all');
    setFrequency('all');
    setHasDataOnly(false);
    setPage(1);
    setQueryInput('');
    setSearchParams(new URLSearchParams());
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const hasFilters = Boolean(activeQuery || category !== 'all' || provider !== 'all' || frequency !== 'all' || hasDataOnly);

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Statistical Catalogue
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Economic Indicators
          </h1>
          <p className="mt-1 text-sm max-w-2xl" style={{ color: 'var(--eco-muted)' }}>
            Search across official macroeconomic, labour, trade, price, demographic, and sustainability indicators by concept, synonym, or source code.
          </p>
        </div>

        {/* Search & Facet Bar */}
        <div className="eco-card p-4 space-y-3">
          <form onSubmit={submitQuery} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--eco-muted)' }} />
              <input
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search by concept, synonym, or indicator code (e.g., jobless, CPI, NY.GDP.MKTP.CD)..."
                className="eco-input w-full h-10 pl-9 pr-3 text-sm"
              />
            </div>
            <button type="submit" className="eco-btn-primary h-10 px-5 text-xs font-semibold cursor-pointer">
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
            <span style={{ color: 'var(--eco-muted)' }}>Try:</span>
            {SUGGESTED_QUERIES.map((sq) => (
              <button
                key={sq}
                type="button"
                onClick={() => applySuggestion(sq)}
                className="font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--eco-cobalt)' }}
              >
                {sq}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
            <select
              aria-label="Filter by source"
              value={provider}
              onChange={(e) => { setProvider(e.target.value); setPage(1); }}
              className="eco-input h-9 px-3 text-xs"
            >
              <option value="all">All sources</option>
              {data?.facets.providers.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.count.toLocaleString()})</option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => { setCategory(e.target.value); setPage(1); }}
              className="eco-input h-9 px-3 text-xs"
            >
              <option value="all">All categories</option>
              {data?.facets.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.label} ({c.count.toLocaleString()})</option>
              ))}
            </select>

            <select
              aria-label="Filter by frequency"
              value={frequency}
              onChange={(e) => { setFrequency(e.target.value); setPage(1); }}
              className="eco-input h-9 px-3 text-xs"
            >
              <option value="all">All frequencies</option>
              {data?.facets.frequencies.map((f) => (
                <option key={f.value} value={f.value}>{f.value} ({f.count.toLocaleString()})</option>
              ))}
            </select>

            <label className="flex items-center gap-2 text-xs px-2 cursor-pointer" style={{ color: 'var(--eco-ink-soft)' }}>
              <input
                type="checkbox"
                checked={hasDataOnly}
                onChange={(e) => { setHasDataOnly(e.target.checked); setPage(1); }}
              />
              <span>With observations only</span>
            </label>
          </div>
        </div>

        {loading && <EcoLoadingPanel label="Searching indicator catalogue..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void runSearch()} />}
        {!loading && !error && data && data.results.length === 0 && (
          <EcoEmptyPanel
            title="No indicators match your search"
            description="Try a broader concept or clear the source and category filters."
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="eco-btn-secondary px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Clear filters
                </button>
              ) : undefined
            }
          />
        )}

        {!loading && !error && data && data.results.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--eco-muted)' }}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  Showing <strong style={{ color: 'var(--eco-ink)' }}>{data.results.length}</strong> of{' '}
                  <strong style={{ color: 'var(--eco-ink)' }}>{data.total.toLocaleString()}</strong> indicators
                  {data.expandedTerms.length > 0 ? ` · Related terms: ${data.expandedTerms.slice(0, 4).join(', ')}` : ''}
                </span>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    Reset
                  </button>
                )}
              </div>
              <span className="eco-num">Page {page} of {totalPages}</span>
            </div>

            <div className="divide-y eco-card overflow-hidden" style={{ borderColor: 'var(--eco-border)' }}>
              {data.results.map(({ indicator }) => {
                const isMetadataOnly = Boolean(indicator.unavailableReason && indicator.observationsCount === 0 && indicator.seriesCount === 0 && indicator.unavailableReason.toLowerCase().includes('metadata'));
                const isUnavailable = Boolean(indicator.unavailableReason && indicator.observationsCount === 0 && !isMetadataOnly);
                return (
                  <Link
                    key={indicator.id}
                    to={`/economia/indicators/${encodeURIComponent(indicator.id)}`}
                    className="block p-4 hover:bg-[#f4f7fb] transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                          <span className="font-semibold" style={{ color: 'var(--eco-cobalt)' }}>
                            {indicator.providerName ?? indicator.providerId}
                          </span>
                          <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                          <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>
                            {indicator.sourceIndicatorId}
                          </span>
                          <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                          <span style={{ color: 'var(--eco-teal)' }}>{indicator.categoryLabel}</span>
                          {indicator.unit && (
                            <>
                              <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                              <span style={{ color: 'var(--eco-muted)' }}>{indicator.unit}</span>
                            </>
                          )}
                          {indicator.isModelledEstimate && (
                            <>
                              <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                              <span className="font-medium" style={{ color: 'var(--eco-ochre)' }}>
                                Modelled estimate
                              </span>
                            </>
                          )}
                        </div>
                        <h2 className="mt-1 text-sm font-semibold leading-snug" style={{ color: 'var(--eco-ink)' }}>
                          {indicator.title}
                        </h2>
                        {indicator.description && (
                          <p className="mt-1 text-xs line-clamp-2 leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
                            {indicator.description}
                          </p>
                        )}
                      </div>

                      <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1 text-[11.5px] eco-num">
                        <EcoAvailabilityText
                          observationsCount={indicator.observationsCount}
                          countriesCount={indicator.countriesCount}
                          metadataOnly={isMetadataOnly}
                          unavailable={isUnavailable}
                        />
                        <span className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                          {indicator.frequency}
                          {indicator.latestPeriod ? ` · through ${indicator.latestPeriod}` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold mt-0.5" style={{ color: 'var(--eco-cobalt)' }}>
                          <span>Inspect</span>
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="eco-btn-secondary px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="text-xs eco-num" style={{ color: 'var(--eco-muted)' }}>
                  Page {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="eco-btn-secondary px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </EconomiaShell>
  );
}
