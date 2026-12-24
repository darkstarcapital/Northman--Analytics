import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Archive,
  BarChart3,
  BookOpen,
  CalendarDays,
  Compass,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '../../utils/cn';

const PRIMARY_TABS = [
  { label: 'Overview', to: '/ipo', matchPrefixes: ['/ipo'], exact: true, icon: Compass },
  {
    label: 'Open & Upcoming',
    to: '/ipo/upcoming',
    matchPrefixes: ['/ipo/upcoming', '/ipo/calendar'],
    exact: false,
    icon: CalendarDays,
  },
  {
    label: 'Past IPOs',
    to: '/ipo/library',
    matchPrefixes: ['/ipo/library'],
    exact: false,
    icon: Archive,
  },
  {
    label: 'Research & Analysis',
    to: '/ipo/performance',
    matchPrefixes: ['/ipo/performance', '/ipo/subscription', '/ipo/learning'],
    exact: false,
    icon: BarChart3,
  },
];

const RESEARCH_SUBTABS = [
  { label: 'Listing Performance', to: '/ipo/performance', icon: BarChart3 },
  { label: 'Subscription & Allotment', to: '/ipo/subscription', icon: ShieldCheck },
  { label: 'IPO Learning & Glossary', to: '/ipo/learning', icon: BookOpen },
];

export function IpoShellNav({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const showResearchSubtabs =
    pathname.startsWith('/ipo/performance') ||
    pathname.startsWith('/ipo/subscription') ||
    pathname.startsWith('/ipo/learning');

  return (
    <div className={cn('space-y-2.5', className)}>
      <nav
        aria-label="IPO Intelligence navigation"
        className="flex items-center gap-4 sm:gap-1.5 overflow-x-auto no-scrollbar border-b border-nm-border-subtle sm:pb-2.5"
      >
        {PRIMARY_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.exact
            ? pathname === tab.to
            : tab.matchPrefixes.some((p) => pathname.startsWith(p));
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={cn(
                'shrink-0 inline-flex items-center gap-1.5 border-b-2 sm:border-b sm:rounded-md sm:border px-0.5 sm:px-3 min-h-[40px] sm:min-h-0 sm:py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                isActive
                  ? 'border-nm-blue sm:border-nm-blue/50 sm:bg-nm-blue/10 text-nm-blue'
                  : 'border-transparent sm:border-nm-border-subtle sm:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary sm:hover:border-nm-border'
              )}
            >
              <Icon className="hidden sm:inline h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {showResearchSubtabs && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px]">
          {RESEARCH_SUBTABS.map((sub) => {
            const SubIcon = sub.icon;
            const active = pathname === sub.to;
            return (
              <Link
                key={sub.to}
                to={sub.to}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1 rounded border px-2.5 py-1 whitespace-nowrap transition-colors',
                  active
                    ? 'border-nm-blue/40 bg-nm-blue/5 text-nm-blue font-medium'
                    : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-muted hover:text-nm-text-primary'
                )}
              >
                <SubIcon className="h-3 w-3" aria-hidden="true" />
                <span>{sub.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
