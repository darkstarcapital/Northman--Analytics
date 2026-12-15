import React, { useEffect, useRef, useState } from 'react';
import { AreaSeries, ColorType, createChart, type UTCTimestamp } from 'lightweight-charts';
import { BookOpen, Download, LogOut, Plus, RotateCcw, ShieldAlert, Trash2, UserCheck } from 'lucide-react';
import { usePaperTrading } from '../../hooks/usePaperTrading';
import { useAuth } from '../../hooks/useAuth';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import type { OrderSide } from '../../types/paper';
import { SimulatedTradingBanner, formatUsd } from '../../components/paper/SimulatedTradingBanner';
import { cn } from '../../utils/cn';

const CAPITAL_PRESETS = [10_000, 25_000, 50_000, 100_000, 250_000];

export function PaperAnalyticsPage() {
  const { workspace } = usePaperTrading();
  const { chartPalette } = useResolvedTheme();
  const analytics = workspace?.analytics;
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chartContainerRef.current;
    const curve = analytics?.equityCurve ?? [];
    if (!el || curve.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 260,
      layout: {
        background: { type: ColorType.Solid, color: chartPalette.surface },
        textColor: chartPalette.textMuted,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: { vertLines: { color: chartPalette.grid }, horzLines: { color: chartPalette.grid } },
      rightPriceScale: { borderColor: chartPalette.border },
      timeScale: { borderColor: chartPalette.border, timeVisible: true },
    });

    const first = curve[0].equity;
    const last = curve[curve.length - 1].equity;
    const positive = last >= first;

    const area = chart.addSeries(AreaSeries, {
      lineColor: positive ? chartPalette.green : chartPalette.red,
      topColor: positive
        ? (chartPalette.isDark ? 'rgba(0, 208, 132, 0.22)' : 'rgba(5, 150, 105, 0.18)')
        : (chartPalette.isDark ? 'rgba(255, 69, 103, 0.22)' : 'rgba(220, 38, 38, 0.18)'),
      bottomColor: positive ? 'rgba(0, 208, 132, 0.01)' : 'rgba(255, 69, 103, 0.01)',
      lineWidth: 2,
    });

    // Deduplicate timestamps cleanly in ascending order
    const dedup = new Map<number, number>();
    for (const pt of curve) {
      const sec = Math.floor(Date.parse(pt.time) / 1000);
      if (Number.isFinite(sec)) dedup.set(sec, pt.equity);
    }
    const pts = Array.from(dedup.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([t, v]) => ({ time: t as UTCTimestamp, value: v }));

    if (pts.length > 0) {
      area.setData(pts);
      chart.timeScale().fitContent();
    }

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0) chart.applyOptions({ width: e.contentRect.width });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [analytics?.equityCurve, chartPalette]);

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      {analytics && (
        <>
          {/* Headline Risk & Return KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Total Return (%)', value: `${analytics.totalReturnPercent >= 0 ? '+' : ''}${analytics.totalReturnPercent.toFixed(2)}%`, accent: analytics.totalReturnPercent >= 0 ? 'text-nm-green' : 'text-nm-red' },
              { label: 'Cumulative Return ($)', value: formatUsd(analytics.cumulativeReturnUsd), accent: analytics.cumulativeReturnUsd >= 0 ? 'text-nm-green' : 'text-nm-red' },
              { label: 'Max Drawdown', value: `-${analytics.maxDrawdownPercent.toFixed(2)}%`, accent: 'text-nm-red' },
              { label: 'Concentration (HHI)', value: `${analytics.concentrationHhi} / 10,000`, accent: analytics.concentrationHhi > 3500 ? 'text-nm-amber' : 'text-nm-blue' },
              { label: 'Win Rate', value: analytics.tradingStats.winRatePercent !== null ? `${analytics.tradingStats.winRatePercent.toFixed(1)}%` : '—', accent: 'text-nm-text-primary' },
              { label: 'Profit Factor', value: analytics.tradingStats.profitFactor !== null ? analytics.tradingStats.profitFactor.toFixed(2) : '—', accent: 'text-nm-green' },
              { label: 'Risk / Reward Ratio', value: analytics.riskRewardRatio !== null ? `1 : ${analytics.riskRewardRatio.toFixed(2)}` : '—', accent: 'text-nm-blue' },
              { label: 'Annualized Volatility', value: analytics.annualizedVolatilityPercent !== null ? `${analytics.annualizedVolatilityPercent.toFixed(1)}%` : 'Insufficient Data', accent: 'text-nm-text-secondary' },
            ].map((k) => (
              <div key={k.label} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
                <div className="text-[11px] text-nm-text-muted">{k.label}</div>
                <div className={cn('mt-1 font-mono text-lg font-bold tabular-nums', k.accent)}>{k.value}</div>
              </div>
            ))}
          </div>

          {/* Equity Curve Chart */}
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
                Simulated Portfolio Equity Curve (Ledger Derived)
              </h2>
              <span className="font-mono text-[11px] text-nm-text-muted">
                {analytics.equityCurve.length} snapshots
              </span>
            </div>
            <div ref={chartContainerRef} className="w-full overflow-hidden rounded border border-nm-border-subtle" style={{ height: 260 }} />
          </div>

          {/* Detailed Trading Statistics + Sector Exposure */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
                Execution Statistics (Ledger & FIFO Closed Trades)
              </h2>
              <div className="divide-y divide-nm-border-subtle text-xs font-mono tabular-nums">
                {[
                  ['Total Executed Fills', String(analytics.tradingStats.totalTrades)],
                  ['Closing Trades (Realised)', String(analytics.tradingStats.closingTrades)],
                  ['Winning / Losing Trades', `${analytics.tradingStats.winningTrades} / ${analytics.tradingStats.losingTrades}`],
                  ['Average Winning Trade', formatUsd(analytics.tradingStats.avgProfit)],
                  ['Average Losing Trade', formatUsd(analytics.tradingStats.avgLoss)],
                  ['Best Trade Realised', formatUsd(analytics.bestTradePnl)],
                  ['Worst Trade Realised', formatUsd(analytics.worstTradePnl)],
                  ['Max Consecutive Wins', String(analytics.tradingStats.consecutiveWins)],
                  ['Max Consecutive Losses', String(analytics.tradingStats.consecutiveLosses)],
                  ['Largest Open Holding', analytics.largestHolding ? `${analytics.largestHolding.ticker} (${analytics.largestHolding.weightPercent.toFixed(1)}%)` : 'None'],
                ].map(([label, val]) => (
                  <div key={label} className="py-2 flex justify-between">
                    <span className="font-sans text-nm-text-secondary">{label}</span>
                    <span className="text-nm-text-primary font-semibold">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
                Sector & Position Exposure Breakdown
              </h2>
              {analytics.sectorExposure.length === 0 ? (
                <div className="py-8 text-center text-xs text-nm-text-muted">No open exposure to break down.</div>
              ) : (
                <div className="space-y-2.5">
                  {analytics.sectorExposure.map((s) => (
                    <div key={s.sector} className="space-y-1">
                      <div className="flex justify-between text-xs font-mono tabular-nums">
                        <span className="font-sans text-nm-text-primary">{s.sector}</span>
                        <span className="text-nm-text-secondary">
                          {formatUsd(s.marketValue)} ({s.weightPercent.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-nm-bg-elevated overflow-hidden">
                        <div
                          className="h-full bg-nm-blue"
                          style={{ width: `${Math.min(100, s.weightPercent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function PaperJournalPage() {
  const { workspace, saveJournal, deleteJournal } = usePaperTrading();
  const entries = workspace?.journal ?? [];

  const [ticker, setTicker] = useState('AAPL');
  const [side, setSide] = useState<OrderSide>('BUY');
  const [strategy, setStrategy] = useState('Breakout Momentum');
  const [rationale, setRationale] = useState('');
  const [entryStrategy, setEntryStrategy] = useState('');
  const [exitStrategy, setExitStrategy] = useState('');
  const [intendedRisk, setIntendedRisk] = useState('500');
  const [lessons, setLessons] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticker.trim() || !rationale.trim()) return;
    await saveJournal({
      ticker: ticker.trim().toUpperCase(),
      side,
      strategy,
      rationale: rationale.trim(),
      entryStrategy: entryStrategy.trim(),
      exitStrategy: exitStrategy.trim(),
      intendedRiskUsd: intendedRisk ? Number(intendedRisk) : null,
      lessonsLearned: lessons.trim(),
    });
    setRationale('');
    setEntryStrategy('');
    setExitStrategy('');
    setLessons('');
  };

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
        >
          <div className="flex items-center gap-2 border-b border-nm-border-subtle pb-2.5">
            <BookOpen className="h-4 w-4 text-nm-green" />
            <h1 className="text-sm font-semibold text-nm-text-primary">Log Trade Setup & Review</h1>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Ticker</label>
              <input
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary uppercase"
              />
            </div>
            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Direction</label>
              <select
                value={side}
                onChange={(e) => setSide(e.target.value as OrderSide)}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
              >
                <option value="BUY">BUY (Long)</option>
                <option value="SHORT">SHORT</option>
                <option value="SELL">SELL (Close)</option>
                <option value="COVER">COVER</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Strategy / Playbook</label>
              <input
                type="text"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              />
            </div>
            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Intended Risk ($)</label>
              <input
                type="number"
                value={intendedRisk}
                onChange={(e) => setIntendedRisk(e.target.value)}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-nm-text-muted mb-1">Trade Rationale</label>
            <textarea
              rows={2}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Why are you taking this setup? Key catalyst, technical structure, or valuation..."
              className="w-full rounded border border-nm-border bg-nm-bg-secondary p-2 text-xs text-nm-text-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Entry Plan</label>
              <input
                type="text"
                value={entryStrategy}
                onChange={(e) => setEntryStrategy(e.target.value)}
                placeholder="VWAP reclaim / Limit @ support"
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
              />
            </div>
            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Exit / Invalidation Plan</label>
              <input
                type="text"
                value={exitStrategy}
                onChange={(e) => setExitStrategy(e.target.value)}
                placeholder="Stop below prior day low"
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-nm-text-muted mb-1">Lessons Learned / Post-Trade Notes</label>
            <textarea
              rows={2}
              value={lessons}
              onChange={(e) => setLessons(e.target.value)}
              placeholder="Execution quality, discipline notes, improvements..."
              className="w-full rounded border border-nm-border bg-nm-bg-secondary p-2 text-xs text-nm-text-primary"
            />
          </div>

          <button
            type="submit"
            className="w-full h-9 rounded bg-nm-green text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
          >
            Save Journal Entry
          </button>
        </form>

        {/* Saved Journal Entries */}
        <div className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
            Recorded Journal Log ({entries.length} Entries)
          </h2>

          {entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-nm-text-muted">
              No journal notes logged yet. Save your trade setups or attach quick notes straight from the Order Ticket.
            </div>
          ) : (
            <div className="space-y-3">
              {entries.map((j) => (
                <div key={j.id} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="font-bold text-nm-text-primary">{j.ticker}</span>
                      {j.side && <span className="text-nm-green">{j.side}</span>}
                      <span className="font-sans text-nm-blue">{j.strategy}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-mono text-nm-text-muted">
                      <span>{j.createdAt.slice(0, 16).replace('T', ' ')}</span>
                      <button
                        type="button"
                        onClick={() => void deleteJournal(j.id)}
                        className="text-nm-text-muted hover:text-nm-red cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-nm-text-primary">{j.rationale}</p>
                  {(j.entryStrategy || j.exitStrategy || j.intendedRiskUsd) && (
                    <div className="flex flex-wrap gap-3 text-[11px] text-nm-text-secondary">
                      {j.entryStrategy && <span>Entry: {j.entryStrategy}</span>}
                      {j.exitStrategy && <span>Exit: {j.exitStrategy}</span>}
                      {j.intendedRiskUsd && <span className="font-mono">Risk: {formatUsd(j.intendedRiskUsd)}</span>}
                    </div>
                  )}
                  {j.lessonsLearned && (
                    <div className="text-[11px] text-nm-amber">Lesson: {j.lessonsLearned}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PaperAccountSettingsPage() {
  const { workspace, createAccount, updateAccountSettings, resetAccount, exportTradingData } =
    usePaperTrading();
  const { user, logout, deleteAccountAndData } = useAuth();
  const acct = workspace?.account;

  const [newName, setNewName] = useState('US Swing Strategy #2');
  const [newType, setNewType] = useState<'CASH' | 'MARGIN'>('MARGIN');
  const [newCap, setNewCap] = useState<number>(100_000);

  const [resetCap, setResetCap] = useState<number>(acct?.initialCapital ?? 100_000);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteData, setConfirmDeleteData] = useState(false);
  const [profileActionMsg, setProfileActionMsg] = useState<string | null>(null);
  const [busyProfileAction, setBusyProfileAction] = useState(false);

  const [slippageInput, setSlippageInput] = useState(String(acct?.slippageBpsBase ?? 2.0));
  const [borrowInput, setBorrowInput] = useState(String(((acct?.borrowRateAnnual ?? 0.035) * 100).toFixed(2)));

  useEffect(() => {
    if (acct) {
      setSlippageInput(String(acct.slippageBpsBase));
      setBorrowInput(String((acct.borrowRateAnnual * 100).toFixed(2)));
      setResetCap(acct.initialCapital);
    }
  }, [acct?.id]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    await createAccount({ name: newName, accountType: newType, initialCapital: newCap });
    setNewName('');
  };

  const handleReset = async () => {
    await resetAccount(resetCap);
    setConfirmReset(false);
  };

  const handleExport = async () => {
    setBusyProfileAction(true);
    setProfileActionMsg(null);
    const res = await exportTradingData();
    setBusyProfileAction(false);
    if (!res.ok) setProfileActionMsg(res.error ?? 'Export failed.');
  };

  const handleDeleteWorkspace = async () => {
    setBusyProfileAction(true);
    setProfileActionMsg(null);
    const res = await deleteAccountAndData();
    setBusyProfileAction(false);
    if (!res.ok) {
      setProfileActionMsg(res.error ?? 'Failed to delete workspace data.');
    }
  };

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      {user && (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="h-10 w-10 rounded-full border border-nm-border object-cover shrink-0"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-nm-border bg-nm-bg-elevated text-xs font-bold text-nm-green shrink-0">
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-nm-text-primary truncate">
                <UserCheck className="h-3.5 w-3.5 text-nm-green shrink-0" />
                <span className="truncate">{user.displayName}</span>
              </div>
              <div className="text-xs font-mono text-nm-text-muted truncate">{user.email}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyProfileAction}
              onClick={() => void handleExport()}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-primary hover:border-nm-blue transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-nm-blue" />
              <span>Export Trading Data (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-secondary hover:text-nm-text-primary transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>

            {!confirmDeleteData ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteData(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-red/40 bg-nm-red/10 px-3 text-xs text-nm-red hover:bg-nm-red/20 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Trading Data</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyProfileAction}
                  onClick={() => void handleDeleteWorkspace()}
                  className="h-8 rounded bg-nm-red px-3 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
                >
                  Confirm Permanent Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteData(false)}
                  className="h-8 rounded border border-nm-border px-2.5 text-xs text-nm-text-secondary cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {profileActionMsg && (
            <div className="w-full text-xs text-nm-red">{profileActionMsg}</div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Simulation Rules & Margin Configuration */}
        {acct && (
          <div className="lg:col-span-6 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3.5">
            <h1 className="text-sm font-semibold text-nm-text-primary">
              Simulation Account Controls — {acct.name}
            </h1>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
                <div>
                  <div className="font-medium text-nm-text-primary">Account Structure</div>
                  <div className="text-[11px] text-nm-text-muted">
                    Margin allows simulated short selling & 2:1 buying power; Cash restricts to settled virtual cash.
                  </div>
                </div>
                <select
                  value={acct.accountType}
                  onChange={(e) =>
                    void updateAccountSettings({ accountType: e.target.value as 'CASH' | 'MARGIN' })
                  }
                  className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                >
                  <option value="MARGIN">MARGIN (2:1 BP + Shorts)</option>
                  <option value="CASH">CASH ONLY</option>
                </select>
              </div>

              <label className="flex items-center justify-between border-b border-nm-border-subtle pb-2 cursor-pointer">
                <div>
                  <div className="font-medium text-nm-text-primary">Simulated Short Selling</div>
                  <div className="text-[11px] text-nm-text-muted">
                    Permits SHORT / COVER tickets on shortable US equities & ETFs (requires Margin account).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={acct.shortSellingEnabled}
                  disabled={acct.accountType !== 'MARGIN'}
                  onChange={(e) => void updateAccountSettings({ shortSellingEnabled: e.target.checked })}
                  className="accent-nm-green h-4 w-4"
                />
              </label>

              <label className="flex items-center justify-between border-b border-nm-border-subtle pb-2 cursor-pointer">
                <div>
                  <div className="font-medium text-nm-text-primary">Extended-Hours Limit Execution</div>
                  <div className="text-[11px] text-nm-text-muted">
                    Enables Pre-Market (04:00–09:30 ET) and After-Hours (16:00–20:00 ET) Limit orders.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={acct.extendedHoursEnabled}
                  onChange={(e) => void updateAccountSettings({ extendedHoursEnabled: e.target.checked })}
                  className="accent-nm-green h-4 w-4"
                />
              </label>

              <label className="flex items-center justify-between border-b border-nm-border-subtle pb-2 cursor-pointer">
                <div>
                  <div className="font-medium text-nm-text-primary">Fractional Share Orders</div>
                  <div className="text-[11px] text-nm-text-muted">
                    Supports fractional share quantities (down to 0.0001) on eligible Market and Limit orders.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={acct.fractionalEnabled}
                  onChange={(e) => void updateAccountSettings({ fractionalEnabled: e.target.checked })}
                  className="accent-nm-green h-4 w-4"
                />
              </label>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-nm-text-muted mb-1">Base Slippage Model (bps)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="50"
                      value={slippageInput}
                      onChange={(e) => setSlippageInput(e.target.value)}
                      className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                    />
                    <button
                      type="button"
                      onClick={() => void updateAccountSettings({ slippageBpsBase: Number(slippageInput) || 2 })}
                      className="h-8 rounded border border-nm-border bg-nm-bg-elevated px-2.5 text-xs text-nm-green cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-nm-text-muted mb-1">Simulated Short Borrow Rate (%/yr)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      max="100"
                      value={borrowInput}
                      onChange={(e) => setBorrowInput(e.target.value)}
                      className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void updateAccountSettings({
                          borrowRateAnnual: Math.max(0, (Number(borrowInput) || 3.5) / 100),
                        })
                      }
                      className="h-8 rounded border border-nm-border bg-nm-bg-elevated px-2.5 text-xs text-nm-green cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Guarded Account Reset */}
            <div className="rounded border border-nm-red/30 bg-nm-red/5 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-nm-red">
                <ShieldAlert className="h-4 w-4" />
                <span>Guarded Account Reset (Reset Count: {acct.resetCount})</span>
              </div>
              <p className="text-[11px] text-nm-text-secondary">
                Closes all open working orders, clears tax lots, preserves audit ledger reset history, and restores starting virtual USD capital.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={resetCap}
                  onChange={(e) => setResetCap(Number(e.target.value))}
                  className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                >
                  {CAPITAL_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      Reset to {formatUsd(p)}
                    </option>
                  ))}
                </select>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-red/50 bg-nm-bg-secondary px-3 text-xs font-medium text-nm-red cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Initiate Reset</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReset()}
                      className="h-8 rounded bg-nm-red px-3 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
                    >
                      Confirm Reset Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="h-8 rounded border border-nm-border px-2.5 text-xs text-nm-text-secondary cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Create Additional Virtual Account + Zero-Cost Architecture Summary */}
        <div className="lg:col-span-6 space-y-4">
          <form
            onSubmit={handleCreateAccount}
            className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
          >
            <div className="flex items-center gap-2 border-b border-nm-border-subtle pb-2">
              <Plus className="h-4 w-4 text-nm-green" />
              <h2 className="text-sm font-semibold text-nm-text-primary">Create New Virtual US Account</h2>
            </div>

            <div>
              <label className="block text-[11px] text-nm-text-muted mb-1">Account Label</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Momentum Day-Trade Lab"
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-nm-text-muted mb-1">Account Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as 'CASH' | 'MARGIN')}
                  className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
                >
                  <option value="MARGIN">MARGIN</option>
                  <option value="CASH">CASH</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-nm-text-muted mb-1">Starting Capital Preset</label>
                <select
                  value={newCap}
                  onChange={(e) => setNewCap(Number(e.target.value))}
                  className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                >
                  {CAPITAL_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {formatUsd(p)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-9 rounded bg-nm-blue text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
            >
              Create & Switch to Virtual Account
            </button>
          </form>

          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2 text-xs">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
              Zero-Cost Market Data & Execution Architecture Disclosure
            </h2>
            <p className="text-[11px] text-nm-text-secondary leading-relaxed">
              NorthMan Paper Trading operates under a strictly <strong className="text-nm-green">$0 / Zero Paid Subscriptions</strong> data design:
            </p>
            <ul className="space-y-1.5 text-[11px] text-nm-text-secondary list-disc pl-4">
              <li>
                <strong className="text-nm-text-primary">Alpaca Basic (Free):</strong> When optional free keys are configured, streams real-time trades & quotes strictly from the <span className="font-mono text-nm-blue">IEX-ONLY</span> venue (not consolidated SIP NBBO).
              </li>
              <li>
                <strong className="text-nm-text-primary">Massive Stocks Basic (Free):</strong> Optional free-tier daily/EOD OHLCV bars throttled safely under 5 requests/minute.
              </li>
              <li>
                <strong className="text-nm-text-primary">SEC EDGAR & Public Exchange Fallback:</strong> Keyless SEC issuer master + free public delayed quotes & historical OHLCV bars with explicit <span className="font-mono">DELAYED</span> / <span className="font-mono">MARKET CLOSED</span> status and simulated NBBO disclosure.
              </li>
              <li>
                <strong className="text-nm-text-primary">24/7 Historical Bar Replay:</strong> Simulates Market, Limit, Stop, Stop-Limit, Trailing Stop, Bracket, and OCO orders against genuine historical OHLCV bars without fabricating live ticks.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
