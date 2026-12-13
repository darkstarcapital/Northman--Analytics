import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Star,
} from 'lucide-react';
import { usePaperTrading } from '../../hooks/usePaperTrading';
import type {
  ExecutionMode,
  OhlcvBar,
  OrderSide,
  OrderType,
  TimeInForce,
  USSecurityRecord,
  USSecurityType,
} from '../../types/paper';
import { PaperTerminalChart } from '../../components/paper/PaperTerminalChart';
import { SimulatedTradingBanner, formatUsd } from '../../components/paper/SimulatedTradingBanner';
import { computeSlippageBps } from '../../utils/paperTradingEngine';
import { LearnTermButton } from '../../components/learning/LearnTermButton';
import { cn } from '../../utils/cn';

type BottomTab = 'open_orders' | 'positions' | 'holdings' | 'fills' | 'order_history' | 'activity';

export function PaperTerminalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    workspace,
    quotes,
    activeTicker,
    setActiveTicker,
    recentTickers,
    subscribeTickers,
    searchSecurities,
    submitOrder,
    cancelOrder,
    closePosition,
    stepReplayBar,
    updateWatchlist,
    saveJournal,
  } = usePaperTrading();

  // Sync URL ?symbol=... if navigated from Markets/Watchlists/Positions
  useEffect(() => {
    const paramSym = searchParams.get('symbol');
    if (paramSym && paramSym.toUpperCase() !== activeTicker) {
      setActiveTicker(paramSym);
    }
  }, [searchParams, activeTicker, setActiveTicker]);

  const selectTicker = (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    setActiveTicker(clean);
    subscribeTickers([clean]);
    setSearchParams({ symbol: clean }, { replace: true });
  };

  // Left Panel State
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [leftMode, setLeftMode] = useState<'watchlist' | 'search' | 'recent'>('watchlist');
  const [searchQuery, setSearchQuery] = useState('');
  const [secTypeFilter, setSecTypeFilter] = useState<'EQUITIES_ONLY' | 'All' | USSecurityType>('EQUITIES_ONLY');
  const [includeDelisted, setIncludeDelisted] = useState(false);
  const [searchResults, setSearchResults] = useState<USSecurityRecord[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searching, setSearching] = useState(false);
  const [activeSecRecord, setActiveSecRecord] = useState<USSecurityRecord | null>(null);

  // Historical Replay State
  const [replayMode, setReplayMode] = useState(false);
  const [activeReplayBar, setActiveReplayBar] = useState<OhlcvBar | null>(null);

  // Order Ticket State
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [quantity, setQuantity] = useState('10');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [trailMode, setTrailMode] = useState<'amount' | 'percent'>('percent');
  const [trailValue, setTrailValue] = useState('2.5');
  const [stopLossPrice, setStopLossPrice] = useState('');
  const [takeProfitPrice, setTakeProfitPrice] = useState('');
  const [ocoLimitPrice, setOcoLimitPrice] = useState('');
  const [ocoStopPrice, setOcoStopPrice] = useState('');
  const [tif, setTif] = useState<TimeInForce>('DAY');
  const [extendedHours, setExtendedHours] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ticketFeedback, setTicketFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [journalNote, setJournalNote] = useState('');

  // Bottom Workspace Tab State
  const [bottomTab, setBottomTab] = useState<BottomTab>('open_orders');

  // Load security metadata when activeTicker changes
  useEffect(() => {
    let active = true;
    subscribeTickers([activeTicker]);
    void searchSecurities({ q: activeTicker, securityType: 'All', includeDelisted: true, limit: 5 }).then(
      (res) => {
        if (!active) return;
        const exact = res.items.find((r) => r.ticker === activeTicker) ?? res.items[0] ?? null;
        setActiveSecRecord(exact);
      }
    );
    return () => {
      active = false;
    };
  }, [activeTicker, searchSecurities, subscribeTickers]);

  // Execute search when in Search mode or query changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearching(true);
      void searchSecurities({
        q: searchQuery || undefined,
        securityType: secTypeFilter,
        includeDelisted,
        limit: 30,
      })
        .then((res) => {
          setSearchResults(res.items);
          setSearchTotal(res.totalMatching);
        })
        .finally(() => setSearching(false));
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, secTypeFilter, includeDelisted, searchSecurities]);

  const activeQuote = quotes[activeTicker] ?? null;
  const effectivePrice = replayMode
    ? activeReplayBar?.close ?? activeQuote?.price ?? activeSecRecord?.price ?? null
    : activeQuote?.price ?? activeSecRecord?.price ?? null;

  // Autofill sensible reference prices when ticker/price changes & inputs are blank
  useEffect(() => {
    if (!effectivePrice) return;
    setLimitPrice(effectivePrice.toFixed(2));
    setStopPrice((effectivePrice * (side === 'BUY' ? 1.02 : 0.98)).toFixed(2));
    setStopLossPrice((effectivePrice * 0.95).toFixed(2));
    setTakeProfitPrice((effectivePrice * 1.08).toFixed(2));
    setOcoLimitPrice((effectivePrice * 1.05).toFixed(2));
    setOcoStopPrice((effectivePrice * 0.96).toFixed(2));
  }, [activeTicker, side, effectivePrice !== null]);

  const account = workspace?.account;
  const metrics = workspace?.metrics;
  const watchlists = workspace?.watchlists ?? [];
  const defaultWl = watchlists[0] ?? null;

  const workingOrders = useMemo(
    () =>
      (workspace?.orders ?? []).filter(
        (o) => o.status === 'PENDING' || o.status === 'ACCEPTED' || o.status === 'PARTIALLY_FILLED'
      ),
    [workspace?.orders]
  );

  const symbolWorkingOrders = useMemo(
    () => workingOrders.filter((o) => o.ticker === activeTicker),
    [workingOrders, activeTicker]
  );

  const executionMode: ExecutionMode = replayMode ? 'HISTORICAL_REPLAY' : 'LIVE_FEED';

  // Pre-trade estimate calculations
  const qtyNum = Number(quantity) || 0;
  const refExecPrice = useMemo(() => {
    if (orderType === 'LIMIT' || orderType === 'STOP_LIMIT') return Number(limitPrice) || effectivePrice || 0;
    if (orderType === 'STOP') return Number(stopPrice) || effectivePrice || 0;
    return effectivePrice ?? 0;
  }, [orderType, limitPrice, stopPrice, effectivePrice]);

  const estOrderValue = qtyNum * refExecPrice;
  const estSlippageBps = useMemo(
    () =>
      computeSlippageBps({
        baseBps: account?.slippageBpsBase ?? 2,
        orderQty: qtyNum || 1,
        availableSize: side === 'BUY' ? activeQuote?.askSize ?? 300 : activeQuote?.bidSize ?? 300,
        spreadBps: activeQuote?.spreadBps ?? 5,
      }),
    [account?.slippageBpsBase, qtyNum, side, activeQuote?.askSize, activeQuote?.bidSize, activeQuote?.spreadBps]
  );

  const riskRewardDisplay = useMemo(() => {
    if (orderType !== 'BRACKET' || !refExecPrice) return null;
    const sl = Number(stopLossPrice);
    const tp = Number(takeProfitPrice);
    if (!sl || !tp) return null;
    const risk = Math.abs(refExecPrice - sl);
    const reward = Math.abs(tp - refExecPrice);
    if (risk <= 0) return null;
    return (reward / risk).toFixed(2);
  }, [orderType, refExecPrice, stopLossPrice, takeProfitPrice]);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTicketFeedback(null);
    if (!qtyNum || qtyNum <= 0) {
      setTicketFeedback({ ok: false, text: 'Enter a valid positive share quantity.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitOrder({
        ticker: activeTicker,
        side,
        orderType,
        quantity: qtyNum,
        limitPrice: orderType === 'LIMIT' || orderType === 'STOP_LIMIT' ? Number(limitPrice) : null,
        stopPrice: orderType === 'STOP' || orderType === 'STOP_LIMIT' ? Number(stopPrice) : null,
        trailAmount: orderType === 'TRAILING_STOP' && trailMode === 'amount' ? Number(trailValue) : null,
        trailPercent: orderType === 'TRAILING_STOP' && trailMode === 'percent' ? Number(trailValue) : null,
        stopLossPrice: orderType === 'BRACKET' ? Number(stopLossPrice) : null,
        takeProfitPrice: orderType === 'BRACKET' ? Number(takeProfitPrice) : null,
        ocoLimitPrice: orderType === 'OCO' ? Number(ocoLimitPrice) : null,
        ocoStopPrice: orderType === 'OCO' ? Number(ocoStopPrice) : null,
        timeInForce: tif,
        extendedHours,
        executionMode,
        replayBar: replayMode ? activeReplayBar : null,
      });

      if (res.accepted) {
        const msg =
          res.fills && res.fills.length > 0
            ? `Filled ${res.fills[0].quantity} ${activeTicker} @ $${res.fills[0].price.toFixed(2)} (Slippage ${res.fills[0].slippageBps} bps)`
            : `Order ${res.order?.id} working (${res.order?.status})`;
        setTicketFeedback({ ok: true, text: msg });
        if (journalNote.trim()) {
          await saveJournal({
            ticker: activeTicker,
            side,
            orderType,
            fillId: res.fills?.[0]?.id ?? null,
            strategy: `${orderType} ${executionMode === 'HISTORICAL_REPLAY' ? 'Replay' : 'Live'}`,
            rationale: journalNote.trim(),
            notes: msg,
          });
          setJournalNote('');
        }
      } else {
        setTicketFeedback({ ok: false, text: res.error ?? 'Order rejected.' });
      }
    } catch {
      setTicketFeedback({ ok: false, text: 'Network error submitting simulated order.' });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleFavorite = async (ticker: string) => {
    if (!defaultWl) return;
    const isFav = defaultWl.favorites.includes(ticker);
    const nextFavs = isFav
      ? defaultWl.favorites.filter((t) => t !== ticker)
      : [...defaultWl.favorites, ticker];
    await updateWatchlist(defaultWl.id, { favorites: nextFavs });
  };

  const isDelisted = activeSecRecord?.listingStatus === 'Delisted';
  const isClosedLive =
    !replayMode &&
    workspace?.session &&
    !workspace.session.isOpenRegular &&
    !(extendedHours && workspace.session.isExtendedHours && orderType === 'LIMIT');

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      {/* Main Multi-Panel Trading Desk */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        {/* LEFT PANEL: Watchlist, US Security Search, Recent */}
        {sidebarOpen && (
          <div className="order-3 xl:order-1 xl:col-span-3 rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 text-[11px]">
                {(['watchlist', 'search', 'recent'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setLeftMode(m)}
                    className={cn(
                      'rounded px-2 py-1 capitalize cursor-pointer',
                      leftMode === m ? 'bg-nm-bg-elevated text-nm-green' : 'text-nm-text-muted hover:text-nm-text-primary'
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="Collapse watchlist panel"
                className="text-nm-text-muted hover:text-nm-text-primary p-1 cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            {leftMode === 'search' && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-nm-text-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ticker, company, CIK, sector..."
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary pl-8 pr-2 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <select
                    aria-label="Filter US security type"
                    value={secTypeFilter}
                    onChange={(e) => setSecTypeFilter(e.target.value as 'EQUITIES_ONLY' | 'All' | USSecurityType)}
                    className="rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-1 text-nm-text-secondary"
                  >
                    <option value="EQUITIES_ONLY">Equities (No ETFs)</option>
                    <option value="Common Stock">Common Stock</option>
                    <option value="Share Class">Share Classes</option>
                    <option value="ADR">US ADRs</option>
                    <option value="ETF">ETFs Only</option>
                    <option value="All">All US Instruments</option>
                  </select>
                  <label className="flex items-center gap-1 text-nm-text-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeDelisted}
                      onChange={(e) => setIncludeDelisted(e.target.checked)}
                      className="accent-nm-green"
                    />
                    <span>Delisted</span>
                  </label>
                </div>
                <div className="text-[10px] font-mono text-nm-text-muted">
                  {searching ? 'Searching US Security Master...' : `${searchTotal.toLocaleString('en-US')} matching securities`}
                </div>
                <div className="max-h-[420px] overflow-y-auto divide-y divide-nm-border-subtle">
                  {searchResults.map((item) => {
                    const q = quotes[item.ticker];
                    const p = q?.price ?? item.price;
                    const chg = q?.changePercent ?? item.changePercent;
                    return (
                      <button
                        key={item.ticker}
                        type="button"
                        onClick={() => selectTicker(item.ticker)}
                        className={cn(
                          'w-full text-left py-2 px-1.5 flex items-center justify-between gap-2 hover:bg-nm-bg-hover cursor-pointer rounded',
                          activeTicker === item.ticker && 'bg-nm-bg-hover border-l-2 border-nm-green'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-nm-text-primary">{item.displayTicker}</span>
                            <span className="rounded bg-nm-bg-elevated px-1 py-0.5 text-[9px] font-mono text-nm-text-secondary">
                              {item.exchange}
                            </span>
                            {item.securityType !== 'Common Stock' && (
                              <span className="text-[9px] text-nm-blue">{item.securityType}</span>
                            )}
                            {item.listingStatus === 'Delisted' && (
                              <span className="text-[9px] text-nm-red">DELISTED</span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-nm-text-muted">{item.companyName}</div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-xs text-nm-text-primary">{p !== null ? `$${p.toFixed(2)}` : '—'}</div>
                          {chg !== null && (
                            <div className={cn('text-[10px]', chg >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                              {chg >= 0 ? '+' : ''}
                              {chg.toFixed(2)}%
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {leftMode === 'watchlist' && (
              <div className="space-y-1.5 max-h-[470px] overflow-y-auto divide-y divide-nm-border-subtle">
                {(defaultWl?.tickers ?? ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'SPY', 'QQQ']).map((sym) => {
                  const q = quotes[sym];
                  const isFav = defaultWl?.favorites.includes(sym);
                  return (
                    <div
                      key={sym}
                      className={cn(
                        'py-2 px-1.5 flex items-center justify-between gap-2 rounded hover:bg-nm-bg-hover',
                        activeTicker === sym && 'bg-nm-bg-hover border-l-2 border-nm-green'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => void toggleFavorite(sym)}
                        aria-label={`Favorite ${sym}`}
                        className="text-nm-text-muted hover:text-nm-amber cursor-pointer"
                      >
                        <Star className={cn('h-3 w-3', isFav && 'fill-nm-amber text-nm-amber')} />
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTicker(sym)}
                        className="flex-1 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <div className="font-mono text-xs font-semibold text-nm-text-primary">{sym}</div>
                          <div className="text-[10px] text-nm-text-muted">{q?.freshness ?? 'DELAYED'}</div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-xs text-nm-text-primary">
                            {q?.price !== null && q?.price !== undefined ? `$${q.price.toFixed(2)}` : '—'}
                          </div>
                          {q?.changePercent !== null && q?.changePercent !== undefined && (
                            <div
                              className={cn(
                                'text-[10px]',
                                q.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                              )}
                            >
                              {q.changePercent >= 0 ? '+' : ''}
                              {q.changePercent.toFixed(2)}%
                            </div>
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {leftMode === 'recent' && (
              <div className="space-y-1.5 divide-y divide-nm-border-subtle">
                {recentTickers.map((sym) => {
                  const q = quotes[sym];
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => selectTicker(sym)}
                      className="w-full text-left py-2 px-1.5 flex items-center justify-between hover:bg-nm-bg-hover cursor-pointer rounded"
                    >
                      <span className="font-mono text-xs font-semibold text-nm-text-primary">{sym}</span>
                      <span className="font-mono text-xs tabular-nums text-nm-text-secondary">
                        {q?.price ? `$${q.price.toFixed(2)}` : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* CENTER PANEL: Market Stats Header + Multi-Chart */}
        <div className={cn('order-1 xl:order-2', sidebarOpen ? 'xl:col-span-6' : 'xl:col-span-9', 'space-y-3')}>
          {/* Security & Quote Snapshot Header */}
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    title="Expand Watchlist & Search Panel"
                    className="mt-0.5 rounded border border-nm-border bg-nm-bg-secondary p-1.5 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </button>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-mono text-lg font-bold text-nm-text-primary">
                      {activeSecRecord?.displayTicker ?? activeTicker}
                    </h1>
                    <span className="rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-nm-text-secondary">
                      {activeSecRecord?.exchange ?? 'US'}
                    </span>
                    <span className="rounded border border-nm-blue/40 bg-nm-blue/10 px-1.5 py-0.5 text-[10px] text-nm-blue">
                      {activeSecRecord?.securityType ?? 'Common Stock'}
                    </span>
                    {isDelisted && (
                      <span className="rounded border border-nm-red/50 bg-nm-red/15 px-1.5 py-0.5 text-[10px] font-semibold text-nm-red">
                        DELISTED · NON-TRADABLE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-nm-text-secondary">
                    {activeSecRecord?.companyName ?? activeTicker}
                    {activeSecRecord?.sector && ` · ${activeSecRecord.sector}`}
                  </div>
                </div>
              </div>

              {/* Price & Freshness */}
              <div className="text-right font-mono tabular-nums">
                <div className="text-xl font-bold text-nm-text-primary">
                  {effectivePrice !== null ? `$${effectivePrice.toFixed(2)}` : 'Unavailable'}
                </div>
                <div className="flex items-center justify-end gap-2 text-xs">
                  {activeQuote?.changePercent !== null && activeQuote?.changePercent !== undefined && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 font-semibold',
                        activeQuote.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                      )}
                    >
                      {activeQuote.changePercent >= 0 ? (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" />
                      )}
                      {activeQuote.changeAbs !== null ? `${activeQuote.changeAbs >= 0 ? '+' : ''}${activeQuote.changeAbs.toFixed(2)} ` : ''}
                      ({activeQuote.changePercent >= 0 ? '+' : ''}
                      {activeQuote.changePercent.toFixed(2)}%)
                    </span>
                  )}
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] border',
                      replayMode
                        ? 'border-nm-amber/50 text-nm-amber bg-nm-amber/10'
                        : activeQuote?.freshness === 'LIVE'
                          ? 'border-nm-green/50 text-nm-green bg-nm-green/10'
                          : activeQuote?.freshness === 'STALE' || activeQuote?.freshness === 'DATA UNAVAILABLE'
                            ? 'border-nm-red/50 text-nm-red bg-nm-red/10'
                            : 'border-nm-border text-nm-text-secondary bg-nm-bg-secondary'
                    )}
                  >
                    {replayMode ? 'HISTORICAL REPLAY' : activeQuote?.freshness ?? 'DELAYED'}
                  </span>
                </div>
              </div>
            </div>

            {/* Simulated NBBO / Bid-Ask / Fundamental Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-nm-border-subtle font-mono text-[11px] tabular-nums">
              <div>
                <div className="inline-flex items-center gap-1 text-nm-text-muted">
                  <span>Bid / Ask {activeQuote?.nbboIsSimulated && <span className="text-[9px]">(Sim)</span>}</span>
                  <LearnTermButton term="Limit Order" />
                </div>
                <div className="text-nm-text-primary">
                  {activeQuote?.bid ? `$${activeQuote.bid.toFixed(2)}` : '—'} /{' '}
                  {activeQuote?.ask ? `$${activeQuote.ask.toFixed(2)}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-nm-text-muted">Spread / Size</div>
                <div className="text-nm-text-secondary">
                  {activeQuote?.spreadBps ? `${activeQuote.spreadBps} bps` : '—'} ·{' '}
                  {activeQuote?.bidSize ?? 0}x{activeQuote?.askSize ?? 0}
                </div>
              </div>
              <div>
                <div className="text-nm-text-muted">52W Range</div>
                <div className="text-nm-text-secondary">
                  {activeQuote?.week52Low || activeSecRecord?.week52Low
                    ? `$${(activeQuote?.week52Low ?? activeSecRecord?.week52Low)?.toFixed(0)} – $${(activeQuote?.week52High ?? activeSecRecord?.week52High)?.toFixed(0)}`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-nm-text-muted">Market Cap / Source</div>
                <div className="text-nm-text-secondary">
                  {formatUsd(activeQuote?.marketCap ?? activeSecRecord?.marketCap, true)} ·{' '}
                  {activeQuote?.feedType === 'DELAYED-PUBLIC'
                    ? 'DELAYED'
                    : activeQuote?.feedType === 'IEX-ONLY'
                      ? 'IEX'
                      : activeQuote?.feedType ?? 'DELAYED'}
                </div>
              </div>
            </div>

            {activeQuote?.providerDisagreementNote && (
              <div className="text-[11px] text-nm-amber bg-nm-amber/10 border border-nm-amber/30 rounded px-2.5 py-1">
                Feed Discrepancy Notice: {activeQuote.providerDisagreementNote}
              </div>
            )}
          </div>

          <PaperTerminalChart
            ticker={activeTicker}
            workingOrders={symbolWorkingOrders}
            replayMode={replayMode}
            onToggleReplayMode={setReplayMode}
            onActiveReplayBarChange={setActiveReplayBar}
            onReplayStepBar={async (bar) => {
              await stepReplayBar(activeTicker, bar);
            }}
          />
        </div>

        {/* RIGHT PANEL: Order Ticket */}
        <div className="order-2 xl:order-3 xl:col-span-3 rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
              Order Ticket · {activeTicker}
            </h2>
            <button
              type="button"
              onClick={() => setReplayMode((r) => !r)}
              className={cn(
                'rounded px-2 py-0.5 font-mono text-[10px] border cursor-pointer',
                replayMode
                  ? 'border-nm-amber/50 bg-nm-amber/10 text-nm-amber'
                  : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
              )}
            >
              {replayMode ? 'Replay Exec' : 'Live Feed'}
            </button>
          </div>

          {/* Closed-Market Safety Hint */}
          {isClosedLive && (
            <div className="rounded border border-nm-blue/40 bg-nm-blue/10 p-2 text-[11px] text-nm-text-secondary">
              US regular market is currently closed ({workspace?.session.label}). Market orders are queued/blocked outside RTH—turn on{' '}
              <button
                type="button"
                onClick={() => setReplayMode(true)}
                className="underline font-semibold text-nm-amber cursor-pointer"
              >
                Bar Replay Mode
              </button>{' '}
              to test Market, Stop, Trailing, & Bracket fills 24/7.
            </div>
          )}

          <form onSubmit={handleSubmitOrder} className="space-y-3">
            {/* Side Selector */}
            <div className="grid grid-cols-4 gap-1 rounded border border-nm-border-subtle bg-nm-bg-secondary p-1">
              {(['BUY', 'SELL', 'SHORT', 'COVER'] as OrderSide[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSide(s)}
                  className={cn(
                    'rounded py-1.5 text-[11px] font-semibold cursor-pointer transition-colors',
                    side === s
                      ? s === 'BUY' || s === 'COVER'
                        ? 'bg-nm-green text-white dark:text-nm-bg-primary'
                        : 'bg-nm-red text-white dark:text-nm-bg-primary'
                      : 'text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Order Type */}
            <div>
              <label className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted mb-1">
                <span>Order Type</span>
                <LearnTermButton
                  term={
                    orderType === 'OCO'
                      ? 'OCO'
                      : orderType === 'BRACKET'
                        ? 'Bracket Order'
                        : orderType === 'STOP' || orderType === 'STOP_LIMIT' || orderType === 'TRAILING_STOP'
                          ? 'Stop Loss'
                          : 'Market vs Limit'
                  }
                />
              </label>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as OrderType)}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
              >
                <option value="MARKET">Market</option>
                <option value="LIMIT">Limit</option>
                <option value="STOP">Stop</option>
                <option value="STOP_LIMIT">Stop-Limit</option>
                <option value="TRAILING_STOP">Trailing Stop</option>
                <option value="BRACKET">Bracket (Entry + TP + SL)</option>
                <option value="OCO">OCO (One-Cancels-Other Pair)</option>
              </select>
            </div>

            {/* Quantity + Presets */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] text-nm-text-muted">Quantity (Shares)</label>
                <span className="font-mono text-[10px] text-nm-text-muted">
                  BP: {formatUsd(metrics?.buyingPower)}
                </span>
              </div>
              <input
                type="number"
                step="any"
                min="0.0001"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
              />
              <div className="mt-1.5 flex items-center gap-1">
                {['0.5', '1', '5', '10', '25', '100'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuantity(preset)}
                    className="flex-1 rounded border border-nm-border-subtle bg-nm-bg-secondary py-0.5 font-mono text-[10px] text-nm-text-secondary hover:border-nm-blue hover:text-nm-text-primary cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Order Parameters */}
            {(orderType === 'LIMIT' || orderType === 'STOP_LIMIT') && (
              <div>
                <label className="block text-[11px] text-nm-text-muted mb-1">Limit Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={limitPrice}
                  onChange={(e) => setLimitPrice(e.target.value)}
                  className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary"
                />
              </div>
            )}

            {(orderType === 'STOP' || orderType === 'STOP_LIMIT') && (
              <div>
                <label className="block text-[11px] text-nm-text-muted mb-1">Stop Trigger Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={stopPrice}
                  onChange={(e) => setStopPrice(e.target.value)}
                  className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary"
                />
              </div>
            )}

            {orderType === 'TRAILING_STOP' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-nm-text-muted mb-1">Trail Unit</label>
                  <select
                    value={trailMode}
                    onChange={(e) => setTrailMode(e.target.value as 'amount' | 'percent')}
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary"
                  >
                    <option value="percent">Percent (%)</option>
                    <option value="amount">Dollar ($)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-nm-text-muted mb-1">Trail Value</label>
                  <input
                    type="number"
                    step="0.1"
                    value={trailValue}
                    onChange={(e) => setTrailValue(e.target.value)}
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                  />
                </div>
              </div>
            )}

            {orderType === 'BRACKET' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-nm-green mb-1">Take-Profit ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={takeProfitPrice}
                    onChange={(e) => setTakeProfitPrice(e.target.value)}
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-nm-red mb-1">Stop-Loss ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={stopLossPrice}
                    onChange={(e) => setStopLossPrice(e.target.value)}
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                  />
                </div>
              </div>
            )}

            {orderType === 'OCO' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-nm-green mb-1">OCO Limit ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={ocoLimitPrice}
                    onChange={(e) => setOcoLimitPrice(e.target.value)}
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-nm-red mb-1">OCO Stop ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={ocoStopPrice}
                    onChange={(e) => setOcoStopPrice(e.target.value)}
                    className="h-8 w-full rounded border border-nm-border bg-nm-bg-secondary px-2 font-mono text-xs text-nm-text-primary"
                  />
                </div>
              </div>
            )}

            {/* TIF & Extended Hours */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(['DAY', 'GTC'] as TimeInForce[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTif(t)}
                    className={cn(
                      'rounded border px-2 py-1 font-mono text-[10px] cursor-pointer',
                      tif === t
                        ? 'border-nm-blue/50 bg-nm-bg-elevated text-nm-blue'
                        : 'border-nm-border bg-nm-bg-secondary text-nm-text-muted'
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-nm-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={extendedHours}
                  onChange={(e) => setExtendedHours(e.target.checked)}
                  className="accent-nm-green"
                />
                <span>Ext. Hours</span>
              </label>
            </div>

            {/* Pre-Trade Risk & Buying Power Summary */}
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1 font-mono text-[11px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-nm-text-muted">Est. Order Notional</span>
                <span className="text-nm-text-primary font-semibold">{formatUsd(estOrderValue)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-nm-text-muted">Est. Slippage Model</span>
                <span className="text-nm-text-secondary">{estSlippageBps.toFixed(1)} bps</span>
              </div>
              <div className="flex justify-between">
                <span className="text-nm-text-muted">Virtual Buying Power</span>
                <span className="text-nm-blue">{formatUsd(metrics?.buyingPower)}</span>
              </div>
              {riskRewardDisplay && (
                <div className="flex justify-between">
                  <span className="text-nm-text-muted">Risk / Reward Ratio</span>
                  <span className="text-nm-green">1 : {riskRewardDisplay}</span>
                </div>
              )}
            </div>

            {/* Optional Pre-Trade Journal Rationale */}
            <div>
              <input
                type="text"
                value={journalNote}
                onChange={(e) => setJournalNote(e.target.value)}
                placeholder="Optional setup note (saves to Trading Journal)..."
                className="h-7 w-full rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 text-[11px] text-nm-text-secondary focus:border-nm-blue focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || isDelisted}
              className={cn(
                'w-full h-9 rounded font-semibold text-xs transition-opacity cursor-pointer disabled:opacity-40',
                side === 'BUY' || side === 'COVER'
                  ? 'bg-nm-green text-white dark:text-nm-bg-primary'
                  : 'bg-nm-red text-white dark:text-nm-bg-primary'
              )}
            >
              {submitting
                ? 'Routing Order...'
                : isDelisted
                  ? 'Delisted — Non-Tradable'
                  : `Submit Simulated ${side} ${orderType.replace('_', ' ')}`}
            </button>

            {ticketFeedback && (
              <div
                className={cn(
                  'rounded border px-2.5 py-2 text-[11px] flex items-start gap-2',
                  ticketFeedback.ok
                    ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                    : 'border-nm-red/40 bg-nm-red/10 text-nm-red'
                )}
              >
                {ticketFeedback.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                )}
                <span>{ticketFeedback.text}</span>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* BOTTOM PANEL: Open Orders / Positions / Holdings / Fills / History / Activity */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-nm-border-subtle pb-2">
          {(
            [
              { id: 'open_orders', label: `Open Orders (${workingOrders.length})` },
              { id: 'positions', label: `Positions (${workspace?.positions.length ?? 0})` },
              { id: 'holdings', label: 'Holdings Summary' },
              { id: 'fills', label: `Trade Book (${workspace?.fills.length ?? 0})` },
              { id: 'order_history', label: `Order History (${workspace?.orders.length ?? 0})` },
              { id: 'activity', label: 'Account Activity' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBottomTab(t.id)}
              className={cn(
                'rounded px-3 h-7 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer',
                bottomTab === t.id
                  ? 'bg-nm-bg-elevated text-nm-green border border-nm-green/40'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {bottomTab === 'open_orders' && (
          <div className="overflow-x-auto">
            {workingOrders.length === 0 ? (
              <div className="py-6 text-center text-xs text-nm-text-muted">
                No working orders open right now.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 pr-3">Side</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3 text-right">Qty (Filled)</th>
                    <th className="py-2 pr-3 text-right">Limit / Stop</th>
                    <th className="py-2 pr-3">TIF</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                  {workingOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-nm-bg-hover">
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => selectTicker(o.ticker)}
                          className="font-semibold text-nm-blue hover:underline cursor-pointer"
                        >
                          {o.ticker}
                        </button>
                      </td>
                      <td className={cn('py-2 pr-3 font-semibold', o.side === 'BUY' || o.side === 'COVER' ? 'text-nm-green' : 'text-nm-red')}>
                        {o.side}
                      </td>
                      <td className="py-2 pr-3 text-nm-text-secondary">
                        {o.orderType}
                        {o.ocoGroupId && <span className="ml-1 text-[10px] text-nm-blue">(OCO)</span>}
                      </td>
                      <td className="py-2 pr-3 text-right text-nm-text-primary">
                        {o.quantity} ({o.filledQuantity})
                      </td>
                      <td className="py-2 pr-3 text-right text-nm-text-secondary">
                        {o.limitPrice ? `L:$${o.limitPrice.toFixed(2)}` : ''}{' '}
                        {o.stopPrice ? `S:$${o.stopPrice.toFixed(2)}` : ''}
                        {o.trailPercent ? `Tr:${o.trailPercent}%` : o.trailAmount ? `Tr:$${o.trailAmount}` : ''}
                      </td>
                      <td className="py-2 pr-3 text-nm-text-secondary">{o.timeInForce}</td>
                      <td className="py-2 pr-3 text-nm-amber">{o.status}</td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void cancelOrder(o.id)}
                          className="rounded border border-nm-red/40 px-2 py-0.5 text-[11px] text-nm-red hover:bg-nm-red/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {(bottomTab === 'positions' || bottomTab === 'holdings') && (
          <div className="overflow-x-auto">
            {(workspace?.positions.length ?? 0) === 0 ? (
              <div className="py-6 text-center text-xs text-nm-text-muted">
                No open simulated positions. Submit an order on the ticket above (or enable Bar Replay when US markets are closed).
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 pr-3">Side</th>
                    <th className="py-2 pr-3 text-right">Qty</th>
                    <th className="py-2 pr-3 text-right">Avg Entry</th>
                    <th className="py-2 pr-3 text-right">Market</th>
                    <th className="py-2 pr-3 text-right">Value</th>
                    <th className="py-2 pr-3 text-right">Unrealised P&L</th>
                    <th className="py-2 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                  {workspace!.positions.map((p) => (
                    <tr key={`${p.ticker}:${p.side}`} className="hover:bg-nm-bg-hover">
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => selectTicker(p.ticker)}
                          className="font-semibold text-nm-blue hover:underline cursor-pointer"
                        >
                          {p.ticker}
                        </button>
                      </td>
                      <td className={cn('py-2 pr-3 font-semibold', p.side === 'LONG' ? 'text-nm-green' : 'text-nm-red')}>
                        {p.side}
                      </td>
                      <td className="py-2 pr-3 text-right text-nm-text-primary">{p.quantity}</td>
                      <td className="py-2 pr-3 text-right text-nm-text-secondary">${p.avgEntryPrice.toFixed(2)}</td>
                      <td className="py-2 pr-3 text-right text-nm-text-primary">
                        {p.currentPrice ? `$${p.currentPrice.toFixed(2)}` : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right text-nm-text-primary">{formatUsd(p.marketValue)}</td>
                      <td className={cn('py-2 pr-3 text-right font-semibold', p.unrealisedPnl >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                        {p.unrealisedPnl >= 0 ? '+' : ''}
                        {formatUsd(p.unrealisedPnl)} ({p.returnPercent >= 0 ? '+' : ''}
                        {p.returnPercent.toFixed(2)}%)
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void closePosition({
                              ticker: p.ticker,
                              side: p.side,
                              executionMode,
                              replayBar: replayMode ? activeReplayBar : null,
                            })
                          }
                          className="rounded border border-nm-border bg-nm-bg-secondary px-2 py-0.5 text-[11px] text-nm-text-secondary hover:border-nm-red hover:text-nm-red cursor-pointer"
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
        )}

        {bottomTab === 'fills' && (
          <div className="overflow-x-auto">
            {(workspace?.fills.length ?? 0) === 0 ? (
              <div className="py-6 text-center text-xs text-nm-text-muted">No executed fills yet.</div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Ticker</th>
                    <th className="py-2 pr-3">Side</th>
                    <th className="py-2 pr-3 text-right">Qty</th>
                    <th className="py-2 pr-3 text-right">Fill Price</th>
                    <th className="py-2 pr-3 text-right">Slippage</th>
                    <th className="py-2 pr-3 text-right">Realised P&L</th>
                    <th className="py-2">Mode / Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                  {workspace!.fills.slice(0, 30).map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 pr-3 text-nm-text-muted">{f.executedAt.slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2 pr-3 font-semibold text-nm-text-primary">{f.ticker}</td>
                      <td className={cn('py-2 pr-3 font-semibold', f.side === 'BUY' || f.side === 'COVER' ? 'text-nm-green' : 'text-nm-red')}>
                        {f.side}
                      </td>
                      <td className="py-2 pr-3 text-right">{f.quantity}</td>
                      <td className="py-2 pr-3 text-right">${f.price.toFixed(2)}</td>
                      <td className="py-2 pr-3 text-right text-nm-text-secondary">{f.slippageBps} bps</td>
                      <td
                        className={cn(
                          'py-2 pr-3 text-right font-semibold',
                          f.realisedPnl === null ? 'text-nm-text-muted' : f.realisedPnl >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        {f.realisedPnl !== null ? formatUsd(f.realisedPnl) : 'Opening'}
                      </td>
                      <td className="py-2 text-[11px] font-sans text-nm-text-muted">{f.feedSource}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {bottomTab === 'order_history' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                  <th className="py-2 pr-3">Submitted</th>
                  <th className="py-2 pr-3">Ticker</th>
                  <th className="py-2 pr-3">Side / Type</th>
                  <th className="py-2 pr-3 text-right">Qty</th>
                  <th className="py-2 pr-3 text-right">Avg Fill</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                {(workspace?.orders ?? []).slice(0, 35).map((o) => (
                  <tr key={o.id}>
                    <td className="py-2 pr-3 text-nm-text-muted">{o.submittedAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 pr-3 font-semibold text-nm-text-primary">{o.ticker}</td>
                    <td className="py-2 pr-3 text-nm-text-secondary">
                      {o.side} {o.orderType}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {o.filledQuantity}/{o.quantity}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {o.avgFillPrice ? `$${o.avgFillPrice.toFixed(2)}` : '—'}
                    </td>
                    <td
                      className={cn(
                        'py-2 pr-3',
                        o.status === 'FILLED'
                          ? 'text-nm-green'
                          : o.status === 'REJECTED' || o.status === 'CANCELLED'
                            ? 'text-nm-red'
                            : 'text-nm-amber'
                      )}
                    >
                      {o.status}
                    </td>
                    <td className="py-2 font-sans text-[11px] text-nm-text-secondary">
                      {o.rejectReason ?? o.executionNotes ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {bottomTab === 'activity' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3 text-right">Cash Delta</th>
                  <th className="py-2 pr-3 text-right">Cash Balance</th>
                  <th className="py-2">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                {(workspace?.ledger ?? []).slice(0, 40).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 text-nm-text-muted">{l.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 pr-3 text-nm-blue">{l.type}</td>
                    <td className={cn('py-2 pr-3 text-right', l.amountCash >= 0 ? 'text-nm-green' : 'text-nm-red')}>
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
        )}
      </div>
    </div>
  );
}
