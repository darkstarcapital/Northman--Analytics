/**
 * Provider-independent Financial Data Tool Registry, Security Validator,
 * Gemini/Groq Schema Translators, and Deterministic Retrieval-First Engine.
 *
 * Policy invariants:
 * - Zero duplicate market-data providers: wraps existing NorthMan services only.
 * - Read-only, allowlisted, schema-validated, timeout-guarded execution.
 * - Never executes arbitrary SQL, URLs, shell commands, or DB mutations.
 * - Both Gemini and Groq consume the exact same canonical tool registry.
 */
import type { FunctionDeclaration } from '@google/genai';
import type { AiPageContext } from '../../src/types/northmanAi.ts';
import { sanitizeUntrustedText } from '../../src/utils/northmanAiMath.ts';
import { searchAllAssetClasses } from './multiAssetSearchService.ts';
import { withTimeout } from './aiProviders/types.ts';
import {
  NORTHMAN_TOOL_DECLARATIONS,
  executeNorthManTool,
  type CollectedResearchArtifacts,
} from './northmanAiTools.ts';

export type CanonicalToolName =
  | 'search_security'
  | 'get_stock_quote'
  | 'get_historical_prices'
  | 'get_company_fundamentals'
  | 'get_market_status'
  | 'get_market_movers'
  | 'get_index_data'
  | 'get_company_news'
  | 'get_mutual_fund_data'
  | 'get_etf_data'
  | 'get_ipo_research'
  | 'get_riskray_analysis'
  | 'get_shark_lens_data'
  | 'get_macro_and_yield_curves'
  | 'get_debt_security_and_valuation'
  | 'compare_mutual_funds'
  | 'analyze_research_portfolio'
  | 'build_verified_comparison_chart';

export interface InternalToolDefinition {
  name: CanonicalToolName;
  underlyingName: string;
  description: string;
  jsonSchema: {
    type: 'object';
    properties: Record<string, { type: string; description?: string; items?: Record<string, unknown> }>;
    required?: string[];
  };
  dataSource: string;
  timeoutMs: number;
  readOnly: true;
  permissionScope: 'public_guest';
  maxResultBytes: number;
}

export interface GroqToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * Maps canonical spec names to existing NorthMan backend tool handlers.
 */
const CANONICAL_TO_UNDERLYING: Record<string, string> = {
  search_security: 'resolve_instrument',
  get_stock_quote: 'get_security_quote',
  get_historical_prices: 'get_price_history_and_technicals',
  get_company_fundamentals: 'get_company_fundamentals_and_peers',
  get_market_status: 'get_current_market_status',
  get_market_movers: 'get_sector_performance_and_movers',
  get_index_data: 'get_market_indices',
  get_company_news: 'search_financial_news',
  get_mutual_fund_data: 'get_mutual_fund_dossier',
  get_etf_data: 'get_etf_dossier',
  get_ipo_research: 'get_ipo_research',
  get_riskray_analysis: 'get_riskray_assessment',
  get_shark_lens_data: 'get_shark_lens_intelligence',
  // Legacy names remain accepted transparently for backwards compatibility
  resolve_instrument: 'resolve_instrument',
  get_security_quote: 'get_security_quote',
  get_price_history_and_technicals: 'get_price_history_and_technicals',
  get_company_fundamentals_and_peers: 'get_company_fundamentals_and_peers',
  get_current_market_status: 'get_current_market_status',
  get_sector_performance_and_movers: 'get_sector_performance_and_movers',
  get_market_indices: 'get_market_indices',
  search_financial_news: 'search_financial_news',
  get_mutual_fund_dossier: 'get_mutual_fund_dossier',
  get_etf_dossier: 'get_etf_dossier',
  get_riskray_assessment: 'get_riskray_assessment',
  get_shark_lens_intelligence: 'get_shark_lens_intelligence',
  get_macro_and_yield_curves: 'get_macro_and_yield_curves',
  get_debt_security_and_valuation: 'get_debt_security_and_valuation',
  compare_mutual_funds: 'compare_mutual_funds',
  analyze_research_portfolio: 'analyze_research_portfolio',
  build_verified_comparison_chart: 'build_verified_comparison_chart',
};

const TOOL_SOURCE_MAP: Record<CanonicalToolName, string> = {
  search_security: 'NorthMan Unified Security Master',
  get_stock_quote: 'NSE/BSE Security Master + Yahoo Finance',
  get_historical_prices: 'Yahoo Finance Historical OHLCV + Technical Engine',
  get_company_fundamentals: 'Company Research / SEC EDGAR / Yahoo Finance',
  get_market_status: 'Exchange Session Clock (IST / ET / UTC)',
  get_market_movers: 'NorthMan Heatmap & Breadth Engine',
  get_index_data: 'NorthMan Indices & Benchmark Engine',
  get_company_news: 'LiveMint / Economic Times Public RSS',
  get_mutual_fund_data: 'AMFI Official NAV Feed',
  get_etf_data: 'Exchange Quote + AMFI Official NAV',
  get_ipo_research: 'SEBI Public Issues / NorthMan IPO SQLite Library',
  get_riskray_analysis: 'NorthMan RiskRay Framework (read-only)',
  get_shark_lens_data: 'Shark Lens Disclosures (SEC 13F / Form 4 / India)',
  get_macro_and_yield_curves: 'RBI Policy / US Treasury Curve / FX Engine',
  get_debt_security_and_valuation: 'NorthMan Fixed Income DCF Engine',
  compare_mutual_funds: 'AMFI Official NAV Feed',
  analyze_research_portfolio: 'NorthMan Deterministic Portfolio Engine',
  build_verified_comparison_chart: 'Verified Session Data Chart Renderer',
};

const UNDERLYING_TO_CANONICAL: Record<string, CanonicalToolName> = {
  resolve_instrument: 'search_security',
  get_security_quote: 'get_stock_quote',
  get_price_history_and_technicals: 'get_historical_prices',
  get_company_fundamentals_and_peers: 'get_company_fundamentals',
  get_current_market_status: 'get_market_status',
  get_sector_performance_and_movers: 'get_market_movers',
  get_market_indices: 'get_index_data',
  search_financial_news: 'get_company_news',
  get_mutual_fund_dossier: 'get_mutual_fund_data',
  get_etf_dossier: 'get_etf_data',
  get_ipo_research: 'get_ipo_research',
  get_riskray_assessment: 'get_riskray_analysis',
  get_shark_lens_intelligence: 'get_shark_lens_data',
  get_macro_and_yield_curves: 'get_macro_and_yield_curves',
  get_debt_security_and_valuation: 'get_debt_security_and_valuation',
  compare_mutual_funds: 'compare_mutual_funds',
  analyze_research_portfolio: 'analyze_research_portfolio',
  build_verified_comparison_chart: 'build_verified_comparison_chart',
};

function convertGeminiTypeToJsonSchemaType(rawType: unknown): string {
  const s = String(rawType ?? 'string').toLowerCase();
  if (s.includes('integer')) return 'integer';
  if (s.includes('number')) return 'number';
  if (s.includes('boolean')) return 'boolean';
  if (s.includes('array')) return 'array';
  if (s.includes('object')) return 'object';
  return 'string';
}

function buildJsonSchemaFromGeminiParams(params: unknown): InternalToolDefinition['jsonSchema'] {
  const p = (params ?? {}) as {
    properties?: Record<string, { type?: unknown; description?: string; items?: { type?: unknown; properties?: Record<string, unknown>; required?: string[] } }>;
    required?: string[];
  };
  const props: InternalToolDefinition['jsonSchema']['properties'] = {};
  for (const [key, spec] of Object.entries(p.properties ?? {})) {
    const typeStr = convertGeminiTypeToJsonSchemaType(spec?.type);
    const out: { type: string; description?: string; items?: Record<string, unknown> } = {
      type: typeStr,
    };
    if (spec?.description) out.description = spec.description;
    if (typeStr === 'array' && spec?.items) {
      const itemType = convertGeminiTypeToJsonSchemaType(spec.items.type);
      if (itemType === 'object' && spec.items.properties) {
        out.items = {
          type: 'object',
          properties: Object.fromEntries(
            Object.entries(spec.items.properties).map(([ik, iv]) => {
              const ivObj = iv as { type?: unknown; description?: string };
              return [
                ik,
                {
                  type: convertGeminiTypeToJsonSchemaType(ivObj?.type),
                  ...(ivObj?.description ? { description: ivObj.description } : {}),
                },
              ];
            })
          ),
          ...(Array.isArray(spec.items.required) ? { required: spec.items.required } : {}),
        };
      } else {
        out.items = { type: itemType };
      }
    }
    props[key] = out;
  }
  return {
    type: 'object',
    properties: props,
    ...(Array.isArray(p.required) && p.required.length > 0 ? { required: p.required } : {}),
  };
}

export const NORTHMAN_TOOL_REGISTRY: InternalToolDefinition[] = NORTHMAN_TOOL_DECLARATIONS.map((decl) => {
  const canonicalName = UNDERLYING_TO_CANONICAL[decl.name ?? ''] ?? ('search_security' as CanonicalToolName);
  return {
    name: canonicalName,
    underlyingName: decl.name ?? canonicalName,
    description: decl.description ?? '',
    jsonSchema: buildJsonSchemaFromGeminiParams(decl.parameters),
    dataSource: TOOL_SOURCE_MAP[canonicalName] ?? 'NorthMan Backend Service',
    timeoutMs: canonicalName === 'get_company_fundamentals' || canonicalName === 'get_historical_prices' ? 12_000 : 8_000,
    readOnly: true,
    permissionScope: 'public_guest',
    maxResultBytes: 24_000,
  };
});

const REGISTRY_BY_CANONICAL = new Map(NORTHMAN_TOOL_REGISTRY.map((t) => [t.name, t]));

/** Provider Translator 1: Gemini FunctionDeclarations */
export function toGeminiFunctionDeclarations(): FunctionDeclaration[] {
  return NORTHMAN_TOOL_DECLARATIONS;
}

/** Provider Translator 2: Groq / OpenAI-compatible tool definitions (subset kept crisp for token budget) */
export function toGroqToolDefinitions(excludeNames: Set<string> = new Set()): GroqToolDefinition[] {
  return NORTHMAN_TOOL_REGISTRY
    .filter((t) => !excludeNames.has(t.name) && t.name !== 'build_verified_comparison_chart')
    .map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description.slice(0, 320),
        parameters: t.jsonSchema,
      },
    }));
}

function truncateToolPayload(payload: Record<string, unknown>, maxBytes: number): Record<string, unknown> {
  try {
    const raw = JSON.stringify(payload);
    if (raw.length <= maxBytes) return payload;
    // Keep high-signal top-level fields and trim long arrays deterministically
    const trimmed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload)) {
      if (Array.isArray(v) && v.length > 6) {
        trimmed[k] = v.slice(0, 6);
        trimmed[`${k}Truncated`] = true;
      } else if (typeof v === 'string' && v.length > 1500) {
        trimmed[k] = v.slice(0, 1500) + '…';
      } else {
        trimmed[k] = v;
      }
    }
    return trimmed;
  } catch {
    return { error: 'Tool payload serialization failed.' };
  }
}

/**
 * Safe, allowlisted, timeout-guarded execution entrypoint used by BOTH Gemini and Groq
 * and by deterministic retrieval-first pre-fetch.
 */
export async function executeRegisteredTool(
  requestedName: string,
  callId: string,
  rawArgs: unknown,
  artifacts: CollectedResearchArtifacts
): Promise<Record<string, unknown>> {
  const cleanName = sanitizeUntrustedText(requestedName, 64);
  const underlying = CANONICAL_TO_UNDERLYING[cleanName];
  if (!underlying) {
    artifacts.toolTraces.push({
      callId,
      toolName: cleanName,
      argsSummary: '{}',
      status: 'error',
      dataStatus: 'UNAVAILABLE',
      latencyMs: 0,
    });
    return { error: `Tool "${cleanName}" is not in the approved read-only allowlist.` };
  }

  const safeArgs: Record<string, unknown> =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};

  // Reject any accidental suspicious keys (no SQL, URLs, shell, env)
  const forbiddenKeyRe = /^(sql|query_sql|command|cmd|shell|exec|env|secret|apiKey|api_key)$/i;
  for (const k of Object.keys(safeArgs)) {
    if (forbiddenKeyRe.test(k)) {
      return { error: `Argument "${k}" is not permitted.` };
    }
  }

  const canonical = UNDERLYING_TO_CANONICAL[underlying];
  const def = canonical ? REGISTRY_BY_CANONICAL.get(canonical) : undefined;
  const timeoutMs = def?.timeoutMs ?? 10_000;
  const maxBytes = def?.maxResultBytes ?? 24_000;

  try {
    const result = await withTimeout(
      executeNorthManTool(underlying, callId, safeArgs, artifacts),
      timeoutMs,
      'data_assist'
    );
    return truncateToolPayload(result, maxBytes);
  } catch (err) {
    return {
      error: `Tool "${cleanName}" failed safely: ${err instanceof Error ? err.message : 'timeout'}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Deterministic Retrieval-First Engine & Ambiguity Resolver
// ---------------------------------------------------------------------------

export interface RetrievalFirstResult {
  preFetchedContextMarkdown: string;
  toolsExecutedCount: number;
  retrievedFacts: Array<{ toolName: string; data: Record<string, unknown> }>;
  ambiguityClarification: {
    markdown: string;
    candidates: Array<{ identifier: string; title: string; subtitle: string; latestMetric?: string }>;
  } | null;
  deterministicDataResponse: string | null;
}

const KNOWN_MULTI_WORD_ALIASES: Array<{ re: RegExp; query: string; symbol?: string }> = [
  { re: /\bhdfc\s+bank\b/i, query: 'HDFC Bank', symbol: 'HDFCBANK' },
  { re: /\bhdfc\s+life\b/i, query: 'HDFC Life', symbol: 'HDFCLIFE' },
  { re: /\bhdfc\s+amc\b/i, query: 'HDFC AMC', symbol: 'HDFCAMC' },
  { re: /\bicici\s+bank\b/i, query: 'ICICI Bank', symbol: 'ICICIBANK' },
  { re: /\bstate\s+bank(?:\s+of\s+india)?\b/i, query: 'State Bank of India', symbol: 'SBIN' },
  { re: /\bkotak(?:\s+mahindra)?\s+bank\b/i, query: 'Kotak Mahindra Bank', symbol: 'KOTAKBANK' },
  { re: /\baxis\s+bank\b/i, query: 'Axis Bank', symbol: 'AXISBANK' },
  { re: /\bbajaj\s+housing\s+finance\b/i, query: 'Bajaj Housing Finance' },
  { re: /\bhyundai\s+motor(?:\s+india)?\b/i, query: 'Hyundai Motor India' },
  { re: /\bcarlsberg\s+india\b/i, query: 'Carlsberg India' },
  { re: /\bazad\s+engineering\b/i, query: 'Azad Engineering' },
  { re: /\bmrs\.?\s*bectors\b/i, query: 'Mrs Bectors' },
  { re: /\bpaytm\b|\bone\s*97\s+communications\b/i, query: 'one97-communications-paytm-2021' },
  { re: /\breliance(?:\s+industries)?\b/i, query: 'Reliance Industries', symbol: 'RELIANCE' },
  { re: /\btata\s+consultancy(?:\s+services)?\b|\btcs\b/i, query: 'TCS', symbol: 'TCS' },
  { re: /\binfosys\b|\binfy\b/i, query: 'Infosys', symbol: 'INFY' },
  { re: /\bwipro\b/i, query: 'Wipro', symbol: 'WIPRO' },
  { re: /\bhcl\s*tech(?:nologies)?\b/i, query: 'HCL Technologies', symbol: 'HCLTECH' },
  { re: /\bhindustan\s+aeronautics\b|\bhal\b/i, query: 'HAL', symbol: 'HAL' },
  { re: /\bitc\b/i, query: 'ITC', symbol: 'ITC' },
  { re: /\bsbi\b/i, query: 'SBIN', symbol: 'SBIN' },
  { re: /\bbharti\s+airtel\b|\bairtel\b/i, query: 'Bharti Airtel', symbol: 'BHARTIARTL' },
  { re: /\blarsen\s*&?\s*toubro\b/i, query: 'Larsen & Toubro', symbol: 'LT' },
  { re: /\bapple\b|\baapl\b/i, query: 'AAPL', symbol: 'AAPL' },
  { re: /\bnvidia\b|\bnvda\b/i, query: 'NVDA', symbol: 'NVDA' },
  { re: /\bmicrosoft\b|\bmsft\b/i, query: 'MSFT', symbol: 'MSFT' },
  { re: /\bgoogle\b|\balphabet\b|\bgoogl\b/i, query: 'GOOGL', symbol: 'GOOGL' },
  { re: /\btesla\b|\btsla\b/i, query: 'TSLA', symbol: 'TSLA' },
  { re: /\bamazon\b|\bamzn\b/i, query: 'AMZN', symbol: 'AMZN' },
  { re: /\bnifty\s*bees\b/i, query: 'NIFTYBEES', symbol: 'NIFTYBEES' },
  { re: /\bgold\s*bees\b/i, query: 'GOLDBEES', symbol: 'GOLDBEES' },
  { re: /\bbank\s*bees\b/i, query: 'BANKBEES', symbol: 'BANKBEES' },
];

const AMBIGUOUS_GROUP_PREFIXES: Array<{ re: RegExp; rootLabel: string; searchTerm: string }> = [
  { re: /\bhdfc\b/i, rootLabel: 'HDFC', searchTerm: 'HDFC' },
  { re: /\btata\b/i, rootLabel: 'Tata', searchTerm: 'Tata' },
  { re: /\bbajaj\b/i, rootLabel: 'Bajaj', searchTerm: 'Bajaj' },
  { re: /\badani\b/i, rootLabel: 'Adani', searchTerm: 'Adani' },
];

function extractExplicitEntities(query: string): Array<{ query: string; symbol?: string }> {
  const hits: Array<{ query: string; symbol?: string; idx: number }> = [];
  const usedSymbols = new Set<string>();
  for (const alias of KNOWN_MULTI_WORD_ALIASES) {
    const m = alias.re.exec(query);
    if (m) {
      const key = alias.symbol ?? alias.query.toLowerCase();
      if (!usedSymbols.has(key)) {
        usedSymbols.add(key);
        hits.push({ query: alias.query, symbol: alias.symbol, idx: m.index });
      }
    }
  }
  return hits.sort((a, b) => a.idx - b.idx).map(({ query: q, symbol }) => ({ query: q, symbol }));
}

function formatInrPrice(val: unknown): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return 'UNAVAILABLE';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatQuoteMarkdown(data: Record<string, unknown>): string {
  const name = String(data.name ?? data.symbol ?? 'Security');
  const sym = String(data.symbol ?? '');
  const market = String(data.market ?? 'india');
  const currency = String(data.currency ?? (market === 'india' ? 'INR' : 'USD'));
  const fmt = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 'UNAVAILABLE';
    return currency === 'INR'
      ? `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `${currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };
  const chg = Number(data.changeAbs);
  const chgPct = Number(data.changePercent);
  const chgStr =
    Number.isFinite(chg) && Number.isFinite(chgPct)
      ? `${chg > 0 ? '+' : ''}${fmt(chg)} (${chgPct > 0 ? '+' : ''}${chgPct.toFixed(2)}%)`
      : 'UNAVAILABLE';
  const exchanges = Array.isArray(data.exchanges) ? data.exchanges.join(' / ') : String(data.exchange ?? (market === 'india' ? 'NSE / BSE' : 'US'));
  const status = String(data.feedStatus ?? 'delayed').toUpperCase();
  const ts = data.lastUpdated
    ? new Date(String(data.lastUpdated)).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      }) + ' IST'
    : 'Unavailable';

  return [
    `**${name} — ${exchanges}: ${sym}**`,
    '',
    '| Metric | Observed Value |',
    '|---|---|',
    `| Last traded price | ${fmt(data.price)} |`,
    `| Change | ${chgStr} |`,
    `| Previous close | ${fmt(data.previousClose)} |`,
    `| Day high | ${fmt(data.dayHigh)} |`,
    `| Day low | ${fmt(data.dayLow)} |`,
    `| Volume | ${Number.isFinite(Number(data.volume)) ? Number(data.volume).toLocaleString('en-IN') : 'UNAVAILABLE'} |`,
    `| Market cap | ${data.marketCapCr ? `₹${Number(data.marketCapCr).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr` : 'UNAVAILABLE'} |`,
    `| P/E (TTM) | ${data.pe !== null && data.pe !== undefined ? Number(data.pe).toFixed(2) : 'UNAVAILABLE'} |`,
    `| P/B | ${data.pb !== null && data.pb !== undefined ? Number(data.pb).toFixed(2) : 'UNAVAILABLE'} |`,
    `| Feed status / delay | ${status} (public delayed/EOD feed — delay ~15 min when market open; not a real-time exchange feed) |`,
    `| Data timestamp | ${ts} |`,
  ].join('\n');
}

function buildDeterministicFallbackFromFacts(
  facts: Array<{ toolName: string; data: Record<string, unknown> }>
): string | null {
  const quoteFacts = facts.filter((f) => f.toolName === 'get_stock_quote' && !f.data.error);
  const fundFacts = facts.filter((f) => f.toolName === 'get_company_fundamentals' && !f.data.error);
  const histFacts = facts.filter((f) => f.toolName === 'get_historical_prices' && !f.data.error);
  const moversFacts = facts.filter((f) => f.toolName === 'get_market_movers' && !f.data.error);
  const newsFacts = facts.filter((f) => f.toolName === 'get_company_news' && !f.data.error);
  const ipoFacts = facts.filter((f) => f.toolName === 'get_ipo_research' && !f.data.error);

  const sections: string[] = [];

  if (quoteFacts.length > 0) {
    sections.push(...quoteFacts.map((f) => formatQuoteMarkdown(f.data)));
  }

  if (fundFacts.length > 0) {
    for (const f of fundFacts) {
      const m = (f.data.valuation ?? f.data.metrics ?? f.data) as Record<string, unknown>;
      const sym = String(f.data.symbol ?? f.data.identifier ?? '');
      const lines = [
        `**Fundamentals Snapshot${sym ? ` — ${sym}` : ''}**`,
        `- P/E (TTM): **${m.pe ?? f.data.pe ?? 'UNAVAILABLE'}** · P/B: **${m.pb ?? f.data.pb ?? 'UNAVAILABLE'}** · ROE: **${m.roePct ?? m.roe ?? 'UNAVAILABLE'}**`,
      ];
      sections.push(lines.join('\n'));
    }
  }

  if (histFacts.length > 0) {
    for (const f of histFacts) {
      const sym = String(f.data.symbol ?? f.data.identifier ?? '');
      const period = String(f.data.period ?? '');
      const ret = f.data.periodReturnPct ?? f.data.returnPct ?? f.data.changePercent;
      const hi = f.data.periodHigh ?? f.data.high;
      const lo = f.data.periodLow ?? f.data.low;
      if (ret !== undefined || hi !== undefined || lo !== undefined) {
        sections.push(
          `**Historical Performance${sym ? ` — ${sym}` : ''}${period ? ` (${period})` : ''}**\n- Period Return: **${ret !== undefined ? `${Number(ret).toFixed(2)}%` : 'UNAVAILABLE'}** · High: **${hi ?? '—'}** · Low: **${lo ?? '—'}**`
        );
      }
    }
  }

  if (moversFacts.length > 0) {
    const m = moversFacts[0].data;
    const gainers = Array.isArray(m.topGainers) ? (m.topGainers as Array<Record<string, unknown>>).slice(0, 5) : [];
    const losers = Array.isArray(m.topLosers) ? (m.topLosers as Array<Record<string, unknown>>).slice(0, 5) : [];
    if (gainers.length > 0) {
      sections.push(
        [
          '**Top Gainers (Backend Feed)**',
          '',
          '| Symbol | Name | Change (%) |',
          '|---|---|---:|',
          ...gainers.map((g) => `| \`${String(g.symbol ?? '—')}\` | ${String(g.name ?? g.companyName ?? '—')} | ${g.changePercent !== undefined ? `${Number(g.changePercent).toFixed(2)}%` : '—'} |`),
        ].join('\n')
      );
    } else if (losers.length > 0) {
      sections.push(
        [
          '**Top Losers (Backend Feed)**',
          '',
          '| Symbol | Name | Change (%) |',
          '|---|---|---:|',
          ...losers.map((g) => `| \`${String(g.symbol ?? '—')}\` | ${String(g.name ?? g.companyName ?? '—')} | ${g.changePercent !== undefined ? `${Number(g.changePercent).toFixed(2)}%` : '—'} |`),
        ].join('\n')
      );
    }
  }

  if (newsFacts.length > 0) {
    const items = Array.isArray(newsFacts[0].data.articles)
      ? (newsFacts[0].data.articles as Array<Record<string, unknown>>).slice(0, 5)
      : Array.isArray(newsFacts[0].data.items)
        ? (newsFacts[0].data.items as Array<Record<string, unknown>>).slice(0, 5)
        : [];
    if (items.length > 0) {
      sections.push(
        [
          '**Recent Financial Headlines (Public RSS)**',
          ...items.map(
            (a) =>
              `- [${String(a.title ?? 'Headline')}](${String(a.url ?? a.link ?? '#')})${a.source ? ` — *${String(a.source)}*` : ''}`
          ),
        ].join('\n')
      );
    }
  }

  if (ipoFacts.length > 0) {
    const ipo = ipoFacts[0].data;
    if (ipo.displayName) {
      const periods = Array.isArray(ipo.financialPeriods) ? (ipo.financialPeriods as Array<Record<string, unknown>>) : [];
      const lines = [
        `**${String(ipo.displayName)}** — Stage: \`${String(ipo.status)}\` · Completeness: \`${String(ipo.completeness)}\``,
      ];
      if (ipo.honestLimitation) {
        lines.push('', `> ${String(ipo.honestLimitation)}`);
      }
      if (periods.length > 0) {
        lines.push(
          '',
          '| Period | Revenue (INR Cr) | Total Income (INR Cr) | PAT (INR Cr) | PDF Ref |',
          '|---|---:|---:|---:|---|',
          ...periods.map(
            (p) =>
              `| ${String(p.periodLabel)} | ${p.revenueFromOperationsCr ?? '—'} | ${p.totalIncomeCr ?? '—'} | ${p.patCr ?? '—'} | ${String(p.sourcePageRef ?? '—')} |`
          )
        );
      }
      sections.push(lines.join('\n'));
    }
  }

  if (sections.length === 0) return null;

  return [
    '> **Data Service Response (Non-AI):** Live generative explanation is temporarily unavailable, so below is the verified data retrieved directly from NorthMan’s backend services.',
    '',
    ...sections.flatMap((s) => [s, '']),
    '*Source: NorthMan Analytics backend services (delayed/EOD public market feed, SEBI-indexed IPO library, and public RSS). Values are unmodified.*',
  ].join('\n');
}

/**
 * Deterministically inspects the user question and runs approved read-only tools
 * BEFORE calling Gemini or Groq so data-required answers ALWAYS receive real facts.
 */
export async function runRetrievalFirstPreFetch(params: {
  query: string;
  context?: AiPageContext | null;
  artifacts: CollectedResearchArtifacts;
  skipTools?: boolean;
}): Promise<RetrievalFirstResult> {
  const { query, context, artifacts, skipTools } = params;
  if (skipTools) {
    return {
      preFetchedContextMarkdown: '',
      toolsExecutedCount: 0,
      retrievedFacts: [],
      ambiguityClarification: null,
      deterministicDataResponse: null,
    };
  }

  const trimmed = query.trim();
  const entities = extractExplicitEntities(trimmed);
  const retrievedFacts: Array<{ toolName: string; data: Record<string, unknown> }> = [];
  const callTool = async (name: CanonicalToolName, args: Record<string, unknown>) => {
    const id = `rf-${retrievedFacts.length + 1}-${name}`;
    const data = await executeRegisteredTool(name, id, args, artifacts);
    retrievedFacts.push({ toolName: name, data });
    return data;
  };

  // Detect intent flags cleanly
  const isIpoIntent = /\b(ipo|drhp|rhp|prospectus|listing\s+gain|before\s+its\s+ipo)\b/i.test(trimmed);
  const isPriceOrQuoteIntent = /\b(current\s+price|latest\s+price|share\s+price|stock\s+price|quote|trading\s+at|ltp|market\s+cap|today'?s?\s+price|present\s+market\s+value|compare.*prices?|price\s+of)\b/i.test(trimmed);
  const isHistoryIntent = /\b(last\s+year|past\s+year|1\s*y|5\s*y|3\s*y|6\s*m|3\s*m|1\s*m|last\s+month|this\s+week|performed|historical\s+price|performance\s+over)\b/i.test(trimmed);
  const isFundamentalsIntent = /\b(p\/?e|p\/?b|roe|roce|eps|revenue|profit|pat|ebitda|debt[- ]to[- ]equity|fundamental|valuation|earnings\s+period|trailing)\b/i.test(trimmed);
  const isMoversIntent = /\b(top\s+(?:\w+\s+)?gainers?|top\s+(?:\w+\s+)?losers?|most\s+active|market\s+movers?|sector\s+leaders?)\b/i.test(trimmed);
  const isIndexIntent = /\b(nifty\s*50|sensex|nifty\s*bank|bank\s*nifty|nifty\s*midcap|nifty\s*it|s&p\s*500|nasdaq)\b/i.test(trimmed);
  const isNewsIntent = /\b(latest\s+news|recent\s+news|news\s+about|news\s+on|headlines?)\b/i.test(trimmed);
  const isRiskRayIntent = /\briskray\b/i.test(trimmed);
  const isSharkLensIntent = /\bshark\s*lens\b/i.test(trimmed);
  const isEtfIntent = /\b(etf|niftybees|goldbees|bankbees|inav|tracking\s+error)\b/i.test(trimmed);
  const isMfIntent = /\b(mutual\s+fund|amfi|scheme\s+code|nav\s+of)\b/i.test(trimmed);

  // 1. Ambiguous security guard (e.g., "What is HDFC trading at?")
  if (entities.length === 0 && !isIpoIntent && (isPriceOrQuoteIntent || isFundamentalsIntent || isHistoryIntent)) {
    for (const grp of AMBIGUOUS_GROUP_PREFIXES) {
      if (grp.re.test(trimmed)) {
        const searchHits = await searchAllAssetClasses(grp.searchTerm, 8);
        const equityHits = searchHits.filter((h) => h.assetClass === 'equity').slice(0, 5);
        if (equityHits.length >= 2) {
          const candidates = equityHits.map((h) => ({
            identifier: h.identifier,
            title: sanitizeUntrustedText(h.title, 100),
            subtitle: sanitizeUntrustedText(h.subtitle, 100),
            latestMetric: h.metricRight ?? undefined,
          }));
          const lines = [
            `> **Clarification Needed:** "${grp.rootLabel}" matches multiple listed securities in NorthMan’s instrument master. Please specify which company you mean so I retrieve the exact quote:`,
            '',
            ...candidates.map(
              (c) => `- **${c.title}** (\`${c.identifier}\`) — ${c.subtitle}${c.latestMetric ? ` · Latest: ${c.latestMetric}` : ''}`
            ),
            '',
            `Example: *"What is the current price of ${candidates[0].title.split('—')[1]?.trim() || candidates[0].identifier}?"*`,
          ];
          return {
            preFetchedContextMarkdown: '',
            toolsExecutedCount: 0,
            retrievedFacts: [],
            ambiguityClarification: { markdown: lines.join('\n'), candidates },
            deterministicDataResponse: null,
          };
        }
      }
    }
  }

  // 2. Always include market status for price/movers/index questions
  if (isPriceOrQuoteIntent || isMoversIntent || isIndexIntent) {
    await callTool('get_market_status', {});
  }

  // 3. IPO Research retrieval
  if (isIpoIntent) {
    const ipoTargets = entities.length > 0 ? entities.slice(0, 2) : [];
    if (ipoTargets.length > 0) {
      for (const t of ipoTargets) {
        await callTool('get_ipo_research', { queryOrSlug: t.query, includeRisks: true });
      }
    } else {
      // Extract issuer phrase after "of" / "for" / "about" or strip IPO keywords
      const cleaned = trimmed
        .replace(/\b(summarise|summarize|analyse|analyze|explain|give|show|tell|me|what|was|were|are|is|the|from|sebi|filing|filings|revenue|total|income|and|pat|profit|of|for|about|major|risks|disclosed|by|in|its|before|prospectus|drhp|rhp|ipo|financial|financials|performance|fy\d{2,4})\b/gi, ' ')
        .replace(/[?.,!]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length >= 3) {
        await callTool('get_ipo_research', { queryOrSlug: cleaned.slice(0, 80), includeRisks: true });
      }
    }
  }

  // 4. Equity quotes (single or comparison — deterministic!)
  const activeSymbols: string[] = [];
  if (entities.length > 0) {
    for (const e of entities) {
      if (e.symbol) activeSymbols.push(e.symbol);
    }
  } else if (context?.symbolOrId && !isIpoIntent && (isPriceOrQuoteIntent || isFundamentalsIntent || isHistoryIntent)) {
    activeSymbols.push(context.symbolOrId);
  }

  const uniqueSymbols = Array.from(new Set(activeSymbols)).slice(0, 3);

  if (uniqueSymbols.length > 0 && !isIpoIntent && (isPriceOrQuoteIntent || isFundamentalsIntent || isHistoryIntent || isNewsIntent || isRiskRayIntent || isSharkLensIntent || isEtfIntent)) {
    for (const sym of uniqueSymbols) {
      if (isEtfIntent && /bees$/i.test(sym)) {
        await callTool('get_etf_data', { symbolOrIsin: sym });
      } else {
        await callTool('get_stock_quote', { identifier: sym, market: 'auto' });
      }
      if (isFundamentalsIntent) {
        await callTool('get_company_fundamentals', { identifier: sym, market: 'auto' });
      }
      if (isHistoryIntent) {
        const period = /\b5\s*y|\b5\s+years?\b/i.test(trimmed)
          ? '5Y'
          : /\b3\s*y|\b3\s+years?\b/i.test(trimmed)
            ? '3Y'
            : /\b6\s*m|\b6\s+months?\b/i.test(trimmed)
              ? '6M'
              : /\b3\s*m|\b3\s+months?\b/i.test(trimmed)
                ? '3M'
                : /\b1\s*m|\blast\s+month\b/i.test(trimmed)
                  ? '1M'
                  : '1Y';
        await callTool('get_historical_prices', { identifier: sym, market: 'auto', period });
      }
      if (isRiskRayIntent) {
        await callTool('get_riskray_analysis', { assetClass: isEtfIntent ? 'etf' : 'equity', identifier: sym });
      }
      if (isSharkLensIntent) {
        await callTool('get_shark_lens_data', { symbol: sym, market: 'auto' });
      }
    }
  }

  // 5. Market movers
  if (isMoversIntent) {
    await callTool('get_market_movers', {
      market: /\bus\b|\bglobal\b|\bs&p\b|\bnasdaq\b/i.test(trimmed) ? 'global' : 'india',
      period: '1D',
    });
  }

  // 6. Indices
  if (isIndexIntent) {
    const filter = /\bnifty\s*bank\b|\bbank\s*nifty\b/i.test(trimmed)
      ? 'BANK'
      : /\bnifty\s*it\b/i.test(trimmed)
        ? 'IT'
        : /\bsensex\b/i.test(trimmed)
          ? 'SENSEX'
          : /\bnifty\s*midcap\b/i.test(trimmed)
            ? 'MIDCAP'
            : /\bnifty\s*50\b/i.test(trimmed)
              ? 'NIFTY 50'
              : undefined;
    await callTool('get_index_data', { region: /\bs&p\b|\bnasdaq\b/i.test(trimmed) ? 'global' : 'india', ...(filter ? { filter } : {}) });
    if (isHistoryIntent) {
      await callTool('get_historical_prices', { identifier: '^NSEI', market: 'india', period: '1M' });
    }
  }

  // 7. News
  if (isNewsIntent) {
    const newsQuery = entities[0]?.query ?? trimmed.replace(/\b(what|is|are|the|latest|recent|news|about|on|for|headlines?)\b/gi, ' ').trim();
    if (newsQuery) {
      await callTool('get_company_news', { query: newsQuery.slice(0, 80), limit: 6 });
    }
  }

  // 8. Mutual fund code lookup
  if (isMfIntent) {
    const codeMatch = /\b(\d{6})\b/.exec(trimmed);
    const mfQuery = codeMatch?.[1] ?? context?.symbolOrId ?? trimmed.slice(0, 60);
    await callTool('get_mutual_fund_data', { schemeCodeOrQuery: mfQuery });
  }

  if (retrievedFacts.length === 0) {
    return {
      preFetchedContextMarkdown: '',
      toolsExecutedCount: 0,
      retrievedFacts: [],
      ambiguityClarification: null,
      deterministicDataResponse: null,
    };
  }

  const compactJson = (obj: unknown): string => {
    const raw = JSON.stringify(obj, (_k, v) => (v === null || v === undefined ? undefined : v));
    return raw.length > 4200 ? raw.slice(0, 4200) + '…}' : raw;
  };
  const contextBlocks = retrievedFacts.map(
    (f, i) => `### Tool Output ${i + 1}: \`${f.toolName}\`\n\`\`\`json\n${compactJson(f.data)}\n\`\`\``
  );

  const preFetchedContextMarkdown = [
    '## VERIFIED BACKEND DATA (RETRIEVED DETERMINISTICALLY FOR THIS TURN)',
    'Use ONLY these exact values, timestamps, units, currencies, delay labels, and PDF page references. Never alter numbers or fabricate missing fields.',
    '',
    ...contextBlocks,
  ].join('\n');

  const deterministicDataResponse = buildDeterministicFallbackFromFacts(retrievedFacts);

  return {
    preFetchedContextMarkdown,
    toolsExecutedCount: retrievedFacts.length,
    retrievedFacts,
    ambiguityClarification: null,
    deterministicDataResponse,
  };
}

export { formatInrPrice, formatQuoteMarkdown };
