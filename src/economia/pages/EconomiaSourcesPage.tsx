import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Pause, Play, RefreshCw, ShieldCheck, Square } from 'lucide-react';
import type {
  EconomiaCampaignStatusPayload,
  EconomiaDatasetRecord,
  EconomiaGlobalTotals,
  EconomiaIngestionAuditPayload,
  EconomiaIngestionJobRecord,
  EconomiaProviderRecord,
} from '../../types/economia';
import { useAuth } from '../../hooks/useAuth';
import {
  cancelEconomiaCampaign,
  getEconomiaCampaignAudit,
  getEconomiaCampaignStatus,
  getEconomiaSources,
  pauseEconomiaCampaign,
  resumeEconomiaCampaign,
  startEconomiaCampaign,
} from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoErrorPanel,
  EcoLoadingPanel,
  EcoStatusBadge,
  formatEcoDate,
} from '../components/EconomiaCommon';

function formatBytesMb(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AdminCampaignPanel({ onDataChanged }: { onDataChanged: () => void }) {
  const { user, getIdToken } = useAuth();
  const [status, setStatus] = useState<EconomiaCampaignStatusPayload | null>(null);
  const [audit, setAudit] = useState<EconomiaIngestionAuditPayload | null>(null);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!user) {
      setAuthorized(false);
      setStatus(null);
      setAudit(null);
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    try {
      const payload = await getEconomiaCampaignStatus(token);
      setAuthorized(true);
      setStatus(payload);
      setActionError(null);
      try {
        const auditPayload = await getEconomiaCampaignAudit(token, payload.activeCampaign?.id ?? payload.latestCampaign?.id);
        setAudit(auditPayload);
      } catch {
        // non-fatal; status already includes auditSummary
      }
    } catch (err) {
      const code = (err as { status?: number })?.status;
      if (code === 401 || code === 403) {
        setAuthorized(false);
        setStatus(null);
        setAudit(null);
      } else {
        setActionError((err as Error).message);
      }
    }
  }, [user, getIdToken]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (!authorized) return;
    const isRunning = Boolean(status?.lock.active || status?.activeCampaign?.status === 'running');
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      void fetchStatus();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [authorized, status?.lock.active, status?.activeCampaign?.status, fetchStatus]);

  if (!user || authorized !== true || !status) return null;

  const campaign = status.activeCampaign ?? status.latestCampaign;
  const isRunning = Boolean(status.lock.active || campaign?.status === 'running');
  const canResume = Boolean(
    campaign &&
      !isRunning &&
      [
        'paused',
        'partial',
        'failed',
        'queued',
        'stopped_by_storage_limit',
        'stopped_by_memory_limit',
      ].includes(campaign.status)
  );

  const runAction = async (fn: (token: string) => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      const token = await getIdToken(true);
      if (!token) throw new Error('Unable to verify administrator session.');
      await fn(token);
      await fetchStatus();
      onDataChanged();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pct =
    campaign && campaign.totalTasks > 0
      ? Math.round(((campaign.completedTasks + campaign.failedTasks + campaign.skippedTasks) / campaign.totalTasks) * 100)
      : 0;

  return (
    <section className="eco-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-cobalt)' }}>
            Administrator · Master Global Ingestion Engine
          </div>
          <h2 className="text-base font-semibold mt-0.5" style={{ color: 'var(--eco-ink)' }}>
            Campaign Control &amp; Coverage
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
            {campaign
              ? `${campaign.profile.toUpperCase()} · ${campaign.status.toUpperCase()}${campaign.phase ? ` · PHASE: ${campaign.phase.replace(/_/g, ' ').toUpperCase()}` : ''} · ${campaign.completedTasks}/${campaign.totalTasks} tasks (${pct}%)`
              : 'No campaign has been initiated yet.'}
            {campaign?.currentProviderId
              ? ` · Running ${campaign.currentProviderId}${campaign.currentIndicatorCode ? `:${campaign.currentIndicatorCode}` : ''}`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || isRunning}
            onClick={() => void runAction((t) => startEconomiaCampaign(t, { profile: 'universal' }))}
            className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--eco-teal)' }}
          >
            <Play className="h-3.5 w-3.5" />
            <span>Start Universal</span>
          </button>
          <button
            type="button"
            disabled={busy || isRunning}
            onClick={() => void runAction((t) => startEconomiaCampaign(t, { profile: 'core' }))}
            className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--eco-cobalt)' }}
          >
            <Play className="h-3.5 w-3.5" />
            <span>Start Core</span>
          </button>
          <button
            type="button"
            disabled={busy || isRunning}
            onClick={() => void runAction((t) => startEconomiaCampaign(t, { profile: 'extended' }))}
            className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink)' }}
          >
            <Play className="h-3.5 w-3.5" />
            <span>Start Extended</span>
          </button>
          {canResume && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction((t) => resumeEconomiaCampaign(t, campaign?.id))}
              className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              style={{ borderColor: 'var(--eco-teal)', color: 'var(--eco-teal)' }}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Resume</span>
            </button>
          )}
          {isRunning && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction((t) => pauseEconomiaCampaign(t, campaign?.id))}
              className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              style={{ borderColor: 'var(--eco-ochre)', color: 'var(--eco-ochre)' }}
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </button>
          )}
          {(isRunning || canResume) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction((t) => cancelEconomiaCampaign(t, campaign?.id))}
              className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              style={{ borderColor: 'var(--eco-rose)', color: 'var(--eco-rose)' }}
            >
              <Square className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void fetchStatus()}
            className="inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs disabled:opacity-50"
            style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
            title="Refresh campaign status"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded px-3 py-2 text-xs" style={{ backgroundColor: 'rgba(180,35,24,0.08)', color: 'var(--eco-rose)' }}>
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs eco-num pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Countries (Obs / Meta)</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {status.coverage.countriesWithObservations} / {status.coverage.countriesWithMetadata}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Indicators Populated</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {status.coverage.indicatorsWithObservations} / {status.coverage.indicatorsCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Observations Stored</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {status.coverage.observationsCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>DB + WAL / Cap</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {formatBytesMb(status.storage.totalEconomiaBytes)} / {formatBytesMb(status.storage.maxDbBytes)}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Free Disk</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {formatBytesMb(status.storage.freeBytes)}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Est. Remaining Obs</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {status.storage.estimatedRemainingObservations?.toLocaleString() ?? '—'}
          </div>
        </div>
      </div>

      {campaign && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
          <div>Inserted: <strong style={{ color: 'var(--eco-ink)' }}>{campaign.recordsInserted.toLocaleString()}</strong></div>
          <div>Updated: <strong style={{ color: 'var(--eco-ink)' }}>{campaign.recordsUpdated.toLocaleString()}</strong></div>
          <div>Null / Missing: <strong style={{ color: 'var(--eco-ink)' }}>{campaign.missingOrNull.toLocaleString()}</strong></div>
          <div>Rejected: <strong style={{ color: campaign.recordsRejected > 0 ? 'var(--eco-rose)' : 'var(--eco-ink)' }}>{campaign.recordsRejected.toLocaleString()}</strong></div>
        </div>
      )}

      {(status.auditSummary || audit) && (
        <div className="rounded px-3 py-2 text-[11px] space-y-1 eco-num" style={{ backgroundColor: 'var(--eco-surface-alt)', color: 'var(--eco-ink-soft)' }}>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span>
              Duplicates: <strong style={{ color: (status.auditSummary?.duplicateObservations ?? 0) > 0 ? 'var(--eco-rose)' : 'var(--eco-teal)' }}>{status.auditSummary?.duplicateObservations ?? audit?.observationCounts.duplicateObservations ?? 0}</strong>
            </span>
            <span>
              Next 100 unpopulated est.: <strong style={{ color: 'var(--eco-ink)' }}>
                {(audit?.storage.estimatedAdditionalMbForUnpopulatedTop100 ?? status.auditSummary?.estimatedAdditionalStorageMbForCatalog) !== null
                  ? `+${audit?.storage.estimatedAdditionalMbForUnpopulatedTop100 ?? status.auditSummary?.estimatedAdditionalStorageMbForCatalog} MB`
                  : '—'}
              </strong>
            </span>
            {Object.entries(audit?.observationCounts.byStatusFlag ?? status.auditSummary?.observationsByStatus ?? {}).map(([flag, count]) => (
              <span key={flag}>
                {flag}: <strong style={{ color: 'var(--eco-ink)' }}>{count.toLocaleString()}</strong>
              </span>
            ))}
          </div>
          {audit && Object.values(audit.rejectionsByCategory).some((v) => v > 0) && (
            <div className="flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--eco-rose)' }}>
              {Object.entries(audit.rejectionsByCategory)
                .filter(([, v]) => v > 0)
                .map(([k, v]) => (
                  <span key={k}>{k}: {v.toLocaleString()}</span>
                ))}
            </div>
          )}
        </div>
      )}

      {status.providers.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[11px]">
          {status.completedProviders.length > 0 && (
            <span style={{ color: 'var(--eco-teal)' }}>
              Completed: {status.completedProviders.join(', ')}
            </span>
          )}
          {status.pendingProviders.length > 0 && (
            <span style={{ color: 'var(--eco-muted)' }}>
              Pending: {status.pendingProviders.join(', ')}
            </span>
          )}
        </div>
      )}

      {(campaign?.stopReason || campaign?.errorDetails || status.quotas.some((q) => q.limit !== null)) && (
        <div className="space-y-1 text-[11px]" style={{ color: 'var(--eco-muted)' }}>
          {campaign?.lastSuccessAt && (
            <div>Last success: {formatEcoDate(campaign.lastSuccessAt)}</div>
          )}
          {campaign?.stopReason && <div>Stop reason: {campaign.stopReason}</div>}
          {campaign?.errorDetails && (
            <div style={{ color: 'var(--eco-rose)' }}>Last error: {campaign.errorDetails}</div>
          )}
          {status.quotas
            .filter((q) => q.limit !== null)
            .map((q) => (
              <div key={q.providerId}>
                Quota ({q.providerId}): {q.used} / {q.limit} used today ({q.remaining ?? 0} remaining)
              </div>
            ))}
        </div>
      )}
    </section>
  );
}

export function EconomiaSourcesPage() {
  const [totals, setTotals] = useState<EconomiaGlobalTotals | null>(null);
  const [providers, setProviders] = useState<EconomiaProviderRecord[]>([]);
  const [datasets, setDatasets] = useState<EconomiaDatasetRecord[]>([]);
  const [jobs, setJobs] = useState<EconomiaIngestionJobRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaSources();
      setTotals(res.totals);
      setProviders(res.providers);
      setDatasets(res.datasets);
      setJobs(res.recentJobs);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Transparency &amp; Data Governance
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Official Sources, Licensing &amp; Coverage
          </h1>
          <p className="mt-1 text-sm max-w-3xl" style={{ color: 'var(--eco-muted)' }}>
            Honest status registry of every statistical agency integrated or planned inside NorthMan Economia, including licensing classifications, export permissions, live API health, and exact ingested counts.
          </p>
        </div>

        {loading && <EcoLoadingPanel label="Loading data sources registry..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}

        {!loading && !error && (
          <>
            {totals && (
              <div className="eco-card p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Registered Sources', value: totals.providersTotal },
                  { label: 'Verified Live', value: totals.providersLive },
                  { label: 'Datasets', value: totals.datasetsCount },
                  { label: 'Indicators', value: totals.indicatorsCount.toLocaleString() },
                  { label: 'Time Series', value: totals.seriesCount.toLocaleString() },
                  { label: 'Observations', value: totals.observationsCount.toLocaleString() },
                ].map((s) => (
                  <div key={s.label}>
                    <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>{s.label}</div>
                    <div className="mt-0.5 text-xl font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>{s.value}</div>
                  </div>
                ))}
              </div>
            )}

            <AdminCampaignPanel onDataChanged={() => void load()} />

            {/* Provider Registry Cards */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                Statistical Providers ({providers.length})
              </h2>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {providers.map((p) => (
                  <article key={p.id} className="eco-card p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>{p.name}</h3>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                            {p.licenseLabel}
                            {p.envVarName ? ` · Env: ${p.envVarName} (${p.credentialsConfigured ? 'configured' : 'not set'})` : ''}
                          </div>
                        </div>
                        <EcoStatusBadge status={p.status} />
                      </div>

                      <p className="text-xs leading-relaxed" style={{ color: 'var(--eco-ink-soft)' }}>
                        {p.description}
                      </p>

                      {/* Real ingested counts */}
                      <div className="grid grid-cols-4 gap-2 pt-2 border-t text-xs eco-num" style={{ borderColor: 'var(--eco-border)' }}>
                        <div>
                          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Datasets</div>
                          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{p.datasetsCount}</div>
                        </div>
                        <div>
                          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Ind. Metadata</div>
                          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{p.indicatorsCount.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Series</div>
                          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{p.seriesCount.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Obs</div>
                          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{p.observationsCount.toLocaleString()}</div>
                        </div>
                      </div>

                      {/* Health note */}
                      {p.lastHealthMessage && (
                        <div className="text-[11px] rounded px-2.5 py-1.5" style={{ backgroundColor: 'var(--eco-surface-alt)', color: 'var(--eco-ink-soft)' }}>
                          Last check ({formatEcoDate(p.lastHealthCheckAt)}
                          {p.lastHealthLatencyMs ? `, ${p.lastHealthLatencyMs}ms` : ''}): {p.lastHealthMessage}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px]" style={{ borderColor: 'var(--eco-border)' }}>
                      <div className="flex items-center gap-1.5" style={{ color: 'var(--eco-muted)' }}>
                        <ShieldCheck className="h-3.5 w-3.5" style={{ color: p.canPublicDisplay ? 'var(--eco-teal)' : 'var(--eco-ochre)' }} />
                        <span>
                          Display: {p.canPublicDisplay ? 'Allowed' : 'Gated'} · CSV Export: {p.canExport ? 'Allowed' : 'Restricted'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-semibold" style={{ color: 'var(--eco-cobalt)' }}>
                        <a href={p.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                          <span>Portal</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a href={p.termsUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                          Terms
                        </a>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Sample Discovered Datasets */}
            {datasets.length > 0 && (
              <section className="eco-card overflow-hidden">
                <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Discovered Official Datasets ({datasets.length} shown)
                  </h2>
                </div>
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="eco-table w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0">
                      <tr>
                        <th className="px-4 py-2.5">Provider</th>
                        <th className="px-4 py-2.5">Dataset Title</th>
                        <th className="px-4 py-2.5 text-right">Indicators</th>
                        <th className="px-4 py-2.5">License</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datasets.slice(0, 80).map((d) => (
                        <tr key={d.id}>
                          <td className="px-4 py-2 font-medium" style={{ color: 'var(--eco-cobalt)' }}>{d.providerId}</td>
                          <td className="px-4 py-2" style={{ color: 'var(--eco-ink)' }}>{d.title}</td>
                          <td className="px-4 py-2 text-right eco-num" style={{ color: 'var(--eco-ink-soft)' }}>{d.indicatorsCount.toLocaleString()}</td>
                          <td className="px-4 py-2" style={{ color: 'var(--eco-muted)' }}>{d.licenseLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Recent Ingestion Jobs */}
            {jobs.length > 0 && (
              <section className="eco-card overflow-hidden">
                <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Recent Synchronization Jobs
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="eco-table w-full text-left border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-4 py-2.5">Provider</th>
                        <th className="px-4 py-2.5">Task</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Discovered</th>
                        <th className="px-4 py-2.5 text-right">Validated</th>
                        <th className="px-4 py-2.5 text-right">Started</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobs.slice(0, 15).map((j) => (
                        <tr key={j.id}>
                          <td className="px-4 py-2 font-medium" style={{ color: 'var(--eco-ink)' }}>{j.providerId}</td>
                          <td className="px-4 py-2" style={{ color: 'var(--eco-ink-soft)' }}>{j.taskType.replace(/_/g, ' ')}</td>
                          <td className="px-4 py-2 capitalize" style={{ color: j.status === 'completed' ? 'var(--eco-teal)' : j.status === 'failed' ? 'var(--eco-rose)' : 'var(--eco-ochre)' }}>
                            {j.status}
                          </td>
                          <td className="px-4 py-2 text-right eco-num">{j.recordsDiscovered.toLocaleString()}</td>
                          <td className="px-4 py-2 text-right eco-num">{j.recordsValidated.toLocaleString()}</td>
                          <td className="px-4 py-2 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>{formatEcoDate(j.startedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
