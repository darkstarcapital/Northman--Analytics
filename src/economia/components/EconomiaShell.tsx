import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Database,
  Globe2,
  Home,
  LayoutGrid,
  Menu,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import '../economia.css';

const ECO_NAV = [
  { label: 'Overview', to: '/economia', end: true, icon: LayoutGrid },
  { label: 'Countries', to: '/economia/countries', end: false, icon: Globe2 },
  { label: 'Indicators', to: '/economia/indicators', end: false, icon: BookOpen },
  { label: 'Compare', to: '/economia/compare', end: false, icon: ArrowLeftRight },
  { label: 'Rankings', to: '/economia/rankings', end: false, icon: BarChart3 },
  { label: 'Sources', to: '/economia/sources', end: false, icon: Database },
];

const ECO_DRAWER_EXTRA = [
  { label: 'Developments', to: '/economia/developments', end: false, icon: Sparkles },
];

function EconomiaLogoMark() {
  return (
    <span
      aria-hidden="true"
      className="h-8 w-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
      style={{ backgroundColor: '#0f172a' }}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
        <rect x="2.5" y="10.5" width="3" height="6.5" rx="1" fill="#93C5FD" />
        <rect x="8.5" y="6.5" width="3" height="10.5" rx="1" fill="#FFFFFF" />
        <rect x="14.5" y="3" width="3" height="14" rx="1" fill="#3B82F6" />
      </svg>
    </span>
  );
}

export function EconomiaShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (!q) {
      navigate('/economia/indicators');
    } else {
      navigate(`/economia/indicators?q=${encodeURIComponent(q)}`);
    }
    setMobileMenuOpen(false);
  };

  const handleAtlasClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (location.pathname === '/economia') {
      e.preventDefault();
      const el = document.getElementById('world-atlas');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (window.location.hash !== '#world-atlas') {
        window.history.replaceState(null, '', '/economia#world-atlas');
      }
    }
  };

  const isHomeActive = location.pathname === '/economia' && location.hash !== '#world-atlas';
  const isAtlasActive = location.pathname === '/economia' && location.hash === '#world-atlas';
  const isCompareActive = location.pathname.startsWith('/economia/compare');
  const isIndicatorsActive = location.pathname.startsWith('/economia/indicators');

  return (
    <MotionConfig reducedMotion="user">
      <div className="economia-root flex flex-col min-h-screen">
      {/* Compact Sticky Header (<=56px on mobile and desktop) */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.94)',
          borderColor: 'var(--eco-border)',
        }}
      >
        <div className="mx-auto max-w-[1440px] px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* Left: Hamburger (mobile/tablet) + Brand Mark */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border cursor-pointer transition-all duration-100 hover:bg-[#f1f5f9] active:scale-[0.96]"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink)' }}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <Link to="/economia" className="flex items-center gap-2.5 min-w-0">
              <EconomiaLogoMark />
              <span
                className="text-[15px] sm:text-base font-bold tracking-[-0.025em] whitespace-nowrap"
                style={{ color: '#0f172a' }}
              >
                NorthMan <span style={{ color: '#2563eb' }}>Economia</span>
              </span>
            </Link>
          </div>

          {/* Center: Inline Desktop Nav */}
          <nav
            aria-label="Economia navigation"
            className="hidden lg:flex items-center gap-1 min-w-0"
          >
            {ECO_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex items-center px-3 h-9 rounded-lg text-[13px] whitespace-nowrap transition-colors ${
                    isActive
                      ? 'font-semibold bg-[#eff6ff] text-[#2563eb]'
                      : 'font-medium text-[#475569] hover:text-[#0f172a] hover:bg-[#f1f5f9]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Right: Desktop quick search + High-contrast Terminal button */}
          <div className="flex items-center gap-2 shrink-0">
            <form onSubmit={handleSearch} className="hidden xl:block w-52">
              <div className="relative">
                <Search
                  className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--eco-muted)' }}
                />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search indicator..."
                  aria-label="Search Economia indicators"
                  className="eco-input w-full h-9 pl-8 pr-3 text-xs rounded-lg"
                />
              </div>
            </form>

            <Link
              to="/economia/intro?mode=to-terminal&next=/"
              className="inline-flex h-9 items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-100 cursor-pointer border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 active:scale-[0.98] md:border-transparent md:bg-[#0f172a] md:text-white md:hover:bg-[#1e293b]"
              title="Return to NorthMan Terminal"
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Terminal</span>
            </Link>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden border-t px-4 py-3.5 space-y-3 shadow-sm"
            style={{ backgroundColor: 'var(--eco-surface)', borderColor: 'var(--eco-border)' }}
          >
            <form onSubmit={handleSearch} className="relative">
              <Search
                className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--eco-muted)' }}
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search country or indicator..."
                aria-label="Search country or indicator"
                className="eco-input w-full h-11 pl-10 pr-3 text-sm"
              />
            </form>

            <div className="grid grid-cols-2 gap-2">
              {[...ECO_NAV, ...ECO_DRAWER_EXTRA].map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2 rounded-xl px-3 min-h-[44px] text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-[#eff6ff] text-[#2563eb] font-semibold'
                          : 'bg-[#f8fafc] text-[#334155] hover:bg-[#f1f5f9]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-3.5 sm:px-6 pt-4 sm:pt-7 pb-6 sm:pb-10">
        {children}
      </main>

      {/* Clean Minimal Footer (padded above mobile bottom tab bar) */}
      <footer
        className="border-t mt-8 pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8"
        style={{ backgroundColor: 'var(--eco-surface)', borderColor: 'var(--eco-border)' }}
      >
        <div
          className="mx-auto max-w-[1440px] px-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
          style={{ color: 'var(--eco-muted)' }}
        >
          <div className="space-y-1 max-w-md">
            <div className="font-semibold text-[13px]" style={{ color: 'var(--eco-ink)' }}>
              NorthMan <span style={{ color: 'var(--eco-cobalt)' }}>Economia</span>
            </div>
            <p className="leading-relaxed">
              Official statistical series from World Bank, IMF, ILOSTAT, WHO, UN Statistics, and Eurostat.
            </p>
          </div>
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 md:justify-end"
          >
            <Link to="/economia/sources" className="hover:text-[#0f172a] hover:underline">
              Sources &amp; Licenses
            </Link>
            <Link to="/economia/sources#methodology" className="hover:text-[#0f172a] hover:underline">
              Methodology
            </Link>
            <Link to="/economia/indicators" className="hover:text-[#0f172a] hover:underline">
              Indicator Explorer
            </Link>
            <Link to="/" className="hover:text-[#0f172a] hover:underline">
              NorthMan Terminal
            </Link>
            <Link to="/economia/intro" className="hover:text-[#0f172a] hover:underline">
              Replay Intro
            </Link>
          </nav>
        </div>
      </footer>

      {/* Persistent Mobile Bottom Tab Bar */}
      <nav
        aria-label="Quick mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          borderColor: 'var(--eco-border)',
        }}
      >
        <div className="grid grid-cols-4">
          <Link
            to="/economia"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] font-medium transition-all duration-100 active:scale-[0.96] ${
              isHomeActive ? 'text-[#2563eb]' : 'text-[#64748b]'
            }`}
          >
            <Home className="h-[19px] w-[19px]" strokeWidth={isHomeActive ? 2.25 : 1.75} />
            <span>Home</span>
          </Link>
          <Link
            to="/economia#world-atlas"
            onClick={handleAtlasClick}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] font-medium transition-all duration-100 active:scale-[0.96] ${
              isAtlasActive ? 'text-[#2563eb]' : 'text-[#64748b]'
            }`}
          >
            <Globe2 className="h-[19px] w-[19px]" strokeWidth={isAtlasActive ? 2.25 : 1.75} />
            <span>Atlas</span>
          </Link>
          <Link
            to="/economia/compare"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] font-medium transition-all duration-100 active:scale-[0.96] ${
              isCompareActive ? 'text-[#2563eb]' : 'text-[#64748b]'
            }`}
          >
            <ArrowLeftRight className="h-[19px] w-[19px]" strokeWidth={isCompareActive ? 2.25 : 1.75} />
            <span>Compare</span>
          </Link>
          <Link
            to="/economia/indicators"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] font-medium transition-all duration-100 active:scale-[0.96] ${
              isIndicatorsActive ? 'text-[#2563eb]' : 'text-[#64748b]'
            }`}
          >
            <BookOpen className="h-[19px] w-[19px]" strokeWidth={isIndicatorsActive ? 2.25 : 1.75} />
            <span>Indicators</span>
          </Link>
        </div>
      </nav>
    </div>
    </MotionConfig>
  );
}
