import React, { useState } from 'react';
import { CheckCircle2, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import { useAuth } from '../hooks/useAuth';
import type { Timeframe } from '../types/terminal';
import type { ThemePreference } from '../utils/theme';
import { formatTimestampIST } from '../utils/formatters';
import { FeedStatusLabel } from '../components/ui/StatusText';

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    value: 'dark',
    label: 'Dark',
    subtitle: 'Institutional high-contrast dark terminal',
    icon: Moon,
  },
  {
    value: 'light',
    label: 'Light',
    subtitle: 'Clean editorial daylight research workspace',
    icon: Sun,
  },
  {
    value: 'system',
    label: 'System',
    subtitle: 'Follows your device OS appearance automatically',
    icon: Monitor,
  },
];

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
  const { settings, updateSettings, resetLocalWorkspace } = workspace;
  const [savedNotice, setSavedNotice] = useState(false);

  const flashSaved = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="space-y-4 md:space-y-6 max-w-4xl">
      <section className="flex flex-wrap items-end justify-between gap-2 border-b border-nm-border-subtle pb-4 md:pb-5">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Settings
          </h1>
          <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
            Configure terminal appearance, number formatting, chart defaults, table density, and workspace preferences.
          </p>
        </div>
        {savedNotice && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-nm-green">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Preferences saved</span>
          </div>
        )}
      </section>

      {/* Appearance & Theme */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">Appearance &amp; Theme</h2>
            <p className="mt-0.5 text-xs text-nm-text-muted">
              Switch immediately across all terminal pages, data tables, charts, and NorthMan AI visuals.
              {user ? ' Synced with your signed-in cloud profile.' : ''}
            </p>
          </div>
          <span className="rounded border border-nm-border bg-nm-bg-secondary px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-nm-text-secondary">
            Active: {settings.theme ?? 'dark'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Theme preference">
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
                className={`flex items-start gap-3 rounded-md border p-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-nm-green bg-nm-green/10'
                    : 'border-nm-border bg-nm-bg-secondary hover:border-nm-blue/60 hover:bg-nm-bg-hover'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border ${
                    active
                      ? 'border-nm-green/40 bg-nm-green/15 text-nm-green'
                      : 'border-nm-border bg-nm-bg-card text-nm-text-secondary'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-nm-text-primary">{option.label}</span>
                    {active && (
                      <span className="h-2 w-2 rounded-full bg-nm-green shrink-0" />
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-nm-text-muted">
                    {option.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card divide-y divide-nm-border-subtle">
        {/* Number Format */}
        <div className="flex flex-col gap-3 p-4 md:p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-medium text-nm-text-primary">Number &amp; Currency Format</div>
            <div className="text-xs text-nm-text-muted">
              Switch between Indian numbering (₹1,25,450.00 / Cr) and International commas.
            </div>
          </div>
          <select
            value={settings.numberFormat}
            onChange={(e) => {
              updateSettings({ numberFormat: e.target.value as 'indian' | 'international' });
              flashSaved();
            }}
            aria-label="Number format"
            className="h-11 md:h-9 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-base md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="indian">Indian (₹1,25,450.00 · Cr)</option>
            <option value="international">International (₹125,450.00)</option>
          </select>
        </div>

        {/* International Dual-Currency Display */}
        <div className="flex flex-col gap-3 p-4 md:p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-medium text-nm-text-primary">International Currency Display</div>
            <div className="text-xs text-nm-text-muted">
              Show global stocks in original listing currency, indicative INR equivalent, or both.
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
            className="h-11 md:h-9 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-base md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="both">Both (Original Currency + Indicative INR)</option>
            <option value="original">Original Listing Currency Only ($ / € / £)</option>
            <option value="inr">INR Equivalent Primary (₹)</option>
          </select>
        </div>

        {/* Default Timeframe */}
        <div className="flex flex-col gap-3 p-4 md:p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-medium text-nm-text-primary">Default Index Chart Horizon</div>
            <div className="text-xs text-nm-text-muted">
              Initial timeframe loaded when opening Defense, Bank, or IT Index pages.
            </div>
          </div>
          <select
            value={settings.defaultTimeframe}
            onChange={(e) => {
              updateSettings({ defaultTimeframe: e.target.value as Timeframe });
              flashSaved();
            }}
            aria-label="Default chart timeframe"
            className="h-11 md:h-9 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 font-mono text-base md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            {(['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', 'ALL'] as Timeframe[]).map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
        </div>

        {/* Table Density */}
        <div className="flex items-center justify-between gap-3 p-4 md:p-5">
          <div>
            <div className="text-sm font-medium text-nm-text-primary">Compact Data Tables</div>
            <div className="text-xs text-nm-text-muted">
              Tighten constituent row padding for higher desktop information density.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.compactTables}
            onClick={() => {
              updateSettings({ compactTables: !settings.compactTables });
              flashSaved();
            }}
            className="inline-flex min-h-[44px] min-w-[48px] md:min-h-0 md:min-w-0 items-center justify-end cursor-pointer shrink-0"
          >
            <span
              className={`block h-7 w-12 rounded-full border transition-colors p-0.5 ${
                settings.compactTables
                  ? 'border-nm-green bg-nm-green/20'
                  : 'border-nm-border bg-nm-bg-secondary'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full transition-transform ${
                  settings.compactTables
                    ? 'translate-x-5 bg-nm-green'
                    : 'translate-x-0 bg-nm-text-muted'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Sidebar Default */}
        <div className="flex items-center justify-between gap-3 p-4 md:p-5">
          <div>
            <div className="text-sm font-medium text-nm-text-primary">Collapse Sidebar by Default</div>
            <div className="text-xs text-nm-text-muted">
              Start desktop sessions with the compact icon navigation rail.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sidebarCollapsedDefault}
            onClick={() => {
              updateSettings({
                sidebarCollapsedDefault: !settings.sidebarCollapsedDefault,
              });
              flashSaved();
            }}
            className="inline-flex min-h-[44px] min-w-[48px] md:min-h-0 md:min-w-0 items-center justify-end cursor-pointer shrink-0"
          >
            <span
              className={`block h-7 w-12 rounded-full border transition-colors p-0.5 ${
                settings.sidebarCollapsedDefault
                  ? 'border-nm-green bg-nm-green/20'
                  : 'border-nm-border bg-nm-bg-secondary'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full transition-transform ${
                  settings.sidebarCollapsedDefault
                    ? 'translate-x-5 bg-nm-green'
                    : 'translate-x-0 bg-nm-text-muted'
                }`}
              />
            </span>
          </button>
        </div>
      </section>

      {/* Feed Connection Summary */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-nm-text-primary">Data Connections</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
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
            <div className="mt-1 font-mono text-nm-text-secondary">
              {formatTimestampIST(lastUpdated)}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => void Promise.all([refreshMarketData(), refreshNews()])}
            className="inline-flex items-center justify-center rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 min-h-[44px] md:min-h-0 md:py-1.5 w-full sm:w-auto text-xs font-medium text-nm-text-primary hover:border-nm-blue cursor-pointer"
          >
            Force Refresh Data Feeds
          </button>

          <button
            type="button"
            onClick={() => {
              resetLocalWorkspace();
              flashSaved();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-red/40 bg-nm-red/10 px-3.5 min-h-[44px] md:min-h-0 md:py-1.5 w-full sm:w-auto text-xs font-medium text-nm-red hover:bg-nm-red/15 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Local Portfolio &amp; Watchlists</span>
          </button>
        </div>
      </section>
    </div>
  );
}
