import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Plus, Star, Trash2 } from 'lucide-react';
import { usePaperTrading } from '../../hooks/usePaperTrading';
import type { AlertCondition } from '../../types/paper';
import { SimulatedTradingBanner } from '../../components/paper/SimulatedTradingBanner';
import { cn } from '../../utils/cn';

export function PaperWatchlistsPage() {
  const navigate = useNavigate();
  const {
    workspace,
    quotes,
    subscribeTickers,
    createWatchlist,
    updateWatchlist,
    deleteWatchlist,
    createAlert,
    deleteAlert,
  } = usePaperTrading();

  const watchlists = workspace?.watchlists ?? [];
  const alerts = workspace?.alerts ?? [];
  const [selectedWlId, setSelectedWlId] = useState<string | null>(null);
  const activeWl = useMemo(
    () => watchlists.find((w) => w.id === selectedWlId) ?? watchlists[0] ?? null,
    [watchlists, selectedWlId]
  );

  const [newWlName, setNewWlName] = useState('');
  const [addSymbol, setAddSymbol] = useState('');

  const [alertTicker, setAlertTicker] = useState('AAPL');
  const [alertCond, setAlertCond] = useState<AlertCondition>('ABOVE');
  const [alertThreshold, setAlertThreshold] = useState('250');

  const handleCreateWl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWlName.trim()) return;
    await createWatchlist(newWlName.trim(), ['SPY', 'AAPL']);
    setNewWlName('');
  };

  const handleAddTicker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWl || !addSymbol.trim()) return;
    const sym = addSymbol.trim().toUpperCase();
    subscribeTickers([sym]);
    await updateWatchlist(activeWl.id, {
      tickers: Array.from(new Set([...activeWl.tickers, sym])),
    });
    setAddSymbol('');
  };

  const handleRemoveTicker = async (sym: string) => {
    if (!activeWl) return;
    await updateWatchlist(activeWl.id, {
      tickers: activeWl.tickers.filter((t) => t !== sym),
      favorites: activeWl.favorites.filter((t) => t !== sym),
    });
  };

  const handleToggleFav = async (sym: string) => {
    if (!activeWl) return;
    const isFav = activeWl.favorites.includes(sym);
    await updateWatchlist(activeWl.id, {
      favorites: isFav ? activeWl.favorites.filter((t) => t !== sym) : [...activeWl.favorites, sym],
    });
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(alertThreshold);
    if (!alertTicker.trim() || !Number.isFinite(num)) return;
    await createAlert(alertTicker.trim().toUpperCase(), alertCond, num);
  };

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Watchlist Selector + Ticker Table */}
        <div className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-3">
            <h1 className="text-sm font-semibold text-nm-text-primary">US Trading Watchlists</h1>
            <form onSubmit={handleCreateWl} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newWlName}
                onChange={(e) => setNewWlName(e.target.value)}
                placeholder="New list name..."
                className="h-8 w-40 rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
              />
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1 rounded border border-nm-green/40 bg-nm-green/10 px-2.5 text-xs font-medium text-nm-green cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create List</span>
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {watchlists.map((wl) => (
              <div key={wl.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setSelectedWlId(wl.id)}
                  className={cn(
                    'rounded-l border px-3 h-7 text-xs font-medium cursor-pointer',
                    activeWl?.id === wl.id
                      ? 'border-nm-blue bg-nm-bg-elevated text-nm-blue'
                      : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
                  )}
                >
                  {wl.name} ({wl.tickers.length})
                </button>
                {!wl.isDefault && (
                  <button
                    type="button"
                    onClick={() => void deleteWatchlist(wl.id)}
                    className="rounded-r border border-l-0 border-nm-border bg-nm-bg-secondary px-1.5 h-7 text-nm-text-muted hover:text-nm-red cursor-pointer"
                    title="Delete watchlist"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {activeWl && (
            <>
              <form onSubmit={handleAddTicker} className="flex items-center gap-2">
                <input
                  type="text"
                  value={addSymbol}
                  onChange={(e) => setAddSymbol(e.target.value)}
                  placeholder="Add US ticker (e.g. NVDA, AVGO, TSM, QQQ)..."
                  className="h-8 flex-1 rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary uppercase"
                />
                <button
                  type="submit"
                  className="h-8 rounded border border-nm-border bg-nm-bg-elevated px-3 text-xs font-medium text-nm-text-primary hover:border-nm-green cursor-pointer"
                >
                  Add Symbol
                </button>
              </form>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                      <th className="py-2 pr-2">Fav</th>
                      <th className="py-2 pr-3">Ticker</th>
                      <th className="py-2 pr-3 text-right">Last Price</th>
                      <th className="py-2 pr-3 text-right">Bid / Ask</th>
                      <th className="py-2 pr-3 text-right">Change %</th>
                      <th className="py-2 pr-3">Feed</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                    {activeWl.tickers.map((sym) => {
                      const q = quotes[sym];
                      const isFav = activeWl.favorites.includes(sym);
                      return (
                        <tr key={sym} className="hover:bg-nm-bg-hover">
                          <td className="py-2 pr-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleFav(sym)}
                              className="cursor-pointer"
                            >
                              <Star className={cn('h-3.5 w-3.5', isFav ? 'fill-nm-amber text-nm-amber' : 'text-nm-text-muted')} />
                            </button>
                          </td>
                          <td className="py-2 pr-3 font-semibold text-nm-text-primary">{sym}</td>
                          <td className="py-2 pr-3 text-right">
                            {q?.price ? `$${q.price.toFixed(2)}` : '—'}
                          </td>
                          <td className="py-2 pr-3 text-right text-nm-text-secondary">
                            {q?.bid && q?.ask ? `${q.bid.toFixed(2)} / ${q.ask.toFixed(2)}` : '—'}
                          </td>
                          <td
                            className={cn(
                              'py-2 pr-3 text-right font-semibold',
                              q?.changePercent === null || q?.changePercent === undefined
                                ? 'text-nm-text-muted'
                                : q.changePercent >= 0
                                  ? 'text-nm-green'
                                  : 'text-nm-red'
                            )}
                          >
                            {q?.changePercent !== null && q?.changePercent !== undefined
                              ? `${q.changePercent >= 0 ? '+' : ''}${q.changePercent.toFixed(2)}%`
                              : '—'}
                          </td>
                          <td className="py-2 pr-3 font-sans text-[10px] text-nm-text-muted">
                            {q?.freshness ?? 'DELAYED'}
                          </td>
                          <td className="py-2 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/paper/terminal?symbol=${encodeURIComponent(sym)}`)}
                              className="text-nm-green hover:underline cursor-pointer"
                            >
                              Trade
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveTicker(sym)}
                              className="text-nm-text-muted hover:text-nm-red cursor-pointer"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Right: In-App Price & Technical Alerts Engine */}
        <div className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-nm-border-subtle pb-2.5">
            <Bell className="h-4 w-4 text-nm-blue" />
            <h2 className="text-sm font-semibold text-nm-text-primary">Simulated Price & Volatility Alerts</h2>
          </div>

          <form onSubmit={handleCreateAlert} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={alertTicker}
              onChange={(e) => setAlertTicker(e.target.value.toUpperCase())}
              placeholder="Ticker"
              className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary uppercase"
            />
            <select
              value={alertCond}
              onChange={(e) => setAlertCond(e.target.value as AlertCondition)}
              className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
            >
              <option value="ABOVE">Price Above ($)</option>
              <option value="BELOW">Price Below ($)</option>
              <option value="PCT_CHANGE_UP">% Move Up (&ge;%)</option>
              <option value="PCT_CHANGE_DOWN">% Move Down (&le;-%)</option>
              <option value="DAY_HIGH">Breaks Day High</option>
              <option value="DAY_LOW">Breaks Day Low</option>
            </select>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.01"
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
              />
              <button
                type="submit"
                className="h-8 shrink-0 rounded bg-nm-blue px-3 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
              >
                Set
              </button>
            </div>
          </form>

          <div className="divide-y divide-nm-border-subtle">
            {alerts.length === 0 ? (
              <div className="py-6 text-center text-xs text-nm-text-muted">
                No alerts configured. Alerts evaluate live as new quotes stream into the engine.
              </div>
            ) : (
              alerts.map((al) => (
                <div key={al.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-semibold text-nm-text-primary">{al.ticker}</span>
                      <span className="text-nm-text-secondary">{al.condition}</span>
                      <span className="text-nm-blue">{al.threshold}</span>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px]',
                          al.active
                            ? 'bg-nm-green/15 text-nm-green'
                            : 'bg-nm-amber/15 text-nm-amber'
                        )}
                      >
                        {al.active ? 'ARMED' : 'TRIGGERED'}
                      </span>
                    </div>
                    {al.message && <div className="mt-0.5 text-[11px] text-nm-text-secondary">{al.message}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteAlert(al.id)}
                    className="text-nm-text-muted hover:text-nm-red p-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
