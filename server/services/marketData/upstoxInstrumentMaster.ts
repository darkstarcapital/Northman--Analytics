import zlib from 'node:zlib';
import crypto from 'node:crypto';
import type { IndianEquitySummary } from '../../../src/types/equity.ts';
import type {
  AllocationReport,
  AllocationTier,
  MappingAuditSummary,
  MappingDiffEntry,
  SubscriptionManifestEntry,
  UpstoxInstrumentMapping,
  UpstoxInstrumentRaw,
} from '../../../src/types/marketData.ts';
import { securityMaster } from '../securityMaster.ts';
import { UPSTOX_MAX_LTPC_SUBSCRIPTIONS } from './upstoxDecoder.ts';
import { getUpstoxPrivateStore, type UpstoxPrivateStore } from './upstoxStore.ts';

export const UPSTOX_NSE_BOD_URL =
  'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
export const UPSTOX_BSE_BOD_URL =
  'https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz';

// Active ordinary BSE equity series groups (explicitly excludes debt/G-sec/IMF: F, G, IF)
const ALLOWED_BSE_EQUITY_GROUPS = new Set([
  'A', 'B', 'X', 'XT', 'T', 'M', 'MT', 'MS', 'Z', 'ZP', 'P', 'E', 'R', 'TS',
]);

const NON_EQUITY_NAME_RE =
  /\b(etf|nifty bees|gold bees|silver bees|liquid bees|mutual fund|index fund|g-sec|treasury bill|ncd|bond|debenture|reit|invit)\b/i;

const SUSPENDED_STATUS_SET = new Set(['Suspended', 'Delisted']);
const BOD_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface IndexTierSets {
  nifty50: Set<string>;
  niftyNext50: Set<string>;
  nifty100: Set<string>;
  nifty200: Set<string>;
  nifty500: Set<string>;
}

/**
 * Normalizes company names strictly for controlled fallback matching + ambiguity checks.
 */
export function normalizeCompanyName(name: string): string {
  return name
    .toUpperCase()
    .replace(/\b(LIMITED|LTD|PVT|PRIVATE|INDIA|INDIAN|CORP|CORPORATION|CO|COMPANY|HOLDINGS|HOLDING|THE|OF|AND)\b/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function isOrdinaryEquityIsin(isin: string | undefined): boolean {
  if (!isin) return false;
  const clean = isin.trim().toUpperCase();
  if (!clean.startsWith('INE') || clean.length !== 12) return false;
  const kind = clean.slice(8, 10);
  // Exclude bonds/NCDs (07/08), warrants (13), rights/preference (14), REITs/InvITs (25/26)
  if (kind === '07' || kind === '08' || kind === '13' || kind === '14' || kind === '25' || kind === '26') {
    return false;
  }
  return true;
}

/**
 * Strictly filters Upstox Beginning-of-Day master entries to eligible active NSE EQ ordinary equities.
 * Excludes F&O, ETFs, mutual funds, bonds, SME series, surveillance-only/suspended classes, etc.
 */
export function filterEligibleNseEquities(rawInstruments: UpstoxInstrumentRaw[]): {
  eligible: UpstoxInstrumentRaw[];
  excludedCount: number;
  duplicateInstrumentKeyCount: number;
} {
  const seenKeys = new Set<string>();
  const eligible: UpstoxInstrumentRaw[] = [];
  let excludedCount = 0;
  let duplicateInstrumentKeyCount = 0;

  for (const item of rawInstruments) {
    const exchange = item.exchange?.trim().toUpperCase();
    const segment = item.segment?.trim().toUpperCase();
    const instrumentType = item.instrument_type?.trim().toUpperCase();
    const instrumentKey = item.instrument_key?.trim();
    const tradingSymbol = item.trading_symbol?.trim().toUpperCase();
    const name = item.name?.trim();
    const isin = item.isin?.trim().toUpperCase();
    const secType = item.security_type?.trim().toUpperCase();

    if (
      exchange !== 'NSE' ||
      segment !== 'NSE_EQ' ||
      instrumentType !== 'EQ' ||
      !instrumentKey ||
      !instrumentKey.startsWith('NSE_EQ|') ||
      !tradingSymbol ||
      !name ||
      !isOrdinaryEquityIsin(isin)
    ) {
      excludedCount += 1;
      continue;
    }

    // Security classification guard when Upstox publishes security_type
    if (secType && secType !== 'NORMAL' && secType !== 'EQ' && secType !== 'EQUITY') {
      excludedCount += 1;
      continue;
    }

    if (NON_EQUITY_NAME_RE.test(name)) {
      excludedCount += 1;
      continue;
    }

    if (seenKeys.has(instrumentKey)) {
      duplicateInstrumentKeyCount += 1;
      continue;
    }
    seenKeys.add(instrumentKey);

    eligible.push({
      ...item,
      exchange,
      segment,
      instrument_type: instrumentType,
      instrument_key: instrumentKey,
      trading_symbol: tradingSymbol,
      name,
      isin,
    });
  }

  return { eligible, excludedCount, duplicateInstrumentKeyCount };
}

/**
 * Strictly filters Upstox Beginning-of-Day BSE master entries to eligible active BSE_EQ ordinary equities.
 * Excludes debt/G-sec/IMF groups (F, G, IF), ETFs, mutual funds, bonds, REITs, InvITs, etc.
 */
export function filterEligibleBseEquities(rawInstruments: UpstoxInstrumentRaw[]): {
  eligible: UpstoxInstrumentRaw[];
  excludedCount: number;
  duplicateInstrumentKeyCount: number;
} {
  const seenKeys = new Set<string>();
  const eligible: UpstoxInstrumentRaw[] = [];
  let excludedCount = 0;
  let duplicateInstrumentKeyCount = 0;

  for (const item of rawInstruments) {
    const exchange = item.exchange?.trim().toUpperCase();
    const segment = item.segment?.trim().toUpperCase();
    const instrumentType = item.instrument_type?.trim().toUpperCase();
    const instrumentKey = item.instrument_key?.trim();
    const tradingSymbol = item.trading_symbol?.trim().toUpperCase();
    const name = item.name?.trim();
    const isin = item.isin?.trim().toUpperCase();

    if (
      exchange !== 'BSE' ||
      segment !== 'BSE_EQ' ||
      !instrumentType ||
      !ALLOWED_BSE_EQUITY_GROUPS.has(instrumentType) ||
      !instrumentKey ||
      !instrumentKey.startsWith('BSE_EQ|') ||
      !tradingSymbol ||
      !name ||
      !isOrdinaryEquityIsin(isin)
    ) {
      excludedCount += 1;
      continue;
    }

    if (NON_EQUITY_NAME_RE.test(name)) {
      excludedCount += 1;
      continue;
    }

    if (seenKeys.has(instrumentKey)) {
      duplicateInstrumentKeyCount += 1;
      continue;
    }
    seenKeys.add(instrumentKey);

    eligible.push({
      ...item,
      exchange,
      segment,
      instrument_type: instrumentType,
      instrument_key: instrumentKey,
      trading_symbol: tradingSymbol,
      name,
      isin,
    });
  }

  return { eligible, excludedCount, duplicateInstrumentKeyCount };
}

/**
 * Pure deterministic mapping engine between NorthMan's stock universe and eligible Upstox NSE_EQ + BSE_EQ instruments.
 * Priority:
 * 1. Exact ISIN match (`exact_isin`) — NSE_EQ preferred for dual-listed equities, BSE_EQ fills BSE-only & uncovered equities
 * 2. Verified exchange + trading_symbol match (`verified_symbol`)
 * 3. Controlled normalized company-name fallback (`name_fallback`) with strict ambiguity rejection -> `manual_review`
 */
export function buildInstrumentMappings(params: {
  northmanStocks: IndianEquitySummary[];
  rawUpstoxInstruments: UpstoxInstrumentRaw[];
  rawUpstoxBseInstruments?: UpstoxInstrumentRaw[];
  previousMappings?: UpstoxInstrumentMapping[];
  sourceUrl?: string;
  nowIso?: string;
}): {
  mappings: UpstoxInstrumentMapping[];
  audit: MappingAuditSummary;
} {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const sourceUrl = params.sourceUrl ?? UPSTOX_NSE_BOD_URL;

  const { eligible, excludedCount, duplicateInstrumentKeyCount } = filterEligibleNseEquities(
    params.rawUpstoxInstruments
  );
  const bseFiltered =
    params.rawUpstoxBseInstruments && params.rawUpstoxBseInstruments.length > 0
      ? filterEligibleBseEquities(params.rawUpstoxBseInstruments)
      : { eligible: [] as UpstoxInstrumentRaw[], excludedCount: 0, duplicateInstrumentKeyCount: 0 };

  // Build lookup indexes over eligible Upstox NSE_EQ and BSE_EQ entries separately (NSE always takes priority)
  const buildIndexes = (items: UpstoxInstrumentRaw[]) => {
    const isinMap = new Map<string, UpstoxInstrumentRaw[]>();
    const symMap = new Map<string, UpstoxInstrumentRaw[]>();
    const nameMap = new Map<string, UpstoxInstrumentRaw[]>();
    for (const inst of items) {
      const isin = inst.isin!;
      const sym = inst.trading_symbol!;
      const norm = normalizeCompanyName(inst.name!);

      const isinList = isinMap.get(isin);
      if (isinList) isinList.push(inst);
      else isinMap.set(isin, [inst]);

      const symList = symMap.get(sym);
      if (symList) symList.push(inst);
      else symMap.set(sym, [inst]);

      if (norm.length >= 4) {
        const nameList = nameMap.get(norm);
        if (nameList) nameList.push(inst);
        else nameMap.set(norm, [inst]);
      }
    }
    return { isinMap, symMap, nameMap };
  };

  const nseIdx = buildIndexes(eligible);
  const bseIdx = buildIndexes(bseFiltered.eligible);

  const mappings: UpstoxInstrumentMapping[] = [];
  const usedInstrumentKeys = new Set<string>();

  let mappedByExactIsin = 0;
  let mappedByVerifiedSymbol = 0;
  let mappedByNameFallback = 0;
  let manualReviewCount = 0;
  let unmappedCount = 0;
  let suspendedCount = 0;
  let duplicateCount = duplicateInstrumentKeyCount + bseFiltered.duplicateInstrumentKeyCount;
  const manualReviewSample: MappingAuditSummary['manualReviewSample'] = [];

  const attemptMatch = (
    idx: {
      isinMap: Map<string, UpstoxInstrumentRaw[]>;
      symMap: Map<string, UpstoxInstrumentRaw[]>;
      nameMap: Map<string, UpstoxInstrumentRaw[]>;
    },
    isin: string,
    sym: string,
    normName: string
  ): {
    chosen: UpstoxInstrumentRaw | null;
    confidence: UpstoxInstrumentMapping['mappingConfidence'];
    reviewReason?: string;
  } => {
    let chosen: UpstoxInstrumentRaw | null = null;
    let confidence: UpstoxInstrumentMapping['mappingConfidence'] = 'unmapped';
    let reviewReason: string | undefined;

    // 1. Exact ISIN match
    const isinMatches = idx.isinMap.get(isin) ?? [];
    if (isinMatches.length === 1) {
      chosen = isinMatches[0];
      confidence = 'exact_isin';
    } else if (isinMatches.length > 1) {
      reviewReason = `Ambiguous ISIN match: ${isinMatches.length} Upstox instruments share ISIN ${isin}`;
      confidence = 'manual_review';
    }

    // 2. Verified exchange + trading_symbol match (only if ISIN had zero hits)
    if (!chosen && confidence !== 'manual_review' && sym) {
      const symMatches = idx.symMap.get(sym) ?? [];
      if (symMatches.length === 1) {
        const candidate = symMatches[0];
        if (candidate.isin && candidate.isin !== isin) {
          confidence = 'manual_review';
          reviewReason = `Symbol ${sym} matched ${candidate.instrument_key} but ISIN differs (${isin} vs ${candidate.isin})`;
        } else {
          chosen = candidate;
          confidence = 'verified_symbol';
        }
      } else if (symMatches.length > 1) {
        confidence = 'manual_review';
        reviewReason = `Ambiguous symbol match: ${symMatches.length} Upstox instruments share ${sym}`;
      }
    }

    // 3. Controlled company-name fallback with strict ambiguity rejection
    if (!chosen && confidence !== 'manual_review' && normName.length >= 6) {
      const nameMatches = idx.nameMap.get(normName) ?? [];
      if (nameMatches.length === 1) {
        const candidate = nameMatches[0];
        if (candidate.isin && candidate.isin !== isin) {
          confidence = 'manual_review';
          reviewReason = `Name fallback candidate ${candidate.trading_symbol} has different ISIN (${candidate.isin} vs ${isin})`;
        } else {
          chosen = candidate;
          confidence = 'name_fallback';
        }
      } else if (nameMatches.length > 1) {
        confidence = 'manual_review';
        reviewReason = `Ambiguous company name fallback: ${nameMatches.length} candidates match "${normName}"`;
      }
    }

    return { chosen, confidence, reviewReason };
  };

  for (const stock of params.northmanStocks) {
    const northmanStockId = stock.isin;
    const isin = stock.isin.trim().toUpperCase();
    const nseSym = (stock.nseSymbol ?? '').trim().toUpperCase();
    const bseSym = (stock.bseSymbol ?? stock.primarySymbol ?? '').trim().toUpperCase();
    const sym = (nseSym || stock.primarySymbol || bseSym).trim().toUpperCase();
    const normName = normalizeCompanyName(stock.name);
    const adv =
      typeof stock.price === 'number' &&
      Number.isFinite(stock.price) &&
      stock.price > 0 &&
      typeof stock.volume === 'number' &&
      Number.isFinite(stock.volume) &&
      stock.volume > 0
        ? stock.price * stock.volume
        : null;

    if (SUSPENDED_STATUS_SET.has(stock.listingStatus)) {
      suspendedCount += 1;
      mappings.push({
        northmanStockId,
        isin,
        tradingSymbol: sym,
        companyName: stock.name,
        instrumentKey: '',
        exchange: stock.exchanges === 'BSE' ? 'BSE' : 'NSE',
        segment: stock.exchanges === 'BSE' ? 'BSE_EQ' : 'NSE_EQ',
        instrumentStatus: 'suspended',
        mappingConfidence: 'unmapped',
        lastVerifiedAt: nowIso,
        reviewReason: `Excluded due to listingStatus=${stock.listingStatus}`,
        avgDailyTradedValue: adv,
      });
      continue;
    }

    const isNseListed = stock.exchanges === 'NSE' || stock.exchanges === 'Both' || Boolean(stock.nseSymbol);
    const isBseListed = stock.exchanges === 'BSE' || stock.exchanges === 'Both' || Boolean(stock.bseSymbol);

    let result: {
      chosen: UpstoxInstrumentRaw | null;
      confidence: UpstoxInstrumentMapping['mappingConfidence'];
      reviewReason?: string;
    } = { chosen: null, confidence: 'unmapped' };

    // Prefer NSE_EQ for dual-listed / NSE equities
    if (isNseListed) {
      result = attemptMatch(nseIdx, isin, nseSym || sym, normName);
    }

    // Fall back to BSE_EQ for BSE-only equities or NSE equities not in Upstox NSE_EQ
    if (!result.chosen && result.confidence !== 'manual_review' && isBseListed && bseFiltered.eligible.length > 0) {
      result = attemptMatch(bseIdx, isin, bseSym, normName);
    }

    const { chosen, confidence, reviewReason } = result;

    if (chosen) {
      const key = chosen.instrument_key!;
      if (usedInstrumentKeys.has(key)) {
        duplicateCount += 1;
        manualReviewCount += 1;
        if (manualReviewSample.length < 30) {
          manualReviewSample.push({
            northmanStockId,
            isin,
            tradingSymbol: sym,
            companyName: stock.name,
            reason: `Duplicate Upstox instrument_key ${key} already assigned to another NorthMan stock`,
          });
        }
        mappings.push({
          northmanStockId,
          isin,
          tradingSymbol: sym,
          companyName: stock.name,
          instrumentKey: '',
          exchange: 'NSE',
          segment: 'NSE_EQ',
          instrumentStatus: 'excluded',
          mappingConfidence: 'manual_review',
          lastVerifiedAt: nowIso,
          reviewReason: `Duplicate instrument_key ${key}`,
          avgDailyTradedValue: adv,
        });
        continue;
      }

      usedInstrumentKeys.add(key);
      if (confidence === 'exact_isin') mappedByExactIsin += 1;
      else if (confidence === 'verified_symbol') mappedByVerifiedSymbol += 1;
      else if (confidence === 'name_fallback') mappedByNameFallback += 1;

      mappings.push({
        northmanStockId,
        isin,
        tradingSymbol: chosen.trading_symbol ?? sym,
        companyName: stock.name,
        instrumentKey: key,
        exchange: chosen.exchange ?? 'NSE',
        segment: chosen.segment ?? 'NSE_EQ',
        instrumentStatus: 'active',
        mappingConfidence: confidence,
        lastVerifiedAt: nowIso,
        avgDailyTradedValue: adv,
      });
    } else if (confidence === 'manual_review') {
      manualReviewCount += 1;
      if (manualReviewSample.length < 30) {
        manualReviewSample.push({
          northmanStockId,
          isin,
          tradingSymbol: sym,
          companyName: stock.name,
          reason: reviewReason ?? 'Requires manual verification',
        });
      }
      mappings.push({
        northmanStockId,
        isin,
        tradingSymbol: sym,
        companyName: stock.name,
        instrumentKey: '',
        exchange: 'NSE',
        segment: 'NSE_EQ',
        instrumentStatus: 'excluded',
        mappingConfidence: 'manual_review',
        lastVerifiedAt: nowIso,
        reviewReason,
        avgDailyTradedValue: adv,
      });
    } else {
      unmappedCount += 1;
    }
  }

  // Compute diff vs previous mapping snapshot (new, renamed, suspended, removed)
  const diffEntries: MappingDiffEntry[] = [];
  let newCount = 0;
  let renamedCount = 0;
  let diffSuspendedCount = 0;
  let removedCount = 0;

  if (params.previousMappings && params.previousMappings.length > 0) {
    const prevById = new Map(params.previousMappings.map((m) => [m.northmanStockId, m]));
    const currById = new Map(mappings.map((m) => [m.northmanStockId, m]));

    for (const curr of mappings) {
      const prev = prevById.get(curr.northmanStockId);
      if (!prev) {
        newCount += 1;
        if (diffEntries.length < 40) {
          diffEntries.push({
            kind: 'new',
            isin: curr.isin,
            instrumentKey: curr.instrumentKey || undefined,
            tradingSymbol: curr.tradingSymbol,
            currentValue: curr.instrumentKey,
            detectedAt: nowIso,
          });
        }
        continue;
      }
      if (prev.tradingSymbol !== curr.tradingSymbol && curr.tradingSymbol) {
        renamedCount += 1;
        if (diffEntries.length < 40) {
          diffEntries.push({
            kind: 'renamed',
            isin: curr.isin,
            instrumentKey: curr.instrumentKey || undefined,
            tradingSymbol: curr.tradingSymbol,
            previousValue: prev.tradingSymbol,
            currentValue: curr.tradingSymbol,
            detectedAt: nowIso,
          });
        }
      }
      if (prev.instrumentStatus !== 'suspended' && curr.instrumentStatus === 'suspended') {
        diffSuspendedCount += 1;
        if (diffEntries.length < 40) {
          diffEntries.push({
            kind: 'suspended',
            isin: curr.isin,
            tradingSymbol: curr.tradingSymbol,
            previousValue: prev.instrumentStatus,
            currentValue: curr.instrumentStatus,
            detectedAt: nowIso,
          });
        }
      }
    }

    for (const prev of params.previousMappings) {
      if (!currById.has(prev.northmanStockId)) {
        removedCount += 1;
        if (diffEntries.length < 40) {
          diffEntries.push({
            kind: 'removed',
            isin: prev.isin,
            instrumentKey: prev.instrumentKey || undefined,
            tradingSymbol: prev.tradingSymbol,
            previousValue: prev.instrumentKey,
            detectedAt: nowIso,
          });
        }
      }
    }
  }

  return {
    mappings,
    audit: {
      generatedAt: nowIso,
      sourceUrl,
      totalRawInstruments:
        params.rawUpstoxInstruments.length + (params.rawUpstoxBseInstruments?.length ?? 0),
      eligibleEquityInstruments: eligible.length + bseFiltered.eligible.length,
      excludedNonEquityInstruments: excludedCount + bseFiltered.excludedCount,
      mappedByExactIsin,
      mappedByVerifiedSymbol,
      mappedByNameFallback,
      manualReviewCount,
      unmappedCount,
      suspendedCount,
      duplicateCount,
      diffs: {
        newCount,
        renamedCount,
        suspendedCount: diffSuspendedCount,
        removedCount,
        sample: diffEntries,
      },
      manualReviewSample,
    },
  };
}

/**
 * Deterministic priority allocation up to max 5,000 LTPC instruments:
 * 1. Nifty 50 constituents
 * 2. Nifty Next 50 constituents
 * 3. Remaining Nifty 100 constituents
 * 4. Remaining Nifty 200 constituents
 * 5. Remaining Nifty 500 constituents
 * 6. Other eligible NSE equities ranked by available average daily traded value / liquidity
 * 7. Fallback deterministic ordering when liquidity data is unavailable (explicitly disclosed!)
 */
export function buildSubscriptionManifest(params: {
  mappings: UpstoxInstrumentMapping[];
  indexTiers: IndexTierSets;
  totalNorthManStocks: number;
  audit: MappingAuditSummary;
  maxSubscriptions?: number;
  nowIso?: string;
}): {
  entries: SubscriptionManifestEntry[];
  report: AllocationReport;
} {
  const maxAllowed = Math.min(
    UPSTOX_MAX_LTPC_SUBSCRIPTIONS,
    params.maxSubscriptions ?? UPSTOX_MAX_LTPC_SUBSCRIPTIONS
  );
  const nowIso = params.nowIso ?? new Date().toISOString();

  const activeCandidates = params.mappings.filter(
    (m) =>
      m.instrumentStatus === 'active' &&
      Boolean(m.instrumentKey) &&
      (m.mappingConfidence === 'exact_isin' ||
        m.mappingConfidence === 'verified_symbol' ||
        m.mappingConfidence === 'name_fallback')
  );

  // Deduplicate by instrumentKey
  const uniqueByKey = new Map<string, UpstoxInstrumentMapping>();
  let extraDuplicates = 0;
  for (const m of activeCandidates) {
    if (uniqueByKey.has(m.instrumentKey)) {
      extraDuplicates += 1;
      continue;
    }
    uniqueByKey.set(m.instrumentKey, m);
  }

  const tierOf = (m: UpstoxInstrumentMapping): { tier: AllocationTier; rank: number; reason: string } => {
    const sym = m.tradingSymbol.toUpperCase();
    const isin = m.isin.toUpperCase();
    const hit = (set: Set<string>) => set.has(sym) || set.has(isin);

    if (hit(params.indexTiers.nifty50)) {
      return { tier: 'NIFTY_50', rank: 1, reason: 'Nifty 50 constituent (Tier 1)' };
    }
    if (hit(params.indexTiers.niftyNext50)) {
      return { tier: 'NIFTY_NEXT_50', rank: 2, reason: 'Nifty Next 50 constituent (Tier 2)' };
    }
    if (hit(params.indexTiers.nifty100)) {
      return { tier: 'NIFTY_100', rank: 3, reason: 'Nifty 100 constituent (Tier 3)' };
    }
    if (hit(params.indexTiers.nifty200)) {
      return { tier: 'NIFTY_200', rank: 4, reason: 'Nifty 200 constituent (Tier 4)' };
    }
    if (hit(params.indexTiers.nifty500)) {
      return { tier: 'NIFTY_500', rank: 5, reason: 'Nifty 500 constituent (Tier 5)' };
    }
    if (typeof m.avgDailyTradedValue === 'number' && Number.isFinite(m.avgDailyTradedValue) && m.avgDailyTradedValue > 0) {
      return {
        tier: 'LIQUIDITY_RANKED',
        rank: 6,
        reason: 'Ranked by available daily traded value (Tier 6)',
      };
    }
    return {
      tier: 'UNIVERSE_FALLBACK',
      rank: 7,
      reason: 'Fallback deterministic NSE equity order (liquidity data unavailable)',
    };
  };

  const ranked = Array.from(uniqueByKey.values()).map((m) => {
    const t = tierOf(m);
    return { mapping: m, ...t };
  });

  ranked.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const liqA = a.mapping.avgDailyTradedValue ?? -1;
    const liqB = b.mapping.avgDailyTradedValue ?? -1;
    if (liqA !== liqB) return liqB - liqA;
    // Deterministic tie-breaker: symbol ascending
    return a.mapping.tradingSymbol.localeCompare(b.mapping.tradingSymbol);
  });

  const selected = ranked.slice(0, maxAllowed);
  const tierCounts: Record<AllocationTier, number> = {
    NIFTY_50: 0,
    NIFTY_NEXT_50: 0,
    NIFTY_100: 0,
    NIFTY_200: 0,
    NIFTY_500: 0,
    LIQUIDITY_RANKED: 0,
    UNIVERSE_FALLBACK: 0,
  };

  const entries: SubscriptionManifestEntry[] = selected.map((item) => {
    tierCounts[item.tier] += 1;
    return {
      northmanStockId: item.mapping.northmanStockId,
      instrumentKey: item.mapping.instrumentKey,
      isin: item.mapping.isin,
      tradingSymbol: item.mapping.tradingSymbol,
      companyName: item.mapping.companyName,
      exchange: item.mapping.exchange,
      segment: item.mapping.segment,
      tier: item.tier,
      tierRank: item.rank,
      liquidityValue: item.mapping.avgDailyTradedValue ?? null,
      selectionReason: item.reason,
      mappingConfidence: item.mapping.mappingConfidence,
    };
  });

  const hash = crypto
    .createHash('sha256')
    .update(entries.map((e) => e.instrumentKey).join(','))
    .digest('hex')
    .slice(0, 12);

  const report: AllocationReport = {
    manifestVersion: `${nowIso.slice(0, 10)}-${hash}`,
    generatedAt: nowIso,
    feedMode: 'ltpc',
    maxAllowedSubscriptions: UPSTOX_MAX_LTPC_SUBSCRIPTIONS,
    totalNorthManStocks: params.totalNorthManStocks,
    eligibleUpstoxInstruments: params.audit.eligibleEquityInstruments,
    mappedInstruments: uniqueByKey.size,
    selectedSubscriptions: entries.length,
    remainingInstruments: Math.max(0, params.totalNorthManStocks - entries.length),
    mappingFailures: params.audit.unmappedCount + params.audit.manualReviewCount,
    suspendedInstruments: params.audit.suspendedCount,
    duplicateInstruments: params.audit.duplicateCount + extraDuplicates,
    manualReviewInstruments: params.audit.manualReviewCount,
    tierCounts,
    fallbackSelectionCount: tierCounts.UNIVERSE_FALLBACK,
    fallbackDisclosure:
      tierCounts.UNIVERSE_FALLBACK > 0
        ? `${tierCounts.UNIVERSE_FALLBACK} instruments lacked real-time traded-value data during allocation and were filled deterministically by NSE trading symbol after all index & liquidity-ranked tiers.`
        : 'All selected instruments were prioritized via official Nifty index tiers and available daily traded value.',
    sourceUrl: params.audit.sourceUrl,
  };

  return { entries, report };
}

function parseNseIndexCsv(csvText: string): Set<string> {
  const out = new Set<string>();
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return out;
  const headers = lines[0].split(',').map((h) => h.replace(/"/g, '').trim().toLowerCase());
  const symIdx = headers.findIndex((h) => h.includes('symbol'));
  const isinIdx = headers.findIndex((h) => h.includes('isin'));
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.replace(/"/g, '').trim().toUpperCase());
    if (symIdx >= 0 && cols[symIdx] && !cols[symIdx].startsWith('DUMMY')) {
      out.add(cols[symIdx]);
    }
    if (isinIdx >= 0 && cols[isinIdx]) {
      out.add(cols[isinIdx]);
    }
  }
  return out;
}

async function fetchNseTierCsv(slug: string): Promise<Set<string>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`https://nsearchives.nseindia.com/content/indices/${slug}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: controller.signal,
    });
    if (!res.ok) return new Set();
    return parseNseIndexCsv(await res.text());
  } catch {
    return new Set();
  } finally {
    clearTimeout(timer);
  }
}

export class UpstoxInstrumentMasterService {
  private store: UpstoxPrivateStore;
  private refreshPromise: Promise<{ report: AllocationReport; audit: MappingAuditSummary }> | null =
    null;
  private dailyTimer: NodeJS.Timeout | null = null;

  constructor(store?: UpstoxPrivateStore) {
    this.store = store ?? getUpstoxPrivateStore();
  }

  async fetchIndexTiers(): Promise<IndexTierSets> {
    const [nifty50, niftyNext50, nifty100, nifty200, nifty500] = await Promise.all([
      fetchNseTierCsv('ind_nifty50list.csv'),
      fetchNseTierCsv('ind_niftynext50list.csv'),
      fetchNseTierCsv('ind_nifty100list.csv'),
      fetchNseTierCsv('ind_nifty200list.csv'),
      fetchNseTierCsv('ind_nifty500list.csv'),
    ]);
    return { nifty50, niftyNext50, nifty100, nifty200, nifty500 };
  }

  async fetchOfficialUpstoxNseMaster(): Promise<UpstoxInstrumentRaw[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(UPSTOX_NSE_BOD_URL, {
        headers: { 'User-Agent': 'NorthMan-Analytics/1.0' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Upstox NSE instrument master returned HTTP ${res.status}.`);
      }
      const compressed = Buffer.from(await res.arrayBuffer());
      const jsonStr = zlib.gunzipSync(compressed).toString('utf8');
      const parsed = JSON.parse(jsonStr);
      if (!Array.isArray(parsed)) {
        throw new Error('Upstox NSE instrument master payload was not a JSON array.');
      }
      return parsed as UpstoxInstrumentRaw[];
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchOfficialUpstoxBseMaster(): Promise<UpstoxInstrumentRaw[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(UPSTOX_BSE_BOD_URL, {
        headers: { 'User-Agent': 'NorthMan-Analytics/1.0' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Upstox BSE instrument master returned HTTP ${res.status}.`);
      }
      const compressed = Buffer.from(await res.arrayBuffer());
      const jsonStr = zlib.gunzipSync(compressed).toString('utf8');
      const parsed = JSON.parse(jsonStr);
      if (!Array.isArray(parsed)) {
        throw new Error('Upstox BSE instrument master payload was not a JSON array.');
      }
      return parsed as UpstoxInstrumentRaw[];
    } finally {
      clearTimeout(timer);
    }
  }

  getPersistedManifest() {
    return this.store.loadManifest();
  }

  getPersistedMappings(): UpstoxInstrumentMapping[] {
    return this.store.loadMappings();
  }

  async refreshDailyMasterAndManifest(force = false): Promise<{
    report: AllocationReport;
    audit: MappingAuditSummary;
  }> {
    if (!force) {
      const lastRefresh = this.store.getMeta('last_bod_refresh_at');
      const existing = this.store.loadManifest();
      const hasBseCoverage = Boolean(existing.report?.sourceUrl?.includes('BSE.json.gz'));
      if (
        lastRefresh &&
        existing.report &&
        existing.audit &&
        existing.entries.length > 0 &&
        hasBseCoverage &&
        Date.now() - Date.parse(lastRefresh) < BOD_REFRESH_INTERVAL_MS
      ) {
        return { report: existing.report, audit: existing.audit };
      }
    }

    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      await securityMaster.ensureInitialized();
      const northmanStocks = securityMaster.getAllRecords();
      const previousMappings = this.store.loadMappings();

      const [rawUpstoxInstruments, bseResult, indexTiers] = await Promise.all([
        this.fetchOfficialUpstoxNseMaster(),
        this.fetchOfficialUpstoxBseMaster().catch(() => [] as UpstoxInstrumentRaw[]),
        this.fetchIndexTiers(),
      ]);

      const sourceUrl =
        bseResult.length > 0
          ? `${UPSTOX_NSE_BOD_URL} + ${UPSTOX_BSE_BOD_URL}`
          : UPSTOX_NSE_BOD_URL;

      const { mappings, audit } = buildInstrumentMappings({
        northmanStocks,
        rawUpstoxInstruments,
        rawUpstoxBseInstruments: bseResult,
        previousMappings,
        sourceUrl,
      });

      const { entries, report } = buildSubscriptionManifest({
        mappings,
        indexTiers,
        totalNorthManStocks: northmanStocks.length,
        audit,
      });

      this.store.saveMappings(mappings);
      this.store.saveManifest(entries, report, audit);

      return { report, audit };
    })().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  startDailyScheduler(): void {
    if (this.dailyTimer) return;
    this.dailyTimer = setInterval(() => {
      void this.refreshDailyMasterAndManifest(false).catch(() => {
        // Controlled silent retry on next daily window; admin monitor shows last refresh timestamp
      });
    }, BOD_REFRESH_INTERVAL_MS);
    this.dailyTimer.unref?.();
  }

  stopDailyScheduler(): void {
    if (this.dailyTimer) {
      clearInterval(this.dailyTimer);
      this.dailyTimer = null;
    }
  }
}

export const upstoxInstrumentMaster = new UpstoxInstrumentMasterService();
