import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Database,
  Layers,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import type {
  AllocationReport,
  ConnectionState,
  MappingAuditSummary,
  MarketQuoteFreshness,
  NormalizedMarketQuote,
  PublicProviderRegistryResponse,
  SubscriptionManifestEntry,
  UpstoxFeedDiagnosticsSnapshot,
  UpstoxPrivateQuotesResponse,
} from '../../types/marketData';
import { cn } from '../../utils/cn';

type MonitorTab = 'overview' | 'quotes' | 'allocation' | 'providers';
type QuoteSortKey =
  | 'symbol'
  | 'ltp'
  | 'lastTradedTimeMs'
  | 'lastTradedQuantity'
  | 'previousClose'
  | 'changeAbs'
  | 'changePercent';

const FRESHNESS_BADGE: Record<MarketQuoteFreshness, string> = {
  LIVE: 'border-nm-green/40 bg-nm-green/10 text-nm-green',
  DELAYED: 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber',
  STALE: 'border-orange-500/40 bg-orange-500/10 text-orange-400',
  'MARKET CLOSED': 'border-slate-600/60 bg-slate-800/70 text-slate-300',
  UNAVAILABLE: 'border-nm-red/40 bg-nm-red/10 text-nm-red',
};

const CONNECTION_BADGE: Record<ConnectionState, string> = {
  NOT_CONFIGURED: 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber',
  DISCONNECTED: 'border-slate-600/60 bg-slate-800/70 text-slate-300',
  AUTHENTICATING: 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue',
  CONNECTING: 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue',
  CONNECTED: 'border-nm-green/40 bg-nm-green/10 text-nm-green',
  RECONNECTING: 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber',
  AUTH_FAILED: 'border-nm-red/40 bg-nm-red/10 text-nm-red',
  ERROR: 'border-nm-red/40 bg-nm-red/10 text-nm-red',
  STOPPED: 'border-slate-600/60 bg-slate-800/70 text-slate-300',
};

function formatUptime(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatPrice(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function formatIst(isoOrMs: string | number | null | undefined): string {
  if (isoOrMs === null || isoOrMs === undefined || isoOrMs === '') return '—';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function MarketDataMonitorPage() {
  const { user, getIdToken } = useAuth();

  const [tab, setTab] = useState<MonitorTab>('overview');
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [canManage, setCanManage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'connect' | 'disconnect' | 'manifest' | null>(null);

  const [diagnostics, setDiagnostics] = useState<UpstoxFeedDiagnosticsSnapshot | null>(null);
  const [publicRegistry, setPublicRegistry] = useState<PublicProviderRegistryResponse | null>(null);
  const [quotesPayload, setQuotesPayload] = useState<UpstoxPrivateQuotesResponse | null>(null);
  const [liveQuotesMap, setLiveQuotesMap] = useState<Map<string, NormalizedMarketQuote>>(new Map());
  const [manifestReport, setManifestReport] = useState<AllocationReport | null>(null);
  const [manifestSample, setManifestSample] = useState<SubscriptionManifestEntry[]>([]);
  const [mappingAudit, setMappingAudit] = useState<MappingAuditSummary | null>(null);

  const [quoteSearch, setQuoteSearch] = useState('');
  const [freshnessFilter, setFreshnessFilter] = useState<MarketQuoteFreshness | 'ALL'>('ALL');
  const [sortKey, setSortKey] = useState<QuoteSortKey>('lastTradedTimeMs');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const publicFetch = useCallback(
    async <T,>(url: string): Promise<{ status: number; data: T | null; error?: string }> => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          return { status: res.status, data: null, error: body.error || `HTTP ${res.status}` };
        }
        const data = (await res.json()) as T;
        return { status: res.status, data };
      } catch (err) {
        return { status: 0, data: null, error: (err as Error).message || 'Network error' };
      }
    },
    []
  );

  const authedFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<{ status: number; data: T | null; error?: string }> => {
      const token = await getIdToken();
      if (!token) return { status: 401, data: null, error: 'Sign in as an administrator to manage the feed.' };
      const res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.headers ?? {}),
        },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        return { status: res.status, data: null, error: body.error || `HTTP ${res.status}` };
      }
      const data = (await res.json()) as T;
      return { status: res.status, data };
    },
    [getIdToken]
  );

  const loadStatusAndAll = useCallback(async () => {
    const statusRes = await publicFetch<{
      diagnostics: UpstoxFeedDiagnosticsSnapshot;
      publicRegistry: PublicProviderRegistryResponse;
    }>('/api/market-data/status');

    if (!statusRes.data) {
      setLoadState('error');
      setErrorMsg(statusRes.error ?? 'Failed to load market data status.');
      return;
    }

    setLoadState('ready');
    setErrorMsg(null);
    setDiagnostics(statusRes.data.diagnostics);
    setPublicRegistry(statusRes.data.publicRegistry);

    const [quotesRes, manifestRes, auditRes] = await Promise.all([
      publicFetch<UpstoxPrivateQuotesResponse>('/api/market-data/quotes?limit=200'),
      publicFetch<{
        report: AllocationReport | null;
        sample: SubscriptionManifestEntry[];
      }>('/api/market-data/manifest?limit=50'),
      publicFetch<{
        audit: MappingAuditSummary | null;
      }>('/api/market-data/mapping-audit'),
    ]);

    if (quotesRes.data) {
      setQuotesPayload(quotesRes.data);
      setLiveQuotesMap(new Map(quotesRes.data.items.map((i) => [i.instrumentKey, i])));
    }
    if (manifestRes.data) {
      setManifestReport(manifestRes.data.report);
      setManifestSample(manifestRes.data.sample);
    }
    if (auditRes.data) {
      setMappingAudit(auditRes.data.audit);
    }
  }, [publicFetch]);

  useEffect(() => {
    void loadStatusAndAll();
  }, [loadStatusAndAll]);

  // Check whether current signed-in user can invoke feed control actions
  useEffect(() => {
    if (!user) {
      setCanManage(false);
      return;
    }
    let active = true;
    void (async () => {
      const res = await authedFetch<{ canManage: boolean }>('/api/market-data/can-manage');
      if (active) setCanManage(Boolean(res.data?.canManage));
    })();
    return () => {
      active = false;
    };
  }, [user, authedFetch]);

  // Live WebSocket stream for throttled updates (open to all visitors)
  useEffect(() => {
    let active = true;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/market-data`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      if (active) setWsConnected(true);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          payload?: UpstoxFeedDiagnosticsSnapshot;
          diagnostics?: UpstoxFeedDiagnosticsSnapshot;
          quotes?: NormalizedMarketQuote[];
        };
        if (msg.type === 'status' && msg.payload) {
          setDiagnostics(msg.payload);
        } else if (msg.type === 'private_quotes_batch') {
          if (msg.diagnostics) setDiagnostics(msg.diagnostics);
          if (Array.isArray(msg.quotes) && msg.quotes.length > 0) {
            setLiveQuotesMap((prev) => {
              const next = new Map(prev);
              for (const q of msg.quotes!) {
                next.set(q.instrumentKey, q);
              }
              return next;
            });
          }
        }
      } catch {
        // Ignore malformed frame
      }
    };
    ws.onclose = () => {
      if (active) setWsConnected(false);
    };
    ws.onerror = () => {
      if (active) setWsConnected(false);
    };

    const poll = window.setInterval(() => {
      if (active) void loadStatusAndAll();
    }, 10_000);

    return () => {
      active = false;
      window.clearInterval(poll);
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
    };
  }, [loadStatusAndAll]);

  const handleAction = async (kind: 'connect' | 'disconnect' | 'manifest') => {
    setBusyAction(kind);
    setActionMsg(null);
    try {
      const endpoint =
        kind === 'connect'
          ? '/api/market-data/connect'
          : kind === 'disconnect'
            ? '/api/market-data/disconnect'
            : '/api/market-data/manifest/refresh';
      const res = await authedFetch<{
        ok?: boolean;
        message?: string;
        error?: string;
        diagnostics?: UpstoxFeedDiagnosticsSnapshot;
        report?: AllocationReport;
        audit?: MappingAuditSummary;
      }>(endpoint, { method: 'POST', body: JSON.stringify({}) });

      if (res.data?.diagnostics) setDiagnostics(res.data.diagnostics);
      if (res.data?.report) setManifestReport(res.data.report);
      if (res.data?.audit) setMappingAudit(res.data.audit);

      if (res.status >= 400 || res.data?.ok === false) {
        setActionMsg(res.error || res.data?.error || res.data?.message || 'Operation failed.');
      } else {
        setActionMsg(
          kind === 'manifest'
            ? 'Instrument master & 5,000-stock allocation manifest refreshed.'
            : res.data?.message || (kind === 'connect' ? 'Connection initiated.' : 'Feed stopped cleanly.')
        );
      }
      await loadStatusAndAll();
    } finally {
      setBusyAction(null);
    }
  };

  const toggleSort = (key: QuoteSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toUpperCase();
    const list = Array.from(liveQuotesMap.values()).filter((item) => {
      if (freshnessFilter !== 'ALL' && item.freshness !== freshnessFilter) return false;
      if (q) {
        const hay = `${item.symbol} ${item.companyName} ${item.isin ?? ''} ${item.instrumentKey}`.toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (sortKey === 'symbol') {
        return sortDir === 'asc'
          ? String(av ?? '').localeCompare(String(bv ?? ''))
          : String(bv ?? '').localeCompare(String(av ?? ''));
      }
      const na = typeof av === 'number' && Number.isFinite(av) ? av : -Infinity;
      const nb = typeof bv === 'number' && Number.isFinite(bv) ? bv : -Infinity;
      return sortDir === 'asc' ? na - nb : nb - na;
    });

    return list;
  }, [liveQuotesMap, quoteSearch, freshnessFilter, sortKey, sortDir]);

  if (loadState === 'loading') {
    return (
      <div className="min-h-[50vh] flex items-center justify-center text-xs text-slate-400">
        Loading live market data…
      </div>
    );
  }

  if (loadState === 'error' || !diagnostics) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-md border border-nm-border bg-nm-bg-card p-6 text-center space-y-3">
        <AlertTriangle className="mx-auto h-7 w-7 text-nm-amber" />
        <h1 className="text-base font-semibold text-nm-text-primary">Market Data Unavailable</h1>
        <p className="text-xs text-slate-400">{errorMsg || 'Unable to load live market data.'}</p>
        <button
          type="button"
          onClick={() => void loadStatusAndAll()}
          className="rounded border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-xs text-nm-text-primary cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const marketLabel: MarketQuoteFreshness =
    quotesPayload?.marketStatusLabel ?? (diagnostics.indianMarketOpenIST ? 'UNAVAILABLE' : 'MARKET CLOSED');

  return (
    <div className="space-y-5 pb-24">
      {/* Header */}
      <section className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between border-b border-nm-border-subtle pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold', CONNECTION_BADGE[diagnostics.connectionState])}>
              {diagnostics.connectionState === 'CONNECTED' ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span>{diagnostics.connectionState.replace(/_/g, ' ')}</span>
            </span>
            <span className={cn('rounded border px-2 py-0.5 font-mono text-[10px] font-semibold', FRESHNESS_BADGE[marketLabel])}>
              {marketLabel}
            </span>
          </div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Live Market Data Feed
          </h1>
          <p className="text-xs text-slate-400">
            Real-time NSE equity LTPC stream (max 5,000 instruments, Upstox Market Data Feed V3). Open to all visitors.
          </p>
        </div>

        {/* Action Controls (feed mutations shown only to verified admins) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManage && (
            <>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleAction('manifest')}
                className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-secondary px-3 h-9 text-xs font-medium text-slate-200 hover:border-nm-blue cursor-pointer disabled:opacity-50"
              >
                <Database className={cn('h-3.5 w-3.5 text-nm-blue', busyAction === 'manifest' && 'animate-spin')} />
                <span>{busyAction === 'manifest' ? 'Refreshing…' : 'Refresh Master'}</span>
              </button>

              {diagnostics.connectionState === 'CONNECTED' || diagnostics.connectionState === 'RECONNECTING' ? (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('disconnect')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-nm-red/40 bg-nm-red/10 px-3 h-9 text-xs font-medium text-nm-red hover:bg-nm-red/15 cursor-pointer disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyAction !== null || !diagnostics.tokenConfigured}
                  onClick={() => void handleAction('connect')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-nm-green/45 bg-nm-green/15 px-3 h-9 text-xs font-semibold text-nm-green hover:bg-nm-green/20 cursor-pointer disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{busyAction === 'connect' ? 'Connecting…' : 'Connect Feed'}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => void loadStatusAndAll()}
            aria-label="Reload market data"
            className="inline-flex items-center justify-center rounded-md border border-nm-border bg-nm-bg-secondary w-9 h-9 text-slate-300 hover:text-nm-text-primary cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Missing Token Banner (admins only) */}
      {canManage && !diagnostics.tokenConfigured && (
        <div className="rounded-md border border-nm-amber/40 bg-nm-amber/10 p-3.5 flex items-start gap-2.5 text-xs text-nm-amber">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">UPSTOX_ANALYTICS_TOKEN not configured</div>
            <p className="text-[11px] text-amber-200/85">
              Set <code className="font-mono">UPSTOX_ANALYTICS_TOKEN</code> in Railway environment variables and restart. Never enter credentials into the browser UI or commit tokens to source control.
            </p>
          </div>
        </div>
      )}

      {/* Action feedback */}
      {actionMsg && (
        <div className="rounded-md border border-nm-blue/35 bg-nm-blue/10 px-3.5 py-2 text-xs text-sky-200 flex items-center justify-between gap-2">
          <span>{actionMsg}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-[11px] text-slate-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-nm-border-subtle pb-0">
        {([
          ['overview', 'Connection & Metrics', Activity],
          ['quotes', `Live Quote Table (${liveQuotesMap.size})`, Server],
          ['allocation', 'Mapping & 5,000 Allocation', Layers],
          ['providers', 'Public Provider Architecture', ShieldCheck],
        ] as const).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                active
                  ? 'border-nm-green text-nm-text-primary'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* ================= TAB: OVERVIEW ================= */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Subscription KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              ['Total Equities', diagnostics.subscriptionStats.totalAvailableEquities],
              ['Mapped', diagnostics.subscriptionStats.mappedInstruments],
              ['Selected (≤5,000)', diagnostics.subscriptionStats.selectedSubscriptions],
              ['Active Subs', diagnostics.subscriptionStats.activeSubscriptions],
              ['Unmapped', diagnostics.subscriptionStats.unmappedInstruments],
              ['Sub Failures', diagnostics.subscriptionStats.subscriptionFailures],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3"
              >
                <div className="text-[10.5px] uppercase tracking-[0.04em] text-slate-400">{label}</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-nm-text-primary">
                  {Number(val).toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>

          {/* Connection & Feed Metrics Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-nm-text-primary">Connection Status</h2>
                <span className="font-mono text-[10.5px] text-slate-400">
                  Live WS: {wsConnected ? 'connected' : 'polling'}
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
                <dt className="text-slate-400">Token Configured</dt>
                <dd className={cn('font-mono text-right', diagnostics.tokenConfigured ? 'text-nm-green' : 'text-nm-amber')}>
                  {diagnostics.tokenConfigured ? 'Yes (hidden)' : 'Missing'}
                </dd>
                <dt className="text-slate-400">State</dt>
                <dd className="font-mono text-right text-nm-text-primary">{diagnostics.connectionState}</dd>
                <dt className="text-slate-400">Feed Mode</dt>
                <dd className="font-mono text-right text-nm-text-primary">{diagnostics.feedMode.toUpperCase()}</dd>
                <dt className="text-slate-400">Leader Lock</dt>
                <dd className="font-mono text-right text-nm-text-primary">
                  {diagnostics.leaderLockHeld ? 'Held (active)' : 'Idle'}
                </dd>
                <dt className="text-slate-400">Last Connected</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {formatIst(diagnostics.lastConnectedAt)}
                </dd>
                <dt className="text-slate-400">Uptime</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {formatUptime(diagnostics.uptimeSeconds)}
                </dd>
                <dt className="text-slate-400">Auto-Connect</dt>
                <dd className="font-mono text-right text-slate-300">
                  {diagnostics.autoConnectEnabled ? 'Enabled' : 'Disabled (manual)'}
                </dd>
              </dl>
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-nm-text-primary">Feed Metrics</h2>
              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
                <dt className="text-slate-400">Messages Received</dt>
                <dd className="font-mono text-right tabular-nums text-nm-text-primary">
                  {diagnostics.metrics.messagesReceived.toLocaleString('en-IN')}
                </dd>
                <dt className="text-slate-400">Instruments Updating</dt>
                <dd className="font-mono text-right tabular-nums text-nm-green">
                  {diagnostics.metrics.instrumentsReceivingUpdates.toLocaleString('en-IN')}
                </dd>
                <dt className="text-slate-400">Latest Market Data TS</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {formatIst(diagnostics.metrics.latestMarketDataTimestamp)}
                </dd>
                <dt className="text-slate-400">Last Message Received</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {formatIst(diagnostics.metrics.lastMessageReceivedAt)}
                </dd>
                <dt className="text-slate-400">Decode Latency (avg / last)</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {diagnostics.metrics.backendProcessingLatencyMsAvg !== null
                    ? `${diagnostics.metrics.backendProcessingLatencyMsAvg} / ${diagnostics.metrics.backendProcessingLatencyMsLast} ms`
                    : '—'}
                </dd>
                <dt className="text-slate-400">Reconnect Attempts</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {diagnostics.metrics.reconnectAttempts}
                </dd>
                <dt className="text-slate-400">Invalid / Dropped / Errors</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {diagnostics.metrics.invalidMessages} / {diagnostics.metrics.droppedBackpressureFrames} /{' '}
                  <span className={diagnostics.metrics.feedErrors > 0 ? 'text-nm-red' : 'text-slate-200'}>
                    {diagnostics.metrics.feedErrors}
                  </span>
                </dd>
                <dt className="text-slate-400">Queue / Cache Size</dt>
                <dd className="font-mono text-right tabular-nums text-slate-200">
                  {diagnostics.metrics.queueDepth} / {diagnostics.metrics.cacheSize}
                </dd>
              </dl>
              {diagnostics.metrics.lastErrorSafe && (
                <div className="rounded border border-nm-red/35 bg-nm-red/10 px-3 py-2 text-[11px] font-mono text-rose-300">
                  {diagnostics.metrics.lastErrorSafe}
                </div>
              )}
            </div>
          </div>

          {/* Exchange Market Status + Recent Bounded Diagnostic Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-nm-text-primary">Exchange Segment Status</h2>
              {diagnostics.marketInfo ? (
                <div className="space-y-1.5 text-xs">
                  {Object.entries(diagnostics.marketInfo.segmentStatus).map(([seg, status]) => (
                    <div
                      key={seg}
                      className="flex items-center justify-between border-b border-nm-border-subtle/60 pb-1.5 last:border-0"
                    >
                      <span className="font-mono text-slate-300">{seg}</span>
                      <span
                        className={cn(
                          'rounded border px-2 py-0.5 font-mono text-[10px]',
                          status === 'NORMAL_OPEN'
                            ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                            : 'border-slate-600/60 bg-slate-800/70 text-slate-300'
                        )}
                      >
                        {status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  No exchange `market_info` frame received yet in this session. Current IST clock state:{' '}
                  <span className="font-mono text-slate-200">
                    {diagnostics.indianMarketOpenIST ? 'REGULAR SESSION' : 'MARKET CLOSED'}
                  </span>
                  .
                </p>
              )}
            </div>

            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-nm-text-primary">
                Recent Diagnostic Events (Bounded)
              </h2>
              {diagnostics.recentEvents.length === 0 ? (
                <p className="text-xs text-slate-400">No feed events recorded yet.</p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {diagnostics.recentEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded border border-nm-border-subtle/70 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span
                          className={cn(
                            ev.level === 'error'
                              ? 'text-nm-red'
                              : ev.level === 'warn'
                                ? 'text-nm-amber'
                                : 'text-nm-blue'
                          )}
                        >
                          {ev.code}
                        </span>
                        <span className="text-slate-500 tabular-nums">{formatIst(ev.timestamp)}</span>
                      </div>
                      <div className="text-slate-300 mt-0.5 break-words">{ev.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB: PRIVATE LIVE QUOTES ================= */}
      {tab === 'quotes' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quoteSearch}
                onChange={(e) => setQuoteSearch(e.target.value)}
                placeholder="Search symbol, company, ISIN, or instrument_key…"
                className="w-full h-9 rounded-md border border-nm-border bg-[#0A0A0A] pl-8 pr-3 text-xs text-nm-text-primary placeholder:text-slate-500 focus:outline-none focus:border-nm-blue"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(['ALL', 'LIVE', 'DELAYED', 'STALE', 'MARKET CLOSED', 'UNAVAILABLE'] as const).map(
                (f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFreshnessFilter(f)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[10.5px] font-mono whitespace-nowrap shrink-0 cursor-pointer',
                      freshnessFilter === f
                        ? 'border-nm-blue/50 bg-nm-blue/15 text-nm-blue'
                        : 'border-nm-border-subtle bg-nm-bg-secondary text-slate-400 hover:text-slate-200'
                    )}
                  >
                    {f}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="rounded-md border border-nm-border-subtle bg-[#0A0A0A] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-nm-bg-card border-b border-nm-border-subtle text-[10.5px] uppercase tracking-[0.04em] text-slate-400">
                <tr>
                  {(
                    [
                      ['symbol', 'Symbol / Company'],
                      ['ltp', 'LTP'],
                      ['lastTradedTimeMs', 'Last Traded Time'],
                      ['lastTradedQuantity', 'LTQ'],
                      ['previousClose', 'Prev Close'],
                      ['changeAbs', 'Change'],
                      ['changePercent', '% Change'],
                    ] as Array<[QuoteSortKey, string]>
                  ).map(([key, label]) => (
                    <th key={key} className="px-3 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                      >
                        <span>{label}</span>
                        {sortKey === key &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : (
                            <ArrowDown className="h-3 w-3" />
                          ))}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-2.5 whitespace-nowrap">Source</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Freshness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle/60">
                {filteredQuotes.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                      {liveQuotesMap.size === 0
                        ? 'No live quotes received yet. Quotes will appear here automatically once the feed is connected during market hours.'
                        : 'No quotes match your current filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredQuotes.map((q) => {
                    const isPos = (q.changeAbs ?? 0) > 0;
                    const isNeg = (q.changeAbs ?? 0) < 0;
                    return (
                      <tr key={q.instrumentKey} className="hover:bg-nm-bg-card/60">
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-mono font-semibold text-nm-text-primary">{q.symbol}</div>
                          <div className="text-[10.5px] text-slate-400 truncate max-w-[180px]">
                            {q.companyName}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-nm-text-primary whitespace-nowrap">
                          {formatPrice(q.ltp)}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {formatIst(q.lastTradedTimeMs)}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {q.lastTradedQuantity !== null ? q.lastTradedQuantity.toLocaleString('en-IN') : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {formatPrice(q.previousClose)}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2 font-mono tabular-nums whitespace-nowrap',
                            isPos ? 'text-nm-green' : isNeg ? 'text-nm-red' : 'text-slate-300'
                          )}
                        >
                          {q.changeAbs !== null ? `${isPos ? '+' : ''}${formatPrice(q.changeAbs)}` : '—'}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2 font-mono tabular-nums whitespace-nowrap',
                            isPos ? 'text-nm-green' : isNeg ? 'text-nm-red' : 'text-slate-300'
                          )}
                        >
                          {q.changePercent !== null ? `${isPos ? '+' : ''}${q.changePercent.toFixed(2)}%` : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-[10.5px] text-slate-400 whitespace-nowrap">
                          {q.source}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className={cn('rounded border px-2 py-0.5 font-mono text-[10px] font-semibold', FRESHNESS_BADGE[q.freshness])}>
                            {q.freshness}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB: ALLOCATION & MAPPING AUDIT ================= */}
      {tab === 'allocation' && (
        <div className="space-y-4">
          {!manifestReport || !mappingAudit ? (
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-center space-y-3">
              <p className="text-xs text-slate-400">
                No Beginning-of-Day Upstox mapping manifest has been generated yet.
              </p>
              {canManage && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('manifest')}
                  className="rounded-md border border-nm-blue/40 bg-nm-blue/10 px-4 py-2 text-xs font-medium text-nm-blue cursor-pointer"
                >
                  Build Instrument Mapping &amp; 5,000 Manifest
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-nm-text-primary">
                    Allocation Report ({manifestReport.manifestVersion})
                  </h2>
                  <dl className="grid grid-cols-2 gap-y-2 text-xs">
                    <dt className="text-slate-400">Total NorthMan Stocks</dt>
                    <dd className="font-mono text-right tabular-nums text-nm-text-primary">{manifestReport.totalNorthManStocks}</dd>
                    <dt className="text-slate-400">Eligible Upstox NSE_EQ</dt>
                    <dd className="font-mono text-right tabular-nums text-nm-text-primary">{manifestReport.eligibleUpstoxInstruments}</dd>
                    <dt className="text-slate-400">Selected (LTPC cap 5,000)</dt>
                    <dd className="font-mono text-right tabular-nums text-nm-green">{manifestReport.selectedSubscriptions}</dd>
                    <dt className="text-slate-400">Remaining (Existing Providers)</dt>
                    <dd className="font-mono text-right tabular-nums text-slate-300">{manifestReport.remainingInstruments}</dd>
                    <dt className="text-slate-400">Mapping Failures</dt>
                    <dd className="font-mono text-right tabular-nums text-nm-amber">{manifestReport.mappingFailures}</dd>
                    <dt className="text-slate-400">Suspended / Duplicates / Review</dt>
                    <dd className="font-mono text-right tabular-nums text-slate-200">
                      {manifestReport.suspendedInstruments} / {manifestReport.duplicateInstruments} / {manifestReport.manualReviewInstruments}
                    </dd>
                  </dl>
                  <p className="text-[11px] text-slate-400 border-t border-nm-border-subtle pt-2">
                    {manifestReport.fallbackDisclosure}
                  </p>
                </div>

                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-nm-text-primary">Deterministic Priority Tiers</h2>
                  <dl className="grid grid-cols-2 gap-y-2 text-xs">
                    {Object.entries(manifestReport.tierCounts).map(([tier, count]) => (
                      <React.Fragment key={tier}>
                        <dt className="font-mono text-slate-300">{tier}</dt>
                        <dd className="font-mono text-right tabular-nums text-nm-text-primary">{count}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                  <div className="border-t border-nm-border-subtle pt-2 text-[11px] text-slate-400 flex flex-wrap gap-3 font-mono">
                    <span>Exact ISIN: {mappingAudit.mappedByExactIsin}</span>
                    <span>Verified Symbol: {mappingAudit.mappedByVerifiedSymbol}</span>
                    <span>Name Fallback: {mappingAudit.mappedByNameFallback}</span>
                  </div>
                </div>
              </div>

              {/* Sample Manifest Rows */}
              <div className="rounded-md border border-nm-border-subtle bg-[#0A0A0A] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-nm-bg-card border-b border-nm-border-subtle text-[10.5px] uppercase tracking-[0.04em] text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Symbol</th>
                      <th className="px-3 py-2">ISIN</th>
                      <th className="px-3 py-2">Upstox instrument_key</th>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-3 py-2">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle/60">
                    {manifestSample.map((row) => (
                      <tr key={row.instrumentKey}>
                        <td className="px-3 py-1.5 font-mono font-semibold text-nm-text-primary">{row.tradingSymbol}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-400">{row.isin}</td>
                        <td className="px-3 py-1.5 font-mono text-nm-blue">{row.instrumentKey}</td>
                        <td className="px-3 py-1.5 font-mono text-[10.5px] text-slate-300">{row.tier}</td>
                        <td className="px-3 py-1.5 font-mono text-[10.5px] text-nm-green">{row.mappingConfidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= TAB: PUBLIC PROVIDER ARCHITECTURE ================= */}
      {tab === 'providers' && publicRegistry && (
        <div className="space-y-4">
          <div className="rounded-md border border-nm-green/30 bg-nm-green/5 p-3.5 flex items-start gap-2.5 text-xs text-slate-200">
            <CheckCircle2 className="h-4 w-4 text-nm-green shrink-0 mt-0.5" />
            <span>{publicRegistry.isolationGuarantee}</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {publicRegistry.publicProviders.map((p) => (
              <div key={p.providerId} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-nm-text-primary">{p.providerName}</span>
                  <span className="rounded border border-nm-green/40 bg-nm-green/10 px-2 py-0.5 font-mono text-[10px] text-nm-green uppercase">
                    {p.visibility}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{p.notes}</p>
                <div className="font-mono text-[10.5px] text-slate-300">
                  Mode: {p.mode} · Default Freshness: {p.feedFreshnessDefault}
                </div>
              </div>
            ))}

            <div className="rounded-md border border-nm-blue/35 bg-nm-bg-card p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-nm-text-primary">
                  Future Exchange-Authorised Public Adapter
                </span>
                <span className="rounded border border-nm-blue/40 bg-nm-blue/10 px-2 py-0.5 font-mono text-[10px] text-nm-blue">
                  CONTRACT
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {publicRegistry.futureAuthorisedProviderContract.notes}
              </p>
              <div className="flex flex-wrap gap-1 pt-1">
                {publicRegistry.futureAuthorisedProviderContract.requiredMethods.map((m) => (
                  <span
                    key={m}
                    className="rounded border border-nm-border-subtle bg-[#0A0A0A] px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
