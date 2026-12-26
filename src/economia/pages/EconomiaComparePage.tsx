import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Plus, X } from 'lucide-react';
import type { EconomiaComparisonPayload, EconomiaCountrySummary } from '../../types/economia';
import { compareEconomiaCountries, getEconomiaCountries } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAttributionBar,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoValue,
} from '../components/EconomiaCommon';
import { ECO_SERIES_COLORS, EconomiaChart } from '../components/EconomiaChart';

const COMPARE_INDICATORS = [
  { id: 'world_bank:NY.GDP.MKTP.KD.ZG', label: 'Real GDP Growth (Annual %)' },
  { id: 'world_bank:NY.GDP.MKTP.CD', label: 'GDP (Current US$)' },
  { id: 'world_bank:NY.GDP.PCAP.CD', label: 'GDP per Capita (Current US$)' },
  { id: 'world_bank:FP.CPI.TOTL.ZG', label: 'Inflation, Consumer Prices (%)' },
  { id: 'world_bank:SL.UEM.TOTL.ZS', label: 'Unemployment Rate (%)' },
  { id: 'world_bank:SL.UEM.1524.ZS', label: 'Youth Unemployment Rate (15-24, %)' },
  { id: 'world_bank:GC.DOD.TOTL.GD.ZS', label: 'Central Government Debt (% GDP)' },
  { id: 'world_bank:BN.CAB.XOKA.GD.ZS', label: 'Current Account Balance (% GDP)' },
  { id: 'world_bank:NE.EXP.GNFS.ZS', label: 'Exports of Goods & Services (% GDP)' },
  { id: 'world_bank:SP.DYN.LE00.IN', label: 'Life Expectancy at Birth (Years)' },
  { id: 'world_bank:EG.FEC.RNEW.ZS', label: 'Renewable Energy Share (%)' },
  { id: 'imf:NGDP_RPCH', label: 'IMF Real GDP Growth (incl. Projections)' },
  { id: 'imf:PCPIPCH', label: 'IMF Inflation (incl. Projections)' },
  { id: 'imf:GGXWDG_NGDP', label: 'IMF General Gov Gross Debt (% GDP)' },
];

export function EconomiaComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const indicatorId = searchParams.get('indicator') ?? 'world_bank:NY.GDP.MKTP.KD.ZG';
  const entitiesRaw = searchParams.get('entities') ?? 'india,south-africa,australia';
  const selectedSlugs = entitiesRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6);

  const [countries, setCountries] = useState<EconomiaCountrySummary[]>([]);
  const [addSlug, setAddSlug] = useState('');
  const [payload, setPayload] = useState<EconomiaComparisonPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getEconomiaCountries({ entityType: 'all', sortBy: 'name' })
      .then((res) => setCountries(res.items))
      .catch(() => setCountries([]));
  }, []);

  const loadComparison = async () => {
    if (selectedSlugs.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await compareEconomiaCountries(indicatorId, selectedSlugs);
      setPayload(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadComparison();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorId, entitiesRaw]);

  const updateParams = (nextInd: string, nextSlugs: string[]) => {
    const next = new URLSearchParams();
    next.set('indicator', nextInd);
    next.set('entities', nextSlugs.join(','));
    setSearchParams(next);
  };

  const addCountry = () => {
    if (!addSlug || selectedSlugs.includes(addSlug) || selectedSlugs.length >= 6) return;
    updateParams(indicatorId, [...selectedSlugs, addSlug]);
    setAddSlug('');
  };

  const removeCountry = (slug: string) => {
    if (selectedSlugs.length <= 1) return;
    updateParams(indicatorId, selectedSlugs.filter((s) => s !== slug));
  };

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Side-by-Side Analysis
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Compare Economies
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--eco-muted)' }}>
            Compare up to six countries or aggregates across identical official series with automatic comparability disclosures.
          </p>
        </div>

        {/* Selector Controls */}
        <div className="eco-card p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] mb-1" style={{ color: 'var(--eco-muted)' }}>
                Indicator
              </label>
              <select
                value={indicatorId}
                onChange={(e) => updateParams(e.target.value, selectedSlugs)}
                className="eco-input w-full h-10 px-3 text-xs font-medium"
              >
                {COMPARE_INDICATORS.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] mb-1" style={{ color: 'var(--eco-muted)' }}>
                Add Economy (max 6)
              </label>
              <div className="flex gap-2">
                <select
                  value={addSlug}
                  onChange={(e) => setAddSlug(e.target.value)}
                  className="eco-input flex-1 h-10 px-3 text-xs"
                >
                  <option value="">Choose country or aggregate...</option>
                  {countries.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name} ({c.iso3 ?? c.entityType})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={addCountry}
                  disabled={!addSlug || selectedSlugs.length >= 6}
                  className="eco-btn-primary px-3.5 h-10 inline-flex items-center gap-1 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Economy Chips */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {selectedSlugs.map((slug, idx) => {
              const found = payload?.series.find((s) => s.entity.slug === slug);
              return (
                <span
                  key={slug}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
                  style={{ borderColor: 'var(--eco-border-strong)', backgroundColor: 'var(--eco-bg)', color: 'var(--eco-ink)' }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length] }} />
                  <span>{found?.entity.name ?? slug}</span>
                  {selectedSlugs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeCountry(slug)}
                      aria-label={`Remove ${slug}`}
                      className="ml-0.5 hover:opacity-70 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span style={{ color: 'var(--eco-muted)' }}>Quick comparisons:</span>
          {[
            { label: 'India vs South Africa (Growth)', ind: 'world_bank:NY.GDP.MKTP.KD.ZG', ent: 'india,south-africa' },
            { label: 'Germany vs Japan (GDP US$)', ind: 'world_bank:NY.GDP.MKTP.CD', ent: 'germany,japan' },
            { label: 'US vs Australia vs UK (Inflation)', ind: 'world_bank:FP.CPI.TOTL.ZG', ent: 'united-states,australia,united-kingdom' },
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => updateParams(p.ind, p.ent.split(','))}
              className="font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--eco-cobalt)' }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {loading && <EcoLoadingPanel label="Loading multi-country comparison..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadComparison()} />}

        {payload && !loading && (
          <>
            {/* Comparability Warnings */}
            {payload.warnings.length > 0 && (
              <div className="space-y-2">
                {payload.warnings.map((w) => (
                  <div
                    key={w.code}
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

            {/* Multi-line Chart */}
            <section className="eco-card p-5 sm:p-6">
              <div className="mb-4">
                <h2 className="text-lg font-semibold" style={{ color: 'var(--eco-ink)' }}>
                  {payload.indicator.title}
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                  {payload.indicator.providerName ?? payload.indicator.providerId} · Unit: {payload.indicator.unit ?? 'see source'} · Solid lines = published outcomes, dashed lines = official projections.
                </p>
              </div>

              <EconomiaChart
                series={payload.series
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
                unit={payload.indicator.unit}
                height={320}
              />

              <EcoAttributionBar
                providerName={payload.indicator.providerName ?? payload.indicator.providerId}
                licenseLabel={payload.indicator.licenseLabel}
                attributionText={payload.indicator.attributionText}
                sourceUrl={payload.indicator.sourceUrl}
              />
            </section>

            {/* Latest Summary Table */}
            <section className="eco-card overflow-x-auto">
              <table className="eco-table w-full text-left border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="px-4 py-3">Economy</th>
                    <th className="px-4 py-3 text-right">Latest Value</th>
                    <th className="px-4 py-3 text-right">Latest Period</th>
                    <th className="px-4 py-3 text-right">Range</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.series.map((s, idx) => (
                    <tr key={s.entity.id}>
                      <td className="px-4 py-3">
                        <Link
                          to={`/economia/countries/${s.entity.slug}`}
                          className="inline-flex items-center gap-2 font-semibold hover:underline"
                          style={{ color: 'var(--eco-ink)' }}
                        >
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: ECO_SERIES_COLORS[idx % ECO_SERIES_COLORS.length] }} />
                          {s.entity.flagEmoji && <span>{s.entity.flagEmoji}</span>}
                          <span>{s.entity.name}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                        {s.available ? formatEcoValue(s.series.latestValue, s.series.unit ?? payload.indicator.unit, false) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                        {s.available ? s.series.latestPeriod ?? '—' : '—'}
                      </td>
                      <td className="px-4 py-3 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                        {s.available ? `${s.series.earliestPeriod ?? '—'}–${s.series.latestPeriod ?? '—'}` : 'No data'}
                      </td>
                      <td className="px-4 py-3" style={{ color: s.available ? 'var(--eco-teal)' : 'var(--eco-muted)' }}>
                        {s.available ? `${s.series.observationsCount} obs` : s.note ?? 'Not published'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
