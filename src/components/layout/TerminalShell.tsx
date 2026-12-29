import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  FileSearch,
  FileText,
  Globe,
  GraduationCap,
  Info,
  Landmark,
  Layers,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Newspaper,
  PieChart,
  Radar,
  RefreshCw,
  Scale,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Sparkles,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { useTerminalData } from '../../hooks/useTerminalData';
import { useAuth } from '../../hooks/useAuth';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { formatTimestampIST } from '../../utils/formatters';
import { cn } from '../../utils/cn';
import { BrandMark } from '../ui/BrandMark';
import { FeedStatusLabel } from '../ui/StatusText';
import { CommandPalette } from '../ui/CommandPalette';
import { LiveMarketTicker } from '../ui/LiveMarketTicker';
import { DesktopFooter } from './DesktopFooter';
import { AppInstallModal } from './AppInstallModal';
import { OfflineIndicator } from './OfflineIndicator';
import {
  NM_MOTION_SPRING,
  PageTransition,
  backdropVariants,
  drawerVariants,
  popoverVariants,
} from '../../motion';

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
      { label: 'Terminal Overview', to: '/', icon: <Activity className="h-[17px] w-[17px]" /> },
      { label: 'NorthMan Economia', to: '/economia/intro?next=/economia', icon: <Globe className="h-[17px] w-[17px]" />, badge: 'New' },
    ],
  },
  {
    title: 'Markets & Discovery',
    items: [
      { label: 'Indian Markets', to: '/markets', icon: <TrendingUp className="h-[17px] w-[17px]" /> },
      { label: 'International Markets', to: '/markets?region=global', icon: <Globe className="h-[17px] w-[17px]" /> },
      { label: 'Market News', to: '/news', icon: <Newspaper className="h-[17px] w-[17px]" /> },
      { label: 'IPO Centre', to: '/ipo', icon: <Building2 className="h-[17px] w-[17px]" /> },
      { label: 'NorthMan Indices', to: '/indices', icon: <Layers className="h-[17px] w-[17px]" /> },
      { label: 'Defense Index', to: '/index/defense', icon: <Shield className="h-[17px] w-[17px]" /> },
      { label: 'Bank Index', to: '/index/bank', icon: <Landmark className="h-[17px] w-[17px]" /> },
      { label: 'IT Index', to: '/index/it', icon: <Cpu className="h-[17px] w-[17px]" /> },
    ],
  },
  {
    title: 'Research & Intelligence',
    items: [
      { label: 'Company Research', to: '/research', icon: <FileSearch className="h-[17px] w-[17px]" /> },
      { label: 'RiskRay', to: '/riskray', icon: <ShieldAlert className="h-[17px] w-[17px]" />, badge: 'Beta' },
      { label: 'Shark Lens', to: '/shark-lens', icon: <Radar className="h-[17px] w-[17px]" /> },
      { label: 'Analytics', to: '/analytics', icon: <BarChart3 className="h-[17px] w-[17px]" /> },
      { label: 'NorthMan AI', to: '/ai', icon: <Sparkles className="h-[17px] w-[17px]" />, badge: 'AI' },
    ],
  },
  {
    title: 'Asset Intelligence',
    items: [
      { label: 'Asset Overview', to: '/asset-intelligence', icon: <Layers className="h-[17px] w-[17px]" /> },
      { label: 'Mutual Funds', to: '/asset-intelligence/mutual-funds', icon: <PieChart className="h-[17px] w-[17px]" /> },
      { label: 'ETF Research', to: '/asset-intelligence/etfs', icon: <BarChart3 className="h-[17px] w-[17px]" /> },
      { label: 'Debt Securities', to: '/asset-intelligence/debt', icon: <Landmark className="h-[17px] w-[17px]" /> },
      { label: 'Fixed Income', to: '/asset-intelligence/fixed-income', icon: <TrendingUp className="h-[17px] w-[17px]" /> },
    ],
  },
  {
    title: 'Workspace & Tools',
    items: [
      { label: 'Paper Trading', to: '/paper/terminal', icon: <CandlestickChart className="h-[17px] w-[17px]" />, badge: 'Sim' },
      { label: 'Portfolio', to: '/portfolio', icon: <Briefcase className="h-[17px] w-[17px]" /> },
      { label: 'Watchlist', to: '/watchlist', icon: <Eye className="h-[17px] w-[17px]" /> },
    ],
  },
  {
    title: 'Learning',
    items: [
      { label: 'Learning Academy', to: '/learning', icon: <GraduationCap className="h-[17px] w-[17px]" /> },
    ],
  },
  {
    title: 'Company & Preferences',
    items: [
      { label: 'About NorthMan', to: '/about', icon: <Info className="h-[17px] w-[17px]" /> },
      { label: 'Founder', to: '/founder', icon: <User className="h-[17px] w-[17px]" /> },
      { label: 'Methodology', to: '/methodology', icon: <BookOpen className="h-[17px] w-[17px]" /> },
      { label: 'Editorial Standards', to: '/editorial-standards', icon: <FileText className="h-[17px] w-[17px]" /> },
      { label: 'Legal Center', to: '/legal', icon: <Scale className="h-[17px] w-[17px]" /> },
      { label: 'Contact', to: '/contact', icon: <Mail className="h-[17px] w-[17px]" /> },
      { label: 'Settings', to: '/settings', icon: <Settings className="h-[17px] w-[17px]" /> },
    ],
  },
];

const DRAWER_LEGAL_LINKS: { label: string; to: string }[] = [
  { label: 'Terms', to: '/terms' },
  { label: 'Privacy', to: '/privacy' },
  { label: 'Risk Disclosure', to: '/risk-disclosure' },
  { label: 'AI Disclosure', to: '/legal/ai-disclosure' },
];

const ROUTE_BREADCRUMBS: Record<string, string[]> = {
  '/': ['Overview', 'Terminal Overview'],
  '/about': ['Company', 'About NorthMan'],
  '/founder': ['Company', 'Founder'],
  '/contact': ['Company', 'Contact'],
  '/legal': ['Legal', 'Legal Center'],
  '/privacy': ['Legal', 'Privacy Policy'],
  '/terms': ['Legal', 'Terms of Use'],
  '/risk-disclosure': ['Legal', 'Risk Disclosure'],
  '/legal/ai-disclosure': ['Legal', 'AI Disclosure'],
  '/legal/cookies': ['Legal', 'Cookies & Storage'],
  '/legal/market-data': ['Legal', 'Market Data Notice'],
  '/legal/privacy-rights': ['Legal', 'Privacy Rights'],
  '/methodology': ['Company', 'Methodology'],
  '/editorial-standards': ['Company', 'Editorial Standards'],
  '/markets': ['Markets & Discovery', 'Indian Markets'],
  '/news': ['Markets & Discovery', 'Market News'],
  '/ipo': ['Markets & Discovery', 'IPO Centre'],
  '/ipo/calendar': ['Markets & Discovery', 'IPO Centre', 'Calendar'],
  '/ipo/library': ['Markets & Discovery', 'IPO Centre', 'Library'],
  '/ipo/subscription': ['Markets & Discovery', 'IPO Centre', 'Subscription & Allotment'],
  '/ipo/performance': ['Markets & Discovery', 'IPO Centre', 'Performance'],
  '/ipo/learning': ['Markets & Discovery', 'IPO Centre', 'Learning'],
  '/indices': ['Markets & Discovery', 'NorthMan Indices'],
  '/index/defense': ['Markets & Discovery', 'Defense Index'],
  '/index/bank': ['Markets & Discovery', 'Bank Index'],
  '/index/it': ['Markets & Discovery', 'IT Index'],
  '/research': ['Research & Intelligence', 'Company Research'],
  '/shark-lens': ['Research & Intelligence', 'Shark Lens'],
  '/analytics': ['Research & Intelligence', 'Analytics'],
  '/riskray': ['Research & Intelligence', 'RiskRay'],
  '/ai': ['Research & Intelligence', 'NorthMan AI'],
  '/learning': ['Learning', 'Learning Academy'],
  '/asset-intelligence': ['Asset Intelligence', 'Multi-Asset Overview'],
  '/asset-intelligence/mutual-funds': ['Asset Intelligence', 'Mutual Funds'],
  '/asset-intelligence/etfs': ['Asset Intelligence', 'ETF Research'],
  '/asset-intelligence/debt': ['Asset Intelligence', 'Debt Securities'],
  '/asset-intelligence/fixed-income': ['Asset Intelligence', 'Fixed Income Analytics'],
  '/portfolio': ['Workspace & Tools', 'Portfolio'],
  '/watchlist': ['Workspace & Tools', 'Watchlist'],
  '/settings': ['Company & Preferences', 'Settings'],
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

const RESEARCH_PREFIXES = [
  '/research',
  '/riskray',
  '/shark-lens',
  '/analytics',
  '/asset-intelligence',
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
  const isAiRoute = location.pathname === '/ai';
  const [collapsed, setCollapsed] = useState(
    workspace.settings.sidebarCollapsedDefault
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpenRef = useRef(false);

  // Close overlays on navigation
  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, [location.pathname, location.search]);

  // Escape key dismissal
  useEffect(() => {
    if (!drawerOpen && !notifOpen && !profileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, notifOpen, profileOpen]);

  // Body scroll lock and focus management for mobile drawer
  useEffect(() => {
    if (drawerOpen) {
      wasDrawerOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const raf = window.requestAnimationFrame(() => {
        drawerCloseRef.current?.focus();
      });
      return () => {
        window.cancelAnimationFrame(raf);
        document.body.style.overflow = prevOverflow;
      };
    }

    if (wasDrawerOpenRef.current) {
      wasDrawerOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [drawerOpen]);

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
      return ['Markets & Discovery', 'International Markets'];
    }
    if (location.pathname === '/markets') {
      return ['Markets & Discovery', 'Indian Markets'];
    }
    if (location.pathname.startsWith('/asset-intelligence/mutual-funds/')) {
      return [
        'Asset Intelligence',
        'Mutual Funds',
        decodeURIComponent(location.pathname.replace('/asset-intelligence/mutual-funds/', '')),
      ];
    }
    if (location.pathname.startsWith('/asset-intelligence/etfs/')) {
      return [
        'Asset Intelligence',
        'ETF Research',
        decodeURIComponent(location.pathname.replace('/asset-intelligence/etfs/', '')).toUpperCase(),
      ];
    }
    if (location.pathname.startsWith('/asset-intelligence/debt/')) {
      return [
        'Asset Intelligence',
        'Debt Securities',
        decodeURIComponent(location.pathname.replace('/asset-intelligence/debt/', '')).toUpperCase(),
      ];
    }
    if (location.pathname.startsWith('/learning/')) {
      return [
        'Learning',
        'Academy',
        decodeURIComponent(location.pathname.replace('/learning/', '')).replace(/-/g, ' '),
      ];
    }
    if (location.pathname.startsWith('/news/')) {
      return ['Markets & Discovery', 'Market News', 'Article'];
    }
    if (
      location.pathname.startsWith('/ipo/') &&
      !ROUTE_BREADCRUMBS[location.pathname]
    ) {
      return [
        'Markets & Discovery',
        'IPO Centre',
        decodeURIComponent(location.pathname.replace('/ipo/', '')).replace(/-/g, ' '),
      ];
    }
    return ROUTE_BREADCRUMBS[location.pathname] ?? ['Terminal'];
  }, [location.pathname, location.search]);

  const isNavItemActive = (to: string) => {
    if (to === '/paper/terminal') return location.pathname.startsWith('/paper');
    if (to === '/learning') return location.pathname.startsWith('/learning');
    if (to === '/shark-lens') return location.pathname.startsWith('/shark-lens');
    if (to === '/news') return location.pathname.startsWith('/news');
    if (to === '/ipo') return location.pathname === '/ipo' || location.pathname.startsWith('/ipo/');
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
  const isBottomResearchActive = RESEARCH_PREFIXES.some(
    (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
  );
  const isBottomNewsActive =
    location.pathname === '/news' || location.pathname.startsWith('/news/');
  const isBottomLearningActive =
    location.pathname === '/learning' || location.pathname.startsWith('/learning/');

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

  const renderNavGroups = (
    isCompactCollapsed: boolean,
    navScope: 'sidebar' | 'drawer',
    onItemClick?: () => void
  ) => (
    <nav
      aria-label="Terminal navigation"
      className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-4"
    >
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          {!isCompactCollapsed && (
            <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-[0.04em] text-nm-text-muted">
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
                    onClick={onItemClick}
                    title={isCompactCollapsed ? item.label : undefined}
                    className={cn(
                      'nm-interactive-subtle relative flex items-center justify-between gap-2.5 rounded-md px-2.5 py-[7px] lg:py-[6px] text-[13px] font-medium whitespace-nowrap min-h-[40px] lg:min-h-0',
                      active
                        ? 'bg-nm-green/[0.08] text-nm-green'
                        : 'text-nm-text-secondary hover:bg-nm-bg-hover/70 hover:text-nm-text-primary',
                      isCompactCollapsed && 'justify-center px-2 py-2'
                    )}
                  >
                    {active && !isCompactCollapsed && (
                      <motion.span
                        layoutId={`nm-nav-indicator-${navScope}`}
                        transition={NM_MOTION_SPRING.nav}
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-nm-green"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          'shrink-0 transition-colors',
                          active ? 'text-nm-green' : 'text-nm-text-muted'
                        )}
                      >
                        {item.icon}
                      </span>
                      {!isCompactCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!isCompactCollapsed && item.badge && (
                      <span
                        className={cn(
                          'font-mono text-[10px] font-medium tracking-wide',
                          item.badge === 'AI' ? 'text-nm-green' : 'text-nm-amber'
                        )}
                      >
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
  );

  return (
    <div className="min-h-screen bg-nm-bg-primary text-nm-text-primary flex">
      {/* Desktop Collapsible Sidebar (>= lg) */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-[width] duration-150 sticky top-0 h-screen',
          collapsed ? 'w-[68px]' : 'w-[256px]'
        )}
      >
        <div className="flex h-full flex-col bg-nm-bg-sidebar border-r border-nm-border-subtle">
          <div
            className={cn(
              'flex h-14 shrink-0 items-center border-b border-nm-border-subtle',
              collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
            )}
          >
            <Link
              to="/"
              className="flex items-center min-w-0 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
              aria-label="NorthMan Analytics Home"
            >
              <BrandMark collapsed={collapsed} />
            </Link>
            {!collapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse sidebar"
                className="nm-interactive-subtle inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-nm-text-muted hover:bg-nm-bg-hover hover:text-nm-text-primary cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
          </div>

          {collapsed && (
            <div className="flex justify-center pt-2.5 pb-1">
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                aria-label="Expand sidebar"
                className="nm-interactive-subtle inline-flex h-7 w-7 items-center justify-center rounded-md text-nm-text-muted hover:bg-nm-bg-hover hover:text-nm-text-primary cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {renderNavGroups(collapsed, 'sidebar')}

          {!collapsed && (
            <div className="shrink-0 border-t border-nm-border-subtle px-4 py-3">
              <span className="text-[11px] font-medium tracking-[0.02em] text-nm-text-muted">
                Clarity. Intelligence. Execution.
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Simplified Mobile Header (< lg) — hidden inside focused NorthMan AI workspace */}
        {!isAiRoute && (
        <header className="lg:hidden sticky top-0 z-30 flex h-[48px] items-center justify-between gap-1 border-b border-nm-border-subtle bg-nm-bg-sidebar/95 px-1.5 sm:px-2.5 backdrop-blur-md">
          <div className="flex items-center gap-0.5 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setDrawerOpen(true);
              }}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="mobile-navigation-drawer"
              data-testid="mobile-menu-btn"
              className="nm-interactive-subtle inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-nm-text-primary hover:bg-nm-bg-hover cursor-pointer"
            >
              <Menu className="h-[19px] w-[19px]" aria-hidden="true" />
            </button>

            <Link
              to="/"
              onClick={() => {
                setDrawerOpen(false);
                setNotifOpen(false);
              }}
              className="flex items-center min-w-0 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
              aria-label="NorthMan Analytics Home"
            >
              <BrandMark compact />
            </Link>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <Link
              to="/ai"
              onClick={() => {
                setNotifOpen(false);
                setDrawerOpen(false);
              }}
              aria-label="Open NorthMan AI"
              data-testid="mobile-header-ai-btn"
              className="nm-interactive-subtle inline-flex h-10 min-w-[40px] items-center justify-center gap-1 rounded-md px-2 text-nm-green hover:bg-nm-green/10"
            >
              <Sparkles className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="hidden min-[400px]:inline text-[11px] font-semibold tracking-tight whitespace-nowrap">
                AI
              </span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setDrawerOpen(false);
                setCommandPaletteOpen(true);
              }}
              aria-label="Search terminal"
              data-testid="mobile-header-search-btn"
              className="nm-interactive-subtle inline-flex h-10 w-10 items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <Search className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setNotifOpen((o) => !o);
              }}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              data-testid="mobile-header-notif-btn"
              className="nm-interactive-subtle inline-flex h-10 w-10 items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>
        </header>
        )}

        {/* Mobile Notifications Popover */}
        <AnimatePresence>
          {notifOpen && (
            <motion.div
              key="mobile-notif-backdrop"
              variants={backdropVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="lg:hidden fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 dark:bg-black/65 pt-14 px-3"
              onClick={() => setNotifOpen(false)}
            >
              <motion.div
                key="mobile-notif-panel"
                variants={popoverVariants}
                initial="initial"
                animate="animate"
                exit="exit"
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
                    <div
                      key={i}
                      className="text-xs border-b border-nm-border-subtle last:border-b-0 pb-2.5 last:pb-0"
                    >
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
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Desktop Header (>= lg) */}
        <header className="hidden lg:flex sticky top-0 z-30 h-14 items-center justify-between gap-4 border-b border-nm-border-subtle bg-nm-bg-sidebar/95 px-6 backdrop-blur-md">
          {/* Left: Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px] min-w-0">
              <span className="text-nm-text-muted whitespace-nowrap">NorthMan</span>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${idx}-${crumb}`}>
                  <span className="text-nm-text-muted/60" aria-hidden="true">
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

          {/* Right: Economia + NorthMan AI + Global Search + Get App + Feed Status + Refresh + Notifications + Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/economia/intro?next=/economia"
              aria-label="Open NorthMan Economia"
              data-testid="desktop-header-economia-btn"
              className="nm-interactive inline-flex h-8 items-center gap-1.5 rounded-md border border-nm-blue/30 bg-nm-blue/[0.06] px-2.5 text-xs font-medium text-nm-blue hover:bg-nm-blue/[0.12] whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Economia</span>
            </Link>

            <Link
              to="/ai"
              aria-label="Open NorthMan AI"
              data-testid="desktop-header-ai-btn"
              className={cn(
                'nm-interactive inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap',
                isAiRoute
                  ? 'border-nm-green/50 bg-nm-green/12 text-nm-green'
                  : 'border-nm-green/30 bg-nm-green/[0.06] text-nm-green hover:bg-nm-green/[0.12]'
              )}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>AI</span>
            </Link>

            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Open global search and command palette"
              className="nm-interactive inline-flex h-8 items-center gap-2.5 rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-nm-text-muted" aria-hidden="true" />
              <span className="whitespace-nowrap">Search stocks, indices, news...</span>
              <kbd className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-nm-text-muted">
                ⌘K
              </kbd>
            </button>

            {!isNativeAndroid && (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                aria-label="Download or install NorthMan Android App"
                data-testid="desktop-get-app-btn"
                className="nm-interactive inline-flex h-8 items-center gap-1.5 rounded-md border border-nm-green/35 bg-nm-green/[0.08] px-2.5 text-xs font-medium text-nm-green hover:bg-nm-green/[0.14] cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Get App</span>
              </button>
            )}

            <div className="hidden xl:flex items-center gap-2 border-l border-nm-border-subtle pl-3">
              <FeedStatusLabel status={feedStatus} />
              <span className="text-nm-text-muted/60" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums text-nm-text-muted">
                {formatTimestampIST(lastUpdated)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              aria-label="Refresh market and news feeds"
              title="Refresh market and news feeds"
              className="nm-interactive inline-flex h-8 w-8 items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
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
                className="nm-interactive inline-flex h-8 w-8 items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    key="desktop-notif-popover"
                    variants={popoverVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute right-0 mt-2 w-80 origin-top-right rounded-lg border border-nm-border bg-nm-bg-card p-3 shadow-xl z-40"
                  >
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
                        <div
                          key={i}
                          className="text-xs border-b border-nm-border-subtle last:border-b-0 pb-2 last:pb-0"
                        >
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
                  </motion.div>
                )}
              </AnimatePresence>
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
                className="nm-interactive inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-md border border-nm-border-subtle bg-nm-bg-elevated text-xs font-semibold text-nm-text-primary cursor-pointer"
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

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    key="desktop-profile-popover"
                    variants={popoverVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute right-0 mt-2 w-60 origin-top-right rounded-lg border border-nm-border bg-nm-bg-card p-2 shadow-xl z-40"
                  >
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
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {!isAiRoute && <LiveMarketTicker />}

        <main
          className={cn(
            'flex-1 w-full mx-auto',
            isAiRoute
              ? 'p-0 max-w-none lg:px-6 lg:py-4 lg:max-w-[1600px]'
              : 'px-3 pt-2.5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:px-6 lg:py-5 max-w-[1600px]'
          )}
        >
          {isAiRoute ? (
            <React.Fragment key={location.pathname}>{children}</React.Fragment>
          ) : (
            <PageTransition routeKey={location.pathname}>{children}</PageTransition>
          )}
        </main>

        {!isAiRoute && <DesktopFooter />}
      </div>

      {/* Fixed Bottom Navigation Bar (< lg): EXACTLY Home | Markets | Research | News | Learning */}
      {!isAiRoute && (
      <nav
        aria-label="Mobile navigation"
        data-testid="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-nm-border-subtle bg-nm-bg-sidebar/95 backdrop-blur-md pb-safe"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5 h-[56px] items-stretch">
          <NavLink
            to="/"
            onClick={() => setDrawerOpen(false)}
            className={cn(
              'nm-interactive-subtle relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap min-h-[44px] active:scale-[0.97] motion-reduce:active:scale-100',
              isBottomHomeActive && !drawerOpen ? 'text-nm-green' : 'text-nm-text-secondary'
            )}
          >
            {isBottomHomeActive && !drawerOpen && (
              <motion.span
                layoutId="mobile-bottom-active-indicator"
                transition={NM_MOTION_SPRING.nav}
                className="absolute top-0 h-[2px] w-7 rounded-full bg-nm-green"
                aria-hidden="true"
              />
            )}
            <Activity className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Home</span>
          </NavLink>

          <NavLink
            to="/markets"
            onClick={() => setDrawerOpen(false)}
            className={cn(
              'nm-interactive-subtle relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap min-h-[44px] active:scale-[0.97] motion-reduce:active:scale-100',
              isBottomMarketsActive && !drawerOpen ? 'text-nm-green' : 'text-nm-text-secondary'
            )}
          >
            {isBottomMarketsActive && !drawerOpen && (
              <motion.span
                layoutId="mobile-bottom-active-indicator"
                transition={NM_MOTION_SPRING.nav}
                className="absolute top-0 h-[2px] w-7 rounded-full bg-nm-green"
                aria-hidden="true"
              />
            )}
            <TrendingUp className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Markets</span>
          </NavLink>

          <NavLink
            to="/research"
            onClick={() => setDrawerOpen(false)}
            className={cn(
              'nm-interactive-subtle relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap min-h-[44px] active:scale-[0.97] motion-reduce:active:scale-100',
              isBottomResearchActive && !drawerOpen ? 'text-nm-green' : 'text-nm-text-secondary'
            )}
          >
            {isBottomResearchActive && !drawerOpen && (
              <motion.span
                layoutId="mobile-bottom-active-indicator"
                transition={NM_MOTION_SPRING.nav}
                className="absolute top-0 h-[2px] w-7 rounded-full bg-nm-green"
                aria-hidden="true"
              />
            )}
            <FileSearch className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Research</span>
          </NavLink>

          <NavLink
            to="/news"
            onClick={() => setDrawerOpen(false)}
            className={cn(
              'nm-interactive-subtle relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap min-h-[44px] active:scale-[0.97] motion-reduce:active:scale-100',
              isBottomNewsActive && !drawerOpen ? 'text-nm-green' : 'text-nm-text-secondary'
            )}
          >
            {isBottomNewsActive && !drawerOpen && (
              <motion.span
                layoutId="mobile-bottom-active-indicator"
                transition={NM_MOTION_SPRING.nav}
                className="absolute top-0 h-[2px] w-7 rounded-full bg-nm-green"
                aria-hidden="true"
              />
            )}
            <Newspaper className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>News</span>
          </NavLink>

          <NavLink
            to="/learning"
            onClick={() => setDrawerOpen(false)}
            data-testid="mobile-nav-learning-link"
            className={cn(
              'nm-interactive-subtle relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium whitespace-nowrap min-h-[44px] active:scale-[0.97] motion-reduce:active:scale-100',
              isBottomLearningActive && !drawerOpen ? 'text-nm-green' : 'text-nm-text-secondary'
            )}
          >
            {isBottomLearningActive && !drawerOpen && (
              <motion.span
                layoutId="mobile-bottom-active-indicator"
                transition={NM_MOTION_SPRING.nav}
                className="absolute top-0 h-[2px] w-7 rounded-full bg-nm-green"
                aria-hidden="true"
              />
            )}
            <GraduationCap className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>Learning</span>
          </NavLink>
        </div>
      </nav>
      )}

      {/* Mobile Slide-In Left Sidebar Drawer (< lg) */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            key="mobile-drawer-backdrop"
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="lg:hidden fixed inset-0 z-50 flex bg-slate-950/60 dark:bg-black/70 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          >
            <motion.aside
              key="mobile-drawer-aside"
              variants={drawerVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              id="mobile-navigation-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="NorthMan navigation menu"
              data-testid="mobile-sidebar-drawer"
              onClick={(e) => e.stopPropagation()}
              className="flex h-[100dvh] w-[84vw] max-w-[304px] flex-col border-r border-nm-border bg-nm-bg-sidebar shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-nm-border-subtle px-3.5">
                <Link
                  to="/"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center min-w-0 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
                >
                  <BrandMark compact />
                </Link>
                <button
                  ref={drawerCloseRef}
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md text-nm-text-secondary hover:bg-nm-bg-hover hover:text-nm-text-primary transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {/* Market status line inside drawer */}
              <div className="flex items-center justify-between border-b border-nm-border-subtle bg-nm-bg-secondary/60 px-4 py-2">
                <FeedStatusLabel status={feedStatus} compact className="text-[11px]" />
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10.5px] tabular-nums text-nm-text-muted">
                    {formatTimestampIST(lastUpdated)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRefreshAll()}
                    aria-label="Refresh market data"
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', indicesLoading && 'animate-spin')} />
                  </button>
                </div>
              </div>

              {/* Unified Grouped Navigation */}
              {renderNavGroups(false, 'drawer', () => setDrawerOpen(false))}

              {/* Drawer Footer */}
              <div className="shrink-0 border-t border-nm-border-subtle bg-nm-bg-sidebar px-3.5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] space-y-2.5">
                {!isNativeAndroid && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setInstallModalOpen(true);
                    }}
                    data-testid="mobile-drawer-get-app-btn"
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-nm-green/35 bg-nm-green/[0.08] px-3 text-xs font-medium text-nm-green hover:bg-nm-green/[0.14] transition-colors cursor-pointer"
                  >
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                    <span>Get Android App</span>
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-nm-text-muted">
                  {DRAWER_LEGAL_LINKS.map((link) => (
                    <Link
                      key={link.to}
                      to={link.to}
                      onClick={() => setDrawerOpen(false)}
                      className="py-0.5 hover:text-nm-text-primary transition-colors"
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <AppInstallModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
      <OfflineIndicator />
      <CommandPalette />
    </div>
  );
}
