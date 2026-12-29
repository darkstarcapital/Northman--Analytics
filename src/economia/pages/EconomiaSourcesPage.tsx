import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  History,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type {
  EconomiaCampaignRecord,
  EconomiaCampaignStatusPayload,
  EconomiaDatasetRecord,
  EconomiaGlobalTotals,
  EconomiaIngestionAuditPayload,
  EconomiaIngestionJobRecord,
  EconomiaProviderOperationalState,
  EconomiaProviderRecord,
  EconomiaPublicProviderItem,
} from '../../types/economia';
import { useAuth } from '../../hooks/useAuth';
import {
  cancelEconomiaCampaign,
  downloadEconomiaCampaignAudit,
  getEconomiaAdminSources,
  getEconomiaCampaignAudit,
  getEconomiaCampaignHistory,
  getEconomiaCampaignStatus,
  getEconomiaSources,
  pauseEconomiaCampaign,
  resumeEconomiaCampaign,
  retryEconomiaCampaignFailures,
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

function getOperationalBadge(state?: EconomiaProviderOperationalState): {
  label: string;
  bg: string;
  color: string;
} {
  switch (state) {
    case 'observations_ingested':
      return { label: 'Observations Ingested', bg: 'var(--eco-teal-soft)', color: 'var(--eco-teal)' };
    case 'ready_for_ingestion':
      return { label: 'Ready · 0 Obs Yet', bg: 'var(--eco-cobalt-soft)', color: 'var(--eco-cobalt)' };
    case 'metadata_only':
      return { label: 'Metadata Only', bg: 'var(--eco-ochre-soft)', color: 'var(--eco-ochre)' };
    case 'requires_credentials':
      return { label: 'Credentials Required', bg: 'var(--eco-ochre-soft)', color: 'var(--eco-ochre)' };
    case 'temporarily_unavailable':
      return { label: 'Temporarily Unavailable', bg: 'rgba(180,35,24,0.08)', color: 'var(--eco-rose)' };
    case 'disabled':
      return { label: 'Disabled', bg: 'var(--eco-surface-alt)', color: 'var(--eco-muted)' };
    default:
      return { label: 'Planned', bg: 'var(--eco-surface-alt)', color: 'var(--eco-muted)' };
  }
}

function getPublicAvailabilityColor(label: EconomiaPublicProviderItem['availabilityLabel']): string {
  if (label === 'Observations available') return 'var(--eco-teal)';
  if (label === 'Metadata only') return 'var(--eco-ochre)';
  if (label === 'Temporarily unavailable') return 'var(--eco-rose)';
  return 'var(--eco-muted)';
}

/**
 * Strictly admin-only Data Operations Centre.
 * Rendered and populated ONLY after server-side verification via requireEconomiaAdmin.
 */
function AdminDataOperationsCentre({ onDataChanged }: { onDataChanged: () => void }) {
  const { user, getIdToken } = useAuth();
  const [status, setStatus] = useState<EconomiaCampaignStatusPayload | null>(null);
  const [audit, setAudit] = useState<EconomiaIngestionAuditPayload | null>(null);
  const [adminTotals, setAdminTotals] = useState<EconomiaGlobalTotals | null>(null);
  const [adminProviders, setAdminProviders] = useState<EconomiaProviderRecord[]>([]);
  const [datasets, setDatasets] = useState<EconomiaDatasetRecord[]>([]);
  const [jobs, setJobs] = useState<EconomiaIngestionJobRecord[]>([]);
  const [history, setHistory] = useState<EconomiaCampaignRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchAdminData = useCallback(async () => {
    if (!user) {
      setAuthorized(false);
      setStatus(null);
      setAudit(null);
      setAdminTotals(null);
      setAdminProviders([]);
      setDatasets([]);
      setJobs([]);
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    try {
      const payload = await getEconomiaCampaignStatus(token);
      setAuthorized(true);
      setStatus(payload);
      setActionError(null);

      const [auditRes, sourcesRes] = await Promise.allSettled([
        getEconomiaCampaignAudit(token, payload.activeCampaign?.id ?? payload.latestCampaign?.id),
        getEconomiaAdminSources(token),
      ]);
      if (auditRes.status === 'fulfilled') {
        setAudit(auditRes.value);
      }
      if (sourcesRes.status === 'fulfilled') {
        setAdminTotals(sourcesRes.value.totals);
        setAdminProviders(sourcesRes.value.providers);
        setDatasets(sourcesRes.value.datasets);
        setJobs(sourcesRes.value.recentJobs);
      }
    } catch (err) {
      const code = (err as { status?: number })?.status;
      if (code === 401 || code === 403) {
        setAuthorized(false);
        setStatus(null);
        setAudit(null);
        setAdminTotals(null);
        setAdminProviders([]);
        setDatasets([]);
        setJobs([]);
      } else {
        setActionError((err as Error).message);
      }
    }
  }, [user, getIdToken]);

  useEffect(() => {
    void fetchAdminData();
  }, [fetchAdminData]);

  const isPolling = Boolean(
    status?.lock.active ||
      status?.backgroundWorkerActive ||
      status?.activeCampaign?.status === 'running' ||
      status?.latestCampaign?.status === 'running'
  );

  useEffect(() => {
    if (!authorized || !isPolling) return;
    const timer = window.setInterval(() => {
      void fetchAdminData();
    }, 4_000);
    return () => window.clearInterval(timer);
  }, [authorized, isPolling, fetchAdminData]);

  if (!user || authorized !== true || !status) return null;

  const campaign = status.activeCampaign ?? status.latestCampaign;
  const isRunning = Boolean(
    status.lock.active || status.backgroundWorkerActive || campaign?.status === 'running'
  );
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
  const retryableCount = status.retryableFailedTasksCount ?? 0;
  const permanentFailedCount = status.permanentFailedTasksCount ?? 0;
  const tc = status.taskCounts ?? {
    total: campaign?.totalTasks ?? 0,
    queued: 0,
    running: 0,
    completed: campaign?.completedTasks ?? 0,
    failed: campaign?.failedTasks ?? 0,
    skipped: campaign?.skippedTasks ?? 0,
    cancelled: 0,
  };

  const runAction = async (fn: (token: string) => Promise<unknown>, successMsg?: string) => {
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const token = await getIdToken(true);
      if (!token) throw new Error('Unable to verify administrator session.');
      await fn(token);
      if (successMsg) setActionNotice(successMsg);
      await fetchAdminData();
      onDataChanged();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next) {
      try {
        const token = await getIdToken();
        if (!token) return;
        const res = await getEconomiaCampaignHistory(token, 25);
        setHistory(res.campaigns);
      } catch (err) {
        setActionError((err as Error).message);
      }
    }
  };

  const doneCount = tc.completed + tc.failed + tc.skipped + tc.cancelled;
  const pct = tc.total > 0 ? Math.min(100, Math.round((doneCount / tc.total) * 100)) : 0;

  return (
    <div className="space-y-6 pt-6 border-t" style={{ borderColor: 'var(--eco-border-strong)' }}>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
          Administrator Only · Internal Operations
        </div>
        <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em]" style={{ color: 'var(--eco-ink)' }}>
          Data Operations Centre
        </h2>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--eco-muted)' }}>
          Visible only to verified Economia administrators. Displays live campaign execution, provider diagnostics, storage safeguards, and ingestion history.
        </p>
      </div>

      {/* Admin Totals Summary */}
      {adminTotals && (
        <div className="eco-card p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Registered Sources', value: adminTotals.providersTotal },
            { label: 'API Health Verified', value: adminTotals.providersLive },
            { label: 'Metadata Indicators', value: adminTotals.indicatorsCount.toLocaleString() },
            { label: 'Populated Indicators', value: adminTotals.indicatorsWithObservationsCount.toLocaleString() },
            { label: 'Time Series', value: adminTotals.seriesCount.toLocaleString() },
            { label: 'Observations Stored', value: adminTotals.observationsCount.toLocaleString() },
          ].map((s) => (
            <div key={s.label}>
              <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>{s.label}</div>
              <div className="mt-0.5 text-xl font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Campaign Control Panel */}
      <section className="eco-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-cobalt)' }}>
              Universal Ingestion Control &amp; Reconciliation
            </div>
            <p className="text-xs mt-1 eco-num" style={{ color: 'var(--eco-muted)' }}>
              {campaign ? (
                <>
                  <span className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{campaign.id}</span>
                  {' · '}
                  {campaign.profile.toUpperCase()}
                  {' · '}
                  <span className="uppercase">{campaign.status.replace(/_/g, ' ')}</span>
                  {campaign.phase ? ` · PHASE: ${campaign.phase.replace(/_/g, ' ').toUpperCase()}` : ''}
                  {status.batchSize ? ` · WAVE #${status.currentBatch ?? 1} (batch ${status.batchSize})` : ''}
                  {` · ${pct}%`}
                </>
              ) : (
                'No ingestion campaign has been initiated yet.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || isRunning}
              onClick={() =>
                void runAction(
                  (t) =>
                    startEconomiaCampaign(t, {
                      profile: 'universal',
                      batchSize: 250,
                      continuous: true,
                      unpopulatedOnly: false,
                    }),
                  'Continuous Universal Ingestion started in the background.'
                )
              }
              className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--eco-teal)' }}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Start Universal</span>
            </button>
            <button
              type="button"
              disabled={busy || isRunning}
              onClick={() => void runAction((t) => startEconomiaCampaign(t, { profile: 'core' }), 'Core campaign started.')}
              className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--eco-cobalt)' }}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Start Core</span>
            </button>
            <button
              type="button"
              disabled={busy || isRunning}
              onClick={() => void runAction((t) => startEconomiaCampaign(t, { profile: 'extended' }), 'Extended campaign started.')}
              className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink)' }}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Start Extended</span>
            </button>
            {canResume && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction((t) => resumeEconomiaCampaign(t, campaign?.id), 'Campaign resumed in background.')}
                className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
                onClick={() => void runAction((t) => pauseEconomiaCampaign(t, campaign?.id), 'Pause requested; stopping cleanly after current task.')}
                className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
                onClick={() => void runAction((t) => cancelEconomiaCampaign(t, campaign?.id), 'Stop requested; campaign marked cancelled.')}
                className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                style={{ borderColor: 'var(--eco-rose)', color: 'var(--eco-rose)' }}
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            )}
            {!isRunning && retryableCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    (t) => retryEconomiaCampaignFailures(t, campaign?.id),
                    `Queued ${retryableCount} eligible failed task(s) for retry.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                style={{ borderColor: 'var(--eco-cobalt)', color: 'var(--eco-cobalt)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry Failures ({retryableCount})</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void toggleHistory()}
              className="inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
            >
              <History className="h-3.5 w-3.5" />
              <span>History</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  (t) => downloadEconomiaCampaignAudit(t, campaign?.id),
                  'Ingestion audit JSON downloaded.'
                )
              }
              className="inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Audit JSON</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void fetchAdminData()}
              className="inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
              title="Refresh operations status"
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
        {actionNotice && (
          <div className="rounded px-3 py-2 text-xs" style={{ backgroundColor: 'var(--eco-teal-soft)', color: 'var(--eco-teal)' }}>
            {actionNotice}
          </div>
        )}

        {campaign && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px] pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
            <div>
              <div style={{ color: 'var(--eco-muted)' }}>Active Provider / Dataset / Indicator</div>
              <div className="font-semibold eco-num truncate" style={{ color: 'var(--eco-ink)' }}>
                {campaign.currentProviderId ?? '—'}
                {status.currentDataset ? ` · ${status.currentDataset}` : ''}
                {campaign.currentIndicatorCode ? ` · ${campaign.currentIndicatorCode}` : ''}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--eco-muted)' }}>Campaign Started</div>
              <div className="font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                {formatEcoDate(campaign.startedAt)}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--eco-muted)' }}>Latest Activity</div>
              <div className="font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                {formatEcoDate(campaign.updatedAt)}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--eco-muted)' }}>Last Successful Checkpoint</div>
              <div className="font-semibold eco-num" style={{ color: 'var(--eco-ink)' }}>
                {status.lastCheckpointAt ? formatEcoDate(status.lastCheckpointAt) : '—'}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
          <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--eco-surface-alt)' }}>
            <div
              className="h-full transition-all"
              style={{
                width: `${pct}%`,
                backgroundColor: isRunning ? 'var(--eco-teal)' : 'var(--eco-cobalt)',
              }}
            />
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs eco-num">
            <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Discovered</div><div className="font-semibold">{tc.total.toLocaleString()}</div></div>
            <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Queued</div><div className="font-semibold">{tc.queued.toLocaleString()}</div></div>
            <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Running</div><div className="font-semibold" style={{ color: tc.running > 0 ? 'var(--eco-cobalt)' : 'var(--eco-ink)' }}>{tc.running.toLocaleString()}</div></div>
            <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Completed</div><div className="font-semibold" style={{ color: 'var(--eco-teal)' }}>{tc.completed.toLocaleString()}</div></div>
            <div>
              <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Failed (R / P)</div>
              <div className="font-semibold" style={{ color: tc.failed > 0 ? 'var(--eco-rose)' : 'var(--eco-ink)' }}>
                {tc.failed.toLocaleString()} <span className="text-[10px] font-normal" style={{ color: 'var(--eco-muted)' }}>({retryableCount}/{permanentFailedCount})</span>
              </div>
            </div>
            <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Skipped</div><div className="font-semibold">{tc.skipped.toLocaleString()}</div></div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs eco-num pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
          <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Countries (Obs / Meta)</div><div className="font-semibold">{status.coverage.countriesWithObservations} / {status.coverage.countriesWithMetadata}</div></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Indicators (Pop / Meta)</div><div className="font-semibold">{status.coverage.indicatorsWithObservations.toLocaleString()} / {status.coverage.indicatorsCount.toLocaleString()}</div></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Persisted Obs (DB)</div><div className="font-semibold" style={{ color: 'var(--eco-teal)' }}>{status.coverage.observationsCount.toLocaleString()}</div></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Eligible Unpopulated</div><div className="font-semibold">{(status.unpopulatedEligibleCount ?? 0).toLocaleString()}</div></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>DB + WAL / Cap</div><div className="font-semibold">{formatBytesMb(status.storage.totalEconomiaBytes)} / {formatBytesMb(status.storage.maxDbBytes)}</div></div>
          <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Free Disk / RSS</div><div className="font-semibold">{formatBytesMb(status.storage.freeBytes)} / {formatBytesMb(status.memory.rssBytes)}</div></div>
        </div>

        {campaign && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px] eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
            <div>Received: <strong style={{ color: 'var(--eco-ink)' }}>{campaign.recordsReceived.toLocaleString()}</strong></div>
            <div>Inserted: <strong style={{ color: 'var(--eco-teal)' }}>{campaign.recordsInserted.toLocaleString()}</strong></div>
            <div>Updated: <strong style={{ color: 'var(--eco-ink)' }}>{campaign.recordsUpdated.toLocaleString()}</strong></div>
            <div>Missing / Null: <strong style={{ color: 'var(--eco-ink)' }}>{campaign.missingOrNull.toLocaleString()}</strong></div>
            <div>Rejected: <strong style={{ color: campaign.recordsRejected > 0 ? 'var(--eco-rose)' : 'var(--eco-ink)' }}>{campaign.recordsRejected.toLocaleString()}</strong></div>
          </div>
        )}

        {(status.auditSummary || audit) && (
          <div className="rounded px-3 py-2 text-[11px] space-y-1 eco-num" style={{ backgroundColor: 'var(--eco-surface-alt)', color: 'var(--eco-ink-soft)' }}>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>Safeguards: <strong>DB {formatBytesMb(status.storage.maxDbBytes)}</strong> · <strong>RSS {formatBytesMb(status.memory.maxRssBytes)}</strong> · <strong>Min Free {formatBytesMb(status.storage.minFreeBytes)}</strong></span>
              <span>Duplicates: <strong style={{ color: (status.auditSummary?.duplicateObservations ?? 0) > 0 ? 'var(--eco-rose)' : 'var(--eco-teal)' }}>{status.auditSummary?.duplicateObservations ?? audit?.observationCounts.duplicateObservations ?? 0}</strong></span>
              <span>Est. Remaining Obs: <strong>{status.storage.estimatedRemainingObservations?.toLocaleString() ?? '—'}</strong></span>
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

        {(campaign?.stopReason || campaign?.errorDetails || status.quotas.some((q) => q.limit !== null)) && (
          <div className="space-y-1 text-[11px]" style={{ color: 'var(--eco-muted)' }}>
            {campaign?.stopReason && <div><strong style={{ color: 'var(--eco-ink-soft)' }}>Stop reason:</strong> {campaign.stopReason}</div>}
            {campaign?.errorDetails && <div style={{ color: 'var(--eco-rose)' }}>Last error: {campaign.errorDetails}</div>}
            {status.quotas
              .filter((q) => q.limit !== null)
              .map((q) => (
                <div key={q.providerId}>Quota ({q.providerId}): {q.used} / {q.limit} used today ({q.remaining ?? 0} remaining)</div>
              ))}
          </div>
        )}

        {showHistory && (
          <div className="border-t pt-3 space-y-2" style={{ borderColor: 'var(--eco-border)' }}>
            <div className="text-xs font-semibold" style={{ color: 'var(--eco-ink)' }}>
              Campaign History ({history.length || status.recentCampaigns.length})
            </div>
            <div className="overflow-x-auto max-h-[260px]">
              <table className="eco-table w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th className="px-3 py-2">Campaign ID</th>
                    <th className="px-3 py-2">Profile</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Tasks</th>
                    <th className="px-3 py-2 text-right">Inserted</th>
                    <th className="px-3 py-2 text-right">Started</th>
                    <th className="px-3 py-2">Stop Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {(history.length > 0 ? history : status.recentCampaigns).map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-1.5 eco-num font-medium">{c.id}</td>
                      <td className="px-3 py-1.5 uppercase" style={{ color: 'var(--eco-cobalt)' }}>{c.profile}</td>
                      <td className="px-3 py-1.5 capitalize">{c.status.replace(/_/g, ' ')}</td>
                      <td className="px-3 py-1.5 text-right eco-num">{c.completedTasks}/{c.totalTasks}</td>
                      <td className="px-3 py-1.5 text-right eco-num">{c.recordsInserted.toLocaleString()}</td>
                      <td className="px-3 py-1.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>{formatEcoDate(c.startedAt)}</td>
                      <td className="px-3 py-1.5 max-w-[240px] truncate" style={{ color: 'var(--eco-muted)' }}>{c.stopReason ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Admin Internal Provider Diagnostics */}
      {adminProviders.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
            Internal Provider Diagnostics ({adminProviders.length})
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {adminProviders.map((p) => {
              const opBadge = getOperationalBadge(p.operationalState);
              return (
                <article key={p.id} className="eco-card p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{p.name}</div>
                      <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                        {p.licenseLabel}
                        {p.envVarName ? ` · Env: ${p.envVarName} (${p.credentialsConfigured ? 'configured' : 'not set'})` : ''}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <EcoStatusBadge status={p.status} />
                      {p.operationalState && (
                        <span className="rounded px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: opBadge.bg, color: opBadge.color }}>
                          {opBadge.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t eco-num" style={{ borderColor: 'var(--eco-border)' }}>
                    <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Datasets</div><div className="font-semibold">{p.datasetsCount}</div></div>
                    <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Ind. Meta</div><div className="font-semibold">{p.indicatorsCount.toLocaleString()}</div></div>
                    <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Series</div><div className="font-semibold">{p.seriesCount.toLocaleString()}</div></div>
                    <div><div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Obs</div><div className="font-semibold" style={{ color: p.observationsCount > 0 ? 'var(--eco-teal)' : 'var(--eco-ink)' }}>{p.observationsCount.toLocaleString()}</div></div>
                  </div>
                  {p.lastHealthMessage && (
                    <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                      Health ({formatEcoDate(p.lastHealthCheckAt)}{p.lastHealthLatencyMs ? `, ${p.lastHealthLatencyMs}ms` : ''}): {p.lastHealthMessage}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Admin Datasets Table */}
      {datasets.length > 0 && (
        <section className="eco-card overflow-hidden">
          <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
              Discovered Datasets ({datasets.length} shown)
            </h3>
          </div>
          <div className="overflow-x-auto max-h-[340px]">
            <table className="eco-table w-full text-left border-collapse text-xs">
              <thead className="sticky top-0">
                <tr>
                  <th className="px-4 py-2">Provider</th>
                  <th className="px-4 py-2">Dataset</th>
                  <th className="px-4 py-2 text-right">Indicators</th>
                  <th className="px-4 py-2">License</th>
                </tr>
              </thead>
              <tbody>
                {datasets.slice(0, 80).map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2 font-medium" style={{ color: 'var(--eco-cobalt)' }}>{d.providerId}</td>
                    <td className="px-4 py-2" style={{ color: 'var(--eco-ink)' }}>{d.title}</td>
                    <td className="px-4 py-2 text-right eco-num">{d.indicatorsCount.toLocaleString()}</td>
                    <td className="px-4 py-2" style={{ color: 'var(--eco-muted)' }}>{d.licenseLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Admin Recent Jobs Table */}
      {jobs.length > 0 && (
        <section className="eco-card overflow-hidden">
          <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
              Recent Synchronization Jobs
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="eco-table w-full text-left border-collapse text-xs">
              <thead>
                <tr>
                  <th className="px-4 py-2">Provider</th>
                  <th className="px-4 py-2">Job Type</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2 text-right">Discovered</th>
                  <th className="px-4 py-2 text-right">Validated</th>
                  <th className="px-4 py-2 text-right">Started</th>
                </tr>
              </thead>
              <tbody>
                {jobs.slice(0, 20).map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-2 font-medium">{j.providerId}</td>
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
    </div>
  );
}

export function EconomiaSourcesPage() {
  const [providers, setProviders] = useState<EconomiaPublicProviderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaSources();
      setProviders(res.providers);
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
      <div className="space-y-8">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Transparency &amp; Attribution
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Data Sources &amp; Attribution
          </h1>
          <p className="mt-1.5 text-sm max-w-3xl leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
            NorthMan Economia aggregates macroeconomic, labour, price, health, demographic, and sustainability statistics directly from official international and national statistical agencies. Every series preserves source attribution, license terms, and reference period metadata.
          </p>
        </div>

        {loading && <EcoLoadingPanel label="Loading official sources directory..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}

        {!loading && !error && (
          <>
            <section className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {providers.map((p) => (
                  <article key={p.id} className="eco-card p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {p.name}
                          </h2>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                            {p.licenseLabel}
                          </div>
                        </div>
                        <span
                          className="text-[11px] font-semibold shrink-0"
                          style={{ color: getPublicAvailabilityColor(p.availabilityLabel) }}
                        >
                          {p.availabilityLabel}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed" style={{ color: 'var(--eco-ink-soft)' }}>
                        {p.description}
                      </p>

                      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
                        <strong style={{ color: 'var(--eco-ink-soft)' }}>Attribution:</strong> {p.attributionText}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-[11px]" style={{ borderColor: 'var(--eco-border)' }}>
                      <div className="flex items-center gap-1.5" style={{ color: 'var(--eco-muted)' }}>
                        <ShieldCheck
                          className="h-3.5 w-3.5"
                          style={{ color: p.canPublicDisplay ? 'var(--eco-teal)' : 'var(--eco-ochre)' }}
                        />
                        <span>
                          Display: {p.canPublicDisplay ? 'Permitted' : 'Restricted'} · CSV Export:{' '}
                          {p.canExport ? 'Permitted' : 'Restricted'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-semibold" style={{ color: 'var(--eco-cobalt)' }}>
                        <a
                          href={p.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <span>Official Portal</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href={p.termsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          Terms
                        </a>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Admin-only Data Operations Centre (rendered strictly after server verification) */}
            <AdminDataOperationsCentre onDataChanged={() => void load()} />
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
