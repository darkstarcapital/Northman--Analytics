import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Briefcase,
  Eye,
  FileSearch,
  Globe,
  Landmark,
  Layers,
  Newspaper,
  PieChart,
  Radar,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { useTerminalData } from '../../hooks/useTerminalData';
import {
  fetchGlobalIndexDirectory,
  fetchGlobalStockUniverse,
  fetchIndianIndexDirectory,
  fetchStockUniverse,
} from '../../hooks/useEquityData';
import type { IndianEquitySummary } from '../../types/equity';
import type { GlobalBenchmarkIndex, GlobalSecuritySummary, IndianIndexSummary } from '../../types/global';
import type { MultiAssetSearchHit } from '../../types/multiAsset';
import { formatINR, formatSignedPercent } from '../../utils/formatters';
import { formatCurrencyAmount, formatInrEquivalent } from '../../utils/globalCalculations';

interface SearchEntry {
  id: string;
  group:
    | 'NorthMan AI'
    | 'Indices'
    | 'Indian Equities'
    | 'Global Equities'
    | 'Mutual Funds'
    | 'ETFs'
    | 'Debt Securities'
    | 'Market News'
    | 'Workspaces';
  title: string;
  subtitle: string;
  rightText?: string;
  rightSubtext?: string;
  rightTone?: 'green' | 'red' | 'neutral';
  to: string;
  navState?: unknown;
  icon: React.ReactNode;
}

export function CommandPalette() {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    indices,
    allConstituents,
    news,
    workspace,
  } = useTerminalData();
  const [query, setQuery] = useState('');
  const [remoteIndiaStocks, setRemoteIndiaStocks] = useState<IndianEquitySummary[]>([]);
  const [remoteGlobalStocks, setRemoteGlobalStocks] = useState<GlobalSecuritySummary[]>([]);
  const [remoteMultiAsset, setRemoteMultiAsset] = useState<MultiAssetSearchHit[]>([]);
  const [indianIndexCatalog, setIndianIndexCatalog] = useState<IndianIndexSummary[]>([]);
  const [globalIndexCatalog, setGlobalIndexCatalog] = useState<GlobalBenchmarkIndex[]>([]);
  const [searchingStocks, setSearchingStocks] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setRemoteIndiaStocks([]);
      setRemoteGlobalStocks([]);
      setRemoteMultiAsset([]);
      setTimeout(() => inputRef.current?.focus(), 20);
      if (indianIndexCatalog.length === 0) {
        fetchIndianIndexDirectory()
          .then((res) => setIndianIndexCatalog(res.items))
          .catch(() => {});
      }
      if (globalIndexCatalog.length === 0) {
        fetchGlobalIndexDirectory()
          .then((res) => setGlobalIndexCatalog(res.items))
          .catch(() => {});
      }
    }
  }, [commandPaletteOpen, indianIndexCatalog.length, globalIndexCatalog.length]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCommandPaletteOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const clean = query.trim();
    if (clean.length < 2) {
      setRemoteIndiaStocks([]);
      setRemoteGlobalStocks([]);
      setRemoteMultiAsset([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchingStocks(true);
      Promise.allSettled([
        fetchStockUniverse({ q: clean, pageSize: 6 }, controller.signal),
        fetchGlobalStockUniverse({ q: clean, pageSize: 6 }, controller.signal),
        fetch(`/api/multi-asset/search?q=${encodeURIComponent(clean)}&limit=12`, { signal: controller.signal }).then((r) =>
          r.ok ? (r.json() as Promise<{ items: MultiAssetSearchHit[] }>) : { items: [] }
        ),
      ])
        .then(([indiaRes, globalRes, maRes]) => {
          if (indiaRes.status === 'fulfilled') setRemoteIndiaStocks(indiaRes.value.items);
          if (globalRes.status === 'fulfilled') setRemoteGlobalStocks(globalRes.value.items);
          if (maRes.status === 'fulfilled') setRemoteMultiAsset(maRes.value.items ?? []);
        })
        .finally(() => setSearchingStocks(false));
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [commandPaletteOpen, query]);

  const entries = useMemo<SearchEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const numFmt = workspace.settings.numberFormat;

    const workspaces: SearchEntry[] = [
      { id: 'ws-overview', group: 'Workspaces', title: 'Terminal Overview', subtitle: 'Market overview, proprietary indices & pulse', to: '/', icon: <Activity className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-indian', group: 'Workspaces', title: 'Indian Markets Overview', subtitle: 'NIFTY 50, SENSEX, breadth & sector performance', to: '/markets', icon: <TrendingUp className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-india-indices', group: 'Workspaces', title: 'Indian Index Explorer', subtitle: 'All NSE/BSE Broad, Sectoral, Thematic, Strategy & VIX indices', to: '/markets?tab=indices', icon: <Layers className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-all-stocks', group: 'Workspaces', title: 'All Listed Indian Stocks (NSE & BSE)', subtitle: 'Complete 5,500+ company directory & screener', to: '/markets?tab=stocks', icon: <TrendingUp className="h-4 w-4 text-nm-blue" /> },
      { id: 'ws-industries', group: 'Workspaces', title: 'Industries Explorer', subtitle: 'Macro Sector → Sector → Industry → Basic Industry', to: '/markets?tab=industries', icon: <Layers className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-global', group: 'Workspaces', title: 'International Markets (US, Europe, Asia)', subtitle: 'Global equities with native currency + indicative INR', to: '/markets?region=global', icon: <Globe className="h-4 w-4 text-nm-blue" /> },
      { id: 'ws-indices', group: 'Workspaces', title: 'Explore NorthMan Indices', subtitle: 'Compare Defense, Bank & IT benchmarks', to: '/indices', icon: <Layers className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-research', group: 'Workspaces', title: 'Company Research', subtitle: 'Financial statements, ratios, valuation & peers', to: '/research', icon: <FileSearch className="h-4 w-4 text-nm-blue" /> },
      { id: 'ws-shark-lens', group: 'Workspaces', title: 'Shark Lens (Institutional Intelligence)', subtitle: 'Follow Institutional Capital: FII/DII, 13F, Bulk Deals & Mutual Funds', to: '/shark-lens', icon: <Radar className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-analytics', group: 'Workspaces', title: 'Analytics', subtitle: 'Index & peer comparison analytics', to: '/analytics', icon: <BarChart3 className="h-4 w-4 text-nm-blue" /> },
      { id: 'ws-riskray', group: 'Workspaces', title: 'RiskRay Intelligence', subtitle: 'Multi-asset investment risk models', to: '/riskray', icon: <ShieldAlert className="h-4 w-4 text-nm-amber" /> },
      { id: 'ws-northman-ai', group: 'Workspaces', title: 'NorthMan AI Analyst', subtitle: 'Multi-asset financial intelligence analyst', to: '/ai', icon: <Sparkles className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-ai-overview', group: 'Workspaces', title: 'Asset Intelligence Overview', subtitle: 'Mutual Funds, ETFs, Debt ISINs & Yield Curves', to: '/asset-intelligence', icon: <Layers className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-ai-mf', group: 'Workspaces', title: 'Mutual Fund Research', subtitle: '14,000+ AMFI schemes, NAV analytics & comparator', to: '/asset-intelligence/mutual-funds', icon: <PieChart className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-ai-etf', group: 'Workspaces', title: 'ETF Research', subtitle: 'Market Price vs NAV, tracking error & liquidity', to: '/asset-intelligence/etfs', icon: <BarChart3 className="h-4 w-4 text-nm-blue" /> },
      { id: 'ws-ai-debt', group: 'Workspaces', title: 'Debt Securities (ISIN Master)', subtitle: 'G-Secs, T-Bills, SDLs, NCDs & YTM calculator', to: '/asset-intelligence/debt', icon: <Landmark className="h-4 w-4 text-nm-amber" /> },
      { id: 'ws-ai-fi', group: 'Workspaces', title: 'Fixed Income Analytics', subtitle: 'RBI rates, US Treasury yield curves & duration builder', to: '/asset-intelligence/fixed-income', icon: <TrendingUp className="h-4 w-4 text-nm-green" /> },
      { id: 'ws-portfolio', group: 'Workspaces', title: 'Portfolio', subtitle: 'Holdings valuation & allocation tracker', to: '/portfolio', icon: <Briefcase className="h-4 w-4 text-nm-text-secondary" /> },
      { id: 'ws-watchlist', group: 'Workspaces', title: 'Watchlist', subtitle: 'Custom equity monitoring lists', to: '/watchlist', icon: <Eye className="h-4 w-4 text-nm-text-secondary" /> },
      { id: 'ws-news', group: 'Workspaces', title: 'Market News', subtitle: 'Financial newsroom & category wire', to: '/news', icon: <Newspaper className="h-4 w-4 text-nm-text-secondary" /> },
      { id: 'ws-settings', group: 'Workspaces', title: 'Settings', subtitle: 'Theme, currency display, formatting & defaults', to: '/settings', icon: <Settings className="h-4 w-4 text-nm-text-secondary" /> },
      { id: 'ws-paper-terminal', group: 'Workspaces', title: 'Paper Trading (US Simulator)', subtitle: 'Simulate US stocks, orders, indicators & Bar Replay (Google Sign-In)', to: '/paper/terminal', icon: <TrendingUp className="h-4 w-4 text-nm-green" /> },
    ];

    const nmIndexEntries: SearchEntry[] = Object.values(indices).map((idx) => ({
      id: `idx-${idx.id}`,
      group: 'Indices',
      title: idx.name,
      subtitle: `${idx.constituentCount} constituents · NorthMan Proprietary`,
      rightText: `${formatSignedPercent(idx.changePercent)}`,
      rightTone: idx.changePercent >= 0 ? 'green' : 'red',
      to: `/index/${idx.id}`,
      icon: <Layers className="h-4 w-4 text-nm-green" />,
    }));

    const marketIndexEntries: SearchEntry[] = indianIndexCatalog
      .filter((i) => !i.isNorthManProprietary)
      .map((i) => ({
        id: `in-idx-${i.slug}`,
        group: 'Indices',
        title: i.name,
        subtitle: `${i.exchange} · ${i.category} · ${i.returnType}`,
        rightText:
          i.lastValue !== null
            ? `${i.lastValue.toFixed(2)}${i.changePercent !== null ? ` (${formatSignedPercent(i.changePercent)})` : ''}`
            : undefined,
        rightTone: i.changePercent === null ? 'neutral' : i.changePercent >= 0 ? 'green' : 'red',
        to: `/markets/indices/${encodeURIComponent(i.slug)}`,
        icon: <Layers className="h-4 w-4 text-nm-blue" />,
      }));

    const globalIndexEntries: SearchEntry[] = globalIndexCatalog.map((g) => ({
      id: `gl-idx-${g.id}`,
      group: 'Indices',
      title: `${g.symbol} — ${g.name}`,
      subtitle: `${g.country} · ${g.currency} · ${g.provider ?? 'Global Benchmark'}`,
      rightText:
        g.value !== null
          ? `${g.value.toFixed(2)}${g.changePercent !== null ? ` (${formatSignedPercent(g.changePercent)})` : ''}`
          : undefined,
      rightTone: g.changePercent === null ? 'neutral' : g.changePercent >= 0 ? 'green' : 'red',
      to: `/global/indices/${encodeURIComponent(g.id)}`,
      icon: <Globe className="h-4 w-4 text-nm-blue" />,
    }));

    const localStockEntries: SearchEntry[] = allConstituents.map((c) => ({
      id: `stk-${c.indexId}-${c.symbol}`,
      group: 'Indian Equities',
      title: `${c.symbol} — ${c.name}`,
      subtitle: `${c.category} · ${c.sector}`,
      rightText: `${formatINR(c.price, 2, numFmt)} (${formatSignedPercent(c.changePercent)})`,
      rightTone: c.changePercent >= 0 ? 'green' : 'red',
      to: `/stocks/${encodeURIComponent(c.symbol)}`,
      icon: <TrendingUp className="h-4 w-4 text-nm-blue" />,
    }));

    const remoteIndiaEntries: SearchEntry[] = remoteIndiaStocks.map((s) => {
      const pct = s.changePercent;
      return {
        id: `uni-in-${s.isin}`,
        group: 'Indian Equities',
        title: `${s.primarySymbol} — ${s.name}`,
        subtitle: `${s.exchanges === 'Both' ? 'NSE·BSE' : s.exchanges}${s.bseCode ? ` (${s.bseCode})` : ''} · ${s.industry}`,
        rightText:
          s.price !== null
            ? `${formatINR(s.price, 2, numFmt)}${pct !== null ? ` (${formatSignedPercent(pct)})` : ''}`
            : s.marketSegment,
        rightTone: pct === null ? 'neutral' : pct >= 0 ? 'green' : 'red',
        to: `/stocks/${encodeURIComponent(s.primarySymbol)}`,
        icon: <TrendingUp className="h-4 w-4 text-nm-green" />,
      };
    });

    const remoteGlobalEntries: SearchEntry[] = remoteGlobalStocks.map((g) => {
      const pct = g.changePercent;
      return {
        id: `uni-gl-${g.id}`,
        group: 'Global Equities',
        title: `${g.displayTicker} — ${g.name}`,
        subtitle: `${g.exchange} · ${g.country} · ${g.currency}`,
        rightText:
          g.price !== null
            ? `${formatCurrencyAmount(g.price, g.currency, numFmt)}${pct !== null ? ` (${formatSignedPercent(pct)})` : ''}`
            : g.currency,
        rightSubtext: g.priceInr !== null ? formatInrEquivalent(g.priceInr, numFmt) : undefined,
        rightTone: pct === null ? 'neutral' : pct >= 0 ? 'green' : 'red',
        to: `/global/stocks/${encodeURIComponent(g.symbol)}`,
        icon: <Globe className="h-4 w-4 text-nm-blue" />,
      };
    });

    const newsEntries: SearchEntry[] = news.slice(0, 20).map((a) => ({
      id: `news-${a.id}`,
      group: 'Market News',
      title: a.title,
      subtitle: `${a.source} · ${a.category}`,
      to: `/news?q=${encodeURIComponent(a.title.slice(0, 32))}`,
      icon: <Newspaper className="h-4 w-4 text-nm-text-secondary" />,
    }));

    if (!q) {
      return [...nmIndexEntries, ...workspaces.slice(0, 8), ...localStockEntries.slice(0, 4)];
    }

    const filteredNonRemote = [
      ...nmIndexEntries,
      ...marketIndexEntries,
      ...globalIndexEntries,
      ...workspaces,
      ...newsEntries,
    ].filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        e.group.toLowerCase().includes(q)
    );

    const seenIndia = new Set(remoteIndiaEntries.map((r) => r.to));
    const localMatchingStocks = localStockEntries.filter(
      (e) =>
        !seenIndia.has(e.to) &&
        (e.title.toLowerCase().includes(q) || e.subtitle.toLowerCase().includes(q))
    );

    const multiAssetEntries: SearchEntry[] = remoteMultiAsset
      .filter((m) => m.assetClass !== 'equity')
      .map((m) => ({
        id: m.id,
        group:
          m.assetClass === 'mutual_fund'
            ? 'Mutual Funds'
            : m.assetClass === 'etf'
              ? 'ETFs'
              : 'Debt Securities',
        title: m.title,
        subtitle: m.subtitle,
        rightText: m.metricRight ?? undefined,
        rightSubtext: m.metricSub ?? undefined,
        rightTone: m.tone,
        to: m.route,
        icon:
          m.assetClass === 'mutual_fund' ? (
            <PieChart className="h-4 w-4 text-nm-green" />
          ) : m.assetClass === 'etf' ? (
            <BarChart3 className="h-4 w-4 text-nm-blue" />
          ) : (
            <Landmark className="h-4 w-4 text-nm-amber" />
          ),
      }));

    const askAiEntry: SearchEntry[] =
      query.trim().length >= 2
        ? [
            {
              id: 'ask-northman-ai-dynamic',
              group: 'NorthMan AI',
              title: `Ask NorthMan AI: "${query.trim()}"`,
              subtitle: 'Investigate with live quotes, AMFI/debt engines, RiskRay, Shark Lens & web grounding',
              rightText: 'Analyze →',
              rightTone: 'green',
              to: '/ai',
              navState: { autoPrompt: query.trim(), freshThread: true },
              icon: <Sparkles className="h-4 w-4 text-nm-green" />,
            },
          ]
        : [];

    return [
      ...askAiEntry,
      ...multiAssetEntries,
      ...remoteGlobalEntries,
      ...remoteIndiaEntries,
      ...localMatchingStocks,
      ...filteredNonRemote,
    ].slice(0, 26);
  }, [query, indices, indianIndexCatalog, globalIndexCatalog, allConstituents, remoteIndiaStocks, remoteGlobalStocks, remoteMultiAsset, news, workspace.settings.numberFormat]);

  if (!commandPaletteOpen) return null;

  const grouped = new Map<SearchEntry['group'], SearchEntry[]>();
  for (const item of entries) {
    const arr = grouped.get(item.group) ?? [];
    arr.push(item);
    grouped.set(item.group, arr);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-4 sm:pt-16 px-3 sm:px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Global terminal search"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-lg border border-nm-border bg-nm-bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-nm-border-subtle px-3.5 sm:px-4 py-2.5 sm:py-3 bg-nm-bg-secondary">
          <Search className="h-4 w-4 text-nm-text-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Equities, Mutual Funds, ETFs (NIFTYBEES), or Debt ISINs..."
            aria-label="Search terminal"
            className="w-full bg-transparent text-base sm:text-sm text-nm-text-primary placeholder:text-nm-text-muted focus:outline-none"
          />
          {searchingStocks && (
            <span className="text-[10px] font-mono text-nm-text-muted shrink-0">Syncing...</span>
          )}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(false)}
            aria-label="Close search"
            className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center rounded p-1 text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[68dvh] sm:max-h-[420px] overflow-y-auto p-2 space-y-3">
          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-nm-text-muted">
              No matching companies, indices, news, or terminal sections found.
            </div>
          ) : (
            Array.from(grouped.entries()).map(([groupName, items]) => (
              <div key={groupName}>
                <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-nm-text-muted">
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCommandPaletteOpen(false);
                        navigate(item.to, item.navState ? { state: item.navState } : undefined);
                      }}
                      className="flex w-full min-h-[44px] items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-nm-bg-elevated cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0">{item.icon}</span>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium text-nm-text-primary">
                            {item.title}
                          </div>
                          <div className="truncate text-[11px] text-nm-text-muted">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      {item.rightText && (
                        <div className="shrink-0 text-right font-mono tabular-nums">
                          <div
                            className={`text-xs ${
                              item.rightTone === 'green'
                                ? 'text-nm-green'
                                : item.rightTone === 'red'
                                  ? 'text-nm-red'
                                  : 'text-nm-text-secondary'
                            }`}
                          >
                            {item.rightText}
                          </div>
                          {item.rightSubtext && (
                            <div className="text-[10px] text-nm-text-muted">{item.rightSubtext}</div>
                          )}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-nm-border-subtle bg-nm-bg-secondary px-4 py-2 text-[11px] text-nm-text-muted">
          <span>Searches 5,500+ Indian &amp; 10,000+ Global equities</span>
          <span className="hidden sm:inline font-mono">ESC to close · ⌘K to toggle</span>
        </div>
      </div>
    </div>
  );
}
