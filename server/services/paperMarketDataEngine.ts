import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import WebSocket, { WebSocketServer } from 'ws';
import type {
  ChartTimeframe,
  FeedFreshness,
  OhlcvBar,
  PaperQuoteSnapshot,
} from '../../src/types/paper.ts';
import { getUsMarketSessionInfo, resampleToFourHourBars } from '../../src/utils/technicalIndicators.ts';
import { verifyFirebaseIdToken } from '../middleware/firebaseAuth.ts';
import { isAllowedWebSocketOrigin } from '../utils/originPolicy.ts';
import { fetchYahooBatchQuotes, fetchYahooChart } from './yahooSession.ts';
import { usSecurityMaster } from './usSecurityMaster.ts';

interface AlpacaLatestQuote {
  bp?: number;
  bs?: number;
  ap?: number;
  as?: number;
  t?: string;
}

interface AlpacaLatestTrade {
  p?: number;
  s?: number;
  t?: string;
}

/**
 * Strictly FREE-TIER Market Data Engine combining:
 * 1. Alpaca Basic ($0) real-time IEX WebSocket + REST (when ALPACA_API_KEY & ALPACA_API_SECRET exist)
 * 2. Massive Stocks Basic ($0) EOD & historical aggregates (when MASSIVE_API_KEY exists, <=5 req/min)
 * 3. Free public delayed Yahoo Finance quote/chart fallback (explicitly labeled DELAYED / MARKET CLOSED)
 */
class PaperMarketDataEngine {
  private quoteCache = new Map<string, PaperQuoteSnapshot>();
  private chartCache = new Map<string, { fetchedAt: number; bars: OhlcvBar[]; source: string }>();
  private alpacaWs: WebSocket | null = null;
  private alpacaAuthed = false;
  private alpacaSubscribed = new Set<string>();
  private alpacaReconnectTimer: NodeJS.Timeout | null = null;
  private massiveRequestTimestamps: number[] = [];

  private clientSockets = new Map<WebSocket, Set<string>>();
  private clientOwners = new Map<WebSocket, string>();
  private wss: WebSocketServer | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private onQuoteListeners: Array<(quotes: PaperQuoteSnapshot[]) => void> = [];

  get hasAlpacaCredentials(): boolean {
    return Boolean(
      (process.env.ALPACA_API_KEY || process.env.APCA_API_KEY_ID) &&
        (process.env.ALPACA_API_SECRET || process.env.APCA_API_SECRET_KEY)
    );
  }

  get hasMassiveCredentials(): boolean {
    return Boolean(process.env.MASSIVE_API_KEY);
  }

  getProviderStatus() {
    return {
      alpacaConfigured: this.hasAlpacaCredentials,
      alpacaFeed: (this.hasAlpacaCredentials ? 'IEX-ONLY' : 'NOT_CONFIGURED') as 'IEX-ONLY' | 'NOT_CONFIGURED',
      massiveConfigured: this.hasMassiveCredentials,
      massiveFeed: (this.hasMassiveCredentials ? 'MASSIVE-BASIC-EOD' : 'NOT_CONFIGURED') as
        | 'MASSIVE-BASIC-EOD'
        | 'NOT_CONFIGURED',
      secEdgarStatus: 'ACTIVE' as const,
      publicDelayedStatus: 'ACTIVE' as const,
      budgetMode: 'STRICT_ZERO_PAID' as const,
    };
  }

  onQuotesUpdated(cb: (quotes: PaperQuoteSnapshot[]) => void) {
    this.onQuoteListeners.push(cb);
  }

  private emitQuotes(quotes: PaperQuoteSnapshot[]) {
    if (quotes.length === 0) return;
    for (const cb of this.onQuoteListeners) {
      try {
        cb(quotes);
      } catch {
        // Non-fatal listener guard
      }
    }
    if (!this.wss) return;
    for (const [client, subs] of this.clientSockets.entries()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const relevant = quotes.filter((q) => subs.has(q.ticker));
      if (relevant.length > 0) {
        client.send(JSON.stringify({ type: 'quotes', quotes: relevant }));
      }
    }
  }

  broadcastAccountSync(accountId: string, ownerUid?: string | null) {
    if (!this.wss) return;
    const msg = JSON.stringify({ type: 'account:sync', accountId });
    for (const client of this.clientSockets.keys()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (ownerUid && this.clientOwners.get(client) !== ownerUid) continue;
      client.send(msg);
    }
  }

  attachWebSocketServer(httpServer: {
    on: (
      event: 'upgrade',
      listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
    ) => void;
  }) {
    if (this.wss) return;
    this.wss = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (req, socket, head) => {
      const rawUrl = req.url ?? '';
      let parsed: URL;
      try {
        parsed = new URL(rawUrl, 'http://localhost');
      } catch {
        return;
      }
      if (parsed.pathname !== '/ws/paper') return;

      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const hostHeader =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : undefined) || req.headers.host;

      if (!isAllowedWebSocketOrigin(origin, hostHeader)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      void (async () => {
        try {
          const token = parsed.searchParams.get('token');
          const verified = token ? await verifyFirebaseIdToken(token) : null;
          if (!verified) {
            socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
          }
          this.wss!.handleUpgrade(req, socket, head, (ws) => {
            this.clientOwners.set(ws, verified.uid);
            this.wss!.emit('connection', ws, req);
          });
        } catch {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
        }
      })();
    });

    this.wss.on('connection', (ws) => {
      const subs = new Set<string>(['AAPL', 'MSFT', 'NVDA', 'SPY', 'QQQ']);
      this.clientSockets.set(ws, subs);
      this.syncAlpacaSubscriptions();

      // Send initial cached quotes immediately
      const initial = Array.from(subs)
        .map((t) => this.quoteCache.get(t))
        .filter((q): q is PaperQuoteSnapshot => Boolean(q));
      if (initial.length > 0) {
        ws.send(JSON.stringify({ type: 'quotes', quotes: initial }));
      }

      ws.on('message', async (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string; tickers?: string[] };
          if (msg.type === 'subscribe' && Array.isArray(msg.tickers)) {
            const clean = msg.tickers
              .map((t) => String(t).trim().toUpperCase())
              .filter(Boolean)
              .slice(0, 30);
            this.clientSockets.set(ws, new Set(clean));
            this.syncAlpacaSubscriptions();
            const fresh = await this.getQuotes(clean);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'quotes', quotes: fresh }));
            }
          } else if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        } catch {
          // Ignore malformed client message
        }
      });

      ws.on('close', () => {
        this.clientSockets.delete(ws);
        this.clientOwners.delete(ws);
        this.syncAlpacaSubscriptions();
      });
    });

    // Periodically broadcast refreshed quotes & check stale-data watchdog every 15s for active subscribed tickers
    this.heartbeatInterval = setInterval(() => {
      const allSubs = new Set<string>();
      for (const s of this.clientSockets.values()) {
        for (const t of s) allSubs.add(t);
      }
      if (allSubs.size > 0) {
        void this.getQuotes(Array.from(allSubs).slice(0, 25), true);
      }
      if (this.hasAlpacaCredentials && !this.alpacaWs) {
        this.connectAlpacaIexStream();
      }
    }, 15_000);

    if (this.hasAlpacaCredentials) {
      this.connectAlpacaIexStream();
    }
  }

  private getAlpacaHeaders(): Record<string, string> | null {
    const key = process.env.ALPACA_API_KEY || process.env.APCA_API_KEY_ID;
    const secret = process.env.ALPACA_API_SECRET || process.env.APCA_API_SECRET_KEY;
    if (!key || !secret) return null;
    return {
      'APCA-API-KEY-ID': key,
      'APCA-API-SECRET-KEY': secret,
    };
  }

  private connectAlpacaIexStream() {
    const creds = this.getAlpacaHeaders();
    if (!creds || this.alpacaWs) return;

    try {
      // Strictly Free Basic IEX WebSocket endpoint ONLY (never paid SIP)
      const ws = new WebSocket('wss://stream.data.alpaca.markets/v2/iex');
      this.alpacaWs = ws;

      ws.on('open', () => {
        ws.send(
          JSON.stringify({
            action: 'auth',
            key: creds['APCA-API-KEY-ID'],
            secret: creds['APCA-API-SECRET-KEY'],
          })
        );
      });

      ws.on('message', (data) => {
        try {
          const events = JSON.parse(data.toString()) as Array<Record<string, unknown>>;
          if (!Array.isArray(events)) return;
          const updated: PaperQuoteSnapshot[] = [];

          for (const ev of events) {
            if (ev.T === 'success' && ev.msg === 'authenticated') {
              this.alpacaAuthed = true;
              this.syncAlpacaSubscriptions();
              continue;
            }
            if (ev.T === 'error') {
              continue;
            }
            const ticker = typeof ev.S === 'string' ? ev.S.toUpperCase() : '';
            if (!ticker) continue;
            const prev = this.quoteCache.get(ticker);
            const nowIso = new Date().toISOString();
            const session = getUsMarketSessionInfo();

            if (ev.T === 't' && typeof ev.p === 'number') {
              const price = Number(ev.p.toFixed(4));
              const prevClose = prev?.prevClose ?? price;
              const changeAbs = Number((price - prevClose).toFixed(4));
              const changePercent = prevClose > 0 ? Number(((changeAbs / prevClose) * 100).toFixed(2)) : 0;
              const next: PaperQuoteSnapshot = {
                ticker,
                price,
                prevClose,
                open: prev?.open ?? null,
                high: prev?.high ? Math.max(prev.high, price) : price,
                low: prev?.low ? Math.min(prev.low, price) : price,
                changeAbs,
                changePercent,
                bid: prev?.bid ?? null,
                ask: prev?.ask ?? null,
                bidSize: prev?.bidSize ?? null,
                askSize: prev?.askSize ?? null,
                spread: prev?.spread ?? null,
                spreadBps: prev?.spreadBps ?? null,
                volume: prev?.volume ?? null,
                avgVolume: prev?.avgVolume ?? null,
                week52High: prev?.week52High ?? null,
                week52Low: prev?.week52Low ?? null,
                marketCap: prev?.marketCap ?? null,
                providerTimestamp: typeof ev.t === 'string' ? ev.t : nowIso,
                exchangeTimestamp: typeof ev.t === 'string' ? ev.t : nowIso,
                receiptTimestamp: nowIso,
                dataSource: 'Alpaca Basic (IEX)',
                feedType: 'IEX-ONLY',
                freshness: session.isOpenRegular || session.isExtendedHours ? 'LIVE' : 'MARKET CLOSED',
                nbboIsSimulated: false,
                disclaimer: 'IEX-ONLY real-time venue feed via Alpaca Basic (free tier). Does not represent consolidated US SIP NBBO.',
                providerDisagreementNote: prev?.providerDisagreementNote ?? null,
              };
              this.quoteCache.set(ticker, next);
              updated.push(next);
            } else if (ev.T === 'q' && typeof ev.bp === 'number' && typeof ev.ap === 'number') {
              const bid = Number(ev.bp.toFixed(4));
              const ask = Number(ev.ap.toFixed(4));
              const mid = Number(((bid + ask) / 2).toFixed(4));
              const spread = Number(Math.max(0, ask - bid).toFixed(4));
              const spreadBps = mid > 0 ? Number(((spread / mid) * 10000).toFixed(2)) : 0;
              const next: PaperQuoteSnapshot = {
                ...(prev ?? {
                  ticker,
                  price: mid,
                  prevClose: mid,
                  open: null,
                  high: null,
                  low: null,
                  changeAbs: 0,
                  changePercent: 0,
                  volume: null,
                  avgVolume: null,
                  week52High: null,
                  week52Low: null,
                  marketCap: null,
                  providerDisagreementNote: null,
                }),
                bid,
                ask,
                bidSize: typeof ev.bs === 'number' ? ev.bs : 100,
                askSize: typeof ev.as === 'number' ? ev.as : 100,
                spread,
                spreadBps,
                providerTimestamp: typeof ev.t === 'string' ? ev.t : nowIso,
                exchangeTimestamp: typeof ev.t === 'string' ? ev.t : nowIso,
                receiptTimestamp: nowIso,
                dataSource: 'Alpaca Basic (IEX)',
                feedType: 'IEX-ONLY',
                freshness: session.isOpenRegular || session.isExtendedHours ? 'LIVE' : 'MARKET CLOSED',
                nbboIsSimulated: false,
                disclaimer: 'IEX-ONLY venue quote via Alpaca Basic (free tier). Does not represent consolidated US SIP NBBO.',
              };
              this.quoteCache.set(ticker, next);
              updated.push(next);
            }
          }

          if (updated.length > 0) {
            this.emitQuotes(updated);
          }
        } catch {
          // Non-fatal WS parse guard
        }
      });

      ws.on('close', () => {
        this.alpacaWs = null;
        this.alpacaAuthed = false;
        this.alpacaSubscribed.clear();
        if (!this.alpacaReconnectTimer && this.clientSockets.size > 0) {
          this.alpacaReconnectTimer = setTimeout(() => {
            this.alpacaReconnectTimer = null;
            this.connectAlpacaIexStream();
          }, 8000);
        }
      });

      ws.on('error', () => {
        ws.close();
      });
    } catch {
      this.alpacaWs = null;
    }
  }

  private syncAlpacaSubscriptions() {
    if (!this.alpacaWs || !this.alpacaAuthed || this.alpacaWs.readyState !== WebSocket.OPEN) return;
    const wanted = new Set<string>();
    for (const s of this.clientSockets.values()) {
      for (const t of s) {
        if (wanted.size < 28) wanted.add(t); // Respect Alpaca Basic 30-symbol WS cap
      }
    }
    const toAdd = Array.from(wanted).filter((t) => !this.alpacaSubscribed.has(t));
    const toRemove = Array.from(this.alpacaSubscribed).filter((t) => !wanted.has(t));

    if (toRemove.length > 0) {
      this.alpacaWs.send(JSON.stringify({ action: 'unsubscribe', trades: toRemove, quotes: toRemove }));
      toRemove.forEach((t) => this.alpacaSubscribed.delete(t));
    }
    if (toAdd.length > 0) {
      this.alpacaWs.send(JSON.stringify({ action: 'subscribe', trades: toAdd, quotes: toAdd }));
      toAdd.forEach((t) => this.alpacaSubscribed.add(t));
    }
  }

  private async fetchAlpacaIexRestSnapshot(tickers: string[]): Promise<Map<string, PaperQuoteSnapshot>> {
    const out = new Map<string, PaperQuoteSnapshot>();
    const creds = this.getAlpacaHeaders();
    if (!creds || tickers.length === 0) return out;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://data.alpaca.markets/v2/stocks/snapshots?symbols=${encodeURIComponent(tickers.slice(0, 30).join(','))}&feed=iex`;
      const res = await fetch(url, { headers: creds, signal: controller.signal });
      if (!res.ok) return out;
      const json = (await res.json()) as Record<
        string,
        {
          latestTrade?: AlpacaLatestTrade;
          latestQuote?: AlpacaLatestQuote;
          dailyBar?: { o?: number; h?: number; l?: number; c?: number; v?: number };
          prevDailyBar?: { c?: number };
        }
      >;
      const session = getUsMarketSessionInfo();
      const nowIso = new Date().toISOString();

      for (const [sym, snap] of Object.entries(json)) {
        const price = snap?.latestTrade?.p ?? snap?.dailyBar?.c;
        if (typeof price !== 'number' || !Number.isFinite(price)) continue;
        const prevClose = snap?.prevDailyBar?.c ?? price;
        const bid = typeof snap?.latestQuote?.bp === 'number' ? snap.latestQuote.bp : null;
        const ask = typeof snap?.latestQuote?.ap === 'number' ? snap.latestQuote.ap : null;
        const spread = bid !== null && ask !== null ? Number(Math.max(0, ask - bid).toFixed(4)) : null;
        const changeAbs = Number((price - prevClose).toFixed(4));
        const changePercent = prevClose > 0 ? Number(((changeAbs / prevClose) * 100).toFixed(2)) : 0;

        out.set(sym.toUpperCase(), {
          ticker: sym.toUpperCase(),
          price: Number(price.toFixed(4)),
          prevClose: Number(prevClose.toFixed(4)),
          open: snap?.dailyBar?.o ?? null,
          high: snap?.dailyBar?.h ?? null,
          low: snap?.dailyBar?.l ?? null,
          changeAbs,
          changePercent,
          bid,
          ask,
          bidSize: snap?.latestQuote?.bs ?? null,
          askSize: snap?.latestQuote?.as ?? null,
          spread,
          spreadBps: spread !== null && price > 0 ? Number(((spread / price) * 10000).toFixed(2)) : null,
          volume: snap?.dailyBar?.v ?? null,
          avgVolume: null,
          week52High: null,
          week52Low: null,
          marketCap: null,
          providerTimestamp: snap?.latestTrade?.t ?? snap?.latestQuote?.t ?? nowIso,
          exchangeTimestamp: snap?.latestTrade?.t ?? null,
          receiptTimestamp: nowIso,
          dataSource: 'Alpaca Basic (IEX)',
          feedType: 'IEX-ONLY',
          freshness: session.isOpenRegular || session.isExtendedHours ? 'LIVE' : 'MARKET CLOSED',
          nbboIsSimulated: false,
          disclaimer: 'IEX-ONLY venue snapshot via Alpaca Basic (free tier). Does not represent consolidated US SIP NBBO.',
          providerDisagreementNote: null,
        });
      }
    } catch {
      // Non-fatal fallback to free public quote layer
    } finally {
      clearTimeout(timer);
    }
    return out;
  }

  /**
   * Free Massive Stocks Basic ($0) historical/EOD fetch guarded by strict 5 req/min token window.
   */
  private canCallMassiveBasic(): boolean {
    if (!this.hasMassiveCredentials) return false;
    const cutoff = Date.now() - 60_000;
    this.massiveRequestTimestamps = this.massiveRequestTimestamps.filter((ts) => ts > cutoff);
    return this.massiveRequestTimestamps.length < 4; // Conservative <5/min guard
  }

  async fetchMassiveBasicHistoricalBars(
    ticker: string,
    fromDate: string,
    toDate: string
  ): Promise<OhlcvBar[] | null> {
    if (!this.canCallMassiveBasic()) return null;
    const apiKey = process.env.MASSIVE_API_KEY!;
    this.massiveRequestTimestamps.push(Date.now());
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `https://api.massive.com/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/1/day/${fromDate}/${toDate}?adjusted=true&sort=asc&limit=500&apiKey=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        results?: Array<{ t?: number; o?: number; h?: number; l?: number; c?: number; v?: number }>;
      };
      if (!Array.isArray(json.results) || json.results.length === 0) return null;
      return json.results
        .filter((r) => typeof r.t === 'number' && typeof r.c === 'number')
        .map((r) => ({
          time: Math.floor((r.t ?? 0) / 1000),
          open: r.o ?? r.c ?? 0,
          high: r.h ?? r.c ?? 0,
          low: r.l ?? r.c ?? 0,
          close: r.c ?? 0,
          volume: r.v ?? 0,
        }));
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Evaluates freshness status cleanly and blocks pretending stale/delayed data is LIVE.
   */
  private resolvePublicFreshness(receiptMs: number, sessionIsOpen: boolean): FeedFreshness {
    const ageMs = Date.now() - receiptMs;
    if (!sessionIsOpen) return 'MARKET CLOSED';
    if (ageMs > 180_000) return 'STALE';
    return 'DELAYED';
  }

  async getQuotes(tickers: string[], forceRefresh = false): Promise<PaperQuoteSnapshot[]> {
    const unique = Array.from(new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean)));
    if (unique.length === 0) return [];

    const session = getUsMarketSessionInfo();
    const secMap = await usSecurityMaster.getByTickerMap();
    const nowMs = Date.now();
    const resultMap = new Map<string, PaperQuoteSnapshot>();
    const needFetch: string[] = [];

    for (const sym of unique) {
      const cached = this.quoteCache.get(sym);
      const ageMs = cached ? nowMs - Date.parse(cached.receiptTimestamp) : Infinity;
      if (!forceRefresh && cached && ageMs < 20_000) {
        resultMap.set(sym, cached);
      } else {
        needFetch.push(sym);
      }
    }

    if (needFetch.length > 0) {
      const activeNeedFetch = needFetch.filter((t) => secMap.get(t)?.listingStatus !== 'Delisted');

      // 1. Optional Alpaca Basic free IEX layer
      const alpacaMap = this.hasAlpacaCredentials
        ? await this.fetchAlpacaIexRestSnapshot(activeNeedFetch)
        : new Map<string, PaperQuoteSnapshot>();

      // 2. Free public Yahoo Finance delayed/EOD layer (provides market cap, 52W, volume, and fallback quotes)
      const yahooMap = await fetchYahooBatchQuotes(activeNeedFetch);
      const nowIso = new Date().toISOString();

      for (const sym of needFetch) {
        const sec = secMap.get(sym);
        if (sec?.listingStatus === 'Delisted') {
          const unavail: PaperQuoteSnapshot = {
            ticker: sym,
            price: null,
            prevClose: null,
            open: null,
            high: null,
            low: null,
            changeAbs: null,
            changePercent: null,
            bid: null,
            ask: null,
            bidSize: null,
            askSize: null,
            spread: null,
            spreadBps: null,
            volume: null,
            avgVolume: null,
            week52High: null,
            week52Low: null,
            marketCap: null,
            providerTimestamp: null,
            exchangeTimestamp: null,
            receiptTimestamp: nowIso,
            dataSource: 'US Security Master',
            feedType: 'UNAVAILABLE',
            freshness: 'DATA UNAVAILABLE',
            nbboIsSimulated: false,
            disclaimer: 'Delisted or acquired security — non-tradable historical record.',
            providerDisagreementNote: null,
          };
          resultMap.set(sym, unavail);
          continue;
        }

        const alp = alpacaMap.get(sym);
        const yq = yahooMap.get(sym);

        if (alp) {
          // Enrich missing fundamental/52W fields from public summary without overwriting canonical IEX price
          if (yq) {
            alp.marketCap = yq.marketCap ?? alp.marketCap;
            alp.avgVolume = yq.averageDailyVolume3Month ?? alp.avgVolume;
            alp.week52High = yq.fiftyTwoWeekHigh ?? alp.week52High;
            alp.week52Low = yq.fiftyTwoWeekLow ?? alp.week52Low;
            if (typeof yq.regularMarketPrice === 'number' && alp.price) {
              const diffPct = Math.abs(alp.price - yq.regularMarketPrice) / alp.price;
              if (diffPct > 0.005) {
                alp.providerDisagreementNote = `IEX ($${alp.price.toFixed(2)}) differs ${(diffPct * 100).toFixed(2)}% from delayed consolidated reference ($${yq.regularMarketPrice.toFixed(2)}).`;
              }
            }
          }
          this.quoteCache.set(sym, alp);
          resultMap.set(sym, alp);
          continue;
        }

        if (yq && typeof yq.regularMarketPrice === 'number' && Number.isFinite(yq.regularMarketPrice)) {
          const price = Number(yq.regularMarketPrice.toFixed(4));
          const prevClose = Number((yq.regularMarketPreviousClose ?? price).toFixed(4));
          const changeAbs = Number((yq.regularMarketChange ?? price - prevClose).toFixed(4));
          const changePercent = Number(
            (yq.regularMarketChangePercent ?? (prevClose > 0 ? (changeAbs / prevClose) * 100 : 0)).toFixed(2)
          );
          // Simulated top-of-book spread derived strictly for conservative execution modeling (explicitly disclosed)
          const halfSpread = Math.max(0.01, Number((price * 0.00025).toFixed(4)));
          const bid = Number((price - halfSpread).toFixed(4));
          const ask = Number((price + halfSpread).toFixed(4));
          const spread = Number((ask - bid).toFixed(4));
          const freshness = this.resolvePublicFreshness(nowMs, session.isOpenRegular);

          const snap: PaperQuoteSnapshot = {
            ticker: sym,
            price,
            prevClose,
            open: yq.regularMarketOpen ?? null,
            high: yq.regularMarketDayHigh ?? null,
            low: yq.regularMarketDayLow ?? null,
            changeAbs,
            changePercent,
            bid,
            ask,
            bidSize: 300,
            askSize: 300,
            spread,
            spreadBps: price > 0 ? Number(((spread / price) * 10000).toFixed(2)) : null,
            volume: yq.regularMarketVolume ?? null,
            avgVolume: yq.averageDailyVolume3Month ?? null,
            week52High: yq.fiftyTwoWeekHigh ?? null,
            week52Low: yq.fiftyTwoWeekLow ?? null,
            marketCap: yq.marketCap ?? null,
            providerTimestamp: nowIso,
            exchangeTimestamp: null,
            receiptTimestamp: nowIso,
            dataSource: 'Public Delayed Exchange Feed',
            feedType: 'DELAYED-PUBLIC',
            freshness,
            nbboIsSimulated: true,
            disclaimer:
              'Free public delayed exchange feed. Bid/Ask sizes and spread are modeled conservatively for simulated execution; not consolidated real-time SIP NBBO.',
            providerDisagreementNote: null,
          };
          this.quoteCache.set(sym, snap);
          resultMap.set(sym, snap);
          continue;
        }

        // Neither provider returned a valid quote — never fabricate one
        const missing: PaperQuoteSnapshot = {
          ticker: sym,
          price: null,
          prevClose: null,
          open: null,
          high: null,
          low: null,
          changeAbs: null,
          changePercent: null,
          bid: null,
          ask: null,
          bidSize: null,
          askSize: null,
          spread: null,
          spreadBps: null,
          volume: null,
          avgVolume: null,
          week52High: null,
          week52Low: null,
          marketCap: null,
          providerTimestamp: null,
          exchangeTimestamp: null,
          receiptTimestamp: nowIso,
          dataSource: 'Unavailable',
          feedType: 'UNAVAILABLE',
          freshness: 'DATA UNAVAILABLE',
          nbboIsSimulated: false,
          disclaimer: 'Quote unavailable for this symbol from configured free feeds.',
          providerDisagreementNote: null,
        };
        resultMap.set(sym, missing);
      }
    }

    const out = unique
      .map((s) => resultMap.get(s))
      .filter((q): q is PaperQuoteSnapshot => Boolean(q));

    if (needFetch.length > 0) {
      this.emitQuotes(out);
    }
    return out;
  }

  async getHistoricalBars(
    ticker: string,
    timeframe: ChartTimeframe
  ): Promise<{ bars: OhlcvBar[]; source: string; timeframe: ChartTimeframe }> {
    const clean = ticker.trim().toUpperCase();
    const cacheKey = `${clean}:${timeframe}`;
    const ttl = timeframe === '1m' || timeframe === '5m' ? 30_000 : 120_000;
    const cached = this.chartCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < ttl) {
      return { bars: cached.bars, source: cached.source, timeframe };
    }

    // Optional Massive Basic EOD for daily bars when MASSIVE_API_KEY is present
    if (timeframe === '1D' && this.hasMassiveCredentials) {
      const to = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
      const massiveBars = await this.fetchMassiveBasicHistoricalBars(clean, from, to);
      if (massiveBars && massiveBars.length > 0) {
        this.chartCache.set(cacheKey, {
          fetchedAt: Date.now(),
          bars: massiveBars,
          source: 'Massive Stocks Basic (EOD)',
        });
        return { bars: massiveBars, source: 'Massive Stocks Basic (EOD)', timeframe };
      }
    }

    const rangeIntervalMap: Record<ChartTimeframe, { range: string; interval: string }> = {
      '1m': { range: '1d', interval: '1m' },
      '5m': { range: '5d', interval: '5m' },
      '15m': { range: '1mo', interval: '15m' },
      '30m': { range: '1mo', interval: '30m' },
      '1h': { range: '3mo', interval: '1h' },
      '4h': { range: '6mo', interval: '1h' },
      '1D': { range: '2y', interval: '1d' },
      '1W': { range: '5y', interval: '1wk' },
      '1M': { range: '10y', interval: '1mo' },
    };

    const { range, interval } = rangeIntervalMap[timeframe] ?? rangeIntervalMap['1D'];
    const raw = await fetchYahooChart(clean, range, interval, false);
    const tsList = raw?.timestamp ?? [];
    const quote = raw?.indicators?.quote?.[0];
    const bars: OhlcvBar[] = [];

    for (let i = 0; i < tsList.length; i++) {
      const t = tsList[i];
      const o = quote?.open?.[i];
      const h = quote?.high?.[i];
      const l = quote?.low?.[i];
      const c = quote?.close?.[i];
      const v = quote?.volume?.[i] ?? 0;
      if (
        typeof t === 'number' &&
        typeof o === 'number' &&
        typeof h === 'number' &&
        typeof l === 'number' &&
        typeof c === 'number' &&
        Number.isFinite(c) &&
        c > 0
      ) {
        bars.push({
          time: t,
          open: Number(o.toFixed(4)),
          high: Number(h.toFixed(4)),
          low: Number(l.toFixed(4)),
          close: Number(c.toFixed(4)),
          volume: typeof v === 'number' && Number.isFinite(v) ? v : 0,
        });
      }
    }

    const finalBars = timeframe === '4h' ? resampleToFourHourBars(bars) : bars;
    const source = 'Public Historical Exchange Bars (OHLCV)';
    if (finalBars.length > 0) {
      this.chartCache.set(cacheKey, { fetchedAt: Date.now(), bars: finalBars, source });
    }
    return { bars: finalBars, source, timeframe };
  }

  getCachedQuoteMap(): Map<string, PaperQuoteSnapshot> {
    return this.quoteCache;
  }
}

export const paperMarketDataEngine = new PaperMarketDataEngine();
