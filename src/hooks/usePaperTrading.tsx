import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlertCondition,
  ChartPreferences,
  ChartTimeframe,
  CorporateActionEvent,
  JournalEntry,
  OhlcvBar,
  PaperAccount,
  PaperFill,
  PaperOrder,
  PaperOrderRequest,
  PaperQuoteSnapshot,
  PaperWatchlist,
  PaperWorkspaceSnapshot,
  PriceAlert,
  USSecurityRecord,
  USSecurityType,
} from '../types/paper';
import { useAuth } from './useAuth';
import {
  syncAccountSummaryToFirestore,
  syncWatchlistToFirestore,
} from '../lib/firebase';

const ACCOUNT_STORAGE_KEY = 'northman_paper_active_account_id';
const RECENT_TICKERS_KEY = 'northman_paper_recent_tickers';

export interface PaperChartResponse {
  security: USSecurityRecord | null;
  bars: OhlcvBar[];
  source: string;
  timeframe: ChartTimeframe;
}

export interface PaperMarketOverviewData {
  gainers: USSecurityRecord[];
  losers: USSecurityRecord[];
  mostActive: USSecurityRecord[];
  etfs: USSecurityRecord[];
  sectors: Array<{ sector: string; count: number; avgChangePercent: number }>;
  breadth: { advances: number; declines: number; unchanged: number };
  totalActiveSecurities: number;
}

interface PaperTradingContextValue {
  workspace: PaperWorkspaceSnapshot | null;
  loading: boolean;
  error: string | null;
  quotes: Record<string, PaperQuoteSnapshot>;
  wsConnected: boolean;
  activeTicker: string;
  setActiveTicker: (ticker: string) => void;
  recentTickers: string[];
  switchAccount: (accountId: string) => void;
  refreshWorkspace: (accountIdOverride?: string) => Promise<void>;
  subscribeTickers: (tickers: string[]) => void;
  submitOrder: (req: Omit<PaperOrderRequest, 'accountId'>) => Promise<{
    accepted: boolean;
    error?: string;
    order?: PaperOrder;
    fills?: PaperFill[];
  }>;
  cancelOrder: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  closePosition: (params: {
    ticker: string;
    side: 'LONG' | 'SHORT';
    quantity?: number;
    executionMode?: 'LIVE_FEED' | 'HISTORICAL_REPLAY';
    replayBar?: OhlcvBar | null;
  }) => Promise<{ accepted: boolean; error?: string }>;
  stepReplayBar: (ticker: string, bar: OhlcvBar) => Promise<PaperFill[]>;
  createAccount: (params: {
    name: string;
    accountType: 'CASH' | 'MARGIN';
    initialCapital: number;
  }) => Promise<PaperAccount | null>;
  updateAccountSettings: (patch: Partial<PaperAccount>) => Promise<void>;
  resetAccount: (initialCapital?: number) => Promise<void>;
  syncCorporateActions: () => Promise<CorporateActionEvent[]>;
  createWatchlist: (name: string, tickers?: string[]) => Promise<void>;
  updateWatchlist: (
    id: string,
    patch: Partial<Pick<PaperWatchlist, 'name' | 'tickers' | 'favorites'>>
  ) => Promise<void>;
  deleteWatchlist: (id: string) => Promise<void>;
  createAlert: (ticker: string, condition: AlertCondition, threshold: number) => Promise<void>;
  deleteAlert: (id: string) => Promise<void>;
  saveJournal: (entry: Partial<JournalEntry>) => Promise<void>;
  deleteJournal: (id: string) => Promise<void>;
  loadChartPrefs: () => Promise<ChartPreferences | null>;
  saveChartPrefs: (prefs: ChartPreferences) => Promise<void>;
  exportTradingData: () => Promise<{ ok: boolean; error?: string }>;
  searchSecurities: (params: {
    q?: string;
    exchange?: string;
    securityType?: 'All' | 'EQUITIES_ONLY' | USSecurityType;
    sector?: string;
    includeDelisted?: boolean;
    limit?: number;
  }) => Promise<{ totalMatching: number; items: USSecurityRecord[] }>;
  fetchChartBars: (ticker: string, timeframe: ChartTimeframe) => Promise<PaperChartResponse>;
  fetchMarketOverview: () => Promise<PaperMarketOverviewData>;
  fetchQuotes: (tickers: string[], refresh?: boolean) => Promise<PaperQuoteSnapshot[]>;
  lastNotice: string | null;
  clearNotice: () => void;
}

const PaperTradingContext = createContext<PaperTradingContextValue | null>(null);

export function PaperTradingProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, getIdToken } = useAuth();
  const [accountId, setAccountId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(ACCOUNT_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [activeTicker, setActiveTickerState] = useState<string>('AAPL');
  const [recentTickers, setRecentTickers] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_TICKERS_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return Array.isArray(parsed) && parsed.length > 0 ? parsed.map(String) : ['AAPL', 'MSFT', 'NVDA', 'SPY'];
    } catch {
      return ['AAPL', 'MSFT', 'NVDA', 'SPY'];
    }
  });

  const [workspace, setWorkspace] = useState<PaperWorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, PaperQuoteSnapshot>>({});
  const [wsConnected, setWsConnected] = useState(false);
  const [lastNotice, setLastNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const subscribedRef = useRef<Set<string>>(new Set(['AAPL', 'MSFT', 'NVDA', 'SPY', 'QQQ']));
  const activeAccountIdRef = useRef<string | null>(accountId);
  const lastFirestoreSyncRef = useRef<string>('');

  useEffect(() => {
    activeAccountIdRef.current = accountId;
  }, [accountId]);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}): Promise<Response> => {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Authentication required for Paper Trading.');
      }
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      let res = await fetch(input, { ...init, headers });
      if (res.status === 401) {
        const refreshed = await getIdToken(true);
        if (refreshed) {
          headers.set('Authorization', `Bearer ${refreshed}`);
          res = await fetch(input, { ...init, headers });
        }
      }
      return res;
    },
    [getIdToken]
  );

  const clearNotice = useCallback(() => setLastNotice(null), []);

  const setActiveTicker = useCallback((ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    if (!clean) return;
    setActiveTickerState(clean);
    setRecentTickers((prev) => {
      const next = [clean, ...prev.filter((t) => t !== clean)].slice(0, 12);
      try {
        window.localStorage.setItem(RECENT_TICKERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const mirrorWorkspaceSummaryToFirestore = useCallback(
    async (uid: string, data: PaperWorkspaceSnapshot) => {
      const signature = `${uid}:${data.account.id}:${data.account.cashBalance.toFixed(2)}:${data.watchlists.length}`;
      if (lastFirestoreSyncRef.current === signature) return;
      lastFirestoreSyncRef.current = signature;
      try {
        await syncAccountSummaryToFirestore(uid, data.account);
        for (const wl of data.watchlists.slice(0, 5)) {
          await syncWatchlistToFirestore(uid, wl);
        }
      } catch (err) {
        console.warn('Firestore workspace summary mirror skipped:', err);
      }
    },
    []
  );

  const fetchQuotes = useCallback(
    async (tickers: string[], refresh = false) => {
      if (!user) return [];
      const clean = Array.from(new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean)));
      if (clean.length === 0) return [];
      const res = await authFetch(
        `/api/paper/quotes?symbols=${encodeURIComponent(clean.join(','))}${refresh ? '&refresh=true' : ''}`
      );
      if (!res.ok) return [];
      const json = (await res.json()) as { quotes: PaperQuoteSnapshot[] };
      setQuotes((prev) => {
        const next = { ...prev };
        for (const q of json.quotes ?? []) {
          next[q.ticker] = q;
        }
        return next;
      });
      return json.quotes ?? [];
    },
    [user, authFetch]
  );

  const refreshWorkspace = useCallback(
    async (accountIdOverride?: string) => {
      if (!authReady || !user) return;
      const targetId = accountIdOverride ?? activeAccountIdRef.current;
      try {
        const qs = targetId ? `?accountId=${encodeURIComponent(targetId)}` : '';
        const res = await authFetch(`/api/paper/workspace${qs}`);
        if (!res.ok) throw new Error('Unable to load paper trading workspace.');
        const data = (await res.json()) as PaperWorkspaceSnapshot;
        setWorkspace(data);
        setError(null);
        if (data.account?.id) {
          setAccountId(data.account.id);
          try {
            window.localStorage.setItem(ACCOUNT_STORAGE_KEY, data.account.id);
          } catch {
            // Ignore storage error
          }
        }
        void mirrorWorkspaceSummaryToFirestore(user.uid, data);

        // Subscribe WS to held positions + default watchlist + activeTicker
        const needed = new Set<string>([activeTicker]);
        for (const p of data.positions) needed.add(p.ticker);
        for (const wl of data.watchlists) {
          for (const t of wl.tickers.slice(0, 15)) needed.add(t);
        }
        for (const s of needed) subscribedRef.current.add(s);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'subscribe', tickers: Array.from(subscribedRef.current).slice(0, 30) })
          );
        } else {
          void fetchQuotes(Array.from(needed).slice(0, 25));
        }
      } catch (err) {
        setError((err as Error).message || 'Paper trading connection error.');
      } finally {
        setLoading(false);
      }
    },
    [authReady, user, authFetch, activeTicker, fetchQuotes, mirrorWorkspaceSummaryToFirestore]
  );

  // Authenticated workspace & WebSocket lifecycle — stays strictly idle for unauthenticated guests
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setWorkspace(null);
      setQuotes({});
      setError(null);
      setLoading(false);
      setWsConnected(false);
      lastFirestoreSyncRef.current = '';
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    setLoading(true);
    void refreshWorkspace();

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = async () => {
      if (closed) return;
      const token = await getIdToken();
      if (!token || closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/paper?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            tickers: Array.from(subscribedRef.current).slice(0, 30),
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            quotes?: PaperQuoteSnapshot[];
            accountId?: string;
          };
          if (msg.type === 'quotes' && Array.isArray(msg.quotes)) {
            setQuotes((prev) => {
              const next = { ...prev };
              for (const q of msg.quotes!) {
                next[q.ticker] = q;
              }
              return next;
            });
          } else if (msg.type === 'account:sync') {
            if (!msg.accountId || msg.accountId === activeAccountIdRef.current) {
              void refreshWorkspace();
            }
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!closed) {
          reconnectTimer = setTimeout(() => {
            void connectWs();
          }, 5000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    void connectWs();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [authReady, user?.uid, getIdToken, refreshWorkspace]);

  const subscribeTickers = useCallback((tickers: string[]) => {
    let added = false;
    for (const raw of tickers) {
      const t = raw.trim().toUpperCase();
      if (t && !subscribedRef.current.has(t)) {
        subscribedRef.current.add(t);
        added = true;
      }
    }
    if (added && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'subscribe',
          tickers: Array.from(subscribedRef.current).slice(0, 30),
        })
      );
    }
  }, []);

  const switchAccount = useCallback(
    (nextId: string) => {
      setAccountId(nextId);
      try {
        window.localStorage.setItem(ACCOUNT_STORAGE_KEY, nextId);
      } catch {
        // Ignore
      }
      void refreshWorkspace(nextId);
    },
    [refreshWorkspace]
  );

  const submitOrder = useCallback(
    async (req: Omit<PaperOrderRequest, 'accountId'>) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current ?? '';
      const res = await authFetch('/api/paper/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...req, accountId: acct }),
      });
      const json = (await res.json()) as {
        accepted: boolean;
        error?: string;
        order?: PaperOrder;
        fills?: PaperFill[];
      };
      if (json.accepted) {
        const fillCount = json.fills?.length ?? 0;
        setLastNotice(
          fillCount > 0
            ? `${req.side} ${json.fills![0].quantity} ${req.ticker} executed @ $${json.fills![0].price.toFixed(2)}`
            : `${req.orderType} ${req.side} ${req.quantity} ${req.ticker} working (${json.order?.status})`
        );
      }
      await refreshWorkspace();
      return json;
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const cancelOrder = useCallback(
    async (orderId: string) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current ?? '';
      const res = await authFetch(`/api/paper/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: acct }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      await refreshWorkspace();
      return json;
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const closePosition = useCallback(
    async (params: {
      ticker: string;
      side: 'LONG' | 'SHORT';
      quantity?: number;
      executionMode?: 'LIVE_FEED' | 'HISTORICAL_REPLAY';
      replayBar?: OhlcvBar | null;
    }) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current ?? '';
      const res = await authFetch('/api/paper/positions/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, accountId: acct }),
      });
      const json = (await res.json()) as { accepted: boolean; error?: string };
      await refreshWorkspace();
      return json;
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const stepReplayBar = useCallback(
    async (ticker: string, bar: OhlcvBar) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current ?? '';
      const res = await authFetch('/api/paper/replay/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: acct, ticker, bar }),
      });
      const json = (await res.json()) as { executedFills: PaperFill[] };
      if (json.executedFills?.length > 0) {
        setLastNotice(
          `Replay filled ${json.executedFills.length} working order(s) on ${ticker} @ $${json.executedFills[0].price.toFixed(2)}`
        );
        await refreshWorkspace();
      }
      return json.executedFills ?? [];
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const createAccount = useCallback(
    async (params: { name: string; accountType: 'CASH' | 'MARGIN'; initialCapital: number }) => {
      const res = await authFetch('/api/paper/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { account: PaperAccount };
      switchAccount(json.account.id);
      return json.account;
    },
    [authFetch, switchAccount]
  );

  const updateAccountSettings = useCallback(
    async (patch: Partial<PaperAccount>) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current;
      if (!acct) return;
      await authFetch(`/api/paper/accounts/${encodeURIComponent(acct)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      await refreshWorkspace(acct);
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const resetAccount = useCallback(
    async (initialCapital?: number) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current;
      if (!acct) return;
      await authFetch(`/api/paper/accounts/${encodeURIComponent(acct)}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initialCapital }),
      });
      setLastNotice('Virtual paper account reset cleanly.');
      await refreshWorkspace(acct);
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const syncCorporateActions = useCallback(async () => {
    const acct = workspace?.account?.id ?? activeAccountIdRef.current;
    if (!acct) return [];
    const res = await authFetch('/api/paper/corporate-actions/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: acct }),
    });
    const json = (await res.json()) as { applied: CorporateActionEvent[] };
    if (json.applied?.length > 0) {
      await refreshWorkspace(acct);
    }
    return json.applied ?? [];
  }, [workspace?.account?.id, authFetch, refreshWorkspace]);

  const createWatchlist = useCallback(
    async (name: string, tickers: string[] = []) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current;
      await authFetch('/api/paper/watchlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: acct, name, tickers }),
      });
      await refreshWorkspace();
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const updateWatchlist = useCallback(
    async (
      id: string,
      patch: Partial<Pick<PaperWatchlist, 'name' | 'tickers' | 'favorites'>>
    ) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current;
      await authFetch(`/api/paper/watchlists/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: acct, ...patch }),
      });
      await refreshWorkspace();
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const deleteWatchlist = useCallback(
    async (id: string) => {
      await authFetch(`/api/paper/watchlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refreshWorkspace();
    },
    [authFetch, refreshWorkspace]
  );

  const createAlert = useCallback(
    async (ticker: string, condition: AlertCondition, threshold: number) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current;
      await authFetch('/api/paper/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: acct, ticker, condition, threshold }),
      });
      await refreshWorkspace();
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const deleteAlert = useCallback(
    async (id: string) => {
      await authFetch(`/api/paper/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refreshWorkspace();
    },
    [authFetch, refreshWorkspace]
  );

  const saveJournal = useCallback(
    async (entry: Partial<JournalEntry>) => {
      const acct = workspace?.account?.id ?? activeAccountIdRef.current;
      await authFetch('/api/paper/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: acct, ...entry }),
      });
      await refreshWorkspace();
    },
    [workspace?.account?.id, authFetch, refreshWorkspace]
  );

  const deleteJournal = useCallback(
    async (id: string) => {
      await authFetch(`/api/paper/journal/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refreshWorkspace();
    },
    [authFetch, refreshWorkspace]
  );

  const loadChartPrefs = useCallback(async () => {
    if (!user) return null;
    const res = await authFetch('/api/paper/chart-prefs');
    if (!res.ok) return null;
    return (await res.json()) as ChartPreferences;
  }, [user, authFetch]);

  const saveChartPrefs = useCallback(
    async (prefs: ChartPreferences) => {
      if (!user) return;
      await authFetch('/api/paper/chart-prefs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prefs),
      });
    },
    [user, authFetch]
  );

  const exportTradingData = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authFetch('/api/paper/profile/export');
      if (!res.ok) return { ok: false, error: 'Unable to export paper trading data.' };
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `northman-paper-trading-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setLastNotice('Paper trading JSON archive exported cleanly.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message || 'Export failed.' };
    }
  }, [authFetch]);

  const searchSecurities = useCallback(
    async (params: {
      q?: string;
      exchange?: string;
      securityType?: 'All' | 'EQUITIES_ONLY' | USSecurityType;
      sector?: string;
      includeDelisted?: boolean;
      limit?: number;
    }) => {
      const qs = new URLSearchParams();
      if (params.q) qs.set('q', params.q);
      if (params.exchange) qs.set('exchange', params.exchange);
      if (params.securityType) qs.set('securityType', params.securityType);
      if (params.sector) qs.set('sector', params.sector);
      if (params.includeDelisted) qs.set('includeDelisted', 'true');
      if (params.limit) qs.set('limit', String(params.limit));
      const res = await authFetch(`/api/paper/securities?${qs.toString()}`);
      if (!res.ok) throw new Error('US Security Master search failed');
      return (await res.json()) as { totalMatching: number; items: USSecurityRecord[] };
    },
    [authFetch]
  );

  const fetchChartBars = useCallback(
    async (ticker: string, timeframe: ChartTimeframe) => {
      const res = await authFetch(
        `/api/paper/chart/${encodeURIComponent(ticker)}?timeframe=${encodeURIComponent(timeframe)}`
      );
      if (!res.ok) throw new Error('Unable to load chart bars');
      return (await res.json()) as PaperChartResponse;
    },
    [authFetch]
  );

  const fetchMarketOverview = useCallback(async () => {
    const res = await authFetch('/api/paper/markets/overview');
    if (!res.ok) throw new Error('Unable to load US market overview');
    return (await res.json()) as PaperMarketOverviewData;
  }, [authFetch]);

  const value = useMemo<PaperTradingContextValue>(
    () => ({
      workspace,
      loading,
      error,
      quotes,
      wsConnected,
      activeTicker,
      setActiveTicker,
      recentTickers,
      switchAccount,
      refreshWorkspace,
      subscribeTickers,
      submitOrder,
      cancelOrder,
      closePosition,
      stepReplayBar,
      createAccount,
      updateAccountSettings,
      resetAccount,
      syncCorporateActions,
      createWatchlist,
      updateWatchlist,
      deleteWatchlist,
      createAlert,
      deleteAlert,
      saveJournal,
      deleteJournal,
      loadChartPrefs,
      saveChartPrefs,
      exportTradingData,
      searchSecurities,
      fetchChartBars,
      fetchMarketOverview,
      fetchQuotes,
      lastNotice,
      clearNotice,
    }),
    [
      workspace,
      loading,
      error,
      quotes,
      wsConnected,
      activeTicker,
      setActiveTicker,
      recentTickers,
      switchAccount,
      refreshWorkspace,
      subscribeTickers,
      submitOrder,
      cancelOrder,
      closePosition,
      stepReplayBar,
      createAccount,
      updateAccountSettings,
      resetAccount,
      syncCorporateActions,
      createWatchlist,
      updateWatchlist,
      deleteWatchlist,
      createAlert,
      deleteAlert,
      saveJournal,
      deleteJournal,
      loadChartPrefs,
      saveChartPrefs,
      exportTradingData,
      searchSecurities,
      fetchChartBars,
      fetchMarketOverview,
      fetchQuotes,
      lastNotice,
      clearNotice,
    ]
  );

  return <PaperTradingContext.Provider value={value}>{children}</PaperTradingContext.Provider>;
}

export function usePaperTrading() {
  const ctx = useContext(PaperTradingContext);
  if (!ctx) throw new Error('usePaperTrading must be used inside PaperTradingProvider');
  return ctx;
}
