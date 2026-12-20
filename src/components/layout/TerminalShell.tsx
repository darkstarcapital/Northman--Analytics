import React, { useMemo, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Eye,
  FileSearch,
  Globe,
  GraduationCap,
  Info,
  Landmark,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  Newspaper,
  PieChart,
  Radar,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { useTerminalData } from '../../hooks/useTerminalData';
import { useAuth } from '../../hooks/useAuth';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { formatTimestampIST } from '../../utils/formatters';
import { cn } from '../../utils/cn';
import { FeedStatusLabel } from '../ui/StatusText';
import { CommandPalette } from '../ui/CommandPalette';

const NORTHMAN_LOGO_SRC = '/assets/aistudio/northman-analytics-icon-color-2048---2_dda8babc.png';
import { LiveMarketTicker } from '../ui/LiveMarketTicker';
import { DesktopFooter } from './DesktopFooter';
import { AppInstallModal } from './AppInstallModal';
import { OfflineIndicator } from './OfflineIndicator';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  badge?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { label: 'Terminal Overview', to: '/', icon: <Activity className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Markets',
    items: [
      { label: 'Indian Markets', to: '/markets', icon: <TrendingUp className="h-4 w-4" /> },
      { label: 'International Markets', to: '/markets?region=global', icon: <Globe className="h-4 w-4" /> },
      { label: 'Market News', to: '/news', icon: <Newspaper className="h-4 w-4" /> },
    ],
  },
  {
    title: 'NorthMan Indices',
    items: [
      { label: 'Defense Index', to: '/index/defense', icon: <Shield className="h-4 w-4" /> },
      { label: 'Bank Index', to: '/index/bank', icon: <Landmark className="h-4 w-4" /> },
      { label: 'IT Index', to: '/index/it', icon: <Cpu className="h-4 w-4" /> },
      { label: 'Explore Indices', to: '/indices', icon: <Layers className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Research & Intelligence',
    items: [
      { label: 'Company Research', to: '/research', icon: <FileSearch className="h-4 w-4" /> },
      { label: 'Shark Lens', to: '/shark-lens', icon: <Radar className="h-4 w-4" /> },
      { label: 'Analytics', to: '/analytics', icon: <BarChart3 className="h-4 w-4" /> },
      { label: 'RiskRay', to: '/riskray', icon: <ShieldAlert className="h-4 w-4" />, badge: 'Beta' },
      { label: 'NorthMan AI', to: '/ai', icon: <Sparkles className="h-4 w-4" />, badge: 'AI' },
      { label: 'Learning', to: '/learning', icon: <GraduationCap className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Asset Intelligence',
    items: [
      { label: 'Asset Overview', to: '/asset-intelligence', icon: <Layers className="h-4 w-4" /> },
      { label: 'Mutual Funds', to: '/asset-intelligence/mutual-funds', icon: <PieChart className="h-4 w-4" /> },
      { label: 'ETF Research', to: '/asset-intelligence/etfs', icon: <BarChart3 className="h-4 w-4" /> },
      { label: 'Debt Securities', to: '/asset-intelligence/debt', icon: <Landmark className="h-4 w-4" /> },
      { label: 'Fixed Income', to: '/asset-intelligence/fixed-income', icon: <TrendingUp className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { label: 'Portfolio', to: '/portfolio', icon: <Briefcase className="h-4 w-4" /> },
      { label: 'Watchlist', to: '/watchlist', icon: <Eye className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Paper Trading',
    items: [
      { label: 'Paper Trading', to: '/paper/terminal', icon: <CandlestickChart className="h-4 w-4" />, badge: 'Sim' },
    ],
  },
  {
    title: 'System',
    items: [
      { label: 'Settings', to: '/settings', icon: <Settings className="h-4 w-4" /> },
    ],
  },
];

const RESEARCH_PRIMARY_ITEMS: {
  label: string;
  subtitle: string;
  to: string;
  icon: React.ReactNode;
  badge?: string;
}[] = [
  {
    label: 'Company Research',
    subtitle: 'Fundamentals, statements & peer comparison',
    to: '/research',
    icon: <FileSearch className="h-[18px] w-[18px] text-nm-blue" />,
  },
  {
    label: 'RiskRay',
    subtitle: 'Structured multi-factor risk framework',
    to: '/riskray',
    icon: <ShieldAlert className="h-[18px] w-[18px] text-nm-amber" />,
    badge: 'Beta',
  },
  {
    label: 'Shark Lens',
    subtitle: 'Institutional ownership, flows & 13F filings',
    to: '/shark-lens',
    icon: <Radar className="h-[18px] w-[18px] text-nm-green" />,
  },
  {
    label: 'Asset Intelligence',
    subtitle: 'Multi-asset hub across funds, ETFs & debt',
    to: '/asset-intelligence',
    icon: <Layers className="h-[18px] w-[18px] text-nm-blue" />,
  },
];

const RESEARCH_ASSET_ITEMS: {
  label: string;
  to: string;
  icon: React.ReactNode;
}[] = [
  {
    label: 'Mutual Funds',
    to: '/asset-intelligence/mutual-funds',
    icon: <PieChart className="h-4 w-4 text-nm-green" />,
  },
  {
    label: 'ETF Research',
    to: '/asset-intelligence/etfs',
    icon: <BarChart3 className="h-4 w-4 text-nm-blue" />,
  },
  {
    label: 'Debt Securities',
    to: '/asset-intelligence/debt',
    icon: <Landmark className="h-4 w-4 text-nm-amber" />,
  },
  {
    label: 'Fixed Income',
    to: '/asset-intelligence/fixed-income',
    icon: <TrendingUp className="h-4 w-4 text-nm-green" />,
  },
];

const RESEARCH_SECONDARY_ITEMS: {
  label: string;
  subtitle: string;
  to: string;
  icon: React.ReactNode;
  badge?: string;
}[] = [
  {
    label: 'Analytics',
    subtitle: 'Weights & valuation',
    to: '/analytics',
    icon: <BarChart3 className="h-4 w-4 text-nm-blue" />,
  },
  {
    label: 'NorthMan AI',
    subtitle: 'Research analyst',
    to: '/ai',
    icon: <Sparkles className="h-4 w-4 text-nm-green" />,
    badge: 'AI',
  },
];

const MORE_SHEET_SECTIONS: {
  title: string;
  items: { label: string; subtitle: string; to: string; icon: React.ReactNode; badge?: string }[];
}[] = [
  {
    title: 'Discover & Learning',
    items: [
      {
        label: 'NorthMan Indices',
        subtitle: 'Explore all benchmarks',
        to: '/indices',
        icon: <Layers className="h-4 w-4 text-nm-green" />,
      },
      {
        label: 'International Markets',
        subtitle: 'US, Europe & APAC',
        to: '/markets?region=global',
        icon: <Globe className="h-4 w-4 text-nm-blue" />,
      },
      {
        label: 'Learning Academy',
        subtitle: 'Video-first finance lessons',
        to: '/learning',
        icon: <GraduationCap className="h-4 w-4 text-nm-blue" />,
      },
      {
        label: 'NorthMan AI',
        subtitle: 'Financial intelligence analyst',
        to: '/ai',
        icon: <Sparkles className="h-4 w-4 text-nm-green" />,
        badge: 'AI',
      },
    ],
  },
  {
    title: 'Workspace & Trading',
    items: [
      {
        label: 'Paper Trading',
        subtitle: 'US equity simulator',
        to: '/paper/terminal',
        icon: <CandlestickChart className="h-4 w-4 text-nm-green" />,
        badge: 'Sim',
      },
      {
        label: 'Portfolio',
        subtitle: 'Holdings & P&L',
        to: '/portfolio',
        icon: <Briefcase className="h-4 w-4 text-nm-green" />,
      },
      {
        label: 'Watchlist',
        subtitle: 'Tracked stocks',
        to: '/watchlist',
        icon: <Eye className="h-4 w-4 text-nm-green" />,
      },
      {
        label: 'Settings',
        subtitle: 'Theme, format & defaults',
        to: '/settings',
        icon: <Settings className="h-4 w-4 text-nm-text-secondary" />,
      },
    ],
  },
  {
    title: 'About & Trust',
    items: [
      {
        label: 'About NorthMan',
        subtitle: 'Mission, MSME & platform',
        to: '/about',
        icon: <Info className="h-4 w-4 text-nm-green" />,
      },
      {
        label: 'Methodology',
        subtitle: 'Indices & data standards',
        to: '/methodology',
        icon: <BookOpen className="h-4 w-4 text-nm-blue" />,
      },
    ],
  },
];

const MORE_TRUST_LINKS: { label: string; to: string }[] = [
  { label: 'Legal Center', to: '/legal' },
  { label: 'Terms of Use', to: '/terms' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Risk Disclosure', to: '/risk-disclosure' },
  { label: 'AI Disclosure', to: '/legal/ai-disclosure' },
  { label: 'Cookies & Storage', to: '/legal/cookies' },
  { label: 'Market Data Notice', to: '/legal/market-data' },
  { label: 'Privacy Rights', to: '/legal/privacy-rights' },
  { label: 'Editorial Standards', to: '/editorial-standards' },
  { label: 'Contact', to: '/contact' },
];

const ROUTE_BREADCRUMBS: Record<string, string[]> = {
  '/': ['Overview', 'Terminal Overview'],
  '/about': ['Platform', 'About NorthMan'],
  '/contact': ['Platform', 'Contact'],
  '/legal': ['Legal', 'Legal Center'],
  '/privacy': ['Legal', 'Privacy Policy'],
  '/terms': ['Legal', 'Terms of Use'],
  '/risk-disclosure': ['Legal', 'Risk Disclosure'],
  '/legal/ai-disclosure': ['Legal', 'AI Disclosure'],
  '/legal/cookies': ['Legal', 'Cookies & Storage'],
  '/legal/market-data': ['Legal', 'Market Data Notice'],
  '/legal/privacy-rights': ['Legal', 'Privacy Rights'],
  '/methodology': ['Platform', 'Methodology'],
  '/editorial-standards': ['Platform', 'Editorial Standards'],
  '/markets': ['Markets', 'Market Monitor'],
  '/news': ['Markets', 'Market News'],
  '/indices': ['NorthMan Indices', 'Explore Indices'],
  '/index/defense': ['NorthMan Indices', 'Defense Index'],
  '/index/bank': ['NorthMan Indices', 'Bank Index'],
  '/index/it': ['NorthMan Indices', 'IT Index'],
  '/research': ['Research & Intelligence', 'Company Research'],
  '/shark-lens': ['Research & Intelligence', 'Shark Lens'],
  '/analytics': ['Research & Intelligence', 'Analytics'],
  '/riskray': ['Research & Intelligence', 'RiskRay'],
  '/ai': ['Research & Intelligence', 'NorthMan AI'],
  '/learning': ['Research & Intelligence', 'Learning Academy'],
  '/asset-intelligence': ['Asset Intelligence', 'Multi-Asset Overview'],
  '/asset-intelligence/mutual-funds': ['Asset Intelligence', 'Mutual Funds'],
  '/asset-intelligence/etfs': ['Asset Intelligence', 'ETF Research'],
  '/asset-intelligence/debt': ['Asset Intelligence', 'Debt Securities'],
  '/asset-intelligence/fixed-income': ['Asset Intelligence', 'Fixed Income Analytics'],
  '/portfolio': ['Workspace', 'Portfolio'],
  '/watchlist': ['Workspace', 'Watchlist'],
  '/settings': ['System', 'Settings'],
  '/paper/terminal': ['Paper Trading', 'Trading Terminal'],
  '/paper/markets': ['Paper Trading', 'US Market Overview'],
  '/paper/watchlists': ['Paper Trading', 'US Watchlists & Alerts'],
  '/paper/orders': ['Paper Trading', 'Orders'],
  '/paper/positions': ['Paper Trading', 'Positions'],
  '/paper/holdings': ['Paper Trading', 'Holdings & Valuation'],
  '/paper/analytics': ['Paper Trading', 'Portfolio Analytics'],
  '/paper/history': ['Paper Trading', 'Trade & Ledger History'],
  '/paper/journal': ['Paper Trading', 'Trading Journal'],
  '/paper/account': ['Paper Trading', 'Account & Settings'],
};

const RESEARCH_PATHS = [
  '/research',
  '/riskray',
  '/shark-lens',
  '/analytics',
  '/asset-intelligence',
];

const MORE_PATHS = [
  '/about',
  '/contact',
  '/legal',
  '/privacy',
  '/terms',
  '/risk-disclosure',
  '/legal/ai-disclosure',
  '/legal/cookies',
  '/legal/market-data',
  '/legal/privacy-rights',
  '/methodology',
  '/editorial-standards',
  '/ai',
  '/learning',
  '/indices',
  '/portfolio',
  '/watchlist',
  '/settings',
  '/paper/terminal',
  '/paper/markets',
  '/paper/watchlists',
  '/paper/orders',
  '/paper/positions',
  '/paper/holdings',
  '/paper/analytics',
  '/paper/history',
  '/paper/journal',
  '/paper/account',
];

export function TerminalShell({ children }: { children: React.ReactNode }) {
  const {
    feedStatus,
    lastUpdated,
    refreshMarketData,
    refreshNews,
    indicesLoading,
    indicesError,
    newsStatus,
    news,
    setCommandPaletteOpen,
    workspace,
  } = useTerminalData();
  const { user, signInWithGoogle, logout } = useAuth();
  const { isNativeAndroid } = usePWAInstall();

  const location = useLocation();
  const [collapsed, setCollapsed] = useState(
    workspace.settings.sidebarCollapsedDefault
  );
  const [researchOpen, setResearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const closeMobileSheets = () => {
    setResearchOpen(false);
    setMoreOpen(false);
  };

  React.useEffect(() => {
    setResearchOpen(false);
    setMoreOpen(false);
    setNotifOpen(false);
  }, [location.pathname, location.search]);

  React.useEffect(() => {
    if (!moreOpen && !researchOpen && !notifOpen && !profileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setResearchOpen(false);
        setMoreOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen, researchOpen, notifOpen, profileOpen]);

  React.useEffect(() => {
    if (!moreOpen && !researchOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [moreOpen, researchOpen]);

  const breadcrumbs = useMemo(() => {
    if (location.pathname.startsWith('/shark-lens/institutions/')) {
      const id = decodeURIComponent(location.pathname.replace('/shark-lens/institutions/', ''));
      return ['Research & Intelligence', 'Shark Lens', id.toUpperCase()];
    }
    if (location.pathname.startsWith('/markets/indices/')) {
      const slug = decodeURIComponent(location.pathname.replace('/markets/indices/', ''));
      return ['Indian Markets', 'Index Explorer', slug.toUpperCase()];
    }
    if (location.pathname.startsWith('/global/indices/')) {
      const slug = decodeURIComponent(location.pathname.replace('/global/indices/', ''));
      return ['International Markets', 'Index Explorer', slug.toUpperCase()];
    }
    if (location.pathname.startsWith('/global/stocks/')) {
      const sym = decodeURIComponent(location.pathname.replace('/global/stocks/', ''));
      return ['International Markets', sym.toUpperCase()];
    }
    if (location.pathname.startsWith('/stocks/')) {
      const sym = decodeURIComponent(location.pathname.replace('/stocks/', ''));
      return ['Indian Markets', sym.toUpperCase()];
    }
    if (location.pathname === '/markets' && location.search.includes('region=global')) {
      return ['Markets', 'International Markets'];
    }
    if (location.pathname === '/markets') {
      return ['Markets', 'Indian Markets'];
    }
    if (location.pathname.startsWith('/asset-intelligence/mutual-funds/')) {
      return ['Asset Intelligence', 'Mutual Funds', decodeURIComponent(location.pathname.replace('/asset-intelligence/mutual-funds/', ''))];
    }
    if (location.pathname.startsWith('/asset-intelligence/etfs/')) {
      return ['Asset Intelligence', 'ETF Research', decodeURIComponent(location.pathname.replace('/asset-intelligence/etfs/', '')).toUpperCase()];
    }
    if (location.pathname.startsWith('/asset-intelligence/debt/')) {
      return ['Asset Intelligence', 'Debt Securities', decodeURIComponent(location.pathname.replace('/asset-intelligence/debt/', '')).toUpperCase()];
    }
    if (location.pathname.startsWith('/learning/')) {
      return ['Research & Intelligence', 'Learning', decodeURIComponent(location.pathname.replace('/learning/', '')).replace(/-/g, ' ')];
    }
    return ROUTE_BREADCRUMBS[location.pathname] ?? ['Terminal'];
  }, [location.pathname, location.search]);

  const isNavItemActive = (to: string) => {
    if (to === '/paper/terminal') {
      return location.pathname.startsWith('/paper');
    }
    if (to === '/learning') {
      return location.pathname.startsWith('/learning');
    }
    if (to === '/shark-lens') {
      return location.pathname.startsWith('/shark-lens');
    }
    if (to === '/asset-intelligence/mutual-funds') {
      return location.pathname.startsWith('/asset-intelligence/mutual-funds');
    }
    if (to === '/asset-intelligence/etfs') {
      return location.pathname.startsWith('/asset-intelligence/etfs');
    }
    if (to === '/asset-intelligence/debt') {
      return location.pathname.startsWith('/asset-intelligence/debt');
    }
    if (to === '/asset-intelligence/fixed-income') {
      return location.pathname.startsWith('/asset-intelligence/fixed-income');
    }
    if (to === '/markets?region=global') {
      return location.pathname === '/markets' && location.search.includes('region=global');
    }
    if (to === '/markets') {
      return location.pathname === '/markets' && !location.search.includes('region=global');
    }
    return location.pathname === to;
  };

  const isBottomHomeActive = location.pathname === '/';
  const isBottomMarketsActive =
    location.pathname === '/markets' ||
    location.pathname.startsWith('/markets/indices/') ||
    location.pathname.startsWith('/global/') ||
    location.pathname.startsWith('/stocks/');
  const isBottomResearchActive =
    researchOpen ||
    RESEARCH_PATHS.some(
      (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
    );
  const isBottomNewsActive =
    location.pathname === '/news' || location.pathname.startsWith('/news/');
  const isBottomMoreActive =
    moreOpen ||
    MORE_PATHS.some((p) => location.pathname === p) ||
    location.pathname.startsWith('/index/') ||
    location.pathname.startsWith('/learning') ||
    location.pathname.startsWith('/paper');

  const notifications = useMemo(() => {
    const list: { title: string; detail: string; time: string }[] = [];
    if (indicesError) {
      list.push({
        title: 'Market Data Feed Notice',
        detail: indicesError,
        time: formatTimestampIST(lastUpdated),
      });
    } else {
      list.push({
        title: 'NorthMan Indices Synced',
        detail: 'Defense (36), Bank (18), and IT (13) constituent matrices verified.',
        time: formatTimestampIST(lastUpdated),
      });
    }
    if (newsStatus === 'ok' && news.length > 0) {
      list.push({
        title: `${news.length} Market News Headlines Loaded`,
        detail: `Latest: ${news[0].title}`,
        time: news[0].source,
      });
    }
    list.push({
      title: 'RiskRay Model Status',
      detail: 'Framework taxonomy active; quantitative scoring engine under active development.',
      time: 'Development Preview',
    });
    return list;
  }, [indicesError, lastUpdated, newsStatus, news]);

  const handleRefreshAll = async () => {
    await Promise.all([refreshMarketData(), refreshNews()]);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-nm-bg-sidebar border-r border-nm-border-subtle">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-nm-border-subtle px-3.5">
        <Link
          to="/"
          className="flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green rounded"
          aria-label="NorthMan Analytics Home"
        >
          <div className="flex h-9 shrink-0 items-center justify-center rounded-md border border-nm-border-subtle bg-[#F3F6FA] p-0.5">
            <img
              src={NORTHMAN_LOGO_SRC}
              alt="NorthMan Analytics"
              className="h-full w-auto object-contain"
            />
          </div>
          {!collapsed && (
            <span className="text-[12px] font-semibold tracking-[0.04em] text-nm-text-primary whitespace-nowrap truncate">
              NORTHMAN ANALYTICS
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-sidebar text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-border transition-colors cursor-pointer"
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      <nav
        aria-label="Terminal navigation"
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 space-y-2.5"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="mb-0.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-nm-text-muted">
                {group.title}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isNavItemActive(item.to);
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center justify-between gap-2.5 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors whitespace-nowrap',
                        active
                          ? 'bg-nm-bg-card text-nm-green border border-nm-border'
                          : 'text-nm-text-secondary hover:bg-nm-bg-card/60 hover:text-nm-text-primary border border-transparent',
                        collapsed && 'justify-center px-2 py-1.5'
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className={cn('shrink-0', active ? 'text-nm-green' : 'text-nm-text-muted')}>
                          {item.icon}
                        </span>
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!collapsed && item.badge && (
                        <span className="text-[10px] font-mono text-nm-amber">
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="shrink-0 border-t border-nm-border-subtle bg-nm-bg-sidebar px-4 py-3">
          <div className="flex items-center gap-2 border-l-2 border-nm-green pl-2.5">
            <span className="text-[11px] font-medium tracking-[0.04em] text-nm-text-secondary">
              Clarity. Intelligence. Execution.
            </span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-nm-bg-primary text-nm-text-primary flex">
      {/* Desktop Sidebar (preserved) */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-[width] duration-150 sticky top-0 h-screen',
          collapsed ? 'w-[68px]' : 'w-[260px]'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Header (< lg) */}
        <header className="lg:hidden sticky top-0 z-30 flex h-11 items-center justify-between gap-1.5 border-b border-nm-border-subtle bg-nm-bg-secondary/95 px-2.5 sm:px-3 backdrop-blur-md">
          <Link
            to="/"
            onClick={() => {
              closeMobileSheets();
              setNotifOpen(false);
            }}
            className="flex items-center gap-1.5 sm:gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green rounded"
            aria-label="NorthMan Analytics Home"
          >
            <div className="flex h-7 shrink-0 items-center justify-center rounded-md border border-nm-border-subtle bg-[#F3F6FA] p-0.5">
              <img
                src={NORTHMAN_LOGO_SRC}
                alt="NorthMan Analytics"
                className="h-full w-auto object-contain"
              />
            </div>
            <span className="text-[11px] font-semibold tracking-[0.04em] text-nm-text-primary whitespace-nowrap truncate">
              NORTHMAN<span className="hidden min-[440px]:inline"> ANALYTICS</span>
            </span>
          </Link>

          <div className="flex items-center shrink-0">
            <div className="mr-0.5 flex items-center rounded border border-nm-border-subtle bg-nm-bg-card px-1.5 py-0.5">
              <FeedStatusLabel status={feedStatus} compact className="text-[10.5px]" />
            </div>

            {!isNativeAndroid && (
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  closeMobileSheets();
                  setInstallModalOpen(true);
                }}
                aria-label="Get NorthMan Android App"
                data-testid="mobile-get-app-btn"
                className="inline-flex min-h-[44px] min-w-[40px] sm:min-w-[44px] items-center justify-center rounded-md text-nm-green hover:bg-nm-bg-card active:bg-nm-bg-elevated transition-colors cursor-pointer"
              >
                <Smartphone className="h-[17px] w-[17px]" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                closeMobileSheets();
                setCommandPaletteOpen(true);
              }}
              aria-label="Search terminal"
              className="inline-flex min-h-[44px] min-w-[40px] sm:min-w-[44px] items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary active:bg-nm-bg-card transition-colors cursor-pointer"
            >
              <Search className="h-[17px] w-[17px]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                closeMobileSheets();
                setNotifOpen((o) => !o);
              }}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className="inline-flex min-h-[44px] min-w-[40px] sm:min-w-[44px] items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary active:bg-nm-bg-card transition-colors cursor-pointer"
            >
              <Bell className="h-[17px] w-[17px]" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Mobile Notifications Popover */}
        {notifOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 dark:bg-black/65 pt-14 px-3" onClick={() => setNotifOpen(false)}>
            <div
              className="w-full max-w-md rounded-lg border border-nm-border bg-nm-bg-card p-3.5 shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Terminal notifications"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5 mb-2.5">
                <span className="text-xs font-semibold text-nm-text-primary">
                  Terminal Feed Log
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRefreshAll()}
                    aria-label="Refresh market and news feeds"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-[11px] text-nm-text-secondary hover:text-nm-text-primary"
                  >
                    <RefreshCw className={cn('h-3 w-3', indicesLoading && 'animate-spin')} />
                    <span>Sync</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="inline-flex min-h-[36px] items-center px-2 text-xs text-nm-text-secondary hover:text-nm-text-primary"
                  >
                    Close
                  </button>
                </div>
              </div>
              <div className="space-y-2.5">
                {notifications.map((n, i) => (
                  <div key={i} className="text-xs border-b border-nm-border-subtle last:border-b-0 pb-2.5 last:pb-0">
                    <div className="font-medium text-nm-text-primary">{n.title}</div>
                    <div className="mt-0.5 text-[11px] text-nm-text-secondary line-clamp-2">
                      {n.detail}
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-nm-text-muted">
                      {n.time}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Desktop Header (>= lg, preserved) */}
        <header className="hidden lg:flex sticky top-0 z-30 h-14 items-center justify-between gap-4 border-b border-nm-border-subtle bg-nm-bg-secondary/95 px-6 backdrop-blur-xs">
          {/* Left: Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="text-nm-text-muted whitespace-nowrap">NorthMan</span>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb}>
                  <span className="text-nm-text-muted" aria-hidden="true">
                    /
                  </span>
                  <span
                    className={cn(
                      'truncate whitespace-nowrap',
                      idx === breadcrumbs.length - 1
                        ? 'font-medium text-nm-text-primary'
                        : 'text-nm-text-secondary'
                    )}
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {/* Right: Global Search + Get App + Feed Status + Refresh + Notifications + Profile */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open global search and command palette"
              className="inline-flex h-8 items-center gap-2 rounded-md border border-nm-border bg-nm-bg-card px-3 text-xs text-nm-text-secondary hover:border-nm-blue hover:text-nm-text-primary transition-colors cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-nm-text-muted" aria-hidden="true" />
              <span className="whitespace-nowrap">Search stocks, indices, news...</span>
              <kbd className="rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-nm-text-muted">
                ⌘K
              </kbd>
            </button>

            {!isNativeAndroid && (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                aria-label="Download or install NorthMan Android App"
                data-testid="desktop-get-app-btn"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-nm-green/40 bg-nm-green/10 px-2.5 text-xs font-medium text-nm-green hover:bg-nm-green/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Get App</span>
              </button>
            )}

            <div className="hidden xl:flex items-center gap-2 border-l border-nm-border-subtle pl-3">
              <FeedStatusLabel status={feedStatus} />
              <span className="text-nm-text-muted" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums text-nm-text-muted">
                {formatTimestampIST(lastUpdated)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              aria-label="Refresh market and news feeds"
              title="Refresh market and news feeds"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-nm-border bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-blue transition-colors cursor-pointer"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', indicesLoading && 'animate-spin')} />
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Terminal notifications"
                aria-expanded={notifOpen}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-nm-border bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary transition-colors cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-md border border-nm-border bg-nm-bg-card p-3 shadow-xl z-40">
                  <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2 mb-2">
                    <span className="text-xs font-semibold text-nm-text-primary">
                      Terminal Feed Log
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {notifications.map((n, i) => (
                      <div key={i} className="text-xs border-b border-nm-border-subtle last:border-b-0 pb-2 last:pb-0">
                        <div className="font-medium text-nm-text-primary">{n.title}</div>
                        <div className="mt-0.5 text-[11px] text-nm-text-secondary line-clamp-2">
                          {n.detail}
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-nm-text-muted">
                          {n.time}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-label="Workspace profile menu"
                aria-expanded={profileOpen}
                className="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-md border border-nm-border bg-nm-bg-elevated text-xs font-semibold text-nm-text-primary hover:border-nm-green transition-colors cursor-pointer"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : user ? (
                  user.displayName.slice(0, 2).toUpperCase()
                ) : (
                  'NM'
                )}
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-md border border-nm-border bg-nm-bg-card p-2 shadow-xl z-40">
                  <div className="border-b border-nm-border-subtle px-2.5 py-2 mb-1">
                    <div className="text-xs font-semibold text-nm-text-primary truncate">
                      {user ? user.displayName : 'NorthMan Workspace'}
                    </div>
                    <div className="text-[11px] text-nm-text-muted truncate">
                      {user ? user.email : 'Public Research Guest Mode'}
                    </div>
                  </div>
                  <Link
                    to="/portfolio"
                    onClick={() => setProfileOpen(false)}
                    className="block rounded px-2.5 py-1.5 text-xs text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary"
                  >
                    Portfolio Holdings
                  </Link>
                  <Link
                    to="/watchlist"
                    onClick={() => setProfileOpen(false)}
                    className="block rounded px-2.5 py-1.5 text-xs text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary"
                  >
                    Watchlists
                  </Link>
                  <Link
                    to="/paper/terminal"
                    onClick={() => setProfileOpen(false)}
                    className="block rounded px-2.5 py-1.5 text-xs text-nm-green hover:bg-nm-bg-elevated"
                  >
                    Paper Trading Workspace
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setProfileOpen(false)}
                    className="block rounded px-2.5 py-1.5 text-xs text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary"
                  >
                    Terminal Settings
                  </Link>
                  <div className="mt-1 border-t border-nm-border-subtle pt-1">
                    {user ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void logout();
                        }}
                        className="flex w-full items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-nm-red hover:bg-nm-bg-elevated cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out of Paper Trading</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void signInWithGoogle();
                        }}
                        className="flex w-full items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-nm-blue hover:bg-nm-bg-elevated cursor-pointer"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Sign In for Paper Trading</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <LiveMarketTicker />

        <main className="flex-1 px-3 pt-3.5 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:px-6 lg:py-6 max-w-[1600px] w-full mx-auto">
          <div key={location.pathname} className="nm-route-enter">
            {children}
          </div>
        </main>

        <DesktopFooter />
      </div>

      {/* Fixed Bottom Navigation Bar (< lg): HOME | MARKETS | RESEARCH | NEWS | MORE */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-nm-border bg-nm-bg-sidebar/95 backdrop-blur-md pb-safe"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5 h-[56px] items-stretch">
          <NavLink
            to="/"
            onClick={closeMobileSheets}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors whitespace-nowrap min-h-[44px]',
              isBottomHomeActive && !moreOpen && !researchOpen
                ? 'text-nm-green'
                : 'text-nm-text-secondary'
            )}
          >
            {isBottomHomeActive && !moreOpen && !researchOpen && (
              <span className="absolute top-0 h-0.5 w-7 rounded-full bg-nm-green" aria-hidden="true" />
            )}
            <Activity className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Home</span>
          </NavLink>

          <NavLink
            to="/markets"
            onClick={closeMobileSheets}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors whitespace-nowrap min-h-[44px]',
              isBottomMarketsActive && !moreOpen && !researchOpen
                ? 'text-nm-green'
                : 'text-nm-text-secondary'
            )}
          >
            {isBottomMarketsActive && !moreOpen && !researchOpen && (
              <span className="absolute top-0 h-0.5 w-7 rounded-full bg-nm-green" aria-hidden="true" />
            )}
            <TrendingUp className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Markets</span>
          </NavLink>

          <button
            type="button"
            onClick={() => {
              setNotifOpen(false);
              setMoreOpen(false);
              setResearchOpen((v) => !v);
            }}
            aria-expanded={researchOpen}
            aria-haspopup="dialog"
            aria-label="Open Research Hub"
            data-testid="mobile-nav-research-btn"
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[44px]',
              isBottomResearchActive && !moreOpen
                ? 'text-nm-green'
                : 'text-nm-text-secondary'
            )}
          >
            {isBottomResearchActive && !moreOpen && (
              <span className="absolute top-0 h-0.5 w-7 rounded-full bg-nm-green" aria-hidden="true" />
            )}
            <Compass className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Research</span>
          </button>

          <NavLink
            to="/news"
            onClick={closeMobileSheets}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors whitespace-nowrap min-h-[44px]',
              isBottomNewsActive && !moreOpen && !researchOpen
                ? 'text-nm-green'
                : 'text-nm-text-secondary'
            )}
          >
            {isBottomNewsActive && !moreOpen && !researchOpen && (
              <span className="absolute top-0 h-0.5 w-7 rounded-full bg-nm-green" aria-hidden="true" />
            )}
            <Newspaper className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>News</span>
          </NavLink>

          <button
            type="button"
            onClick={() => {
              setNotifOpen(false);
              setResearchOpen(false);
              setMoreOpen((v) => !v);
            }}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            aria-label="More terminal sections"
            data-testid="mobile-nav-more-btn"
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[44px]',
              isBottomMoreActive && !researchOpen
                ? 'text-nm-green'
                : 'text-nm-text-secondary'
            )}
          >
            {isBottomMoreActive && !researchOpen && (
              <span className="absolute top-0 h-0.5 w-7 rounded-full bg-nm-green" aria-hidden="true" />
            )}
            <LayoutGrid className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "Research Hub" Bottom Sheet */}
      {researchOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Research Hub"
          data-testid="mobile-research-sheet"
          onClick={() => setResearchOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-t-2xl border-t border-nm-border bg-nm-bg-sidebar pb-safe shadow-2xl max-h-[82dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 mb-1 h-1 w-10 rounded-full bg-nm-border" aria-hidden="true" />

            <div className="flex items-center justify-between border-b border-nm-border-subtle px-4 py-2.5">
              <div>
                <div className="text-sm font-semibold text-nm-text-primary">Research Hub</div>
                <div className="text-[11px] text-nm-text-muted">
                  Equity, risk, ownership &amp; multi-asset intelligence
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResearchOpen(false)}
                aria-label="Close Research Hub"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-4 py-3.5 space-y-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-[0.04em] text-nm-text-muted">
                  Primary Workspaces
                </div>
                <div className="divide-y divide-nm-border-subtle overflow-hidden rounded-xl border border-nm-border-subtle bg-nm-bg-card">
                  {RESEARCH_PRIMARY_ITEMS.map((item) => {
                    const active =
                      location.pathname === item.to ||
                      location.pathname.startsWith(`${item.to}/`);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setResearchOpen(false)}
                        className={cn(
                          'flex min-h-[58px] items-center gap-3 px-3.5 py-2.5 transition-colors active:bg-nm-bg-elevated',
                          active ? 'bg-nm-bg-elevated/80' : 'hover:bg-nm-bg-elevated/50'
                        )}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-nm-border-subtle bg-nm-bg-secondary">
                          {item.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                'truncate text-[13.5px] font-semibold',
                                active ? 'text-nm-green' : 'text-nm-text-primary'
                              )}
                            >
                              {item.label}
                            </span>
                            {item.badge && (
                              <span className="font-mono text-[10px] font-medium text-nm-amber">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11.5px] text-nm-text-muted">
                            {item.subtitle}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-nm-text-muted" aria-hidden="true" />
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-[0.04em] text-nm-text-muted">
                  Multi-Asset Categories
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {RESEARCH_ASSET_ITEMS.map((item) => {
                    const active = isNavItemActive(item.to);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setResearchOpen(false)}
                        className={cn(
                          'flex min-h-[46px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors active:bg-nm-bg-elevated',
                          active
                            ? 'border-nm-green/50 bg-nm-bg-card text-nm-green'
                            : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-primary'
                        )}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5 border-t border-nm-border-subtle pt-3">
                <div className="text-[11px] font-semibold tracking-[0.04em] text-nm-text-muted">
                  Supporting Tools
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {RESEARCH_SECONDARY_ITEMS.map((item) => {
                    const active = isNavItemActive(item.to);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setResearchOpen(false)}
                        className={cn(
                          'flex min-h-[50px] items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors active:bg-nm-bg-elevated',
                          active
                            ? 'border-nm-green/50 bg-nm-bg-card text-nm-text-primary'
                            : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-primary'
                        )}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-semibold">{item.label}</span>
                            {item.badge && (
                              <span className="font-mono text-[10px] text-nm-amber">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-nm-text-muted">
                            {item.subtitle}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile "More" Bottom Sheet */}
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 dark:bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="More terminal destinations"
          data-testid="mobile-more-sheet"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-t-2xl border-t border-nm-border bg-nm-bg-sidebar pb-safe shadow-2xl max-h-[82dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 mb-1 h-1 w-10 rounded-full bg-nm-border" aria-hidden="true" />

            <div className="flex items-center justify-between border-b border-nm-border-subtle px-4 py-2.5">
              <div>
                <div className="text-sm font-semibold text-nm-text-primary">Terminal Workspace</div>
                <div className="flex items-center gap-1.5 text-[11px] text-nm-text-muted">
                  <FeedStatusLabel status={feedStatus} compact />
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatTimestampIST(lastUpdated)}</span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleRefreshAll()}
                  aria-label="Refresh feeds"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                >
                  <RefreshCw className={cn('h-4 w-4', indicesLoading && 'animate-spin')} />
                </button>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close more menu"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto px-4 py-3.5 space-y-4">
              {MORE_SHEET_SECTIONS.map((section) => (
                <div key={section.title} className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-[0.04em] text-nm-text-muted">
                    {section.title}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {section.items.map((item) => {
                      const active = isNavItemActive(item.to);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMoreOpen(false)}
                          className={cn(
                            'flex min-h-[52px] items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors',
                            active
                              ? 'border-nm-green/50 bg-nm-bg-card text-nm-text-primary'
                              : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-primary active:bg-nm-bg-elevated'
                          )}
                        >
                          <span className="shrink-0">{item.icon}</span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-xs font-semibold">{item.label}</span>
                              {item.badge && (
                                <span className="font-mono text-[10px] text-nm-amber">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[11px] text-nm-text-muted">{item.subtitle}</div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="space-y-1.5 border-t border-nm-border-subtle pt-3">
                <div className="text-[11px] font-semibold tracking-[0.04em] text-nm-text-muted">
                  Direct NorthMan Benchmarks
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Link
                    to="/index/defense"
                    onClick={() => setMoreOpen(false)}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-card px-2 text-xs font-medium text-nm-text-primary active:bg-nm-bg-elevated"
                  >
                    <Shield className="h-3.5 w-3.5 text-nm-green shrink-0" />
                    <span>Defense</span>
                  </Link>
                  <Link
                    to="/index/bank"
                    onClick={() => setMoreOpen(false)}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-card px-2 text-xs font-medium text-nm-text-primary active:bg-nm-bg-elevated"
                  >
                    <Landmark className="h-3.5 w-3.5 text-nm-blue shrink-0" />
                    <span>Bank</span>
                  </Link>
                  <Link
                    to="/index/it"
                    onClick={() => setMoreOpen(false)}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-card px-2 text-xs font-medium text-nm-text-primary active:bg-nm-bg-elevated"
                  >
                    <Cpu className="h-3.5 w-3.5 text-nm-blue shrink-0" />
                    <span>IT</span>
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-nm-border-subtle pt-3 text-[11px] text-nm-text-muted">
                {MORE_TRUST_LINKS.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    onClick={() => setMoreOpen(false)}
                    className="py-1 hover:text-nm-text-primary transition-colors"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <AppInstallModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
      <OfflineIndicator />
      <CommandPalette />
    </div>
  );
}
