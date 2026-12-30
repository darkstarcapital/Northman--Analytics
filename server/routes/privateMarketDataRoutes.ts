import { Router } from 'express';
import type { MarketQuoteFreshness } from '../../src/types/marketData.ts';
import { extractBearerToken } from '../middleware/firebaseAuth.ts';
import { requireMarketDataAdmin, verifyMarketDataAdminToken } from '../middleware/marketDataAdmin.ts';
import { marketDataProviderRegistry } from '../services/marketData/providerRegistry.ts';
import { redactSecret } from '../services/marketData/upstoxAuth.ts';
import { upstoxFeedEngine } from '../services/marketData/upstoxFeedEngine.ts';
import { upstoxInstrumentMaster } from '../services/marketData/upstoxInstrumentMaster.ts';

const router = Router();

// Keep live market data responses fresh (read-only endpoints are open to all visitors;
// mutating feed-control POST routes enforce requireMarketDataAdmin individually).
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  next();
});

router.get('/can-manage', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    const admin = token ? await verifyMarketDataAdminToken(token) : null;
    res.json({ canManage: Boolean(admin) });
  } catch {
    res.json({ canManage: false });
  }
});

const ALLOWED_FRESHNESS = new Set<string>([
  'ALL',
  'LIVE',
  'DELAYED',
  'STALE',
  'MARKET CLOSED',
  'UNAVAILABLE',
]);

router.get('/status', (_req, res) => {
  try {
    res.json({
      diagnostics: upstoxFeedEngine.getDiagnosticsSnapshot(),
      publicRegistry: marketDataProviderRegistry.getPublicRegistrySummary(),
    });
  } catch (err) {
    res.status(500).json({ error: redactSecret((err as Error).message || 'Unable to load status.') });
  }
});

router.get('/metrics', (_req, res) => {
  try {
    res.json(upstoxFeedEngine.getDiagnosticsSnapshot());
  } catch (err) {
    res.status(500).json({ error: redactSecret((err as Error).message || 'Unable to load metrics.') });
  }
});

router.get('/quotes', (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const rawFresh =
      typeof req.query.freshness === 'string' ? req.query.freshness.toUpperCase().trim() : 'ALL';
    const freshness = (ALLOWED_FRESHNESS.has(rawFresh) ? rawFresh : 'ALL') as
      | MarketQuoteFreshness
      | 'ALL';
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(200, Math.max(10, limitRaw)) : 100;

    res.json(upstoxFeedEngine.getPrivateQuotes({ q, freshness, limit }));
  } catch (err) {
    res.status(500).json({ error: redactSecret((err as Error).message || 'Unable to load quotes.') });
  }
});

router.get('/manifest', (req, res) => {
  try {
    const { entries, report } = upstoxInstrumentMaster.getPersistedManifest();
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(200, Math.max(10, limitRaw)) : 50;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toUpperCase().slice(0, 60) : '';
    const filtered = q
      ? entries.filter(
          (e) =>
            e.tradingSymbol.includes(q) ||
            e.companyName.toUpperCase().includes(q) ||
            e.isin.includes(q) ||
            e.instrumentKey.includes(q)
        )
      : entries;

    res.json({
      report,
      totalEntries: entries.length,
      totalMatching: filtered.length,
      sample: filtered.slice(0, limit),
    });
  } catch (err) {
    res.status(500).json({ error: redactSecret((err as Error).message || 'Unable to load manifest.') });
  }
});

router.get('/mapping-audit', (_req, res) => {
  try {
    const { audit, report } = upstoxInstrumentMaster.getPersistedManifest();
    res.json({
      audit,
      allocationSummary: report,
    });
  } catch (err) {
    res.status(500).json({ error: redactSecret((err as Error).message || 'Unable to load mapping audit.') });
  }
});

router.post('/manifest/refresh', requireMarketDataAdmin, async (_req, res) => {
  try {
    const result = await upstoxInstrumentMaster.refreshDailyMasterAndManifest(true);
    upstoxFeedEngine.loadManifestFromStore();
    res.json({
      ok: true,
      report: result.report,
      audit: result.audit,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: redactSecret((err as Error).message || 'Instrument master refresh failed.'),
    });
  }
});

router.post('/connect', requireMarketDataAdmin, async (_req, res) => {
  try {
    const result = await upstoxFeedEngine.connect();
    res.status(result.ok ? 200 : 400).json({
      ...result,
      diagnostics: upstoxFeedEngine.getDiagnosticsSnapshot(),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: redactSecret((err as Error).message || 'Unable to start Upstox feed.'),
    });
  }
});

router.post('/disconnect', requireMarketDataAdmin, async (_req, res) => {
  try {
    await upstoxFeedEngine.disconnect();
    res.json({
      ok: true,
      diagnostics: upstoxFeedEngine.getDiagnosticsSnapshot(),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: redactSecret((err as Error).message || 'Unable to stop Upstox feed.'),
    });
  }
});

router.get('/providers', (_req, res) => {
  try {
    res.json(marketDataProviderRegistry.getPublicRegistrySummary());
  } catch (err) {
    res.status(500).json({ error: redactSecret((err as Error).message || 'Unable to load provider registry.') });
  }
});

export default router;
