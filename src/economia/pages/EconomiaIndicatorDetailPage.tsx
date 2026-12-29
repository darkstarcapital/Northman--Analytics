import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpDown,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  EconomiaComparisonPayload,
  EconomiaIndicatorRecord,
  EconomiaObservationRecord,
  EconomiaSeriesRecord,
} from '../../types/economia';
import {
  compareEconomiaCountries,
  getEconomiaExportUrl,
  getEconomiaIndicatorDetail,
} from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAttributionBar,
  EcoAvailabilityText,
  EcoDataInfoButton,
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  EcoYearBadge,
  formatCompactCountryName,
  formatEcoDate,
  formatEcoValue,
  normalizeIndicatorCategoryLabel,
} from '../components/EconomiaCommon';
import { ECO_SERIES_COLORS, EconomiaChart } from '../components/EconomiaChart';

type DateRangeKey = 'all' | '5y' | '10y' | '20y';

function extractYear(period: string): number | null {
  const m = /^(\d{4})/.exec(period.trim());
  return m ? Number(m[1]) : null;
}

const OBS_PAGE_SIZE = 25;

export function EconomiaIndicatorDetailPage() {
  const { indicatorId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedEntityParam = searchParams.get('entity') ?? '';

  const [indicator, setIndicator] = useState<EconomiaIndicatorRecord | null>(null);
  const [seriesList, setSeriesList] = useState<EconomiaSeriesRecord[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<EconomiaSeriesRecord | null>(null);
  const [observations, setObservations] = useState<EconomiaObservationRecord[]>([]);
  const [relatedIndicators, setRelatedIndicators] = useState<EconomiaIndicatorRecord[]>([]);
  const [chartKind, setChartKind] = useState<'line' | 'bar'>('line');
  const [dateRange, setDateRange] = useState<DateRangeKey>('all');
  const [showMethodology, setShowMethodology] = useState(false);

  // Multi-country comparison overlay
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const [compareAddSlug, setCompareAddSlug] = useState('');
  const [compareOverlay, setCompareOverlay] = useState<EconomiaComparisonPayload | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  // Table sorting, pagination & geographic coverage search
  const [obsSortDir, setObsSortDir] = useState<'desc' | 'asc'>('desc');
  const [obsPage, setObsPage] = useState(1);
  const [geoQuery, setGeoQuery] = useState('');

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
      setRelatedIndicators(res.relatedIndicators ?? []);
      setObsPage(1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCompareSlugs([]);
    setCompareOverlay(null);
    setCompareAddSlug('');
    setDateRange('all');
    setGeoQuery('');
    setShowMethodology(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorId, selectedEntityParam]);

  // Fetch multi-country overlay when additional economies are selected
  useEffect(() => {
    if (!indicator || !selectedSeries || compareSlugs.length === 0) {
      setCompareOverlay(null);
      return;
    }
    const baseSlug = selectedSeries.entitySlug ?? selectedSeries.entityId;
    const allSlugs = [baseSlug, ...compareSlugs.filter((s) => s !== baseSlug)].slice(0, 5);
    let cancelled = false;
    setCompareLoading(true);
    compareEconomiaCountries(indicator.id, allSlugs)
      .then((res) => {
        if (!cancelled) setCompareOverlay(res);
      })
      .catch(() => {
        if (!cancelled) setCompareOverlay(null);
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [indicator, selectedSeries, compareSlugs]);

  const handleEntityChange = (slug: string) => {
    const next = new URLSearchParams(searchParams);
    if (slug) next.set('entity', slug);
    else next.delete('entity');
    setSearchParams(next);
  };

  const addCompareEconomy = () => {
    if (!compareAddSlug || !selectedSeries) return;
    const baseSlug = selectedSeries.entitySlug ?? selectedSeries.entityId;
    if (compareAddSlug === baseSlug || compareSlugs.includes(compareAddSlug) || compareSlugs.length >= 4) return;
    setCompareSlugs((prev) => [...prev, compareAddSlug]);
    setCompareAddSlug('');
  };

  const removeCompareEconomy = (slug: string) => {
    setCompareSlugs((prev) => prev.filter((s) => s !== slug));
  };

  const filterByRange = <T extends { period: string }>(pts: T[]): T[] => {
    if (dateRange === 'all' || pts.length === 0) return pts;
    const years = pts.map((p) => extractYear(p.period)).filter((y): y is number => y !== null);
    if (!years.length) return pts;
    const maxYear = Math.max(...years);
    const span = dateRange === '5y' ? 5 : dateRange === '10y' ? 10 : 20;
    const minYear = maxYear - span + 1;
    return pts.filter((p) => {
      const y = extractYear(p.period);
      return y === null || y >= minYear;
    });
  };

  const chartSeries = useMemo(() => {
    if (!selectedSeries) return [];
    if (compareOverlay && compareSlugs.length > 0) {
      return compareOverlay.series
        .filter((s) => s.available)
        .map((s, idx) => ({
          id: s.series.id,
          label: s.entity.name,
          color: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length],
          points: filterByRange(
            s.observations.map((o) => ({
              period: o.period,
              value: o.valueNum,
              statusFlag: o.statusFlag,
            }))
          ),
        }));
    }
    return [
      {
        id: selectedSeries.id,
        label: selectedSeries.entityName ?? selectedSeries.entityId,
        color: ECO_SERIES_COLORS[0],
        points: filterByRange(
          observations.map((o) => ({
            period: o.period,
            value: o.valueNum,
            statusFlag: o.statusFlag,
          }))
        ),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSeries, observations, compareOverlay, compareSlugs, dateRange]);

  const sortedObservations = useMemo(() => {
    const copy = [...observations];
    copy.sort((a, b) => (obsSortDir === 'desc' ? b.periodSort - a.periodSort : a.periodSort - b.periodSort));
    return copy;
  }, [observations, obsSortDir]);

  const totalObsPages = Math.max(1, Math.ceil(sortedObservations.length / OBS_PAGE_SIZE));
  const pagedObservations = sortedObservations.slice(
    (obsPage - 1) * OBS_PAGE_SIZE,
    obsPage * OBS_PAGE_SIZE
  );

  const filteredGeoSeries = useMemo(() => {
    const needle = geoQuery.trim().toLowerCase();
    const list = needle
      ? seriesList.filter(
          (s) =>
            (s.entityName ?? '').toLowerCase().includes(needle) ||
            (s.entityIso3 ?? '').toLowerCase().includes(needle) ||
            s.entityId.toLowerCase().includes(needle)
        )
      : seriesList;
    return list;
  }, [seriesList, geoQuery]);

  const isMetadataOnly = Boolean(
    indicator &&
      indicator.observationsCount === 0 &&
      indicator.seriesCount === 0 &&
      indicator.unavailableReason?.toLowerCase().includes('metadata')
  );
  const isUnavailable = Boolean(
    indicator && indicator.observationsCount === 0 && indicator.unavailableReason && !isMetadataOnly
  );

  const canExportSeries = Boolean(selectedSeries && selectedSeries.canExport && indicator?.canExport);
  const defaultCompareEntities = selectedSeries
    ? [
        selectedSeries.entitySlug ?? selectedSeries.entityId,
        ...(selectedSeries.entitySlug === 'united-states' ? ['india', 'germany'] : ['united-states', 'india']),
      ]
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(',')
    : 'india,united-states,germany';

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
            <span>Back to Indicators</span>
          </Link>
          {indicator && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/economia/compare?indicator=${encodeURIComponent(indicator.id)}&entities=${encodeURIComponent(defaultCompareEntities)}`}
                className="eco-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Open in Compare</span>
              </Link>
              <Link
                to={`/economia/rankings?indicator=${encodeURIComponent(indicator.id)}`}
                className="eco-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Global Rankings</span>
              </Link>
            </div>
          )}
        </div>

        {loading && <EcoLoadingPanel label="Loading indicator metadata & observations..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}

        {indicator && !loading && (
          <>
            {/* Indicator Intro Card */}
            <section className="eco-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]">
                    <span style={{ color: 'var(--eco-cobalt)' }}>{indicator.providerName ?? indicator.providerId}</span>
                    <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                    <span style={{ color: 'var(--eco-teal)' }}>{normalizeIndicatorCategoryLabel(indicator.title, indicator.categoryLabel)}</span>
                    <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                    <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>{indicator.sourceIndicatorId}</span>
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

                <EcoDataInfoButton
                  title={indicator.title}
                  providerName={indicator.providerName ?? indicator.providerId}
                  unit={indicator.unit}
                  period={
                    indicator.earliestPeriod && indicator.latestPeriod
                      ? `${indicator.earliestPeriod}–${indicator.latestPeriod}`
                      : indicator.latestPeriod
                  }
                  frequency={indicator.frequency}
                  lastUpdated={indicator.lastRetrievedAt}
                  licenseLabel={indicator.licenseLabel}
                  attributionText={indicator.attributionText}
                  notes={indicator.methodology ?? indicator.limitations}
                  sourceUrl={indicator.sourceUrl}
                  seriesId={selectedSeries?.id}
                  canExport={canExportSeries}
                />
              </div>

              {/* Clean Key Metadata Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-4 border-t text-xs" style={{ borderColor: 'var(--eco-border)' }}>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Unit</div>
                  <div className="mt-0.5 font-semibold" style={{ color: 'var(--eco-ink)' }}>{indicator.unit ?? 'See source'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Frequency</div>
                  <div className="mt-0.5 font-semibold" style={{ color: 'var(--eco-ink)' }}>{indicator.frequency}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Historical Range</div>
                  <div className="mt-0.5 font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                    {indicator.earliestPeriod && indicator.latestPeriod
                      ? `${indicator.earliestPeriod}–${indicator.latestPeriod}`
                      : indicator.latestPeriod ?? '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>Availability</div>
                  <div className="mt-0.5">
                    <EcoAvailabilityText
                      observationsCount={indicator.observationsCount}
                      countriesCount={indicator.countriesCount}
                      metadataOnly={isMetadataOnly}
                      unavailable={isUnavailable}
                    />
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--eco-muted)' }}>License &amp; Export</div>
                  <div className="mt-0.5 font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    {indicator.licenseLabel}
                    <span className="font-normal" style={{ color: 'var(--eco-muted)' }}>
                      {indicator.canExport ? ' · CSV open' : ' · Restricted'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Collapsible Methodology & Limitations */}
              {(indicator.methodology || indicator.limitations) && (
                <div className="pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
                  <button
                    type="button"
                    onClick={() => setShowMethodology((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>Methodology &amp; statistical notes</span>
                    {showMethodology ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                  {showMethodology && (
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      {indicator.methodology && (
                        <div>
                          <div className="font-semibold mb-1" style={{ color: 'var(--eco-ink-soft)' }}>Methodology / Source Organization</div>
                          <p className="leading-relaxed" style={{ color: 'var(--eco-muted)' }}>{indicator.methodology}</p>
                        </div>
                      )}
                      {indicator.limitations && (
                        <div>
                          <div className="font-semibold mb-1" style={{ color: 'var(--eco-ink-soft)' }}>Known Limitations</div>
                          <p className="leading-relaxed" style={{ color: 'var(--eco-muted)' }}>{indicator.limitations}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Primary Series Chart with Date Range & Multi-Country Overlay */}
            {selectedSeries ? (
              <section className="eco-card p-5 sm:p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      {compareSlugs.length > 0
                        ? `${selectedSeries.entityName ?? selectedSeries.entityId} + ${compareSlugs.length} Compared`
                        : selectedSeries.entityName ?? selectedSeries.entityId}
                    </h2>
                    <p className="text-xs eco-num mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                      Latest: <strong style={{ color: 'var(--eco-ink)' }}>{formatEcoValue(selectedSeries.latestValue, selectedSeries.unit ?? indicator.unit, false, indicator.title)}</strong> ({selectedSeries.latestPeriod ?? '—'}) · {observations.length} published observations
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <select
                      aria-label="Select primary economy"
                      value={selectedSeries.entitySlug ?? ''}
                      onChange={(e) => handleEntityChange(e.target.value)}
                      className="eco-input h-9 px-3 text-xs w-full sm:w-auto min-w-0 max-w-full sm:min-w-[175px]"
                    >
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.entitySlug ?? s.entityId}>
                          {s.entityName ?? s.entityId} ({s.latestPeriod ?? '—'})
                        </option>
                      ))}
                    </select>

                    {/* Date Range Selector */}
                    <div className="flex rounded-md border overflow-hidden" style={{ borderColor: 'var(--eco-border-strong)' }}>
                      {([
                        { id: '5y', label: '5Y' },
                        { id: '10y', label: '10Y' },
                        { id: '20y', label: '20Y' },
                        { id: 'all', label: 'All' },
                      ] as const).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setDateRange(r.id)}
                          className="px-2.5 h-9 text-xs font-semibold cursor-pointer"
                          style={{
                            backgroundColor: dateRange === r.id ? 'var(--eco-cobalt-soft)' : 'var(--eco-surface)',
                            color: dateRange === r.id ? 'var(--eco-cobalt)' : 'var(--eco-ink-soft)',
                          }}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>

                    {/* Line / Bar Toggle */}
                    <div className="flex rounded-md border overflow-hidden" style={{ borderColor: 'var(--eco-border-strong)' }}>
                      {(['line', 'bar'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          disabled={compareSlugs.length > 0 && k === 'bar'}
                          onClick={() => setChartKind(k)}
                          className="px-2.5 h-9 text-xs font-semibold capitalize cursor-pointer disabled:opacity-40"
                          style={{
                            backgroundColor: (compareSlugs.length > 0 ? 'line' : chartKind) === k ? 'var(--eco-cobalt)' : 'var(--eco-surface)',
                            color: (compareSlugs.length > 0 ? 'line' : chartKind) === k ? '#FFFFFF' : 'var(--eco-ink-soft)',
                          }}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Multi-Country Overlay Picker */}
                {seriesList.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--eco-border)' }}>
                    <span className="text-[11px] font-medium" style={{ color: 'var(--eco-muted)' }}>Overlay economy:</span>
                    <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                      <select
                        aria-label="Add economy to chart"
                        value={compareAddSlug}
                        onChange={(e) => setCompareAddSlug(e.target.value)}
                        className="eco-input h-8 px-2.5 text-xs flex-1 min-w-0 max-w-full sm:min-w-[160px]"
                      >
                        <option value="">Choose economy...</option>
                        {seriesList
                          .filter((s) => {
                            const slug = s.entitySlug ?? s.entityId;
                            return slug !== (selectedSeries.entitySlug ?? selectedSeries.entityId) && !compareSlugs.includes(slug);
                          })
                          .map((s) => (
                            <option key={s.id} value={s.entitySlug ?? s.entityId}>
                              {s.entityName ?? s.entityId}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={addCompareEconomy}
                        disabled={!compareAddSlug || compareSlugs.length >= 4}
                        className="eco-btn-secondary h-8 px-2.5 inline-flex items-center gap-1 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                    {compareSlugs.map((slug) => {
                      const match = seriesList.find((s) => (s.entitySlug ?? s.entityId) === slug);
                      return (
                        <span
                          key={slug}
                          className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium"
                          style={{ borderColor: 'var(--eco-border-strong)', backgroundColor: 'var(--eco-bg)', color: 'var(--eco-ink)' }}
                        >
                          <span>{match?.entityName ?? slug}</span>
                          <button
                            type="button"
                            onClick={() => removeCompareEconomy(slug)}
                            aria-label={`Remove ${match?.entityName ?? slug} from chart`}
                            className="hover:opacity-70 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {compareLoading ? (
                  <EcoLoadingPanel label="Loading comparison overlay..." />
                ) : (
                  <EconomiaChart
                    title={indicator.title}
                    allowFullscreen
                    kind={compareSlugs.length > 0 ? 'line' : chartKind}
                    series={chartSeries}
                    unit={selectedSeries.unit ?? indicator.unit}
                    height={300}
                  />
                )}

                <EcoAttributionBar
                  providerName={indicator.providerName ?? indicator.providerId}
                  licenseLabel={indicator.licenseLabel}
                  attributionText={indicator.attributionText}
                  sourceUrl={indicator.sourceUrl}
                  seriesId={selectedSeries.id}
                  canExport={canExportSeries}
                />
              </section>
            ) : (
              <EcoEmptyPanel
                title={isMetadataOnly ? 'Metadata Catalogue Entry' : 'Observations Not Yet Available'}
                description={
                  indicator.unavailableReason ??
                  `This indicator is indexed from ${indicator.providerName ?? indicator.providerId}, with no published observations stored yet.`
                }
                action={
                  indicator.sourceUrl ? (
                    <a
                      href={indicator.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="eco-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                    >
                      <span>Open Official Source Portal</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : undefined
                }
              />
            )}

            {/* Sortable, Paginated Observations Table */}
            {observations.length > 0 && selectedSeries && (
              <section className="eco-card overflow-hidden">
                <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--eco-border)' }}>
                  <div>
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      Published Observations ({observations.length})
                    </h2>
                    <span className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                      {selectedSeries.entityName ?? selectedSeries.entityId} · Updated {formatEcoDate(selectedSeries.lastRetrievedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setObsSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                        setObsPage(1);
                      }}
                      className="eco-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <ArrowUpDown className="h-3 w-3" />
                      <span>{obsSortDir === 'desc' ? 'Newest first' : 'Oldest first'}</span>
                    </button>
                    {canExportSeries && (
                      <a
                        href={getEconomiaExportUrl(selectedSeries.id)}
                        className="eco-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
                        style={{ color: 'var(--eco-teal)' }}
                      >
                        <Download className="h-3 w-3" />
                        <span>Export CSV</span>
                      </a>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="eco-table w-full text-left border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-4 py-2.5">Period</th>
                        <th className="px-4 py-2.5 text-right">Value</th>
                        <th className="px-4 py-2.5 hidden sm:table-cell">Unit</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 hidden md:table-cell">Source Release</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedObservations.map((o) => (
                        <tr key={`${o.period}-${o.vintageId}`}>
                          <td className="px-4 py-2 eco-num font-medium" style={{ color: 'var(--eco-ink)' }}>
                            <EcoYearBadge period={o.period} statusFlag={o.statusFlag} compact />
                          </td>
                          <td className="px-4 py-2 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {formatEcoValue(o.valueNum, o.unit ?? indicator.unit, false, indicator.title)}
                          </td>
                          <td className="px-4 py-2 hidden sm:table-cell" style={{ color: 'var(--eco-muted)' }}>
                            {o.unit ?? indicator.unit ?? '—'}
                          </td>
                          <td className="px-4 py-2">
                            <span
                              className="text-[11px] font-medium capitalize"
                              style={{
                                color:
                                  o.statusFlag === 'projection' || o.statusFlag === 'forecast'
                                    ? 'var(--eco-ochre)'
                                    : o.statusFlag === 'estimate'
                                      ? 'var(--eco-cobalt)'
                                      : 'var(--eco-teal)',
                              }}
                            >
                              {o.statusFlag}
                            </span>
                          </td>
                          <td className="px-4 py-2 hidden md:table-cell eco-num" style={{ color: 'var(--eco-muted)' }}>
                            {o.publicationDate ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {totalObsPages > 1 && (
                  <div className="px-4 py-2.5 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--eco-border)' }}>
                    <button
                      type="button"
                      disabled={obsPage <= 1}
                      onClick={() => setObsPage((p) => Math.max(1, p - 1))}
                      className="eco-btn-secondary px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>
                      Page {obsPage} of {totalObsPages}
                    </span>
                    <button
                      type="button"
                      disabled={obsPage >= totalObsPages}
                      onClick={() => setObsPage((p) => Math.min(totalObsPages, p + 1))}
                      className="eco-btn-secondary px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Geographic Coverage Explorer */}
            {seriesList.length > 1 && (
              <section className="eco-card overflow-hidden">
                <div className="p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderColor: 'var(--eco-border)' }}>
                  <div>
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      Geographic Coverage ({seriesList.length} economies &amp; aggregates)
                    </h2>
                    <p className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                      Select any economy to view its historical series above.
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--eco-muted)' }} />
                    <input
                      type="search"
                      value={geoQuery}
                      onChange={(e) => setGeoQuery(e.target.value)}
                      placeholder="Filter economy..."
                      className="eco-input h-8 pl-8 pr-2.5 text-xs w-48"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="eco-table w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0">
                      <tr>
                        <th className="px-4 py-2">Economy</th>
                        <th className="px-4 py-2 text-right">Latest Value</th>
                        <th className="px-4 py-2 text-right">Period</th>
                        <th className="px-4 py-2 text-right hidden sm:table-cell">Historical Span</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGeoSeries.slice(0, 120).map((s) => {
                        const isSelected = selectedSeries?.id === s.id;
                        return (
                          <tr key={s.id} style={isSelected ? { backgroundColor: 'var(--eco-cobalt-soft)' } : undefined}>
                            <td className="px-4 py-2">
                              <button
                                type="button"
                                onClick={() => handleEntityChange(s.entitySlug ?? s.entityId)}
                                className="font-medium hover:underline cursor-pointer text-left"
                                style={{ color: isSelected ? 'var(--eco-cobalt)' : 'var(--eco-ink)' }}
                              >
                                {formatCompactCountryName(s.entityName ?? s.entityId)}
                              </button>
                            </td>
                            <td className="px-4 py-2 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                              {formatEcoValue(s.latestValue, s.unit ?? indicator.unit, true, indicator.title)}
                            </td>
                            <td className="px-4 py-2 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                              {s.latestPeriod ? <EcoYearBadge period={s.latestPeriod} compact /> : '—'}
                            </td>
                            <td className="px-4 py-2 text-right eco-num hidden sm:table-cell" style={{ color: 'var(--eco-muted)' }}>
                              {s.earliestPeriod && s.latestPeriod ? `${s.earliestPeriod}–${s.latestPeriod}` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Related Indicators */}
            {relatedIndicators.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-base font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                  Related Indicators
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {relatedIndicators.map((rel) => (
                    <Link
                      key={rel.id}
                      to={`/economia/indicators/${encodeURIComponent(rel.id)}${selectedSeries?.entitySlug ? `?entity=${encodeURIComponent(selectedSeries.entitySlug)}` : ''}`}
                      className="eco-card eco-card-hover p-4 block space-y-1.5"
                    >
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--eco-cobalt)' }}>
                        {rel.providerName ?? rel.providerId} · {rel.frequency}
                      </div>
                      <div className="text-sm font-semibold leading-snug line-clamp-2" style={{ color: 'var(--eco-ink)' }}>
                        {rel.title}
                      </div>
                      <div className="text-[11px] pt-1">
                        <EcoAvailabilityText
                          observationsCount={rel.observationsCount}
                          countriesCount={rel.countriesCount}
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
