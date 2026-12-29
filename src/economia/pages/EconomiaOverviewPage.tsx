import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  BookOpen,
  Globe2,
  Newspaper,
  Search,
  TrendingUp,
} from 'lucide-react';
import type { EconomiaOverviewPayload, EconomiaWorldMapPayload } from '../../types/economia';
import { getEconomiaOverview, getEconomiaWorldMap } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoDataInfoButton,
  EcoErrorPanel,
  EcoLoadingPanel,
  EcoSparkline,
  formatEcoDate,
  formatEcoValue,
} from '../components/EconomiaCommon';
import { EconomiaWorldMap } from '../components/EconomiaWorldMap';

const EXAMPLE_QUERIES = [
  'India GDP growth',
  'global inflation',
  'US public debt',
  'youth unemployment',
  'renewable energy',
  'China manufacturing output',
];

const DEFAULT_FEATURED_ECONOMIES = [
  { slug: 'united-states', label: 'United States' },
  { slug: 'china', label: 'China' },
  { slug: 'india', label: 'India' },
  { slug: 'germany', label: 'Germany' },
  { slug: 'japan', label: 'Japan' },
  { slug: 'united-kingdom', label: 'United Kingdom' },
  { slug: 'brazil', label: 'Brazil' },
  { slug: 'australia', label: 'Australia' },
];

function formatDeltaLabel(
  changeAbs: number | null | undefined,
  changePct: number | null | undefined,
  unit: string | null | undefined,
  previousPeriod: string | null | undefined
): string | null {
  if (changeAbs === null || changeAbs === undefined || !previousPeriod) return null;
  const lower = (unit ?? '').toLowerCase();
  const isPctUnit = lower.includes('%') || lower.includes('percent');
  if (isPctUnit) {
    const sign = changeAbs >= 0 ? '+' : '';
    return `${sign}${changeAbs.toFixed(2)} pp vs ${previousPeriod}`;
  }
  if (changePct !== null && changePct !== undefined && Number.isFinite(changePct)) {
    const sign = changePct >= 0 ? '+' : '';
    return `${sign}${changePct.toFixed(1)}% vs ${previousPeriod}`;
  }
  return null;
}

export function EconomiaOverviewPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<EconomiaOverviewPayload | null>(null);
  const [mapPayload, setMapPayload] = useState<EconomiaWorldMapPayload | null>(null);
  const [selectedMapInd, setSelectedMapInd] = useState('world_bank:NY.GDP.MKTP.CD');
  const [selectedMapPeriod, setSelectedMapPeriod] = useState('latest');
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
        getEconomiaWorldMap(selectedMapInd, selectedMapPeriod),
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

  const refreshWorldMap = async (indId: string, period: string) => {
    setMapLoading(true);
    try {
      const mp = await getEconomiaWorldMap(indId, period);
      setMapPayload(mp);
    } catch {
      // keep previous map view on transient failure
    } finally {
      setMapLoading(false);
    }
  };

  const handleMapIndicatorChange = (indId: string) => {
    setSelectedMapInd(indId);
    setSelectedMapPeriod('latest');
    void refreshWorldMap(indId, 'latest');
  };

  const handleMapPeriodChange = (period: string) => {
    setSelectedMapPeriod(period);
    void refreshWorldMap(selectedMapInd, period);
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = heroSearch.trim();
    navigate(q ? `/economia/indicators?q=${encodeURIComponent(q)}` : '/economia/indicators');
  };

  const featuredList =
    overview?.featuredEconomies && overview.featuredEconomies.length > 0
      ? overview.featuredEconomies
      : null;

  return (
    <EconomiaShell>
      <div className="space-y-9">
        {/* Editorial Masthead Hero (zero operational DB counters) */}
        <section
          className="eco-card px-5 py-8 sm:px-9 sm:py-11 relative overflow-hidden"
          style={{
            background: 'linear-gradient(135deg, #FFFFFF 0%, #F4F7FC 68%, #EBF5F3 100%)',
          }}
        >
          <div className="max-w-3xl">
            <div
              className="text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: 'var(--eco-teal)' }}
            >
              NorthMan Economia · Global Economic Intelligence
            </div>
            <h1
              className="mt-2.5 text-3xl sm:text-5xl font-semibold tracking-[-0.03em] leading-[1.08]"
              style={{ color: 'var(--eco-ink)' }}
            >
              Understand the World Through Economics.
            </h1>
            <p
              className="mt-3.5 text-sm sm:text-[15.5px] leading-relaxed max-w-2xl"
              style={{ color: 'var(--eco-ink-soft)' }}
            >
              Explore historical macroeconomic series, compare economies side by side, and inspect
              international rankings grounded in official World Bank, IMF, ILOSTAT, WHO, UN
              Statistics, and Eurostat publications.
            </p>

            {/* Unified Research Search */}
            <form onSubmit={handleHeroSearch} className="mt-6 flex flex-col sm:flex-row gap-2.5 max-w-2xl">
              <div className="relative flex-1">
                <Search
                  className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--eco-muted)' }}
                />
                <input
                  type="search"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Search indicators, countries, or economic concepts..."
                  aria-label="Search indicators, countries, or economic concepts"
                  className="eco-input w-full h-11 pl-10 pr-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="eco-btn-primary h-11 px-6 text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Explore Data
              </button>
            </form>

            {/* Example Concept Queries */}
            <div className="mt-4 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs">
              <span style={{ color: 'var(--eco-muted)' }}>Try:</span>
              {EXAMPLE_QUERIES.map((query) => (
                <Link
                  key={query}
                  to={`/economia/indicators?q=${encodeURIComponent(query)}`}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--eco-cobalt)' }}
                >
                  {query}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {loading && <EcoLoadingPanel label="Loading global economic intelligence..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadOverview()} />}

        {overview && !loading && (
          <>
            {/* Interactive Historical World Atlas */}
            <EconomiaWorldMap
              payload={mapPayload}
              loading={mapLoading}
              selectedIndicatorId={selectedMapInd}
              onIndicatorChange={handleMapIndicatorChange}
              selectedPeriod={selectedMapPeriod}
              onPeriodChange={handleMapPeriodChange}
              indicatorOptions={overview.mapIndicators.map((m) => ({
                indicatorId: m.indicatorId,
                label: m.label,
              }))}
            />

            {/* Global Economic Snapshot (Published World Aggregates with Sparklines) */}
            {overview.globalSnapshot.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                      Global Economic Snapshot
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                      Published world aggregates (distinct from sums of individual countries).
                    </p>
                  </div>
                  <Link
                    to="/economia/countries/world"
                    className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>World aggregate profile</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {overview.globalSnapshot.map((m) => {
                    const delta = formatDeltaLabel(m.changeAbs, m.changePct, m.unit, m.previousPeriod);
                    return (
                      <div key={m.indicatorId} className="eco-card eco-card-hover p-4 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=wld`}
                            className="text-xs font-medium leading-snug line-clamp-2 hover:underline"
                            style={{ color: 'var(--eco-ink-soft)' }}
                          >
                            {m.label}
                          </Link>
                          <EcoDataInfoButton
                            title={m.label}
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

                        <div className="flex items-end justify-between gap-2">
                          <Link
                            to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=wld`}
                            className="min-w-0"
                          >
                            <div
                              className="text-2xl font-semibold eco-num tracking-[-0.02em]"
                              style={{ color: m.value !== null ? 'var(--eco-ink)' : 'var(--eco-muted)' }}
                            >
                              {formatEcoValue(m.value, m.unit)}
                            </div>
                            <div className="mt-0.5 text-[11px] eco-num" style={{ color: 'var(--eco-muted)' }}>
                              {m.period ? `Period ${m.period}` : 'Not reported'}
                              {delta ? ` · ${delta}` : ''}
                            </div>
                          </Link>
                          <EcoSparkline points={m.history} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Featured Global Economic Insights (derived strictly from real observations) */}
            {overview.insights && overview.insights.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.015em] flex items-center gap-2" style={{ color: 'var(--eco-ink)' }}>
                      <TrendingUp className="h-4.5 w-4.5" style={{ color: 'var(--eco-teal)' }} />
                      <span>Featured Global Insights</span>
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                      Factual highlights computed strictly from persisted country observations (excluding regional aggregates).
                    </p>
                  </div>
                  <Link
                    to="/economia/rankings"
                    className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>Explore rankings</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {overview.insights.map((ins) => (
                    <Link
                      key={ins.id}
                      to={
                        ins.entitySlug
                          ? `/economia/countries/${ins.entitySlug}`
                          : `/economia/indicators/${encodeURIComponent(ins.indicatorId)}`
                      }
                      className="eco-card eco-card-hover p-4 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--eco-cobalt)' }}>
                          {ins.title}
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold flex items-center gap-1.5 min-w-0 truncate" style={{ color: 'var(--eco-ink)' }}>
                            {ins.flagEmoji && <span>{ins.flagEmoji}</span>}
                            <span className="truncate">{ins.entityName}</span>
                          </span>
                          <span className="text-lg font-semibold eco-num shrink-0" style={{ color: 'var(--eco-ink)' }}>
                            {formatEcoValue(ins.value, ins.unit)}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--eco-ink-soft)' }}>
                        {ins.summary}
                      </p>
                      <div className="text-[11px] eco-num" style={{ color: 'var(--eco-muted)' }}>
                        {ins.providerName} · {ins.period}
                        {ins.changeLabel ? ` · ${ins.changeLabel}` : ''}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Featured Economies */}
            <section className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                    Featured Economies
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                    Open national profiles with historical series, coverage matrices, and side-by-side comparisons.
                  </p>
                </div>
                <Link
                  to="/economia/countries"
                  className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap"
                  style={{ color: 'var(--eco-cobalt)' }}
                >
                  <span>All economies</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {featuredList
                  ? featuredList.map((c) => (
                      <Link
                        key={c.slug}
                        to={`/economia/countries/${c.slug}`}
                        className="eco-card eco-card-hover p-3.5 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {c.flagEmoji && <span className="text-base">{c.flagEmoji}</span>}
                          <span className="text-sm font-semibold truncate" style={{ color: 'var(--eco-ink)' }}>
                            {c.name}
                          </span>
                        </div>
                        <div className="text-xs eco-num" style={{ color: 'var(--eco-muted)' }}>
                          {c.latestGdpUsd !== null ? (
                            <>
                              <span className="font-semibold" style={{ color: 'var(--eco-ink-soft)' }}>
                                {formatEcoValue(c.latestGdpUsd, 'US$')}
                              </span>
                              {c.latestGdpPeriod ? ` · ${c.latestGdpPeriod}` : ''}
                            </>
                          ) : (
                            c.region ?? 'Open profile'
                          )}
                        </div>
                      </Link>
                    ))
                  : DEFAULT_FEATURED_ECONOMIES.map((e) => (
                      <Link
                        key={e.slug}
                        to={`/economia/countries/${e.slug}`}
                        className="eco-card eco-card-hover p-3.5 flex items-center justify-between text-sm font-semibold"
                        style={{ color: 'var(--eco-ink)' }}
                      >
                        <span>{e.label}</span>
                        <ArrowRight className="h-3.5 w-3.5" style={{ color: 'var(--eco-cobalt)' }} />
                      </Link>
                    ))}
              </div>
            </section>

            {/* Global Leaderboard Snapshots */}
            {overview.leaderGroups.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
                      Global League Tables
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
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

            {/* Quick Exploration Pillars */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Countries & Economies',
                  desc: 'Browse sovereign nations, territories, and regional or world aggregates separately.',
                  to: '/economia/countries',
                  icon: Globe2,
                  color: 'var(--eco-cobalt)',
                },
                {
                  title: 'Indicator Explorer',
                  desc: 'Search macroeconomic indicators by concept, synonym, code, frequency, or agency.',
                  to: '/economia/indicators',
                  icon: BookOpen,
                  color: 'var(--eco-teal)',
                },
                {
                  title: 'Compare Economies',
                  desc: 'Plot up to 10 economies across multiple indicators with automatic comparability notes.',
                  to: '/economia/compare?entities=india,south-africa,australia&indicator=world_bank:NY.GDP.MKTP.KD.ZG',
                  icon: ArrowLeftRight,
                  color: 'var(--eco-ochre)',
                },
                {
                  title: 'Global Rankings',
                  desc: 'Compare economies using latest reported data or strict same-year leaderboards.',
                  to: '/economia/rankings',
                  icon: BarChart3,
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

            {/* Recent Economic Developments (strictly excluding internal ingestion/sync logs) */}
            <section className="eco-card p-5">
              <div className="flex items-center justify-between mb-3 pb-2.5 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--eco-ink)' }}>
                  <Newspaper className="h-4 w-4" style={{ color: 'var(--eco-teal)' }} />
                  <span>Recent Economic Developments</span>
                </h2>
                <Link to="/economia/developments" className="text-xs font-semibold hover:underline" style={{ color: 'var(--eco-cobalt)' }}>
                  View all
                </Link>
              </div>
              {overview.recentDevelopments.length > 0 ? (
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
              ) : (
                <p className="text-xs leading-relaxed py-2" style={{ color: 'var(--eco-muted)' }}>
                  No official economic release announcements are currently indexed in this feed.
                  Internal data maintenance events are intentionally excluded from public economic developments.
                </p>
              )}
            </section>

            <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
              {overview.coverageNote}
            </p>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
