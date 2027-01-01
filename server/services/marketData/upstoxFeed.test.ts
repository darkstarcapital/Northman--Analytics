import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { IndianEquitySummary } from '../../../src/types/equity.ts';
import type { UpstoxInstrumentRaw } from '../../../src/types/marketData.ts';
import {
  authorizeUpstoxMarketDataV3,
  getAnalyticsTokenStatus,
  redactSecret,
  validateAuthorizedWebSocketUrl,
} from './upstoxAuth.ts';
import {
  decodeUpstoxFeedResponse,
  encodeUpstoxSubscriptionMessage,
  getFeedResponseType,
  UPSTOX_MAX_LTPC_SUBSCRIPTIONS,
} from './upstoxDecoder.ts';
import {
  buildInstrumentMappings,
  buildSubscriptionManifest,
  filterEligibleBseEquities,
  filterEligibleNseEquities,
} from './upstoxInstrumentMaster.ts';
import {
  overlayLiveQuoteOnEquity,
  registerLiveQuoteProvider,
} from './liveQuoteOverlay.ts';
import { evaluateQuoteFreshness } from './marketSession.ts';
import { MarketDataProviderRegistry, YahooPublicDelayedAdapter } from './providerRegistry.ts';
import { UpstoxPrivateStore } from './upstoxStore.ts';
import { UpstoxFeedEngine } from './upstoxFeedEngine.ts';
import { isMarketDataAdminUser, parseMarketDataAdminEmails } from '../../middleware/marketDataAdmin.ts';
import privateMarketDataRoutes from '../../routes/privateMarketDataRoutes.ts';

function makeStock(overrides: Partial<IndianEquitySummary> & { isin: string; name: string; primarySymbol: string }): IndianEquitySummary {
  return {
    nseSymbol: overrides.primarySymbol,
    nseSeries: 'EQ',
    exchanges: 'NSE',
    marketSegment: 'Mainboard',
    securityType: 'Ordinary Equity',
    listingStatus: 'Active',
    yahooTicker: `${overrides.primarySymbol}.NS`,
    macroSector: 'Financials',
    sector: 'Banks',
    industry: 'Banking',
    basicIndustry: 'Private Bank',
    industrySlug: 'banking',
    marketCapCategory: 'Large Cap',
    price: 1000,
    changeAbs: 10,
    changePercent: 1,
    previousClose: 990,
    marketCapCr: 100000,
    pe: 18,
    pb: 2.5,
    roe: 15,
    roce: 15,
    debtToEquity: 0.5,
    dividendYield: 1,
    revenueGrowth: 10,
    profitGrowth: 10,
    week52High: 1200,
    week52Low: 800,
    volume: 1000000,
    quoteStatus: 'delayed',
    quoteUpdatedAt: new Date().toISOString(),
    ...overrides,
  };
}

async function encodeMockFeedResponse(payload: Record<string, unknown>): Promise<Buffer> {
  const FeedResponse = await getFeedResponseType();
  const err = FeedResponse.verify(payload);
  assert.equal(err, null, `invalid mock protobuf payload: ${err}`);
  return Buffer.from(FeedResponse.encode(FeedResponse.create(payload)).finish());
}

// 1 & 2. Token configuration & missing-token handling
test('1-2. Analytics Token configuration status and missing-token handling', async () => {
  const missing = getAnalyticsTokenStatus({});
  assert.equal(missing.configured, false);
  assert.match(missing.message, /UPSTOX_ANALYTICS_TOKEN/);

  const present = getAnalyticsTokenStatus({ UPSTOX_ANALYTICS_TOKEN: 'secret-test-token-123456' });
  assert.equal(present.configured, true);
  assert.equal(present.message.includes('secret-test-token-123456'), false);

  await assert.rejects(
    () => authorizeUpstoxMarketDataV3({ env: {} }),
    (err: Error & { code?: string }) => err.code === 'TOKEN_MISSING'
  );

  const redacted = redactSecret(
    'Failed Bearer secret-test-token-123456 uri=wss://x.upstox.com?code=abc999&requestId=req1',
    'secret-test-token-123456'
  );
  assert.equal(redacted.includes('secret-test-token-123456'), false);
  assert.equal(redacted.includes('abc999'), false);
  assert.equal(redacted.includes('req1'), false);
});

// 3. Authorization failure never leaks token
test('3. Authorization failure returns AUTH_FAILED without leaking token', async () => {
  const fakeToken = 'upstox-super-secret-token-xyz';
  await assert.rejects(
    () =>
      authorizeUpstoxMarketDataV3({
        env: { UPSTOX_ANALYTICS_TOKEN: fakeToken },
        fetchImpl: (async () =>
          new Response(JSON.stringify({ status: 'error', message: `bad ${fakeToken}` }), {
            status: 401,
          })) as typeof fetch,
      }),
    (err: Error & { code?: string }) =>
      err.code === 'AUTH_FAILED' && !err.message.includes(fakeToken)
  );
});

// 4 & 5. WebSocket authorization & redirect host validation
test('4-5. WebSocket authorization parses redirect URI and rejects disallowed hosts', async () => {
  const res = await authorizeUpstoxMarketDataV3({
    env: { UPSTOX_ANALYTICS_TOKEN: 'mock-valid-token' },
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          status: 'success',
          data: {
            authorized_redirect_uri:
              'wss://wsfeeder-api.upstox.com/market-data-feeder/v3/upstox-developer-api/feeds?requestId=r1&code=c1',
          },
        }),
        { status: 200 }
      )) as typeof fetch,
  });
  assert.equal(res.authorizedHost, 'wsfeeder-api.upstox.com');

  // Disallow non-Upstox redirect host
  assert.throws(() => validateAuthorizedWebSocketUrl('wss://evil.example.com/feed'));
  assert.throws(() => validateAuthorizedWebSocketUrl('ws://wsfeeder-api.upstox.com/feed'));
});

// 6, 7, 8, 9, 10. Official Protobuf decoding, market_info, snapshot, live_feed, optional DoubleValue fields
test('6-10. Protobuf decoding handles market_info, snapshot, live_feed, precision, and optional fields', async () => {
  // Market status message
  const infoBuf = await encodeMockFeedResponse({
    type: 2, // market_info
    currentTs: 1767080000000,
    marketInfo: {
      segmentStatus: { NSE_EQ: 2 }, // NORMAL_OPEN
      casMarketStatus: { NSE_EQ: { status: 'OPEN', updatedTime: 1767080000000 } },
    },
  });
  const info = await decodeUpstoxFeedResponse(infoBuf);
  assert.equal(info.type, 'market_info');
  assert.equal(info.marketInfo?.segmentStatus.NSE_EQ, 'NORMAL_OPEN');
  assert.equal(info.marketInfo?.casMarketStatus.NSE_EQ.status, 'OPEN');

  // Initial snapshot with absent iep/ctsVwap -> MUST be null (never 0)
  const snapBuf = await encodeMockFeedResponse({
    type: 0, // initial_feed
    currentTs: 1767080001000,
    feeds: {
      'NSE_EQ|INE002A01018': {
        requestMode: 0,
        ltpc: {
          ltp: 1295.3525, // Preserve unrounded precision
          ltt: 1767080000900,
          ltq: 42,
          cp: 1280.15,
        },
      },
    },
  });
  const snap = await decodeUpstoxFeedResponse(snapBuf);
  assert.equal(snap.type, 'initial_feed');
  assert.equal(snap.ltpcEntries.length, 1);
  assert.equal(snap.ltpcEntries[0].ltp, 1295.3525);
  assert.equal(snap.ltpcEntries[0].cp, 1280.15);
  assert.equal(snap.ltpcEntries[0].ltq, 42);
  assert.equal(snap.ltpcEntries[0].iep, null);
  assert.equal(snap.ltpcEntries[0].ctsVwap, null);

  // Live feed WITH google.protobuf.DoubleValue iep and ctsVwap populated
  const liveBuf = await encodeMockFeedResponse({
    type: 1, // live_feed
    currentTs: 1767080002000,
    feeds: {
      'NSE_EQ|INE002A01018': {
        requestMode: 0,
        ltpc: {
          ltp: 1296.75,
          ltt: 1767080001900,
          ltq: 100,
          cp: 1280.15,
          iep: { value: 1296.5 },
          ctsVwap: { value: 1294.1234 },
        },
      },
    },
  });
  const live = await decodeUpstoxFeedResponse(liveBuf);
  assert.equal(live.type, 'live_feed');
  assert.equal(live.ltpcEntries[0].iep, 1296.5);
  assert.equal(live.ltpcEntries[0].ctsVwap, 1294.1234);
});

// 11, 12, 13. Instrument filtering, ISIN mapping, ambiguous symbol rejection, suspended exclusion
test('11-13. Instrument mapping prioritizes ISIN, rejects ambiguity, excludes suspended & non-EQ', () => {
  const raw: UpstoxInstrumentRaw[] = [
    { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INE002A01018', trading_symbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES LTD', isin: 'INE002A01018' },
    { exchange: 'NSE', segment: 'NSE_FO', instrument_type: 'FUT', instrument_key: 'NSE_FO|12345', trading_symbol: 'RELIANCE FUT', name: 'RELIANCE FUT', isin: 'INE002A01018' },
    { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INF204K01XX1', trading_symbol: 'NIFTYBEES', name: 'NIPPON ETF NIFTY BEES', isin: 'INF204K01XX1' },
    { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INE999A01011', trading_symbol: 'DUPCO', name: 'DUP ONE LTD', isin: 'INE999A01011' },
    { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INE999A01012', trading_symbol: 'DUPCO', name: 'DUP TWO LTD', isin: 'INE999A01012' },
    { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INE888A01018', trading_symbol: 'SUSPCO', name: 'SUSPENDED LTD', isin: 'INE888A01018' },
  ];

  const { eligible } = filterEligibleNseEquities(raw);
  assert.equal(eligible.length, 4); // F&O and ETF excluded

  const stocks: IndianEquitySummary[] = [
    makeStock({ isin: 'INE002A01018', primarySymbol: 'RELIANCE', name: 'Reliance Industries Ltd' }),
    makeStock({ isin: 'INE777A01019', primarySymbol: 'DUPCO', name: 'Ambiguous Co' }),
    makeStock({ isin: 'INE888A01018', primarySymbol: 'SUSPCO', name: 'Suspended Co', listingStatus: 'Suspended' }),
  ];

  const { mappings, audit } = buildInstrumentMappings({
    northmanStocks: stocks,
    rawUpstoxInstruments: raw,
  });

  const rel = mappings.find((m) => m.isin === 'INE002A01018');
  assert.equal(rel?.mappingConfidence, 'exact_isin');
  assert.equal(rel?.instrumentKey, 'NSE_EQ|INE002A01018');

  const dup = mappings.find((m) => m.isin === 'INE777A01019');
  assert.equal(dup?.mappingConfidence, 'manual_review');
  assert.equal(dup?.instrumentKey, '');

  const susp = mappings.find((m) => m.isin === 'INE888A01018');
  assert.equal(susp?.instrumentStatus, 'suspended');
  assert.equal(audit.suspendedCount, 1);
});

// 14 & 15. 5,000-subscription cap, deduplication & deterministic priority tiers
test('14-15. Manifest enforces <=5000 limit, deduplicates, and prioritizes Nifty tiers', () => {
  const mappings = Array.from({ length: 5200 }, (_, i) => ({
    northmanStockId: `INE${String(i).padStart(9, '0')}`,
    isin: `INE${String(i).padStart(9, '0')}`,
    tradingSymbol: i === 5199 ? 'TCS' : `STK${String(i).padStart(4, '0')}`,
    companyName: `Company ${i}`,
    instrumentKey: `NSE_EQ|INE${String(i).padStart(9, '0')}`,
    exchange: 'NSE',
    segment: 'NSE_EQ',
    instrumentStatus: 'active' as const,
    mappingConfidence: 'exact_isin' as const,
    lastVerifiedAt: new Date().toISOString(),
    avgDailyTradedValue: i < 5199 ? i * 100 : null,
  }));

  // Inject duplicate instrumentKey
  mappings.push({ ...mappings[10] });

  const { entries, report } = buildSubscriptionManifest({
    mappings,
    indexTiers: {
      nifty50: new Set(['TCS']),
      niftyNext50: new Set(),
      nifty100: new Set(),
      nifty200: new Set(),
      nifty500: new Set(),
    },
    totalNorthManStocks: 5548,
    audit: {
      generatedAt: new Date().toISOString(),
      sourceUrl: 'test',
      totalRawInstruments: 5201,
      eligibleEquityInstruments: 5200,
      excludedNonEquityInstruments: 0,
      mappedByExactIsin: 5200,
      mappedByVerifiedSymbol: 0,
      mappedByNameFallback: 0,
      manualReviewCount: 0,
      unmappedCount: 0,
      suspendedCount: 0,
      duplicateCount: 0,
      diffs: { newCount: 0, renamedCount: 0, suspendedCount: 0, removedCount: 0, sample: [] },
      manualReviewSample: [],
    },
  });

  assert.equal(entries.length, UPSTOX_MAX_LTPC_SUBSCRIPTIONS);
  assert.equal(entries[0].tradingSymbol, 'TCS');
  assert.equal(entries[0].tier, 'NIFTY_50');
  assert.equal(report.duplicateInstruments >= 1, true);
  assert.equal(report.remainingInstruments, 548);

  // Encoder rejects >5000 keys
  assert.throws(() =>
    encodeUpstoxSubscriptionMessage(
      Array.from({ length: 5001 }, (_, i) => `NSE_EQ|K${i}`)
    )
  );
  // Encoder deduplicates cleanly
  const subBuf = encodeUpstoxSubscriptionMessage(['NSE_EQ|A', 'NSE_EQ|A', 'NSE_EQ|B']);
  const parsed = JSON.parse(subBuf.toString('utf8'));
  assert.deepEqual(parsed.data.instrumentKeys, ['NSE_EQ|A', 'NSE_EQ|B']);
  assert.equal(parsed.data.mode, 'ltpc');
});

// 16. WebSocket V3 connection, HTTP redirect follow, reconnect & resubscription restore
test('16. WebSocket V3 client connects via redirect, receives snapshot/live, and restores subscription on reconnect', async () => {
  const store = new UpstoxPrivateStore(':memory:');
  store.saveManifest(
    [
      {
        northmanStockId: 'INE002A01018',
        instrumentKey: 'NSE_EQ|INE002A01018',
        isin: 'INE002A01018',
        tradingSymbol: 'RELIANCE',
        companyName: 'Reliance Industries Ltd',
        exchange: 'NSE',
        segment: 'NSE_EQ',
        tier: 'NIFTY_50',
        tierRank: 1,
        liquidityValue: 1e9,
        selectionReason: 'Nifty 50',
        mappingConfidence: 'exact_isin',
      },
    ],
    {
      manifestVersion: 'test-v1',
      generatedAt: new Date().toISOString(),
      feedMode: 'ltpc',
      maxAllowedSubscriptions: 5000,
      totalNorthManStocks: 1,
      eligibleUpstoxInstruments: 1,
      mappedInstruments: 1,
      selectedSubscriptions: 1,
      remainingInstruments: 0,
      mappingFailures: 0,
      suspendedInstruments: 0,
      duplicateInstruments: 0,
      manualReviewInstruments: 0,
      tierCounts: {
        NIFTY_50: 1,
        NIFTY_NEXT_50: 0,
        NIFTY_100: 0,
        NIFTY_200: 0,
        NIFTY_500: 0,
        LIQUIDITY_RANKED: 0,
        UNIVERSE_FALLBACK: 0,
      },
      fallbackSelectionCount: 0,
      fallbackDisclosure: 'test',
      sourceUrl: 'test',
    },
    {
      generatedAt: new Date().toISOString(),
      sourceUrl: 'test',
      totalRawInstruments: 1,
      eligibleEquityInstruments: 1,
      excludedNonEquityInstruments: 0,
      mappedByExactIsin: 1,
      mappedByVerifiedSymbol: 0,
      mappedByNameFallback: 0,
      manualReviewCount: 0,
      unmappedCount: 0,
      suspendedCount: 0,
      duplicateCount: 0,
      diffs: { newCount: 0, renamedCount: 0, suspendedCount: 0, removedCount: 0, sample: [] },
      manualReviewSample: [],
    }
  );

  const server = http.createServer((req, res) => {
    if (req.url === '/redirect-feed') {
      res.writeHead(302, { Location: '/feed' });
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    if (req.url === '/redirect-feed') {
      socket.write('HTTP/1.1 302 Found\r\nLocation: /feed\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (req.url === '/feed') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
      return;
    }
    socket.destroy();
  });
  const receivedSubs: string[][] = [];

  wss.on('connection', async (ws) => {
    ws.on('message', async (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      if (msg.method === 'sub') {
        receivedSubs.push(msg.data.instrumentKeys);
        const now = Date.now();
        const snap = await encodeMockFeedResponse({
          type: 0,
          currentTs: now,
          feeds: {
            'NSE_EQ|INE002A01018': {
              requestMode: 0,
              ltpc: { ltp: 1300.5, ltt: now, ltq: 10, cp: 1290.0 },
            },
          },
        });
        ws.send(snap);
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const wsUrl = `ws://127.0.0.1:${addr.port}/redirect-feed`;

  const engine = new UpstoxFeedEngine({
    store,
    env: { UPSTOX_ANALYTICS_TOKEN: 'mock-token-for-ws' },
    allowInsecureLocalTest: true,
    baseBackoffMs: 50,
    maxBackoffMs: 100,
    authorizeFn: async () => ({
      authorizedRedirectUri: wsUrl,
      authorizedHost: '127.0.0.1',
      obtainedAt: new Date().toISOString(),
    }),
  });

  try {
    const res = await engine.connect();
    assert.equal(res.ok, true);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(receivedSubs.length, 1);
    assert.deepEqual(receivedSubs[0], ['NSE_EQ|INE002A01018']);
    assert.equal(engine.getDiagnosticsSnapshot().metrics.cacheSize, 1);

    // Trigger reconnect & verify resubscription restored
    await engine.reconnect();
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(receivedSubs.length, 2);
  } finally {
    await engine.shutdown();
    for (const client of wss.clients) client.terminate();
    wss.close();
    server.closeAllConnections?.();
    server.close();
    store.close();
  }
});

// 17, 18, 19. Stale quote detection, invalid quote rejection, bounded memory cache
test('17-19. Stale quote detection, invalid quote rejection, and bounded memory', async () => {
  const now = Date.UTC(2026, 11, 30, 6, 0, 0);
  assert.equal(
    evaluateQuoteFreshness({ sourceTimestampMs: now - 5_000, isMarketOpen: true, hasPrice: true, nowMs: now }),
    'LIVE'
  );
  assert.equal(
    evaluateQuoteFreshness({ sourceTimestampMs: now - 120_000, isMarketOpen: true, hasPrice: true, nowMs: now }),
    'STALE'
  );
  assert.equal(
    evaluateQuoteFreshness({ sourceTimestampMs: now - 5_000, isMarketOpen: false, hasPrice: true, nowMs: now }),
    'MARKET CLOSED'
  );
  assert.equal(
    evaluateQuoteFreshness({ sourceTimestampMs: null, isMarketOpen: true, hasPrice: false, nowMs: now }),
    'UNAVAILABLE'
  );

  // Invalid negative price rejected by decoder
  const badBuf = await encodeMockFeedResponse({
    type: 1,
    currentTs: now,
    feeds: {
      'NSE_EQ|INE002A01018': {
        requestMode: 0,
        ltpc: { ltp: -10, ltt: now, ltq: 5, cp: 100 },
      },
    },
  });
  const decodedBad = await decodeUpstoxFeedResponse(badBuf);
  assert.equal(decodedBad.ltpcEntries.length, 0);
  assert.equal(decodedBad.rejectedEntries, 1);

  // Bounded diagnostic ring buffer stays <= 100 even under >150 malformed frames
  const store = new UpstoxPrivateStore(':memory:');
  const engine = new UpstoxFeedEngine({ store, env: {} });
  const junk = Buffer.from([0xff, 0xff, 0xff, 0x01]);
  for (let i = 0; i < 120; i += 1) {
    await engine.processBinaryMessage(junk);
  }
  const snap = engine.getDiagnosticsSnapshot();
  assert.equal(snap.metrics.invalidMessages, 120);
  assert.ok(snap.recentEvents.length <= 30);
  store.close();
});

// 20. Process-level leader lock prevents duplicate competing connections
test('20. SQLite leader lock prevents competing duplicate connections', () => {
  const store = new UpstoxPrivateStore(':memory:');
  assert.equal(store.tryAcquireLeaderLock('instance-a', undefined, 30_000, 1000), true);
  assert.equal(store.tryAcquireLeaderLock('instance-b', undefined, 30_000, 5000), false);
  // Same owner can renew
  assert.equal(store.renewLeaderLock('instance-a', undefined, 30_000, 10000), true);
  // After release, instance-b can acquire
  store.releaseLeaderLock('instance-a');
  assert.equal(store.tryAcquireLeaderLock('instance-b', undefined, 30_000, 11000), true);
  store.close();
});

// 21, 22, 23. Private route auth, public/private data isolation, existing public provider regression
test('21-23. Private admin route rejects unauthenticated callers, enforces isolation, and preserves public adapter', async () => {
  const admins = parseMarketDataAdminEmails('admin@example.com');
  assert.equal(admins.has('admin@example.com'), true);
  assert.equal(
    isMarketDataAdminUser({
      uid: 'u1',
      email: 'visitor@example.com',
      displayName: 'Visitor',
      photoURL: null,
      emailVerified: true,
    }),
    false
  );

  // Express route allows public GET reads while protecting POST mutations with 401
  const app = express();
  app.use('/api/market-data', privateMarketDataRoutes);
  const srv = http.createServer(app);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = (srv.address() as { port: number }).port;
  try {
    const readRes = await fetch(`http://127.0.0.1:${port}/api/market-data/status`);
    assert.equal(readRes.status, 200);
    for (const path of ['/connect', '/disconnect', '/manifest/refresh']) {
      const mutRes = await fetch(`http://127.0.0.1:${port}/api/market-data${path}`, {
        method: 'POST',
      });
      assert.equal(mutRes.status, 401);
    }
  } finally {
    srv.close();
  }

  // Public/private isolation in MarketDataProviderRegistry
  const registry = new MarketDataProviderRegistry();
  const yahoo = new YahooPublicDelayedAdapter();
  registry.register(yahoo);
  assert.equal(registry.getPublicAdapters().length, 1);
  assert.equal(registry.getPublicAdapters()[0].providerId, 'public-yahoo-india');

  // Assert private Upstox quote cannot pass through public guard
  assert.throws(() =>
    registry.assertPublicQuote({
      instrumentKey: 'NSE_EQ|INE002A01018',
      northmanStockId: 'INE002A01018',
      symbol: 'RELIANCE',
      companyName: 'Reliance',
      isin: 'INE002A01018',
      exchange: 'NSE',
      segment: 'NSE_EQ',
      ltp: 1300,
      lastTradedTimeMs: Date.now(),
      lastTradedQuantity: 10,
      previousClose: 1290,
      iep: null,
      ctsVwap: null,
      changeAbs: 10,
      changePercent: 0.77,
      feedTimestamp: new Date().toISOString(),
      receiptTimestamp: new Date().toISOString(),
      sessionId: 's1',
      source: 'upstox-v3-ltpc',
      visibility: 'private',
      freshness: 'LIVE',
    })
  );

  // Public Yahoo adapter still normalizes existing stock records cleanly
  const normalized = yahoo.normalizeQuote({
    isin: 'INE002A01018',
    primarySymbol: 'RELIANCE',
    name: 'Reliance Industries Ltd',
    exchanges: 'NSE',
    marketSegment: 'Mainboard',
    price: 1295.5,
    previousClose: 1285,
    quoteUpdatedAt: new Date().toISOString(),
  });
  assert.ok(normalized);
  assert.equal(normalized.visibility, 'public');
  assert.equal(registry.assertPublicQuote(normalized).symbol, 'RELIANCE');
});

// 24. BSE_EQ mapping expansion & cycle-free liveQuoteOverlay public bridge
test('24. Maps eligible BSE_EQ equities alongside NSE_EQ (excluding debt) and overlays live Upstox quotes', () => {
  const nseRaw: UpstoxInstrumentRaw[] = [
    { exchange: 'NSE', segment: 'NSE_EQ', instrument_type: 'EQ', instrument_key: 'NSE_EQ|INE002A01018', trading_symbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES LTD', isin: 'INE002A01018' },
  ];
  const bseRaw: UpstoxInstrumentRaw[] = [
    { exchange: 'BSE', segment: 'BSE_EQ', instrument_type: 'A', instrument_key: 'BSE_EQ|INE002A01018', trading_symbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES LTD', isin: 'INE002A01018' },
    { exchange: 'BSE', segment: 'BSE_EQ', instrument_type: 'B', instrument_key: 'BSE_EQ|INE376L01013', trading_symbol: 'RAJKSYN', name: 'RAJKAMAL SYNTHETICS LTD', isin: 'INE376L01013' },
    { exchange: 'BSE', segment: 'BSE_EQ', instrument_type: 'F', instrument_key: 'BSE_EQ|INE053F08270', trading_symbol: '775IRFC33', name: 'IRFC BOND', isin: 'INE053F08270' },
  ];

  const bseEligible = filterEligibleBseEquities(bseRaw);
  assert.equal(bseEligible.eligible.length, 2); // Bond group 'F' excluded

  const stocks: IndianEquitySummary[] = [
    makeStock({ isin: 'INE002A01018', primarySymbol: 'RELIANCE', nseSymbol: 'RELIANCE', bseSymbol: 'RELIANCE', exchanges: 'Both', name: 'Reliance Industries Ltd' }),
    makeStock({ isin: 'INE376L01013', primarySymbol: 'RAJKSYN', nseSymbol: undefined, bseSymbol: 'RAJKSYN', exchanges: 'BSE', name: 'Rajkamal Synthetics Ltd' }),
  ];

  const { mappings } = buildInstrumentMappings({
    northmanStocks: stocks,
    rawUpstoxInstruments: nseRaw,
    rawUpstoxBseInstruments: bseRaw,
  });

  const rel = mappings.find((m) => m.isin === 'INE002A01018');
  assert.equal(rel?.instrumentKey, 'NSE_EQ|INE002A01018'); // NSE preferred for dual-listed
  const raj = mappings.find((m) => m.isin === 'INE376L01013');
  assert.equal(raj?.instrumentKey, 'BSE_EQ|INE376L01013'); // BSE-only mapped cleanly

  const nowMs = Date.now();
  registerLiveQuoteProvider({
    getQuoteForStock: ({ isin }) =>
      isin === 'INE002A01018'
        ? {
            instrumentKey: 'NSE_EQ|INE002A01018',
            northmanStockId: 'INE002A01018',
            symbol: 'RELIANCE',
            companyName: 'Reliance Industries Ltd',
            isin: 'INE002A01018',
            exchange: 'NSE',
            segment: 'NSE_EQ',
            ltp: 1355.25,
            lastTradedTimeMs: nowMs,
            lastTradedQuantity: 25,
            previousClose: 1340.0,
            iep: null,
            ctsVwap: null,
            changeAbs: 15.25,
            changePercent: 1.138,
            feedTimestamp: new Date(nowMs).toISOString(),
            receiptTimestamp: new Date(nowMs).toISOString(),
            sessionId: 'test',
            source: 'upstox-v3-ltpc',
            visibility: 'private',
            freshness: 'LIVE',
          }
        : null,
    getFeedSummary: () => ({
      connectionState: 'CONNECTED',
      cacheSize: 1,
      hasFreshLiveTicks: true,
      marketOpenIST: true,
      latestTimestamp: new Date(nowMs).toISOString(),
    }),
  });

  const overlaid = overlayLiveQuoteOnEquity(stocks[0]);
  assert.equal(overlaid.price, 1355.25);
  assert.equal(overlaid.previousClose, 1340.0);
  assert.equal(overlaid.changeAbs, 15.25);
  assert.equal(overlaid.quoteStatus, 'live');
  assert.equal(stocks[0].price, 1000); // Original record not mutated
});
