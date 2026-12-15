import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
import { useLocalWorkspace } from './useLocalWorkspace';
import { useAuth } from './useAuth';
import { getUserAppearanceTheme, syncUserAppearanceTheme } from '../lib/firebase';
import { useRef } from 'react';
import { useSsrData } from '../context/SsrDataContext';

const DETERMINISTIC_SEED_TIMESTAMP = NORTHMAN_INDICES_SEED.defense.lastUpdated;

interface TerminalContextValue {
  indices: Record<IndexId, NorthManIndexData>;
  tickers: MarketTickerItem[];
  allConstituents: Constituent[];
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

const TerminalContext = createContext<TerminalContextValue | null>(null);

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
        setFeedStatus(overviewData.feedStatus ?? 'snapshot');
        setMarketOpenIndia(Boolean(overviewData.marketOpenIndia));
        setLastUpdated(overviewData.lastUpdated ?? new Date().toISOString());
      }

      if (indicesRes.ok) {
        const indicesData = (await indicesRes.json()) as Record<IndexId, NorthManIndexData>;
        if (indicesData.defense && indicesData.bank && indicesData.it) {
          setIndices(indicesData);
        }
      } else if (!silent) {
        setIndicesError(`Index API returned HTTP ${indicesRes.status}. Showing last verified reference snapshot.`);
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

  const allConstituents: Constituent[] = [
    ...indices.defense.constituents,
    ...indices.bank.constituents,
    ...indices.it.constituents,
  ].length > 0
    ? [
        ...indices.defense.constituents,
        ...indices.bank.constituents,
        ...indices.it.constituents,
      ]
    : ALL_CONSTITUENTS;

  return (
    <TerminalContext.Provider
      value={{
        indices,
        tickers,
        allConstituents,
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
