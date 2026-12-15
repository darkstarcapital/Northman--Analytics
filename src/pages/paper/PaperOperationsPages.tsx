import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw } from 'lucide-react';
import { usePaperTrading } from '../../hooks/usePaperTrading';
import { SimulatedTradingBanner, formatUsd } from '../../components/paper/SimulatedTradingBanner';
import { cn } from '../../utils/cn';

export function PaperOrdersPage() {
  const navigate = useNavigate();
  const { workspace, cancelOrder } = usePaperTrading();
  const [filter, setFilter] = useState<'ALL' | 'WORKING' | 'FILLED' | 'CANCELLED' | 'REJECTED'>('ALL');
  const [symQuery, setSymQuery] = useState('');

  const filtered = useMemo(() => {
    return (workspace?.orders ?? []).filter((o) => {
      if (filter === 'WORKING' && !['PENDING', 'ACCEPTED', 'PARTIALLY_FILLED'].includes(o.status)) return false;
      if (filter === 'FILLED' && o.status !== 'FILLED') return false;
      if (filter === 'CANCELLED' && o.status !== 'CANCELLED' && o.status !== 'EXPIRED') return false;
      if (filter === 'REJECTED' && o.status !== 'REJECTED') return false;
      if (symQuery.trim() && !o.ticker.includes(symQuery.trim().toUpperCase())) return false;
      return true;
    });
  }, [workspace?.orders, filter, symQuery]);

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-3">
          <div>
            <h1 className="text-sm font-semibold text-nm-text-primary">Simulated Orders & Routing Blotter</h1>
            <p className="text-[11px] text-nm-text-muted">
              Inspect working, partially filled, filled, cancelled, expired, and stale/margin-rejected orders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={symQuery}
              onChange={(e) => setSymQuery(e.target.value)}
              placeholder="Filter ticker..."
              className="h-8 w-36 rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary uppercase"
            />
            <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 text-[11px]">
              {(['ALL', 'WORKING', 'FILLED', 'CANCELLED', 'REJECTED'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cn(
                    'rounded px-2.5 py-1 cursor-pointer',
                    filter === f ? 'bg-nm-bg-elevated text-nm-green' : 'text-nm-text-muted hover:text-nm-text-primary'
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-nm-text-muted">
              No simulated orders match this filter.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                  <th className="py-2 pr-3">Submitted</th>
                  <th className="py-2 pr-3">Ticker</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3">Order Type</th>
                  <th className="py-2 pr-3 text-right">Qty (Filled)</th>
                  <th className="py-2 pr-3 text-right">Trigger / Limit</th>
                  <th className="py-2 pr-3 text-right">Avg Fill</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Notes / Reject Reason</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                {filtered.map((o) => {
                  const working = ['PENDING', 'ACCEPTED', 'PARTIALLY_FILLED'].includes(o.status);
                  return (
                    <tr key={o.id} className="hover:bg-nm-bg-hover">
                      <td className="py-2 pr-3 text-nm-text-muted">{o.submittedAt.slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/paper/terminal?symbol=${o.ticker}`)}
                          className="font-semibold text-nm-blue hover:underline cursor-pointer"
                        >
                          {o.ticker}
                        </button>
                      </td>
                      <td className={cn('py-2 pr-3 font-semibold', o.side === 'BUY' || o.side === 'COVER' ? 'text-nm-green' : 'text-nm-red')}>
                        {o.side}
                      </td>
                      <td className="py-2 pr-3 text-nm-text-secondary">
                        {o.orderType} ({o.timeInForce})
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {o.quantity} ({o.filledQuantity})
                      </td>
                      <td className="py-2 pr-3 text-right text-nm-text-secondary">
                        {o.limitPrice ? `L:$${o.limitPrice.toFixed(2)}` : ''}{' '}
                        {o.stopPrice ? `S:$${o.stopPrice.toFixed(2)}` : ''}
                        {!o.limitPrice && !o.stopPrice ? 'MKT' : ''}
                      </td>
                      <td className="py-2 pr-3 text-right text-nm-text-primary">
                        {o.avgFillPrice ? `$${o.avgFillPrice.toFixed(2)}` : '—'}
                      </td>
                      <td
                        className={cn(
                          'py-2 pr-3 font-semibold',
                          o.status === 'FILLED'
                            ? 'text-nm-green'
                            : o.status === 'REJECTED' || o.status === 'CANCELLED'
                              ? 'text-nm-red'
                              : 'text-nm-amber'
                        )}
                      >
                        {o.status}
                      </td>
                      <td className="py-2 pr-3 font-sans text-[11px] text-nm-text-secondary max-w-[260px]">
                        {o.rejectReason ?? o.executionNotes ?? '—'}
                      </td>
                      <td className="py-2 text-right">
                        {working && (
                          <button
                            type="button"
                            onClick={() => void cancelOrder(o.id)}
                            className="rounded border border-nm-red/50 px-2 py-0.5 text-[11px] text-nm-red hover:bg-nm-red/10 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

export function PaperPositionsPage() {
  const navigate = useNavigate();
  const { workspace, closePosition } = usePaperTrading();
  const positions = workspace?.positions ?? [];

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-3">
          <div>
            <h1 className="text-sm font-semibold text-nm-text-primary">Open Long & Short Positions</h1>
            <p className="text-[11px] text-nm-text-muted">
              Live mark-to-market simulated exposure aggregated across open FIFO tax lots.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/paper/terminal')}
            className="rounded border border-nm-green/40 bg-nm-green/10 px-3 h-8 text-xs font-medium text-nm-green cursor-pointer"
          >
            Open Trading Terminal
          </button>
        </div>

        <div className="overflow-x-auto">
          {positions.length === 0 ? (
            <div className="py-10 text-center text-xs text-nm-text-muted">
              No open simulated positions. Place an order in the Trading Terminal (or turn on Bar Replay outside RTH).
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                  <th className="py-2 pr-3">Ticker</th>
                  <th className="py-2 pr-3">Company</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3 text-right">Qty</th>
                  <th className="py-2 pr-3 text-right">Avg Entry</th>
                  <th className="py-2 pr-3 text-right">Current Price</th>
                  <th className="py-2 pr-3 text-right">Market Value</th>
                  <th className="py-2 pr-3 text-right">Weight</th>
                  <th className="py-2 pr-3 text-right">Unrealised P&L</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                {positions.map((p) => (
                  <tr key={`${p.ticker}:${p.side}`} className="hover:bg-nm-bg-hover">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/paper/terminal?symbol=${p.ticker}`)}
                        className="font-semibold text-nm-blue hover:underline cursor-pointer"
                      >
                        {p.ticker}
                      </button>
                    </td>
                    <td className="py-2 pr-3 font-sans text-nm-text-secondary max-w-[200px] truncate">{p.companyName}</td>
                    <td className={cn('py-2 pr-3 font-semibold', p.side === 'LONG' ? 'text-nm-green' : 'text-nm-red')}>
                      {p.side}
                    </td>
                    <td className="py-2 pr-3 text-right">{p.quantity}</td>
                    <td className="py-2 pr-3 text-right">${p.avgEntryPrice.toFixed(2)}</td>
                    <td className="py-2 pr-3 text-right">{p.currentPrice ? `$${p.currentPrice.toFixed(2)}` : '—'}</td>
                    <td className="py-2 pr-3 text-right">{formatUsd(p.marketValue)}</td>
                    <td className="py-2 pr-3 text-right text-nm-text-secondary">{p.weightPercent.toFixed(1)}%</td>
                    <td className={cn('py-2 pr-3 text-right font-semibold', p.unrealisedPnl >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                      {p.unrealisedPnl >= 0 ? '+' : ''}
                      {formatUsd(p.unrealisedPnl)} ({p.returnPercent >= 0 ? '+' : ''}
                      {p.returnPercent.toFixed(2)}%)
                    </td>
                    <td className="py-2 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void closePosition({ ticker: p.ticker, side: p.side, quantity: p.quantity / 2 })}
                        className="rounded border border-nm-border bg-nm-bg-secondary px-2 py-0.5 text-[11px] text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                      >
                        Close 50%
                      </button>
                      <button
                        type="button"
                        onClick={() => void closePosition({ ticker: p.ticker, side: p.side })}
                        className="rounded border border-nm-red/40 bg-nm-bg-secondary px-2 py-0.5 text-[11px] text-nm-red hover:bg-nm-red/10 cursor-pointer"
                      >
                        Close 100%
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

export function PaperHoldingsPage() {
  const { workspace, syncCorporateActions } = usePaperTrading();
  const [syncingCa, setSyncingCa] = useState(false);
  const [caNotice, setCaNotice] = useState<string | null>(null);

  const metrics = workspace?.metrics;
  const lots = workspace?.lots ?? [];
  const actions = workspace?.corporateActions ?? [];

  const handleSyncCa = async () => {
    setSyncingCa(true);
    setCaNotice(null);
    try {
      const applied = await syncCorporateActions();
      setCaNotice(
        applied.length > 0
          ? `Applied ${applied.length} corporate action(s) to open lots.`
          : 'No unapplied splits or dividends found since your open lot entry dates.'
      );
    } finally {
      setSyncingCa(false);
    }
  };

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      {/* Valuation Summary Cards */}
      {metrics && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Net Liquidation Value', value: formatUsd(metrics.netLiquidationValue), accent: 'text-nm-text-primary' },
            { label: 'Virtual Cash Available', value: formatUsd(metrics.virtualCash), accent: 'text-nm-green' },
            { label: 'Buying Power', value: formatUsd(metrics.buyingPower), accent: 'text-nm-blue' },
            { label: 'Margin Utilization', value: `${metrics.marginUtilizationPercent.toFixed(1)}%`, accent: metrics.marginCallWarning ? 'text-nm-red' : 'text-nm-text-secondary' },
            { label: 'Long Market Value', value: formatUsd(metrics.longMarketValue), accent: 'text-nm-text-primary' },
            { label: 'Short Market Value', value: formatUsd(metrics.shortMarketValue), accent: 'text-nm-text-primary' },
            { label: 'Realised P&L (FIFO)', value: formatUsd(metrics.realisedPnl), accent: metrics.realisedPnl >= 0 ? 'text-nm-green' : 'text-nm-red' },
            { label: 'Unrealised P&L', value: formatUsd(metrics.unrealisedPnl), accent: metrics.unrealisedPnl >= 0 ? 'text-nm-green' : 'text-nm-red' },
          ].map((c) => (
            <div key={c.label} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="text-[11px] text-nm-text-muted">{c.label}</div>
              <div className={cn('mt-1 font-mono text-lg font-bold tabular-nums', c.accent)}>{c.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Open FIFO Tax Lots */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
          FIFO Tax Lots Breakdown ({lots.length} Open Lots)
        </h2>
        <div className="overflow-x-auto">
          {lots.length === 0 ? (
            <div className="py-6 text-center text-xs text-nm-text-muted">No open tax lots.</div>
          ) : (
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                  <th className="py-2 pr-3">Lot ID</th>
                  <th className="py-2 pr-3">Ticker</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3 text-right">Open Qty</th>
                  <th className="py-2 pr-3 text-right">Entry Cost/Sh</th>
                  <th className="py-2 pr-3 text-right">Total Cost Basis</th>
                  <th className="py-2">Opened At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {lots.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 text-nm-text-muted">{l.id}</td>
                    <td className="py-2 pr-3 font-semibold text-nm-text-primary">{l.ticker}</td>
                    <td className={cn('py-2 pr-3', l.side === 'LONG' ? 'text-nm-green' : 'text-nm-red')}>{l.side}</td>
                    <td className="py-2 pr-3 text-right">{l.quantityOpen}</td>
                    <td className="py-2 pr-3 text-right">${l.entryPrice.toFixed(4)}</td>
                    <td className="py-2 pr-3 text-right">{formatUsd(l.quantityOpen * l.entryPrice)}</td>
                    <td className="py-2 text-nm-text-muted">{l.openedAt.slice(0, 19).replace('T', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Corporate Actions Synchronization */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
              Corporate Actions Ledger (Splits & Dividends)
            </h2>
            <p className="text-[11px] text-nm-text-muted">
              Applies real Yahoo/Exchange split & cash dividend events since lot open dates without double counting.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSyncCa()}
            disabled={syncingCa}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-blue/50 bg-nm-blue/10 px-3 text-xs font-medium text-nm-blue cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', syncingCa && 'animate-spin')} />
            <span>Sync Corporate Actions</span>
          </button>
        </div>

        {caNotice && <div className="text-xs text-nm-green">{caNotice}</div>}

        {actions.length === 0 ? (
          <div className="py-4 text-xs text-nm-text-muted">No corporate actions applied to this account yet.</div>
        ) : (
          <div className="divide-y divide-nm-border-subtle text-xs font-mono">
            {actions.map((ca) => (
              <div key={ca.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-nm-text-primary">{ca.ticker}</span> ·{' '}
                  <span className="text-nm-blue">{ca.actionType}</span> ({ca.exDate})
                  <div className="font-sans text-[11px] text-nm-text-secondary">{ca.description}</div>
                </div>
                <div className="text-right">
                  {ca.cashCredit !== 0 && (
                    <span className={ca.cashCredit >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                      {formatUsd(ca.cashCredit)}
                    </span>
                  )}
                  {ca.sharesDelta !== 0 && (
                    <span className="text-nm-green">+{ca.sharesDelta} sh</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PaperHistoryPage() {
  const { workspace } = usePaperTrading();
  const fills = workspace?.fills ?? [];
  const ledger = workspace?.ledger ?? [];

  const exportCsv = () => {
    const header = 'FillID,Timestamp,Ticker,Side,Quantity,Price,SlippageBps,SpreadCost,RealisedPnl,Mode,Source\n';
    const lines = fills
      .map(
        (f) =>
          `${f.id},${f.executedAt},${f.ticker},${f.side},${f.quantity},${f.price},${f.slippageBps},${f.spreadCost},${f.realisedPnl ?? ''},${f.executionMode},"${f.feedSource}"`
      )
      .join('\n');
    const blob = new Blob([header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `northman-paper-fills-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-3">
          <div>
            <h1 className="text-sm font-semibold text-nm-text-primary">Executed Trade Book ({fills.length} Fills)</h1>
            <p className="text-[11px] text-nm-text-muted">
              Permanent execution log with bid/ask benchmark, slippage bps, spread cost, and FIFO realised P&L.
            </p>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={fills.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-primary hover:border-nm-green disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          {fills.length === 0 ? (
            <div className="py-6 text-center text-xs text-nm-text-muted">No executed fills yet.</div>
          ) : (
            <table className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                  <th className="py-2 pr-3">Executed At</th>
                  <th className="py-2 pr-3">Ticker</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3 text-right">Qty</th>
                  <th className="py-2 pr-3 text-right">Fill Price</th>
                  <th className="py-2 pr-3 text-right">Ref Bid / Ask</th>
                  <th className="py-2 pr-3 text-right">Slippage / Spread</th>
                  <th className="py-2 pr-3 text-right">Realised P&L</th>
                  <th className="py-2">Feed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {fills.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2 pr-3 text-nm-text-muted">{f.executedAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 pr-3 font-semibold text-nm-text-primary">{f.ticker}</td>
                    <td className={cn('py-2 pr-3 font-semibold', f.side === 'BUY' || f.side === 'COVER' ? 'text-nm-green' : 'text-nm-red')}>
                      {f.side}
                    </td>
                    <td className="py-2 pr-3 text-right">{f.quantity}</td>
                    <td className="py-2 pr-3 text-right">${f.price.toFixed(2)}</td>
                    <td className="py-2 pr-3 text-right text-nm-text-secondary">
                      {f.referenceBid ? `$${f.referenceBid.toFixed(2)}` : '—'} /{' '}
                      {f.referenceAsk ? `$${f.referenceAsk.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-2 pr-3 text-right text-nm-text-secondary">
                      {f.slippageBps}bps / ${f.spreadCost.toFixed(2)}
                    </td>
                    <td
                      className={cn(
                        'py-2 pr-3 text-right font-semibold',
                        f.realisedPnl === null ? 'text-nm-text-muted' : f.realisedPnl >= 0 ? 'text-nm-green' : 'text-nm-red'
                      )}
                    >
                      {f.realisedPnl !== null ? formatUsd(f.realisedPnl) : 'Opening'}
                    </td>
                    <td className="py-2 font-sans text-[11px] text-nm-text-muted">{f.feedSource}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Audit Cash Ledger */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
          Transaction-Driven Cash Audit Ledger ({ledger.length} Entries)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Event Type</th>
                <th className="py-2 pr-3">Ticker</th>
                <th className="py-2 pr-3 text-right">Cash Delta</th>
                <th className="py-2 pr-3 text-right">Cash After</th>
                <th className="py-2">Audit Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {ledger.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 text-nm-text-muted">{l.createdAt.slice(0, 19).replace('T', ' ')}</td>
                  <td className="py-2 pr-3 text-nm-blue">{l.type}</td>
                  <td className="py-2 pr-3 text-nm-text-primary">{l.ticker ?? '—'}</td>
                  <td className={cn('py-2 pr-3 text-right font-semibold', l.amountCash >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                    {l.amountCash >= 0 ? '+' : ''}
                    {formatUsd(l.amountCash)}
                  </td>
                  <td className="py-2 pr-3 text-right text-nm-text-primary">{formatUsd(l.balanceAfter)}</td>
                  <td className="py-2 font-sans text-[11px] text-nm-text-secondary">{l.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
