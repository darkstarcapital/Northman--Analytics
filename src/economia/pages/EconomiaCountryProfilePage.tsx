import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft, ChevronDown, ChevronRight, ChevronUp, Search } from 'lucide-react';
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
  ECO_EASE,
  EcoAnimatedValue,
  EcoAttributionBar,
  EcoDataInfoButton,
  EcoErrorPanel,
  EcoLoadingPanel,
  EcoSparkline,
  EcoYearBadge,
  describeUnitScale,
  formatEcoDelta,
  formatEcoValue,
  getCanonicalIndicatorLabel,
} from '../components/EconomiaCommon';
import { ECO_SERIES_COLORS, EconomiaChart } from '../components/EconomiaChart';

const STRUCTURE_INDICATOR_IDS = [
  { id: 'world_bank:NV.AGR.TOTL.ZS', label: 'Agriculture, Forestry & Fishing', color: '#16A394' },
  { id: 'world_bank:NV.IND.TOTL.ZS', label: 'Industry (incl. Construction)', color: '#356AE6' },
  { id: 'world_bank:NV.IND.MANF.ZS', label: 'Manufacturing', color: '#5B5BD6' },
  { id: 'world_bank:NV.SRV.TOTL.ZS', label: 'Services', color: '#B9821F' },
];

export function EconomiaCountryProfilePage() {
  const { countrySlug = '' } = useParams();
  const [detail, setDetail] = useState<EconomiaCountryDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [frequencyFilter, setFrequencyFilter] = useState<string>('all');
  const [seriesQuery, setSeriesQuery] = useState('');
  const [seriesItems, setSeriesItems] = useState<
    Array<EconomiaSeriesRecord & { indicatorTitle: string; categoryId: EconomiaCategoryId }>
  >([]);
  const [seriesTotal, setSeriesTotal] = useState(0);

  const [selectedSeries, setSelectedSeries] = useState<EconomiaSeriesRecord | null>(null);
  const [selectedObs, setSelectedObs] = useState<EconomiaObservationRecord[]>([]);
  const [obsLoading, setObsLoading] = useState(false);
  const [showUnavailableDomains, setShowUnavailableDomains] = useState(false);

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
          d.seriesSample.find((s) => s.indicatorId === 'world_bank:NY.GDP.MKTP.KD.ZG') ??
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
    setFrequencyFilter('all');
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
          frequency: frequencyFilter,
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
  }, [categoryFilter, providerFilter, frequencyFilter, seriesQuery]);

  // Only show genuine persisted economic structure series (% of GDP) — never fabricated
  const structureShares = useMemo(() => {
    if (!detail) return [];
    const results: Array<{
      id: string;
      label: string;
      value: number;
      period: string | null;
      color: string;
      indicatorId: string;
    }> = [];
    for (const def of STRUCTURE_INDICATOR_IDS) {
      const match =
        detail.seriesSample.find((s) => s.indicatorId === def.id && s.latestValue !== null) ??
        seriesItems.find((s) => s.indicatorId === def.id && s.latestValue !== null);
      if (match && match.latestValue !== null && Number.isFinite(match.latestValue)) {
        results.push({
          id: match.id,
          label: def.label,
          value: match.latestValue,
          period: match.latestPeriod,
          color: def.color,
          indicatorId: def.id,
        });
      }
    }
    return results;
  }, [detail, seriesItems]);

  const comparePeer =
    detail?.entity.slug === 'united-states' ? 'china' : 'united-states';

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <Link
            to="/economia/countries"
            className="inline-flex items-center gap-1.5 font-medium hover:underline"
            style={{ color: 'var(--eco-cobalt)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Countries &amp; Economies</span>
          </Link>
        </div>

        {loading && <EcoLoadingPanel label="Loading economy profile..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadDetail()} />}

        {detail && !loading && (
          <>
            {/* Economy Identity Header */}
            <motion.section
              className="eco-card p-6"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: ECO_EASE }}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  {detail.entity.flagEmoji && (
                    <div className="text-4xl leading-none select-none">{detail.entity.flagEmoji}</div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-cobalt)' }}>
                      <span>{detail.entity.entityType.replace(/_/g, ' ')}</span>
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
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs" style={{ color: 'var(--eco-muted)' }}>
                      {detail.entity.capital && (
                        <span>Capital: <strong style={{ color: 'var(--eco-ink-soft)' }}>{detail.entity.capital}</strong></span>
                      )}
                      {detail.entity.currencyCode && (
                        <span>
                          Currency: <strong style={{ color: 'var(--eco-ink-soft)' }}>
                            {detail.entity.currencyName ? `${detail.entity.currencyName} (${detail.entity.currencyCode})` : detail.entity.currencyCode}
                          </strong>
                        </span>
                      )}
                      {detail.entity.incomeLevel && (
                        <span>Income Group: <strong style={{ color: 'var(--eco-ink-soft)' }}>{detail.entity.incomeLevel}</strong></span>
                      )}
                      {detail.entity.subregion && (
                        <span>Subregion: <strong style={{ color: 'var(--eco-ink-soft)' }}>{detail.entity.subregion}</strong></span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
                  <Link
                    to={`/economia/rankings?indicator=world_bank:NY.GDP.MKTP.CD`}
                    className="eco-btn-secondary px-3 py-1.5 text-xs font-semibold"
                  >
                    Global Rankings
                  </Link>
                  <Link
                    to={`/economia/compare?entities=${encodeURIComponent(`${detail.entity.slug},${comparePeer}`)}&indicator=world_bank:NY.GDP.MKTP.KD.ZG`}
                    className="eco-btn-primary px-3 py-1.5 text-xs font-semibold active:scale-[0.98]"
                  >
                    Open in Compare
                  </Link>
                </div>
              </div>
            </motion.section>

            {/* Headline Macroeconomic Metrics */}
            {detail.headlineMetrics.some((m) => m.value !== null) && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                    Key Economic Indicators
                  </h2>
                  <span className="text-xs" style={{ color: 'var(--eco-muted)' }}>
                    Latest published values only — missing metrics omitted
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {detail.headlineMetrics
                    .filter((m) => m.value !== null && Number.isFinite(m.value))
                    .map((m, idx) => {
                      const delta = formatEcoDelta({
                        changeAbs: m.changeAbs,
                        changePct: m.changePct,
                        unit: m.unit,
                        labelHint: m.label,
                        indicatorId: m.indicatorId,
                        previousPeriod: m.previousPeriod,
                      });
                      const canonicalLabel = getCanonicalIndicatorLabel(m.indicatorId, m.label);
                      return (
                        <motion.div
                          key={m.indicatorId}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.36, delay: Math.min(idx, 7) * 0.045, ease: ECO_EASE }}
                          className="eco-card eco-card-hover p-4 flex flex-col justify-between gap-2.5 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=${encodeURIComponent(detail.entity.slug)}`}
                                className="text-xs font-semibold leading-snug hover:underline block"
                                style={{ color: 'var(--eco-ink-soft)' }}
                              >
                                {canonicalLabel}
                              </Link>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] mt-1" style={{ color: 'var(--eco-muted)' }}>
                                <span>{m.providerName}</span>
                                <span>·</span>
                                <EcoYearBadge period={m.period} statusFlag={m.statusFlag} compact />
                              </div>
                            </div>
                            <EcoDataInfoButton
                              title={canonicalLabel}
                              providerName={m.providerName}
                              unit={m.unit}
                              period={m.period}
                              frequency={m.frequency}
                              lastUpdated={m.retrievedAt}
                              statusFlag={m.statusFlag}
                              attributionText={m.attributionText}
                              sourceUrl={m.sourceUrl}
                            />
                          </div>

                          <div className="flex items-end justify-between gap-2 min-w-0">
                            <div className="min-w-0">
                              <div className="text-xl font-bold eco-num tracking-[-0.02em] whitespace-nowrap" style={{ color: 'var(--eco-ink)' }}>
                                <EcoAnimatedValue value={m.value} unit={m.unit} compact labelHint={m.label} />
                              </div>
                              {delta && (
                                <span
                                  className="inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] eco-num mt-1 font-semibold whitespace-nowrap"
                                  style={{ backgroundColor: delta.bg, color: delta.color }}
                                >
                                  {delta.text}
                                </span>
                              )}
                            </div>
                            <EcoSparkline points={m.history} width={72} height={26} color="#2563eb" />
                          </div>
                        </motion.div>
                      );
                    })}
                </div>
              </section>
            )}

            {/* Economic Structure Breakdown (rendered strictly when real % GDP series exist) */}
            {structureShares.length > 0 && (() => {
              const nonOverlapping = structureShares.filter(
                (s) => s.indicatorId !== 'world_bank:NV.IND.MANF.ZS'
              );
              const rawSum = nonOverlapping.reduce((acc, s) => acc + Math.max(0, s.value), 0);
              const denom = rawSum > 100.5 ? rawSum : 100;
              const residual = rawSum < 99.5 ? Math.max(0, 100 - rawSum) : 0;
              const hasResidual = residual >= 0.5;
              const hasManufacturing = structureShares.some(
                (s) => s.indicatorId === 'world_bank:NV.IND.MANF.ZS'
              );
              return (
                <section className="eco-card p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      Economic Structure (% of GDP)
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                      Published sector shares plotted against 100% of GDP.
                      {hasManufacturing ? ' Manufacturing is a subset of Industry (not double-counted in the bar).' : ''}
                    </p>
                  </div>

                  {/* True-scale stacked horizontal bar (out of 100% of GDP) */}
                  {nonOverlapping.length >= 2 && rawSum > 0 && (
                    <div className="space-y-2">
                      <div className="flex h-3.5 w-full rounded-full overflow-hidden gap-[1.5px] bg-[#f1f5f9]">
                        {nonOverlapping.map((seg, i) => (
                          <motion.div
                            key={`seg-${seg.id}`}
                            initial={{ scaleX: 0 }}
                            whileInView={{ scaleX: 1 }}
                            viewport={{ once: true, amount: 'some' }}
                            transition={{ duration: 0.55, delay: i * 0.05, ease: ECO_EASE }}
                            style={{
                              width: `${(Math.max(0, seg.value) / denom) * 100}%`,
                              transformOrigin: 'left center',
                              backgroundColor: seg.color,
                            }}
                            title={`${seg.label}: ${seg.value.toFixed(1)}%${seg.period ? ` (${seg.period})` : ''}`}
                          />
                        ))}
                        {hasResidual && (
                          <motion.div
                            initial={{ scaleX: 0 }}
                            whileInView={{ scaleX: 1 }}
                            viewport={{ once: true, amount: 'some' }}
                            transition={{ duration: 0.55, delay: nonOverlapping.length * 0.05, ease: ECO_EASE }}
                            style={{
                              width: `${(residual / denom) * 100}%`,
                              transformOrigin: 'left center',
                              backgroundColor: '#cbd5e1',
                            }}
                            title={`Other / Residual (incl. taxes less subsidies & statistical discrepancy): ${residual.toFixed(1)}%`}
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                        {nonOverlapping.map((seg) => (
                          <span key={`leg-${seg.id}`} className="inline-flex items-center gap-1.5 eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                            <span>{seg.label.split(',')[0].split('(')[0].trim()}</span>
                            <strong style={{ color: 'var(--eco-ink)' }}>{seg.value.toFixed(1)}%</strong>
                          </span>
                        ))}
                        {hasResidual && (
                          <span className="inline-flex items-center gap-1.5 eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: '#cbd5e1' }} />
                            <span>Other / Residual</span>
                            <strong style={{ color: 'var(--eco-ink)' }}>{residual.toFixed(1)}%</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1">
                    {structureShares.map((item, idx) => (
                      <Link
                        key={item.id}
                        to={`/economia/indicators/${encodeURIComponent(item.indicatorId)}?entity=${encodeURIComponent(detail.entity.slug)}`}
                        className="grid grid-cols-[minmax(120px,195px)_1fr_auto] items-center gap-2.5 sm:gap-3 text-xs hover:opacity-85 transition-opacity"
                      >
                        <span className="flex items-center gap-2 min-w-0 font-medium" style={{ color: 'var(--eco-ink)' }}>
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <div className="h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--eco-surface-alt)' }}>
                          <motion.div
                            className="h-full rounded-full"
                            initial={{ scaleX: 0 }}
                            whileInView={{ scaleX: 1 }}
                            viewport={{ once: true, amount: 'some' }}
                            transition={{ duration: 0.55, delay: idx * 0.05, ease: ECO_EASE }}
                            style={{
                              width: `${Math.max(2, Math.min(100, item.value))}%`,
                              transformOrigin: 'left center',
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                        <span className="eco-num font-semibold whitespace-nowrap inline-flex items-center gap-1.5" style={{ color: 'var(--eco-ink)' }}>
                          <span>{item.value.toFixed(1)}%</span>
                          {item.period && <EcoYearBadge period={item.period} compact />}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })()}

            {/* Interactive Chart Panel for Selected Series */}
            {selectedSeries && (
              <section className="eco-card p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-teal)' }}>
                      {selectedSeries.frequency} Time Series
                    </div>
                    <h2 className="mt-0.5 text-lg font-semibold" style={{ color: 'var(--eco-ink)' }}>
                      {getCanonicalIndicatorLabel(selectedSeries.indicatorId, selectedSeries.title)}
                    </h2>
                    <p className="text-xs mt-0.5 eco-num" style={{ color: 'var(--eco-muted)' }}>
                      Unit: {describeUnitScale(selectedSeries.unit, selectedObs.map((o) => o.valueNum))} · {selectedSeries.earliestPeriod ?? '—'} to {selectedSeries.latestPeriod ?? '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <EcoDataInfoButton
                      title={getCanonicalIndicatorLabel(selectedSeries.indicatorId, selectedSeries.title)}
                      providerName={selectedSeries.providerName ?? selectedSeries.providerId}
                      unit={selectedSeries.unit}
                      period={
                        selectedSeries.earliestPeriod && selectedSeries.latestPeriod
                          ? `${selectedSeries.earliestPeriod}–${selectedSeries.latestPeriod}`
                          : selectedSeries.latestPeriod
                      }
                      frequency={selectedSeries.frequency}
                      lastUpdated={selectedSeries.lastRetrievedAt}
                      attributionText={selectedSeries.attributionText}
                      notes={selectedSeries.methodology}
                      seriesId={selectedSeries.id}
                      canExport={selectedSeries.canExport}
                    />
                    <Link
                      to={`/economia/indicators/${encodeURIComponent(selectedSeries.indicatorId)}?entity=${encodeURIComponent(detail.entity.slug)}`}
                      className="eco-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                    >
                      <span>Indicator detail</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {obsLoading ? (
                  <EcoLoadingPanel label="Loading observations..." />
                ) : (
                  <EconomiaChart
                    title={`${detail.entity.name} — ${selectedSeries.title}`}
                    allowFullscreen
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
                    height={275}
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

            {/* Economic Domain Coverage */}
            <section className="eco-card p-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Economic Domains
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--eco-muted)' }}>
                    Select a topic below to filter available time series for {detail.entity.name}.
                  </p>
                </div>
                {categoryFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className="text-xs font-semibold hover:underline cursor-pointer self-start sm:self-auto"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    Show all domains
                  </button>
                )}
              </div>
              {(() => {
                const activeDomains = detail.coverage.categories.filter(
                  (c) => c.status === 'available' || c.status === 'partial'
                );
                const unavailableDomains = detail.coverage.categories.filter(
                  (c) => c.status !== 'available' && c.status !== 'partial'
                );
                const renderTile = (cat: (typeof detail.coverage.categories)[number], dimmed = false) => {
                  const active = categoryFilter === cat.categoryId;
                  const statusLabel =
                    cat.status === 'available'
                      ? 'Available'
                      : cat.status === 'partial'
                        ? 'Partial'
                        : 'Not yet available';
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
                      className={`text-left rounded-xl border p-2.5 transition-colors cursor-pointer min-h-[56px] ${
                        dimmed ? 'opacity-65 hover:opacity-100' : ''
                      }`}
                      style={{
                        backgroundColor: active ? 'var(--eco-cobalt-soft)' : 'var(--eco-surface)',
                        borderColor: active ? 'var(--eco-cobalt)' : 'var(--eco-border)',
                      }}
                    >
                      <div className="text-xs font-medium leading-tight truncate" style={{ color: 'var(--eco-ink)' }}>
                        {cat.shortLabel}
                      </div>
                      <div className="mt-1 text-[10.5px] font-medium" style={{ color: statusColor }}>
                        {statusLabel}
                      </div>
                    </button>
                  );
                };
                return (
                  <>
                    {activeDomains.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {activeDomains.map((cat) => renderTile(cat, false))}
                      </div>
                    )}
                    {unavailableDomains.length > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setShowUnavailableDomains((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:text-[#0f172a]"
                          style={{ color: 'var(--eco-muted)' }}
                        >
                          <span>Coming soon ({unavailableDomains.length})</span>
                          {showUnavailableDomains ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                        {showUnavailableDomains && (
                          <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                            {unavailableDomains.map((cat) => renderTile(cat, true))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </section>

            {/* Time Series Explorer (Separated by Frequency) */}
            <section className="eco-card overflow-hidden">
              <div className="p-4 border-b space-y-3" style={{ borderColor: 'var(--eco-border)' }}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Published Time Series ({seriesTotal})
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:flex-initial">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--eco-muted)' }} />
                      <input
                        type="search"
                        value={seriesQuery}
                        onChange={(e) => setSeriesQuery(e.target.value)}
                        placeholder="Filter series..."
                        className="eco-input h-9 pl-8 pr-2.5 text-xs w-full sm:w-44"
                      />
                    </div>
                    <select
                      aria-label="Filter by provider"
                      value={providerFilter}
                      onChange={(e) => setProviderFilter(e.target.value)}
                      className="eco-input h-9 px-2.5 text-xs w-full sm:w-auto min-w-0"
                    >
                      <option value="all">All sources</option>
                      {detail.availableProviders.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {detail.availableFrequencies.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[11px] mr-1" style={{ color: 'var(--eco-muted)' }}>Frequency:</span>
                    {['all', ...detail.availableFrequencies].map((freq) => {
                      const active = frequencyFilter === freq;
                      return (
                        <button
                          key={freq}
                          type="button"
                          onClick={() => setFrequencyFilter(freq)}
                          className="px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--eco-cobalt)' : 'var(--eco-surface)',
                            color: active ? '#FFFFFF' : 'var(--eco-ink-soft)',
                            borderColor: active ? 'var(--eco-cobalt)' : 'var(--eco-border)',
                          }}
                        >
                          {freq === 'all' ? 'All frequencies' : freq}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {seriesItems.length === 0 ? (
                <div className="p-8 text-center text-xs" style={{ color: 'var(--eco-muted)' }}>
                  No published time series match the selected domain, source, or frequency filters.
                </div>
              ) : (
                <>
                  {/* Mobile Stacked Cards (zero horizontal clipping!) */}
                  <div className="md:hidden divide-y divide-[#f1f5f9]">
                    {seriesItems.map((s) => (
                      <div key={`m-${s.id}`} className="p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                void selectSeries(s);
                                window.scrollTo({ top: 380, behavior: 'smooth' });
                              }}
                              className="text-left text-[13px] font-semibold leading-snug hover:underline cursor-pointer"
                              style={{ color: selectedSeries?.id === s.id ? 'var(--eco-cobalt)' : 'var(--eco-ink)' }}
                            >
                              {getCanonicalIndicatorLabel(s.indicatorId, s.indicatorTitle)}
                            </button>
                            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                              {s.providerName ?? s.providerId} · {s.frequency}
                            </div>
                          </div>
                          <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                            <span className="text-sm font-bold eco-num" style={{ color: 'var(--eco-ink)' }}>
                              {formatEcoValue(s.latestValue, s.unit, true, s.indicatorTitle)}
                            </span>
                            {s.latestPeriod && <EcoYearBadge period={s.latestPeriod} compact />}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              void selectSeries(s);
                              window.scrollTo({ top: 380, behavior: 'smooth' });
                            }}
                            className="inline-flex items-center justify-center rounded-lg border px-2.5 min-h-[34px] text-[11.5px] font-semibold bg-white cursor-pointer"
                            style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
                          >
                            Chart
                          </button>
                          <Link
                            to={`/economia/compare?indicator=${encodeURIComponent(s.indicatorId)}&entities=${encodeURIComponent(`${detail.entity.slug},${comparePeer}`)}`}
                            className="inline-flex items-center justify-center rounded-lg border px-2.5 min-h-[34px] text-[11.5px] font-semibold bg-white"
                            style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
                          >
                            Compare
                          </Link>
                          <Link
                            to={`/economia/indicators/${encodeURIComponent(s.indicatorId)}?entity=${encodeURIComponent(detail.entity.slug)}`}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 min-h-[34px] text-[11.5px] font-semibold"
                            style={{ backgroundColor: 'var(--eco-cobalt-soft)', color: 'var(--eco-cobalt)' }}
                          >
                            <span>Open</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="eco-table w-full text-left border-collapse text-xs">
                      <thead>
                        <tr>
                          <th className="px-4 py-2.5">Indicator</th>
                          <th className="px-4 py-2.5">Source</th>
                          <th className="px-4 py-2.5">Frequency</th>
                          <th className="px-4 py-2.5 text-right">Latest Value</th>
                          <th className="px-4 py-2.5 text-right">Period</th>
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
                                {getCanonicalIndicatorLabel(s.indicatorId, s.indicatorTitle)}
                              </button>
                            </td>
                            <td className="px-4 py-2.5" style={{ color: 'var(--eco-ink-soft)' }}>
                              {s.providerName ?? s.providerId}
                            </td>
                            <td className="px-4 py-2.5" style={{ color: 'var(--eco-muted)' }}>
                              {s.frequency}
                            </td>
                            <td className="px-4 py-2.5 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                              {formatEcoValue(s.latestValue, s.unit, true, s.indicatorTitle)}
                            </td>
                            <td className="px-4 py-2.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                              {s.latestPeriod ? <EcoYearBadge period={s.latestPeriod} compact /> : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <Link
                                to={`/economia/indicators/${encodeURIComponent(s.indicatorId)}?entity=${encodeURIComponent(detail.entity.slug)}`}
                                className="font-semibold hover:underline"
                                style={{ color: 'var(--eco-cobalt)' }}
                              >
                                Open
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
