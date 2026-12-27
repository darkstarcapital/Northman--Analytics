import crypto from 'node:crypto';
import type {
  EconomiaCampaignPhase,
  EconomiaCampaignPlanSummary,
  EconomiaCampaignProfile,
  EconomiaCampaignProviderSummary,
  EconomiaCampaignRecord,
  EconomiaCampaignStatus,
  EconomiaCampaignStatusPayload,
  EconomiaCampaignStorageSnapshot,
  EconomiaCampaignTaskRecord,
  EconomiaIngestionAuditPayload,
} from '../../../src/types/economia.ts';
import {
  buildCampaignTasks,
  buildUniversalCampaignTasks,
  getEligibleUniversalObservationProviders,
  scoreUniversalIndicatorCandidate,
  UNAVAILABLE_PROVIDERS,
} from './economiaCampaignRegistry.ts';
import {
  checkSingleProviderHealth,
  ensureEconomiaInitialized,
  ensureIndicatorMetadataExists,
  getProviderQuotaSnapshots,
  runProviderDiscovery,
} from './economiaService.ts';
import {
  acquireCampaignLock,
  createCampaignRecord,
  getActiveCampaignLock,
  getCampaignById,
  getCampaignCoverageSnapshot,
  getCampaignTasks,
  getCatalogIndicatorsForUniversalPlanning,
  getEconomiaIngestionAudit,
  getEconomiaStorageStats,
  getLatestCampaign,
  getLatestResumableCampaign,
  getPopulatedIndicatorIdsSet,
  listCampaigns,
  releaseCampaignLock,
  renewCampaignLock,
  runSafePassiveWalCheckpoint,
  updateCampaignRecord,
  updateCampaignTask,
  upsertObservationBatches,
  insertCampaignTasks,
  markProviderIngested,
  upsertDevelopment,
  type CatalogIndicatorCandidate,
  type EconomiaStorageStats,
} from './economiaStore.ts';
import { EconomiaHttpError } from './httpClient.ts';
import { getProviderAdapter } from './providers/registry.ts';
import {
  emptyRejectionBreakdown,
  type DiscoveredIndicator,
  type DiscoveredObservationBatch,
  type ObservationRejectionBreakdown,
  type ProviderHealthResult,
} from './providers/types.ts';

const DEFAULT_MAX_RSS_BYTES = 360 * 1024 * 1024; // 360 MB conservative RSS ceiling
const WAL_CHECKPOINT_THRESHOLD_BYTES = 16 * 1024 * 1024; // 16 MB
const PROVIDER_CONSECUTIVE_FAILURE_LIMIT = 3;
const FALLBACK_BYTES_PER_OBS = 420; // conservative SQLite + index byte estimate per row

function resolveMaxRssBytes(overrideMb?: number): number {
  if (overrideMb && Number.isFinite(overrideMb) && overrideMb > 0) {
    return Math.round(overrideMb * 1024 * 1024);
  }
  const envVal = Number(process.env.ECONOMIA_MAX_RSS_MB ?? '');
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.round(envVal * 1024 * 1024);
  }
  return DEFAULT_MAX_RSS_BYTES;
}

export interface CampaignRunOptions {
  profile?: EconomiaCampaignProfile;
  campaignId?: string;
  providerFilter?: string[];
  entityFilter?: string[];
  startYear?: number;
  endYear?: number;
  maxTasks?: number;
  maxSeconds?: number;
  maxDbMb?: number;
  minFreeMb?: number;
  maxRssMb?: number;
  maxCatalog?: number;
  unpopulatedOnly?: boolean;
  includeDiscovery?: boolean;
  dryRun?: boolean;
  ownerId?: string;
  shouldStop?: () => boolean;
  onProgress?: (event: {
    campaignId: string;
    task: EconomiaCampaignTaskRecord;
    seq: number;
    total: number;
    message: string;
  }) => void;
  // Injectable hooks for deterministic unit testing
  _healthOverride?: (providerId: string) => Promise<ProviderHealthResult>;
  _discoveryOverride?: (providerId: string) => Promise<{ discovered: number; validated: number }>;
  _metaOverride?: (providerId: string, code: string) => Promise<DiscoveredIndicator | null>;
  _fetchOverride?: (params: {
    providerId: string;
    sourceIndicatorId: string;
    entityIds?: string[];
    startYear?: number;
    endYear?: number;
  }) => Promise<DiscoveredObservationBatch[]>;
  _storageOverride?: () => EconomiaStorageStats;
  _rssBytesOverride?: () => number;
  _catalogOverride?: () => CatalogIndicatorCandidate[];
}

export interface CampaignRunResult {
  campaign: EconomiaCampaignRecord;
  status: EconomiaCampaignStatus;
  resumed: boolean;
  tasksAttempted: number;
  tasksCompleted: number;
  tasksFailed: number;
  tasksSkipped: number;
  stoppedEarly: boolean;
  stopReason: string | null;
  lockBlocked: boolean;
}

function buildStorageSnapshot(
  raw: EconomiaStorageStats,
  observationsCount: number
): EconomiaCampaignStorageSnapshot {
  const estimatedBytesPerObservation =
    observationsCount > 0 && raw.dbBytes > 0
      ? Math.max(220, Math.min(2048, Math.round(raw.dbBytes / observationsCount)))
      : FALLBACK_BYTES_PER_OBS;

  const remainingByCap = Math.max(0, raw.maxDbBytes - raw.totalEconomiaBytes);
  const remainingByDisk =
    raw.freeBytes !== null ? Math.max(0, raw.freeBytes - raw.minFreeBytes) : remainingByCap;
  const usableRemainingBytes = Math.min(remainingByCap, remainingByDisk);
  const estimatedRemainingObservations = Math.floor(
    usableRemainingBytes / estimatedBytesPerObservation
  );

  return {
    ...raw,
    estimatedBytesPerObservation,
    estimatedRemainingObservations,
  };
}

function summarizeProviderTasks(
  tasks: EconomiaCampaignTaskRecord[]
): EconomiaCampaignProviderSummary[] {
  const map = new Map<string, EconomiaCampaignProviderSummary>();

  for (const t of tasks) {
    let entry = map.get(t.providerId);
    if (!entry) {
      entry = {
        providerId: t.providerId,
        status: 'queued',
        totalTasks: 0,
        completedTasks: 0,
        failedTasks: 0,
        skippedTasks: 0,
        recordsReceived: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsRejected: 0,
        missingOrNull: 0,
      };
      map.set(t.providerId, entry);
    }
    entry.totalTasks += 1;
    if (t.status === 'completed' || t.status === 'partial') entry.completedTasks += 1;
    else if (t.status === 'failed') entry.failedTasks += 1;
    else if (t.status === 'skipped') entry.skippedTasks += 1;
    entry.recordsReceived += t.recordsReceived;
    entry.recordsInserted += t.recordsInserted;
    entry.recordsUpdated += t.recordsUpdated;
    entry.recordsRejected += t.recordsRejected;
    entry.missingOrNull += t.missingOrNull;
  }

  for (const entry of map.values()) {
    const done = entry.completedTasks + entry.failedTasks + entry.skippedTasks;
    const hasRunning = tasks.some(
      (t) => t.providerId === entry.providerId && t.status === 'running'
    );
    if (hasRunning) entry.status = 'in_progress';
    else if (done === 0) entry.status = 'queued';
    else if (done < entry.totalTasks) entry.status = 'in_progress';
    else if (entry.failedTasks === 0 && entry.skippedTasks === entry.totalTasks) {
      entry.status = 'skipped';
    } else if (entry.failedTasks === 0) entry.status = 'completed';
    else if (entry.completedTasks > 0) entry.status = 'partial';
    else entry.status = 'failed';
  }

  return Array.from(map.values()).sort((a, b) => a.providerId.localeCompare(b.providerId));
}

function normalizeIndicatorCode(code: string | null): string | null {
  if (!code || code === '__all__') return null;
  return code;
}

function breakdownRejectionReason(b: ObservationRejectionBreakdown): string {
  const parts: string[] = [];
  if (b.missingIndicatorMapping > 0) parts.push(`missingIndicatorMapping=${b.missingIndicatorMapping}`);
  if (b.invalidCountryMapping > 0) parts.push(`invalidCountryMapping=${b.invalidCountryMapping}`);
  if (b.invalidPeriod > 0) parts.push(`invalidPeriod=${b.invalidPeriod}`);
  if (b.invalidUnit > 0) parts.push(`invalidUnit=${b.invalidUnit}`);
  if (b.constraintFailure > 0) parts.push(`constraintFailure=${b.constraintFailure}`);
  if (b.otherValidationFailure > 0) parts.push(`otherValidationFailure=${b.otherValidationFailure}`);
  return parts.join(', ') || 'validation failure';
}

function normalizeCampaignProfile(raw?: string): EconomiaCampaignProfile {
  if (raw === 'extended') return 'extended';
  if (raw === 'universal') return 'universal';
  return 'core';
}

function mergeRejectionBreakdown(
  target: ObservationRejectionBreakdown,
  add: Partial<ObservationRejectionBreakdown>
): void {
  target.recordsReceived += Number(add.recordsReceived ?? 0);
  target.missingOrNull += Number(add.missingOrNull ?? 0);
  target.missingIndicatorMapping += Number(add.missingIndicatorMapping ?? 0);
  target.invalidCountryMapping += Number(add.invalidCountryMapping ?? 0);
  target.invalidPeriod += Number(add.invalidPeriod ?? 0);
  target.invalidUnit += Number(add.invalidUnit ?? 0);
  target.constraintFailure += Number(add.constraintFailure ?? 0);
  target.otherValidationFailure += Number(add.otherValidationFailure ?? 0);
}

function readExistingRejectionBreakdown(campaignId: string): ObservationRejectionBreakdown {
  const base = emptyRejectionBreakdown();
  try {
    const audit = getEconomiaIngestionAudit(campaignId);
    base.invalidCountryMapping = audit.rejectionsByCategory.invalidCountryMapping;
    base.missingIndicatorMapping = audit.rejectionsByCategory.missingIndicatorMapping;
    base.invalidPeriod = audit.rejectionsByCategory.invalidPeriod;
    base.invalidUnit = audit.rejectionsByCategory.invalidUnit;
    base.constraintFailure = audit.rejectionsByCategory.constraintFailure;
    base.otherValidationFailure = audit.rejectionsByCategory.otherValidationFailure;
  } catch {
    // fallback to empty breakdown if no campaign row exists yet
  }
  return base;
}

function rejectionBreakdownToJson(b: ObservationRejectionBreakdown): string {
  return JSON.stringify({
    invalidCountryMapping: b.invalidCountryMapping,
    missingIndicatorMapping: b.missingIndicatorMapping,
    invalidPeriod: b.invalidPeriod,
    invalidUnit: b.invalidUnit,
    constraintFailure: b.constraintFailure,
    otherValidationFailure: b.otherValidationFailure,
  });
}

export function planCampaign(
  profile: EconomiaCampaignProfile = 'core',
  options: {
    providerFilter?: string[];
    entityFilter?: string[];
    startYear?: number;
    endYear?: number;
    maxDbMb?: number;
    minFreeMb?: number;
    maxCatalog?: number;
    unpopulatedOnly?: boolean;
    includeDiscovery?: boolean;
    _storageOverride?: () => EconomiaStorageStats;
    _catalogOverride?: () => CatalogIndicatorCandidate[];
  } = {}
): EconomiaCampaignPlanSummary {
  ensureEconomiaInitialized();
  const safeProfile = normalizeCampaignProfile(profile);
  const populatedIds = getPopulatedIndicatorIdsSet();

  const tasks =
    safeProfile === 'universal'
      ? buildUniversalCampaignTasks(
          options._catalogOverride
            ? options._catalogOverride()
            : getCatalogIndicatorsForUniversalPlanning({
                providerIds: getEligibleUniversalObservationProviders(options.providerFilter),
                limit: Math.max(options.maxCatalog ?? 250, 1500),
                unpopulatedOnly: options.unpopulatedOnly,
              }),
          {
            providerFilter: options.providerFilter,
            entityFilter: options.entityFilter,
            startYear: options.startYear,
            endYear: options.endYear,
            populatedIds,
            includeDiscovery: options.includeDiscovery,
            maxCatalog: options.maxCatalog,
            unpopulatedOnly: options.unpopulatedOnly,
          }
        )
      : buildCampaignTasks(safeProfile, {
          providerFilter: options.providerFilter,
          entityFilter: options.entityFilter,
          startYear: options.startYear,
          endYear: options.endYear,
          populatedIds,
          includeDiscovery: options.includeDiscovery,
        });

  const byTaskType: Record<string, number> = { health: 0, discovery: 0, observations: 0 };
  const provMap = new Map<
    string,
    { tasks: number; observationTasks: number; alreadyPopulated: number; eligible: boolean; skipReason: string | null }
  >();
  const catMap = new Map<string, number>();

  for (const t of tasks) {
    byTaskType[t.taskType] = (byTaskType[t.taskType] ?? 0) + 1;
    let p = provMap.get(t.providerId);
    if (!p) {
      const adapter = getProviderAdapter(t.providerId);
      const canObs = Boolean(adapter?.meta.capabilities.observationFetch);
      p = {
        tasks: 0,
        observationTasks: 0,
        alreadyPopulated: 0,
        eligible: Boolean(adapter),
        skipReason:
          t.providerId === 'oecd'
            ? 'Metadata/dataflow discovery only (observation 403 exact DSD key limit)'
            : !canObs
              ? 'Observation ingestion not enabled'
              : null,
      };
      provMap.set(t.providerId, p);
    }
    p.tasks += 1;
    if (t.taskType === 'observations') {
      p.observationTasks += 1;
      if (t.indicatorCode && populatedIds.has(`${t.providerId}:${t.indicatorCode}`)) {
        p.alreadyPopulated += 1;
      }
      const cat = t.categoryId ?? 'uncategorized';
      catMap.set(cat, (catMap.get(cat) ?? 0) + 1);
    }
  }

  const maxDbBytes = options.maxDbMb ? Math.round(options.maxDbMb * 1024 * 1024) : undefined;
  const minFreeBytes = options.minFreeMb ? Math.round(options.minFreeMb * 1024 * 1024) : undefined;
  const rawStorage = options._storageOverride
    ? options._storageOverride()
    : getEconomiaStorageStats({ maxDbBytes, minFreeBytes });
  const coverage = getCampaignCoverageSnapshot();

  return {
    profile: safeProfile,
    totalTasks: tasks.length,
    byTaskType,
    byProvider: Array.from(provMap.entries())
      .map(([providerId, info]) => ({ providerId, ...info }))
      .sort((a, b) => a.providerId.localeCompare(b.providerId)),
    byCategory: Array.from(catMap.entries())
      .map(([categoryId, count]) => ({ categoryId, tasks: count }))
      .sort((a, b) => b.tasks - a.tasks),
    unavailableProviders: UNAVAILABLE_PROVIDERS.map((u) => ({
      providerId: u.providerId,
      reason: u.reason,
    })),
    storage: buildStorageSnapshot(rawStorage, coverage.observationsCount),
  };
}

export async function runCampaignExecution(
  campaign: EconomiaCampaignRecord,
  options: CampaignRunOptions,
  resumed: boolean
): Promise<CampaignRunResult> {
  const ownerId = options.ownerId ?? `runner_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const lockAttempt = acquireCampaignLock(ownerId, campaign.id);
  if (!lockAttempt.acquired) {
    return {
      campaign,
      status: campaign.status,
      resumed,
      tasksAttempted: 0,
      tasksCompleted: 0,
      tasksFailed: 0,
      tasksSkipped: 0,
      stoppedEarly: true,
      stopReason: `Another campaign ('${lockAttempt.holder?.campaignId}') holds the active lock until ${lockAttempt.holder?.expiresAt}.`,
      lockBlocked: true,
    };
  }

  let signalStop = false;
  const onSig = () => {
    signalStop = true;
  };
  const attachedSignals = !options.shouldStop;
  if (attachedSignals) {
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
  }

  const maxDbBytes = options.maxDbMb ? Math.round(options.maxDbMb * 1024 * 1024) : undefined;
  const minFreeBytes = options.minFreeMb ? Math.round(options.minFreeMb * 1024 * 1024) : undefined;
  const maxRssBytes = resolveMaxRssBytes(options.maxRssMb);
  const startedMs = Date.now();

  const readStorage = () =>
    options._storageOverride
      ? options._storageOverride()
      : getEconomiaStorageStats({ maxDbBytes, minFreeBytes });

  const providerFailures = new Map<string, number>();
  const unhealthyProviders = new Set<string>();

  let tasksAttempted = 0;
  let tasksCompleted = 0;
  let tasksFailed = 0;
  let tasksSkipped = 0;
  let stoppedEarly = false;
  let stoppedByStorage = false;
  let stoppedByMemory = false;
  let stopReason: string | null = null;
  let lastSuccessAt = campaign.lastSuccessAt;
  let lastError: string | null = campaign.errorDetails;
  let currentPhase: EconomiaCampaignPhase = campaign.phase ?? 'provider_verification';
  let expansionAttempted = false;

  let totalReceived = campaign.recordsReceived;
  let totalInserted = campaign.recordsInserted;
  let totalUpdated = campaign.recordsUpdated;
  let totalRejected = campaign.recordsRejected;
  let totalMissingOrNull = campaign.missingOrNull;
  let totalBytesAdded = campaign.bytesAdded;
  const cumulativeRejections = readExistingRejectionBreakdown(campaign.id);

  const setPhase = (nextPhase: EconomiaCampaignPhase) => {
    if (currentPhase !== nextPhase) {
      currentPhase = nextPhase;
      updateCampaignRecord(campaign.id, { phase: nextPhase });
    }
  };

  try {
    updateCampaignRecord(campaign.id, {
      status: 'running',
      phase: currentPhase,
      stopReason: null,
      completedAt: null,
    });

    const tasks = getCampaignTasks(campaign.id);

    // Reset any task left stuck in 'running' by an abrupt crash back to 'queued'
    for (const t of tasks) {
      if (t.status === 'running') {
        updateCampaignTask(t.id, { status: 'queued' });
        t.status = 'queued';
      }
    }

    const recalcCounts = () => {
      const fresh = getCampaignTasks(campaign.id);
      let c = 0;
      let f = 0;
      let s = 0;
      for (const ft of fresh) {
        if (ft.status === 'completed' || ft.status === 'partial') c += 1;
        else if (ft.status === 'failed') f += 1;
        else if (ft.status === 'skipped') s += 1;
      }
      return { completedTasks: c, failedTasks: f, skippedTasks: s };
    };

    for (let taskIdx = 0; taskIdx < tasks.length; taskIdx += 1) {
      const task = tasks[taskIdx];
      if (task.status === 'completed' || task.status === 'partial' || task.status === 'skipped') {
        continue;
      }
      if (task.status === 'cancelled') {
        stoppedEarly = true;
        stopReason = 'Campaign was cancelled by operator.';
        break;
      }

      // Check DB status for external pause/cancel command
      const liveCampaign = getCampaignById(campaign.id);
      if (liveCampaign?.status === 'paused') {
        stoppedEarly = true;
        stopReason = 'Campaign paused by operator.';
        break;
      }
      if (liveCampaign?.status === 'cancelled') {
        stoppedEarly = true;
        stopReason = 'Campaign cancelled by operator.';
        break;
      }

      if (signalStop || options.shouldStop?.()) {
        stoppedEarly = true;
        stopReason = 'Interrupted gracefully by operator signal.';
        break;
      }

      if (options.maxTasks && options.maxTasks > 0 && tasksAttempted >= options.maxTasks) {
        stoppedEarly = true;
        stopReason = `Reached bounded task limit (--max-tasks=${options.maxTasks}).`;
        break;
      }

      if (options.maxSeconds && options.maxSeconds > 0 && Date.now() - startedMs >= options.maxSeconds * 1000) {
        stoppedEarly = true;
        stopReason = `Reached bounded duration limit (--max-seconds=${options.maxSeconds}).`;
        break;
      }

      const rss = options._rssBytesOverride
        ? options._rssBytesOverride()
        : process.memoryUsage().rss;
      if (rss > maxRssBytes) {
        stoppedEarly = true;
        stoppedByMemory = true;
        stopReason = `Memory safeguard triggered: RSS ${(rss / (1024 * 1024)).toFixed(1)} MB exceeded limit ${(maxRssBytes / (1024 * 1024)).toFixed(1)} MB.`;
        break;
      }

      const stBefore = readStorage();
      if (!stBefore.canIngest) {
        stoppedEarly = true;
        stoppedByStorage = true;
        const capMb = (stBefore.maxDbBytes / (1024 * 1024)).toFixed(1);
        const curMb = (stBefore.totalEconomiaBytes / (1024 * 1024)).toFixed(1);
        const freeMb =
          stBefore.freeBytes !== null ? (stBefore.freeBytes / (1024 * 1024)).toFixed(1) : 'unknown';
        stopReason = `${stBefore.reason ?? 'Storage safeguard triggered.'} (DB+WAL=${curMb} MB / cap=${capMb} MB, free=${freeMb} MB)`;
        break;
      }

      if (stBefore.walBytes >= WAL_CHECKPOINT_THRESHOLD_BYTES) {
        runSafePassiveWalCheckpoint();
      }

      // Dynamic phase transitions across A-G
      if (task.taskType === 'health') {
        setPhase('provider_verification');
      } else if (task.taskType === 'discovery') {
        setPhase('catalogue_discovery');
      } else if (task.taskType === 'observations') {
        if (campaign.profile === 'universal' && !expansionAttempted) {
          expansionAttempted = true;
          setPhase('coverage_assessment');
          const populatedIds = getPopulatedIndicatorIdsSet();
          setPhase('priority_planning');

          const existingObsKeys = new Set(
            tasks
              .filter((t) => t.taskType === 'observations' && t.indicatorCode)
              .map((t) => `${t.providerId}:${t.indicatorCode}`)
          );
          const optMaxCatalog =
            typeof options.maxCatalog === 'number'
              ? options.maxCatalog
              : typeof campaign.options.maxCatalog === 'number'
                ? Number(campaign.options.maxCatalog)
                : 250;
          const remainingRoom = Math.max(0, optMaxCatalog - existingObsKeys.size);
          if (remainingRoom > 0) {
            const eligibleProviders = getEligibleUniversalObservationProviders(
              options.providerFilter ??
                (Array.isArray(campaign.options.providerFilter)
                  ? (campaign.options.providerFilter as string[])
                  : undefined)
            );
            const discoveredCandidates = options._catalogOverride
              ? options._catalogOverride()
              : getCatalogIndicatorsForUniversalPlanning({
                  providerIds: eligibleProviders,
                  limit: Math.max(optMaxCatalog, 1500),
                  unpopulatedOnly: Boolean(options.unpopulatedOnly ?? campaign.options.unpopulatedOnly),
                });
            const eligibleSet = new Set(eligibleProviders);
            const additions = discoveredCandidates
              .filter((c) => {
                if (!eligibleSet.has(c.providerId)) return false;
                if (unhealthyProviders.has(c.providerId)) return false;
                const key = `${c.providerId}:${c.sourceIndicatorId}`;
                if (existingObsKeys.has(key)) return false;
                const isPop = c.isPopulated || populatedIds.has(key);
                if ((options.unpopulatedOnly ?? campaign.options.unpopulatedOnly) && isPop) {
                  return false;
                }
                return true;
              })
              .map((c) => {
                const s = scoreUniversalIndicatorCandidate({
                  ...c,
                  isPopulated: c.isPopulated || populatedIds.has(`${c.providerId}:${c.sourceIndicatorId}`),
                });
                return { c, s };
              })
              .sort((a, b) => b.s.score - a.s.score)
              .slice(0, remainingRoom);

            if (additions.length > 0) {
              let nextSeq = tasks.reduce((max, t) => Math.max(max, t.seq), 0) + 1;
              const newSpecs = additions.map(({ c, s }) => ({
                seq: nextSeq++,
                priorityScore: s.score,
                providerId: c.providerId,
                taskType: 'observations' as const,
                categoryId: c.categoryId || 'additional-statistics',
                indicatorCode: c.sourceIndicatorId,
                entityFilter:
                  options.entityFilter && options.entityFilter.length > 0
                    ? [...options.entityFilter]
                    : null,
                startYear: options.startYear ?? (c.providerId === 'eurostat' ? 2015 : 2000),
                endYear: options.endYear ?? null,
                maxAttempts: 2,
              }));
              insertCampaignTasks(campaign.id, newSpecs);
              const refreshed = getCampaignTasks(campaign.id);
              const refreshedBySeq = new Map(refreshed.map((rt) => [rt.seq, rt]));
              for (const spec of newSpecs) {
                const inserted = refreshedBySeq.get(spec.seq);
                if (inserted) tasks.push(inserted);
              }
              updateCampaignRecord(campaign.id, { totalTasks: tasks.length });
            }
          }
        }
        setPhase('observation_ingestion');
      }

      renewCampaignLock(ownerId);

      // Isolate repeated provider failures without aborting the entire global campaign
      if (
        task.taskType !== 'health' &&
        (unhealthyProviders.has(task.providerId) ||
          (providerFailures.get(task.providerId) ?? 0) >= PROVIDER_CONSECUTIVE_FAILURE_LIMIT)
      ) {
        updateCampaignTask(task.id, {
          status: 'skipped',
          completedAt: new Date().toISOString(),
          errorDetails: unhealthyProviders.has(task.providerId)
            ? `Skipped because provider '${task.providerId}' failed health check.`
            : `Skipped after ${PROVIDER_CONSECUTIVE_FAILURE_LIMIT} consecutive provider failures.`,
        });
        tasksSkipped += 1;
        const counts = recalcCounts();
        updateCampaignRecord(campaign.id, { ...counts });
        continue;
      }

      const indicatorCode = normalizeIndicatorCode(task.indicatorCode);
      const periodLabel = task.startYear
        ? `${task.startYear}–${task.endYear ?? 'latest'}`
        : null;

      updateCampaignTask(task.id, {
        status: 'running',
        attempts: task.attempts + 1,
        startedAt: new Date().toISOString(),
        errorDetails: null,
      });
      updateCampaignRecord(campaign.id, {
        currentProviderId: task.providerId,
        currentCategoryId: task.categoryId,
        currentIndicatorCode: indicatorCode,
        currentCountry: task.entityFilter?.length ? task.entityFilter.join(',') : 'all',
        currentPeriod: periodLabel,
      });

      tasksAttempted += 1;

      try {
        if (task.taskType === 'health') {
          const res = options._healthOverride
            ? await options._healthOverride(task.providerId)
            : await checkSingleProviderHealth(task.providerId);
          const ok = Boolean(res && res.ok);
          if (!ok) {
            unhealthyProviders.add(task.providerId);
            const msg = res?.message ?? `Provider '${task.providerId}' unavailable`;
            lastError = msg;
            updateCampaignTask(task.id, {
              status: 'failed',
              completedAt: new Date().toISOString(),
              errorDetails: msg,
            });
            tasksFailed += 1;
          } else {
            lastSuccessAt = new Date().toISOString();
            updateCampaignTask(task.id, {
              status: 'completed',
              completedAt: lastSuccessAt,
            });
            tasksCompleted += 1;
          }
          options.onProgress?.({
            campaignId: campaign.id,
            task: { ...task, status: ok ? 'completed' : 'failed' },
            seq: task.seq,
            total: tasks.length,
            message: ok
              ? `health ${task.providerId}: ok`
              : `health ${task.providerId}: unavailable (${res?.message ?? 'failed'})`,
          });
        } else if (task.taskType === 'discovery') {
          const res = options._discoveryOverride
            ? await options._discoveryOverride(task.providerId)
            : await runProviderDiscovery(task.providerId, {
                maxPages: task.providerId === 'world_bank' ? 20 : 10,
                pageSize: 1000,
                resume: true,
                maxDbMb: options.maxDbMb,
                minFreeMb: options.minFreeMb,
                shouldStop: () => signalStop || Boolean(options.shouldStop?.()),
              });
          const stAfter = readStorage();
          const bytesDelta = Math.max(0, stAfter.totalEconomiaBytes - stBefore.totalEconomiaBytes);
          totalReceived += res.discovered;
          totalInserted += res.validated;
          totalBytesAdded += bytesDelta;
          lastSuccessAt = new Date().toISOString();
          providerFailures.set(task.providerId, 0);

          updateCampaignTask(task.id, {
            status: 'completed',
            completedAt: lastSuccessAt,
            recordsReceived: res.discovered,
            recordsInserted: res.validated,
            bytesAdded: bytesDelta,
          });
          tasksCompleted += 1;
          options.onProgress?.({
            campaignId: campaign.id,
            task: { ...task, status: 'completed' },
            seq: task.seq,
            total: tasks.length,
            message: `discovery ${task.providerId}: ${res.validated.toLocaleString()} metadata records`,
          });
        } else if (task.taskType === 'observations' && indicatorCode) {
          const adapter = getProviderAdapter(task.providerId);
          if (!options._fetchOverride && (!adapter || !adapter.fetchObservations)) {
            updateCampaignTask(task.id, {
              status: 'skipped',
              completedAt: new Date().toISOString(),
              errorDetails: `Provider '${task.providerId}' does not support observation ingestion.`,
            });
            tasksSkipped += 1;
          } else {
            await ensureIndicatorMetadataExists(
              task.providerId,
              indicatorCode,
              options._metaOverride
                ? (code) => options._metaOverride!(task.providerId, code)
                : undefined
            );

            const batches = options._fetchOverride
              ? await options._fetchOverride({
                  providerId: task.providerId,
                  sourceIndicatorId: indicatorCode,
                  entityIds: task.entityFilter ?? undefined,
                  startYear: task.startYear ?? undefined,
                  endYear: task.endYear ?? undefined,
                })
              : await adapter!.fetchObservations!({
                  sourceIndicatorId: indicatorCode,
                  entityIds: task.entityFilter ?? undefined,
                  startYear: task.startYear ?? (task.providerId === 'eurostat' ? 2015 : 2000),
                  endYear: task.endYear ?? undefined,
                });

            const stats = upsertObservationBatches(batches);
            const stAfter = readStorage();
            const bytesDelta = Math.max(0, stAfter.totalEconomiaBytes - stBefore.totalEconomiaBytes);

            totalReceived += stats.breakdown.recordsReceived;
            totalInserted += stats.inserted;
            totalUpdated += stats.updated;
            totalRejected += stats.rejected;
            totalMissingOrNull += stats.breakdown.missingOrNull;
            totalBytesAdded += bytesDelta;
            mergeRejectionBreakdown(cumulativeRejections, stats.breakdown);

            const completeRejection = stats.observationsUpserted === 0 && stats.rejected > 0;
            if (completeRejection) {
              const reason = `All ${stats.rejected} observations rejected (${breakdownRejectionReason(stats.breakdown)})`;
              lastError = reason;
              providerFailures.set(
                task.providerId,
                (providerFailures.get(task.providerId) ?? 0) + 1
              );
              updateCampaignTask(task.id, {
                status: 'failed',
                completedAt: new Date().toISOString(),
                recordsReceived: stats.breakdown.recordsReceived,
                recordsInserted: stats.inserted,
                recordsUpdated: stats.updated,
                recordsRejected: stats.rejected,
                missingOrNull: stats.breakdown.missingOrNull,
                bytesAdded: bytesDelta,
                errorDetails: reason,
              });
              tasksFailed += 1;
              options.onProgress?.({
                campaignId: campaign.id,
                task: { ...task, status: 'failed' },
                seq: task.seq,
                total: tasks.length,
                message: `obs ${task.providerId}:${indicatorCode} FAILED — ${reason}`,
              });
            } else {
              providerFailures.set(task.providerId, 0);
              lastSuccessAt = new Date().toISOString();
              if (stats.observationsUpserted > 0) {
                markProviderIngested(task.providerId);
              }
              updateCampaignTask(task.id, {
                status: 'completed',
                completedAt: lastSuccessAt,
                recordsReceived: stats.breakdown.recordsReceived,
                recordsInserted: stats.inserted,
                recordsUpdated: stats.updated,
                recordsRejected: stats.rejected,
                missingOrNull: stats.breakdown.missingOrNull,
                bytesAdded: bytesDelta,
              });
              tasksCompleted += 1;
              options.onProgress?.({
                campaignId: campaign.id,
                task: { ...task, status: 'completed' },
                seq: task.seq,
                total: tasks.length,
                message: `obs ${task.providerId}:${indicatorCode} +${stats.inserted} new / ${stats.updated} upd / ${stats.breakdown.missingOrNull} null / ${stats.rejected} rej`,
              });
            }
          }
        }
      } catch (err) {
        const msg = (err as Error).message;
        lastError = msg;
        const isHttp = err instanceof EconomiaHttpError;
        const is429 = isHttp && err.status === 429;
        const isAuthBlock = isHttp && (err.status === 401 || err.status === 403);
        const isPermanentIndicatorErr =
          isHttp && err.isPermanent && (err.status === 400 || err.status === 404);

        if (is429 || isAuthBlock) {
          providerFailures.set(
            task.providerId,
            PROVIDER_CONSECUTIVE_FAILURE_LIMIT
          );
          if (isAuthBlock) {
            unhealthyProviders.add(task.providerId);
          }
        } else if (!isPermanentIndicatorErr) {
          // Permanent single-indicator 400/404 errors fail ONLY this task without killing healthy indicators on the provider
          providerFailures.set(
            task.providerId,
            (providerFailures.get(task.providerId) ?? 0) + 1
          );
        }

        const label = is429
          ? `HTTP 429 rate-limited: ${msg}`
          : isAuthBlock
            ? `HTTP ${err.status} permanent auth/access error (provider isolated): ${msg}`
            : isPermanentIndicatorErr
              ? `HTTP ${err.status} permanent request error (not retried): ${msg}`
              : msg;

        updateCampaignTask(task.id, {
          status: 'failed',
          attempts: isPermanentIndicatorErr || isAuthBlock ? task.maxAttempts : task.attempts + 1,
          completedAt: new Date().toISOString(),
          errorDetails: label,
        });
        tasksFailed += 1;
        options.onProgress?.({
          campaignId: campaign.id,
          task: { ...task, status: 'failed' },
          seq: task.seq,
          total: tasks.length,
          message: `${task.taskType} ${task.providerId}${indicatorCode ? ':' + indicatorCode : ''} ERROR — ${label}`,
        });
      }

      const counts = recalcCounts();
      updateCampaignRecord(campaign.id, {
        ...counts,
        recordsReceived: totalReceived,
        recordsInserted: totalInserted,
        recordsUpdated: totalUpdated,
        recordsRejected: totalRejected,
        missingOrNull: totalMissingOrNull,
        bytesAdded: totalBytesAdded,
        lastSuccessAt,
        errorDetails: lastError,
        rejectionsJson: rejectionBreakdownToJson(cumulativeRejections),
      });
    }

    // Phase F: Validation & Audit Reconciliation
    setPhase('validation');

    const latestBeforeFinalize = getCampaignById(campaign.id);
    const counts = recalcCounts();
    let finalStatus: EconomiaCampaignStatus;
    if (latestBeforeFinalize?.status === 'cancelled') {
      finalStatus = 'cancelled';
    } else if (latestBeforeFinalize?.status === 'paused') {
      finalStatus = 'paused';
    } else if (stoppedByStorage) {
      finalStatus = 'stopped_by_storage_limit';
    } else if (stoppedByMemory) {
      finalStatus = 'stopped_by_memory_limit';
    } else if (stoppedEarly) {
      finalStatus = 'partial';
    } else if (counts.failedTasks === 0) {
      finalStatus = 'completed';
    } else if (counts.completedTasks > 0) {
      finalStatus = 'partial';
    } else {
      finalStatus = 'failed';
    }

    // Phase G: Reporting
    updateCampaignRecord(campaign.id, {
      status: finalStatus,
      phase: 'reporting',
      completedAt:
        finalStatus === 'completed' || finalStatus === 'cancelled'
          ? new Date().toISOString()
          : null,
      currentProviderId: null,
      currentCategoryId: null,
      currentIndicatorCode: null,
      currentCountry: null,
      currentPeriod: null,
      ...counts,
      recordsReceived: totalReceived,
      recordsInserted: totalInserted,
      recordsUpdated: totalUpdated,
      recordsRejected: totalRejected,
      missingOrNull: totalMissingOrNull,
      bytesAdded: totalBytesAdded,
      lastSuccessAt,
      errorDetails: lastError,
      stopReason,
      rejectionsJson: rejectionBreakdownToJson(cumulativeRejections),
    });

    if (totalInserted > 0 || totalUpdated > 0) {
      const now = new Date().toISOString();
      upsertDevelopment({
        id: `dev:campaign:${campaign.id}`,
        providerId: 'world_bank',
        kind: 'statistical_release',
        title: `Master ${campaign.profile} campaign ${finalStatus} (${(totalInserted + totalUpdated).toLocaleString()} observations)`,
        summary: `Completed ${counts.completedTasks}/${campaign.totalTasks} tasks (${totalInserted.toLocaleString()} inserted, ${totalUpdated.toLocaleString()} updated, ${totalMissingOrNull.toLocaleString()} null/missing).`,
        categoryId: 'national-accounts',
        referencePeriod: now.slice(0, 7),
        eventDate: now,
        sourceUrl: null,
        entitySlug: null,
      });
    }

    const updated = getCampaignById(campaign.id)!;
    return {
      campaign: updated,
      status: finalStatus,
      resumed,
      tasksAttempted,
      tasksCompleted,
      tasksFailed,
      tasksSkipped,
      stoppedEarly,
      stopReason,
      lockBlocked: false,
    };
  } finally {
    if (attachedSignals) {
      process.removeListener('SIGINT', onSig);
      process.removeListener('SIGTERM', onSig);
    }
    releaseCampaignLock(ownerId);
  }
}

export async function startCampaign(
  options: CampaignRunOptions = {}
): Promise<CampaignRunResult> {
  ensureEconomiaInitialized();
  const profile = normalizeCampaignProfile(options.profile);

  const existingLock = getActiveCampaignLock();
  if (existingLock.active) {
    const holderCampaign = existingLock.campaignId
      ? getCampaignById(existingLock.campaignId)
      : null;
    return {
      campaign:
        holderCampaign ?? {
          id: existingLock.campaignId ?? 'unknown',
          profile,
          phase: null,
          status: 'running',
          startedAt: existingLock.heartbeatAt ?? new Date().toISOString(),
          updatedAt: existingLock.heartbeatAt ?? new Date().toISOString(),
          completedAt: null,
          currentProviderId: null,
          currentCategoryId: null,
          currentIndicatorCode: null,
          currentCountry: null,
          currentPeriod: null,
          totalTasks: 0,
          completedTasks: 0,
          failedTasks: 0,
          skippedTasks: 0,
          recordsReceived: 0,
          recordsInserted: 0,
          recordsUpdated: 0,
          recordsRejected: 0,
          missingOrNull: 0,
          bytesAdded: 0,
          lastSuccessAt: null,
          errorDetails: null,
          stopReason: null,
          options: {},
        },
      status: holderCampaign?.status ?? 'running',
      resumed: false,
      tasksAttempted: 0,
      tasksCompleted: 0,
      tasksFailed: 0,
      tasksSkipped: 0,
      stoppedEarly: true,
      stopReason: `Another campaign ('${existingLock.campaignId}') holds the active lock until ${existingLock.expiresAt}.`,
      lockBlocked: true,
    };
  }

  const populatedIds = getPopulatedIndicatorIdsSet();
  const taskSpecs =
    profile === 'universal'
      ? buildUniversalCampaignTasks(
          options._catalogOverride
            ? options._catalogOverride()
            : getCatalogIndicatorsForUniversalPlanning({
                providerIds: getEligibleUniversalObservationProviders(options.providerFilter),
                limit: Math.max(options.maxCatalog ?? 250, 1500),
                unpopulatedOnly: options.unpopulatedOnly,
              }),
          {
            providerFilter: options.providerFilter,
            entityFilter: options.entityFilter,
            startYear: options.startYear,
            endYear: options.endYear,
            populatedIds,
            includeDiscovery: options.includeDiscovery,
            maxCatalog: options.maxCatalog,
            unpopulatedOnly: options.unpopulatedOnly,
          }
        )
      : buildCampaignTasks(profile, {
          providerFilter: options.providerFilter,
          entityFilter: options.entityFilter,
          startYear: options.startYear,
          endYear: options.endYear,
          populatedIds,
          includeDiscovery: options.includeDiscovery,
        });

  const campaignId = `cmp_${profile}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const campaign = createCampaignRecord({
    id: campaignId,
    profile,
    phase: 'provider_verification',
    totalTasks: taskSpecs.length,
    options: {
      providerFilter: options.providerFilter ?? null,
      entityFilter: options.entityFilter ?? null,
      startYear: options.startYear ?? null,
      endYear: options.endYear ?? null,
      includeDiscovery: options.includeDiscovery !== false,
      maxCatalog: options.maxCatalog ?? null,
      unpopulatedOnly: Boolean(options.unpopulatedOnly),
    },
  });

  insertCampaignTasks(campaignId, taskSpecs);

  if (options.dryRun) {
    updateCampaignRecord(campaignId, {
      status: 'paused',
      stopReason: 'Dry-run plan persisted without execution.',
    });
    return {
      campaign: getCampaignById(campaignId)!,
      status: 'paused',
      resumed: false,
      tasksAttempted: 0,
      tasksCompleted: 0,
      tasksFailed: 0,
      tasksSkipped: 0,
      stoppedEarly: true,
      stopReason: 'Dry-run plan persisted without execution.',
      lockBlocked: false,
    };
  }

  return runCampaignExecution(campaign, options, false);
}

export async function resumeCampaign(
  options: CampaignRunOptions = {}
): Promise<CampaignRunResult> {
  ensureEconomiaInitialized();
  const target = options.campaignId
    ? getCampaignById(options.campaignId)
    : getLatestResumableCampaign();
  if (!target) {
    throw new Error('No resumable Economia campaign found.');
  }
  if (target.status === 'cancelled') {
    throw new Error(`Campaign '${target.id}' was cancelled and cannot be resumed.`);
  }
  if (target.status === 'completed') {
    return {
      campaign: target,
      status: 'completed',
      resumed: true,
      tasksAttempted: 0,
      tasksCompleted: 0,
      tasksFailed: 0,
      tasksSkipped: 0,
      stoppedEarly: false,
      stopReason: null,
      lockBlocked: false,
    };
  }

  return runCampaignExecution(target, options, true);
}

export function pauseCampaign(campaignId?: string): EconomiaCampaignRecord | null {
  ensureEconomiaInitialized();
  const target = campaignId
    ? getCampaignById(campaignId)
    : getLatestResumableCampaign();
  if (!target) return null;
  if (target.status === 'completed' || target.status === 'cancelled') return target;
  updateCampaignRecord(target.id, {
    status: 'paused',
    stopReason: 'Pause requested by operator.',
  });
  return getCampaignById(target.id);
}

export function cancelCampaign(campaignId?: string): EconomiaCampaignRecord | null {
  ensureEconomiaInitialized();
  const target = campaignId
    ? getCampaignById(campaignId)
    : getLatestResumableCampaign();
  if (!target) return null;
  if (target.status === 'completed') return target;

  const tasks = getCampaignTasks(target.id);
  for (const t of tasks) {
    if (t.status === 'queued' || t.status === 'paused') {
      updateCampaignTask(t.id, {
        status: 'cancelled',
        completedAt: new Date().toISOString(),
      });
    }
  }
  updateCampaignRecord(target.id, {
    status: 'cancelled',
    completedAt: new Date().toISOString(),
    stopReason: 'Cancelled by operator.',
  });
  return getCampaignById(target.id);
}

export function getCampaignAudit(campaignId?: string): EconomiaIngestionAuditPayload {
  ensureEconomiaInitialized();
  return getEconomiaIngestionAudit(campaignId);
}

export function getCampaignStatus(campaignId?: string): EconomiaCampaignStatusPayload {
  ensureEconomiaInitialized();
  const lock = getActiveCampaignLock();
  const latestCampaign = campaignId ? getCampaignById(campaignId) : getLatestCampaign();
  const activeCampaign =
    lock.active && lock.campaignId ? getCampaignById(lock.campaignId) : null;
  const focus = activeCampaign ?? latestCampaign;
  const tasks = focus ? getCampaignTasks(focus.id) : [];
  const providers = summarizeProviderTasks(tasks);
  const completedProviders = providers
    .filter((p) => p.status === 'completed')
    .map((p) => p.providerId);
  const pendingProviders = providers
    .filter((p) => p.status !== 'completed' && p.status !== 'skipped')
    .map((p) => p.providerId);
  const coverage = getCampaignCoverageSnapshot();
  const storageRaw = getEconomiaStorageStats();
  const storage = buildStorageSnapshot(storageRaw, coverage.observationsCount);
  const nextTask =
    tasks.find((t) => t.status === 'running' || t.status === 'queued' || t.status === 'paused') ??
    null;
  const recentTasks = [...tasks]
    .filter((t) => t.status !== 'queued')
    .sort((a, b) => (b.completedAt ?? b.startedAt ?? '').localeCompare(a.completedAt ?? a.startedAt ?? ''))
    .slice(0, 20);
  const mem = process.memoryUsage();
  const audit = getEconomiaIngestionAudit(focus?.id);

  return {
    activeCampaign,
    latestCampaign,
    lock,
    providers,
    completedProviders,
    pendingProviders,
    coverage,
    storage,
    quotas: getProviderQuotaSnapshots(),
    memory: {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      maxRssBytes: resolveMaxRssBytes(),
    },
    nextTask,
    recentTasks,
    recentCampaigns: listCampaigns(10),
    auditSummary: {
      duplicateObservations: audit.observationCounts.duplicateObservations,
      observationsByStatus: audit.observationCounts.byStatusFlag,
      estimatedAdditionalStorageMbForCatalog:
        audit.storage.estimatedAdditionalMbForUnpopulatedTop100,
    },
  };
}

export function formatCampaignReport(status: EconomiaCampaignStatusPayload): string {
  const c = status.activeCampaign ?? status.latestCampaign;
  const mb = (n: number) => `${(n / (1024 * 1024)).toFixed(1)} MB`;
  const lines: string[] = [
    '=== NorthMan Economia Universal Ingestion Status ===',
  ];
  if (c) {
    lines.push(
      `Campaign: ${c.id} | profile=${c.profile} | phase=${c.phase ?? '-'} | status=${c.status}`,
      `Progress: ${c.completedTasks}/${c.totalTasks} completed, ${c.failedTasks} failed, ${c.skippedTasks} skipped`,
      `Current : provider=${c.currentProviderId ?? '-'} category=${c.currentCategoryId ?? '-'} indicator=${c.currentIndicatorCode ?? '-'} period=${c.currentPeriod ?? '-'}`,
      `Records : received=${c.recordsReceived.toLocaleString()} inserted=${c.recordsInserted.toLocaleString()} updated=${c.recordsUpdated.toLocaleString()} null/missing=${c.missingOrNull.toLocaleString()} rejected=${c.recordsRejected.toLocaleString()}`,
      `Last OK : ${c.lastSuccessAt ?? '-'}`,
      ...(c.stopReason ? [`Stop    : ${c.stopReason}`] : []),
      ...(c.errorDetails ? [`Last Err: ${c.errorDetails}`] : [])
    );
  } else {
    lines.push('Campaign: none started yet.');
  }
  lines.push(
    `Lock    : ${status.lock.active ? `ACTIVE (${status.lock.campaignId}, pid=${status.lock.pid})` : 'idle'}`,
    `Coverage: ${status.coverage.countriesWithObservations}/${status.coverage.countriesWithMetadata} countries w/ obs | ${status.coverage.indicatorsWithObservations}/${status.coverage.indicatorsCount} indicators populated | ${status.coverage.datasetsCount} datasets | ${status.coverage.seriesCount.toLocaleString()} series | ${status.coverage.observationsCount.toLocaleString()} obs`,
    `Periods : ${status.coverage.earliestPeriod ?? '-'} to ${status.coverage.latestPeriod ?? '-'} (${status.coverage.historicalPeriodsCount} distinct)`,
    `Storage : DB=${mb(status.storage.dbBytes)} WAL=${mb(status.storage.walBytes)} SHM=${mb(status.storage.shmBytes)} Total=${mb(status.storage.totalEconomiaBytes)} / ${mb(status.storage.maxDbBytes)} (${status.storage.utilizationPctOfCap}%) | Other in dir=${mb(status.storage.otherDataDirBytes)} | Free=${status.storage.freeBytes !== null ? mb(status.storage.freeBytes) : 'unknown'} | Est. remaining obs=${status.storage.estimatedRemainingObservations?.toLocaleString() ?? 'unknown'}`,
    `Memory  : RSS=${mb(status.memory.rssBytes)} / ${mb(status.memory.maxRssBytes)} (heap=${mb(status.memory.heapUsedBytes)})`
  );
  if (status.auditSummary) {
    const flags = Object.entries(status.auditSummary.observationsByStatus)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k}=${v.toLocaleString()}`)
      .join(', ');
    lines.push(
      `Audit   : duplicates=${status.auditSummary.duplicateObservations} | statusFlags=[${flags || 'none'}] | est. +${status.auditSummary.estimatedAdditionalStorageMbForCatalog ?? 'n/a'} MB for next 100 unpopulated indicators`
    );
  }
  if (status.nextTask) {
    lines.push(
      `Next    : #${status.nextTask.seq} ${status.nextTask.providerId} ${status.nextTask.taskType} ${normalizeIndicatorCode(status.nextTask.indicatorCode) ?? ''}`
    );
  }
  return lines.join('\n');
}
