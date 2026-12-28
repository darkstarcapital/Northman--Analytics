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
} from '../../types/economia';
import { useAuth } from '../../hooks/useAuth';
import {
  cancelEconomiaCampaign,
  downloadEconomiaCampaignAudit,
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

function AdminCampaignPanel({ onDataChanged }: { onDataChanged: () => void }) {
  const { user, getIdToken } = useAuth();
  const [status, setStatus] = useState<EconomiaCampaignStatusPayload | null>(null);
  const [audit, setAudit] = useState<EconomiaIngestionAuditPayload | null>(null);
  const [history, setHistory] = useState<EconomiaCampaignRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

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
        const auditPayload = await getEconomiaCampaignAudit(
          token,
          payload.activeCampaign?.id ?? payload.latestCampaign?.id
        );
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

  const isPolling = Boolean(
    status?.lock.active ||
      status?.backgroundWorkerActive ||
      status?.activeCampaign?.status === 'running' ||
      status?.latestCampaign?.status === 'running'
  );

  useEffect(() => {
    if (!authorized || !isPolling) return;
    const timer = window.setInterval(() => {
      void fetchStatus();
    }, 4_000);
    return () => window.clearInterval(timer);
  }, [authorized, isPolling, fetchStatus]);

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
      await fetchStatus();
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
    <section className="eco-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--eco-cobalt)' }}>
            Administrator · Autonomous Data Operations Centre
          </div>
          <h2 className="text-base font-semibold mt-0.5" style={{ color: 'var(--eco-ink)' }}>
            Universal Ingestion Control &amp; Reconciliation
          </h2>
          <p className="text-xs mt-0.5 eco-num" style={{ color: 'var(--eco-muted)' }}>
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
            <span>Start Universal Ingestion</span>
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
            title="View campaign history"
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
            title="Download ingestion audit JSON"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Audit JSON</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void fetchStatus()}
            className="inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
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
      {actionNotice && (
        <div className="rounded px-3 py-2 text-xs" style={{ backgroundColor: 'var(--eco-teal-soft)', color: 'var(--eco-teal)' }}>
          {actionNotice}
        </div>
      )}

      {/* Active Target & Timestamps */}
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

      {/* Progress Bar + Task Breakdown */}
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
          <div>
            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Discovered</div>
            <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{tc.total.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Queued</div>
            <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>{tc.queued.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Running</div>
            <div className="font-semibold" style={{ color: tc.running > 0 ? 'var(--eco-cobalt)' : 'var(--eco-ink)' }}>{tc.running.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Completed</div>
            <div className="font-semibold" style={{ color: 'var(--eco-teal)' }}>{tc.completed.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Failed (Retr / Perm)</div>
            <div className="font-semibold" style={{ color: tc.failed > 0 ? 'var(--eco-rose)' : 'var(--eco-ink)' }}>
              {tc.failed.toLocaleString()} <span className="text-[10px] font-normal" style={{ color: 'var(--eco-muted)' }}>({retryableCount}/{permanentFailedCount})</span>
            </div>
          </div>
          <div>
            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Skipped</div>
            <div className="font-semibold" style={{ color: 'var(--eco-ink-soft)' }}>{tc.skipped.toLocaleString()}</div>
          </div>
        </div>
      </div>

      {/* Persisted Reconciliation & Safeguard Limits */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs eco-num pt-2 border-t" style={{ borderColor: 'var(--eco-border)' }}>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Countries (Obs / Meta)</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {status.coverage.countriesWithObservations} / {status.coverage.countriesWithMetadata}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Indicators (Pop / Meta)</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {status.coverage.indicatorsWithObservations.toLocaleString()} / {status.coverage.indicatorsCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Persisted Obs (DB)</div>
          <div className="font-semibold" style={{ color: 'var(--eco-teal)' }}>
            {status.coverage.observationsCount.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Eligible Unpopulated</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {(status.unpopulatedEligibleCount ?? 0).toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>DB + WAL / Cap</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {formatBytesMb(status.storage.totalEconomiaBytes)} / {formatBytesMb(status.storage.maxDbBytes)}
          </div>
        </div>
        <div>
          <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Free Disk / RSS</div>
          <div className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {formatBytesMb(status.storage.freeBytes)} / {formatBytesMb(status.memory.rssBytes)}
          </div>
        </div>
      </div>

      {/* Campaign Observation Counters */}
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
            <span>
              Safeguards: <strong>DB {formatBytesMb(status.storage.maxDbBytes)}</strong> · <strong>RSS {formatBytesMb(status.memory.maxRssBytes)}</strong> · <strong>Min Free {formatBytesMb(status.storage.minFreeBytes)}</strong>
            </span>
            <span>
              Duplicates: <strong style={{ color: (status.auditSummary?.duplicateObservations ?? 0) > 0 ? 'var(--eco-rose)' : 'var(--eco-teal)' }}>{status.auditSummary?.duplicateObservations ?? audit?.observationCounts.duplicateObservations ?? 0}</strong>
            </span>
            <span>
              Est. Remaining Obs: <strong style={{ color: 'var(--eco-ink)' }}>{status.storage.estimatedRemainingObservations?.toLocaleString() ?? '—'}</strong>
            </span>
            <span>
              Next 100 est.: <strong style={{ color: 'var(--eco-ink)' }}>
                {(audit?.storage.estimatedAdditionalMbForUnpopulatedTop100 ?? status.auditSummary?.estimatedAdditionalStorageMbForCatalog) !== null
                  ? `+${audit?.storage.estimatedAdditionalMbForUnpopulatedTop100 ?? status.auditSummary?.estimatedAdditionalStorageMbForCatalog} MB`
                  : '—'}
              </strong>
            </span>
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
          {campaign?.stopReason && (
            <div><strong style={{ color: 'var(--eco-ink-soft)' }}>Stop reason:</strong> {campaign.stopReason}</div>
          )}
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

      {/* Campaign History Table */}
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
                    <td className="px-3 py-1.5 eco-num font-medium" style={{ color: 'var(--eco-ink)' }}>{c.id}</td>
                    <td className="px-3 py-1.5 uppercase" style={{ color: 'var(--eco-cobalt)' }}>{c.profile}</td>
                    <td className="px-3 py-1.5 capitalize" style={{ color: 'var(--eco-ink-soft)' }}>{c.status.replace(/_/g, ' ')}</td>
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
            Honest status registry of every statistical agency integrated or planned inside NorthMan Economia, separating API health, metadata discovery, and actual persisted observation coverage.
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
                  { label: 'API Health Verified', value: totals.providersLive },
                  { label: 'Metadata Indicators', value: totals.indicatorsCount.toLocaleString() },
                  { label: 'Populated Indicators', value: totals.indicatorsWithObservationsCount.toLocaleString() },
                  { label: 'Time Series', value: totals.seriesCount.toLocaleString() },
                  { label: 'Observations Stored', value: totals.observationsCount.toLocaleString() },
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
                {providers.map((p) => {
                  const opBadge = getOperationalBadge(p.operationalState);
                  return (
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
                          <div className="flex flex-col items-end gap-1">
                            <EcoStatusBadge status={p.status} />
                            {p.operationalState && (
                              <span
                                className="rounded px-2 py-0.5 text-[10px] font-semibold"
                                style={{ backgroundColor: opBadge.bg, color: opBadge.color }}
                              >
                                {opBadge.label}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-xs leading-relaxed" style={{ color: 'var(--eco-ink-soft)' }}>
                          {p.description}
                        </p>

                        {/* Separated Capability Flags */}
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                          <span>
                            Health: <strong style={{ color: p.apiHealthVerified ? 'var(--eco-teal)' : 'var(--eco-ink-soft)' }}>{p.apiHealthVerified ? 'Verified' : 'Unverified'}</strong>
                          </span>
                          <span>
                            Discovery: <strong style={{ color: p.catalogueDiscoveryAvailable ? 'var(--eco-teal)' : 'var(--eco-ink-soft)' }}>{p.catalogueDiscoveryAvailable ? 'Available' : 'No'}</strong>
                          </span>
                          <span>
                            Obs Retrieval: <strong style={{ color: p.observationRetrievalSupported ? 'var(--eco-teal)' : 'var(--eco-ochre)' }}>{p.observationRetrievalSupported ? 'Supported' : p.metadataOnly ? 'Metadata Only' : 'Unavailable'}</strong>
                          </span>
                          <span>
                            Obs Ingested: <strong style={{ color: p.observationIngestionSuccessful ? 'var(--eco-teal)' : 'var(--eco-ink-soft)' }}>{p.observationIngestionSuccessful ? 'Yes' : 'None Yet'}</strong>
                          </span>
                        </div>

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
                            <div className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>Obs Stored</div>
                            <div className="font-semibold" style={{ color: p.observationsCount > 0 ? 'var(--eco-teal)' : 'var(--eco-ink)' }}>{p.observationsCount.toLocaleString()}</div>
                          </div>
                        </div>

                        {/* Honest operational status note */}
                        {p.statusReason && (
                          <div className="text-[11px] rounded px-2.5 py-1.5" style={{ backgroundColor: 'var(--eco-surface-alt)', color: 'var(--eco-ink-soft)' }}>
                            {p.statusReason}
                          </div>
                        )}

                        {/* Health note */}
                        {p.lastHealthMessage && (
                          <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                            Last health check ({formatEcoDate(p.lastHealthCheckAt)}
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
                  );
                })}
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

            {/* Recent Metadata Synchronization Jobs */}
            {jobs.length > 0 && (
              <section className="eco-card overflow-hidden">
                <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Recent Synchronization Jobs
                  </h2>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                    Shows metadata discovery &amp; priority sync job records. Actual persisted time-series observation totals are reconciled in the header summary above.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="eco-table w-full text-left border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="px-4 py-2.5">Provider</th>
                        <th className="px-4 py-2.5">Job Type</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Meta Discovered</th>
                        <th className="px-4 py-2.5 text-right">Meta Validated</th>
                        <th className="px-4 py-2.5 text-right">Started</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobs.slice(0, 15).map((j) => (
                        <tr key={j.id}>
                          <td className="px-4 py-2 font-medium" style={{ color: 'var(--eco-ink)' }}>{j.providerId}</td>
                          <td className="px-4 py-2" style={{ color: 'var(--eco-ink-soft)' }}>
                            {j.taskType === 'catalogue_discovery'
                              ? 'Metadata Discovery'
                              : j.taskType === 'observation_ingestion'
                                ? 'Observation Sync'
                                : j.taskType.replace(/_/g, ' ')}
                          </td>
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
