import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import type { EconomiaCountrySummary, EconomiaGlobalTotals } from '../../types/economia';
import { getEconomiaCountries } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoValue,
} from '../components/EconomiaCommon';

export function EconomiaCountriesPage() {
  const [entityType, setEntityType] = useState<'countries' | 'territories' | 'aggregates' | 'all'>('countries');
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('all');
  const [incomeLevel, setIncomeLevel] = useState('all');
  const [sortBy, setSortBy] = useState<'gdp' | 'population' | 'name'>('gdp');
  const [hasDataOnly, setHasDataOnly] = useState(false);

  const [items, setItems] = useState<EconomiaCountrySummary[]>([]);
  const [regions, setRegions] = useState<string[]>([]);
  const [incomeLevels, setIncomeLevels] = useState<string[]>([]);
  const [totals, setTotals] = useState<EconomiaGlobalTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaCountries({
        q,
        region,
        incomeLevel,
        entityType,
        sortBy,
        hasDataOnly,
      });
      setItems(res.items);
      setRegions(res.regions);
      setIncomeLevels(res.incomeLevels);
      setTotals(res.totals);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 160);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, region, incomeLevel, entityType, sortBy, hasDataOnly]);

  const entityLabel = (type: EconomiaCountrySummary['entityType']) => {
    if (type === 'country') return 'Country';
    if (type === 'territory') return 'Territory';
    if (type === 'world_aggregate') return 'World Aggregate';
    if (type === 'regional_aggregate') return 'Regional Aggregate';
    if (type === 'economic_group') return 'Economic Group';
    return 'Other Area';
  };

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
              Global Coverage Directory
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
              Countries, Territories &amp; Aggregates
            </h1>
            <p className="mt-1 text-sm max-w-2xl" style={{ color: 'var(--eco-muted)' }}>
              Explore macroeconomic profiles across sovereign nations, territories, and regional or world aggregates — kept strictly separated to prevent distorted comparisons.
            </p>
          </div>
        </div>

        {/* Entity Type Tabs & Filter Bar */}
        <div className="eco-card p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'countries' as const, label: totals ? `Countries (${totals.countriesCount})` : 'Countries' },
              { id: 'territories' as const, label: totals ? `Territories (${totals.territoriesCount})` : 'Territories' },
              {
                id: 'aggregates' as const,
                label: totals ? `Regional & World Aggregates (${totals.aggregatesCount})` : 'Regional & World Aggregates',
              },
              { id: 'all' as const, label: 'All Entities' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEntityType(tab.id)}
                className="px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer border transition-colors"
                style={{
                  backgroundColor: entityType === tab.id ? 'var(--eco-cobalt)' : 'var(--eco-surface)',
                  color: entityType === tab.id ? '#FFFFFF' : 'var(--eco-ink-soft)',
                  borderColor: entityType === tab.id ? 'var(--eco-cobalt)' : 'var(--eco-border-strong)',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--eco-muted)' }} />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by country name, ISO code, UK, USA..."
                className="eco-input w-full h-10 pl-9 pr-3 text-xs"
              />
            </div>

            <select
              aria-label="Filter by region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="eco-input h-10 px-3 text-xs"
            >
              <option value="all">All regions</option>
              {regions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <select
              aria-label="Filter by income classification"
              value={incomeLevel}
              onChange={(e) => setIncomeLevel(e.target.value)}
              className="eco-input h-10 px-3 text-xs"
            >
              <option value="all">All income groups</option>
              {incomeLevels.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>

            <select
              aria-label="Sort economies"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="eco-input h-10 px-3 text-xs"
            >
              <option value="gdp">Sort by Latest GDP (US$)</option>
              <option value="population">Sort by Population</option>
              <option value="name">Sort Alphabetically</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--eco-border)' }}>
            <label className="inline-flex items-center gap-2 cursor-pointer" style={{ color: 'var(--eco-ink-soft)' }}>
              <input
                type="checkbox"
                checked={hasDataOnly}
                onChange={(e) => setHasDataOnly(e.target.checked)}
              />
              <span>With published observations only</span>
            </label>
            <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>
              {items.length} {items.length === 1 ? 'economy' : 'economies'} shown
            </span>
          </div>
        </div>

        {loading && <EcoLoadingPanel label="Loading economies directory..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}
        {!loading && !error && items.length === 0 && (
          <EcoEmptyPanel
            title="No matching economies found"
            description="Adjust your search query, region, availability, or entity classification filter."
          />
        )}

        {!loading && !error && items.length > 0 && (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block eco-card overflow-x-auto">
              <table className="eco-table w-full text-left border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="px-4 py-3">Economy</th>
                    <th className="px-4 py-3">Region / Group</th>
                    <th className="px-4 py-3 text-right">GDP (Current US$)</th>
                    <th className="px-4 py-3 text-right">Population</th>
                    <th className="px-4 py-3">Availability</th>
                    <th className="px-4 py-3 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => {
                    const hasObs = c.observationsCount > 0;
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-3">
                          <Link
                            to={`/economia/countries/${c.slug}`}
                            className="flex items-center gap-2.5 font-semibold hover:underline"
                            style={{ color: 'var(--eco-ink)' }}
                          >
                            {c.flagEmoji && <span className="text-base">{c.flagEmoji}</span>}
                            <div>
                              <div>{c.name}</div>
                              <div className="text-[10.5px] font-normal" style={{ color: 'var(--eco-muted)' }}>
                                {c.iso3 ?? c.id.toUpperCase()}
                                {entityType === 'all' ? ` · ${entityLabel(c.entityType)}` : ''}
                                {c.incomeLevel ? ` · ${c.incomeLevel}` : ''}
                                {c.currencyCode ? ` · ${c.currencyCode}` : ''}
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--eco-ink-soft)' }}>
                          {c.region ?? entityLabel(c.entityType)}
                        </td>
                        <td className="px-4 py-3 text-right eco-num font-medium" style={{ color: 'var(--eco-ink)' }}>
                          {c.latestGdpUsd !== null ? formatEcoValue(c.latestGdpUsd, 'US$') : '—'}
                          {c.latestGdpPeriod && (
                            <div className="text-[10px]" style={{ color: 'var(--eco-muted)' }}>
                              {c.latestGdpPeriod}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                          {c.latestPopulation !== null ? formatEcoValue(c.latestPopulation, null) : '—'}
                          {c.latestPopulationPeriod && (
                            <div className="text-[10px]" style={{ color: 'var(--eco-muted)' }}>
                              {c.latestPopulationPeriod}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[11.5px]">
                          <span style={{ color: hasObs ? 'var(--eco-teal)' : 'var(--eco-muted)', fontWeight: 500 }}>
                            {hasObs ? 'Observations available' : 'Profile metadata only'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/economia/countries/${c.slug}`}
                            className="inline-flex items-center gap-1 font-semibold hover:underline"
                            style={{ color: 'var(--eco-cobalt)' }}
                          >
                            <span>Open</span>
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden space-y-2.5">
              {items.map((c) => {
                const hasObs = c.observationsCount > 0;
                return (
                  <Link
                    key={c.id}
                    to={`/economia/countries/${c.slug}`}
                    className="eco-card p-4 block space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {c.flagEmoji && <span className="text-xl shrink-0">{c.flagEmoji}</span>}
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate" style={{ color: 'var(--eco-ink)' }}>
                            {c.name}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--eco-muted)' }}>
                            {c.iso3 ?? c.id.toUpperCase()} · {c.region ?? entityLabel(c.entityType)}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 mt-1" style={{ color: 'var(--eco-cobalt)' }} />
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2 border-t text-xs eco-num" style={{ borderColor: 'var(--eco-border)' }}>
                      <div>
                        <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                          GDP {c.latestGdpPeriod ? `(${c.latestGdpPeriod})` : ''}
                        </div>
                        <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
                          {c.latestGdpUsd !== null ? formatEcoValue(c.latestGdpUsd, 'US$') : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                          Population {c.latestPopulationPeriod ? `(${c.latestPopulationPeriod})` : ''}
                        </div>
                        <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
                          {c.latestPopulation !== null ? formatEcoValue(c.latestPopulation, null) : '—'}
                        </div>
                      </div>
                    </div>
                    <div className="text-[11px]" style={{ color: hasObs ? 'var(--eco-teal)' : 'var(--eco-muted)' }}>
                      {hasObs ? 'Observations available' : 'Profile metadata only'}
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
