import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_CONSTITUENTS,
  NORTHMAN_INDICES_SEED,
  REFERENCE_MARKET_TICKERS,
} from '../data/indicesData';
import type {
  Constituent,
  DataFeedStatus,
  IndexId,
  MarketTickerItem,
  NewsArticle,
  NorthManIndexData,
} from '../types/terminal';
import type {
  NormalizedMarketQuote,
  UpstoxFeedDiagnosticsSnapshot,
} from '../types/marketData';
import {
  lookupLiveQuote,
  mergeLiveQuotesIntoStore,
  mergeRestIndexWithLiveState,
  normalizeIncomingWsQuote,
  parseValidTimestampMs,
  recalculateNorthManIndex,
  type CentralQuoteStoreMaps,
  type LiveQuoteRecord,
  type RawWsQuotePayload,
} from '../lib/liveQuotePipeline';
import { useLocalWorkspace } from './useLocalWorkspace';
import { useAuth } from './useAuth';
import { getUserAppearanceTheme, syncUserAppearanceTheme } from '../lib/firebase';
import { useSsrData } from '../context/SsrDataContext';

const DETERMINISTIC_SEED_TIMESTAMP = NORTHMAN_INDICES_SEED.defense.lastUpdated;

/** Kept exported for backward compatibility with existing consumers */
export type LiveQuoteTick = LiveQuoteRecord & { updatedAt: string };

interface TerminalContextValue {
  indices: Record<IndexId, NorthManIndexData>;
  tickers: MarketTickerItem[];
  allConstituents: Constituent[];
  liveQuotesBySymbol: Record<string, LiveQuoteTick>;
  liveQuotesByIsin: Record<string, LiveQuoteTick>;
  liveQuotesByKey: Record<string, LiveQuoteTick>;
  getLiveQuote: (opts: {
    instrumentKey?: string | null;
    isin?: string | null;
    symbol?: string | null;
  }) => LiveQuoteRecord | null;
  wsConnected: boolean;
  wsDiagnostics: UpstoxFeedDiagnosticsSnapshot | null;
  rawWsQuotesByKey: Map<string, NormalizedMarketQuote>;
  feedStatus: DataFeedStatus;
  marketOpenIndia: boolean;
  lastUpdated: string;
  referenceNowMs: number;
  indicesLoading: boolean;
  indicesError: string | null;
  news: NewsArticle[];
  newsStatus: 'loading' | 'ok' | 'unavailable';
  newsError: string | null;
  newsFetchedAt: string | null;
  refreshMarketData: (opts?: { silent?: boolean }) => Promise<void>;
  refreshNews: () => Promise<void>;
  workspace: ReturnType<typeof useLocalWorkspace>;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const EMPTY_STORE: CentralQuoteStoreMaps = {
  bySymbol: {},
  byIsin: {},
  byKey: {},
};

const TerminalContext = createContext<TerminalContextValue | null>(null);

function attachUpdatedAt(
  map: Record<string, LiveQuoteRecord>
): Record<string, LiveQuoteTick> {
  const out: Record<string, LiveQuoteTick> = {};
  for (const [k, v] of Object.entries(map)) {
    out[k] = { ...v, updatedAt: v.sourceTimestamp ?? v.receiptTimestamp ?? '' };
  }
  return out;
}

export function TerminalProvider({ children }: { children: React.ReactNode }) {
  const ssrData = useSsrData();
  const ssrTerminal = ssrData?.terminal;
  const workspace = useLocalWorkspace();
  const { user, authReady } = useAuth();
  const cloudHydratedUidRef = useRef<string | null>(null);
  const skipNextCloudWriteRef = useRef(false);

  const [indices, setIndices] = useState<Record<IndexId, NorthManIndexData>>(
    () => ssrTerminal?.indices ?? NORTHMAN_INDICES_SEED
  );
  const [tickers, setTickers] = useState<MarketTickerItem[]>(
    () => ssrTerminal?.tickers ?? REFERENCE_MARKET_TICKERS
  );
  const [feedStatus, setFeedStatus] = useState<DataFeedStatus>(
    () => ssrTerminal?.feedStatus ?? 'snapshot'
  );
  const [marketOpenIndia, setMarketOpenIndia] = useState(
    () => ssrTerminal?.marketOpenIndia ?? false
  );
  const initialLastUpdated = ssrTerminal?.lastUpdated ?? DETERMINISTIC_SEED_TIMESTAMP;
  const [lastUpdated, setLastUpdated] = useState<string>(initialLastUpdated);
  const [referenceNowMs, setReferenceNowMs] = useState<number>(() => {
    const parsed = Date.parse(ssrData?.generatedAt ?? initialLastUpdated);
    return Number.isFinite(parsed) ? parsed : Date.parse(DETERMINISTIC_SEED_TIMESTAMP);
  });
  const [indicesLoading, setIndicesLoading] = useState(!ssrTerminal);
  const [indicesError, setIndicesError] = useState<string | null>(null);

  const [news, setNews] = useState<NewsArticle[]>(() => ssrTerminal?.news ?? []);
  const [newsStatus, setNewsStatus] = useState<'loading' | 'ok' | 'unavailable'>(
    () => ssrTerminal?.newsStatus ?? 'loading'
  );
  const [newsError, setNewsError] = useState<string | null>(null);
  const [newsFetchedAt, setNewsFetchedAt] = useState<string | null>(
    () => ssrTerminal?.newsFetchedAt ?? null
  );

  // Single central live quote store (indexed by symbol, ISIN, and instrument key)
  const [quoteStore, setQuoteStore] = useState<CentralQuoteStoreMaps>(EMPTY_STORE);
  const quoteStoreRef = useRef<CentralQuoteStoreMaps>(EMPTY_STORE);
  const rawWsQuotesRef = useRef<Map<string, NormalizedMarketQuote>>(new Map());
  const [rawWsVersion, setRawWsVersion] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsDiagnostics, setWsDiagnostics] = useState<UpstoxFeedDiagnosticsSnapshot | null>(null);
  const wsConnectedRef = useRef(false);
  const wsLiveHealthyRef = useRef(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const refreshMarketData = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (!silent) {
      setIndicesLoading(true);
    }
    setIndicesError(null);
    try {
      const [overviewRes, indicesRes] = await Promise.all([
        fetch('/api/market-overview'),
        fetch('/api/index-data'),
      ]);

      if (overviewRes.ok) {
        const overviewData = (await overviewRes.json()) as {
          marketOpenIndia: boolean;
          feedStatus: DataFeedStatus;
          lastUpdated: string;
          tickers: MarketTickerItem[];
        };
        if (Array.isArray(overviewData.tickers) && overviewData.tickers.length > 0) {
          setTickers(overviewData.tickers);
        }
        if (typeof overviewData.marketOpenIndia === 'boolean') {
          setMarketOpenIndia(overviewData.marketOpenIndia);
        }
        // Never allow a delayed Yahoo REST response to downgrade a healthy live WS stream
        if (!wsLiveHealthyRef.current) {
          setFeedStatus(overviewData.feedStatus ?? 'snapshot');
        }
        // Only advance lastUpdated if REST timestamp is genuinely newer
        const incomingTsMs = parseValidTimestampMs(overviewData.lastUpdated);
        if (incomingTsMs !== null) {
          setLastUpdated((prev) => {
            const prevMs = parseValidTimestampMs(prev);
            return prevMs === null || incomingTsMs > prevMs
              ? overviewData.lastUpdated
              : prev;
          });
        }
      }

      if (indicesRes.ok) {
        const indicesData = (await indicesRes.json()) as Record<IndexId, NorthManIndexData>;
        if (indicesData.defense && indicesData.bank && indicesData.it) {
          // Merge REST response monotonically with central live quote store so newer WS ticks survive
          const currentLive = quoteStoreRef.current.bySymbol;
          setIndices((prev) => ({
            defense: mergeRestIndexWithLiveState(indicesData.defense, prev.defense, currentLive),
            bank: mergeRestIndexWithLiveState(indicesData.bank, prev.bank, currentLive),
            it: mergeRestIndexWithLiveState(indicesData.it, prev.it, currentLive),
          }));
        }
      } else if (!silent) {
        setIndicesError(
          `Index API returned HTTP ${indicesRes.status}. Showing last verified reference snapshot.`
        );
      }
    } catch {
      if (!silent) {
        setIndicesError('Unable to reach market data API. Displaying verified reference snapshot.');
      }
    } finally {
      if (!silent) {
        setIndicesLoading(false);
      }
    }
  }, []);

  const refreshNews = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (!silent) {
      setNewsStatus('loading');
    }
    setNewsError(null);
    try {
      const res = await fetch('/api/news');
      if (!res.ok) {
        if (!silent) {
          setNewsStatus('unavailable');
          setNewsError(`News service returned HTTP ${res.status}.`);
        }
        return;
      }
      const data = (await res.json()) as {
        status: 'ok' | 'unavailable';
        fetchedAt: string;
        articles: NewsArticle[];
        error?: string;
      };
      setNewsFetchedAt(data.fetchedAt ?? new Date().toISOString());
      setReferenceNowMs(Date.now());
      if (data.status === 'ok' && data.articles.length > 0) {
        setNews(data.articles);
        setNewsStatus('ok');
      } else if (!silent) {
        setNews([]);
        setNewsStatus('unavailable');
        setNewsError(data.error ?? 'Financial news feeds are currently unavailable.');
      }
    } catch {
      if (!silent) {
        setNews([]);
        setNewsStatus('unavailable');
        setNewsError('Failed to connect to financial news feed proxy.');
      }
    }
  }, []);

  useEffect(() => {
    setReferenceNowMs(Date.now());
    void refreshMarketData({ silent: Boolean(ssrTerminal) });
    void refreshNews({ silent: Boolean(ssrTerminal && ssrTerminal.news.length > 0) });

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshMarketData({ silent: true });
      }
    }, 60_000);

    return () => window.clearInterval(interval);
  }, [refreshMarketData, refreshNews]);

  // Single shared live market-data WebSocket stream (/ws/market-data) reused across ALL Terminal views
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/market-data`;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleRetry();
        return;
      }

      ws.onopen = () => {
        if (!active) return;
        attempt = 0;
        wsConnectedRef.current = true;
        setWsConnected(true);
      };

      ws.onmessage = (ev) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            payload?: UpstoxFeedDiagnosticsSnapshot;
            diagnostics?: UpstoxFeedDiagnosticsSnapshot;
            quotes?: Array<RawWsQuotePayload & Partial<NormalizedMarketQuote>>;
          };

          const diag = msg.type === 'status' ? msg.payload : msg.diagnostics;
          if (diag) {
            setWsDiagnostics(diag);
            if (typeof diag.indianMarketOpenIST === 'boolean') {
              setMarketOpenIndia(diag.indianMarketOpenIST);
            }
            const healthyLive =
              diag.connectionState === 'CONNECTED' &&
              Boolean(diag.indianMarketOpenIST) &&
              (diag.metrics?.cacheSize ?? 0) > 0;
            wsLiveHealthyRef.current = healthyLive;
            if (healthyLive) {
              setFeedStatus('live');
            } else if (diag.indianMarketOpenIST === false) {
              setFeedStatus('closed');
            }
            const diagTs = diag.metrics?.latestMarketDataTimestamp;
            const diagTsMs = parseValidTimestampMs(diagTs);
            if (diagTs && diagTsMs !== null) {
              setLastUpdated((prev) => {
                const prevMs = parseValidTimestampMs(prev);
                return prevMs === null || diagTsMs > prevMs ? diagTs : prev;
              });
            }
          }

          if (
            msg.type === 'private_quotes_batch' &&
            Array.isArray(msg.quotes) &&
            msg.quotes.length > 0
          ) {
            const incomingRecords: LiveQuoteRecord[] = [];
            let rawChanged = false;

            for (const q of msg.quotes) {
              if (q.instrumentKey && typeof q.symbol === 'string') {
                const existingRaw = rawWsQuotesRef.current.get(q.instrumentKey);
                const exMs = existingRaw
                  ? parseValidTimestampMs(existingRaw.lastTradedTimeMs ?? existingRaw.feedTimestamp)
                  : null;
                const inMs = parseValidTimestampMs(q.lastTradedTimeMs ?? q.feedTimestamp);
                if (!existingRaw || exMs === null || (inMs !== null && inMs >= exMs)) {
                  rawWsQuotesRef.current.set(q.instrumentKey, q as NormalizedMarketQuote);
                  rawChanged = true;
                }
              }
              const norm = normalizeIncomingWsQuote(q);
              if (norm) incomingRecords.push(norm);
            }

            if (rawChanged) {
              setRawWsVersion((v) => v + 1);
            }

            if (incomingRecords.length > 0) {
              const { next, updatedSymbols, changedCount } = mergeLiveQuotesIntoStore(
                quoteStoreRef.current,
                incomingRecords
              );
              if (changedCount > 0) {
                quoteStoreRef.current = next;
                setQuoteStore(next);

                // Recalculate NorthMan derived index values only if a constituent updated
                setIndices((prev) => {
                  const hasDefense = prev.defense.constituents.some((c) =>
                    updatedSymbols.has(c.symbol.toUpperCase())
                  );
                  const hasBank = prev.bank.constituents.some((c) =>
                    updatedSymbols.has(c.symbol.toUpperCase())
                  );
                  const hasIt = prev.it.constituents.some((c) =>
                    updatedSymbols.has(c.symbol.toUpperCase())
                  );
                  if (!hasDefense && !hasBank && !hasIt) return prev;
                  const nextDefense = hasDefense
                    ? recalculateNorthManIndex(prev.defense, next.bySymbol)
                    : prev.defense;
                  const nextBank = hasBank
                    ? recalculateNorthManIndex(prev.bank, next.bySymbol)
                    : prev.bank;
                  const nextIt = hasIt
                    ? recalculateNorthManIndex(prev.it, next.bySymbol)
                    : prev.it;
                  if (nextDefense === prev.defense && nextBank === prev.bank && nextIt === prev.it) {
                    return prev;
                  }
                  return { defense: nextDefense, bank: nextBank, it: nextIt };
                });
              }
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        ws = null;
        wsConnectedRef.current = false;
        wsLiveHealthyRef.current = false;
        if (active) setWsConnected(false);
        scheduleRetry();
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // Ignore close error
        }
      };
    };

    const scheduleRetry = () => {
      if (!active || retryTimer !== null) return;
      attempt += 1;
      const delay = Math.min(30_000, 2_000 * Math.pow(2, Math.min(4, attempt - 1)));
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        connect();
      }, delay);
    };

    connect();

    return () => {
      active = false;
      wsConnectedRef.current = false;
      wsLiveHealthyRef.current = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      try {
        ws?.close();
      } catch {
        // Ignore close error
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) {
      cloudHydratedUidRef.current = null;
      return;
    }
    if (cloudHydratedUidRef.current === user.uid) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const cloudTheme = await getUserAppearanceTheme(user.uid);
        if (cancelled) return;
        cloudHydratedUidRef.current = user.uid;
        if (cloudTheme && cloudTheme !== workspace.settings.theme) {
          skipNextCloudWriteRef.current = true;
          workspace.updateSettings({ theme: cloudTheme });
        }
      } catch (err) {
        console.warn('Unable to load cloud appearance theme:', err);
        cloudHydratedUidRef.current = user.uid;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, workspace.settings.theme, workspace.updateSettings]);

  const syncThemeToCloud = useCallback(
    async (nextTheme: typeof workspace.settings.theme) => {
      if (!user?.uid) return;
      try {
        await syncUserAppearanceTheme(user.uid, nextTheme);
      } catch (err) {
        console.warn('Unable to sync appearance theme to Firestore:', err);
      }
    },
    [user?.uid]
  );

  useEffect(() => {
    if (!authReady || !user?.uid || cloudHydratedUidRef.current !== user.uid) {
      return;
    }
    if (skipNextCloudWriteRef.current) {
      skipNextCloudWriteRef.current = false;
      return;
    }
    void syncThemeToCloud(workspace.settings.theme);
  }, [authReady, user?.uid, workspace.settings.theme, syncThemeToCloud]);

  const liveQuotesBySymbol = useMemo(
    () => attachUpdatedAt(quoteStore.bySymbol),
    [quoteStore.bySymbol]
  );
  const liveQuotesByIsin = useMemo(
    () => attachUpdatedAt(quoteStore.byIsin),
    [quoteStore.byIsin]
  );
  const liveQuotesByKey = useMemo(
    () => attachUpdatedAt(quoteStore.byKey),
    [quoteStore.byKey]
  );

  const getLiveQuote = useCallback(
    (opts: { instrumentKey?: string | null; isin?: string | null; symbol?: string | null }) =>
      lookupLiveQuote(quoteStore, opts),
    [quoteStore]
  );

  const rawWsQuotesByKey = useMemo(() => {
    void rawWsVersion;
    return rawWsQuotesRef.current;
  }, [rawWsVersion]);

  const allConstituents: Constituent[] = useMemo(() => {
    const merged = [
      ...indices.defense.constituents,
      ...indices.bank.constituents,
      ...indices.it.constituents,
    ];
    return merged.length > 0 ? merged : ALL_CONSTITUENTS;
  }, [indices]);

  return (
    <TerminalContext.Provider
      value={{
        indices,
        tickers,
        allConstituents,
        liveQuotesBySymbol,
        liveQuotesByIsin,
        liveQuotesByKey,
        getLiveQuote,
        wsConnected,
        wsDiagnostics,
        rawWsQuotesByKey,
        feedStatus,
        marketOpenIndia,
        lastUpdated,
        referenceNowMs,
        indicesLoading,
        indicesError,
        news,
        newsStatus,
        newsError,
        newsFetchedAt,
        refreshMarketData,
        refreshNews,
        workspace,
        commandPaletteOpen,
        setCommandPaletteOpen,
      }}
    >
      {children}
    </TerminalContext.Provider>
  );
}

export function useTerminalData() {
  const ctx = useContext(TerminalContext);
  if (!ctx) {
    throw new Error('useTerminalData must be used inside TerminalProvider');
  }
  return ctx;
}
