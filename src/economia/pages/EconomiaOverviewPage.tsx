import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  BookOpen,
  Database,
  Globe2,
  Search,
} from 'lucide-react';
import type { EconomiaOverviewPayload, EconomiaWorldMapPayload } from '../../types/economia';
import { getEconomiaOverview, getEconomiaWorldMap } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoDate,
  formatEcoValue,
} from '../components/EconomiaCommon';
import { EconomiaWorldMap } from '../components/EconomiaWorldMap';

const FEATURED_ECONOMIES = [
  { slug: 'india', label: 'India' },
  { slug: 'united-states', label: 'United States' },
  { slug: 'australia', label: 'Australia' },
  { slug: 'germany', label: 'Germany' },
  { slug: 'japan', label: 'Japan' },
  { slug: 'south-africa', label: 'South Africa' },
  { slug: 'china', label: 'China' },
  { slug: 'brazil', label: 'Brazil' },
];

export function EconomiaOverviewPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<EconomiaOverviewPayload | null>(null);
  const [mapPayload, setMapPayload] = useState<EconomiaWorldMapPayload | null>(null);
  const [selectedMapInd, setSelectedMapInd] = useState('world_bank:NY.GDP.MKTP.CD');
  const [loading, setLoading] = useState(true);
  const [mapLoading, setMapLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroSearch, setHeroSearch] = useState('');

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, mp] = await Promise.all([
        getEconomiaOverview(),
        getEconomiaWorldMap(selectedMapInd),
      ]);
      setOverview(ov);
      setMapPayload(mp);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMapIndicatorChange = async (indId: string) => {
    setSelectedMapInd(indId);
    setMapLoading(true);
    try {
      const mp = await getEconomiaWorldMap(indId);
      setMapPayload(mp);
    } catch {
      // keep previous map view on transient failure
    } finally {
      setMapLoading(false);
    }
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = heroSearch.trim();
    navigate(q ? `/economia/indicators?q=${encodeURIComponent(q)}` : '/economia/indicators');
  };

  return (
    <EconomiaShell>
      <div className="space-y-8">
        {/* Editorial Masthead Hero */}
        <section
          className="eco-card px-5 py-7 sm:px-8 sm:py-10 relative overflow-hidden"
          style={{
            background:
              'linear-gradient(135deg, #FFFFFF 0%, #F4F7FC 68%, #EBF5F3 100%)',
          }}
        >
          <div className="max-w-3xl">
            <div
              className="text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: 'var(--eco-teal)' }}
            >
              NorthMan Economia · Official Statistical Observatory
            </div>
            <h1
              className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] leading-[1.12]"
              style={{ color: 'var(--eco-ink)' }}
            >
              Understand the World Through Economics.
            </h1>
            <p
              className="mt-3 text-sm sm:text-[15px] leading-relaxed max-w-2xl"
              style={{ color: 'var(--eco-ink-soft)' }}
            >
              Independent, source-attributed macroeconomic research across sovereign nations,
              territories, and global aggregates — built directly on official World Bank, IMF,
              ILOSTAT, WHO, UN Statistics, Eurostat, and OECD APIs.
            </p>

            {/* Primary Search Bar */}
            <form onSubmit={handleHeroSearch} className="mt-5 flex flex-col sm:flex-row gap-2.5 max-w-xl">
              <div className="relative flex-1">
                <Search
                  className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--eco-muted)' }}
                />
                <input
                  type="search"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Try: youth unemployment, GDP per capita, CPI, public debt..."
                  className="eco-input w-full h-11 pl-10 pr-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="eco-btn-primary h-11 px-5 text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Explore Data
              </button>
            </form>

            {/* Quick Economy Links */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <span style={{ color: 'var(--eco-muted)' }}>Quick profiles:</span>
              {FEATURED_ECONOMIES.map((e) => (
                <Link
                  key={e.slug}
                  to={`/economia/countries/${e.slug}`}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--eco-cobalt)' }}
                >
                  {e.label}
                </Link>
              ))}
            </div>
          </div>

          {/* Real Coverage Strip */}
          {overview && (
            <div
              className="mt-7 pt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 border-t"
              style={{ borderColor: 'var(--eco-border)' }}
            >
              {[
                { label: 'Countries', value: overview.totals.countriesCount.toLocaleString(), hint: `${overview.totals.countriesWithDataCount} with data · ${overview.totals.countriesMetadataOnlyCount} metadata` },
                { label: 'Datasets Discovered', value: overview.totals.datasetsCount.toLocaleString(), hint: `${overview.totals.aggregatesCount} regional/world agg.` },
                { label: 'Indicator Metadata', value: overview.totals.indicatorsCount.toLocaleString(), hint: `${overview.totals.indicatorsWithObservationsCount} with observations` },
                { label: 'Time Series', value: overview.totals.seriesCount.toLocaleString(), hint: 'Persisted country series' },
                { label: 'Observations', value: overview.totals.observationsCount.toLocaleString(), hint: 'Persisted real points' },
                { label: 'Live Providers', value: `${overview.totals.providersLive} / ${overview.totals.providersTotal}`, hint: 'Official APIs' },
              ].map((stat) => (
                <div key={stat.label}>
                  <div className="text-[11px] font-medium" style={{ color: 'var(--eco-muted)' }}>
                    {stat.label}
                  </div>
                  <div className="mt-0.5 text-xl font-semibold eco-num tracking-[-0.02em]" style={{ color: 'var(--eco-ink)' }}>
                    {stat.value}
                  </div>
                  <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                    {stat.hint}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {loading && <EcoLoadingPanel label="Loading global economic observatory..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadOverview()} />}

        {overview && !loading && (
          <>
            {/* Interactive World Map */}
            <EconomiaWorldMap
              payload={mapPayload}
              loading={mapLoading}
              selectedIndicatorId={selectedMapInd}
              onIndicatorChange={(id) => void handleMapIndicatorChange(id)}
              indicatorOptions={overview.mapIndicators.map((m) => ({
                indicatorId: m.indicatorId,
                label: m.label,
              }))}
            />

            {/* Global World Aggregate Snapshot */}
            {overview.globalSnapshot.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                      World Aggregate Snapshot
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--eco-muted)' }}>
                      Published global aggregates (World Bank &apos;WLD&apos;) — kept strictly distinct from individual country totals.
                    </p>
                  </div>
                  <Link
                    to="/economia/countries/world"
                    className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>World profile</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {overview.globalSnapshot.map((m) => (
                    <Link
                      key={m.indicatorId}
                      to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=wld`}
                      className="eco-card eco-card-hover p-4 block"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                        <span className="truncate font-medium">{m.providerName}</span>
                        <span className="eco-num shrink-0">{m.period ?? '—'}</span>
                      </div>
                      <div
                        className="mt-2 text-2xl font-semibold eco-num tracking-[-0.02em]"
                        style={{ color: 'var(--eco-ink)' }}
                      >
                        {formatEcoValue(m.value, m.unit)}
                      </div>
                      <div
                        className="mt-1 text-xs leading-snug line-clamp-2"
                        style={{ color: 'var(--eco-ink-soft)' }}
                      >
                        {m.label}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Global Leaderboard Snapshots */}
            {overview.leaderGroups.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                      Global Economic Snapshots
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--eco-muted)' }}>
                      Country and territory rankings excluding regional and economic group aggregates.
                    </p>
                  </div>
                  <Link
                    to="/economia/rankings"
                    className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>Full rankings</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {overview.leaderGroups.map((group) => (
                    <div key={group.indicatorId + group.direction} className="eco-card p-5">
                      <div className="flex items-start justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                        <div>
                          <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {group.title}
                          </h3>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                            {group.providerName} · Mostly {group.referencePeriod ?? 'latest'}
                          </div>
                        </div>
                        <Link
                          to={`/economia/rankings?indicator=${encodeURIComponent(group.indicatorId)}&direction=${group.direction}`}
                          className="text-xs font-semibold hover:underline shrink-0"
                          style={{ color: 'var(--eco-cobalt)' }}
                        >
                          See all
                        </Link>
                      </div>

                      <div className="divide-y" style={{ borderColor: 'var(--eco-border)' }}>
                        {group.entries.map((entry) => (
                          <Link
                            key={entry.entityId}
                            to={`/economia/countries/${entry.entitySlug}`}
                            className="flex items-center justify-between py-2.5 px-1 rounded hover:bg-[#f4f7fb] transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-5 text-xs font-semibold eco-num"
                                style={{ color: 'var(--eco-muted)' }}
                              >
                                {entry.rank}
                              </span>
                              {entry.flagEmoji && <span className="text-sm">{entry.flagEmoji}</span>}
                              <span className="text-sm font-medium truncate" style={{ color: 'var(--eco-ink)' }}>
                                {entry.entityName}
                              </span>
                            </div>
                            <div className="text-right shrink-0 ml-2 eco-num">
                              <span className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                                {formatEcoValue(entry.value, entry.unit)}
                              </span>
                              <span className="ml-2 text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                                {entry.period}
                              </span>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Quick Exploration Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Countries & Economies',
                  desc: `Browse ${overview.totals.countriesCount} sovereign countries, territories, and regional aggregates.`,
                  to: '/economia/countries',
                  icon: Globe2,
                  color: 'var(--eco-cobalt)',
                },
                {
                  title: 'Indicator Explorer',
                  desc: `Search ${overview.totals.indicatorsCount.toLocaleString()} official indicators with synonym matching & facets.`,
                  to: '/economia/indicators',
                  icon: BookOpen,
                  color: 'var(--eco-teal)',
                },
                {
                  title: 'Compare Economies',
                  desc: 'Place multiple nations side by side with automatic comparability warnings.',
                  to: '/economia/compare?entities=india,south-africa&indicator=world_bank:NY.GDP.MKTP.KD.ZG',
                  icon: ArrowLeftRight,
                  color: 'var(--eco-ochre)',
                },
                {
                  title: 'Rankings & Sources',
                  desc: 'Inspect full country leaderboards, licenses, attribution, and live API health.',
                  to: '/economia/sources',
                  icon: Database,
                  color: 'var(--eco-ink-soft)',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <Link key={card.title} to={card.to} className="eco-card eco-card-hover p-5 flex flex-col justify-between gap-4">
                    <div>
                      <Icon className="h-5 w-5 mb-3" style={{ color: card.color }} />
                      <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                        {card.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
                        {card.desc}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--eco-cobalt)' }}>
                      <span>Open</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                );
              })}
            </section>

            {/* Recent Verified Statistical Updates */}
            {overview.recentDevelopments.length > 0 && (
              <section className="eco-card p-5">
                <div className="flex items-center justify-between mb-3 pb-2.5 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                  <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--eco-ink)' }}>
                    <BarChart3 className="h-4 w-4" style={{ color: 'var(--eco-teal)' }} />
                    <span>Recent Verified Statistical Updates</span>
                  </h2>
                  <Link to="/economia/developments" className="text-xs font-semibold hover:underline" style={{ color: 'var(--eco-cobalt)' }}>
                    All updates
                  </Link>
                </div>
                <div className="divide-y" style={{ borderColor: 'var(--eco-border)' }}>
                  {overview.recentDevelopments.slice(0, 5).map((dev) => (
                    <div key={dev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
                          {dev.title}
                        </span>
                        <span className="mx-2" style={{ color: 'var(--eco-border-strong)' }}>·</span>
                        <span style={{ color: 'var(--eco-muted)' }}>{dev.providerName}</span>
                      </div>
                      <span className="eco-num shrink-0" style={{ color: 'var(--eco-muted)' }}>
                        {formatEcoDate(dev.eventDate)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
              {overview.coverageNote}
            </p>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
