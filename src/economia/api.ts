import type {
  EconomiaCampaignPlanSummary,
  EconomiaCampaignProfile,
  EconomiaCampaignRecord,
  EconomiaCampaignStatusPayload,
  EconomiaCategoryId,
  EconomiaComparisonPayload,
  EconomiaCountryDetailPayload,
  EconomiaCountrySummary,
  EconomiaDatasetRecord,
  EconomiaDevelopmentItem,
  EconomiaGlobalTotals,
  EconomiaIndicatorRecord,
  EconomiaIngestionAuditPayload,
  EconomiaIngestionJobRecord,
  EconomiaMultiComparePayload,
  EconomiaObservationRecord,
  EconomiaOverviewPayload,
  EconomiaProviderRecord,
  EconomiaPublicProviderItem,
  EconomiaRankingPayload,
  EconomiaSearchResponse,
  EconomiaSeriesRecord,
  EconomiaWorldMapPayload,
} from '../types/economia';

const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL).replace(/\/$/, '')
    : '') + '/api/economia';

async function ecoGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) msg = body.error;
    } catch {
      // keep default msg
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export function getEconomiaOverview(signal?: AbortSignal) {
  return ecoGet<EconomiaOverviewPayload>('/overview', signal);
}

export function getEconomiaWorldMap(
  indicatorId?: string,
  period?: string | null,
  signal?: AbortSignal
) {
  const sp = new URLSearchParams();
  if (indicatorId) sp.set('indicator', indicatorId);
  if (period && period !== 'latest') sp.set('period', period);
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return ecoGet<EconomiaWorldMapPayload>(`/world-map${qs}`, signal);
}

export function getEconomiaCountries(
  params: {
    q?: string;
    region?: string;
    incomeLevel?: string;
    entityType?: 'countries' | 'territories' | 'aggregates' | 'all';
    sortBy?: 'name' | 'gdp' | 'population' | 'series';
    hasDataOnly?: boolean;
  },
  signal?: AbortSignal
) {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.region && params.region !== 'all') sp.set('region', params.region);
  if (params.incomeLevel && params.incomeLevel !== 'all') sp.set('incomeLevel', params.incomeLevel);
  if (params.entityType) sp.set('entityType', params.entityType);
  if (params.sortBy) sp.set('sortBy', params.sortBy);
  if (params.hasDataOnly) sp.set('hasDataOnly', 'true');
  return ecoGet<{
    items: EconomiaCountrySummary[];
    regions: string[];
    incomeLevels: string[];
    totals: EconomiaGlobalTotals;
  }>(`/countries?${sp.toString()}`, signal);
}

export function getEconomiaCountryDetail(slug: string, signal?: AbortSignal) {
  return ecoGet<EconomiaCountryDetailPayload>(`/countries/${encodeURIComponent(slug)}`, signal);
}

export function getEconomiaCountrySeries(
  slug: string,
  params: {
    q?: string;
    category?: string;
    provider?: string;
    frequency?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal
) {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.category && params.category !== 'all') sp.set('category', params.category);
  if (params.provider && params.provider !== 'all') sp.set('provider', params.provider);
  if (params.frequency && params.frequency !== 'all') sp.set('frequency', params.frequency);
  if (params.page) sp.set('page', String(params.page));
  if (params.pageSize) sp.set('pageSize', String(params.pageSize));
  return ecoGet<{
    total: number;
    items: Array<EconomiaSeriesRecord & { indicatorTitle: string; categoryId: EconomiaCategoryId }>;
    availableProviders: Array<{ id: string; name: string; seriesCount: number }>;
    availableFrequencies: string[];
  }>(`/countries/${encodeURIComponent(slug)}/series?${sp.toString()}`, signal);
}

export function searchEconomiaIndicators(
  params: {
    q?: string;
    category?: string;
    provider?: string;
    frequency?: string;
    hasDataOnly?: boolean;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal
) {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.category && params.category !== 'all') sp.set('category', params.category);
  if (params.provider && params.provider !== 'all') sp.set('provider', params.provider);
  if (params.frequency && params.frequency !== 'all') sp.set('frequency', params.frequency);
  if (params.hasDataOnly) sp.set('hasDataOnly', 'true');
  if (params.page) sp.set('page', String(params.page));
  if (params.pageSize) sp.set('pageSize', String(params.pageSize));
  return ecoGet<EconomiaSearchResponse>(`/indicators/search?${sp.toString()}`, signal);
}

export function getEconomiaIndicatorDetail(
  indicatorId: string,
  entitySlug?: string,
  signal?: AbortSignal
) {
  const qs = entitySlug ? `?entity=${encodeURIComponent(entitySlug)}` : '';
  return ecoGet<{
    indicator: EconomiaIndicatorRecord;
    seriesList: EconomiaSeriesRecord[];
    selectedSeries: EconomiaSeriesRecord | null;
    observations: EconomiaObservationRecord[];
    relatedIndicators?: EconomiaIndicatorRecord[];
    lazyFetched: boolean;
  }>(`/indicators/${encodeURIComponent(indicatorId)}${qs}`, signal);
}

export function getEconomiaSeriesObservations(seriesId: string, signal?: AbortSignal) {
  return ecoGet<{
    series: EconomiaSeriesRecord;
    observations: EconomiaObservationRecord[];
  }>(`/series/${encodeURIComponent(seriesId)}/observations`, signal);
}

export function compareEconomiaCountries(
  indicatorId: string,
  entitySlugs: string[],
  signal?: AbortSignal
) {
  const sp = new URLSearchParams({
    indicator: indicatorId,
    entities: entitySlugs.join(','),
  });
  return ecoGet<EconomiaComparisonPayload>(`/compare?${sp.toString()}`, signal);
}

export function compareEconomiaMultipleIndicators(
  indicatorIds: string[],
  entitySlugs: string[],
  signal?: AbortSignal
) {
  const sp = new URLSearchParams({
    indicators: indicatorIds.join(','),
    entities: entitySlugs.join(','),
  });
  return ecoGet<EconomiaMultiComparePayload>(`/compare/multi?${sp.toString()}`, signal);
}

export function getEconomiaRankings(
  params: {
    indicator: string;
    direction?: 'desc' | 'asc';
    region?: string;
    period?: string;
    limit?: number;
  },
  signal?: AbortSignal
) {
  const sp = new URLSearchParams({ indicator: params.indicator });
  if (params.direction) sp.set('direction', params.direction);
  if (params.region && params.region !== 'all') sp.set('region', params.region);
  if (params.period && params.period !== 'latest') sp.set('period', params.period);
  if (params.limit) sp.set('limit', String(params.limit));
  return ecoGet<EconomiaRankingPayload>(`/rankings?${sp.toString()}`, signal);
}

export function getEconomiaDevelopments(
  limitOrParams:
    | number
    | {
        limit?: number;
        kind?: string;
        category?: string;
        country?: string;
        from?: string;
        to?: string;
      } = 40,
  signal?: AbortSignal
) {
  const sp = new URLSearchParams();
  if (typeof limitOrParams === 'number') {
    sp.set('limit', String(limitOrParams));
  } else {
    sp.set('limit', String(limitOrParams.limit ?? 40));
    if (limitOrParams.kind && limitOrParams.kind !== 'all') sp.set('kind', limitOrParams.kind);
    if (limitOrParams.category && limitOrParams.category !== 'all') {
      sp.set('category', limitOrParams.category);
    }
    if (limitOrParams.country && limitOrParams.country !== 'all') {
      sp.set('country', limitOrParams.country);
    }
    if (limitOrParams.from) sp.set('from', limitOrParams.from);
    if (limitOrParams.to) sp.set('to', limitOrParams.to);
  }
  return ecoGet<{ items: EconomiaDevelopmentItem[] }>(`/developments?${sp.toString()}`, signal);
}

export function getEconomiaSources(signal?: AbortSignal) {
  return ecoGet<{ providers: EconomiaPublicProviderItem[] }>('/sources', signal);
}

export function getEconomiaAdminSources(token: string, signal?: AbortSignal) {
  return ecoAdminFetch<{
    totals: EconomiaGlobalTotals;
    providers: EconomiaProviderRecord[];
    datasets: EconomiaDatasetRecord[];
    recentJobs: EconomiaIngestionJobRecord[];
  }>('/admin/sources', token, { signal });
}

export function getEconomiaExportUrl(seriesId: string): string {
  return `${API_BASE}/export?seriesId=${encodeURIComponent(seriesId)}`;
}

async function ecoAdminFetch<T>(
  path: string,
  token: string,
  init: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; signal?: AbortSignal } = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: init.method ?? 'GET',
    signal: init.signal,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) msg = body.error;
    } catch {
      // keep default msg
    }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

export function getEconomiaCampaignStatus(token: string, campaignId?: string, signal?: AbortSignal) {
  const qs = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '';
  return ecoAdminFetch<EconomiaCampaignStatusPayload>(`/admin/campaign/status${qs}`, token, { signal });
}

export function getEconomiaCampaignPlan(
  token: string,
  profile: EconomiaCampaignProfile = 'core',
  signal?: AbortSignal
) {
  return ecoAdminFetch<EconomiaCampaignPlanSummary>(
    `/admin/campaign/plan?profile=${encodeURIComponent(profile)}`,
    token,
    { signal }
  );
}

export function getEconomiaCampaignAudit(token: string, campaignId?: string, signal?: AbortSignal) {
  const qs = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '';
  return ecoAdminFetch<EconomiaIngestionAuditPayload>(`/admin/campaign/audit${qs}`, token, { signal });
}

export function startEconomiaCampaign(
  token: string,
  options: {
    profile: EconomiaCampaignProfile;
    maxTasks?: number;
    maxCatalog?: number;
    batchSize?: number;
    continuous?: boolean;
    unpopulatedOnly?: boolean;
  }
) {
  return ecoAdminFetch<{ accepted: boolean; campaignId?: string | null }>(
    '/admin/campaign/start',
    token,
    { method: 'POST', body: options }
  );
}

export function resumeEconomiaCampaign(token: string, campaignId?: string) {
  return ecoAdminFetch<{ accepted: boolean; campaignId?: string | null }>(
    '/admin/campaign/resume',
    token,
    { method: 'POST', body: campaignId ? { campaignId } : {} }
  );
}

export function pauseEconomiaCampaign(token: string, campaignId?: string) {
  return ecoAdminFetch<{ campaign: EconomiaCampaignRecord }>(
    '/admin/campaign/pause',
    token,
    { method: 'POST', body: campaignId ? { campaignId } : {} }
  );
}

export function cancelEconomiaCampaign(token: string, campaignId?: string) {
  return ecoAdminFetch<{ campaign: EconomiaCampaignRecord }>(
    '/admin/campaign/cancel',
    token,
    { method: 'POST', body: campaignId ? { campaignId } : {} }
  );
}

export function retryEconomiaCampaignFailures(token: string, campaignId?: string) {
  return ecoAdminFetch<{
    accepted: boolean;
    campaignId: string;
    resetCount: number;
    permanentSkippedCount: number;
  }>('/admin/campaign/retry-failures', token, {
    method: 'POST',
    body: campaignId ? { campaignId } : {},
  });
}

export function getEconomiaCampaignHistory(token: string, limit = 30, signal?: AbortSignal) {
  return ecoAdminFetch<{ campaigns: EconomiaCampaignRecord[] }>(
    `/admin/campaign/history?limit=${limit}`,
    token,
    { signal }
  );
}

export async function downloadEconomiaCampaignAudit(token: string, campaignId?: string): Promise<void> {
  const sp = new URLSearchParams({ download: '1' });
  if (campaignId) sp.set('campaignId', campaignId);
  const res = await fetch(`${API_BASE}/admin/campaign/audit?${sp.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    let msg = `Audit download failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) msg = body.error;
    } catch {
      // keep default msg
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `northman-economia-audit-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
