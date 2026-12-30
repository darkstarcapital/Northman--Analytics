import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import { useAuth } from '../hooks/useAuth';
import type { Timeframe } from '../types/terminal';
import type { ThemePreference } from '../utils/theme';
import { formatTimestampIST } from '../utils/formatters';
import { FeedStatusLabel } from '../components/ui/StatusText';
import { cn } from '../utils/cn';

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    value: 'dark',
    label: 'Dark',
    subtitle: 'High-contrast dark terminal',
    icon: Moon,
  },
  {
    value: 'light',
    label: 'Light',
    subtitle: 'Editorial daylight research view',
    icon: Sun,
  },
  {
    value: 'system',
    label: 'System',
    subtitle: 'Match device appearance',
    icon: Monitor,
  },
];

function SettingsSwitch({
  checked,
  label,
  onToggle,
  testId,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      onClick={onToggle}
      className="inline-flex min-h-[40px] min-w-[48px] md:min-h-0 md:min-w-0 items-center justify-end cursor-pointer shrink-0"
    >
      <span
        className={cn(
          'block h-6 w-11 rounded-full border transition-colors p-0.5',
          checked ? 'border-nm-green bg-nm-green/20' : 'border-nm-border bg-nm-bg-secondary'
        )}
      >
        <span
          className={cn(
            'block h-4.5 w-4.5 rounded-full transition-transform',
            checked ? 'translate-x-5 bg-nm-green' : 'translate-x-0 bg-nm-text-muted'
          )}
        />
      </span>
    </button>
  );
}

export function SettingsPage() {
  const {
    workspace,
    feedStatus,
    lastUpdated,
    newsStatus,
    refreshMarketData,
    refreshNews,
  } = useTerminalData();
  const { user } = useAuth();
  const { settings, updateSettings, resetPreferencesOnly, resetLocalWorkspace } = workspace;
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<'none' | 'prefs' | 'workspace'>('none');

  const flashSaved = (msg = 'Preferences saved') => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  return (
    <div className="space-y-5 max-w-4xl pb-6">
      <section className="flex flex-wrap items-end justify-between gap-2 border-b border-nm-border-subtle pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Settings
          </h1>
          <p className="mt-0.5 text-xs text-nm-text-secondary">
            Appearance, accessibility, formatting, and local workspace preferences.
          </p>
        </div>
        {savedNotice && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-nm-green">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{savedNotice}</span>
          </div>
        )}
      </section>

      {/* 1. Appearance & Accessibility */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
            Appearance &amp; Accessibility
          </h2>
          <span className="font-mono text-[10px] uppercase tracking-wider text-nm-text-muted">
            Active: {settings.theme ?? 'dark'}
          </span>
        </div>

        <div className="p-4 md:p-5 space-y-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Theme preference">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = (settings.theme ?? 'dark') === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`theme-option-${option.value}`}
                  onClick={() => {
                    updateSettings({ theme: option.value });
                    flashSaved();
                  }}
                  className={cn(
                    'flex items-start gap-3 rounded-md border p-3 text-left transition-colors cursor-pointer',
                    active
                      ? 'border-nm-green bg-nm-green/10'
                      : 'border-nm-border bg-nm-bg-secondary hover:border-nm-blue/50 hover:bg-nm-bg-hover'
                  )}
                >
                  <div
                    className={cn(
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border',
                      active
                        ? 'border-nm-green/40 bg-nm-green/15 text-nm-green'
                        : 'border-nm-border bg-nm-bg-card text-nm-text-secondary'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-nm-text-primary">{option.label}</span>
                      {active && <span className="h-2 w-2 rounded-full bg-nm-green shrink-0" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-nm-text-muted">{option.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="divide-y divide-nm-border-subtle border-t border-nm-border-subtle pt-1">
            {/* Display Density */}
            <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-medium text-nm-text-primary">Display Density</div>
                <div className="text-xs text-nm-text-muted">
                  Tighten table row spacing across screeners and index constituent lists.
                </div>
              </div>
              <div className="inline-flex rounded-md border border-nm-border bg-nm-bg-secondary p-0.5 self-start sm:self-auto">
                {[
                  { id: false, label: 'Comfortable' },
                  { id: true, label: 'Compact' },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      updateSettings({ compactTables: opt.id });
                      flashSaved();
                    }}
                    className={cn(
                      'rounded px-3 py-1 text-xs font-medium cursor-pointer transition-colors',
                      settings.compactTables === opt.id
                        ? 'bg-nm-bg-elevated text-nm-green shadow-xs'
                        : 'text-nm-text-secondary hover:text-nm-text-primary'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Text Scale */}
            <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-medium text-nm-text-primary">Text Size</div>
                <div className="text-xs text-nm-text-muted">
                  Adjust base reading size across research tables, articles, and guides.
                </div>
              </div>
              <div className="inline-flex rounded-md border border-nm-border bg-nm-bg-secondary p-0.5 self-start sm:self-auto">
                {[
                  { id: 'standard' as const, label: 'Standard' },
                  { id: 'large' as const, label: 'Large' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      updateSettings({ textScale: opt.id });
                      flashSaved();
                    }}
                    className={cn(
                      'rounded px-3 py-1 text-xs font-medium cursor-pointer transition-colors',
                      (settings.textScale ?? 'standard') === opt.id
                        ? 'bg-nm-bg-elevated text-nm-green shadow-xs'
                        : 'text-nm-text-secondary hover:text-nm-text-primary'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reduced Motion */}
            <div className="flex items-center justify-between gap-3 py-3.5">
              <div>
                <div className="text-sm font-medium text-nm-text-primary">Reduce Motion</div>
                <div className="text-xs text-nm-text-muted">
                  Minimize interface animations, transitions, and continuous ticker scrolling.
                </div>
              </div>
              <SettingsSwitch
                checked={Boolean(settings.reducedMotion)}
                label="Reduce motion"
                testId="settings-reduced-motion"
                onToggle={() => {
                  updateSettings({ reducedMotion: !settings.reducedMotion });
                  flashSaved();
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Numbers, Currency & Market Defaults */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
            Numbers, Currency &amp; Workspace Defaults
          </h2>
        </div>

        <div className="divide-y divide-nm-border-subtle">
          <div className="flex flex-col gap-2.5 p-4 md:px-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium text-nm-text-primary">Number Format</div>
              <div className="text-xs text-nm-text-muted">
                Indian (₹1,25,450.00 / Cr) or International comma grouping.
              </div>
            </div>
            <select
              value={settings.numberFormat}
              onChange={(e) => {
                updateSettings({ numberFormat: e.target.value as 'indian' | 'international' });
                flashSaved();
              }}
              aria-label="Number format"
              className="h-10 md:h-9 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-sm md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
            >
              <option value="indian">Indian (₹1,25,450.00 · Cr)</option>
              <option value="international">International (₹125,450.00)</option>
            </select>
          </div>

          <div className="flex flex-col gap-2.5 p-4 md:px-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium text-nm-text-primary">Global Currency Display</div>
              <div className="text-xs text-nm-text-muted">
                Show listing currency, indicative INR equivalent, or both.
              </div>
            </div>
            <select
              value={settings.currencyDisplay ?? 'both'}
              onChange={(e) => {
                updateSettings({
                  currencyDisplay: e.target.value as 'both' | 'original' | 'inr',
                });
                flashSaved();
              }}
              aria-label="International currency display preference"
              className="h-10 md:h-9 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-sm md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
            >
              <option value="both">Both (Original + Indicative INR)</option>
              <option value="original">Original Listing Currency Only</option>
              <option value="inr">INR Equivalent Primary</option>
            </select>
          </div>

          <div className="flex flex-col gap-2.5 p-4 md:px-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium text-nm-text-primary">Default Index Chart Horizon</div>
              <div className="text-xs text-nm-text-muted">
                Initial timeframe loaded on proprietary index detail views.
              </div>
            </div>
            <select
              value={settings.defaultTimeframe}
              onChange={(e) => {
                updateSettings({ defaultTimeframe: e.target.value as Timeframe });
                flashSaved();
              }}
              aria-label="Default chart timeframe"
              className="h-10 md:h-9 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 font-mono text-sm md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
            >
              {(['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', 'ALL'] as Timeframe[]).map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 p-4 md:px-5">
            <div>
              <div className="text-sm font-medium text-nm-text-primary">Collapse Sidebar by Default</div>
              <div className="text-xs text-nm-text-muted">
                Start desktop sessions with the compact icon navigation rail.
              </div>
            </div>
            <SettingsSwitch
              checked={settings.sidebarCollapsedDefault}
              label="Collapse sidebar by default"
              onToggle={() => {
                updateSettings({
                  sidebarCollapsedDefault: !settings.sidebarCollapsedDefault,
                });
                flashSaved();
              }}
            />
          </div>
        </div>
      </section>

      {/* 3. Storage & Data Feeds */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
            Storage, Privacy &amp; Data Feeds
          </h2>
        </div>

        <div className="p-4 md:p-5 space-y-4">
          <div className="flex items-start gap-2.5 rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3 text-xs text-nm-text-secondary">
            <ShieldCheck className="h-4 w-4 text-nm-blue shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-nm-text-primary">Local vs. synced data:</strong> Display settings, watchlists,
              local portfolio tracking, recently viewed stocks, and Learning progress are stored in your browser.
              {user
                ? ' Your theme preference and Paper Trading ledger also sync with your signed-in account.'
                : ' Paper Trading accounts require sign-in; all research settings work directly as a guest.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="text-nm-text-muted">Market Benchmarks</div>
              <div className="mt-1">
                <FeedStatusLabel status={feedStatus} compact />
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="text-nm-text-muted">RSS Financial Wire</div>
              <div className="mt-1 font-medium text-nm-text-primary capitalize">{newsStatus}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="text-nm-text-muted">Last Sync</div>
              <div className="mt-1 font-mono text-nm-text-secondary tabular-nums">
                {formatTimestampIST(lastUpdated)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                void Promise.all([refreshMarketData(), refreshNews()]);
                flashSaved('Data feeds refreshed');
              }}
              className="inline-flex items-center justify-center rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 h-9 text-xs font-medium text-nm-text-primary hover:border-nm-blue cursor-pointer"
            >
              Refresh Data Feeds
            </button>

            <button
              type="button"
              onClick={() => setConfirmReset('prefs')}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-secondary px-3.5 h-9 text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Preferences</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmReset('workspace')}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-red/40 bg-nm-red/10 px-3.5 h-9 text-xs font-medium text-nm-red hover:bg-nm-red/15 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Local Watchlists &amp; Portfolio</span>
            </button>
          </div>

          {/* Safe inline reset confirmation */}
          {confirmReset !== 'none' && (
            <div className="rounded-md border border-nm-amber/40 bg-nm-amber/10 p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
              <div className="text-nm-text-primary">
                {confirmReset === 'prefs'
                  ? 'Reset theme, density, text size, motion, and format settings to defaults? Your watchlists and portfolio stay intact.'
                  : 'Reset all local watchlists, portfolio holdings, and display preferences to defaults? Signed-in Paper Trading data is unaffected.'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReset('none')}
                  className="rounded border border-nm-border bg-nm-bg-card px-3 py-1.5 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmReset === 'prefs') {
                      resetPreferencesOnly();
                      flashSaved('Preferences reset to defaults');
                    } else {
                      resetLocalWorkspace();
                      flashSaved('Local workspace reset');
                    }
                    setConfirmReset('none');
                  }}
                  className="rounded bg-nm-red px-3 py-1.5 font-semibold text-white cursor-pointer"
                >
                  Confirm Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-nm-green">
            <Activity className="h-3.5 w-3.5" />
            <span>Live Market Data Feed</span>
          </div>
          <p className="text-[11px] text-nm-text-secondary">
            View real-time NSE equity quotes, feed status, 5,000-instrument allocation, and active market data providers.
          </p>
        </div>
        <Link
          to="/market-data"
          className="inline-flex items-center justify-center rounded-md border border-nm-green/40 bg-nm-green/10 px-3.5 h-9 text-xs font-medium text-nm-green hover:bg-nm-green/15 whitespace-nowrap shrink-0"
        >
          Open Live Feed
        </Link>
      </section>
    </div>
  );
}
