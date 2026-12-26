import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Info } from 'lucide-react';
import type { EconomiaRankingPayload } from '../../types/economia';
import { getEconomiaRankings } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAttributionBar,
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoValue,
} from '../components/EconomiaCommon';

const RANKING_INDICATORS = [
  { id: 'world_bank:NY.GDP.MKTP.CD', label: 'GDP (Current US$)', defaultDir: 'desc' as const },
  { id: 'world_bank:NY.GDP.MKTP.KD.ZG', label: 'Real GDP Growth (%)', defaultDir: 'desc' as const },
  { id: 'world_bank:NY.GDP.PCAP.CD', label: 'GDP per Capita (US$)', defaultDir: 'desc' as const },
  { id: 'world_bank:SP.POP.TOTL', label: 'Total Population', defaultDir: 'desc' as const },
  { id: 'world_bank:FP.CPI.TOTL.ZG', label: 'CPI Inflation (%)', defaultDir: 'asc' as const },
  { id: 'world_bank:SL.UEM.TOTL.ZS', label: 'Unemployment Rate (%)', defaultDir: 'asc' as const },
  { id: 'world_bank:GC.DOD.TOTL.GD.ZS', label: 'Central Government Debt (% GDP)', defaultDir: 'desc' as const },
  { id: 'world_bank:SP.DYN.LE00.IN', label: 'Life Expectancy (Years)', defaultDir: 'desc' as const },
  { id: 'world_bank:EG.FEC.RNEW.ZS', label: 'Renewable Energy Share (%)', defaultDir: 'desc' as const },
  { id: 'world_bank:FI.RES.TOTL.CD', label: 'Total Reserves incl. Gold (US$)', defaultDir: 'desc' as const },
];

export function EconomiaRankingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const indicatorId = searchParams.get('indicator') ?? 'world_bank:NY.GDP.MKTP.CD';
  const direction: 'desc' | 'asc' = searchParams.get('direction') === 'asc' ? 'asc' : 'desc';
  const region = searchParams.get('region') ?? 'all';
  const period = searchParams.get('period') ?? 'latest';

  const [data, setData] = useState<EconomiaRankingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaRankings({ indicator: indicatorId, direction, region, period, limit: 150 });
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorId, direction, region, period]);

  const setParam = (key: string, val: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(key, val);
    setSearchParams(next);
  };

  const maxAbs = data?.entries.reduce((acc, e) => Math.max(acc, Math.abs(e.value)), 0) || 1;

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Global League Tables
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Economic Rankings
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--eco-muted)' }}>
            Strictly excludes regional, economic-group, and world aggregates so sovereign economies and territories are ranked fairly.
          </p>
        </div>

        {/* Filters */}
        <div className="eco-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            aria-label="Select ranking indicator"
            value={indicatorId}
            onChange={(e) => {
              const found = RANKING_INDICATORS.find((i) => i.id === e.target.value);
              const next = new URLSearchParams(searchParams);
              next.set('indicator', e.target.value);
              if (found) next.set('direction', found.defaultDir);
              next.set('period', 'latest');
              setSearchParams(next);
            }}
            className="eco-input h-10 px-3 text-xs font-medium"
          >
            {RANKING_INDICATORS.map((opt) => (
              <option key={opt.id} value={opt.id}>{opt.label}</option>
            ))}
          </select>

          <select
            aria-label="Sort direction"
            value={direction}
            onChange={(e) => setParam('direction', e.target.value)}
            className="eco-input h-10 px-3 text-xs"
          >
            <option value="desc">Highest first</option>
            <option value="asc">Lowest first</option>
          </select>

          <select
            aria-label="Filter by region"
            value={region}
            onChange={(e) => setParam('region', e.target.value)}
            className="eco-input h-10 px-3 text-xs"
          >
            <option value="all">All regions</option>
            {data?.availableRegions.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <select
            aria-label="Select reference period"
            value={period}
            onChange={(e) => setParam('period', e.target.value)}
            className="eco-input h-10 px-3 text-xs"
          >
            <option value="latest">Latest per economy</option>
            {data?.availablePeriods.map((p) => (
              <option key={p} value={p}>{p} (Exact year)</option>
            ))}
          </select>
        </div>

        {loading && <EcoLoadingPanel label="Computing global rankings..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}
        {!loading && !error && data && data.entries.length === 0 && (
          <EcoEmptyPanel
            title="No ranked observations for this filter"
            description="Try selecting 'Latest per economy' or widening the region filter."
          />
        )}

        {data && !loading && data.entries.length > 0 && (
          <>
            {data.mixedPeriods && (
              <div
                className="rounded-lg border px-4 py-2.5 flex items-start gap-2 text-xs"
                style={{ backgroundColor: 'var(--eco-cobalt-soft)', borderColor: '#c8daf8', color: 'var(--eco-ink-soft)' }}
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--eco-cobalt)' }} />
                <span>
                  This &ldquo;Latest per economy&rdquo; view mixes reference years (dominant year: <strong>{data.resolvedPeriod}</strong>). Switch to an exact year above for strict same-period comparability.
                  {data.excludedAggregates > 0 ? ` ${data.excludedAggregates} regional/world aggregates excluded.` : ''}
                </span>
              </div>
            )}

            <div className="eco-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="eco-table w-full text-left border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-4 py-3 w-14">Rank</th>
                      <th className="px-4 py-3">Economy</th>
                      <th className="px-4 py-3">Region</th>
                      <th className="px-4 py-3 w-48 hidden md:table-cell">Relative Scale</th>
                      <th className="px-4 py-3 text-right">Value</th>
                      <th className="px-4 py-3 text-right">Period</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.map((entry) => {
                      const pct = Math.max(2, Math.min(100, (Math.abs(entry.value) / maxAbs) * 100));
                      return (
                        <tr key={entry.entityId}>
                          <td className="px-4 py-2.5 eco-num font-semibold" style={{ color: 'var(--eco-muted)' }}>
                            {entry.rank}
                          </td>
                          <td className="px-4 py-2.5">
                            <Link
                              to={`/economia/countries/${entry.entitySlug}`}
                              className="inline-flex items-center gap-2 font-semibold hover:underline"
                              style={{ color: 'var(--eco-ink)' }}
                            >
                              {entry.flagEmoji && <span>{entry.flagEmoji}</span>}
                              <span>{entry.entityName}</span>
                            </Link>
                          </td>
                          <td className="px-4 py-2.5" style={{ color: 'var(--eco-ink-soft)' }}>
                            {entry.region ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 hidden md:table-cell">
                            <div className="h-2 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--eco-surface-alt)' }}>
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: entry.value < 0 ? 'var(--eco-rose)' : 'var(--eco-cobalt)',
                                }}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {formatEcoValue(entry.value, entry.unit, false)}
                          </td>
                          <td className="px-4 py-2.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                            {entry.period}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {data.indicator && (
                <div className="px-4 pb-3">
                  <EcoAttributionBar
                    providerName={data.indicator.providerName ?? data.indicator.providerId}
                    licenseLabel={data.indicator.licenseLabel}
                    attributionText={data.indicator.attributionText}
                    sourceUrl={data.indicator.sourceUrl}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
