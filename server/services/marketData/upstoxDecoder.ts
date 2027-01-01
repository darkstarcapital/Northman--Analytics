import path from 'node:path';
import { fileURLToPath } from 'node:url';
import protobuf from 'protobufjs';
import type {
  UpstoxMarketStatusSummary,
} from '../../../src/types/marketData.ts';

export const UPSTOX_MAX_LTPC_SUBSCRIPTIONS = 5000;
export const UPSTOX_SOURCE_ID = 'upstox-v3-ltpc';

const __dir = path.dirname(fileURLToPath(import.meta.url));
export const OFFICIAL_PROTO_PATH = path.resolve(__dir, '../../proto/MarketDataFeedV3.proto');

const FEED_TYPE_NAMES: Record<number, 'initial_feed' | 'live_feed' | 'market_info'> = {
  0: 'initial_feed',
  1: 'live_feed',
  2: 'market_info',
};

const MARKET_STATUS_NAMES: Record<number, string> = {
  0: 'PRE_OPEN_START',
  1: 'PRE_OPEN_END',
  2: 'NORMAL_OPEN',
  3: 'NORMAL_CLOSE',
  4: 'CLOSING_START',
  5: 'CLOSING_END',
};

export interface DecodedLtpcEntry {
  instrumentKey: string;
  ltp: number | null;
  lttMs: number | null;
  ltq: number | null;
  cp: number | null;
  iep: number | null;
  ctsVwap: number | null;
  requestMode: string | null;
}

export interface DecodedFeedResponse {
  type: 'initial_feed' | 'live_feed' | 'market_info' | 'unknown';
  currentTsMs: number | null;
  marketInfo: UpstoxMarketStatusSummary | null;
  ltpcEntries: DecodedLtpcEntry[];
  rejectedEntries: number;
}

let cachedRootPromise: Promise<protobuf.Root> | null = null;
let cachedFeedResponseType: protobuf.Type | null = null;

export async function loadUpstoxProtoRoot(): Promise<protobuf.Root> {
  if (!cachedRootPromise) {
    cachedRootPromise = protobuf.load(OFFICIAL_PROTO_PATH).then((root) => {
      cachedFeedResponseType = root.lookupType(
        'com.upstox.marketdatafeederv3udapi.rpc.proto.FeedResponse'
      );
      return root;
    });
  }
  return cachedRootPromise;
}

export async function getFeedResponseType(): Promise<protobuf.Type> {
  if (cachedFeedResponseType) return cachedFeedResponseType;
  await loadUpstoxProtoRoot();
  if (!cachedFeedResponseType) {
    throw new Error('Failed to load FeedResponse message type from MarketDataFeedV3.proto.');
  }
  return cachedFeedResponseType;
}

/**
 * Safely extracts an int64 field from protobufjs (number, Long, string, or absent).
 * Returns `null` when absent — never coerces missing optional values to `0`.
 */
function parseOptionalInt64(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof raw === 'object' && typeof (raw as { toNumber?: () => number }).toNumber === 'function') {
    const n = (raw as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Safely extracts a bare proto3 `double` field ONLY when explicitly present on the decoded wire object.
 * Preserves full floating-point precision (never rounds).
 */
function parseOptionalFiniteDouble(raw: unknown, allowZero = false): number | null {
  if (raw === undefined || raw === null) return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  if (!allowZero && n <= 0) return null;
  return n;
}

/**
 * Safely extracts a `google.protobuf.DoubleValue` wrapper field (`iep`, `ctsVwap`).
 * Absent wrapper decodes as `null` — never `0`.
 */
function parseDoubleValueWrapper(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'object') {
    const inner = (raw as { value?: unknown }).value;
    if (inner === undefined || inner === null) return null;
    const n = Number(inner);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseStatusInfoMap(
  rawMap: unknown
): Record<string, { status: string; updatedTime: number | null }> {
  const out: Record<string, { status: string; updatedTime: number | null }> = {};
  if (!rawMap || typeof rawMap !== 'object') return out;
  for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const obj = v as { status?: unknown; updatedTime?: unknown };
    out[k] = {
      status: typeof obj.status === 'string' ? obj.status : 'UNKNOWN',
      updatedTime: parseOptionalInt64(obj.updatedTime),
    };
  }
  return out;
}

/**
 * Decodes a binary Upstox Market Data Feed V3 WebSocket message using the official `.proto` schema.
 * Note: Uses `defaults: false` so absent optional fields are NEVER fabricated as zero.
 */
export async function decodeUpstoxFeedResponse(
  payload: Buffer | Uint8Array | ArrayBuffer
): Promise<DecodedFeedResponse> {
  const buf =
    payload instanceof Uint8Array
      ? payload
      : new Uint8Array(payload);

  if (buf.byteLength === 0) {
    throw new Error('Empty binary WebSocket message.');
  }

  const FeedResponse = await getFeedResponseType();
  const decodedMsg = FeedResponse.decode(buf);
  const obj = FeedResponse.toObject(decodedMsg, {
    defaults: false,
    longs: String,
    enums: Number,
    arrays: true,
    objects: false,
  }) as {
    type?: number;
    currentTs?: unknown;
    marketInfo?: {
      segmentStatus?: Record<string, number>;
      casMarketStatus?: Record<string, unknown>;
      preOpenSessionStatus?: Record<string, unknown>;
      expiringIndexStatus?: Record<string, unknown>;
    };
    feeds?: Record<
      string,
      {
        requestMode?: number;
        ltpc?: Record<string, unknown>;
        fullFeed?: {
          marketFF?: { ltpc?: Record<string, unknown> };
          indexFF?: { ltpc?: Record<string, unknown> };
        };
        firstLevelWithGreeks?: { ltpc?: Record<string, unknown> };
      }
    >;
  };

  const rawType = typeof obj.type === 'number' ? obj.type : 0;
  // In proto3 with defaults: false, initial_feed (0) is omitted on the wire.
  // Distinguish pure market_info messages when type === 2.
  const type: DecodedFeedResponse['type'] =
    FEED_TYPE_NAMES[rawType] ?? 'unknown';

  const currentTsMs = parseOptionalInt64(obj.currentTs);

  let marketInfo: UpstoxMarketStatusSummary | null = null;
  if (obj.marketInfo) {
    const segOut: Record<string, string> = {};
    if (obj.marketInfo.segmentStatus) {
      for (const [seg, code] of Object.entries(obj.marketInfo.segmentStatus)) {
        segOut[seg] = MARKET_STATUS_NAMES[Number(code)] ?? String(code);
      }
    }
    marketInfo = {
      segmentStatus: segOut,
      casMarketStatus: parseStatusInfoMap(obj.marketInfo.casMarketStatus),
      preOpenSessionStatus: parseStatusInfoMap(obj.marketInfo.preOpenSessionStatus),
      expiringIndexStatus: parseStatusInfoMap(obj.marketInfo.expiringIndexStatus),
      updatedAt: currentTsMs ? new Date(currentTsMs).toISOString() : new Date().toISOString(),
    };
  }

  const ltpcEntries: DecodedLtpcEntry[] = [];
  let rejectedEntries = 0;

  if (obj.feeds && typeof obj.feeds === 'object') {
    for (const [instrumentKey, feed] of Object.entries(obj.feeds)) {
      if (!instrumentKey || typeof instrumentKey !== 'string' || !feed || typeof feed !== 'object') {
        rejectedEntries += 1;
        continue;
      }

      const ltpc =
        feed.ltpc ??
        feed.fullFeed?.marketFF?.ltpc ??
        feed.fullFeed?.indexFF?.ltpc ??
        feed.firstLevelWithGreeks?.ltpc;

      if (!ltpc || typeof ltpc !== 'object') {
        rejectedEntries += 1;
        continue;
      }

      const hasLtpKey = Object.prototype.hasOwnProperty.call(ltpc, 'ltp');
      const hasCpKey = Object.prototype.hasOwnProperty.call(ltpc, 'cp');
      const hasLttKey = Object.prototype.hasOwnProperty.call(ltpc, 'ltt');
      const hasLtqKey = Object.prototype.hasOwnProperty.call(ltpc, 'ltq');
      const hasIepKey = Object.prototype.hasOwnProperty.call(ltpc, 'iep');
      const hasCtsVwapKey = Object.prototype.hasOwnProperty.call(ltpc, 'ctsVwap');

      // Validate explicit numeric fields (reject negative/NaN/Infinity prices; treat 0 as unset/null on pre-open snapshots)
      const rawLtp = hasLtpKey ? parseOptionalFiniteDouble(ltpc.ltp, true) : null;
      const rawCp = hasCpKey ? parseOptionalFiniteDouble(ltpc.cp, true) : null;

      if ((hasLtpKey && (rawLtp === null || rawLtp < 0)) || (hasCpKey && (rawCp === null || rawCp < 0))) {
        rejectedEntries += 1;
        continue;
      }

      const ltp = rawLtp !== null && rawLtp > 0 ? rawLtp : null;
      const cp = rawCp !== null && rawCp > 0 ? rawCp : null;

      const lttMs = hasLttKey ? parseOptionalInt64(ltpc.ltt) : null;
      const ltq = hasLtqKey ? parseOptionalInt64(ltpc.ltq) : null;
      if (ltq !== null && ltq < 0) {
        rejectedEntries += 1;
        continue;
      }

      const iep = hasIepKey ? parseDoubleValueWrapper(ltpc.iep) : null;
      const ctsVwap = hasCtsVwapKey ? parseDoubleValueWrapper(ltpc.ctsVwap) : null;

      // Reject negative optional prices
      if ((iep !== null && iep < 0) || (ctsVwap !== null && ctsVwap < 0)) {
        rejectedEntries += 1;
        continue;
      }

      const modeName =
        feed.requestMode === undefined
          ? 'ltpc'
          : feed.requestMode === 0
            ? 'ltpc'
            : feed.requestMode === 1
              ? 'full_d5'
              : feed.requestMode === 2
                ? 'option_greeks'
                : feed.requestMode === 3
                  ? 'full_d30'
                  : 'unknown';

      ltpcEntries.push({
        instrumentKey,
        ltp,
        lttMs,
        ltq,
        cp,
        iep,
        ctsVwap,
        requestMode: modeName,
      });
    }
  }

  return {
    type,
    currentTsMs,
    marketInfo,
    ltpcEntries,
    rejectedEntries,
  };
}

/**
 * Encodes the official Upstox V3 binary WebSocket subscription request message.
 * Strictly enforces `mode: 'ltpc'`, deduplication, and the 5,000-instrument limit.
 */
export function encodeUpstoxSubscriptionMessage(
  instrumentKeys: string[],
  options?: {
    guid?: string;
    method?: 'sub' | 'unsub';
    mode?: 'ltpc';
  }
): Buffer {
  const mode = options?.mode ?? 'ltpc';
  if (mode !== 'ltpc') {
    throw new Error(`Unsupported feed mode "${mode}". Private engine permits LTPC mode only.`);
  }

  const deduped = Array.from(
    new Set(
      instrumentKeys
        .map((k) => (typeof k === 'string' ? k.trim() : ''))
        .filter(Boolean)
    )
  );

  if (deduped.length === 0) {
    throw new Error('Subscription list cannot be empty.');
  }

  if (deduped.length > UPSTOX_MAX_LTPC_SUBSCRIPTIONS) {
    throw new Error(
      `Subscription count (${deduped.length}) exceeds official Upstox LTPC limit of ${UPSTOX_MAX_LTPC_SUBSCRIPTIONS}.`
    );
  }

  const payload = {
    guid: options?.guid ?? `nm-${Date.now()}`,
    method: options?.method ?? 'sub',
    data: {
      mode: 'ltpc',
      instrumentKeys: deduped,
    },
  };

  return Buffer.from(JSON.stringify(payload), 'utf8');
}
