import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowLeftRight, BarChart3 } from 'lucide-react';
import type {
  EconomiaIndicatorRecord,
  EconomiaObservationRecord,
  EconomiaSeriesRecord,
} from '../../types/economia';
import { getEconomiaIndicatorDetail } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAttributionBar,
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoDate,
  formatEcoValue,
} from '../components/EconomiaCommon';
import { ECO_SERIES_COLORS, EconomiaChart } from '../components/EconomiaChart';

export function EconomiaIndicatorDetailPage() {
  const { indicatorId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedEntityParam = searchParams.get('entity') ?? '';

  const [indicator, setIndicator] = useState<EconomiaIndicatorRecord | null>(null);
  const [seriesList, setSeriesList] = useState<EconomiaSeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<EconomiaSeriesRecord | null>(null);
  const [observations, setObservations] = useState<EconomiaObservationRecord[]>([]);
  const [chartKind, setChartKind] = useState<'line' | 'bar'>('line');
  const [lazyFetched, setLazyFetched] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaIndicatorDetail(
        decodeURIComponent(indicatorId),
        selectedEntityParam || undefined
      );
      setIndicator(res.indicator);
      setSeriesList(res.seriesList);
      setSelectedSeries(res.selectedSeries);
      setObservations(res.observations);
      setLazyFetched(res.lazyFetched);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorId, selectedEntityParam]);

  const handleEntityChange = (slug: string) => {
    const next = new URLSearchParams(searchParams);
    if (slug) next.set('entity', slug);
    else next.delete('entity');
    setSearchParams(next);
  };

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <Link
            to="/economia/indicators"
            className="inline-flex items-center gap-1.5 font-medium hover:underline"
            style={{ color: 'var(--eco-cobalt)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Indicator Explorer</span>
          </Link>
          {indicator && (
            <div className="flex items-center gap-2">
              <Link
                to={`/economia/compare?indicator=${encodeURIComponent(indicator.id)}&entities=india,united-states,australia`}
                className="eco-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Compare Countries</span>
              </Link>
              <Link
                to={`/economia/rankings?indicator=${encodeURIComponent(indicator.id)}`}
                className="eco-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Rankings</span>
              </Link>
            </div>
          )}
        </div>

        {loading && <EcoLoadingPanel label="Loading indicator metadata & observations..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}

        {indicator && !loading && (
          <>
            {/* Indicator Metadata Card */}
            <section className="eco-card p-6 space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
                  <span style={{ color: 'var(--eco-cobalt)' }}>{indicator.providerName ?? indicator.providerId}</span>
                  <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                  <span style={{ color: 'var(--eco-teal)' }}>{indicator.categoryLabel}</span>
                  <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                  <span style={{ color: 'var(--eco-muted)' }}>{indicator.sourceIndicatorId}</span>
                  {lazyFetched && (
                    <span className="px-2 py-0.5 rounded text-[10px]" style={{ backgroundColor: 'var(--eco-teal-soft)', color: 'var(--eco-teal)' }}>
                      Live retrieved &amp; cached
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
                  {indicator.title}
                </h1>
                {indicator.description && (
                  <p className="mt-2.5 text-sm leading-relaxed max-w-4xl" style={{ color: 'var(--eco-ink-soft)' }}>
                    {indicator.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 pt-4 border-t text-xs" style={{ borderColor: 'var(--eco-border)' }}>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Unit</div>
                  <div className="mt-0.5 font-semibold" style={{ color: 'var(--eco-ink)' }}>{indicator.unit ?? 'See source metadata'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Frequency</div>
                  <div className="mt-0.5 font-semibold" style={{ color: 'var(--eco-ink)' }}>{indicator.frequency}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Series (w/ Obs / Total)</div>
                  <div className="mt-0.5 font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                    {(indicator.seriesWithObservationsCount ?? (indicator.observationsCount > 0 ? indicator.seriesCount : 0)).toLocaleString()} / {indicator.seriesCount.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Economies w/ Obs</div>
                  <div className="mt-0.5 font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>{indicator.countriesCount}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Historical Coverage</div>
                  <div className="mt-0.5 font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                    {indicator.earliestPeriod && indicator.latestPeriod
                      ? `${indicator.earliestPeriod} – ${indicator.latestPeriod}`
                      : indicator.latestPeriod ?? 'No observations yet'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Last Retrieved</div>
                  <div className="mt-0.5 font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                    {indicator.lastRetrievedAt ? formatEcoDate(indicator.lastRetrievedAt) : '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>License</div>
                  <div className="mt-0.5 font-semibold" style={{ color: 'var(--eco-ink)' }}>{indicator.licenseLabel}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Export Rights</div>
                  <div className="mt-0.5 font-semibold" style={{ color: indicator.canExport ? 'var(--eco-teal)' : 'var(--eco-ochre)' }}>
                    {indicator.canExport ? 'CSV Permitted' : 'Restricted'}
                  </div>
                </div>
              </div>

              {(indicator.methodology || indicator.limitations) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t text-xs" style={{ borderColor: 'var(--eco-border)' }}>
                  {indicator.methodology && (
                    <div>
                      <div className="font-semibold mb-0.5" style={{ color: 'var(--eco-ink-soft)' }}>Methodology / Source Org</div>
                      <p style={{ color: 'var(--eco-muted)' }}>{indicator.methodology}</p>
                    </div>
                  )}
                  {indicator.limitations && (
                    <div>
                      <div className="font-semibold mb-0.5" style={{ color: 'var(--eco-ink-soft)' }}>Known Limitations</div>
                      <p style={{ color: 'var(--eco-muted)' }}>{indicator.limitations}</p>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Primary Series Chart */}
            {selectedSeries ? (
              <section className="eco-card p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      {selectedSeries.entityName ?? selectedSeries.entityId} — Time Series
                    </h2>
                    <p className="text-xs eco-num" style={{ color: 'var(--eco-muted)' }}>
                      Latest: <strong style={{ color: 'var(--eco-ink)' }}>{formatEcoValue(selectedSeries.latestValue, selectedSeries.unit ?? indicator.unit, false)}</strong> ({selectedSeries.latestPeriod ?? '—'}) · {observations.length} observations
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Select economy"
                      value={selectedSeries.entitySlug ?? ''}
                      onChange={(e) => handleEntityChange(e.target.value)}
                      className="eco-input h-9 px-3 text-xs min-w-[180px]"
                    >
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.entitySlug ?? s.entityId}>
                          {s.entityName ?? s.entityId} ({s.latestPeriod ?? '—'})
                        </option>
                      ))}
                    </select>
                    <div className="flex rounded-md border overflow-hidden" style={{ borderColor: 'var(--eco-border-strong)' }}>
                      {(['line', 'bar'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setChartKind(k)}
                          className="px-2.5 h-9 text-xs font-semibold capitalize cursor-pointer"
                          style={{
                            backgroundColor: chartKind === k ? 'var(--eco-cobalt)' : 'var(--eco-surface)',
                            color: chartKind === k ? '#FFFFFF' : 'var(--eco-ink-soft)',
                          }}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <EconomiaChart
                  kind={chartKind}
                  series={[
                    {
                      id: selectedSeries.id,
                      label: selectedSeries.entityName ?? selectedSeries.entityId,
                      color: ECO_SERIES_COLORS[0],
                      points: observations.map((o) => ({
                        period: o.period,
                        value: o.valueNum,
                        statusFlag: o.statusFlag,
                      })),
                    },
                  ]}
                  unit={selectedSeries.unit ?? indicator.unit}
                  height={290}
                />

                <EcoAttributionBar
                  providerName={indicator.providerName ?? indicator.providerId}
                  licenseLabel={indicator.licenseLabel}
                  attributionText={indicator.attributionText}
                  sourceUrl={indicator.sourceUrl}
                  seriesId={selectedSeries.id}
                  canExport={selectedSeries.canExport && indicator.canExport}
                />
              </section>
            ) : (
              <EcoEmptyPanel
                title="Metadata Catalogue Entry (Observations Not Available Yet)"
                description={
                  indicator.unavailableReason ??
                  `This indicator is indexed from ${indicator.providerName ?? indicator.providerId}, with 0 persisted observations in Economia storage.`
                }
                action={
                  indicator.sourceUrl ? (
                    <a
                      href={indicator.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="eco-btn-primary inline-flex items-center px-4 py-2 text-xs font-semibold"
                    >
                      Open Official Source Portal
                    </a>
                  ) : undefined
                }
              />
            )}

            {/* Observation Table */}
            {observations.length > 0 && selectedSeries && (
              <section className="eco-card overflow-hidden">
                <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--eco-border)' }}>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Published Observations ({observations.length})
                  </h2>
                  <span className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                    Last retrieved: {formatEcoDate(selectedSeries.lastRetrievedAt)}
                  </span>
                </div>
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="eco-table w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0">
                      <tr>
                        <th className="px-4 py-2.5">Period</th>
                        <th className="px-4 py-2.5 text-right">Value</th>
                        <th className="px-4 py-2.5">Unit</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Source Release</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...observations].reverse().map((o) => (
                        <tr key={`${o.period}-${o.vintageId}`}>
                          <td className="px-4 py-2 eco-num font-medium" style={{ color: 'var(--eco-ink)' }}>{o.period}</td>
                          <td className="px-4 py-2 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {formatEcoValue(o.valueNum, o.unit ?? indicator.unit, false)}
                          </td>
                          <td className="px-4 py-2" style={{ color: 'var(--eco-muted)' }}>{o.unit ?? indicator.unit ?? '—'}</td>
                          <td className="px-4 py-2">
                            <span
                              className="inline-block rounded px-1.5 py-0.5 text-[10.5px] font-medium capitalize"
                              style={{
                                backgroundColor:
                                  o.statusFlag === 'projection'
                                    ? 'var(--eco-ochre-soft)'
                                    : o.statusFlag === 'estimate'
                                      ? 'var(--eco-cobalt-soft)'
                                      : 'var(--eco-teal-soft)',
                                color:
                                  o.statusFlag === 'projection'
                                    ? 'var(--eco-ochre)'
                                    : o.statusFlag === 'estimate'
                                      ? 'var(--eco-cobalt)'
                                      : 'var(--eco-teal)',
                              }}
                            >
                              {o.statusFlag}
                            </span>
                          </td>
                          <td className="px-4 py-2 eco-num" style={{ color: 'var(--eco-muted)' }}>
                            {o.publicationDate ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
