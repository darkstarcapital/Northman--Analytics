import { useCallback, useEffect, useState } from 'react';
import type {
  PortfolioHoldingInput,
  TerminalSettings,
  WatchlistGroup,
} from '../types/terminal';
import {
  applyThemeToDocument,
  isValidThemePreference,
  persistThemePreferenceLocally,
  readStoredThemePreference,
} from '../utils/theme';

const WATCHLIST_KEY = 'northman_watchlists_v1';
const PORTFOLIO_KEY = 'northman_portfolio_v1';
const SETTINGS_KEY = 'northman_settings_v1';

const DEFAULT_WATCHLISTS: WatchlistGroup[] = [
  {
    id: 'core',
    name: 'Core India Focus',
    symbols: ['HAL', 'BEL', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS'],
  },
  {
    id: 'defence-leaders',
    name: 'Defence Watch',
    symbols: ['HAL', 'BEL', 'BDL', 'MAZDOCK', 'COCHINSHIP', 'DATAPATTNS'],
  },
];

const DEFAULT_SETTINGS: TerminalSettings = {
  theme: 'dark',
  numberFormat: 'indian',
  currencyDisplay: 'both',
  sidebarCollapsedDefault: false,
  defaultTimeframe: '1Y',
  autoRefreshNews: true,
  compactTables: false,
  reducedMotion: false,
  textScale: 'standard',
};

function safeLoad<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    if (
      typeof fallback === 'object' &&
      fallback !== null &&
      !Array.isArray(fallback) &&
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      return { ...fallback, ...parsed };
    }
    return parsed;
  } catch {
    return fallback;
  }
}

export function useLocalWorkspace() {
  const [watchlists, setWatchlists] = useState<WatchlistGroup[]>(DEFAULT_WATCHLISTS);
  const [holdings, setHoldings] = useState<PortfolioHoldingInput[]>([]);
  const [settings, setSettings] = useState<TerminalSettings>(DEFAULT_SETTINGS);
  const [storageHydrated, setStorageHydrated] = useState(false);

  useEffect(() => {
    setWatchlists(safeLoad<WatchlistGroup[]>(WATCHLIST_KEY, DEFAULT_WATCHLISTS));
    setHoldings(safeLoad<PortfolioHoldingInput[]>(PORTFOLIO_KEY, []));
    const loaded = safeLoad<TerminalSettings>(SETTINGS_KEY, DEFAULT_SETTINGS);
    const storedTheme = readStoredThemePreference();
    setSettings({
      ...loaded,
      theme: isValidThemePreference(loaded.theme) ? loaded.theme : storedTheme,
    });
    setStorageHydrated(true);
  }, []);

  useEffect(() => {
    if (!storageHydrated) return;
    try {
      window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlists));
    } catch {
      // Ignore storage quota issues
    }
  }, [watchlists, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    try {
      window.localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(holdings));
    } catch {
      // Ignore storage quota issues
    }
  }, [holdings, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    const themePref = isValidThemePreference(settings.theme) ? settings.theme : 'dark';
    persistThemePreferenceLocally(themePref);
    applyThemeToDocument(themePref);

    if (themePref !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemChange = () => {
      applyThemeToDocument('system');
    };
    mediaQuery.addEventListener('change', handleSystemChange);
    return () => {
      mediaQuery.removeEventListener('change', handleSystemChange);
    };
  }, [settings.theme, storageHydrated]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
    root.dataset.textScale = settings.textScale === 'large' ? 'large' : 'standard';
    root.dataset.density = settings.compactTables ? 'compact' : 'comfortable';
  }, [settings.reducedMotion, settings.textScale, settings.compactTables]);

  const addSymbolToWatchlist = useCallback((groupId: string, symbol: string) => {
    setWatchlists((prev) =>
      prev.map((g) =>
        g.id === groupId && !g.symbols.includes(symbol)
          ? { ...g, symbols: [...g.symbols, symbol] }
          : g
      )
    );
  }, []);

  const removeSymbolFromWatchlist = useCallback((groupId: string, symbol: string) => {
    setWatchlists((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? { ...g, symbols: g.symbols.filter((s) => s !== symbol) }
          : g
      )
    );
  }, []);

  const createWatchlistGroup = useCallback((name: string) => {
    const clean = name.trim();
    if (!clean) return null;
    const id = `${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const next: WatchlistGroup = { id, name: clean, symbols: [] };
    setWatchlists((prev) => [...prev, next]);
    return id;
  }, []);

  const deleteWatchlistGroup = useCallback((groupId: string) => {
    setWatchlists((prev) => (prev.length > 1 ? prev.filter((g) => g.id !== groupId) : prev));
  }, []);

  const addHolding = useCallback(
    (input: Omit<PortfolioHoldingInput, 'id' | 'addedAt'>) => {
      const next: PortfolioHoldingInput = {
        ...input,
        id: `${input.symbol}-${Date.now().toString(36)}`,
        addedAt: new Date().toISOString(),
      };
      setHoldings((prev) => [next, ...prev]);
    },
    []
  );

  const removeHolding = useCallback((id: string) => {
    setHoldings((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const updateSettings = useCallback((patch: Partial<TerminalSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetPreferencesOnly = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const resetLocalWorkspace = useCallback(() => {
    setWatchlists(DEFAULT_WATCHLISTS);
    setHoldings([]);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  return {
    watchlists,
    holdings,
    settings,
    addSymbolToWatchlist,
    removeSymbolFromWatchlist,
    createWatchlistGroup,
    deleteWatchlistGroup,
    addHolding,
    removeHolding,
    updateSettings,
    resetPreferencesOnly,
    resetLocalWorkspace,
  };
}
