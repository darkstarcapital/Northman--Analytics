import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { AlertTriangle, Download, X } from 'lucide-react';
import type {
  EconomiaComparisonPayload,
  EconomiaCountrySummary,
  EconomiaEntityType,
} from '../../types/economia';
import {
  compareEconomiaCountries,
  compareEconomiaMultipleIndicators,
  getEconomiaCountries,
} from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  ECO_EASE,
  EcoAttributionBar,
  EcoDataInfoButton,
  EcoErrorPanel,
  EcoLoadingPanel,
  EcoYearBadge,
  formatCompactCountryName,
  formatEcoValue,
  getCanonicalIndicatorLabel,
} from '../components/EconomiaCommon';
import {
  ECO_SERIES_COLORS,
  EconomiaChart,
  EconomiaHorizontalBarChart,
} from '../components/EconomiaChart';

const COMPARE_INDICATORS = [
  { id: 'world_bank:NY.GDP.MKTP.KD.ZG', label: 'GDP growth (annual %)' },
  { id: 'world_bank:NY.GDP.MKTP.CD', label: 'GDP (current US$)' },
  { id: 'world_bank:NY.GDP.PCAP.CD', label: 'GDP per capita (current US$)' },
  { id: 'world_bank:FP.CPI.TOTL.ZG', label: 'Inflation, consumer prices (annual %)' },
  { id: 'world_bank:SL.UEM.TOTL.ZS', label: 'Unemployment, total (% of labor force)' },
  { id: 'world_bank:SL.UEM.1524.ZS', label: 'Unemployment, youth total (% ages 15–24)' },
  { id: 'world_bank:GC.DOD.TOTL.GD.ZS', label: 'Central government debt, total (% of GDP)' },
  { id: 'world_bank:BN.CAB.XOKA.GD.ZS', label: 'Current account balance (% of GDP)' },
  { id: 'world_bank:NE.EXP.GNFS.ZS', label: 'Exports of goods and services (% of GDP)' },
  { id: 'world_bank:SP.DYN.LE00.IN', label: 'Life expectancy at birth (years)' },
  { id: 'world_bank:EG.FEC.RNEW.ZS', label: 'Renewable energy consumption (% of total)' },
  { id: 'world_bank:SP.POP.TOTL', label: 'Population, total' },
  { id: 'imf:NGDP_RPCH', label: 'GDP growth, IMF (annual %, incl. proj.)' },
  { id: 'imf:PCPIPCH', label: 'Inflation, IMF (annual %, incl. proj.)' },
  { id: 'imf:GGXWDG_NGDP', label: 'General government gross debt (% of GDP)' },
];

type CompareViewMode = 'line' | 'bar' | 'index100' | 'table';

const MAX_ECONOMIES = 10;
const MAX_INDICATORS = 4;

function formatEntityTypeLabel(type: EconomiaEntityType): string {
  switch (type) {
    case 'country':
      return 'Country';
    case 'territory':
      return 'Territory';
    case 'world_aggregate':
      return 'World Aggregate';
    case 'regional_aggregate':
      return 'Regional Aggregate';
    case 'economic_group':
      return 'Economic Group';
    default:
      return 'Other Area';
  }
}

function csvSafeCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function computeNormalizedSeries(comparison: EconomiaComparisonPayload): {
  basePeriod: string | null;
  eligible: boolean;
  reason?: string;
  series: Array<{
    id: string;
    label: string;
    color: string;
    points: Array<{ period: string; value: number | null; statusFlag?: string }>;
  }>;
} {
  const available = comparison.series.filter((s) => s.available && s.observations.length > 0);
  if (available.length < 2) {
    return {
      basePeriod: null,
      eligible: false,
      reason: 'Select at least two economies with published observations to compute an indexed comparison.',
      series: [],
    };
  }
  const unitLower = (comparison.indicator.unit ?? '').toLowerCase();
  const isRateOrPct = unitLower.includes('%') || unitLower.includes('percent');
  if (isRateOrPct) {
    return {
      basePeriod: null,
      eligible: false,
      reason: 'Index=100 normalization is disabled for percentage/rate indicators because dividing by near-zero or negative rates distorts interpretation.',
      series: [],
    };
  }

  // Find earliest common period where every available series has a strictly positive observation
  const maps = available.map((s) => {
    const m = new Map<string, number>();
    for (const o of s.observations) {
      if (o.valueNum !== null && Number.isFinite(o.valueNum) && o.valueNum > 0) {
        m.set(o.period, o.valueNum);
      }
    }
    return m;
  });

  const commonPeriods = [...maps[0].keys()]
    .filter((p) => maps.every((m) => m.has(p)))
    .sort();

  if (commonPeriods.length < 2) {
    return {
      basePeriod: null,
      eligible: false,
      reason: 'No common positive baseline period spans at least two periods across the selected economies.',
      series: [],
    };
  }

  const basePeriod = commonPeriods[0];
  const baseIdx = comparison.periods.indexOf(basePeriod);
  const series = available.map((s, idx) => {
    const baseVal = maps[idx].get(basePeriod)!;
    const pts = s.observations
      .filter((o) => (baseIdx >= 0 ? o.period >= basePeriod : true))
      .map((o) => ({
        period: o.period,
        value:
          o.valueNum !== null && Number.isFinite(o.valueNum)
            ? Number(((o.valueNum / baseVal) * 100).toFixed(2))
            : null,
        statusFlag: o.statusFlag,
      }));
    return {
      id: s.series.id,
      label: `${s.entity.name}`,
      color: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length],
      points: pts,
    };
  });

  return { basePeriod, eligible: true, series };
}

function downloadComparisonCsv(comparisons: EconomiaComparisonPayload[]) {
  const rows: string[] = [
    [
      'indicator_id',
      'indicator_title',
      'provider',
      'entity_name',
      'entity_type',
      'iso3',
      'period',
      'value',
      'unit',
      'status_flag',
      'attribution',
    ]
      .map(csvSafeCell)
      .join(','),
  ];

  for (const comp of comparisons) {
    if (!comp.indicator.canExport) continue;
    for (const s of comp.series) {
      if (!s.available || !s.series.canExport) continue;
      for (const o of s.observations) {
        rows.push(
          [
            comp.indicator.id,
            comp.indicator.title,
            comp.indicator.providerName ?? comp.indicator.providerId,
            s.entity.name,
            s.entity.entityType,
            s.entity.iso3 ?? '',
            o.period,
            o.valueNum ?? '',
            o.unit ?? comp.indicator.unit ?? '',
            o.statusFlag,
            comp.indicator.attributionText,
          ]
            .map(csvSafeCell)
            .join(',')
        );
      }
    }
  }

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `northman-economia-comparison-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function ComparisonPanel({
  comparison,
  viewMode,
}: {
  comparison: EconomiaComparisonPayload;
  viewMode: CompareViewMode;
}) {
  const norm = useMemo(() => computeNormalizedSeries(comparison), [comparison]);
  const barItems = useMemo(
    () =>
      comparison.series
        .filter((s) => s.available && s.series.latestValue !== null)
        .map((s) => ({
          id: s.series.id,
          label: s.entity.name,
          flagEmoji: s.entity.flagEmoji,
          value: s.series.latestValue!,
          period: s.series.latestPeriod,
        }))
        .sort((a, b) => b.value - a.value),
    [comparison]
  );

  const displayTitle = getCanonicalIndicatorLabel(comparison.indicator.id, comparison.indicator.title);

  return (
    <section className="eco-card p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {displayTitle}
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
            {comparison.indicator.providerName ?? comparison.indicator.providerId} · Unit:{' '}
            {comparison.indicator.unit ?? 'see source'} · {comparison.indicator.frequency}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <EcoDataInfoButton
            title={displayTitle}
            providerName={comparison.indicator.providerName ?? comparison.indicator.providerId}
            unit={comparison.indicator.unit}
            frequency={comparison.indicator.frequency}
            lastUpdated={comparison.indicator.lastRetrievedAt}
            licenseLabel={comparison.indicator.licenseLabel}
            attributionText={comparison.indicator.attributionText}
            notes={comparison.indicator.limitations}
            sourceUrl={comparison.indicator.sourceUrl}
          />
          <Link
            to={`/economia/indicators/${encodeURIComponent(comparison.indicator.id)}`}
            className="text-xs font-semibold hover:underline hidden sm:inline"
            style={{ color: 'var(--eco-cobalt)' }}
          >
            Indicator details
          </Link>
        </div>
      </div>

      {/* Mode Views */}
      {viewMode === 'line' && (
        <EconomiaChart
          title={comparison.indicator.title}
          allowFullscreen
          series={comparison.series
            .filter((s) => s.available)
            .map((s, idx) => ({
              id: s.series.id,
              label: s.entity.name,
              color: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length],
              points: s.observations.map((o) => ({
                period: o.period,
                value: o.valueNum,
                statusFlag: o.statusFlag,
              })),
            }))}
          unit={comparison.indicator.unit}
          height={320}
        />
      )}

      {viewMode === 'bar' && (
        barItems.length > 0 ? (
          <div className="space-y-2">
            <div className="text-[11.5px]" style={{ color: 'var(--eco-muted)' }}>
              Latest published observation per selected economy (reference period shown on each bar).
            </div>
            <EconomiaHorizontalBarChart
              items={barItems}
              unit={comparison.indicator.unit}
              labelHint={comparison.indicator.title}
              limit={MAX_ECONOMIES}
            />
          </div>
        ) : (
          <div className="text-xs py-6 text-center" style={{ color: 'var(--eco-muted)' }}>
            No published observations available for this indicator.
          </div>
        )
      )}

      {viewMode === 'index100' && (
        norm.eligible ? (
          <div className="space-y-2">
            <div className="text-[11.5px]" style={{ color: 'var(--eco-muted)' }}>
              Indexed to <strong>100</strong> at earliest common valid period (<strong>{norm.basePeriod}</strong>). Values reflect cumulative relative change from that base year.
            </div>
            <EconomiaChart
              title={`${comparison.indicator.title} (Index, ${norm.basePeriod} = 100)`}
              allowFullscreen
              series={norm.series}
              unit="Index"
              height={320}
            />
          </div>
        ) : (
          <div
            className="rounded-lg border px-4 py-3 text-xs"
            style={{
              backgroundColor: 'var(--eco-surface-alt)',
              borderColor: 'var(--eco-border)',
              color: 'var(--eco-ink-soft)',
            }}
          >
            {norm.reason}
          </div>
        )
      )}

      {viewMode === 'table' && (
        <div className="overflow-x-auto">
          <table className="eco-table w-full text-left border-collapse text-xs">
            <thead>
              <tr>
                <th className="px-3 py-2.5">Economy</th>
                <th className="px-3 py-2.5 hidden sm:table-cell">Entity Type</th>
                <th className="px-3 py-2.5 text-right">Latest Value</th>
                <th className="px-3 py-2.5 text-right">Period</th>
                <th className="px-3 py-2.5 text-right hidden md:table-cell">Historical Range</th>
                <th className="px-3 py-2.5">Availability</th>
              </tr>
            </thead>
            <tbody>
              {comparison.series.map((s, idx) => (
                <tr key={s.entity.id}>
                  <td className="px-3 py-2.5">
                    <Link
                      to={`/economia/countries/${s.entity.slug}`}
                      className="inline-flex items-center gap-2 font-semibold hover:underline"
                      style={{ color: 'var(--eco-ink)' }}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length] }}
                      />
                      {s.entity.flagEmoji && <span>{s.entity.flagEmoji}</span>}
                      <span>{formatCompactCountryName(s.entity.name)}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 hidden sm:table-cell" style={{ color: 'var(--eco-muted)' }}>
                    {formatEntityTypeLabel(s.entity.entityType)}
                  </td>
                  <td className="px-3 py-2.5 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    {s.available
                      ? formatEcoValue(s.series.latestValue, s.series.unit ?? comparison.indicator.unit, false, comparison.indicator.title)
                      : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                    {s.available && s.series.latestPeriod ? (
                      <EcoYearBadge period={s.series.latestPeriod} compact />
                    ) : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right eco-num hidden md:table-cell" style={{ color: 'var(--eco-muted)' }}>
                    {s.available ? `${s.series.earliestPeriod ?? '—'}–${s.series.latestPeriod ?? '—'}` : '—'}
                  </td>
                  <td className="px-3 py-2.5" style={{ color: s.available ? 'var(--eco-teal)' : 'var(--eco-muted)' }}>
                    {s.available ? 'Available' : s.note ?? 'Not published'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Always show summary table underneath chart modes for instant precision */}
      {viewMode !== 'table' && (
        <div className="overflow-x-auto pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
          <table className="eco-table w-full text-left border-collapse text-xs">
            <thead>
              <tr>
                <th className="px-3 py-2">Economy</th>
                <th className="px-3 py-2 hidden sm:table-cell">Type</th>
                <th className="px-3 py-2 text-right">Latest Value</th>
                <th className="px-3 py-2 text-right">Period</th>
                <th className="px-3 py-2 text-right hidden md:table-cell">Range</th>
              </tr>
            </thead>
            <tbody>
              {comparison.series.map((s, idx) => (
                <tr key={s.entity.id}>
                  <td className="px-3 py-2">
                    <Link
                      to={`/economia/countries/${s.entity.slug}`}
                      className="inline-flex items-center gap-2 font-semibold hover:underline"
                      style={{ color: 'var(--eco-ink)' }}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length] }}
                      />
                      {s.entity.flagEmoji && <span>{s.entity.flagEmoji}</span>}
                      <span>{formatCompactCountryName(s.entity.name)}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 hidden sm:table-cell" style={{ color: 'var(--eco-muted)' }}>
                    {formatEntityTypeLabel(s.entity.entityType)}
                  </td>
                  <td className="px-3 py-2 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    {s.available
                      ? formatEcoValue(s.series.latestValue, s.series.unit ?? comparison.indicator.unit, false, comparison.indicator.title)
                      : '—'}
                  </td>
                  <td className="px-3 py-2 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                    {s.available && s.series.latestPeriod ? (
                      <EcoYearBadge period={s.series.latestPeriod} compact />
                    ) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right eco-num hidden md:table-cell" style={{ color: 'var(--eco-muted)' }}>
                    {s.available ? `${s.series.earliestPeriod ?? '—'}–${s.series.latestPeriod ?? '—'}` : 'No data'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <EcoAttributionBar
        providerName={comparison.indicator.providerName ?? comparison.indicator.providerId}
        licenseLabel={comparison.indicator.licenseLabel}
        attributionText={comparison.indicator.attributionText}
        sourceUrl={comparison.indicator.sourceUrl}
      />
    </section>
  );
}

export function EconomiaComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const indicatorsRaw =
    searchParams.get('indicators') ?? searchParams.get('indicator') ?? 'world_bank:NY.GDP.MKTP.KD.ZG';
  const entitiesRaw = searchParams.get('entities') ?? 'india,south-africa,australia';

  const selectedIndicators = useMemo(
    () =>
      indicatorsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .slice(0, MAX_INDICATORS),
    [indicatorsRaw]
  );

  const selectedSlugs = useMemo(
    () =>
      entitiesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .slice(0, MAX_ECONOMIES),
    [entitiesRaw]
  );

  const [viewMode, setViewMode] = useState<CompareViewMode>('line');
  const [countries, setCountries] = useState<EconomiaCountrySummary[]>([]);

  const [comparisons, setComparisons] = useState<EconomiaComparisonPayload[]>([]);
  const [topWarnings, setTopWarnings] = useState<EconomiaComparisonPayload['warnings']>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getEconomiaCountries({ entityType: 'all', sortBy: 'name' })
      .then((res) => setCountries(res.items))
      .catch(() => setCountries([]));
  }, []);

  const loadComparison = async () => {
    if (selectedSlugs.length === 0 || selectedIndicators.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      if (selectedIndicators.length === 1) {
        const res = await compareEconomiaCountries(selectedIndicators[0], selectedSlugs);
        setComparisons([res]);
        setTopWarnings(res.warnings);
      } else {
        const res = await compareEconomiaMultipleIndicators(selectedIndicators, selectedSlugs);
        setComparisons(res.comparisons);
        const merged = [...res.warnings];
        for (const comp of res.comparisons) {
          for (const w of comp.warnings) {
            if (!merged.some((m) => m.code === w.code && m.message === w.message)) {
              merged.push(w);
            }
          }
        }
        setTopWarnings(merged);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadComparison();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorsRaw, entitiesRaw]);

  const updateParams = (nextInds: string[], nextSlugs: string[]) => {
    const next = new URLSearchParams();
    if (nextInds.length === 1) next.set('indicator', nextInds[0]);
    else next.set('indicators', nextInds.join(','));
    next.set('entities', nextSlugs.join(','));
    setSearchParams(next);
  };

  const addCountryBySlug = (slug: string) => {
    if (!slug || selectedSlugs.includes(slug) || selectedSlugs.length >= MAX_ECONOMIES) return;
    updateParams(selectedIndicators, [...selectedSlugs, slug]);
  };

  const removeCountry = (slug: string) => {
    if (selectedSlugs.length <= 1) return;
    updateParams(selectedIndicators, selectedSlugs.filter((s) => s !== slug));
  };

  const addIndicatorById = (indId: string) => {
    if (!indId || selectedIndicators.includes(indId) || selectedIndicators.length >= MAX_INDICATORS) return;
    updateParams([...selectedIndicators, indId], selectedSlugs);
  };

  const removeIndicator = (indId: string) => {
    if (selectedIndicators.length <= 1) return;
    updateParams(selectedIndicators.filter((i) => i !== indId), selectedSlugs);
  };

  const canExportAny = comparisons.some(
    (c) => c.indicator.canExport && c.series.some((s) => s.available && s.series.canExport)
  );

  const entityMetaMap = useMemo(() => {
    const map = new Map<string, { name: string; type: EconomiaEntityType }>();
    for (const c of countries) {
      map.set(c.slug, { name: c.name, type: c.entityType });
    }
    for (const comp of comparisons) {
      for (const s of comp.series) {
        map.set(s.entity.slug, { name: s.entity.name, type: s.entity.entityType });
      }
    }
    return map;
  }, [countries, comparisons]);

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
              Side-by-Side Research
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
              Compare Economies
            </h1>
            <p className="mt-1 text-sm max-w-2xl" style={{ color: 'var(--eco-muted)' }}>
              Compare up to 10 economies across up to 4 indicators. Incompatible units are displayed on separate charts with automatic comparability disclosures.
            </p>
          </div>
          {canExportAny && !loading && (
            <button
              type="button"
              onClick={() => downloadComparisonCsv(comparisons)}
              className="eco-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer self-start sm:self-auto"
              style={{ color: 'var(--eco-teal)' }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>

        {/* Selector Controls */}
        <div className="eco-card p-4 space-y-4 overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Indicators Picker */}
            <div className="space-y-2 min-w-0">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--eco-muted)' }}>
                Indicators ({selectedIndicators.length} / {MAX_INDICATORS})
              </label>
              <select
                aria-label="Add indicator to compare"
                value=""
                disabled={selectedIndicators.length >= MAX_INDICATORS}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) addIndicatorById(val);
                  e.target.value = '';
                }}
                className="eco-input w-full min-w-0 max-w-full h-10 px-3 text-xs font-medium box-border disabled:opacity-50 cursor-pointer"
              >
                <option value="">
                  {selectedIndicators.length >= MAX_INDICATORS
                    ? `Max ${MAX_INDICATORS} indicators selected`
                    : 'Add indicator...'}
                </option>
                {COMPARE_INDICATORS.filter((opt) => !selectedIndicators.includes(opt.id)).map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {selectedIndicators.map((indId) => {
                  const found = COMPARE_INDICATORS.find((i) => i.id === indId);
                  const live = comparisons.find((c) => c.indicator.id === indId);
                  return (
                    <span
                      key={indId}
                      className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium max-w-full min-w-0"
                      style={{
                        borderColor: '#bdd2f5',
                        backgroundColor: 'var(--eco-cobalt-soft)',
                        color: 'var(--eco-cobalt)',
                      }}
                    >
                      <span className="truncate">
                        {found?.label ?? live?.indicator.title ?? indId}
                      </span>
                      {selectedIndicators.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeIndicator(indId)}
                          aria-label={`Remove ${found?.label ?? indId}`}
                          className="hover:opacity-70 cursor-pointer shrink-0"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Economies Picker */}
            <div className="space-y-2 min-w-0">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--eco-muted)' }}>
                Economies ({selectedSlugs.length} / {MAX_ECONOMIES})
              </label>
              <select
                aria-label="Add economy to compare"
                value=""
                disabled={selectedSlugs.length >= MAX_ECONOMIES}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) addCountryBySlug(val);
                  e.target.value = '';
                }}
                className="eco-input w-full min-w-0 max-w-full h-10 px-3 text-xs box-border disabled:opacity-50 cursor-pointer"
              >
                <option value="">
                  {selectedSlugs.length >= MAX_ECONOMIES
                    ? `Max ${MAX_ECONOMIES} economies selected`
                    : 'Add economy...'}
                </option>
                {countries
                  .filter((c) => !selectedSlugs.includes(c.slug))
                  .map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name} ({formatEntityTypeLabel(c.entityType)})
                    </option>
                  ))}
              </select>
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {selectedSlugs.map((slug, idx) => {
                  const meta = entityMetaMap.get(slug);
                  return (
                    <span
                      key={slug}
                      className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium max-w-full min-w-0"
                      style={{
                        borderColor: 'var(--eco-border-strong)',
                        backgroundColor: 'var(--eco-bg)',
                        color: 'var(--eco-ink)',
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length] }}
                      />
                      <span className="truncate">{formatCompactCountryName(meta?.name ?? slug)}</span>
                      {meta && meta.type !== 'country' && (
                        <span className="text-[10px] shrink-0" style={{ color: 'var(--eco-muted)' }}>
                          ({formatEntityTypeLabel(meta.type)})
                        </span>
                      )}
                      {selectedSlugs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeCountry(slug)}
                          aria-label={`Remove ${meta?.name ?? slug}`}
                          className="ml-0.5 hover:opacity-70 cursor-pointer shrink-0"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* View Mode Switcher */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t min-w-0" style={{ borderColor: 'var(--eco-border)' }}>
            <div className="flex items-center gap-1 p-1 rounded-xl overflow-x-auto no-scrollbar eco-no-scrollbar eco-scroll-fade-right max-w-full" style={{ backgroundColor: '#f1f5f9' }}>
              {([
                { id: 'line', label: 'Line' },
                { id: 'bar', label: 'Latest Bar' },
                { id: 'index100', label: 'Index = 100' },
                { id: 'table', label: 'Table' },
              ] as const).map((m) => {
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    className={`relative px-3.5 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 active:scale-[0.98] ${
                      active
                        ? 'text-[#0f172a]'
                        : 'text-[#64748b] hover:text-[#0f172a]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="eco-compare-view-pill"
                        className="absolute inset-0 rounded-lg bg-white shadow-xs"
                        transition={{ duration: 0.28, ease: ECO_EASE }}
                      />
                    )}
                    <span className="relative z-10">{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span style={{ color: 'var(--eco-muted)' }}>Presets:</span>
              {[
                { label: 'India vs South Africa', inds: ['world_bank:NY.GDP.MKTP.KD.ZG'], ent: ['india', 'south-africa'] },
                { label: 'G7 Growth & Inflation', inds: ['world_bank:NY.GDP.MKTP.KD.ZG', 'world_bank:FP.CPI.TOTL.ZG'], ent: ['united-states', 'germany', 'japan', 'united-kingdom', 'france', 'italy', 'canada'] },
                { label: 'US vs China vs India (GDP)', inds: ['world_bank:NY.GDP.MKTP.CD'], ent: ['united-states', 'china', 'india'] },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => updateParams(p.inds, p.ent)}
                  className="font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--eco-cobalt)' }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && <EcoLoadingPanel label="Loading multi-economy comparison..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadComparison()} />}

        {!loading && !error && comparisons.length > 0 && (
          <div className="space-y-5">
            {/* Automatic Comparability Warnings */}
            {topWarnings.length > 0 && (
              <div className="space-y-2">
                {topWarnings.map((w, idx) => (
                  <div
                    key={`${w.code}-${idx}`}
                    className="rounded-lg border px-4 py-2.5 flex items-start gap-2.5 text-xs"
                    style={{
                      backgroundColor: w.severity === 'warning' ? 'var(--eco-ochre-soft)' : 'var(--eco-cobalt-soft)',
                      borderColor: w.severity === 'warning' ? '#ecd49c' : '#c8daf8',
                      color: 'var(--eco-ink-soft)',
                    }}
                  >
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 mt-0.5"
                      style={{ color: w.severity === 'warning' ? 'var(--eco-ochre)' : 'var(--eco-cobalt)' }}
                    />
                    <span>{w.message}</span>
                  </div>
                ))}
              </div>
            )}

            {comparisons.map((comp) => (
              <ComparisonPanel key={comp.indicator.id} comparison={comp} viewMode={viewMode} />
            ))}
          </div>
        )}
      </div>
    </EconomiaShell>
  );
}
