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
  EconomiaCampaignTaskCounts,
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
  getLatestInterruptedRunningCampaign,
  getLatestResumableCampaign,
  getPopulatedIndicatorIdsSet,
  getUnpopulatedEligibleIndicatorsCount,
  listCampaigns,
  releaseCampaignLock,
  renewCampaignLock,
  retryEligibleTasksForCampaign,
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

const DEFAULT_BATCH_SIZE = 250;
const DEFAULT_MAX_WAVES = 1000;
const DEFAULT_MAX_DISCOVERY_WAVES = 10;

let activeBackgroundRun: Promise<CampaignRunResult> | null = null;

export function isBackgroundCampaignRunning(): boolean {
  return activeBackgroundRun !== null;
}

function isPermanentTaskFailureError(errorDetails: string | null | undefined): boolean {
  const err = String(errorDetails ?? '').toLowerCase();
  return (
    err.includes('permanent request error') ||
    err.includes('permanent auth/access error') ||
    err.includes('http 400') ||
    err.includes('http 401') ||
    err.includes('http 403') ||
    err.includes('http 404') ||
    err.includes('missingindicatormapping')
  );
}

function resolveBatchSize(
  options: { batchSize?: number; maxCatalog?: number },
  campaign?: EconomiaCampaignRecord | null
): number {
  const raw =
    typeof options.batchSize === 'number' && Number.isFinite(options.batchSize)
      ? options.batchSize
      : typeof options.maxCatalog === 'number' && Number.isFinite(options.maxCatalog)
        ? options.maxCatalog
        : typeof campaign?.options?.batchSize === 'number' && Number.isFinite(campaign.options.batchSize)
          ? Number(campaign.options.batchSize)
          : typeof campaign?.options?.maxCatalog === 'number' && Number.isFinite(campaign.options.maxCatalog)
            ? Number(campaign.options.maxCatalog)
            : DEFAULT_BATCH_SIZE;
  return Math.min(Math.max(1, Math.floor(raw)), 1000);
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
  /** Per-wave bounded batch size (alias for batchSize). No longer a permanent campaign-wide cap for universal profile. */
  maxCatalog?: number;
  /** Per-wave bounded batch size for continuous universal ingestion. Defaults to 250. */
  batchSize?: number;
  /** Continue discovering and generating subsequent waves until eligible work is exhausted or a limit is reached. Defaults to true for universal profile. */
  continuous?: boolean;
  /** Optional safety ceiling on waves for bounded tests/CLI runs. */
  maxWaves?: number;
  /** Optional ceiling on sequential discovery continuation rounds. */
  maxDiscoveryWaves?: number;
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
  _discoveryOverride?: (providerId: string) => Promise<{
    discovered: number;
    validated: number;
    truncated?: boolean;
    stoppedEarly?: boolean;
    stoppedReason?: string | null;
  }>;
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
  if (!code || code === '__all__' || code.startsWith('__wave_')) return null;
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
  const discoveryTruncatedProviders = new Set<string>();
  const batchSize = resolveBatchSize(options, campaign);
  const isContinuousUniversal =
    campaign.profile === 'universal' &&
    options.continuous !== false &&
    campaign.options?.continuous !== false;
  const maxWaves = Math.max(1, Math.floor(options.maxWaves ?? DEFAULT_MAX_WAVES));
  const maxDiscoveryWaves = Math.max(0, Math.floor(options.maxDiscoveryWaves ?? DEFAULT_MAX_DISCOVERY_WAVES));
  const includeDiscovery = options.includeDiscovery ?? (campaign.options?.includeDiscovery !== false);
  const providerFilter =
    options.providerFilter ??
    (Array.isArray(campaign.options?.providerFilter)
      ? (campaign.options.providerFilter as string[])
      : undefined);
  const entityFilter =
    options.entityFilter ??
    (Array.isArray(campaign.options?.entityFilter)
      ? (campaign.options.entityFilter as string[])
      : undefined);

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
  let currentWave = 1;
  let discoveryRoundsDone = 0;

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

    let taskIdx = 0;
    const appendDynamicTasks = (
      specs: Array<{
        seq: number;
        priorityScore: number;
        providerId: string;
        taskType: 'health' | 'discovery' | 'observations';
        categoryId: string | null;
        indicatorCode: string | null;
        entityFilter: string[] | null;
        startYear: number | null;
        endYear: number | null;
        maxAttempts?: number;
      }>
    ) => {
      if (specs.length === 0) return 0;
      insertCampaignTasks(campaign.id, specs);
      const refreshed = getCampaignTasks(campaign.id);
      const refreshedBySeq = new Map(refreshed.map((rt) => [rt.seq, rt]));
      let added = 0;
      for (const spec of specs) {
        const inserted = refreshedBySeq.get(spec.seq);
        if (inserted) {
          tasks.push(inserted);
          added += 1;
        }
      }
      if (added > 0) {
        updateCampaignRecord(campaign.id, { totalTasks: tasks.length });
      }
      return added;
    };

    const checkLoopGuards = (): boolean => {
      const liveCampaign = getCampaignById(campaign.id);
      if (liveCampaign?.status === 'paused') {
        stoppedEarly = true;
        stopReason = 'Campaign paused by operator.';
        return false;
      }
      if (liveCampaign?.status === 'cancelled') {
        stoppedEarly = true;
        stopReason = 'Campaign cancelled by operator.';
        return false;
      }
      if (signalStop || options.shouldStop?.()) {
        stoppedEarly = true;
        stopReason = 'Interrupted gracefully by operator signal.';
        return false;
      }
      if (options.maxTasks && options.maxTasks > 0 && tasksAttempted >= options.maxTasks) {
        stoppedEarly = true;
        stopReason = `Reached bounded task limit (--max-tasks=${options.maxTasks}).`;
        return false;
      }
      if (options.maxSeconds && options.maxSeconds > 0 && Date.now() - startedMs >= options.maxSeconds * 1000) {
        stoppedEarly = true;
        stopReason = `Reached bounded duration limit (--max-seconds=${options.maxSeconds}).`;
        return false;
      }
      const rss = options._rssBytesOverride
        ? options._rssBytesOverride()
        : process.memoryUsage().rss;
      if (rss > maxRssBytes) {
        stoppedEarly = true;
        stoppedByMemory = true;
        stopReason = `Memory safeguard triggered: RSS ${(rss / (1024 * 1024)).toFixed(1)} MB exceeded limit ${(maxRssBytes / (1024 * 1024)).toFixed(1)} MB.`;
        return false;
      }
      const stCheck = readStorage();
      if (!stCheck.canIngest) {
        stoppedEarly = true;
        stoppedByStorage = true;
        const capMb = (stCheck.maxDbBytes / (1024 * 1024)).toFixed(1);
        const curMb = (stCheck.totalEconomiaBytes / (1024 * 1024)).toFixed(1);
        const freeMb =
          stCheck.freeBytes !== null ? (stCheck.freeBytes / (1024 * 1024)).toFixed(1) : 'unknown';
        stopReason = `${stCheck.reason ?? 'Storage safeguard triggered.'} (DB+WAL=${curMb} MB / cap=${capMb} MB, free=${freeMb} MB)`;
        return false;
      }
      if (stCheck.walBytes >= WAL_CHECKPOINT_THRESHOLD_BYTES) {
        runSafePassiveWalCheckpoint();
      }
      return true;
    };

    while (true) {
      for (; taskIdx < tasks.length; taskIdx += 1) {
        const task = tasks[taskIdx];
        if (task.status === 'completed' || task.status === 'partial' || task.status === 'skipped') {
          continue;
        }
        if (
          task.status === 'failed' &&
          (isPermanentTaskFailureError(task.errorDetails) || task.attempts >= task.maxAttempts)
        ) {
          continue;
        }
        if (task.status === 'cancelled') {
          stoppedEarly = true;
          stopReason = 'Campaign was cancelled by operator.';
          break;
        }

        if (!checkLoopGuards()) {
          break;
        }

        const stBefore = readStorage();

        // Dynamic phase transitions across A-G
        if (task.taskType === 'health') {
          setPhase('provider_verification');
        } else if (task.taskType === 'discovery') {
          setPhase('catalogue_discovery');
        } else if (task.taskType === 'observations') {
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

          const hasMorePages = Boolean(
            ('truncated' in res && res.truncated) || ('stoppedEarly' in res && res.stoppedEarly)
          );
          if (hasMorePages && (res.discovered > 0 || res.validated > 0)) {
            discoveryTruncatedProviders.add(task.providerId);
          } else {
            discoveryTruncatedProviders.delete(task.providerId);
          }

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
            message: `discovery ${task.providerId}: ${res.validated.toLocaleString()} metadata records${hasMorePages ? ' (more pages queued)' : ''}`,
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

      if (stoppedEarly || !isContinuousUniversal) {
        break;
      }

      if (!checkLoopGuards()) {
        break;
      }

      if (currentWave >= maxWaves) {
        stoppedEarly = true;
        stopReason = `Reached bounded wave limit (maxWaves=${maxWaves}).`;
        break;
      }

      let addedAny = false;

      // Phase B continuation: queue next bounded discovery batch for truncated providers
      if (
        includeDiscovery &&
        discoveryRoundsDone < maxDiscoveryWaves &&
        discoveryTruncatedProviders.size > 0
      ) {
        const pendingDiscProviders = Array.from(discoveryTruncatedProviders).filter(
          (pid) =>
            !unhealthyProviders.has(pid) &&
            (providerFailures.get(pid) ?? 0) < PROVIDER_CONSECUTIVE_FAILURE_LIMIT
        );
        if (pendingDiscProviders.length > 0) {
          discoveryRoundsDone += 1;
          let nextSeq = tasks.reduce((max, t) => Math.max(max, t.seq), 0) + 1;
          const waveKey = `__wave_${discoveryRoundsDone}__`;
          const discSpecs = pendingDiscProviders.map((pid) => ({
            seq: nextSeq++,
            priorityScore: 800,
            providerId: pid,
            taskType: 'discovery' as const,
            categoryId: null,
            indicatorCode: waveKey,
            entityFilter: null,
            startYear: null,
            endYear: null,
            maxAttempts: 2,
          }));
          // Clear before executing so a discovery round that finishes cleanly does not re-queue
          for (const pid of pendingDiscProviders) {
            discoveryTruncatedProviders.delete(pid);
          }
          addedAny = appendDynamicTasks(discSpecs) > 0;
        }
      }

      // Phase C & D: Coverage assessment & dynamic batch generation for next unpopulated indicators
      if (!addedAny) {
        setPhase('coverage_assessment');
        const populatedIds = getPopulatedIndicatorIdsSet();
        setPhase('priority_planning');

        const existingObsKeys = new Set(
          tasks
            .filter((t) => t.taskType === 'observations' && t.indicatorCode)
            .map((t) => `${t.providerId}:${t.indicatorCode}`)
        );
        const eligibleProviders = getEligibleUniversalObservationProviders(providerFilter);
        const eligibleSet = new Set(eligibleProviders);

        const candidates = options._catalogOverride
          ? options._catalogOverride()
          : getCatalogIndicatorsForUniversalPlanning({
              providerIds: eligibleProviders,
              limit: batchSize,
              unpopulatedOnly: true,
              excludeKeys: existingObsKeys,
            });

        const additions = candidates
          .filter((c) => {
            if (!eligibleSet.has(c.providerId)) return false;
            if (unhealthyProviders.has(c.providerId)) return false;
            if ((providerFailures.get(c.providerId) ?? 0) >= PROVIDER_CONSECUTIVE_FAILURE_LIMIT) {
              return false;
            }
            const key = `${c.providerId}:${c.sourceIndicatorId}`;
            if (existingObsKeys.has(key)) return false;
            if (c.isPopulated || populatedIds.has(key)) return false;
            return true;
          })
          .map((c) => ({
            c,
            s: scoreUniversalIndicatorCandidate({
              ...c,
              isPopulated: c.isPopulated || populatedIds.has(`${c.providerId}:${c.sourceIndicatorId}`),
            }),
          }))
          .sort((a, b) => b.s.score - a.s.score)
          .slice(0, batchSize);

        if (additions.length > 0) {
          let nextSeq = tasks.reduce((max, t) => Math.max(max, t.seq), 0) + 1;
          const newSpecs = additions.map(({ c, s }) => ({
            seq: nextSeq++,
            priorityScore: s.score,
            providerId: c.providerId,
            taskType: 'observations' as const,
            categoryId: c.categoryId || 'additional-statistics',
            indicatorCode: c.sourceIndicatorId,
            entityFilter: entityFilter && entityFilter.length > 0 ? [...entityFilter] : null,
            startYear: options.startYear ?? (c.providerId === 'eurostat' ? 2015 : 2000),
            endYear: options.endYear ?? null,
            maxAttempts: 2,
          }));
          addedAny = appendDynamicTasks(newSpecs) > 0;
        }
      }

      if (!addedAny) {
        break;
      }

      currentWave += 1;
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

function buildLockedResult(
  profile: EconomiaCampaignProfile,
  existingLock: ReturnType<typeof getActiveCampaignLock>
): CampaignRunResult {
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

/**
 * Synchronously creates the persistent campaign record and initial wave tasks in SQLite.
 */
export function createAndPrepareCampaign(options: CampaignRunOptions = {}): {
  campaign: EconomiaCampaignRecord;
  lockBlocked: boolean;
  lockedResult?: CampaignRunResult;
} {
  ensureEconomiaInitialized();
  const profile = normalizeCampaignProfile(options.profile);
  const existingLock = getActiveCampaignLock();
  if (existingLock.active) {
    return {
      campaign: buildLockedResult(profile, existingLock).campaign,
      lockBlocked: true,
      lockedResult: buildLockedResult(profile, existingLock),
    };
  }

  const batchSize = resolveBatchSize(options);
  const continuous = profile === 'universal' ? options.continuous !== false : false;
  const populatedIds = getPopulatedIndicatorIdsSet();
  const taskSpecs =
    profile === 'universal'
      ? buildUniversalCampaignTasks(
          options._catalogOverride
            ? options._catalogOverride()
            : getCatalogIndicatorsForUniversalPlanning({
                providerIds: getEligibleUniversalObservationProviders(options.providerFilter),
                limit: Math.max(batchSize, 1500),
                unpopulatedOnly: options.unpopulatedOnly,
              }),
          {
            providerFilter: options.providerFilter,
            entityFilter: options.entityFilter,
            startYear: options.startYear,
            endYear: options.endYear,
            populatedIds,
            includeDiscovery: options.includeDiscovery,
            maxCatalog: batchSize,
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
      maxCatalog: batchSize,
      batchSize,
      continuous,
      unpopulatedOnly: Boolean(options.unpopulatedOnly),
    },
  });

  insertCampaignTasks(campaignId, taskSpecs);
  return { campaign, lockBlocked: false };
}

export async function startCampaign(
  options: CampaignRunOptions = {}
): Promise<CampaignRunResult> {
  const prepared = createAndPrepareCampaign(options);
  if (prepared.lockBlocked && prepared.lockedResult) {
    return prepared.lockedResult;
  }

  if (options.dryRun) {
    updateCampaignRecord(prepared.campaign.id, {
      status: 'paused',
      stopReason: 'Dry-run plan persisted without execution.',
    });
    return {
      campaign: getCampaignById(prepared.campaign.id)!,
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

  return runCampaignExecution(prepared.campaign, options, false);
}

/**
 * Synchronously creates the campaign record and acquires the SQLite lock before returning,
 * then executes the continuous wave loop asynchronously outside the HTTP request lifecycle.
 */
export function launchCampaignInBackground(options: CampaignRunOptions = {}): {
  accepted: boolean;
  lockBlocked: boolean;
  campaignId: string | null;
  profile: EconomiaCampaignProfile;
  lock: ReturnType<typeof getActiveCampaignLock>;
  done?: Promise<CampaignRunResult>;
} {
  ensureEconomiaInitialized();
  const profile = normalizeCampaignProfile(options.profile);
  const existingLock = getActiveCampaignLock();
  if (existingLock.active || activeBackgroundRun) {
    return {
      accepted: false,
      lockBlocked: true,
      campaignId: existingLock.campaignId,
      profile,
      lock: existingLock,
    };
  }

  const prepared = createAndPrepareCampaign(options);
  if (prepared.lockBlocked) {
    return {
      accepted: false,
      lockBlocked: true,
      campaignId: prepared.campaign.id,
      profile,
      lock: getActiveCampaignLock(),
    };
  }

  const ownerId = options.ownerId ?? `bg_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const lockAttempt = acquireCampaignLock(ownerId, prepared.campaign.id);
  if (!lockAttempt.acquired) {
    return {
      accepted: false,
      lockBlocked: true,
      campaignId: lockAttempt.holder?.campaignId ?? null,
      profile,
      lock: getActiveCampaignLock(),
    };
  }
  updateCampaignRecord(prepared.campaign.id, { status: 'running', stopReason: null });

  const done = new Promise<CampaignRunResult>((resolve, reject) => {
    setImmediate(() => {
      runCampaignExecution(prepared.campaign, { ...options, ownerId }, false)
        .then(resolve)
        .catch((err) => {
          console.error('[Economia] Background campaign failed:', (err as Error).message);
          reject(err);
        });
    });
  });

  activeBackgroundRun = done;
  done.finally(() => {
    if (activeBackgroundRun === done) activeBackgroundRun = null;
  }).catch(() => {});

  return {
    accepted: true,
    lockBlocked: false,
    campaignId: prepared.campaign.id,
    profile,
    lock: getActiveCampaignLock(),
    done,
  };
}

export function resumeCampaignInBackground(options: CampaignRunOptions = {}): {
  accepted: boolean;
  lockBlocked: boolean;
  campaignId: string;
  profile: EconomiaCampaignProfile;
  lock: ReturnType<typeof getActiveCampaignLock>;
  done?: Promise<CampaignRunResult>;
} {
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
      accepted: false,
      lockBlocked: false,
      campaignId: target.id,
      profile: target.profile,
      lock: getActiveCampaignLock(),
    };
  }

  const existingLock = getActiveCampaignLock();
  if (existingLock.active || activeBackgroundRun) {
    return {
      accepted: false,
      lockBlocked: true,
      campaignId: existingLock.campaignId ?? target.id,
      profile: target.profile,
      lock: existingLock,
    };
  }

  const ownerId = options.ownerId ?? `bg_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const lockAttempt = acquireCampaignLock(ownerId, target.id);
  if (!lockAttempt.acquired) {
    return {
      accepted: false,
      lockBlocked: true,
      campaignId: lockAttempt.holder?.campaignId ?? target.id,
      profile: target.profile,
      lock: getActiveCampaignLock(),
    };
  }
  updateCampaignRecord(target.id, { status: 'running', stopReason: null, completedAt: null });

  const done = new Promise<CampaignRunResult>((resolve, reject) => {
    setImmediate(() => {
      runCampaignExecution(target, { ...options, ownerId }, true)
        .then(resolve)
        .catch((err) => {
          console.error('[Economia] Background campaign resume failed:', (err as Error).message);
          reject(err);
        });
    });
  });

  activeBackgroundRun = done;
  done.finally(() => {
    if (activeBackgroundRun === done) activeBackgroundRun = null;
  }).catch(() => {});

  return {
    accepted: true,
    lockBlocked: false,
    campaignId: target.id,
    profile: target.profile,
    lock: getActiveCampaignLock(),
    done,
  };
}

export function retryEligibleCampaignFailures(
  campaignId?: string,
  options: Omit<CampaignRunOptions, 'campaignId'> & { launch?: boolean } = {}
): {
  campaign: EconomiaCampaignRecord;
  resetCount: number;
  permanentSkippedCount: number;
  launched: boolean;
  done?: Promise<CampaignRunResult>;
} {
  ensureEconomiaInitialized();
  const target = campaignId ? getCampaignById(campaignId) : getLatestCampaign();
  if (!target) {
    throw new Error('No Economia campaign found to retry.');
  }
  const existingLock = getActiveCampaignLock();
  if (existingLock.active || activeBackgroundRun) {
    throw new Error(`Cannot retry failures while campaign '${existingLock.campaignId}' is actively running.`);
  }
  const { resetCount, permanentSkippedCount } = retryEligibleTasksForCampaign(target.id);
  if (resetCount > 0) {
    updateCampaignRecord(target.id, {
      status: 'paused',
      stopReason: `Queued ${resetCount} eligible failed task(s) for retry (${permanentSkippedCount} permanent error(s) skipped).`,
      completedAt: null,
    });
  }
  if (resetCount > 0 && options.launch !== false) {
    const launched = resumeCampaignInBackground({ ...options, campaignId: target.id });
    return {
      campaign: getCampaignById(target.id)!,
      resetCount,
      permanentSkippedCount,
      launched: launched.accepted,
      done: launched.done,
    };
  }
  return {
    campaign: getCampaignById(target.id)!,
    resetCount,
    permanentSkippedCount,
    launched: false,
  };
}

/**
 * Called ONCE on server startup after ensureServerDataInitialized().
 * Recovers ONLY an explicitly started campaign left in 'running' status by a restart/crash.
 * Never starts a new campaign automatically and never resumes paused/cancelled/completed/limit-stopped campaigns.
 */
export function recoverUnfinishedCampaignOnStartup(
  options: Omit<CampaignRunOptions, 'campaignId'> = {}
): {
  recovered: boolean;
  campaignId: string | null;
  reason: string;
  done?: Promise<CampaignRunResult>;
} {
  ensureEconomiaInitialized();
  const interrupted = getLatestInterruptedRunningCampaign();
  if (!interrupted) {
    return {
      recovered: false,
      campaignId: null,
      reason: 'No interrupted running campaign found.',
    };
  }
  const lock = getActiveCampaignLock();
  if (lock.active && lock.campaignId && lock.campaignId !== interrupted.id) {
    return {
      recovered: false,
      campaignId: interrupted.id,
      reason: `Skipped recovery because lock is held by another campaign ('${lock.campaignId}').`,
    };
  }
  if (activeBackgroundRun) {
    return {
      recovered: false,
      campaignId: interrupted.id,
      reason: 'Background campaign runner is already active in this process.',
    };
  }
  console.log(`[Economia] Recovering interrupted running campaign '${interrupted.id}' (${interrupted.profile}).`);
  const res = resumeCampaignInBackground({ ...options, campaignId: interrupted.id });
  return {
    recovered: res.accepted,
    campaignId: interrupted.id,
    reason: res.accepted
      ? `Resumed interrupted running campaign '${interrupted.id}' in background.`
      : `Unable to resume campaign '${interrupted.id}' (lockBlocked=${res.lockBlocked}).`,
    done: res.done,
  };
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

  const taskCounts: EconomiaCampaignTaskCounts = {
    total: tasks.length,
    queued: 0,
    running: 0,
    completed: 0,
    failed: 0,
    skipped: 0,
    cancelled: 0,
  };
  let retryableFailedTasksCount = 0;
  let permanentFailedTasksCount = 0;
  let latestCompletedAt: string | null = focus?.lastSuccessAt ?? null;
  let obsTasksCount = 0;

  for (const t of tasks) {
    if (t.status === 'queued' || t.status === 'paused') taskCounts.queued += 1;
    else if (t.status === 'running') taskCounts.running += 1;
    else if (t.status === 'completed' || t.status === 'partial') taskCounts.completed += 1;
    else if (t.status === 'failed') {
      taskCounts.failed += 1;
      if (isPermanentTaskFailureError(t.errorDetails)) permanentFailedTasksCount += 1;
      else retryableFailedTasksCount += 1;
    } else if (t.status === 'skipped') taskCounts.skipped += 1;
    else if (t.status === 'cancelled') taskCounts.cancelled += 1;

    if (t.taskType === 'observations') obsTasksCount += 1;
    if (t.completedAt && (!latestCompletedAt || t.completedAt > latestCompletedAt)) {
      if (t.status === 'completed' || t.status === 'partial') latestCompletedAt = t.completedAt;
    }
  }

  const batchSize = focus ? resolveBatchSize({}, focus) : DEFAULT_BATCH_SIZE;
  const currentBatch = focus ? Math.max(1, Math.ceil(Math.max(1, obsTasksCount) / batchSize)) : 0;
  const eligibleProviders = getEligibleUniversalObservationProviders();
  const unpopulatedEligibleCount = getUnpopulatedEligibleIndicatorsCount(eligibleProviders);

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
    recentCampaigns: listCampaigns(15),
    auditSummary: {
      duplicateObservations: audit.observationCounts.duplicateObservations,
      observationsByStatus: audit.observationCounts.byStatusFlag,
      estimatedAdditionalStorageMbForCatalog:
        audit.storage.estimatedAdditionalMbForUnpopulatedTop100,
    },
    taskCounts,
    retryableFailedTasksCount,
    permanentFailedTasksCount,
    backgroundWorkerActive: isBackgroundCampaignRunning(),
    batchSize,
    currentBatch,
    currentDataset: focus?.currentCategoryId ?? nextTask?.categoryId ?? null,
    lastCheckpointAt: latestCompletedAt,
    unpopulatedEligibleCount,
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
