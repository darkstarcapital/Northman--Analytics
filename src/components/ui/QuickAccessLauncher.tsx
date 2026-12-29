import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  CandlestickChart,
  Globe,
  GraduationCap,
  Landmark,
  Newspaper,
  PieChart,
  Radar,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../utils/cn';
import { NM_MOTION_EASE, useNmReducedMotion } from '../../motion';

export interface QuickAccessItem {
  id: string;
  label: string;
  subtitle?: string;
  to: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  accentClass: string;
  glowVariant?: 'emerald' | 'blue' | 'amber';
  iconMotionClass?: string;
  badge?: string;
  featured?: boolean;
}

export const QUICK_ACCESS_ITEMS: QuickAccessItem[] = [
  {
    id: 'stocks',
    label: 'Stocks',
    subtitle: 'Explore Indian & Global Equities',
    to: '/markets',
    icon: CandlestickChart,
    accentClass: 'text-nm-green',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-stocks',
    featured: true,
  },
  {
    id: 'mutual-funds',
    label: 'Mutual Funds',
    to: '/asset-intelligence/mutual-funds',
    icon: PieChart,
    accentClass: 'text-nm-green',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-pie',
  },
  {
    id: 'etfs',
    label: 'ETFs',
    to: '/asset-intelligence/etfs',
    icon: BarChart3,
    accentClass: 'text-nm-blue',
    glowVariant: 'blue',
    iconMotionClass: 'nm-icon-bars',
  },
  {
    id: 'debt-securities',
    label: 'Debt Securities',
    to: '/asset-intelligence/debt',
    icon: Landmark,
    accentClass: 'text-nm-text-secondary',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-landmark',
  },
  {
    id: 'fixed-income',
    label: 'Fixed Income',
    to: '/asset-intelligence/fixed-income',
    icon: TrendingUp,
    accentClass: 'text-nm-green',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-trend',
  },
  {
    id: 'riskray',
    label: 'RiskRay',
    to: '/riskray',
    icon: ShieldAlert,
    accentClass: 'text-nm-amber',
    glowVariant: 'amber',
    iconMotionClass: 'nm-icon-risk',
    badge: 'Beta',
  },
  {
    id: 'shark-lens',
    label: 'Shark Lens',
    to: '/shark-lens',
    icon: Radar,
    accentClass: 'text-nm-green',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-scan',
  },
  {
    id: 'ipo-centre',
    label: 'IPO Centre',
    to: '/ipo',
    icon: Building2,
    accentClass: 'text-nm-blue',
    glowVariant: 'blue',
    iconMotionClass: 'nm-icon-ipo',
  },
  {
    id: 'global-markets',
    label: 'Global Markets',
    to: '/markets?region=global',
    icon: Globe,
    accentClass: 'text-nm-text-secondary',
    glowVariant: 'blue',
    iconMotionClass: 'nm-icon-globe',
  },
  {
    id: 'news',
    label: 'News',
    to: '/news',
    icon: Newspaper,
    accentClass: 'text-nm-blue',
    glowVariant: 'blue',
    iconMotionClass: 'nm-icon-news',
  },
  {
    id: 'paper-trading',
    label: 'Paper Trading',
    to: '/paper/terminal',
    icon: Activity,
    accentClass: 'text-nm-green',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-activity',
  },
  {
    id: 'learning',
    label: 'Learning',
    to: '/learning',
    icon: GraduationCap,
    accentClass: 'text-nm-green',
    glowVariant: 'emerald',
    iconMotionClass: 'nm-icon-learn',
  },
  {
    id: 'portfolio',
    label: 'Portfolio',
    to: '/portfolio',
    icon: Briefcase,
    accentClass: 'text-nm-amber',
    glowVariant: 'amber',
    iconMotionClass: 'nm-icon-portfolio',
  },
];

export function QuickAccessLauncher({ className }: { className?: string }) {
  const reduced = useNmReducedMotion();

  return (
    <section
      aria-label="Quick access to NorthMan features"
      data-testid="quick-access-launcher"
      className={cn(className)}
    >
      {/* 4x4 symmetric grid on mobile/tablet (Stocks 2x2 + 12 tiles) and 8x2 on xl desktop (Stocks 2x2 + 6x2 tiles) */}
      <div className="grid grid-cols-4 gap-1.5 min-[380px]:gap-2 md:gap-2.5 xl:grid-cols-8">
        {QUICK_ACCESS_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          const glowClass =
            item.glowVariant === 'blue'
              ? 'nm-interactive-blue'
              : item.glowVariant === 'amber'
                ? 'nm-interactive-amber'
                : 'nm-interactive';

          const sweepClass =
            item.glowVariant === 'blue'
              ? 'nm-border-sweep nm-border-sweep-blue'
              : item.glowVariant === 'amber'
                ? 'nm-border-sweep nm-border-sweep-amber'
                : 'nm-border-sweep';

          const staggerDelay = Math.min(idx * 0.035, 0.35);

          if (item.featured) {
            return (
              <motion.div
                key={item.id}
                className="col-span-2 row-span-2 flex min-w-0"
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0, ease: NM_MOTION_EASE.out }}
              >
                <Link
                  to={item.to}
                  data-testid={`quick-access-${item.id}`}
                  aria-label={`${item.label} — ${item.subtitle ?? 'Open module'}`}
                  className={cn(
                    'group nm-interactive-featured nm-border-sweep flex w-full min-w-0 flex-col justify-between rounded-xl border border-nm-green/35 p-2.5 min-[380px]:p-3 md:p-4 active:scale-[0.97]',
                    'bg-gradient-to-br from-nm-green/[0.11] via-nm-bg-card to-nm-bg-card dark:from-nm-green/[0.14] dark:via-nm-bg-card dark:to-nm-bg-elevated/90',
                    'hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100',
                    'shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_20px_-14px_rgba(5,150,105,0.45)] dark:shadow-[0_0_0_1px_rgba(0,208,132,0.12),0_10px_28px_-14px_rgba(0,208,132,0.46)]'
                  )}
                >
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <span className="inline-flex h-9 w-9 min-[380px]:h-10 min-[380px]:w-10 shrink-0 items-center justify-center rounded-lg border border-nm-green/25 bg-nm-green/[0.12] text-nm-green transition-colors duration-200 group-hover:border-nm-green/45 group-hover:bg-nm-green/[0.18]">
                      <Icon
                        className={cn(
                          'h-5 w-5 min-[380px]:h-[22px] min-[380px]:w-[22px]',
                          item.iconMotionClass
                        )}
                        aria-hidden={true}
                      />
                    </span>
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-nm-green/80 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-nm-green motion-reduce:transform-none">
                      <ArrowUpRight className="h-4 w-4" aria-hidden={true} />
                    </span>
                  </div>

                  <div className="relative z-10 mt-1.5 min-w-0 space-y-0.5">
                    <div className="text-[15px] min-[380px]:text-base md:text-[17px] font-semibold tracking-tight text-nm-text-primary leading-tight">
                      {item.label}
                    </div>
                    {item.subtitle && (
                      <div className="text-[10.5px] min-[380px]:text-[11px] md:text-[11.5px] leading-snug text-nm-text-secondary dark:text-slate-400 line-clamp-2">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                </Link>
              </motion.div>
            );
          }

          return (
            <motion.div
              key={item.id}
              className="flex min-w-0"
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: staggerDelay, ease: NM_MOTION_EASE.out }}
            >
              <Link
                to={item.to}
                data-testid={`quick-access-${item.id}`}
                className={cn(
                  'group relative flex w-full min-w-0 min-h-[52px] flex-col items-center justify-center gap-1 rounded-lg border border-nm-border-subtle bg-nm-bg-card px-1 py-1.5 text-center active:scale-[0.97] motion-reduce:active:scale-100',
                  glowClass,
                  sweepClass,
                  'md:min-h-[46px] md:flex-row md:justify-start md:gap-2 md:rounded-md md:px-2.5 md:py-1.5 md:text-left'
                )}
              >
                {item.badge && (
                  <span
                    aria-label={`${item.badge} status`}
                    className="absolute right-1 top-1 z-20 rounded-xs border border-nm-amber/35 bg-nm-amber/12 px-1 py-[1px] font-mono text-[8px] font-semibold uppercase leading-none tracking-wide text-nm-amber md:right-1.5 md:top-1/2 md:-translate-y-1/2"
                  >
                    {item.badge}
                  </span>
                )}
                <span
                  className={cn(
                    'relative z-10 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-nm-bg-secondary/90 transition-colors duration-150 group-hover:bg-nm-bg-elevated',
                    item.accentClass
                  )}
                >
                  <Icon
                    className={cn('h-[16px] w-[16px] md:h-[15px] md:w-[15px]', item.iconMotionClass)}
                    aria-hidden={true}
                  />
                </span>
                <span
                  className={cn(
                    'relative z-10 max-w-full break-words text-[9.5px] min-[360px]:text-[10px] min-[390px]:text-[10.5px] font-medium leading-[1.15] text-nm-text-primary md:text-[11.5px] md:leading-tight md:truncate',
                    item.badge && 'md:pr-8'
                  )}
                >
                  {item.label}
                </span>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
