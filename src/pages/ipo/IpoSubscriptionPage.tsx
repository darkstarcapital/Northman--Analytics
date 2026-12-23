import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import type { IpoSourceRegistryItem, IpoSyncLog } from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import { UnderstandMetricButton } from '../../components/ipo/IpoStatusBadge';
import { cn } from '../../utils/cn';

interface SourcesResponse {
  sources: IpoSourceRegistryItem[];
  syncLogs: IpoSyncLog[];
  lastAnnouncementSync: string | null;
}

const OFFICIAL_REGISTRARS = [
  {
    name: 'KFin Technologies',
    url: 'https://ipostatus.kfintech.com/',
    note: 'Official registrar IPO allotment verification portal.',
  },
  {
    name: 'MUFG Intime (formerly Link Intime)',
    url: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
    note: 'Official registrar public issue allotment lookup.',
  },
  {
    name: 'Bigshare Services',
    url: 'https://ipo.bigshareonline.com/IPO_Status.html',
    note: 'Mainboard & SME registrar allotment status portal.',
  },
  {
    name: 'Cameo Corporate Services',
    url: 'https://ipo.cameoindia.com/',
    note: 'Official registrar allotment status check.',
  },
];

const HEALTH_BADGE: Record<IpoSourceRegistryItem['healthStatus'], { label: string; cls: string }> = {
  healthy: {
    label: 'Healthy',
    cls: 'border-nm-green/35 bg-nm-green/10 text-nm-green',
  },
  stale: {
    label: 'Stale',
    cls: 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber',
  },
  error: {
    label: 'Error',
    cls: 'border-nm-red/35 bg-nm-red/10 text-nm-red',
  },
  link_only: {
    label: 'Link Only',
    cls: 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue',
  },
  permission_pending: {
    label: 'Permission Pending',
    cls: 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary',
  },
};

export function IpoSubscriptionPage() {
  const [data, setData] = useState<SourcesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ipo/sources');
      if (!res.ok) throw new Error(`Failed to load source registry (HTTP ${res.status})`);
      setData((await res.json()) as SourcesResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load source registry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshMsg(null);
    try {
      const res = await fetch('/api/ipo/sources/refresh', { method: 'POST' });
      const body = (await res.json()) as { message?: string; announcementsCount?: number };
      if (res.status === 429) {
        setRefreshMsg(body.message ?? 'Recently refreshed. Please wait a minute before syncing again.');
      } else if (!res.ok) {
        setRefreshMsg(body.message ?? 'Public feed refresh failed.');
      } else {
        setRefreshMsg(`Refreshed public feeds (${body.announcementsCount ?? 0} filtered items).`);
        await loadSources();
      }
    } catch {
      setRefreshMsg('Network error while refreshing public feeds.');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
          IPO Intelligence Centre · Demand, Allotment &amp; Source Governance
        </div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
          Subscription, Allotment &amp; Official Source Hub
        </h1>
        <p className="max-w-3xl text-xs sm:text-sm text-nm-text-secondary">
          Direct official links for live bidding demand, anchor notices, and registrar allotment verification — plus the live health register of every evaluated IPO data source.
        </p>
      </header>

      <IpoShellNav />

      {/* Privacy & Compliance Notice */}
      <section className="rounded-md border border-nm-green/35 bg-nm-green/[0.06] p-3.5 flex items-start gap-2.5 text-xs">
        <ShieldCheck className="h-4 w-4 text-nm-green shrink-0 mt-0.5" />
        <div className="space-y-1 text-nm-text-secondary">
          <div className="font-semibold text-nm-text-primary">
            Official Verification Only — Zero PAN or Application Data Collected
          </div>
          <p className="leading-relaxed text-[11px]">
            NorthMan Analytics never asks for or stores PAN numbers, demat IDs, application numbers, or UPI/bank details, never scrapes NSE/BSE live bid tables, and excludes all grey-market (GMP / Kostak / subject-to-sauda) data.
          </p>
        </div>
      </section>

      {/* Official Allotment Verification */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-nm-text-primary">
          Official Registrar &amp; Exchange Allotment Portals
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {OFFICIAL_REGISTRARS.map((reg) => (
            <a
              key={reg.url}
              href={reg.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-nm-text-primary group-hover:text-nm-blue">
                    {reg.name}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 text-nm-text-muted shrink-0" />
                </div>
                <p className="mt-1 text-[11px] text-nm-text-secondary">{reg.note}</p>
              </div>
              <span className="font-mono text-[10px] text-nm-blue uppercase tracking-wider">
                Verify on registrar site
              </span>
            </a>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <a
            href="https://www.nseindia.com/invest/check-trades-bids-verify-ipo-bids"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 hover:border-nm-blue/50 flex items-center justify-between gap-2"
          >
            <div>
              <div className="font-semibold text-nm-text-primary">NSE IPO Bid Verification</div>
              <div className="text-[11px] text-nm-text-muted">Official exchange bid &amp; allotment check</div>
            </div>
            <ExternalLink className="h-3.5 w-3.5 text-nm-blue shrink-0" />
          </a>
          <a
            href="https://www.bseindia.com/investors/appli_check.aspx"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 hover:border-nm-blue/50 flex items-center justify-between gap-2"
          >
            <div>
              <div className="font-semibold text-nm-text-primary">BSE Application Status</div>
              <div className="text-[11px] text-nm-text-muted">Official BSE allotment verification</div>
            </div>
            <ExternalLink className="h-3.5 w-3.5 text-nm-blue shrink-0" />
          </a>
          <a
            href="https://www.nseindia.com/market-data/all-upcoming-issues-ipo"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 hover:border-nm-blue/50 flex items-center justify-between gap-2"
          >
            <div>
              <div className="font-semibold text-nm-text-primary">NSE Live Subscription Bids</div>
              <div className="text-[11px] text-nm-text-muted">QIB, NII &amp; Retail bid totals</div>
            </div>
            <ExternalLink className="h-3.5 w-3.5 text-nm-blue shrink-0" />
          </a>
        </div>
      </section>

      {/* Plain-English Subscription Explainer */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold text-nm-text-primary">
          Understanding Investor Categories &amp; Subscription Multiples
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
            <div className="font-semibold text-nm-text-primary">QIB (Qualified Institutional Buyers)</div>
            <p className="text-[11px] text-nm-text-secondary leading-relaxed">
              Mutual funds, banks, insurers, and FPIs. Institutional demand often clusters on the final bidding day after reviewing anchor pricing.
            </p>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
            <div className="font-semibold text-nm-text-primary">NII / HNI (Non-Institutional Investors)</div>
            <p className="text-[11px] text-nm-text-secondary leading-relaxed">
              Applications above ₹2 lakh (typically split into sNII ₹2L–₹10L and bNII above ₹10L). Cannot bid at cut-off price.
            </p>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
            <div className="font-semibold text-nm-text-primary">RII (Retail Individual Investors)</div>
            <p className="text-[11px] text-nm-text-secondary leading-relaxed">
              Applications up to ₹2 lakh. May select the cut-off price. In oversubscribed issues, allotment runs via computerized lottery per lot.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-secondary pt-1">
          <span>
            <strong>What does 5x mean?</strong> Five times more bids were placed than shares reserved in that category. It lowers allotment probability — it does <em>not</em> imply 5x returns.
          </span>
          <UnderstandMetricButton term="oversubscription" label="Read example" />
        </div>
      </section>

      {/* Source Registry Health Table */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">
              IPO Data Source Registry &amp; Health
            </h2>
            <p className="text-[11px] text-nm-text-muted">
              {data?.lastAnnouncementSync
                ? `Last automated feed check: ${formatIpoDateIST(data.lastAnnouncementSync, true)}`
                : 'Live automated ingestion limited to compliant RSS feeds (SEBI RSS + GMP-filtered News RSS).'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-blue disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            <span>{refreshing ? 'Syncing…' : 'Refresh Public Feeds'}</span>
          </button>
        </div>

        {refreshMsg && (
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2 text-[11px] text-nm-text-secondary">
            {refreshMsg}
          </div>
        )}

        {loading && <div className="h-40 rounded bg-nm-bg-secondary animate-pulse" />}

        {!loading && error && (
          <div className="rounded border border-nm-red/40 bg-nm-red/10 p-3 text-xs text-nm-text-primary">
            {error}
          </div>
        )}

        {!loading && !error && data && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase tracking-wider text-nm-text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Source</th>
                  <th className="px-3 py-2 font-medium">Access Mode</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Automated?</th>
                  <th className="px-3 py-2 font-medium">Fallback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {data.sources.map((src) => {
                  const badge = HEALTH_BADGE[src.healthStatus];
                  return (
                    <tr key={src.id} className="hover:bg-nm-bg-secondary/35">
                      <td className="px-3 py-2.5">
                        <a
                          href={src.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-nm-text-primary hover:text-nm-blue"
                        >
                          <span>{src.sourceName}</span>
                          <ExternalLink className="h-3 w-3 text-nm-text-muted" />
                        </a>
                        <div className="text-[11px] text-nm-text-muted">{src.organization}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[10px] uppercase text-nm-text-secondary whitespace-nowrap">
                        {src.accessMethod.replace(/_/g, ' ')}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap',
                            badge.cls
                          )}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-nm-text-secondary whitespace-nowrap">
                        {src.automatedAccessPermitted ? 'Yes (RSS)' : 'No (Link / Manual)'}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-nm-text-muted max-w-xs">
                        {src.fallbackBehaviour}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
