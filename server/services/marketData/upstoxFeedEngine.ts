import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import WebSocket, { WebSocketServer } from 'ws';
import type {
  ConnectionState,
  FeedDiagnosticEvent,
  MarketDataProviderAdapter,
  MarketQuoteFreshness,
  NormalizedMarketQuote,
  ProviderHealthStatus,
  SubscriptionManifestEntry,
  UpstoxFeedDiagnosticsSnapshot,
  UpstoxMarketStatusSummary,
  UpstoxPrivateQuotesResponse,
} from '../../../src/types/marketData.ts';
import { isAllowedWebSocketOrigin } from '../../utils/originPolicy.ts';
import { evaluateQuoteFreshness, getIndianMarketSessionIST } from './marketSession.ts';
import { registerLiveQuoteProvider } from './liveQuoteOverlay.ts';
import { marketDataProviderRegistry } from './providerRegistry.ts';
import {
  authorizeUpstoxMarketDataV3,
  getAnalyticsTokenStatus,
  redactSecret,
  validateAuthorizedWebSocketUrl,
} from './upstoxAuth.ts';
import {
  decodeUpstoxFeedResponse,
  encodeUpstoxSubscriptionMessage,
  loadUpstoxProtoRoot,
  UPSTOX_MAX_LTPC_SUBSCRIPTIONS,
  UPSTOX_SOURCE_ID,
  type DecodedLtpcEntry,
} from './upstoxDecoder.ts';
import {
  UpstoxInstrumentMasterService,
  upstoxInstrumentMaster,
} from './upstoxInstrumentMaster.ts';
import {
  getUpstoxPrivateStore,
  LEADER_LEASE_MS,
  type UpstoxPrivateStore,
} from './upstoxStore.ts';

const MAX_QUOTE_CACHE_SIZE = UPSTOX_MAX_LTPC_SUBSCRIPTIONS;
const MAX_DIAGNOSTIC_EVENTS = 100;
const MAX_INCOMING_QUEUE_DEPTH = 250;
const MAX_RECONNECT_ATTEMPTS = 12;
const BASE_BACKOFF_MS = 1_500;
const MAX_BACKOFF_MS = 60_000;
const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 65_000;
const LEADER_RETRY_DELAY_MS = 15_000;
const MAX_VIEWER_WS_CLIENTS = 200;
const BROADCAST_BATCH_SIZE = 250;
const MAX_BROADCAST_BATCHES_PER_TICK = 4;
const LOCK_RENEW_INTERVAL_MS = Math.floor(LEADER_LEASE_MS / 3);

export interface UpstoxFeedEngineOptions {
  store?: UpstoxPrivateStore;
  instrumentMaster?: UpstoxInstrumentMasterService;
  authorizeFn?: typeof authorizeUpstoxMarketDataV3;
  decodeFn?: typeof decodeUpstoxFeedResponse;
  env?: NodeJS.ProcessEnv;
  instanceId?: string;
  allowInsecureLocalTest?: boolean;
  maxReconnectAttempts?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
}

export class UpstoxFeedEngine implements MarketDataProviderAdapter {
  readonly providerId = UPSTOX_SOURCE_ID;
  readonly providerName = 'Upstox Market Data Feed V3 (LTPC)';
  readonly visibility = 'private' as const;

  private store: UpstoxPrivateStore;
  private masterService: UpstoxInstrumentMasterService;
  private authorizeFn: typeof authorizeUpstoxMarketDataV3;
  private decodeFn: typeof decodeUpstoxFeedResponse;
  private env: NodeJS.ProcessEnv;
  private instanceId: string;
  private allowInsecureLocalTest: boolean;
  private maxReconnectAttempts: number;
  private baseBackoffMs: number;
  private maxBackoffMs: number;

  private ws: WebSocket | null = null;
  private connectionState: ConnectionState = 'DISCONNECTED';
  private sessionId: string | null = null;
  private manualStop = false;
  private leaderLockHeld = false;
  private lastConnectedAt: string | null = null;
  private connectedSinceMs: number | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private leaderRetryTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private lastPongAtMs: number | null = null;
  private lockRenewTimer: NodeJS.Timeout | null = null;
  private connectPromise: Promise<void> | null = null;

  // Bounded in-memory caches (zero per-tick DB writes, zero unbounded arrays)
  private manifestByKey = new Map<string, SubscriptionManifestEntry>();
  private subscribedKeys = new Set<string>();
  private quoteCache = new Map<string, NormalizedMarketQuote>();
  private quotesByIsin = new Map<string, NormalizedMarketQuote>();
  private quotesBySymbol = new Map<string, NormalizedMarketQuote>();
  private updatedInstruments = new Set<string>();
  private diagnosticEvents: FeedDiagnosticEvent[] = [];
  private nextEventId = 1;

  // Bounded processing queue with backpressure protection
  private incomingQueue: Array<{ buf: Buffer; receivedAtMs: number }> = [];
  private processingQueue = false;

  // Operational metrics
  private messagesReceived = 0;
  private initialSnapshotsReceived = 0;
  private liveUpdatesReceived = 0;
  private marketInfoMessagesReceived = 0;
  private latestMarketDataTimestampMs: number | null = null;
  private lastMessageReceivedAtMs: number | null = null;
  private invalidMessages = 0;
  private droppedBackpressureFrames = 0;
  private feedErrors = 0;
  private subscriptionFailures = 0;
  private lastErrorSafe: string | null = null;
  private latencySamplesCount = 0;
  private latencyTotalMs = 0;
  private latencyLastMs: number | null = null;
  private marketInfo: UpstoxMarketStatusSummary | null = null;
  private lastManifestGeneratedAt: string | null = null;
  private lastManifestSourceUrl: string | null = null;
  private totalAvailableEquities = 0;
  private mappedInstrumentsCount = 0;

  // Private admin WebSocket broadcast server (/ws/market-data & legacy /ws/private/market-data)
  private privateWss: WebSocketServer | null = null;
  private privateClients = new Set<WebSocket>();
  private privateBroadcastTimer: NodeJS.Timeout | null = null;
  private dirtyBroadcastKeys = new Set<string>();
  private dirtyBroadcastQueue: string[] = [];
  private broadcastQuotesEmitted = 0;

  constructor(options: UpstoxFeedEngineOptions = {}) {
    this.store = options.store ?? getUpstoxPrivateStore();
    this.masterService = options.instrumentMaster ?? upstoxInstrumentMaster;
    this.authorizeFn = options.authorizeFn ?? authorizeUpstoxMarketDataV3;
    this.decodeFn = options.decodeFn ?? decodeUpstoxFeedResponse;
    this.env = options.env ?? process.env;
    this.instanceId = options.instanceId ?? `nm-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    this.allowInsecureLocalTest = Boolean(options.allowInsecureLocalTest);
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? MAX_RECONNECT_ATTEMPTS;
    this.baseBackoffMs = options.baseBackoffMs ?? BASE_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? MAX_BACKOFF_MS;

    const tokenStatus = getAnalyticsTokenStatus(this.env);
    if (!tokenStatus.configured) {
      this.connectionState = 'NOT_CONFIGURED';
    }
    this.loadManifestFromStore();
  }

  private pushEvent(level: FeedDiagnosticEvent['level'], code: string, message: string): void {
    const safeMsg = redactSecret(message, this.env.UPSTOX_ANALYTICS_TOKEN);
    const ev: FeedDiagnosticEvent = {
      id: this.nextEventId++,
      timestamp: new Date().toISOString(),
      level,
      code,
      message: safeMsg,
    };
    this.diagnosticEvents.push(ev);
    if (this.diagnosticEvents.length > MAX_DIAGNOSTIC_EVENTS) {
      this.diagnosticEvents.splice(0, this.diagnosticEvents.length - MAX_DIAGNOSTIC_EVENTS);
    }
  }

  private setSafeError(rawMessage: string, code = 'FEED_ERROR'): void {
    const safe = redactSecret(rawMessage, this.env.UPSTOX_ANALYTICS_TOKEN);
    this.lastErrorSafe = safe;
    this.feedErrors += 1;
    this.pushEvent('error', code, safe);
  }

  loadManifestFromStore(): void {
    const { entries, report } = this.store.loadManifest();
    this.manifestByKey.clear();
    for (const entry of entries.slice(0, UPSTOX_MAX_LTPC_SUBSCRIPTIONS)) {
      if (entry.instrumentKey && !this.manifestByKey.has(entry.instrumentKey)) {
        this.manifestByKey.set(entry.instrumentKey, entry);
      }
    }
    if (report) {
      this.lastManifestGeneratedAt = report.generatedAt;
      this.lastManifestSourceUrl = report.sourceUrl ?? null;
      this.totalAvailableEquities = report.totalNorthManStocks;
      this.mappedInstrumentsCount = report.mappedInstruments;
    }
  }

  async initialize(): Promise<void> {
    await loadUpstoxProtoRoot();
    this.loadManifestFromStore();
    if (this.manifestByKey.size === 0) {
      // Do not hit network unexpectedly during tests or unconfigured startup
      const tokenStatus = getAnalyticsTokenStatus(this.env);
      if (!tokenStatus.configured) {
        this.connectionState = 'NOT_CONFIGURED';
      }
    }
  }

  private computeBackoffDelayMs(attempt: number): number {
    const exp = Math.min(this.maxBackoffMs, this.baseBackoffMs * Math.pow(2, Math.max(0, attempt - 1)));
    const jitter = Math.floor(Math.random() * Math.min(1000, exp * 0.25));
    return Math.min(this.maxBackoffMs, exp + jitter);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.leaderRetryTimer) {
      clearTimeout(this.leaderRetryTimer);
      this.leaderRetryTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.lockRenewTimer) {
      clearInterval(this.lockRenewTimer);
      this.lockRenewTimer = null;
    }
  }

  private scheduleLeaderRetry(): void {
    if (this.manualStop || this.leaderRetryTimer) return;
    this.leaderRetryTimer = setTimeout(() => {
      this.leaderRetryTimer = null;
      if (!this.manualStop && !this.ws) {
        void this.performConnect();
      }
    }, LEADER_RETRY_DELAY_MS);
    this.leaderRetryTimer.unref?.();
  }

  private startLockHeartbeat(): void {
    if (this.lockRenewTimer) clearInterval(this.lockRenewTimer);
    this.lockRenewTimer = setInterval(() => {
      const ok = this.store.renewLeaderLock(this.instanceId);
      if (!ok) {
        this.leaderLockHeld = false;
        this.pushEvent('warn', 'LEADER_LOST', 'Leader lock lease lost; stopping duplicate upstream connection.');
        void this.disconnectInternal(false);
        this.scheduleLeaderRetry();
      }
    }, LOCK_RENEW_INTERVAL_MS);
    this.lockRenewTimer.unref?.();
  }

  private startPingHeartbeat(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.lastPongAtMs = Date.now();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        if (this.lastPongAtMs !== null && Date.now() - this.lastPongAtMs > PONG_TIMEOUT_MS) {
          this.pushEvent('warn', 'WS_PONG_TIMEOUT', 'No pong received within 65s; terminating stale socket to trigger reconnect.');
          try {
            this.ws.terminate();
          } catch {
            // Close handler will reconnect
          }
          return;
        }
        try {
          this.ws.ping();
        } catch {
          // Close handler will trigger clean backoff reconnect
        }
      }
    }, PING_INTERVAL_MS);
    this.pingTimer.unref?.();
  }

  /**
   * Explicitly connects the private Upstox Market Data Feed V3 WebSocket.
   * Safe against concurrent calls and duplicate processes via leader lock.
   */
  async connect(): Promise<{ ok: boolean; state: ConnectionState; message: string }> {
    const tokenStatus = getAnalyticsTokenStatus(this.env);
    if (!tokenStatus.configured) {
      this.connectionState = 'NOT_CONFIGURED';
      return { ok: false, state: 'NOT_CONFIGURED', message: tokenStatus.message };
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return {
        ok: true,
        state: this.connectionState,
        message: 'Upstox private WebSocket V3 connection is already active.',
      };
    }

    this.manualStop = false;

    if (!this.connectPromise) {
      this.connectPromise = this.performConnect().finally(() => {
        this.connectPromise = null;
      });
    }
    await this.connectPromise;

    const ok =
      this.connectionState === 'CONNECTED' ||
      this.connectionState === 'CONNECTING' ||
      this.connectionState === 'AUTHENTICATING';

    return {
      ok,
      state: this.connectionState,
      message: ok
        ? 'Private Upstox Market Data Feed V3 connection initiated.'
        : this.lastErrorSafe ?? 'Unable to establish Upstox private feed connection.',
    };
  }

  private async performConnect(): Promise<void> {
    if (this.manualStop) return;

    // 1. Validate credentials
    const tokenStatus = getAnalyticsTokenStatus(this.env);
    if (!tokenStatus.configured) {
      this.connectionState = 'NOT_CONFIGURED';
      this.pushEvent('warn', 'TOKEN_MISSING', tokenStatus.message);
      return;
    }

    // 2. Acquire process/cluster leader lock (prevent duplicate competing feeds)
    const acquired = this.store.tryAcquireLeaderLock(this.instanceId);
    if (!acquired) {
      this.leaderLockHeld = false;
      this.connectionState = 'RECONNECTING';
      this.pushEvent(
        'warn',
        'LEADER_LOCK_HELD',
        `Another process instance currently holds the Upstox feed leader lock; retrying in ${Math.round(LEADER_RETRY_DELAY_MS / 1000)}s.`
      );
      this.scheduleLeaderRetry();
      return;
    }
    this.leaderLockHeld = true;
    this.startLockHeartbeat();

    // 3. Ensure persisted manifest is loaded and includes both NSE + BSE (up to 5,000 stocks)
    this.loadManifestFromStore();
    const needsBseUpgrade =
      this.manifestByKey.size > 0 &&
      this.manifestByKey.size < UPSTOX_MAX_LTPC_SUBSCRIPTIONS &&
      (!this.lastManifestSourceUrl || !this.lastManifestSourceUrl.includes('BSE.json.gz'));
    if (this.manifestByKey.size === 0 || needsBseUpgrade) {
      try {
        await this.masterService.refreshDailyMasterAndManifest(true);
        this.loadManifestFromStore();
      } catch (err) {
        this.setSafeError(
          `Instrument manifest preparation failed: ${(err as Error).message}`,
          'MANIFEST_ERROR'
        );
      }
    }

    // 4. Authorize via official Upstox V3 endpoint
    this.connectionState = this.reconnectAttempts > 0 ? 'RECONNECTING' : 'AUTHENTICATING';
    let authorizedUri: string;
    try {
      const auth = await this.authorizeFn({
        env: this.env,
        allowInsecureLocalTest: this.allowInsecureLocalTest,
      });
      authorizedUri = auth.authorizedRedirectUri;
      validateAuthorizedWebSocketUrl(authorizedUri, {
        allowInsecureLocalTest: this.allowInsecureLocalTest,
      });
    } catch (err) {
      const e = err as Error & { code?: string };
      this.setSafeError(e.message || 'Upstox authorization failed.', e.code ?? 'AUTH_ERROR');
      if (e.code === 'AUTH_FAILED' || e.code === 'TOKEN_MISSING') {
        this.connectionState = e.code === 'TOKEN_MISSING' ? 'NOT_CONFIGURED' : 'AUTH_FAILED';
        this.store.releaseLeaderLock(this.instanceId);
        this.leaderLockHeld = false;
        this.clearTimers();
        return;
      }
      this.scheduleReconnect();
      return;
    }

    // 5. Open WebSocket with official redirect support
    this.connectionState = 'CONNECTING';
    const sessionId = `upstox-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    this.sessionId = sessionId;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      try {
        const ws = new WebSocket(authorizedUri, {
          followRedirects: true,
          maxRedirects: 5,
          handshakeTimeout: 12_000,
        });
        this.ws = ws;

        ws.on('open', () => {
          if (this.ws !== ws) return;
          this.connectionState = 'CONNECTED';
          this.connectedSinceMs = Date.now();
          this.lastConnectedAt = new Date(this.connectedSinceMs).toISOString();
          this.reconnectAttempts = 0;
          this.lastErrorSafe = null;
          this.pushEvent('info', 'WS_CONNECTED', `Connected to Upstox V3 feed (session=${sessionId}).`);
          this.startPingHeartbeat();
          void this.restoreManifestSubscriptions();
          done();
        });

        ws.on('message', (data, isBinary) => {
          this.lastPongAtMs = Date.now();
          if (!isBinary) {
            // Upstox V3 market data stream is strictly binary Protobuf; record redacted preview for diagnostics
            this.invalidMessages += 1;
            const preview = Buffer.isBuffer(data)
              ? data.toString('utf8').slice(0, 120)
              : String(data).slice(0, 120);
            this.pushEvent(
              'warn',
              'NON_BINARY_FRAME',
              `Received unexpected non-binary WebSocket frame; ignored (${preview}).`
            );
            return;
          }
          const buf = Buffer.isBuffer(data)
            ? data
            : Array.isArray(data)
              ? Buffer.concat(data)
              : Buffer.from(data);
          this.enqueueIncomingBinary(buf);
        });

        ws.on('pong', () => {
          this.lastPongAtMs = Date.now();
        });

        ws.on('error', (err) => {
          this.setSafeError(
            `WebSocket error: ${err?.message || 'connection failure'}`,
            'WS_ERROR'
          );
          done();
        });

        ws.on('close', (code, reasonBuf) => {
          const reason = reasonBuf?.toString('utf8').slice(0, 120) || '';
          const isCurrentSocket = this.ws === ws;
          if (!isCurrentSocket) {
            return;
          }
          if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
          }
          this.ws = null;
          this.connectedSinceMs = null;
          this.subscribedKeys.clear();
          this.pushEvent(
            this.manualStop ? 'info' : 'warn',
            'WS_CLOSED',
            `WebSocket closed (code=${code}${reason ? `, reason=${reason}` : ''}).`
          );

          if (this.manualStop) {
            this.connectionState = 'STOPPED';
            this.store.releaseLeaderLock(this.instanceId);
            this.leaderLockHeld = false;
          } else {
            this.scheduleReconnect();
          }
          done();
        });
      } catch (err) {
        this.setSafeError(`Failed to initialize WebSocket: ${(err as Error).message}`, 'WS_INIT_ERROR');
        this.scheduleReconnect();
        done();
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.manualStop || this.reconnectTimer) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.connectionState = 'ERROR';
      this.pushEvent(
        'error',
        'RECONNECT_EXHAUSTED',
        `Reached max reconnect limit (${this.maxReconnectAttempts}). Manual reconnect required.`
      );
      this.store.releaseLeaderLock(this.instanceId);
      this.leaderLockHeld = false;
      this.clearTimers();
      return;
    }

    this.reconnectAttempts += 1;
    this.connectionState = 'RECONNECTING';
    const delayMs = this.computeBackoffDelayMs(this.reconnectAttempts);
    this.pushEvent(
      'info',
      'RECONNECT_SCHEDULED',
      `Scheduling reconnect attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${Math.round(delayMs / 1000)}s.`
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.performConnect();
    }, delayMs);
    this.reconnectTimer.unref?.();
  }

  /**
   * Restores the persisted <=5,000 LTPC manifest on initial connect and every reconnect.
   */
  private async restoreManifestSubscriptions(): Promise<void> {
    const keys = Array.from(this.manifestByKey.keys()).slice(0, UPSTOX_MAX_LTPC_SUBSCRIPTIONS);
    if (keys.length === 0) {
      this.pushEvent('warn', 'EMPTY_MANIFEST', 'No mapped instruments in persisted manifest yet.');
      return;
    }
    await this.subscribe(keys);
  }

  async subscribe(instrumentKeys: string[]): Promise<{ subscribed: number; rejected: number }> {
    const deduped = Array.from(
      new Set(instrumentKeys.map((k) => k.trim()).filter(Boolean))
    );
    const allowed = deduped.slice(0, UPSTOX_MAX_LTPC_SUBSCRIPTIONS);
    const rejected = deduped.length - allowed.length;

    if (rejected > 0) {
      this.subscriptionFailures += rejected;
      this.pushEvent(
        'warn',
        'SUB_LIMIT_CLAMPED',
        `Clamped subscription request to ${UPSTOX_MAX_LTPC_SUBSCRIPTIONS} LTPC limit (rejected ${rejected}).`
      );
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return { subscribed: 0, rejected: allowed.length + rejected };
    }

    if (allowed.length === 0) {
      return { subscribed: 0, rejected };
    }

    try {
      const msg = encodeUpstoxSubscriptionMessage(allowed, {
        guid: `nm-sub-${Date.now()}`,
        method: 'sub',
        mode: 'ltpc',
      });
      await new Promise<void>((resolve, reject) => {
        this.ws!.send(msg, (err) => (err ? reject(err) : resolve()));
      });
      for (const k of allowed) this.subscribedKeys.add(k);
      this.pushEvent(
        'info',
        'SUB_SENT',
        `Sent LTPC subscription for ${allowed.length} unique instruments.`
      );
      return { subscribed: allowed.length, rejected };
    } catch (err) {
      this.subscriptionFailures += allowed.length;
      this.setSafeError(`Subscription send failed: ${(err as Error).message}`, 'SUB_ERROR');
      return { subscribed: 0, rejected: allowed.length + rejected };
    }
  }

  async unsubscribe(instrumentKeys: string[]): Promise<void> {
    const deduped = Array.from(new Set(instrumentKeys.map((k) => k.trim()).filter(Boolean)));
    if (deduped.length === 0) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        const msg = encodeUpstoxSubscriptionMessage(deduped, {
          guid: `nm-unsub-${Date.now()}`,
          method: 'unsub',
          mode: 'ltpc',
        });
        this.ws.send(msg);
      } catch {
        // Ignore unsub error
      }
    }
    for (const k of deduped) this.subscribedKeys.delete(k);
  }

  private enqueueIncomingBinary(buf: Buffer): void {
    if (this.incomingQueue.length >= MAX_INCOMING_QUEUE_DEPTH) {
      // Backpressure guard: drop oldest buffered frame rather than growing heap unboundedly
      this.incomingQueue.shift();
      this.droppedBackpressureFrames += 1;
    }
    this.incomingQueue.push({ buf, receivedAtMs: Date.now() });
    if (!this.processingQueue) {
      void this.drainIncomingQueue();
    }
  }

  private async drainIncomingQueue(): Promise<void> {
    this.processingQueue = true;
    try {
      while (this.incomingQueue.length > 0) {
        const item = this.incomingQueue.shift()!;
        await this.processBinaryMessage(item.buf, item.receivedAtMs);
      }
    } finally {
      this.processingQueue = false;
    }
  }

  /**
   * Publicly testable binary processing pipeline:
   * 1. Decode Protobuf
   * 2. Validate instrument identity & numeric values
   * 3. Normalize into NorthMan contract (exact precision, absent fields null)
   * 4. Update bounded in-memory quote cache (zero DB writes)
   * 5. Queue throttled broadcast to authenticated private admin WS clients
   */
  async processBinaryMessage(buf: Buffer, receivedAtMs = Date.now()): Promise<number> {
    const startedNs = process.hrtime.bigint();
    try {
      const decoded = await this.decodeFn(buf);
      this.messagesReceived += 1;
      this.lastMessageReceivedAtMs = receivedAtMs;

      if (decoded.currentTsMs && decoded.currentTsMs > 0) {
        if (
          this.latestMarketDataTimestampMs === null ||
          decoded.currentTsMs > this.latestMarketDataTimestampMs
        ) {
          this.latestMarketDataTimestampMs = decoded.currentTsMs;
        }
      }

      if (decoded.type === 'market_info' || decoded.marketInfo) {
        this.marketInfoMessagesReceived += 1;
        if (decoded.marketInfo) {
          this.marketInfo = decoded.marketInfo;
        }
      }
      if (decoded.type === 'initial_feed') {
        this.initialSnapshotsReceived += 1;
      } else if (decoded.type === 'live_feed') {
        this.liveUpdatesReceived += 1;
      }

      if (decoded.rejectedEntries > 0) {
        this.invalidMessages += decoded.rejectedEntries;
      }

      const nseStatus = this.marketInfo?.segmentStatus?.NSE_EQ ?? null;
      const session = getIndianMarketSessionIST(new Date(receivedAtMs));
      const feedIso = decoded.currentTsMs ? new Date(decoded.currentTsMs).toISOString() : null;
      const receiptIso = new Date(receivedAtMs).toISOString();

      let accepted = 0;
      for (const entry of decoded.ltpcEntries) {
        const normalized = this.normalizeDecodedEntry(entry, {
          feedTimestamp: feedIso,
          feedTimestampMs: decoded.currentTsMs,
          receiptTimestamp: receiptIso,
          receiptTimestampMs: receivedAtMs,
          marketStatus: nseStatus,
          isMarketOpen: session.isOpenRegular,
        });
        if (!normalized) {
          this.invalidMessages += 1;
          continue;
        }
        const upsertResult = this.upsertBoundedQuote(normalized);
        if (upsertResult === 'updated') {
          this.enqueueDirtyBroadcastKey(normalized.instrumentKey);
          accepted += 1;
        }
      }

      const elapsedMs = Number(process.hrtime.bigint() - startedNs) / 1e6;
      this.latencyLastMs = Number(elapsedMs.toFixed(3));
      this.latencyTotalMs += elapsedMs;
      this.latencySamplesCount += 1;
      return accepted;
    } catch (err) {
      this.invalidMessages += 1;
      this.pushEvent(
        'warn',
        'PROTO_DECODE_ERROR',
        `Rejected invalid binary frame: ${(err as Error).message}`
      );
      return 0;
    }
  }

  private normalizeDecodedEntry(
    entry: DecodedLtpcEntry,
    ctx: {
      feedTimestamp: string | null;
      feedTimestampMs: number | null;
      receiptTimestamp: string;
      receiptTimestampMs: number;
      marketStatus: string | null;
      isMarketOpen: boolean;
    }
  ): NormalizedMarketQuote | null {
    const manifest = this.manifestByKey.get(entry.instrumentKey);
    // Reject unknown / unmapped instrument keys cleanly when a manifest is loaded
    if (this.manifestByKey.size > 0 && !manifest) {
      return null;
    }

    const prev = this.quoteCache.get(entry.instrumentKey);
    const ltp = entry.ltp ?? prev?.ltp ?? null;
    const previousClose = entry.cp ?? prev?.previousClose ?? null;
    const lastTradedTimeMs = entry.lttMs ?? prev?.lastTradedTimeMs ?? null;
    const lastTradedQuantity = entry.ltq ?? prev?.lastTradedQuantity ?? null;

    // Optional session-only fields: DO NOT carry stale IEP when unset on live tick unless still explicitly present
    const iep = entry.iep;
    const ctsVwap = entry.ctsVwap;

    const changeAbs =
      ltp !== null && previousClose !== null ? ltp - previousClose : null;
    const changePercent =
      changeAbs !== null && previousClose !== null && previousClose > 0
        ? (changeAbs / previousClose) * 100
        : null;

    const effectiveSourceTs = entry.lttMs ?? ctx.feedTimestampMs ?? null;
    const freshness = evaluateQuoteFreshness({
      sourceTimestampMs: effectiveSourceTs,
      receiptTimestampMs: ctx.receiptTimestampMs,
      isMarketOpen: ctx.isMarketOpen,
      isDelayedProvider: false,
      hasPrice: ltp !== null,
      nowMs: ctx.receiptTimestampMs,
      marketStatusCode: ctx.marketStatus,
    });

    return {
      instrumentKey: entry.instrumentKey,
      northmanStockId: manifest?.northmanStockId ?? entry.instrumentKey,
      symbol: manifest?.tradingSymbol ?? entry.instrumentKey.replace(/^NSE_EQ\|/, ''),
      companyName: manifest?.companyName ?? entry.instrumentKey,
      isin: manifest?.isin ?? null,
      exchange: manifest?.exchange ?? 'NSE',
      segment: manifest?.segment ?? 'NSE_EQ',
      ltp,
      lastTradedTimeMs,
      lastTradedQuantity,
      previousClose,
      iep,
      ctsVwap,
      changeAbs,
      changePercent,
      feedTimestamp: ctx.feedTimestamp,
      receiptTimestamp: ctx.receiptTimestamp,
      sessionId: this.sessionId,
      source: UPSTOX_SOURCE_ID,
      visibility: 'private',
      freshness,
      marketStatus: ctx.marketStatus,
    };
  }

  private upsertBoundedQuote(quote: NormalizedMarketQuote): 'updated' | 'ignored_stale' {
    const prev = this.quoteCache.get(quote.instrumentKey);
    if (prev && !this.shouldReplaceCachedQuote(prev, quote)) {
      return 'ignored_stale';
    }

    if (!prev && this.quoteCache.size >= MAX_QUOTE_CACHE_SIZE) {
      // Bounded cache eviction (oldest inserted key)
      const firstKey = this.quoteCache.keys().next().value;
      if (firstKey) {
        const evicted = this.quoteCache.get(firstKey);
        this.quoteCache.delete(firstKey);
        if (evicted?.isin) this.quotesByIsin.delete(evicted.isin.toUpperCase());
        if (evicted?.symbol) this.quotesBySymbol.delete(evicted.symbol.toUpperCase());
      }
    }
    this.quoteCache.set(quote.instrumentKey, quote);
    if (quote.isin) {
      this.quotesByIsin.set(quote.isin.toUpperCase(), quote);
    }
    if (quote.symbol) {
      this.quotesBySymbol.set(quote.symbol.toUpperCase(), quote);
    }
    this.updatedInstruments.add(quote.instrumentKey);
    return 'updated';
  }

  /**
   * Monotonic source-timestamp guard with explicit deterministic tie-breaking:
   * - Never overwrite a newer source timestamp with an older source timestamp.
   * - Missing incoming timestamp does not overwrite a quote that already has a source timestamp
   *   (unless the existing quote had no price).
   * - On equal source timestamps, prefer newer feedTimestamp, new non-null ltp/cp, or changed ltq/iep/ctsVwap.
   */
  private shouldReplaceCachedQuote(prev: NormalizedMarketQuote, next: NormalizedMarketQuote): boolean {
    if (prev.ltp === null && next.ltp !== null) return true;
    if (prev.ltp !== null && next.ltp === null) return false;

    const prevSourceMs =
      prev.lastTradedTimeMs && prev.lastTradedTimeMs > 0
        ? prev.lastTradedTimeMs
        : prev.feedTimestamp
          ? Date.parse(prev.feedTimestamp)
          : NaN;
    const nextSourceMs =
      next.lastTradedTimeMs && next.lastTradedTimeMs > 0
        ? next.lastTradedTimeMs
        : next.feedTimestamp
          ? Date.parse(next.feedTimestamp)
          : NaN;

    const prevValid = Number.isFinite(prevSourceMs) && prevSourceMs > 0;
    const nextValid = Number.isFinite(nextSourceMs) && nextSourceMs > 0;

    if (prevValid && !nextValid) return false;
    if (!prevValid && nextValid) return true;

    if (prevValid && nextValid) {
      if (nextSourceMs < prevSourceMs) return false;
      if (nextSourceMs > prevSourceMs) return true;
    }

    // Equal (or both absent) source timestamps: deterministic tie-break
    const prevFeedMs = prev.feedTimestamp ? Date.parse(prev.feedTimestamp) : NaN;
    const nextFeedMs = next.feedTimestamp ? Date.parse(next.feedTimestamp) : NaN;
    if (Number.isFinite(prevFeedMs) && Number.isFinite(nextFeedMs)) {
      if (nextFeedMs < prevFeedMs) return false;
      if (nextFeedMs > prevFeedMs) return true;
    }

    if (next.ltp !== prev.ltp || next.previousClose !== prev.previousClose) return true;
    if (next.lastTradedQuantity !== prev.lastTradedQuantity) return true;
    if (next.iep !== prev.iep || next.ctsVwap !== prev.ctsVwap) return true;
    if (next.freshness !== prev.freshness || next.marketStatus !== prev.marketStatus) return true;
    return false;
  }

  /**
   * Fair FIFO deduped enqueue:
   * - If a symbol is already queued, it keeps its FIFO position while quoteCache holds its latest price,
   *   preventing hot symbols from starving quieter symbols.
   * - Strictly bounded to MAX_QUOTE_CACHE_SIZE.
   */
  enqueueDirtyBroadcastKey(instrumentKey: string): void {
    const key = instrumentKey.trim();
    if (!key || this.dirtyBroadcastKeys.has(key)) return;
    if (this.dirtyBroadcastQueue.length >= MAX_QUOTE_CACHE_SIZE) {
      const dropped = this.dirtyBroadcastQueue.shift();
      if (dropped) this.dirtyBroadcastKeys.delete(dropped);
    }
    this.dirtyBroadcastKeys.add(key);
    this.dirtyBroadcastQueue.push(key);
  }

  /**
   * Drains up to `maxItems` keys from the head of the FIFO dirty queue.
   * Only drained keys are removed from `dirtyBroadcastKeys`; remaining keys stay queued
   * for subsequent broadcast cycles so no symbol is silently dropped.
   */
  drainDirtyBroadcastBatch(maxItems = BROADCAST_BATCH_SIZE): NormalizedMarketQuote[] {
    const limit = Math.max(1, Math.min(maxItems, MAX_QUOTE_CACHE_SIZE));
    const batch: NormalizedMarketQuote[] = [];
    while (batch.length < limit && this.dirtyBroadcastQueue.length > 0) {
      const key = this.dirtyBroadcastQueue.shift()!;
      this.dirtyBroadcastKeys.delete(key);
      const quote = this.quoteCache.get(key);
      if (quote) batch.push(quote);
    }
    return batch;
  }

  getPendingBroadcastCount(): number {
    return this.dirtyBroadcastQueue.length;
  }

  getBroadcastQuotesEmitted(): number {
    return this.broadcastQuotesEmitted;
  }

  /** Fast O(1) lookup of Upstox V3 quote by ISIN for public Terminal overlays. */
  getQuoteByIsin(isin: string | null | undefined): NormalizedMarketQuote | null {
    if (!isin) return null;
    const q = this.quotesByIsin.get(isin.trim().toUpperCase());
    return q && q.ltp !== null ? q : null;
  }

  /** Fast O(1) lookup of Upstox V3 quote by NSE/BSE trading symbol for public Terminal overlays. */
  getQuoteBySymbol(symbol: string | null | undefined): NormalizedMarketQuote | null {
    if (!symbol) return null;
    const clean = symbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
    const q = this.quotesBySymbol.get(clean);
    return q && q.ltp !== null ? q : null;
  }

  /** Resolves an Upstox V3 quote by ISIN first, then trading symbol. */
  getQuoteForStock(opts: {
    isin?: string | null;
    symbol?: string | null;
  }): NormalizedMarketQuote | null {
    return this.getQuoteByIsin(opts.isin) ?? this.getQuoteBySymbol(opts.symbol);
  }

  getQuoteCacheCount(): number {
    return this.quoteCache.size;
  }

  /** Lightweight summary used by Terminal endpoints to determine live vs delayed/closed status. */
  getFeedSummary(): {
    connectionState: ConnectionState;
    cacheSize: number;
    hasFreshLiveTicks: boolean;
    marketOpenIST: boolean;
    latestTimestamp: string | null;
  } {
    const session = getIndianMarketSessionIST();
    const nowMs = Date.now();
    const hasFreshLiveTicks =
      session.isOpenRegular &&
      this.connectionState === 'CONNECTED' &&
      this.lastMessageReceivedAtMs !== null &&
      nowMs - this.lastMessageReceivedAtMs <= 60_000 &&
      this.quoteCache.size > 0;
    return {
      connectionState: this.connectionState,
      cacheSize: this.quoteCache.size,
      hasFreshLiveTicks,
      marketOpenIST: session.isOpenRegular,
      latestTimestamp: this.latestMarketDataTimestampMs
        ? new Date(this.latestMarketDataTimestampMs).toISOString()
        : null,
    };
  }

  normalizeQuote(raw: unknown): NormalizedMarketQuote | null {
    if (!raw || typeof raw !== 'object') return null;
    const entry = raw as DecodedLtpcEntry;
    if (!entry.instrumentKey || typeof entry.instrumentKey !== 'string') return null;
    const now = Date.now();
    const session = getIndianMarketSessionIST(new Date(now));
    return this.normalizeDecodedEntry(entry, {
      feedTimestamp: new Date(now).toISOString(),
      feedTimestampMs: now,
      receiptTimestamp: new Date(now).toISOString(),
      receiptTimestampMs: now,
      marketStatus: this.marketInfo?.segmentStatus?.NSE_EQ ?? null,
      isMarketOpen: session.isOpenRegular,
    });
  }

  /**
   * Attaches a read-only WebSocket broadcast server at `/ws/market-data`
   * (and legacy alias `/ws/private/market-data`). Enforces origin allowlisting
   * and a bounded concurrent viewer limit.
   */
  attachPrivateWebSocketServer(httpServer: {
    on: (
      event: 'upgrade',
      listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
    ) => void;
  }): void {
    if (this.privateWss) return;
    this.privateWss = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (req, socket, head) => {
      const rawUrl = req.url ?? '';
      let parsed: URL;
      try {
        parsed = new URL(rawUrl, 'http://localhost');
      } catch {
        return;
      }
      if (parsed.pathname !== '/ws/market-data' && parsed.pathname !== '/ws/private/market-data') {
        return;
      }

      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const hostHeader =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : undefined) || req.headers.host;

      if (!isAllowedWebSocketOrigin(origin, hostHeader)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      if (this.privateClients.size >= MAX_VIEWER_WS_CLIENTS) {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      this.privateWss!.handleUpgrade(req, socket, head, (ws) => {
        this.privateWss!.emit('connection', ws, req);
      });
    });

    this.privateWss.on('connection', (ws) => {
      this.privateClients.add(ws);
      ws.send(
        JSON.stringify({
          type: 'status',
          payload: this.getDiagnosticsSnapshot(),
        })
      );
      ws.on('close', () => {
        this.privateClients.delete(ws);
      });
      ws.on('error', () => {
        this.privateClients.delete(ws);
      });
    });

    // Fair bounded batch push every 1s — drains only emitted keys, preserves all unsent keys for next cycles.
    this.privateBroadcastTimer = setInterval(() => {
      if (this.dirtyBroadcastQueue.length === 0) return;
      const openClients = Array.from(this.privateClients).filter(
        (client) => client.readyState === WebSocket.OPEN
      );
      if (openClients.length === 0) return;

      for (let b = 0; b < MAX_BROADCAST_BATCHES_PER_TICK; b += 1) {
        if (this.dirtyBroadcastQueue.length === 0) break;
        const batch = this.drainDirtyBroadcastBatch(BROADCAST_BATCH_SIZE);
        if (batch.length === 0) break;
        const msg = JSON.stringify({
          type: 'private_quotes_batch',
          quotes: batch,
          pendingKeys: this.dirtyBroadcastQueue.length,
          diagnostics: this.getDiagnosticsSnapshot(),
        });
        let sentToAny = false;
        for (const client of openClients) {
          if (client.readyState !== WebSocket.OPEN) continue;
          try {
            client.send(msg);
            sentToAny = true;
          } catch {
            this.privateClients.delete(client);
          }
        }
        if (sentToAny) {
          this.broadcastQuotesEmitted += batch.length;
        } else {
          // Re-enqueue unsent keys at front if every client dropped mid-cycle
          for (let i = batch.length - 1; i >= 0; i -= 1) {
            const k = batch[i].instrumentKey;
            if (!this.dirtyBroadcastKeys.has(k) && this.dirtyBroadcastQueue.length < MAX_QUOTE_CACHE_SIZE) {
              this.dirtyBroadcastKeys.add(k);
              this.dirtyBroadcastQueue.unshift(k);
            }
          }
          break;
        }
      }
    }, 1_000);
    this.privateBroadcastTimer.unref?.();
  }

  getConnectionStatus(): ConnectionState {
    return this.connectionState;
  }

  getLastUpdateTimestamp(): string | null {
    return this.latestMarketDataTimestampMs
      ? new Date(this.latestMarketDataTimestampMs).toISOString()
      : null;
  }

  detectFreshness(sourceTimestampMs: number | null, isMarketOpen: boolean): MarketQuoteFreshness {
    return evaluateQuoteFreshness({
      sourceTimestampMs,
      isMarketOpen,
      isDelayedProvider: false,
      hasPrice: sourceTimestampMs !== null,
      marketStatusCode: this.marketInfo?.segmentStatus?.NSE_EQ ?? null,
    });
  }

  async reconnect(): Promise<void> {
    await this.disconnectInternal(false);
    await this.connect();
  }

  private async disconnectInternal(isManual: boolean): Promise<void> {
    this.manualStop = isManual;
    this.clearTimers();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        ws.close(1000, isManual ? 'Manual shutdown' : 'Reconnecting');
      } catch {
        // Ignore close error
      }
    }
    this.connectedSinceMs = null;
    this.subscribedKeys.clear();
    if (isManual) {
      this.store.releaseLeaderLock(this.instanceId);
      this.leaderLockHeld = false;
      this.connectionState = getAnalyticsTokenStatus(this.env).configured
        ? 'STOPPED'
        : 'NOT_CONFIGURED';
      this.pushEvent('info', 'DISCONNECTED', 'Private Upstox feed stopped cleanly.');
    }
  }

  async disconnect(): Promise<void> {
    await this.disconnectInternal(true);
  }

  async shutdown(): Promise<void> {
    await this.disconnectInternal(true);
    this.masterService.stopDailyScheduler();
    if (this.privateBroadcastTimer) {
      clearInterval(this.privateBroadcastTimer);
      this.privateBroadcastTimer = null;
    }
    for (const c of this.privateClients) {
      try {
        c.close(1001, 'Server shutting down');
      } catch {
        // Ignore
      }
    }
    this.privateClients.clear();
    this.privateWss?.close();
    this.privateWss = null;
  }

  getHealth(): ProviderHealthStatus {
    const tokenStatus = getAnalyticsTokenStatus(this.env);
    const session = getIndianMarketSessionIST();
    return {
      providerId: this.providerId,
      providerName: this.providerName,
      visibility: 'private',
      configured: tokenStatus.configured,
      connectionState: this.connectionState,
      mode: 'ltpc-websocket-v3-protobuf',
      feedFreshnessDefault: session.isOpenRegular ? 'LIVE' : 'MARKET CLOSED',
      lastConnectedAt: this.lastConnectedAt,
      lastMessageAt: this.lastMessageReceivedAtMs
        ? new Date(this.lastMessageReceivedAtMs).toISOString()
        : null,
      lastError: this.lastErrorSafe,
      supportsStreaming: true,
      supportsBatchQuotes: false,
      notes: 'Strictly isolated for authenticated account-holder monitoring only. Never served on public Terminal endpoints.',
    };
  }

  getDiagnosticsSnapshot(): UpstoxFeedDiagnosticsSnapshot {
    const tokenStatus = getAnalyticsTokenStatus(this.env);
    const session = getIndianMarketSessionIST();
    const uptimeSeconds =
      this.connectionState === 'CONNECTED' && this.connectedSinceMs !== null
        ? Math.max(0, Math.floor((Date.now() - this.connectedSinceMs) / 1000))
        : 0;

    return {
      tokenConfigured: tokenStatus.configured,
      autoConnectEnabled: this.isAutoConnectEnabled(),
      leaderLockHeld: this.leaderLockHeld,
      leaderInstanceId: this.instanceId,
      sessionId: this.sessionId,
      connectionState: this.connectionState,
      feedMode: 'ltpc',
      maxSubscriptions: UPSTOX_MAX_LTPC_SUBSCRIPTIONS,
      lastConnectedAt: this.lastConnectedAt,
      uptimeSeconds,
      subscriptionStats: {
        totalAvailableEquities: this.totalAvailableEquities,
        mappedInstruments: this.mappedInstrumentsCount,
        selectedSubscriptions: this.manifestByKey.size,
        activeSubscriptions: this.subscribedKeys.size,
        unmappedInstruments: Math.max(0, this.totalAvailableEquities - this.mappedInstrumentsCount),
        subscriptionFailures: this.subscriptionFailures,
        manifestGeneratedAt: this.lastManifestGeneratedAt,
      },
      metrics: {
        messagesReceived: this.messagesReceived,
        initialSnapshotsReceived: this.initialSnapshotsReceived,
        liveUpdatesReceived: this.liveUpdatesReceived,
        marketInfoMessagesReceived: this.marketInfoMessagesReceived,
        instrumentsReceivingUpdates: this.updatedInstruments.size,
        latestMarketDataTimestamp: this.latestMarketDataTimestampMs
          ? new Date(this.latestMarketDataTimestampMs).toISOString()
          : null,
        backendProcessingLatencyMsAvg:
          this.latencySamplesCount > 0
            ? Number((this.latencyTotalMs / this.latencySamplesCount).toFixed(3))
            : null,
        backendProcessingLatencyMsLast: this.latencyLastMs,
        lastMessageReceivedAt: this.lastMessageReceivedAtMs
          ? new Date(this.lastMessageReceivedAtMs).toISOString()
          : null,
        reconnectAttempts: this.reconnectAttempts,
        invalidMessages: this.invalidMessages,
        droppedBackpressureFrames: this.droppedBackpressureFrames,
        feedErrors: this.feedErrors,
        lastErrorSafe: this.lastErrorSafe,
        queueDepth: this.incomingQueue.length,
        cacheSize: this.quoteCache.size,
        broadcastQuotesEmitted: this.broadcastQuotesEmitted,
        pendingBroadcastKeys: this.dirtyBroadcastQueue.length,
      },
      marketInfo: this.marketInfo,
      indianMarketOpenIST: session.isOpenRegular,
      recentEvents: this.diagnosticEvents.slice(-30).reverse(),
      isolationNotice:
        'Upstox Market Data Feed V3 (LTPC) powers live Indian stock prices across the NorthMan Terminal (up to 5,000 NSE & BSE equities) with Yahoo Finance fallback for uncovered stocks, charts, and fundamentals. Feed start/stop and manifest refresh controls remain administrator-only.',
    };
  }

  getPrivateQuotes(options?: {
    q?: string;
    freshness?: MarketQuoteFreshness | 'ALL';
    limit?: number;
  }): UpstoxPrivateQuotesResponse {
    const nowMs = Date.now();
    const session = getIndianMarketSessionIST(new Date(nowMs));
    const nseStatus = this.marketInfo?.segmentStatus?.NSE_EQ ?? null;
    const search = (options?.q ?? '').trim().toUpperCase();
    const filterFresh = options?.freshness ?? 'ALL';
    const limit = Math.min(200, Math.max(10, options?.limit ?? 100));

    const all = Array.from(this.quoteCache.values()).map((q) => {
      const effectiveTs = q.lastTradedTimeMs ?? (q.feedTimestamp ? Date.parse(q.feedTimestamp) : null);
      const freshness = evaluateQuoteFreshness({
        sourceTimestampMs: Number.isFinite(effectiveTs ?? NaN) ? effectiveTs : null,
        receiptTimestampMs: Date.parse(q.receiptTimestamp),
        isMarketOpen: session.isOpenRegular,
        isDelayedProvider: false,
        hasPrice: q.ltp !== null,
        nowMs,
        marketStatusCode: nseStatus ?? q.marketStatus ?? null,
      });
      return { ...q, freshness };
    });

    const filtered = all.filter((item) => {
      if (filterFresh !== 'ALL' && item.freshness !== filterFresh) return false;
      if (search) {
        const hay = `${item.symbol} ${item.companyName} ${item.isin ?? ''} ${item.instrumentKey}`.toUpperCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => (b.lastTradedTimeMs ?? 0) - (a.lastTradedTimeMs ?? 0));

    const marketStatusLabel: MarketQuoteFreshness = !session.isOpenRegular
      ? 'MARKET CLOSED'
      : this.connectionState === 'CONNECTED' && all.some((i) => i.freshness === 'LIVE')
        ? 'LIVE'
        : this.quoteCache.size > 0
          ? 'STALE'
          : 'UNAVAILABLE';

    return {
      totalCached: this.quoteCache.size,
      totalMatching: filtered.length,
      indianMarketOpenIST: session.isOpenRegular,
      marketStatusLabel,
      generatedAt: new Date(nowMs).toISOString(),
      items: filtered.slice(0, limit),
    };
  }

  private isAutoConnectEnabled(): boolean {
    return String(this.env.UPSTOX_AUTO_CONNECT ?? '').trim().toLowerCase() === 'true';
  }

  /**
   * Startup hook — connects automatically when UPSTOX_AUTO_CONNECT=true (case-insensitive, trimmed).
   */
  maybeAutoConnectOnStartup(): void {
    if (!this.isAutoConnectEnabled()) {
      console.log('[UpstoxV3] Auto-connect disabled (set UPSTOX_AUTO_CONNECT=true to start streaming automatically).');
      return;
    }
    const tokenStatus = getAnalyticsTokenStatus(this.env);
    if (!tokenStatus.configured) {
      this.pushEvent('warn', 'AUTO_CONNECT_SKIPPED', tokenStatus.message);
      console.warn('[UpstoxV3] Auto-connect skipped: UPSTOX_ANALYTICS_TOKEN is not configured.');
      return;
    }
    this.masterService.startDailyScheduler();
    void this.connect();
  }
}

export const upstoxFeedEngine = new UpstoxFeedEngine();
marketDataProviderRegistry.register(upstoxFeedEngine);
registerLiveQuoteProvider(upstoxFeedEngine);
