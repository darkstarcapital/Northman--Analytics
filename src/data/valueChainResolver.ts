import filingValueChainsRaw from './filingValueChains.json' with { type: 'json' };
import { buildIndustryValueChainProfile } from './industryValueChains.ts';
import {
  getSupplyChainForSymbol,
  type SupplyChainNode,
  type SupplyChainProfile,
  type ValueChainTier,
} from './supplyChain.ts';

/**
 * Single 3-Layer Value Chain Resolver for NorthMan Equity.
 *
 * Strict Priority Order:
 * 1. GOLD   (`Verified · FY25` / `Verified · FY25/FY26`) — hand-verified curated disclosures.
 * 2. SILVER (`From Filings`) — SEC EDGAR 10-K/20-F or NSE/BSE Annual Report extracted cache
 *    where EVERY edge includes a verified verbatim `sourceQuote`, `period`, and `filingUrl`.
 * 3. BRONZE (`Industry Model`) — dynamically generated from the 43-blueprint Industry + Country
 *    library using real `sector`, `industry`, and `country` metadata (zero fake named partners).
 */

export interface ValueChainStockInput {
  symbol: string;
  companyName: string;
  sector?: string | null;
  industry?: string | null;
  macroSector?: string | null;
  basicIndustry?: string | null;
  country?: string | null;
  description?: string | null;
  /** Optional override store strictly for unit tests or server-side preview */
  filingStoreOverride?: Record<string, SupplyChainProfile>;
}

export interface ResolvedValueChain {
  tier: ValueChainTier;
  tierLabel: string;
  tierShortLabel: string;
  tierDescription: string;
  profile: SupplyChainProfile;
  blueprintId?: string;
  matchedIndustry?: string;
}

const FILING_VALUE_CHAINS = filingValueChainsRaw as unknown as Record<string, SupplyChainProfile>;

function normalizeSymbol(symbol: string): string {
  return (symbol || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

/**
 * Strict Silver-tier runtime validator: rejects any cached filing record whose edges
 * lack a verbatim `sourceQuote`, `period`, or `filingUrl`.
 */
export function isValidFilingValueChain(record: unknown): record is SupplyChainProfile {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as Partial<SupplyChainProfile>;
  if (
    typeof candidate.symbol !== 'string' ||
    typeof candidate.companyName !== 'string' ||
    typeof candidate.reportingPeriod !== 'string' ||
    !Array.isArray(candidate.nodes) ||
    candidate.nodes.length === 0
  ) {
    return false;
  }

  const validEdges = candidate.nodes.every((node: Partial<SupplyChainNode>) => {
    if (!node || typeof node !== 'object') return false;
    return (
      typeof node.id === 'string' &&
      typeof node.name === 'string' &&
      (node.role === 'supplier' || node.role === 'customer') &&
      typeof node.whatIsTraded === 'string' &&
      typeof node.impactLine === 'string' &&
      typeof node.sourceQuote === 'string' &&
      node.sourceQuote.trim().length >= 20 &&
      typeof node.period === 'string' &&
      node.period.trim().length > 0 &&
      typeof node.filingUrl === 'string' &&
      /^https?:\/\//.test(node.filingUrl.trim())
    );
  });

  return validEdges;
}

export function getSilverFilingSymbols(
  store: Record<string, SupplyChainProfile> = FILING_VALUE_CHAINS
): string[] {
  return Object.keys(store).filter((k) => isValidFilingValueChain(store[k]));
}

export function getValueChainForStock(input: ValueChainStockInput): ResolvedValueChain {
  const cleanSymbol = normalizeSymbol(input.symbol);

  // Layer 1: GOLD — Hand-verified curated FY25/FY26 disclosures
  const gold = getSupplyChainForSymbol(cleanSymbol);
  if (gold) {
    const label = gold.tierBadgeLabel ?? `Verified · ${gold.reportingPeriod}`;
    return {
      tier: 'gold',
      tierLabel: label,
      tierShortLabel: label,
      tierDescription:
        'Hand-verified against public Annual Reports, Form 10-K/20-F filings, and supplier disclosures.',
      profile: {
        ...gold,
        tier: 'gold',
        tierBadgeLabel: label,
      },
    };
  }

  // Layer 2: SILVER — Cached filing-extracted JSON with verbatim quote validation
  const silverStore = input.filingStoreOverride ?? FILING_VALUE_CHAINS;
  const silverCandidate = silverStore[cleanSymbol];
  if (silverCandidate && isValidFilingValueChain(silverCandidate)) {
    const label = `From Filings · ${silverCandidate.reportingPeriod}`;
    return {
      tier: 'silver',
      tierLabel: label,
      tierShortLabel: 'From Filings',
      tierDescription:
        'Extracted from SEC EDGAR 10-K/20-F or NSE/BSE Annual Reports with verbatim source quotes on every edge.',
      profile: {
        ...silverCandidate,
        tier: 'silver',
        tierBadgeLabel: 'From Filings',
      },
    };
  }

  // Layer 3: BRONZE — Comprehensive Industry + Country Blueprint Library
  const bronze = buildIndustryValueChainProfile({
    symbol: cleanSymbol || input.symbol,
    companyName: input.companyName,
    country: input.country,
    sector: input.sector,
    industry: input.industry,
    macroSector: input.macroSector,
    basicIndustry: input.basicIndustry,
    description: input.description,
  });

  return {
    tier: 'bronze',
    tierLabel: 'Industry Model',
    tierShortLabel: 'Industry Model',
    tierDescription: `Modeled from the ${bronze.sectorLabel} blueprint using real sector, industry, and HQ-country metadata — no named vendor contracts inferred.`,
    profile: bronze,
    blueprintId: bronze.blueprintId,
    matchedIndustry: bronze.sectorLabel,
  };
}
