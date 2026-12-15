import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Clock, LogOut, ShieldCheck, SlidersHorizontal, Wifi, WifiOff, X } from 'lucide-react';
import { usePaperTrading } from '../../hooks/usePaperTrading';
import { useAuth } from '../../hooks/useAuth';
import { getUsMarketSessionInfo } from '../../utils/technicalIndicators';
import { cn } from '../../utils/cn';

const SUB_TABS = [
  { label: 'Terminal', to: '/paper/terminal' },
  { label: 'Markets', to: '/paper/markets' },
  { label: 'Watchlists', to: '/paper/watchlists' },
  { label: 'Orders', to: '/paper/orders' },
  { label: 'Positions', to: '/paper/positions' },
  { label: 'Holdings', to: '/paper/holdings' },
  { label: 'Analytics', to: '/paper/analytics' },
  { label: 'History', to: '/paper/history' },
  { label: 'Journal', to: '/paper/journal' },
  { label: 'Account', to: '/paper/account' },
];

export function formatUsd(v: number | null | undefined, compact = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (compact) {
    if (Math.abs(v) >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
    if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  }
  const abs = Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `-$${abs}` : `$${abs}`;
}

export function SimulatedTradingBanner() {
  const {
    workspace,
    wsConnected,
    switchAccount,
    lastNotice,
    clearNotice,
    deleteAlert,
  } = usePaperTrading();
  const { user, logout } = useAuth();
  const location = useLocation();

  const session = useMemo(() => workspace?.session ?? getUsMarketSessionInfo(), [workspace?.session]);
  const triggeredAlerts = useMemo(
    () => (workspace?.alerts ?? []).filter((a) => !a.active && a.triggeredAt),
    [workspace?.alerts]
  );

  const acct = workspace?.account;
  const metrics = workspace?.metrics;
  const prov = workspace?.providerStatus;

  return (
    <div className="mb-3 space-y-2">
      {/* Permanent Simulated Mode Strip & Account Switcher */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3.5 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1.5 rounded border border-nm-green/40 bg-nm-green/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-nm-green whitespace-nowrap"
            title="All orders, fills, margin balances, and executions use virtual USD with zero real brokerage execution."
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>SIMULATED · VIRTUAL USD</span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-nm-text-secondary font-mono whitespace-nowrap">
            <Clock className="h-3.5 w-3.5 text-nm-blue shrink-0" />
            <span className="text-nm-text-primary font-medium">{session.label}</span>
            <span className="text-nm-text-muted">·</span>
            <span>{session.etTimeFormatted}</span>
            <span className="hidden 2xl:inline text-nm-text-muted">({session.istTimeFormatted})</span>
          </div>

          <div
            className="inline-flex items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-2 py-0.5 text-[10px] font-mono text-nm-text-secondary whitespace-nowrap"
            title="Strict $0 free market-data architecture. Alpaca IEX covers IEX venue only, not consolidated SIP NBBO."
          >
            {wsConnected ? (
              <Wifi className="h-3 w-3 text-nm-green" />
            ) : (
              <WifiOff className="h-3 w-3 text-nm-amber" />
            )}
            <span>
              {prov?.alpacaConfigured ? 'ALPACA IEX ($0)' : 'DELAYED + REPLAY ($0)'}
            </span>
          </div>
        </div>

        {/* Account Switcher, User Identity & Key Metrics */}
        <div className="flex flex-wrap items-center gap-2.5">
          {acct && metrics && (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums">
                <span className="text-nm-text-muted">Equity</span>
                <span className="font-semibold text-nm-text-primary">
                  {formatUsd(metrics.netLiquidationValue)}
                </span>
                <span className="text-nm-border">|</span>
                <span className="text-nm-text-muted">BP</span>
                <span className="font-semibold text-nm-blue">
                  {formatUsd(metrics.buyingPower)}
                </span>
                <span className="hidden sm:inline text-nm-border">|</span>
                <span className="hidden sm:inline text-nm-text-muted">Total P&L</span>
                <span
                  className={cn(
                    'hidden sm:inline font-semibold',
                    metrics.totalPnl >= 0 ? 'text-nm-green' : 'text-nm-red'
                  )}
                >
                  {metrics.totalPnl >= 0 ? '+' : ''}
                  {formatUsd(metrics.totalPnl)} ({metrics.totalReturnPercent >= 0 ? '+' : ''}
                  {metrics.totalReturnPercent.toFixed(2)}%)
                </span>
              </div>

              <select
                aria-label="Select simulated trading account"
                value={acct.id}
                onChange={(e) => switchAccount(e.target.value)}
                className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
              >
                {(workspace?.accounts ?? [acct]).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.accountType})
                  </option>
                ))}
              </select>

              <Link
                to="/paper/account"
                className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-blue transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Settings</span>
              </Link>
            </>
          )}

          {user && (
            <div className="flex items-center gap-2 border-l border-nm-border-subtle pl-2.5">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  className="h-6 w-6 rounded-full border border-nm-border object-cover"
                />
              ) : (
                <div className="flex h-6 w-6 items-center justify-center rounded-full border border-nm-border bg-nm-bg-elevated text-[10px] font-semibold text-nm-green">
                  {user.displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="hidden xl:inline max-w-[130px] truncate text-[11px] text-nm-text-secondary">
                {user.displayName}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                title="Sign out of Paper Trading"
                aria-label="Sign out of Paper Trading"
                className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2 text-[11px] text-nm-text-secondary hover:text-nm-red hover:border-nm-red/40 transition-colors cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Horizontal Module Quick-Nav Strip */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-nm-border-subtle pb-2">
        {SUB_TABS.map((t) => {
          const active = location.pathname === t.to;
          return (
            <Link
              key={t.to}
              to={t.to}
              className={cn(
                'rounded px-3 h-8 inline-flex items-center text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
                active
                  ? 'bg-nm-bg-elevated text-nm-green border border-nm-green/40'
                  : 'text-nm-text-secondary hover:text-nm-text-primary hover:bg-nm-bg-card border border-transparent'
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </div>

      {/* Margin / Liquidation Safety Warnings */}
      {metrics?.liquidationWarning && (
        <div className="rounded border border-nm-red/60 bg-nm-red/10 px-3.5 py-2 text-xs text-nm-red font-medium">
          Simulated Maintenance Margin Breach: Maintenance requirement ({formatUsd(metrics.maintenanceMarginRequired)}) exceeds Net Liquidation Value ({formatUsd(metrics.netLiquidationValue)}). Reduce exposure or reset account.
        </div>
      )}
      {!metrics?.liquidationWarning && metrics?.marginCallWarning && (
        <div className="rounded border border-nm-amber/50 bg-nm-amber/10 px-3.5 py-2 text-xs text-nm-amber">
          Simulated Margin Utilization Warning: {metrics.marginUtilizationPercent.toFixed(1)}% of equity committed to maintenance margin.
        </div>
      )}

      {/* Triggered In-App Price Alerts */}
      {triggeredAlerts.slice(0, 2).map((al) => (
        <div
          key={al.id}
          className="flex items-center justify-between gap-2 rounded border border-nm-blue/50 bg-nm-blue/10 px-3.5 py-2 text-xs text-nm-text-primary"
        >
          <div className="flex items-center gap-2">
            <Bell className="h-3.5 w-3.5 text-nm-blue shrink-0" />
            <span>{al.message ?? `${al.ticker} alert triggered`}</span>
          </div>
          <button
            type="button"
            onClick={() => void deleteAlert(al.id)}
            className="text-nm-text-secondary hover:text-nm-text-primary p-0.5 cursor-pointer"
            aria-label="Dismiss triggered alert"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {/* Live Execution Notice Toast */}
      {lastNotice && (
        <div className="flex items-center justify-between gap-2 rounded border border-nm-green/40 bg-nm-bg-card px-3.5 py-2 text-xs text-nm-green">
          <span>{lastNotice}</span>
          <button
            type="button"
            onClick={clearNotice}
            className="text-nm-text-secondary hover:text-nm-text-primary p-0.5 cursor-pointer"
            aria-label="Dismiss execution notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
