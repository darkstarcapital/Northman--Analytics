import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Globe2,
  LayoutGrid,
  Menu,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { BrandLogoImage } from '../../components/ui/BrandMark';
import '../economia.css';

const ECO_NAV = [
  { label: 'Overview', to: '/economia', end: true, icon: LayoutGrid },
  { label: 'Countries', to: '/economia/countries', end: false, icon: Globe2 },
  { label: 'Indicators', to: '/economia/indicators', end: false, icon: BookOpen },
  { label: 'Compare', to: '/economia/compare', end: false, icon: ArrowLeftRight },
  { label: 'Rankings', to: '/economia/rankings', end: false, icon: BarChart3 },
  { label: 'Developments', to: '/economia/developments', end: false, icon: Sparkles },
];

export function EconomiaShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (!q) {
      navigate('/economia/indicators');
      return;
    }
    navigate(`/economia/indicators?q=${encodeURIComponent(q)}`);
    setMobileMenuOpen(false);
  };

  return (
    <div className="economia-root flex flex-col min-h-screen">
      {/* Top Editorial Header */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.94)',
          borderColor: 'var(--eco-border)',
        }}
      >
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Product Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Economia menu"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border cursor-pointer"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink)' }}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link to="/economia" className="flex items-center gap-2.5 group">
              <div
                className="h-8 w-8 rounded-lg flex items-center justify-center border"
                style={{
                  backgroundColor: 'var(--eco-bg)',
                  borderColor: 'var(--eco-border)',
                }}
              >
                <BrandLogoImage className="h-5 w-5" alt="" />
              </div>
              <div className="leading-tight">
                <div
                  className="text-[15px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--eco-ink)' }}
                >
                  NorthMan <span style={{ color: 'var(--eco-cobalt)' }}>Economia</span>
                </div>
                <div
                  className="hidden sm:block text-[10.5px] font-medium tracking-[0.01em]"
                  style={{ color: 'var(--eco-muted)' }}
                >
                  Global Economic Observatory
                </div>
              </div>
            </Link>
          </div>

          {/* Center: Prominent Editorial Search */}
          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md mx-2">
            <div className="relative w-full">
              <Search
                className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--eco-muted)' }}
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search indicators, GDP, inflation, unemployment..."
                aria-label="Search Economia indicators"
                className="eco-input w-full h-9 pl-9 pr-3 text-[13px]"
              />
            </div>
          </form>

          {/* Right: Terminal Switch */}
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/economia/intro?mode=to-terminal&next=/"
              className="eco-btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap"
              title="Return to NorthMan Financial Terminal"
            >
              <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--eco-ink-soft)' }} />
              <span>Terminal</span>
            </Link>
          </div>
        </div>

        {/* Desktop Secondary Editorial Nav Strip */}
        <nav
          aria-label="Economia navigation"
          className="hidden lg:block border-t"
          style={{ borderColor: 'var(--eco-border)', backgroundColor: 'var(--eco-surface)' }}
        >
          <div className="mx-auto max-w-[1440px] px-6 flex items-center gap-1 h-11 overflow-x-auto">
            {ECO_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 px-3 h-full text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                      isActive ? 'font-semibold' : ''
                    }`
                  }
                  style={({ isActive }) => ({
                    color: isActive ? 'var(--eco-cobalt)' : 'var(--eco-ink-soft)',
                    borderBottomColor: isActive ? 'var(--eco-cobalt)' : 'transparent',
                  })}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden border-t px-4 py-3 space-y-3"
            style={{ backgroundColor: 'var(--eco-surface)', borderColor: 'var(--eco-border)' }}
          >
            <form onSubmit={handleSearch} className="relative">
              <Search
                className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--eco-muted)' }}
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search countries, indicators, concepts..."
                aria-label="Search Economia indicators"
                className="eco-input w-full h-10 pl-9 pr-3 text-sm"
              />
            </form>
            <div className="grid grid-cols-2 gap-1.5">
              {ECO_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium"
                    style={({ isActive }) => ({
                      backgroundColor: isActive ? 'var(--eco-cobalt-soft)' : 'var(--eco-surface-alt)',
                      color: isActive ? 'var(--eco-cobalt)' : 'var(--eco-ink-soft)',
                    })}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>

      {/* Understated Editorial Footer */}
      <footer
        className="border-t mt-14 py-8"
        style={{ backgroundColor: 'var(--eco-surface)', borderColor: 'var(--eco-border)' }}
      >
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 flex flex-col lg:flex-row lg:items-start justify-between gap-6 text-xs" style={{ color: 'var(--eco-muted)' }}>
          <div className="max-w-md space-y-1.5">
            <div className="font-semibold text-[13px]" style={{ color: 'var(--eco-ink)' }}>
              NorthMan Economia
            </div>
            <p className="leading-relaxed">
              An institutional global economic research platform built on official, attributed statistical series for countries, territories, and international aggregates.
            </p>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2.5 lg:justify-end">
            <Link to="/about" className="hover:underline">
              About Economia
            </Link>
            <Link to="/economia/sources" className="hover:underline">
              Data Sources &amp; Attribution
            </Link>
            <Link to="/contact" className="hover:underline">
              Contact
            </Link>
            <Link to="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:underline">
              Terms of Use
            </Link>
            <Link to="/" className="font-semibold hover:underline" style={{ color: 'var(--eco-cobalt)' }}>
              NorthMan Analytics
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
