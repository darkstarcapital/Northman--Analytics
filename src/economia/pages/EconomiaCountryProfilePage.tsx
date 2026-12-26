import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowLeftRight, ChevronRight, Search } from 'lucide-react';
import type {
  EconomiaCategoryId,
  EconomiaCountryDetailPayload,
  EconomiaObservationRecord,
  EconomiaSeriesRecord,
} from '../../types/economia';
import {
  getEconomiaCountryDetail,
  getEconomiaCountrySeries,
  getEconomiaSeriesObservations,
} from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAttributionBar,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoDate,
  formatEcoValue,
} from '../components/EconomiaCommon';
import { ECO_SERIES_COLORS, EconomiaChart } from '../components/EconomiaChart';

export function EconomiaCountryProfilePage() {
  const { countrySlug = '' } = useParams();
  const [detail, setDetail] = useState<EconomiaCountryDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [seriesQuery, setSeriesQuery] = useState('');
  const [seriesItems, setSeriesItems] = useState<
    Array<EconomiaSeriesRecord & { indicatorTitle: string; categoryId: EconomiaCategoryId }>
  >([]);
  const [seriesTotal, setSeriesTotal] = useState(0);

  const [selectedSeries, setSelectedSeries] = useState<EconomiaSeriesRecord | null>(null);
  const [selectedObs, setSelectedObs] = useState<EconomiaObservationRecord[]>([]);
  const [obsLoading, setObsLoading] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await getEconomiaCountryDetail(countrySlug);
      setDetail(d);
      setSeriesItems(d.seriesSample);
      setSeriesTotal(d.seriesTotal);
      if (d.seriesSample.length > 0) {
        const preferred =
          d.seriesSample.find((s) => s.indicatorId === 'world_bank:NY.GDP.MKTP.CD') ??
          d.seriesSample[0];
        void selectSeries(preferred);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const selectSeries = async (s: EconomiaSeriesRecord) => {
    setSelectedSeries(s);
    setObsLoading(true);
    try {
      const res = await getEconomiaSeriesObservations(s.id);
      setSelectedObs(res.observations);
    } catch {
      setSelectedObs([]);
    } finally {
      setObsLoading(false);
    }
  };

  useEffect(() => {
    setCategoryFilter('all');
    setProviderFilter('all');
    setSeriesQuery('');
    setSelectedSeries(null);
    setSelectedObs([]);
    void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countrySlug]);

  useEffect(() => {
    if (!detail) return;
    const t = window.setTimeout(async () => {
      try {
        const res = await getEconomiaCountrySeries(detail.entity.slug, {
          q: seriesQuery || undefined,
          category: categoryFilter,
          provider: providerFilter,
          pageSize: 60,
        });
        setSeriesItems(res.items);
        setSeriesTotal(res.total);
      } catch {
        // leave current list on transient error
      }
    }, 180);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryFilter, providerFilter, seriesQuery]);

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4 text-xs">
          <Link
            to="/economia/countries"
            className="inline-flex items-center gap-1.5 font-medium hover:underline"
            style={{ color: 'var(--eco-cobalt)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Countries &amp; Economies</span>
          </Link>
          {detail && (
            <Link
              to={`/economia/compare?entities=${detail.entity.slug},india&indicator=world_bank:NY.GDP.MKTP.KD.ZG`}
              className="eco-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Compare {detail.entity.name}</span>
            </Link>
          )}
        </div>

        {loading && <EcoLoadingPanel label="Loading economy profile..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadDetail()} />}

        {detail && !loading && (
          <>
            {/* Economy Header Card */}
            <section className="eco-card p-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  {detail.entity.flagEmoji && (
                    <div className="text-4xl leading-none select-none">{detail.entity.flagEmoji}</div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-cobalt)' }}>
                      <span>{detail.entity.entityType.replace('_', ' ')}</span>
                      {detail.entity.iso3 && (
                        <>
                          <span>·</span>
                          <span>{detail.entity.iso3}</span>
                        </>
                      )}
                      {detail.entity.region && (
                        <>
                          <span>·</span>
                          <span>{detail.entity.region}</span>
                        </>
                      )}
                    </div>
                    <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
                      {detail.entity.name}
                    </h1>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--eco-muted)' }}>
                      {detail.entity.capital && <span>Capital: <strong style={{ color: 'var(--eco-ink-soft)' }}>{detail.entity.capital}</strong></span>}
                      {detail.entity.currencyCode && <span>Currency: <strong style={{ color: 'var(--eco-ink-soft)' }}>{detail.entity.currencyCode}</strong></span>}
                      {detail.entity.incomeLevel && <span>Income Group: <strong style={{ color: 'var(--eco-ink-soft)' }}>{detail.entity.incomeLevel}</strong></span>}
                    </div>
                  </div>
                </div>

                {/* Coverage Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:text-right border-t lg:border-t-0 pt-4 lg:pt-0" style={{ borderColor: 'var(--eco-border)' }}>
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>Indicators</div>
                    <div className="text-lg font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                      {detail.coverage.indicatorsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>Series</div>
                    <div className="text-lg font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                      {detail.coverage.seriesCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>Observations</div>
                    <div className="text-lg font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                      {detail.coverage.observationsCount.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>Providers</div>
                    <div className="text-lg font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                      {detail.coverage.providersCount}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Headline Macroeconomic Metrics */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                Macroeconomic Snapshot
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {detail.headlineMetrics.map((m) => (
                  <Link
                    key={m.indicatorId}
                    to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=${detail.entity.slug}`}
                    className="eco-card eco-card-hover p-4 block"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                      <span className="truncate font-medium">{m.providerName}</span>
                      <span className="eco-num shrink-0">{m.period ?? 'N/A'}</span>
                    </div>
                    <div className="mt-1.5 text-xl font-semibold eco-num tracking-[-0.02em]" style={{ color: 'var(--eco-ink)' }}>
                      {formatEcoValue(m.value, m.unit)}
                    </div>
                    <div className="mt-1 text-[11.5px] leading-snug line-clamp-2" style={{ color: 'var(--eco-ink-soft)' }}>
                      {m.label}
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            {/* Interactive Chart Panel for Selected Series */}
            {selectedSeries && (
              <section className="eco-card p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-teal)' }}>
                      Historical &amp; Projected Series
                    </div>
                    <h2 className="mt-0.5 text-lg font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      {selectedSeries.title}
                    </h2>
                    <p className="text-xs mt-0.5 eco-num" style={{ color: 'var(--eco-muted)' }}>
                      {selectedSeries.frequency} · Unit: {selectedSeries.unit ?? 'see source'} · Range: {selectedSeries.earliestPeriod ?? '—'} to {selectedSeries.latestPeriod ?? '—'} · {selectedSeries.observationsCount} observations
                    </p>
                  </div>
                  <Link
                    to={`/economia/indicators/${encodeURIComponent(selectedSeries.indicatorId)}?entity=${detail.entity.slug}`}
                    className="eco-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold shrink-0"
                  >
                    <span>Indicator detail</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {obsLoading ? (
                  <EcoLoadingPanel label="Loading observations..." />
                ) : (
                  <EconomiaChart
                    series={[
                      {
                        id: selectedSeries.id,
                        label: detail.entity.name,
                        color: ECO_SERIES_COLORS[0],
                        points: selectedObs.map((o) => ({
                          period: o.period,
                          value: o.valueNum,
                          statusFlag: o.statusFlag,
                        })),
                      },
                    ]}
                    unit={selectedSeries.unit}
                    height={270}
                  />
                )}

                <EcoAttributionBar
                  providerName={selectedSeries.providerName ?? selectedSeries.providerId}
                  attributionText={selectedSeries.attributionText}
                  seriesId={selectedSeries.id}
                  canExport={selectedSeries.canExport}
                />
              </section>
            )}

            {/* Category Coverage Matrix */}
            <section className="eco-card p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Economic Domain Coverage ({detail.coverage.categoriesWithData} available · {detail.coverage.categoriesPartial} partial · {detail.coverage.categoriesUnavailable} awaiting ingestion)
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--eco-muted)' }}>
                    Click any domain with data to filter the series explorer below. Last refreshed: {formatEcoDate(detail.coverage.lastRefreshedAt)}.
                  </p>
                </div>
                {categoryFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className="text-xs font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    Clear domain filter
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {detail.coverage.categories.map((cat) => {
                  const active = categoryFilter === cat.categoryId;
                  const statusColor =
                    cat.status === 'available'
                      ? 'var(--eco-teal)'
                      : cat.status === 'partial'
                        ? 'var(--eco-ochre)'
                        : 'var(--eco-muted)';
                  return (
                    <button
                      key={cat.categoryId}
                      type="button"
                      onClick={() => setCategoryFilter(active ? 'all' : cat.categoryId)}
                      className="text-left rounded-lg border p-2.5 transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--eco-cobalt-soft)' : 'var(--eco-surface)',
                        borderColor: active ? 'var(--eco-cobalt)' : 'var(--eco-border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold">
                        <span style={{ color: 'var(--eco-muted)' }}>{cat.code}</span>
                        <span style={{ color: statusColor }}>
                          {cat.indicatorsCount > 0 ? `${cat.indicatorsCount} ind` : 'None yet'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium leading-tight truncate" style={{ color: 'var(--eco-ink)' }}>
                        {cat.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Full Series Table */}
            <section className="eco-card overflow-hidden">
              <div className="p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderColor: 'var(--eco-border)' }}>
                <div className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                  Available Time Series ({seriesTotal})
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--eco-muted)' }} />
                    <input
                      type="search"
                      value={seriesQuery}
                      onChange={(e) => setSeriesQuery(e.target.value)}
                      placeholder="Filter series..."
                      className="eco-input h-8 pl-8 pr-2.5 text-xs w-44"
                    />
                  </div>
                  <select
                    aria-label="Filter by provider"
                    value={providerFilter}
                    onChange={(e) => setProviderFilter(e.target.value)}
                    className="eco-input h-8 px-2.5 text-xs"
                  >
                    <option value="all">All providers</option>
                    {detail.availableProviders.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.seriesCount})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="eco-table w-full text-left border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-4 py-2.5">Indicator</th>
                      <th className="px-4 py-2.5">Provider</th>
                      <th className="px-4 py-2.5 text-right">Latest Value</th>
                      <th className="px-4 py-2.5 text-right">Period</th>
                      <th className="px-4 py-2.5 text-right">Obs</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seriesItems.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => void selectSeries(s)}
                            className="text-left font-medium hover:underline cursor-pointer"
                            style={{ color: selectedSeries?.id === s.id ? 'var(--eco-cobalt)' : 'var(--eco-ink)' }}
                          >
                            {s.indicatorTitle}
                          </button>
                          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                            {s.sourceSeriesId} · {s.frequency}
                          </div>
                        </td>
                        <td className="px-4 py-2.5" style={{ color: 'var(--eco-ink-soft)' }}>
                          {s.providerName ?? s.providerId}
                        </td>
                        <td className="px-4 py-2.5 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                          {formatEcoValue(s.latestValue, s.unit)}
                        </td>
                        <td className="px-4 py-2.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                          {s.latestPeriod ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                          {s.observationsCount}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Link
                            to={`/economia/indicators/${encodeURIComponent(s.indicatorId)}?entity=${detail.entity.slug}`}
                            className="font-semibold hover:underline"
                            style={{ color: 'var(--eco-cobalt)' }}
                          >
                            Details
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
