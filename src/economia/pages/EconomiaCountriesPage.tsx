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
  const [sortBy, setSortBy] = useState<'gdp' | 'population' | 'series' | 'name'>('gdp');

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
      const res = await getEconomiaCountries({ q, region, incomeLevel, entityType, sortBy });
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
  }, [q, region, incomeLevel, entityType, sortBy]);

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
            <p className="mt-1 text-sm" style={{ color: 'var(--eco-muted)' }}>
              {totals
                ? `${totals.countriesCount} sovereign countries, ${totals.territoriesCount} territories, and ${totals.aggregatesCount} regional/economic/world aggregates — kept strictly separated.`
                : 'Explore official macroeconomic profiles across the world.'}
            </p>
          </div>
        </div>

        {/* Entity Type Tabs & Filter Bar */}
        <div className="eco-card p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'countries' as const, label: `Countries (${totals?.countriesCount ?? '—'})` },
              { id: 'territories' as const, label: `Territories (${totals?.territoriesCount ?? '—'})` },
              { id: 'aggregates' as const, label: `Regional & World Aggregates (${totals?.aggregatesCount ?? '—'})` },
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--eco-muted)' }} />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search country, ISO code, UK, USA..."
                className="eco-input w-full h-9 pl-9 pr-3 text-xs"
              />
            </div>

            <select
              aria-label="Filter by region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="eco-input h-9 px-3 text-xs"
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
              className="eco-input h-9 px-3 text-xs"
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
              className="eco-input h-9 px-3 text-xs"
            >
              <option value="gdp">Sort by Latest GDP (US$)</option>
              <option value="population">Sort by Population</option>
              <option value="series">Sort by Cached Series</option>
              <option value="name">Sort Alphabetically</option>
            </select>
          </div>
        </div>

        {loading && <EcoLoadingPanel label="Loading economies directory..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}
        {!loading && !error && items.length === 0 && (
          <EcoEmptyPanel
            title="No matching economies found"
            description="Adjust your search query, region, or entity classification filter."
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="eco-card overflow-x-auto">
            <table className="eco-table w-full text-left border-collapse text-xs">
              <thead>
                <tr>
                  <th className="px-4 py-3">Economy</th>
                  <th className="px-4 py-3">Region / Group</th>
                  <th className="px-4 py-3 text-right">GDP (Current US$)</th>
                  <th className="px-4 py-3 text-right">Population</th>
                  <th className="px-4 py-3 text-right">Series</th>
                  <th className="px-4 py-3 text-right">Obs</th>
                  <th className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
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
                            {c.incomeLevel ? ` · ${c.incomeLevel}` : ''}
                            {c.currencyCode ? ` · ${c.currencyCode}` : ''}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3" style={{ color: 'var(--eco-ink-soft)' }}>
                      {c.region ?? 'Aggregate'}
                    </td>
                    <td className="px-4 py-3 text-right eco-num font-medium" style={{ color: 'var(--eco-ink)' }}>
                      {formatEcoValue(c.latestGdpUsd, 'US$')}
                      {c.latestGdpPeriod && (
                        <div className="text-[10px]" style={{ color: 'var(--eco-muted)' }}>
                          {c.latestGdpPeriod}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                      {formatEcoValue(c.latestPopulation, null)}
                      {c.latestPopulationPeriod && (
                        <div className="text-[10px]" style={{ color: 'var(--eco-muted)' }}>
                          {c.latestPopulationPeriod}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                      {c.seriesCount}
                    </td>
                    <td className="px-4 py-3 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                      {c.observationsCount.toLocaleString()}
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </EconomiaShell>
  );
}
