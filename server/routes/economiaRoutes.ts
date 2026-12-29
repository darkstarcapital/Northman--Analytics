import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireFirebaseAuth } from '../middleware/firebaseAuth.ts';
import {
  checkAllProvidersHealth,
  checkSingleProviderHealth,
  compareCountries,
  compareMultipleIndicators,
  ensureEconomiaInitialized,
  exportSeriesCsv,
  getAdminSourcesDiagnosticsPayload,
  getCountriesDirectory,
  getCountryDetail,
  getCountrySeries,
  getIndicatorDetailWithLazyFetch,
  getOverviewPayload,
  getRankingsPayload,
  getSeriesById,
  getSeriesObservations,
  getSourcesPayload,
  getWorldMapPayload,
  listDevelopments,
  listRecentJobs,
  runPriorityObservationIngestion,
  runProviderDiscovery,
  searchIndicators,
  setProviderEnabled,
} from '../services/economia/economiaService.ts';
import {
  cancelCampaign,
  getCampaignAudit,
  getCampaignStatus,
  launchCampaignInBackground,
  pauseCampaign,
  planCampaign,
  resumeCampaignInBackground,
  retryEligibleCampaignFailures,
} from '../services/economia/economiaCampaign.ts';
import {
  getActiveCampaignLock,
  getCountryCoverage,
  getEntityBySlugOrId,
  listCampaigns,
} from '../services/economia/economiaStore.ts';
import type { EconomiaCampaignProfile } from '../../src/types/economia.ts';

const router = Router();

const DEFAULT_ECONOMIA_ADMIN_EMAIL = 'northmananalytics@gmail.com';
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEconomiaAdminEmails(raw?: string): Set<string> {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return new Set([DEFAULT_ECONOMIA_ADMIN_EMAIL]);
  }
  const emails = trimmed
    .split(/[,;\n]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => SIMPLE_EMAIL_RE.test(entry));
  if (emails.length === 0) {
    console.warn(
      '[Economia] ECONOMIA_ADMIN_EMAILS is set but contains no valid email addresses. Denying admin access until corrected.'
    );
  }
  return new Set(emails);
}

function getAdminEmails(): Set<string> {
  return parseEconomiaAdminEmails(process.env.ECONOMIA_ADMIN_EMAILS);
}

function requireEconomiaAdmin(req: Request, res: Response, next: NextFunction) {
  requireFirebaseAuth(req, res, () => {
    const email = req.auth?.email?.trim().toLowerCase() ?? '';
    if (!email || !req.auth?.emailVerified || !getAdminEmails().has(email)) {
      res.status(403).json({ error: 'Administrator privileges required for Economia operations.' });
      return;
    }
    next();
  });
}

function sanitizeParam(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

router.use((_req, _res, next) => {
  ensureEconomiaInitialized();
  next();
});

// ---------------------------------------------------------------------------
// Public Read-Only Endpoints
// ---------------------------------------------------------------------------

router.get('/overview', (_req, res) => {
  try {
    res.json(getOverviewPayload());
  } catch {
    res.status(500).json({ error: 'Unable to load Economia overview.' });
  }
});

router.get('/world-map', (req, res) => {
  try {
    const indicatorId = sanitizeParam(req.query.indicator, 140) || undefined;
    const period = sanitizeParam(req.query.period, 30) || undefined;
    res.json(getWorldMapPayload(indicatorId, period));
  } catch {
    res.status(500).json({ error: 'Unable to load world map data.' });
  }
});

router.get('/countries', (req, res) => {
  try {
    const q = sanitizeParam(req.query.q, 80) || undefined;
    const region = sanitizeParam(req.query.region, 80) || undefined;
    const incomeLevel = sanitizeParam(req.query.incomeLevel, 80) || undefined;
    const rawType = sanitizeParam(req.query.entityType, 20);
    const entityType =
      rawType === 'territories' || rawType === 'aggregates' || rawType === 'all'
        ? rawType
        : 'countries';
    const rawSort = sanitizeParam(req.query.sortBy, 20);
    const sortBy =
      rawSort === 'gdp' || rawSort === 'population' || rawSort === 'series' ? rawSort : 'name';
    const hasDataOnly = req.query.hasDataOnly === 'true' || req.query.hasDataOnly === '1';

    res.json(getCountriesDirectory({ q, region, incomeLevel, entityType, sortBy, hasDataOnly }));
  } catch {
    res.status(500).json({ error: 'Unable to load countries directory.' });
  }
});

router.get('/countries/:slug', (req, res) => {
  try {
    const slug = sanitizeParam(req.params.slug, 100);
    if (!/^[a-z0-9-]+$/i.test(slug)) {
      res.status(400).json({ error: 'Invalid country identifier.' });
      return;
    }
    const detail = getCountryDetail(slug);
    if (!detail) {
      res.status(404).json({ error: 'Country or economy not found.' });
      return;
    }
    res.json(detail);
  } catch {
    res.status(500).json({ error: 'Unable to load country profile.' });
  }
});

router.get('/countries/:slug/coverage', (req, res) => {
  try {
    const slug = sanitizeParam(req.params.slug, 100);
    const entity = getEntityBySlugOrId(slug);
    if (!entity) {
      res.status(404).json({ error: 'Country or economy not found.' });
      return;
    }
    res.json(getCountryCoverage(entity.id));
  } catch {
    res.status(500).json({ error: 'Unable to load country coverage.' });
  }
});

router.get('/countries/:slug/series', (req, res) => {
  try {
    const slug = sanitizeParam(req.params.slug, 100);
    const entity = getEntityBySlugOrId(slug);
    if (!entity) {
      res.status(404).json({ error: 'Country or economy not found.' });
      return;
    }
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(Math.max(1, Number(req.query.pageSize) || 40), 100);
    res.json(
      getCountrySeries(entity.id, {
        q: sanitizeParam(req.query.q, 80) || undefined,
        categoryId: sanitizeParam(req.query.category, 50) || undefined,
        providerId: sanitizeParam(req.query.provider, 50) || undefined,
        frequency: sanitizeParam(req.query.frequency, 30) || undefined,
        page,
        pageSize,
      })
    );
  } catch {
    res.status(500).json({ error: 'Unable to load country series.' });
  }
});

router.get('/indicators/search', (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(Math.max(1, Number(req.query.pageSize) || 25), 60);
    const hasDataOnly = req.query.hasDataOnly === 'true' || req.query.hasDataOnly === '1';
    res.json(
      searchIndicators({
        q: sanitizeParam(req.query.q, 120),
        categoryId: sanitizeParam(req.query.category, 50) || undefined,
        providerId: sanitizeParam(req.query.provider, 50) || undefined,
        frequency: sanitizeParam(req.query.frequency, 30) || undefined,
        hasDataOnly,
        page,
        pageSize,
      })
    );
  } catch {
    res.status(500).json({ error: 'Indicator search failed.' });
  }
});

router.get('/indicators/:indicatorId', async (req, res) => {
  try {
    const indicatorId = sanitizeParam(decodeURIComponent(req.params.indicatorId), 140);
    if (!indicatorId) {
      res.status(400).json({ error: 'Invalid indicator identifier.' });
      return;
    }
    const entitySlug = sanitizeParam(req.query.entity, 80) || undefined;
    const payload = await getIndicatorDetailWithLazyFetch(indicatorId, entitySlug);
    if (!payload) {
      res.status(404).json({ error: 'Indicator not found.' });
      return;
    }
    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Unable to load indicator details.' });
  }
});

router.get('/series/:seriesId/observations', (req, res) => {
  try {
    const seriesId = sanitizeParam(decodeURIComponent(req.params.seriesId), 200);
    const series = getSeriesById(seriesId);
    if (!series) {
      res.status(404).json({ error: 'Series not found.' });
      return;
    }
    const limit = Math.min(Math.max(1, Number(req.query.limit) || 200), 500);
    res.json({
      series,
      observations: getSeriesObservations(series.id, limit),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load series observations.' });
  }
});

router.get('/compare', async (req, res) => {
  try {
    const indicatorId =
      sanitizeParam(req.query.indicator, 140) || 'world_bank:NY.GDP.MKTP.KD.ZG';
    const rawEntities = sanitizeParam(req.query.entities, 400) || 'india,south-africa';
    const slugs = rawEntities.split(',').map((s) => s.trim()).filter(Boolean);
    const result = await compareCountries(indicatorId, slugs);
    if (!result) {
      res.status(404).json({ error: 'Indicator not found for comparison.' });
      return;
    }
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Unable to compare economies.' });
  }
});

router.get('/compare/multi', async (req, res) => {
  try {
    const rawIndicators = sanitizeParam(req.query.indicators, 500) || 'world_bank:NY.GDP.MKTP.KD.ZG';
    const rawEntities = sanitizeParam(req.query.entities, 400) || 'india,south-africa';
    const indicatorIds = rawIndicators.split(',').map((s) => s.trim()).filter(Boolean);
    const slugs = rawEntities.split(',').map((s) => s.trim()).filter(Boolean);
    const result = await compareMultipleIndicators(indicatorIds, slugs);
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Unable to compare multiple indicators.' });
  }
});

router.get('/rankings', (req, res) => {
  try {
    const indicatorId =
      sanitizeParam(req.query.indicator, 140) || 'world_bank:NY.GDP.MKTP.CD';
    const direction = req.query.direction === 'asc' ? 'asc' : 'desc';
    const region = sanitizeParam(req.query.region, 80) || 'all';
    const period = sanitizeParam(req.query.period, 30) || null;
    const limit = Math.min(Math.max(1, Number(req.query.limit) || 150), 250);
    res.json(getRankingsPayload(indicatorId, { direction, region, period, limit }));
  } catch {
    res.status(500).json({ error: 'Unable to load rankings.' });
  }
});

router.get('/developments', (req, res) => {
  try {
    const limit = Math.min(Math.max(1, Number(req.query.limit) || 40), 100);
    const kind = sanitizeParam(req.query.kind, 40) || undefined;
    const categoryId = sanitizeParam(req.query.category, 50) || undefined;
    const countrySlug = sanitizeParam(req.query.country, 80) || undefined;
    const fromDate = sanitizeParam(req.query.from, 30) || undefined;
    const toDate = sanitizeParam(req.query.to, 30) || undefined;
    res.json({
      items: listDevelopments(limit, {
        kind,
        categoryId,
        countrySlug,
        fromDate,
        toDate,
        excludeInternalSync: true,
      }),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load statistical developments.' });
  }
});

router.get('/sources', (_req, res) => {
  try {
    res.json(getSourcesPayload());
  } catch {
    res.status(500).json({ error: 'Unable to load data sources registry.' });
  }
});

router.get('/admin/sources', requireEconomiaAdmin, (_req, res) => {
  try {
    res.json(getAdminSourcesDiagnosticsPayload());
  } catch {
    res.status(500).json({ error: 'Unable to load admin sources diagnostics.' });
  }
});

router.get('/sources/health', requireEconomiaAdmin, (_req, res) => {
  try {
    const { providers } = getAdminSourcesDiagnosticsPayload();
    res.json({
      providers: providers.map((p) => ({
        id: p.id,
        name: p.shortName,
        status: p.status,
        lastHealthCheckAt: p.lastHealthCheckAt,
        lastHealthOk: p.lastHealthOk,
        lastHealthLatencyMs: p.lastHealthLatencyMs,
        lastHealthMessage: p.lastHealthMessage,
        enabled: p.enabled,
      })),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load provider health.' });
  }
});

router.get('/export', (req, res) => {
  try {
    const seriesId = sanitizeParam(req.query.seriesId, 200);
    if (!seriesId) {
      res.status(400).json({ error: 'seriesId query parameter is required.' });
      return;
    }
    const result = exportSeriesCsv(seriesId);
    if (!result.allowed || !result.csv) {
      res.status(403).json({ error: result.reason ?? 'Export not permitted for this series.' });
      return;
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.csv);
  } catch {
    res.status(500).json({ error: 'Unable to export series CSV.' });
  }
});

// ---------------------------------------------------------------------------
// Admin-Only Operational Endpoints (Firebase Auth + Email Allowlist)
// ---------------------------------------------------------------------------

router.post('/admin/health/check-all', requireEconomiaAdmin, async (_req, res) => {
  try {
    res.json(await checkAllProvidersHealth());
  } catch {
    res.status(500).json({ error: 'Provider health check failed.' });
  }
});

router.post('/admin/providers/:id/health', requireEconomiaAdmin, async (req, res) => {
  try {
    const id = sanitizeParam(req.params.id, 60);
    const result = await checkSingleProviderHealth(id);
    if (!result) {
      res.status(404).json({ error: 'No live health adapter for this provider.' });
      return;
    }
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Provider health check failed.' });
  }
});

router.post('/admin/providers/:id/discover', requireEconomiaAdmin, async (req, res) => {
  try {
    const id = sanitizeParam(req.params.id, 60);
    const result = await runProviderDiscovery(id, { maxPages: 35, pageSize: 1000 });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/providers/:id/ingest', requireEconomiaAdmin, async (req, res) => {
  try {
    const id = sanitizeParam(req.params.id, 60);
    const result = await runPriorityObservationIngestion(id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/providers/:id/toggle', requireEconomiaAdmin, (req, res) => {
  try {
    const id = sanitizeParam(req.params.id, 60);
    const enabled = Boolean(req.body?.enabled);
    setProviderEnabled(id, enabled);
    res.json({ id, enabled });
  } catch {
    res.status(500).json({ error: 'Failed to update provider state.' });
  }
});

router.get('/admin/jobs', requireEconomiaAdmin, (_req, res) => {
  try {
    res.json({ jobs: listRecentJobs(50) });
  } catch {
    res.status(500).json({ error: 'Failed to load ingestion jobs.' });
  }
});

// ---------------------------------------------------------------------------
// Admin-Only Master Campaign Orchestration Endpoints
// ---------------------------------------------------------------------------

const adminMutationCooldownMs = 2_000;
const lastAdminMutationAt = new Map<string, number>();

function checkAdminMutationCooldown(req: Request, res: Response): boolean {
  const key = req.auth?.email?.toLowerCase() ?? 'unknown';
  const now = Date.now();
  const prev = lastAdminMutationAt.get(key) ?? 0;
  if (now - prev < adminMutationCooldownMs) {
    res.status(429).json({ error: 'Please wait a moment before issuing another campaign command.' });
    return false;
  }
  lastAdminMutationAt.set(key, now);
  return true;
}

function parseCampaignBodyOptions(body: Record<string, unknown> | undefined) {
  const profile: EconomiaCampaignProfile =
    body?.profile === 'extended'
      ? 'extended'
      : body?.profile === 'universal'
        ? 'universal'
        : 'core';
  const providerFilter = Array.isArray(body?.providerFilter)
    ? body.providerFilter
        .map((p) => (typeof p === 'string' ? p.trim().toLowerCase() : ''))
        .filter((p) => /^[a-z0-9_]+$/.test(p))
        .slice(0, 12)
    : undefined;
  const maxTasks =
    typeof body?.maxTasks === 'number' && Number.isFinite(body.maxTasks)
      ? Math.min(Math.max(1, Math.floor(body.maxTasks)), 200)
      : undefined;
  const maxSeconds =
    typeof body?.maxSeconds === 'number' && Number.isFinite(body.maxSeconds)
      ? Math.min(Math.max(10, Math.floor(body.maxSeconds)), 3600)
      : undefined;
  const startYear =
    typeof body?.startYear === 'number' &&
    Number.isFinite(body.startYear) &&
    body.startYear >= 1960 &&
    body.startYear <= new Date().getFullYear()
      ? Math.floor(body.startYear)
      : undefined;
  const endYear =
    typeof body?.endYear === 'number' &&
    Number.isFinite(body.endYear) &&
    body.endYear >= 1960 &&
    body.endYear <= new Date().getFullYear() + 5
      ? Math.floor(body.endYear)
      : undefined;
  const includeDiscovery =
    typeof body?.includeDiscovery === 'boolean' ? body.includeDiscovery : true;
  const continuous =
    typeof body?.continuous === 'boolean' ? body.continuous : true;
  const rawBatch =
    typeof body?.batchSize === 'number' && Number.isFinite(body.batchSize)
      ? body.batchSize
      : typeof body?.maxCatalog === 'number' && Number.isFinite(body.maxCatalog)
        ? body.maxCatalog
        : undefined;
  const batchSize =
    rawBatch !== undefined ? Math.min(Math.max(10, Math.floor(rawBatch)), 500) : undefined;
  const unpopulatedOnly =
    typeof body?.unpopulatedOnly === 'boolean' ? body.unpopulatedOnly : false;
  const campaignId =
    typeof body?.campaignId === 'string' && /^cmp_[a-z0-9_]+$/i.test(body.campaignId.trim())
      ? body.campaignId.trim()
      : undefined;

  return {
    profile,
    providerFilter: providerFilter && providerFilter.length > 0 ? providerFilter : undefined,
    maxTasks,
    maxSeconds,
    startYear,
    endYear,
    includeDiscovery,
    continuous,
    batchSize,
    maxCatalog: batchSize,
    unpopulatedOnly,
    campaignId,
  };
}

router.get('/admin/campaign/status', requireEconomiaAdmin, (req, res) => {
  try {
    const campaignId = sanitizeParam(req.query.campaignId, 80) || undefined;
    res.json(getCampaignStatus(campaignId));
  } catch {
    res.status(500).json({ error: 'Unable to load campaign status.' });
  }
});

router.get('/admin/campaign/audit', requireEconomiaAdmin, (req, res) => {
  try {
    const campaignId = sanitizeParam(req.query.campaignId, 80) || undefined;
    const audit = getCampaignAudit(campaignId);
    if (req.query.download === '1' || req.query.download === 'true') {
      const dateStr = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="northman-economia-audit-${dateStr}.json"`
      );
      res.send(JSON.stringify(audit, null, 2));
      return;
    }
    res.json(audit);
  } catch {
    res.status(500).json({ error: 'Unable to load campaign ingestion audit.' });
  }
});

router.get('/admin/campaign/history', requireEconomiaAdmin, (req, res) => {
  try {
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 50) : 30;
    res.json({ campaigns: listCampaigns(limit) });
  } catch {
    res.status(500).json({ error: 'Unable to load campaign history.' });
  }
});

router.get('/admin/campaign/plan', requireEconomiaAdmin, (req, res) => {
  try {
    const rawProfile = sanitizeParam(req.query.profile, 20);
    const profile: EconomiaCampaignProfile =
      rawProfile === 'extended'
        ? 'extended'
        : rawProfile === 'universal'
          ? 'universal'
          : 'core';
    const maxCatalogRaw = Number(req.query.maxCatalog);
    const maxCatalog =
      Number.isFinite(maxCatalogRaw) && maxCatalogRaw > 0
        ? Math.min(Math.floor(maxCatalogRaw), 1000)
        : undefined;
    const unpopulatedOnly = req.query.unpopulatedOnly === 'true' || req.query.unpopulatedOnly === '1';
    res.json(planCampaign(profile, { maxCatalog, unpopulatedOnly }));
  } catch {
    res.status(500).json({ error: 'Unable to compute campaign plan.' });
  }
});

router.post('/admin/campaign/start', requireEconomiaAdmin, (req, res) => {
  if (!checkAdminMutationCooldown(req, res)) return;
  try {
    const opts = parseCampaignBodyOptions(req.body as Record<string, unknown> | undefined);
    const launched = launchCampaignInBackground(opts);
    if (launched.lockBlocked) {
      res.status(409).json({
        error: `A campaign (${launched.campaignId}) is already running.`,
        lock: launched.lock,
      });
      return;
    }
    res.status(202).json({
      accepted: launched.accepted,
      campaignId: launched.campaignId,
      profile: launched.profile,
      lock: launched.lock,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/campaign/resume', requireEconomiaAdmin, (req, res) => {
  if (!checkAdminMutationCooldown(req, res)) return;
  try {
    const opts = parseCampaignBodyOptions(req.body as Record<string, unknown> | undefined);
    const launched = resumeCampaignInBackground(opts);
    if (launched.lockBlocked) {
      res.status(409).json({
        error: `A campaign (${launched.campaignId}) is already running.`,
        lock: launched.lock,
      });
      return;
    }
    res.status(202).json({
      accepted: launched.accepted,
      campaignId: launched.campaignId,
      profile: launched.profile,
      lock: launched.lock,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post('/admin/campaign/retry-failures', requireEconomiaAdmin, (req, res) => {
  if (!checkAdminMutationCooldown(req, res)) return;
  try {
    const lock = getActiveCampaignLock();
    if (lock.active) {
      res.status(409).json({
        error: `Cannot retry failures while campaign (${lock.campaignId}) is running.`,
        lock,
      });
      return;
    }
    const opts = parseCampaignBodyOptions(req.body as Record<string, unknown> | undefined);
    const result = retryEligibleCampaignFailures(opts.campaignId, {
      batchSize: opts.batchSize,
      continuous: opts.continuous,
    });
    res.status(result.launched ? 202 : 200).json({
      accepted: result.launched,
      campaignId: result.campaign.id,
      resetCount: result.resetCount,
      permanentSkippedCount: result.permanentSkippedCount,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post('/admin/campaign/pause', requireEconomiaAdmin, (req, res) => {
  if (!checkAdminMutationCooldown(req, res)) return;
  try {
    const opts = parseCampaignBodyOptions(req.body as Record<string, unknown> | undefined);
    const updated = pauseCampaign(opts.campaignId);
    if (!updated) {
      res.status(404).json({ error: 'No active or resumable campaign found.' });
      return;
    }
    res.json({ campaign: updated });
  } catch {
    res.status(500).json({ error: 'Failed to pause campaign.' });
  }
});

router.post('/admin/campaign/cancel', requireEconomiaAdmin, (req, res) => {
  if (!checkAdminMutationCooldown(req, res)) return;
  try {
    const opts = parseCampaignBodyOptions(req.body as Record<string, unknown> | undefined);
    const updated = cancelCampaign(opts.campaignId);
    if (!updated) {
      res.status(404).json({ error: 'No active or resumable campaign found.' });
      return;
    }
    res.json({ campaign: updated });
  } catch {
    res.status(500).json({ error: 'Failed to cancel campaign.' });
  }
});

export default router;
