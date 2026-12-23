import { Type, type FunctionDeclaration } from '@google/genai';
import type {
  AiChartSpec,
  AiCitation,
  AiSpecialistDomain,
  AiToolExecutionTrace,
  ResearchPortfolioHoldingInput,
} from '../../src/types/northmanAi.ts';
import type { OhlcvBar } from '../../src/types/paper.ts';
import type { StockChartPeriod } from '../../src/types/equity.ts';
import { RISKRAY_TAXONOMY } from '../../src/data/indicesData.ts';
import {
  analyzeResearchPortfolio,
  computeTechnicalAnalysisSummary,
  isSafeHttpUrl,
  sanitizeUntrustedText,
} from '../../src/utils/northmanAiMath.ts';
import { equityResearchService } from './equityResearchService.ts';
import { securityMaster } from './securityMaster.ts';
import { globalEquityService } from './globalEquityService.ts';
import { getIndianIndexDirectory } from './indianIndexService.ts';
import { getHeatmapPayload } from './heatmapService.ts';
import { getFxRatesSnapshot } from './fxService.ts';
import { sharkLensService } from './sharkLensService.ts';
import { mutualFundService } from './mutualFundService.ts';
import { etfResearchService } from './etfResearchService.ts';
import { debtSecuritiesService } from './debtSecuritiesService.ts';
import { fixedIncomeService } from './fixedIncomeService.ts';
import { searchAllAssetClasses } from './multiAssetSearchService.ts';
import { searchLiveFinancialNews } from './newsService.ts';
import { evaluateMutualFundRiskRay, evaluateEtfRiskRay, evaluateBondRiskRay } from '../../src/utils/multiAssetRiskRay.ts';
import type { NavPoint } from '../../src/types/multiAsset.ts';
import { computeHorizonReturnPct } from '../../src/utils/multiAssetCalculations.ts';
import { getIpoDetailBySlug, queryIpoIssues } from './ipoService.ts';

export const NORTHMAN_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'resolve_instrument',
    description:
      'Resolve any user-mentioned company name, ticker, AMFI scheme code, ETF symbol, or bond ISIN across Indian equities, global/US stocks, Mutual Funds, ETFs, and Debt securities.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Search text: company name, ticker (e.g. RELIANCE, AAPL, TCS), AMFI code (e.g. 122639), ETF (NIFTYBEES), or ISIN (IN0020240126).',
        },
        limit: { type: Type.INTEGER, description: 'Max hits to return (default 8, max 16).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_current_market_status',
    description:
      'Returns exact current timestamp in UTC, India IST, and US Eastern Time, along with whether Indian NSE/BSE markets and US NYSE/NASDAQ markets are open or closed.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_market_indices',
    description:
      'Retrieve live/latest Indian benchmark indices (NIFTY 50, SENSEX, NIFTY Bank, NIFTY IT, Broad/Sectoral), NorthMan proprietary indices, or Global benchmarks (S&P 500, NASDAQ 100, FTSE 100, DAX, Nikkei, Hang Seng).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        region: {
          type: Type.STRING,
          description: 'Market region: "india", "global", or "all" (default "all").',
        },
        filter: {
          type: Type.STRING,
          description: 'Optional keyword filter such as "NIFTY", "S&P", "Defense", "Bank", "IT".',
        },
      },
    },
  },
  {
    name: 'get_sector_performance_and_movers',
    description:
      'Retrieve Indian market breadth (advances/declines), top gainers, top losers, most active stocks, and sector heatmap performance across India or Global markets.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        market: {
          type: Type.STRING,
          description: '"india" or "global" (default "india").',
        },
        period: {
          type: Type.STRING,
          description: 'Performance horizon for heatmap: "1D", "1W", "1M", "3M", "6M", "1Y" (default "1D").',
        },
      },
    },
  },
  {
    name: 'get_security_quote',
    description:
      'Retrieve current/latest price, daily change, 52-week high/low, market cap, P/E, P/B, volume, and feed status for an Indian or Global/US equity.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        identifier: {
          type: Type.STRING,
          description: 'Ticker symbol or ISIN (e.g., RELIANCE, TCS, HAL, AAPL, MSFT, NVDA, ASML.AS).',
        },
        market: {
          type: Type.STRING,
          description: '"auto" (default), "india", or "global".',
        },
      },
      required: ['identifier'],
    },
  },
  {
    name: 'get_price_history_and_technicals',
    description:
      'Fetch verified OHLCV historical price series and deterministically compute SMA 20/50/200, EMA 12/26, RSI 14, MACD, Bollinger Bands, Stochastic, ADX, ATR, 20D/60D volatility, relative volume, support/resistance pivots, and benchmark relative strength. Automatically attaches an interactive candlestick chart.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        identifier: { type: Type.STRING, description: 'Equity symbol (e.g., RELIANCE, TCS, AAPL, NVDA).' },
        market: { type: Type.STRING, description: '"auto" (default), "india", or "global".' },
        period: { type: Type.STRING, description: 'Chart horizon: "1M", "3M", "6M", "1Y" (default), "3Y", "5Y".' },
      },
      required: ['identifier'],
    },
  },
  {
    name: 'get_company_fundamentals_and_peers',
    description:
      'Retrieve full corporate profile, consolidated annual/quarterly income statement, balance sheet, cash flows, profitability/valuation/leverage ratios (ROE, ROCE, margins, D/E, P/E, P/B), peer comparison table, SEC EDGAR filings (for US issuers), shareholding pattern, and corporate actions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        identifier: { type: Type.STRING, description: 'Company symbol or ISIN (e.g., TCS, HDFCBANK, INFY, AAPL, NVDA).' },
        market: { type: Type.STRING, description: '"auto" (default), "india", or "global".' },
      },
      required: ['identifier'],
    },
  },
  {
    name: 'search_financial_news',
    description:
      'Search live financial RSS feeds (LiveMint, Economic Times) for recent news on markets, sectors, RBI/macro, or specific companies.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Keywords or company/sector name (e.g., "Reliance", "RBI repo rate", "defense", "IT stocks").' },
        limit: { type: Type.INTEGER, description: 'Max articles (default 6, max 12).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_macro_and_yield_curves',
    description:
      'Retrieve live RBI Monetary Policy rates (Repo, SDF, MSF, CRR, SLR), India 91D/182D/364D T-Bill cut-off yields, benchmark G-Sec yield, India CPI, USD/EUR/GBP/JPY to INR FX rates, and the full US Treasury daily par yield curve (1M-30Y) with 2s10s spread. Automatically attaches an interactive Yield Curve chart.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_mutual_fund_dossier',
    description:
      'Retrieve AMFI live NAV, SEBI category, returns table, risk metrics (volatility, Sharpe, Sortino, Max Drawdown, Beta, Alpha, Up/Down capture), peer comparison, RiskRay score, and benchmark NAV chart for an Indian Mutual Fund by AMFI scheme code or search name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        schemeCodeOrQuery: { type: Type.STRING, description: 'AMFI scheme code (e.g. "122639") or fund name search.' },
      },
      required: ['schemeCodeOrQuery'],
    },
  },
  {
    name: 'compare_mutual_funds',
    description:
      'Compare 2 to 4 Indian Mutual Funds side-by-side on trailing CAGR, volatility, drawdown, Sharpe ratio, NAV return correlation, category/plan mismatch warnings, and attach a normalized growth chart.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        schemeCodes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Array of 2-4 AMFI scheme codes.',
        },
      },
      required: ['schemeCodes'],
    },
  },
  {
    name: 'get_etf_dossier',
    description:
      'Retrieve Indian ETF market price, official AMFI NAV, iNAV disclosure status, Price-vs-NAV premium/discount, tracking error, tracking difference, daily turnover liquidity, RiskRay ETF score, and Shark Lens liquidity signal.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbolOrIsin: { type: Type.STRING, description: 'ETF ticker (e.g., NIFTYBEES, GOLDBEES, BANKBEES, LIQUIDBEES) or INF ISIN.' },
      },
      required: ['symbolOrIsin'],
    },
  },
  {
    name: 'get_debt_security_and_valuation',
    description:
      'Retrieve exact Indian G-Sec, T-Bill, SDL, Corporate Bond, or SGB dossier by ISIN or symbol, including live DCF Dirty/Clean Price, exact YTM %, Macaulay & Modified Duration, Convexity, DV01, Yield-Shock scenarios (-100 to +100 bps), issuer credit snapshot, Bond RiskRay, and interactive Yield Shock chart.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        isinOrSymbol: { type: Type.STRING, description: 'Debt ISIN (e.g., IN0020240126, INE053F08411) or search name.' },
        cleanPrice: { type: Type.NUMBER, description: 'Optional user clean price input for YTM solve.' },
        targetYtmPct: { type: Type.NUMBER, description: 'Optional target YTM % override.' },
      },
      required: ['isinOrSymbol'],
    },
  },
  {
    name: 'get_riskray_assessment',
    description:
      'Retrieve RiskRay multi-asset risk framework taxonomy or asset-specific RiskRay score (Mutual Fund, ETF, Sovereign G-Sec, Corporate Bond, or Equity structural layer coverage).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        assetClass: {
          type: Type.STRING,
          description: '"equity", "mutual_fund", "etf", "debt" (default "equity").',
        },
        identifier: {
          type: Type.STRING,
          description: 'Symbol, AMFI scheme code, or ISIN.',
        },
      },
      required: ['identifier'],
    },
  },
  {
    name: 'get_shark_lens_intelligence',
    description:
      'Retrieve institutional positioning intelligence from Shark Lens: overview of US SEC 13F super-investors & India institutional filings, or stock-specific institutional holders, promoter/insider activity, SEC Form 4/13F filings, and evidence-class breakdown.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbol: { type: Type.STRING, description: 'Optional equity/ETF/MF/bond identifier. Omit for market-wide Shark Lens overview.' },
        market: { type: Type.STRING, description: '"auto", "india", or "global".' },
      },
    },
  },
  {
    name: 'analyze_research_portfolio',
    description:
      'Analyze a multi-asset research portfolio (equities, mutual funds, ETFs, debt) supplied by the user: computes asset-class allocation, sector concentration & HHI score, weighted beta/volatility/duration, pairwise correlations, and deterministic stress tests (-10%/-20% equity shock, +50/+100bps rate shock). Attaches interactive allocation and scenario charts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        holdings: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              identifier: { type: Type.STRING, description: 'Ticker, AMFI scheme code, or bond ISIN.' },
              assetClass: { type: Type.STRING, description: 'Optional: "equity", "mutual_fund", "etf", "debt".' },
              market: { type: Type.STRING, description: 'Optional: "india" or "global".' },
              weightPct: { type: Type.NUMBER, description: 'Optional percentage weight (0-100).' },
              amountInr: { type: Type.NUMBER, description: 'Optional INR amount.' },
            },
            required: ['identifier'],
          },
          description: 'List of holdings to analyze.',
        },
      },
      required: ['holdings'],
    },
  },
  {
    name: 'build_verified_comparison_chart',
    description:
      'Attach a clean side-by-side comparison bar chart using ONLY verified numeric values already returned by earlier tools in this turn (e.g., comparing P/E or ROE across TCS vs INFY vs WIPRO).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Chart title, e.g., "Indian IT Peers — Return on Equity (ROE %)".' },
        unit: { type: Type.STRING, description: 'Unit label, e.g., "%", "x", "INR Cr".' },
        sourceLabel: { type: Type.STRING, description: 'Verified source label.' },
        bars: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              value: { type: Type.NUMBER },
              note: { type: Type.STRING },
            },
            required: ['label', 'value'],
          },
        },
      },
      required: ['title', 'unit', 'sourceLabel', 'bars'],
    },
  },
  {
    name: 'get_ipo_research',
    description:
      'Search and retrieve verified Indian IPO research from NorthMan’s SEBI-indexed SQLite IPO library: overview, filing history, business model, restated financial periods (with original units, INR Cr normalized values, and PDF page references), valuation metrics, use of proceeds, promoters, risk disclosures, and research completeness status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        queryOrSlug: {
          type: Type.STRING,
          description: 'Company name or IPO slug (e.g., "Bajaj Housing Finance", "Hyundai Motor India", "Paytm", "Carlsberg India", "bajaj-housing-finance-2024").',
        },
        includeRisks: {
          type: Type.BOOLEAN,
          description: 'Include extracted risk disclosures (default true).',
        },
      },
      required: ['queryOrSlug'],
    },
  },
];

export interface CollectedResearchArtifacts {
  toolTraces: AiToolExecutionTrace[];
  citations: AiCitation[];
  charts: AiChartSpec[];
  resolvedInstruments: Set<string>;
  specialistsUsed: Set<AiSpecialistDomain>;
  memoCache: Map<string, unknown>;
  onStage?: (stageId: string, label: string, detail?: string) => void;
}

export function createResearchArtifacts(
  onStage?: (stageId: string, label: string, detail?: string) => void
): CollectedResearchArtifacts {
  return {
    toolTraces: [],
    citations: [],
    charts: [],
    resolvedInstruments: new Set<string>(),
    specialistsUsed: new Set<AiSpecialistDomain>(),
    memoCache: new Map<string, unknown>(),
    onStage,
  };
}

function addCitation(artifacts: CollectedResearchArtifacts, c: AiCitation) {
  if (c.url && !isSafeHttpUrl(c.url)) {
    c = { ...c, url: undefined };
  }
  const key = c.url ? `url:${c.url}` : `title:${c.title}:${c.sourceName}`;
  if (!artifacts.citations.some((x) => (x.url ? `url:${x.url}` : `title:${x.title}:${x.sourceName}`) === key)) {
    artifacts.citations.push(c);
  }
}

function addChart(artifacts: CollectedResearchArtifacts, chart: AiChartSpec) {
  const existingIdx = artifacts.charts.findIndex((c) => c.id === chart.id);
  if (existingIdx >= 0) {
    artifacts.charts[existingIdx] = chart;
  } else if (artifacts.charts.length < 4) {
    artifacts.charts.push(chart);
  }
}

function downsampleSeries<T>(items: T[], maxPoints = 90): T[] {
  if (items.length <= maxPoints) return items;
  const step = (items.length - 1) / (maxPoints - 1);
  const out: T[] = [];
  for (let i = 0; i < maxPoints; i += 1) {
    out.push(items[Math.round(i * step)]);
  }
  return out;
}

function isSuffixedNonIndianTicker(raw: string): boolean {
  const clean = raw.trim().toUpperCase();
  return clean.includes('.') && !clean.endsWith('.NS') && !clean.endsWith('.BO');
}

async function resolveEquityTarget(
  identifierRaw: string,
  marketHint?: string
): Promise<{ market: 'india' | 'global'; symbol: string } | null> {
  const clean = identifierRaw.trim().toUpperCase();
  if (!clean) return null;

  if (marketHint === 'india') {
    const rec = await securityMaster.findByIdentifier(clean);
    return rec ? { market: 'india', symbol: rec.primarySymbol } : null;
  }
  if (marketHint === 'global') {
    await globalEquityService.ensureInitialized();
    const hit = await globalEquityService.queryGlobalUniverse({ q: clean, pageSize: 6 });
    const exact = hit.items.find(
      (i) => i.symbol.toUpperCase() === clean || i.displayTicker.toUpperCase() === clean
    ) ?? hit.items[0];
    return exact ? { market: 'global', symbol: exact.symbol } : null;
  }

  // Auto mode: check Indian Security Master exact first unless clearly suffixed global
  if (!isSuffixedNonIndianTicker(clean)) {
    const indExact = await securityMaster.findByIdentifier(clean.replace(/\.(NS|BO)$/i, ''));
    if (indExact) {
      return { market: 'india', symbol: indExact.primarySymbol };
    }
  }

  await globalEquityService.ensureInitialized();
  const globalQuery = await globalEquityService.queryGlobalUniverse({ q: clean, pageSize: 6 });
  const globalExact = globalQuery.items.find(
    (i) => i.symbol.toUpperCase() === clean || i.displayTicker.toUpperCase() === clean
  );
  if (globalExact) {
    return { market: 'global', symbol: globalExact.symbol };
  }

  // Fallback partial match on multi-asset search
  const hits = await searchAllAssetClasses(clean, 6);
  const eqHit = hits.find((h) => h.assetClass === 'equity');
  if (eqHit) {
    return {
      market: eqHit.badge === 'IN EQUITY' ? 'india' : 'global',
      symbol: eqHit.identifier,
    };
  }
  if (globalQuery.items[0]) {
    return { market: 'global', symbol: globalQuery.items[0].symbol };
  }
  return null;
}

function normalizeOhlcvFromStockChart(points: Array<{ time: string; open: number; high: number; low: number; close: number; volume?: number | null }>): OhlcvBar[] {
  const out: OhlcvBar[] = [];
  for (const p of points) {
    const sec = /^\d+$/.test(p.time) ? Number(p.time) : Math.floor(Date.parse(p.time) / 1000);
    if (!Number.isFinite(sec) || !Number.isFinite(p.close) || p.close <= 0) continue;
    out.push({
      time: sec,
      open: p.open || p.close,
      high: p.high || p.close,
      low: p.low || p.close,
      close: p.close,
      volume: p.volume ?? 0,
    });
  }
  return out;
}

interface CachedToolSnapshot {
  expiresAt: number;
  status: AiToolExecutionTrace['status'];
  payload: Record<string, unknown>;
  meta?: { sourceName?: string; observationTimestamp?: string | null; dataStatus?: string };
  citations: AiCitation[];
  charts: AiChartSpec[];
  resolvedInstruments: string[];
  specialists: AiSpecialistDomain[];
}

const SHARED_TOOL_CACHE = new Map<string, CachedToolSnapshot>();
const TOOL_CACHE_TTL_MS = 60_000;
const NON_CACHEABLE_TOOLS = new Set(['get_current_market_status', 'build_verified_comparison_chart']);

function computeMedian(values: Array<number | null | undefined>): number | null {
  const nums = values
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  const val = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
  return Number(val.toFixed(2));
}

function buildQuoteAnalyticalContext(input: {
  price: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  week52High?: number | null;
  week52Low?: number | null;
  volume?: number | null;
  avgVolume?: number | null;
}) {
  const relVol =
    input.volume && input.avgVolume && input.avgVolume > 0
      ? Number((input.volume / input.avgVolume).toFixed(2))
      : null;
  const drawdownFrom52WHighPct =
    input.price && input.week52High && input.week52High > 0
      ? Number((((input.price - input.week52High) / input.week52High) * 100).toFixed(2))
      : null;
  const upsideFrom52WLowPct =
    input.price && input.week52Low && input.week52Low > 0
      ? Number((((input.price - input.week52Low) / input.week52Low) * 100).toFixed(2))
      : null;
  const intradayRangePosPct =
    input.price !== null &&
    input.dayHigh !== null &&
    input.dayHigh !== undefined &&
    input.dayLow !== null &&
    input.dayLow !== undefined &&
    input.dayHigh > input.dayLow
      ? Number((((input.price - input.dayLow) / (input.dayHigh - input.dayLow)) * 100).toFixed(1))
      : null;

  return {
    relativeVolumeRatio: relVol,
    volumeSignal:
      relVol === null
        ? 'Average volume baseline unavailable'
        : relVol >= 1.8
          ? 'Significantly elevated volume (>=1.8x average)'
          : relVol >= 1.2
            ? 'Above-average volume (1.2x-1.8x)'
            : relVol <= 0.7
              ? 'Subdued / light volume (<=0.7x)'
              : 'Normal trading volume',
    drawdownFrom52WHighPct,
    upsideFrom52WLowPct,
    intradayRangePositionPct: intradayRangePosPct,
  };
}

export async function executeNorthManTool(
  toolName: string,
  callId: string,
  rawArgs: Record<string, unknown>,
  artifacts: CollectedResearchArtifacts
): Promise<Record<string, unknown>> {
  const startMs = Date.now();
  const safeArgs = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const memoKey = `${toolName}:${JSON.stringify(safeArgs)}`;

  if (artifacts.memoCache.has(memoKey)) {
    const cached = artifacts.memoCache.get(memoKey) as Record<string, unknown>;
    return { ...cached, _cachedThisTurn: true };
  }

  if (!NON_CACHEABLE_TOOLS.has(toolName)) {
    const shared = SHARED_TOOL_CACHE.get(memoKey);
    if (shared && shared.expiresAt > Date.now()) {
      for (const sp of shared.specialists) artifacts.specialistsUsed.add(sp);
      for (const inst of shared.resolvedInstruments) artifacts.resolvedInstruments.add(inst);
      for (const cit of shared.citations) addCitation(artifacts, cit);
      for (const ch of shared.charts) addChart(artifacts, ch);
      artifacts.toolTraces.push({
        callId,
        toolName,
        argsSummary: sanitizeUntrustedText(JSON.stringify(safeArgs), 140),
        status: shared.status,
        sourceName: shared.meta?.sourceName,
        observationTimestamp: shared.meta?.observationTimestamp ?? null,
        dataStatus: shared.meta?.dataStatus,
        latencyMs: Date.now() - startMs,
      });
      artifacts.memoCache.set(memoKey, shared.payload);
      return { ...shared.payload, _cachedRecent: true };
    }
  }

  const citBeforeCount = artifacts.citations.length;
  const chartBeforeCount = artifacts.charts.length;
  const instBefore = new Set(artifacts.resolvedInstruments);
  const specBefore = new Set(artifacts.specialistsUsed);

  const finish = (
    status: AiToolExecutionTrace['status'],
    payload: Record<string, unknown>,
    meta?: { sourceName?: string; observationTimestamp?: string | null; dataStatus?: string }
  ): Record<string, unknown> => {
    const trace: AiToolExecutionTrace = {
      callId,
      toolName,
      argsSummary: sanitizeUntrustedText(JSON.stringify(safeArgs), 140),
      status,
      sourceName: meta?.sourceName,
      observationTimestamp: meta?.observationTimestamp ?? null,
      dataStatus: meta?.dataStatus,
      latencyMs: Date.now() - startMs,
    };
    artifacts.toolTraces.push(trace);
    artifacts.memoCache.set(memoKey, payload);

    if (status === 'ok' && !NON_CACHEABLE_TOOLS.has(toolName)) {
      if (SHARED_TOOL_CACHE.size > 90) {
        const oldestKey = SHARED_TOOL_CACHE.keys().next().value;
        if (oldestKey) SHARED_TOOL_CACHE.delete(oldestKey);
      }
      SHARED_TOOL_CACHE.set(memoKey, {
        expiresAt: Date.now() + TOOL_CACHE_TTL_MS,
        status,
        payload,
        meta,
        citations: artifacts.citations.slice(citBeforeCount),
        charts: artifacts.charts.slice(chartBeforeCount),
        resolvedInstruments: Array.from(artifacts.resolvedInstruments).filter((x) => !instBefore.has(x)),
        specialists: Array.from(artifacts.specialistsUsed).filter((x) => !specBefore.has(x)),
      });
    }
    return payload;
  };

  try {
    switch (toolName) {
      case 'resolve_instrument': {
        artifacts.onStage?.('identifying_instrument', 'Identifying securities & asset classes', String(safeArgs.query ?? ''));
        const q = sanitizeUntrustedText(safeArgs.query, 100);
        const limit = Math.min(16, Math.max(1, Number(safeArgs.limit) || 8));
        const hits = await searchAllAssetClasses(q, limit);
        for (const h of hits.slice(0, 3)) {
          artifacts.resolvedInstruments.add(`${h.identifier} (${h.assetClass})`);
        }
        return finish(
          hits.length > 0 ? 'ok' : 'unavailable',
          {
            query: q,
            count: hits.length,
            matches: hits.map((h) => ({
              identifier: h.identifier,
              title: sanitizeUntrustedText(h.title, 120),
              assetClass: h.assetClass,
              badge: h.badge,
              subtitle: sanitizeUntrustedText(h.subtitle, 100),
              latestMetric: h.metricRight,
              metricSub: h.metricSub,
              route: h.route,
            })),
          },
          { sourceName: 'NorthMan Unified Security Master', dataStatus: hits.length > 0 ? 'LIVE' : 'UNAVAILABLE' }
        );
      }

      case 'get_current_market_status': {
        const now = new Date();
        const istStr = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
        const etStr = now.toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' });
        const istObj = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
        const istDay = istObj.getDay();
        const istMin = istObj.getHours() * 60 + istObj.getMinutes();
        const indiaOpen = istDay !== 0 && istDay !== 6 && istMin >= 555 && istMin <= 930;
        const etObj = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
        const etDay = etObj.getDay();
        const etMin = etObj.getHours() * 60 + etObj.getMinutes();
        const usOpen = etDay !== 0 && etDay !== 6 && etMin >= 570 && etMin <= 960;

        return finish(
          'ok',
          {
            utcIso: now.toISOString(),
            indiaIst: istStr,
            usEastern: etStr,
            nseBseStatus: indiaOpen ? 'OPEN' : 'CLOSED',
            usEquitiesStatus: usOpen ? 'OPEN' : 'CLOSED',
          },
          { sourceName: 'NorthMan Market Clock', observationTimestamp: now.toISOString(), dataStatus: 'LIVE' }
        );
      }

      case 'get_market_indices': {
        artifacts.specialistsUsed.add('Market Intelligence Analyst');
        artifacts.onStage?.('retrieving_market_data', 'Retrieving benchmark market indices');
        const region = String(safeArgs.region ?? 'all').toLowerCase();
        const filter = sanitizeUntrustedText(safeArgs.filter, 60).toLowerCase();

        const [inOverview, inDir, glDir] = await Promise.all([
          region === 'global' ? Promise.resolve(null) : equityResearchService.getIndianMarketOverview(),
          region === 'global' ? Promise.resolve(null) : getIndianIndexDirectory(),
          region === 'india' ? Promise.resolve(null) : globalEquityService.getGlobalIndexDirectory(),
        ]);

        const indiaIndices = [
          ...(inOverview?.headlineIndices ?? []),
          ...(inOverview?.broaderIndices ?? []),
          ...(inOverview?.sectorIndices ?? []),
        ].filter((idx) => !filter || `${idx.symbol} ${idx.name}`.toLowerCase().includes(filter));

        const propIndices = (inDir?.items ?? [])
          .filter((i) => i.isNorthManProprietary)
          .filter((i) => !filter || `${i.symbol} ${i.name}`.toLowerCase().includes(filter));

        const globalIndices = (glDir?.items ?? []).filter(
          (i) => !filter || `${i.symbol} ${i.name} ${i.country}`.toLowerCase().includes(filter)
        );

        const nowIso = new Date().toISOString();
        addCitation(artifacts, {
          id: 'cit-market-indices',
          title: 'Indian & Global Market Index Feeds',
          sourceName: 'NSE / BSE / Global Benchmarks via Yahoo Finance',
          observationDate: nowIso.slice(0, 10),
          retrievedAt: nowIso,
          category: 'Market Data',
          dataStatus: 'DELAYED',
        });

        return finish(
          'ok',
          {
            retrievedAt: nowIso,
            indiaIndices: indiaIndices.slice(0, 15),
            northmanProprietaryIndices: propIndices.map((p) => ({
              symbol: p.symbol,
              name: p.name,
              level: p.lastValue,
              changePercent: p.changePercent,
              status: p.status,
            })),
            globalIndices: globalIndices.slice(0, 14).map((g) => ({
              symbol: g.symbol,
              name: g.name,
              country: g.country,
              currency: g.currency,
              level: g.value,
              changePercent: g.changePercent,
              status: g.status,
            })),
          },
          { sourceName: 'NorthMan Market Indices Engine', observationTimestamp: nowIso, dataStatus: 'DELAYED' }
        );
      }

      case 'get_sector_performance_and_movers': {
        artifacts.specialistsUsed.add('Market Intelligence Analyst');
        artifacts.onStage?.('retrieving_market_data', 'Analyzing market breadth, gainers, losers & sector heatmap');
        const market = String(safeArgs.market ?? 'india').toLowerCase() === 'global' ? 'global' : 'india';
        const periodRaw = String(safeArgs.period ?? '1D').toUpperCase();
        const period = (['1D', '1W', '1M', '3M', '6M', '1Y'].includes(periodRaw) ? periodRaw : '1D') as
          | '1D'
          | '1W'
          | '1M'
          | '3M'
          | '6M'
          | '1Y';

        const [heatmap, inOverview] = await Promise.all([
          getHeatmapPayload(market, period),
          market === 'india' ? equityResearchService.getIndianMarketOverview() : Promise.resolve(null),
        ]);

        if (heatmap.sectorNodes.length > 0) {
          addChart(artifacts, {
            id: `sector-heatmap-${market}-${period}`,
            type: 'bar_comparison',
            title: `${market === 'india' ? 'Indian Market' : 'Global Market'} Sector Performance (${period})`,
            unit: '%',
            dateRange: period,
            sourceLabel: 'NorthMan Sector Heatmap Engine',
            dataStatus: heatmap.feedStatus?.toUpperCase?.() ?? 'DELAYED',
            bars: heatmap.sectorNodes.slice(0, 10).map((s) => ({
              label: s.name,
              value: s.changePercent,
              color: s.changePercent >= 0 ? '#00D084' : '#FF5A5F',
              note: s.topStock ? `Leader: ${s.topStock.symbol} (${s.topStock.changePercent >= 0 ? '+' : ''}${s.topStock.changePercent.toFixed(2)}%)` : undefined,
            })),
          });
        }

        const sortedByChange = [...heatmap.stocks].sort((a, b) => b.changePercent - a.changePercent);
        const topGainers = sortedByChange.filter((s) => s.changePercent > 0).slice(0, 6);
        const topLosers = [...sortedByChange].reverse().filter((s) => s.changePercent < 0).slice(0, 6);

        return finish(
          'ok',
          {
            market,
            period,
            feedStatus: heatmap.feedStatus,
            breadth: inOverview?.breadth ?? null,
            sectors: heatmap.sectorNodes.slice(0, 12),
            topGainers: topGainers.map((g) => ({
              symbol: g.symbol,
              name: g.name,
              price: g.price,
              changePercent: g.changePercent,
              sector: g.sector,
            })),
            topLosers: topLosers.map((l) => ({
              symbol: l.symbol,
              name: l.name,
              price: l.price,
              changePercent: l.changePercent,
              sector: l.sector,
            })),
          },
          { sourceName: 'NorthMan Heatmap & Breadth Engine', observationTimestamp: heatmap.lastUpdated, dataStatus: 'DELAYED' }
        );
      }

      case 'get_security_quote': {
        artifacts.specialistsUsed.add('Equity Research Analyst');
        const identifier = sanitizeUntrustedText(safeArgs.identifier, 40);
        artifacts.onStage?.('retrieving_market_data', `Fetching quote & valuation snapshot for ${identifier}`);
        const target = await resolveEquityTarget(identifier, String(safeArgs.market ?? 'auto'));
        if (!target) {
          return finish('unavailable', { error: `Security '${identifier}' not found in Indian or Global equity universes.` }, { dataStatus: 'UNAVAILABLE' });
        }

        artifacts.resolvedInstruments.add(`${target.symbol} (${target.market})`);
        if (target.market === 'india') {
          const profile = await equityResearchService.getStockResearchProfile(target.symbol);
          if (!profile) {
            return finish('unavailable', { error: `Quote unavailable for ${target.symbol}` }, { dataStatus: 'UNAVAILABLE' });
          }
          addCitation(artifacts, {
            id: `cit-quote-in-${target.symbol}`,
            title: `${profile.security.name} (${profile.security.primarySymbol}) NSE/BSE Profile & Quote`,
            sourceName: 'NSE/BSE Security Master + Yahoo Finance',
            observationDate: profile.marketMetrics.lastUpdated.slice(0, 10),
            retrievedAt: profile.marketMetrics.lastUpdated,
            category: 'Market Data',
            dataStatus: profile.marketMetrics.feedStatus.toUpperCase(),
          });
          return finish(
            'ok',
            {
              market: 'india',
              currency: 'INR',
              symbol: profile.security.primarySymbol,
              isin: profile.security.isin,
              name: profile.security.name,
              exchanges: profile.security.exchanges,
              sector: profile.security.sector,
              industry: profile.security.industry,
              price: profile.marketMetrics.price,
              changeAbs: profile.marketMetrics.changeAbs,
              changePercent: profile.marketMetrics.changePercent,
              previousClose: profile.marketMetrics.previousClose,
              dayHigh: profile.marketMetrics.dayHigh,
              dayLow: profile.marketMetrics.dayLow,
              week52High: profile.marketMetrics.week52High,
              week52Low: profile.marketMetrics.week52Low,
              volume: profile.marketMetrics.volume,
              avgVolume: profile.marketMetrics.avgVolume,
              marketCapCr: profile.marketMetrics.marketCapCr,
              pe: profile.security.pe,
              pb: profile.security.pb,
              beta: profile.marketMetrics.beta,
              feedStatus: profile.marketMetrics.feedStatus,
              lastUpdated: profile.marketMetrics.lastUpdated,
              analyticalContext: buildQuoteAnalyticalContext({
                price: profile.marketMetrics.price,
                dayHigh: profile.marketMetrics.dayHigh,
                dayLow: profile.marketMetrics.dayLow,
                week52High: profile.marketMetrics.week52High,
                week52Low: profile.marketMetrics.week52Low,
                volume: profile.marketMetrics.volume,
                avgVolume: profile.marketMetrics.avgVolume,
              }),
            },
            { sourceName: 'NSE/BSE Equity Engine', observationTimestamp: profile.marketMetrics.lastUpdated, dataStatus: profile.marketMetrics.feedStatus.toUpperCase() }
          );
        } else {
          const profile = await globalEquityService.getGlobalStockProfile(target.symbol);
          if (!profile) {
            return finish('unavailable', { error: `Global quote unavailable for ${target.symbol}` }, { dataStatus: 'UNAVAILABLE' });
          }
          addCitation(artifacts, {
            id: `cit-quote-gl-${target.symbol}`,
            title: `${profile.security.name} (${profile.security.displayTicker}) Global Quote`,
            sourceName: `${profile.security.exchange} / SEC EDGAR / Yahoo Finance`,
            observationDate: profile.marketMetrics.lastUpdated.slice(0, 10),
            retrievedAt: profile.marketMetrics.lastUpdated,
            category: 'Market Data',
            dataStatus: profile.marketMetrics.feedStatus.toUpperCase(),
          });
          return finish(
            'ok',
            {
              market: 'global',
              currency: profile.marketMetrics.reportingCurrency,
              symbol: profile.security.symbol,
              displayTicker: profile.security.displayTicker,
              name: profile.security.name,
              exchange: profile.security.exchange,
              country: profile.security.country,
              sector: profile.security.sector,
              industry: profile.security.industry,
              price: profile.marketMetrics.price,
              priceInr: profile.marketMetrics.priceInr,
              changeAbs: profile.marketMetrics.changeAbs,
              changePercent: profile.marketMetrics.changePercent,
              previousClose: profile.marketMetrics.previousClose,
              week52High: profile.marketMetrics.week52High,
              week52Low: profile.marketMetrics.week52Low,
              volume: profile.marketMetrics.volume,
              marketCap: profile.marketMetrics.marketCap,
              marketCapInrCr: profile.marketMetrics.marketCapInrCr,
              pe: profile.security.pe,
              pb: profile.security.pb,
              beta: profile.marketMetrics.beta,
              feedStatus: profile.marketMetrics.feedStatus,
              lastUpdated: profile.marketMetrics.lastUpdated,
              analyticalContext: buildQuoteAnalyticalContext({
                price: profile.marketMetrics.price,
                week52High: profile.marketMetrics.week52High,
                week52Low: profile.marketMetrics.week52Low,
                volume: profile.marketMetrics.volume,
              }),
            },
            { sourceName: 'Global Equity Engine', observationTimestamp: profile.marketMetrics.lastUpdated, dataStatus: profile.marketMetrics.feedStatus.toUpperCase() }
          );
        }
      }

      case 'get_price_history_and_technicals': {
        artifacts.specialistsUsed.add('Technical Market Analyst');
        const identifier = sanitizeUntrustedText(safeArgs.identifier, 40);
        artifacts.onStage?.('calculating_indicators', `Computing OHLCV technical indicators for ${identifier}`);
        const target = await resolveEquityTarget(identifier, String(safeArgs.market ?? 'auto'));
        if (!target) {
          return finish('unavailable', { error: `Security '${identifier}' not found.` }, { dataStatus: 'UNAVAILABLE' });
        }
        artifacts.resolvedInstruments.add(`${target.symbol} (${target.market})`);

        const rawPeriod = String(safeArgs.period ?? '1Y').toUpperCase();
        const period: StockChartPeriod = (['1M', '3M', '6M', '1Y', '3Y', '5Y'].includes(rawPeriod) ? rawPeriod : '1Y') as StockChartPeriod;

        const chart =
          target.market === 'india'
            ? await equityResearchService.getStockChart(target.symbol, period)
            : await globalEquityService.getGlobalStockChart(target.symbol, period);

        if (!chart || chart.points.length === 0) {
          return finish('unavailable', { error: `Historical OHLCV unavailable for ${target.symbol}` }, { dataStatus: 'UNAVAILABLE' });
        }

        const bars = normalizeOhlcvFromStockChart(chart.points);
        const benchmarkSeries: NavPoint[] = chart.points
          .filter((p) => typeof p.benchmarkClose === 'number' && p.benchmarkClose > 0)
          .map((p) => ({
            date: /^\d+$/.test(p.time) ? new Date(Number(p.time) * 1000).toISOString().slice(0, 10) : p.time.slice(0, 10),
            value: p.benchmarkClose!,
          }));

        const tech = computeTechnicalAnalysisSummary(target.symbol, bars, benchmarkSeries);

        // Compute SMA20 / SMA50 arrays for the visual candlestick overlay
        const recentCandles = bars.slice(-70);
        const calcSmaSlice = (w: number) => {
          const pts: Array<{ date: string; value: number }> = [];
          const startIdx = Math.max(w - 1, bars.length - 70);
          for (let i = startIdx; i < bars.length; i += 1) {
            let sum = 0;
            for (let j = i - w + 1; j <= i; j += 1) sum += bars[j].close;
            pts.push({
              date: new Date(bars[i].time * 1000).toISOString().slice(0, 10),
              value: Number((sum / w).toFixed(2)),
            });
          }
          return pts;
        };

        addChart(artifacts, {
          id: `tech-candle-${target.symbol}-${period}`,
          type: 'price_candlestick',
          title: `${target.symbol} Price Action & Moving Averages (${period})`,
          subtitle: `SMA 20 (Cyan) & SMA 50 (Gold) · vs ${chart.benchmarkName}`,
          unit: target.market === 'india' ? 'INR' : 'Currency',
          dateRange: `${recentCandles[0] ? new Date(recentCandles[0].time * 1000).toISOString().slice(0, 10) : ''} to ${tech.latestDate ?? ''}`,
          sourceLabel: 'NorthMan OHLCV & Technical Engine',
          dataStatus: chart.status?.toUpperCase?.() ?? 'HISTORICAL',
          candles: recentCandles.map((b) => ({
            date: new Date(b.time * 1000).toISOString().slice(0, 10),
            open: Number(b.open.toFixed(2)),
            high: Number(b.high.toFixed(2)),
            low: Number(b.low.toFixed(2)),
            close: Number(b.close.toFixed(2)),
            volume: b.volume,
          })),
          sma20: calcSmaSlice(20),
          sma50: calcSmaSlice(50),
        });

        addCitation(artifacts, {
          id: `cit-tech-${target.symbol}`,
          title: `${target.symbol} Historical OHLCV Series & Calculated Indicators`,
          sourceName: `Exchange OHLCV Feed (${chart.benchmarkName} Benchmark)`,
          observationDate: tech.latestDate,
          retrievedAt: chart.lastUpdated,
          category: 'Calculated Engine',
          dataStatus: 'CALCULATED',
        });

        return finish(
          'ok',
          {
            market: target.market,
            period,
            benchmark: chart.benchmarkName,
            technicalSummary: tech,
          },
          { sourceName: 'NorthMan Quantitative Technical Engine', observationTimestamp: tech.latestDate, dataStatus: 'CALCULATED' }
        );
      }

      case 'get_company_fundamentals_and_peers': {
        artifacts.specialistsUsed.add('Fundamental Analysis Analyst');
        const identifier = sanitizeUntrustedText(safeArgs.identifier, 40);
        artifacts.onStage?.('investigating_disclosures', `Retrieving financial statements, ratios & peers for ${identifier}`);
        const target = await resolveEquityTarget(identifier, String(safeArgs.market ?? 'auto'));
        if (!target) {
          return finish('unavailable', { error: `Company '${identifier}' not found.` }, { dataStatus: 'UNAVAILABLE' });
        }
        artifacts.resolvedInstruments.add(`${target.symbol} (${target.market})`);

        const trimStatement = (stmt: { title: string; periods: string[]; rows: Array<{ label: string; unit: string; valuesByPeriod: Record<string, number | null> }>; quality?: { source?: string; unit?: string } }) => ({
          title: stmt.title,
          unit: stmt.quality?.unit ?? stmt.rows[0]?.unit ?? 'Millions/Cr',
          periods: stmt.periods.slice(0, 4),
          rows: stmt.rows.slice(0, 10).map((r) => ({
            label: r.label,
            values: stmt.periods.slice(0, 4).reduce<Record<string, number | null>>((acc, p) => {
              acc[p] = r.valuesByPeriod[p] ?? null;
              return acc;
            }, {}),
          })),
        });

        if (target.market === 'india') {
          const p = await equityResearchService.getStockResearchProfile(target.symbol);
          if (!p) return finish('unavailable', { error: `Profile unavailable for ${target.symbol}` }, { dataStatus: 'UNAVAILABLE' });

          addCitation(artifacts, {
            id: `cit-fund-in-${target.symbol}`,
            title: `${p.security.name} Consolidated Statements, Ratios & Peer Benchmarks`,
            sourceName: p.ratios.quality.source,
            observationDate: p.marketMetrics.lastUpdated.slice(0, 10),
            retrievedAt: p.marketMetrics.lastUpdated,
            category: 'Official Disclosure',
            dataStatus: p.ratios.quality.status.toUpperCase(),
          });

          return finish(
            'ok',
            {
              market: 'india',
              currency: 'INR',
              symbol: p.security.primarySymbol,
              name: p.security.name,
              sector: p.security.sector,
              industry: p.security.industry,
              description: sanitizeUntrustedText(p.companyProfile.description, 450),
              headquarters: p.companyProfile.headquarters,
              employees: p.companyProfile.fullTimeEmployees,
              isBankOrFinancial: p.companyProfile.isBankOrFinancial,
              marketMetrics: {
                price: p.marketMetrics.price,
                changePercent: p.marketMetrics.changePercent,
                marketCapCr: p.marketMetrics.marketCapCr,
                enterpriseValueCr: p.marketMetrics.enterpriseValueCr,
                epsTtm: p.marketMetrics.epsTtm,
                bookValuePerShare: p.marketMetrics.bookValuePerShare,
              },
              ratioGroups: p.ratios.groups.map((g) => ({
                category: g.category,
                items: g.items.map((i) => ({ label: i.label, formatted: i.formatted, value: i.value, status: i.status })),
              })),
              annualIncome: trimStatement(p.statements.consolidatedAnnualIncome),
              quarterlyIncome: trimStatement(p.statements.consolidatedQuarterlyIncome),
              annualBalance: trimStatement(p.statements.consolidatedAnnualBalance),
              annualCashflow: trimStatement(p.statements.consolidatedAnnualCashflow),
              peerBenchmarks: p.valuation.peerBenchmarks,
              peers: p.peers.rows.slice(0, 6),
              analyticalContext: {
                peerMedianPE: computeMedian(p.peers.rows.map((r) => r.pe)),
                peerMedianPB: computeMedian(p.peers.rows.map((r) => r.pb)),
                peerMedianROEPct: computeMedian(p.peers.rows.map((r) => r.roePct)),
                subjectPE: p.security.pe,
                subjectPB: p.security.pb,
                subjectROEPct: p.security.roe,
              },
              shareholding: {
                promoterPct: p.shareholding.promoterPct,
                institutionsPct: p.shareholding.institutionsPct,
                publicAndOtherPct: p.shareholding.publicAndOtherPct,
                topInstitutions: p.shareholding.topInstitutions.slice(0, 5),
                pledgeNote: p.shareholding.pledgeAvailabilityNote,
              },
              recentCorporateActions: p.corporateActions.events.slice(0, 6),
            },
            { sourceName: p.ratios.quality.source, observationTimestamp: p.marketMetrics.lastUpdated, dataStatus: 'DISCLOSED' }
          );
        } else {
          const p = await globalEquityService.getGlobalStockProfile(target.symbol);
          if (!p) return finish('unavailable', { error: `Global profile unavailable for ${target.symbol}` }, { dataStatus: 'UNAVAILABLE' });

          addCitation(artifacts, {
            id: `cit-fund-gl-${target.symbol}`,
            title: `${p.security.name} (${p.security.displayTicker}) Fundamentals & Regulatory Filings`,
            sourceName: p.statements.dataSourceNote,
            url: p.filings.items[0]?.documentUrl,
            observationDate: p.filings.items[0]?.filingDate ?? p.marketMetrics.lastUpdated.slice(0, 10),
            retrievedAt: p.marketMetrics.lastUpdated,
            category: p.filings.cik ? 'Official Disclosure' : 'Market Data',
            dataStatus: p.ratios.quality.status.toUpperCase(),
          });

          return finish(
            'ok',
            {
              market: 'global',
              currency: p.marketMetrics.reportingCurrency,
              symbol: p.security.symbol,
              name: p.security.name,
              exchange: p.security.exchange,
              country: p.security.country,
              sector: p.security.sector,
              industry: p.security.industry,
              description: sanitizeUntrustedText(p.companyProfile.description, 450),
              marketMetrics: {
                price: p.marketMetrics.price,
                priceInr: p.marketMetrics.priceInr,
                changePercent: p.marketMetrics.changePercent,
                marketCap: p.marketMetrics.marketCap,
                marketCapInrCr: p.marketMetrics.marketCapInrCr,
                epsTtm: p.marketMetrics.epsTtm,
              },
              ratioGroups: p.ratios.groups.map((g) => ({
                category: g.category,
                items: g.items.map((i) => ({ label: i.label, formatted: i.formatted, value: i.value, status: i.status })),
              })),
              annualIncome: trimStatement(p.statements.annualIncome),
              quarterlyIncome: trimStatement(p.statements.quarterlyIncome),
              annualBalance: trimStatement(p.statements.annualBalance),
              annualCashflow: trimStatement(p.statements.annualCashflow),
              peerBenchmarks: p.valuation.peerBenchmarks,
              peers: p.peers.rows.slice(0, 6),
              analyticalContext: {
                peerMedianPE: computeMedian(p.peers.rows.map((r) => r.pe)),
                peerMedianPB: computeMedian(p.peers.rows.map((r) => r.pb)),
                peerMedianROEPct: computeMedian(p.peers.rows.map((r) => r.roePct)),
                subjectPE: p.security.pe,
                subjectPB: p.security.pb,
                subjectROEPct: p.security.roe,
              },
              secFilings: p.filings.items.slice(0, 6).map((f) => ({
                form: f.form,
                filingDate: f.filingDate,
                description: sanitizeUntrustedText(f.description, 120),
                documentUrl: f.documentUrl,
              })),
            },
            { sourceName: p.ratios.quality.source, observationTimestamp: p.marketMetrics.lastUpdated, dataStatus: 'DISCLOSED' }
          );
        }
      }

      case 'search_financial_news': {
        artifacts.specialistsUsed.add('News & Disclosure Analyst');
        const query = sanitizeUntrustedText(safeArgs.query, 120);
        artifacts.onStage?.('investigating_disclosures', `Scanning LiveMint & Economic Times feeds for "${query}"`);
        const limit = Math.min(12, Math.max(1, Number(safeArgs.limit) || 6));
        const res = await searchLiveFinancialNews(query, limit);

        for (const a of res.articles.slice(0, 4)) {
          addCitation(artifacts, {
            id: `cit-news-${a.id}`,
            title: sanitizeUntrustedText(a.title, 160),
            sourceName: a.source,
            url: a.url,
            observationDate: a.publishedAt.slice(0, 10),
            retrievedAt: res.fetchedAt,
            category: 'Financial News',
            dataStatus: 'LIVE',
          });
        }

        return finish(
          res.status === 'ok' ? 'ok' : 'unavailable',
          {
            query,
            fetchedAt: res.fetchedAt,
            articleCount: res.articles.length,
            articles: res.articles.map((a) => ({
              title: sanitizeUntrustedText(a.title, 180),
              summary: sanitizeUntrustedText(a.summary, 240),
              source: a.source,
              publishedAt: a.publishedAt,
              category: a.category,
              url: isSafeHttpUrl(a.url) ? a.url : undefined,
            })),
            note: res.articles.length === 0 ? 'No matching articles in live RSS feeds; consider corroborating with Google Search.' : undefined,
          },
          { sourceName: 'LiveMint & Economic Times RSS Feeds', observationTimestamp: res.fetchedAt, dataStatus: res.status === 'ok' ? 'LIVE' : 'UNAVAILABLE' }
        );
      }

      case 'get_macro_and_yield_curves': {
        artifacts.specialistsUsed.add('Macroeconomic Analyst');
        artifacts.specialistsUsed.add('Fixed Income Analyst');
        artifacts.onStage?.('retrieving_market_data', 'Loading RBI policy rates, Sovereign curves, US Treasury curve & FX rates');

        const [fi, fx] = await Promise.all([
          fixedIncomeService.getFixedIncomeAnalytics(),
          getFxRatesSnapshot(),
        ]);

        const curves: Array<{ id: string; label: string; color: string; dashed?: boolean; points: Array<{ tenor: string; years: number; yieldPct: number }> }> = [];
        const inPts = fi.indiaCurve.points
          .filter((p) => p.yieldPct !== null && Number.isFinite(p.yieldPct))
          .map((p) => ({ tenor: p.tenorLabel, years: p.tenorYears, yieldPct: p.yieldPct! }));
        if (inPts.length > 0) {
          curves.push({ id: 'in-sov', label: 'India RBI Sovereign Anchors', color: '#00D084', points: inPts });
        }
        const usPts = fi.usTreasuryCurve.points
          .filter((p) => p.yieldPct !== null && Number.isFinite(p.yieldPct))
          .map((p) => ({ tenor: p.tenorLabel, years: p.tenorYears, yieldPct: p.yieldPct! }));
        if (usPts.length > 0) {
          curves.push({ id: 'us-tsy', label: 'US Treasury Par Curve', color: '#3185FF', dashed: true, points: usPts });
        }

        if (curves.length > 0) {
          addChart(artifacts, {
            id: 'macro-yield-curves',
            type: 'yield_curve',
            title: 'India Sovereign Anchors vs US Treasury Yield Curve',
            subtitle: `US 2s10s Spread: ${fi.usTreasuryCurve.spread10YMinus2YBps ?? 'N/A'} bps (${fi.usTreasuryCurve.curveShape})`,
            unit: '%',
            dateRange: fi.indiaCurve.benchmarkDate ?? fi.usTreasuryCurve.benchmarkDate ?? 'Latest',
            sourceLabel: 'Reserve Bank of India & U.S. Department of the Treasury',
            dataStatus: 'LIVE',
            curves,
          });
        }

        addCitation(artifacts, {
          id: 'cit-rbi-macro',
          title: 'RBI Policy Corridor, T-Bill Cut-Offs & G-Sec Reference Rates',
          sourceName: 'Reserve Bank of India',
          url: 'https://www.rbi.org.in/',
          observationDate: fi.indiaCurve.benchmarkDate,
          retrievedAt: fi.retrievedAt,
          category: 'Exchange / Regulator',
          dataStatus: 'LIVE',
        });
        addCitation(artifacts, {
          id: 'cit-us-tsy',
          title: 'U.S. Treasury Daily Par Yield Curve Rates',
          sourceName: 'U.S. Department of the Treasury',
          url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/',
          observationDate: fi.usTreasuryCurve.benchmarkDate,
          retrievedAt: fi.retrievedAt,
          category: 'Exchange / Regulator',
          dataStatus: 'LIVE',
        });

        return finish(
          'ok',
          {
            retrievedAt: fi.retrievedAt,
            macroIndicators: fi.macroIndicators,
            indiaCurve: fi.indiaCurve,
            usTreasuryCurve: {
              benchmarkDate: fi.usTreasuryCurve.benchmarkDate,
              curveShape: fi.usTreasuryCurve.curveShape,
              spread10YMinus2YBps: fi.usTreasuryCurve.spread10YMinus2YBps,
              spread10YMinus3MBps: fi.usTreasuryCurve.spread10YMinus3MBps,
              points: fi.usTreasuryCurve.points.map((p) => ({
                tenor: p.tenorLabel,
                yieldPct: p.yieldPct,
                oneMonthAgoYieldPct: p.oneMonthAgoYieldPct,
                oneYearAgoYieldPct: p.oneYearAgoYieldPct,
              })),
            },
            fxRatesToInr: fx.ratesByCurrency,
          },
          { sourceName: 'RBI + U.S. Treasury + FX Snapshot', observationTimestamp: fi.indiaCurve.benchmarkDate, dataStatus: 'LIVE' }
        );
      }

      case 'get_mutual_fund_dossier': {
        artifacts.specialistsUsed.add('Mutual Fund Analyst');
        const q = sanitizeUntrustedText(safeArgs.schemeCodeOrQuery, 100);
        artifacts.onStage?.('retrieving_market_data', `Analyzing AMFI Mutual Fund dossier for ${q}`);

        let code = q.trim();
        if (!/^\d+$/.test(code)) {
          const dir = await mutualFundService.queryDirectory({ q, pageSize: 5 });
          if (dir.items[0]) {
            code = dir.items[0].schemeCode;
          }
        }
        const detail = await mutualFundService.getSchemeDetail(code);
        if (!detail) {
          return finish('unavailable', { error: `Mutual fund '${q}' not found in AMFI registry.` }, { dataStatus: 'UNAVAILABLE' });
        }

        artifacts.resolvedInstruments.add(`${detail.scheme.schemeCode} (${detail.scheme.schemeName})`);

        // Build rebased NAV vs Benchmark performance chart (1Y / max overlapping up to 252 obs)
        const recentNav = detail.navSeries.slice(-252);
        if (recentNav.length >= 10) {
          const navBase = recentNav[0].value;
          const benchMap = new Map(detail.benchmarkSeries.map((b) => [b.date, b.value]));
          let benchBase: number | null = null;
          const navRebased: Array<{ date: string; value: number }> = [];
          const benchRebased: Array<{ date: string; value: number }> = [];
          for (const pt of downsampleSeries(recentNav, 85)) {
            navRebased.push({ date: pt.date, value: Number(((pt.value / navBase) * 100).toFixed(2)) });
            const bv = benchMap.get(pt.date);
            if (bv && bv > 0) {
              if (benchBase === null) benchBase = bv;
              benchRebased.push({ date: pt.date, value: Number(((bv / benchBase) * 100).toFixed(2)) });
            }
          }
          const series = [{ id: 'fund', label: `${detail.scheme.schemeName.slice(0, 34)}`, color: '#00D084', points: navRebased }];
          if (benchRebased.length >= 10) {
            series.push({ id: 'bench', label: detail.benchmark.name, color: '#3185FF', points: benchRebased });
          }
          addChart(artifacts, {
            id: `mf-perf-${detail.scheme.schemeCode}`,
            type: 'line_comparison',
            title: `${detail.scheme.schemeName.slice(0, 48)} — Indexed Growth (Base 100)`,
            subtitle: `vs ${detail.benchmark.name}`,
            unit: 'Index (Base 100)',
            dateRange: `${recentNav[0].date} to ${recentNav[recentNav.length - 1].date}`,
            sourceLabel: 'AMFI NAV Registry & Benchmark Index',
            dataStatus: detail.scheme.navProvenance.status,
            series,
          });
        }

        addCitation(artifacts, {
          id: `cit-mf-${detail.scheme.schemeCode}`,
          title: `${detail.scheme.schemeName} (AMFI #${detail.scheme.schemeCode}) Official NAV & Metrics`,
          sourceName: detail.scheme.navProvenance.sourceName,
          url: detail.scheme.navProvenance.sourceUrl,
          observationDate: detail.scheme.navDate,
          retrievedAt: detail.scheme.navProvenance.retrievedAt,
          category: 'Exchange / Regulator',
          dataStatus: detail.scheme.navProvenance.status,
        });

        return finish(
          'ok',
          {
            scheme: detail.scheme,
            benchmark: detail.benchmark,
            periodicReturns: detail.periodicReturns,
            calendarYearReturns: detail.calendarYearReturns.slice(-6),
            riskMetrics: detail.riskMetrics,
            schemeDetails: detail.schemeDetails,
            portfolioDisclosureNote: detail.portfolioDisclosure.unavailableReason,
            riskRay: {
              overallScore: detail.riskRay.overallScore,
              riskBand: detail.riskRay.riskBand,
              summary: detail.riskRay.summary,
              completenessPct: detail.riskRay.dataCompletenessPct,
            },
            categoryPeers: detail.categoryPeers.slice(0, 5),
          },
          { sourceName: 'AMFI India / MFAPI', observationTimestamp: detail.scheme.navDate, dataStatus: detail.scheme.navProvenance.status }
        );
      }

      case 'compare_mutual_funds': {
        artifacts.specialistsUsed.add('Mutual Fund Analyst');
        const rawCodes = Array.isArray(safeArgs.schemeCodes)
          ? safeArgs.schemeCodes.map((c) => sanitizeUntrustedText(c, 60)).filter(Boolean).slice(0, 4)
          : [];
        if (rawCodes.length < 2) {
          return finish('error', { error: 'Provide at least 2 AMFI scheme codes or fund names to compare.' });
        }
        const codes: string[] = [];
        for (const raw of rawCodes) {
          if (/^\d{4,7}$/.test(raw.trim())) {
            codes.push(raw.trim());
          } else {
            const dir = await mutualFundService.queryDirectory({ q: raw, pageSize: 3 });
            if (dir.items[0]) {
              codes.push(dir.items[0].schemeCode);
            }
          }
        }
        if (codes.length < 2) {
          return finish('unavailable', { error: 'Could not resolve 2 valid AMFI mutual fund schemes to compare.' }, { dataStatus: 'UNAVAILABLE' });
        }
        artifacts.onStage?.('calculating_indicators', `Comparing ${codes.length} mutual funds on returns, risk & correlation`);
        const cmp = await mutualFundService.compareSchemes(codes);

        const colors = ['#00D084', '#3185FF', '#F5B942', '#A855F7'];
        const lineSeries = cmp.schemes
          .filter((s) => s.navSeries.length >= 10)
          .map((s, idx) => {
            const slice = downsampleSeries(s.navSeries.slice(-252), 80);
            const base = slice[0].value;
            return {
              id: s.scheme.schemeCode,
              label: `${s.scheme.schemeCode}: ${s.scheme.schemeName.slice(0, 28)}`,
              color: colors[idx % colors.length],
              points: slice.map((p) => ({ date: p.date, value: Number(((p.value / base) * 100).toFixed(2)) })),
            };
          });
        if (lineSeries.length >= 2) {
          addChart(artifacts, {
            id: `mf-cmp-${codes.join('-')}`,
            type: 'line_comparison',
            title: 'Mutual Fund Relative Growth Comparison (Trailing 1Y, Base 100)',
            unit: 'Index (Base 100)',
            dateRange: 'Trailing ~1Y',
            sourceLabel: 'AMFI Daily NAV History',
            dataStatus: 'CALCULATED',
            series: lineSeries,
          });
        }

        const bestSharpe = [...cmp.schemes]
          .filter((s) => typeof s.riskMetrics.sharpeRatio === 'number')
          .sort((a, b) => (b.riskMetrics.sharpeRatio ?? -99) - (a.riskMetrics.sharpeRatio ?? -99))[0];
        const lowestDrawdown = [...cmp.schemes]
          .filter((s) => typeof s.riskMetrics.maxDrawdownPct === 'number')
          .sort((a, b) => Math.abs(a.riskMetrics.maxDrawdownPct ?? 999) - Math.abs(b.riskMetrics.maxDrawdownPct ?? 999))[0];

        return finish(
          'ok',
          {
            categoryMismatchWarning: cmp.categoryMismatchWarning,
            planMismatchWarning: cmp.planMismatchWarning,
            correlationMatrix: cmp.correlationMatrix,
            overlapAnalysis: cmp.overlapAnalysis,
            analyticalComparison: {
              bestRiskAdjustedSharpeScheme: bestSharpe
                ? { code: bestSharpe.scheme.schemeCode, name: bestSharpe.scheme.schemeName, sharpe: bestSharpe.riskMetrics.sharpeRatio }
                : null,
              lowestMaxDrawdownScheme: lowestDrawdown
                ? { code: lowestDrawdown.scheme.schemeCode, name: lowestDrawdown.scheme.schemeName, maxDrawdownPct: lowestDrawdown.riskMetrics.maxDrawdownPct }
                : null,
            },
            schemes: cmp.schemes.map((s) => ({
              schemeCode: s.scheme.schemeCode,
              schemeName: s.scheme.schemeName,
              amcName: s.scheme.amcName,
              sebiCategory: s.scheme.sebiCategory,
              plan: s.scheme.plan,
              nav: s.scheme.nav,
              navDate: s.scheme.navDate,
              periodicReturns: s.periodicReturns,
              riskMetrics: s.riskMetrics,
              riskRayScore: s.riskRay.overallScore,
              riskBand: s.riskRay.riskBand,
            })),
          },
          { sourceName: 'AMFI NAV Comparison Engine', observationTimestamp: cmp.schemes[0]?.scheme.navDate ?? null, dataStatus: 'CALCULATED' }
        );
      }

      case 'get_etf_dossier': {
        artifacts.specialistsUsed.add('ETF Analyst');
        const id = sanitizeUntrustedText(safeArgs.symbolOrIsin, 40);
        artifacts.onStage?.('retrieving_market_data', `Analyzing ETF price, AMFI NAV, tracking error & liquidity for ${id}`);
        let detail = await etfResearchService.getEtfDetail(id);
        if (!detail) {
          const hit = await etfResearchService.queryDirectory({ q: id, pageSize: 3 });
          if (hit.items[0]) {
            detail = await etfResearchService.getEtfDetail(hit.items[0].symbol);
          }
        }
        if (!detail) {
          return finish('unavailable', { error: `ETF '${id}' not found in Indian ETF universe.` }, { dataStatus: 'UNAVAILABLE' });
        }

        artifacts.resolvedInstruments.add(`${detail.etf.symbol} (ETF)`);
        addCitation(artifacts, {
          id: `cit-etf-${detail.etf.symbol}`,
          title: `${detail.etf.symbol} (${detail.etf.name}) Exchange Quote & AMFI NAV`,
          sourceName: 'NSE India ETF Feed & AMFI NAV Registry',
          observationDate: detail.etf.officialNavDate ?? detail.etf.priceProvenance.observationDate,
          retrievedAt: detail.etf.priceProvenance.retrievedAt,
          category: 'Market Data',
          dataStatus: detail.etf.priceProvenance.status,
        });

        const pdPct = detail.trackingMetrics.latestPremiumDiscountPct;
        return finish(
          'ok',
          {
            etf: detail.etf,
            trackingMetrics: detail.trackingMetrics,
            periodicReturns: detail.periodicReturns,
            riskMetrics: detail.riskMetrics,
            holdingsNote: detail.holdings.unavailableReason,
            analyticalContext: {
              premiumDiscountInterpretation:
                pdPct === null
                  ? 'Official NAV comparison unavailable'
                  : Math.abs(pdPct) <= 0.35
                    ? `Trading tightly aligned with official NAV (${pdPct.toFixed(2)}%)`
                    : pdPct > 0.35
                      ? `Trading at ${pdPct.toFixed(2)}% premium to official NAV (execution spread caution)`
                      : `Trading at ${Math.abs(pdPct).toFixed(2)}% discount to official NAV`,
            },
            riskRay: {
              overallScore: detail.riskRay.overallScore,
              riskBand: detail.riskRay.riskBand,
              summary: detail.riskRay.summary,
            },
            sharkLens: detail.sharkLens.items,
          },
          { sourceName: 'NorthMan ETF Research Engine', observationTimestamp: detail.etf.officialNavDate, dataStatus: detail.etf.priceProvenance.status }
        );
      }

      case 'get_debt_security_and_valuation': {
        artifacts.specialistsUsed.add('Debt & Credit Analyst');
        const rawId = sanitizeUntrustedText(safeArgs.isinOrSymbol, 50);
        artifacts.onStage?.('calculating_indicators', `Running DCF yield & duration valuation for ${rawId}`);

        const cleanPrice = typeof safeArgs.cleanPrice === 'number' && Number.isFinite(safeArgs.cleanPrice) ? safeArgs.cleanPrice : null;
        const targetYtmPct = typeof safeArgs.targetYtmPct === 'number' && Number.isFinite(safeArgs.targetYtmPct) ? safeArgs.targetYtmPct : null;

        let detail = await debtSecuritiesService.getDetailByIsinOrSymbol(rawId, { cleanPrice, targetYtmPct });
        if (!detail) {
          const hit = await debtSecuritiesService.queryDirectory({ q: rawId, pageSize: 3 });
          if (hit.items[0]) {
            detail = await debtSecuritiesService.getDetailByIsinOrSymbol(hit.items[0].isin, { cleanPrice, targetYtmPct });
          }
        }
        if (!detail) {
          return finish('unavailable', { error: `Debt security '${rawId}' not found.` }, { dataStatus: 'UNAVAILABLE' });
        }

        artifacts.resolvedInstruments.add(`${detail.security.isin} (${detail.security.category})`);
        if (detail.scenarios.length > 0) {
          addChart(artifacts, {
            id: `debt-shock-${detail.security.isin}`,
            type: 'scenario_impact',
            title: `${detail.security.isin} — Bond Price Sensitivity Across Yield Shocks`,
            subtitle: `Mod. Duration ${detail.valuation.modifiedDurationYears?.toFixed(2) ?? 'N/A'}y · Convexity ${detail.valuation.convexity?.toFixed(2) ?? 'N/A'}`,
            unit: '% Price Impact',
            dateRange: `Maturity ${detail.security.maturityDate ?? 'N/A'}`,
            sourceLabel: 'NorthMan Fixed Income DCF Engine',
            dataStatus: detail.valuation.priceProvenanceStatus,
            scenarios: detail.scenarios.map((s) => ({
              label: s.label,
              yieldPct: s.newYieldPct,
              price: s.estimatedCleanPrice,
              pctChange: s.priceChangePct,
            })),
          });
        }

        addCitation(artifacts, {
          id: `cit-debt-${detail.security.isin}`,
          title: `${detail.security.isin} (${detail.security.name}) Structure & DCF Valuation`,
          sourceName: 'NSE India Debt Master & NorthMan Bond Valuation Engine',
          observationDate: detail.security.provenance.observationDate,
          retrievedAt: detail.security.provenance.retrievedAt,
          category: 'Calculated Engine',
          dataStatus: detail.valuation.priceProvenanceStatus,
        });

        return finish(
          'ok',
          {
            security: detail.security,
            valuation: detail.valuation,
            yieldShockScenarios: detail.scenarios,
            upcomingCashFlows: detail.cashFlows.slice(0, 6),
            issuerCredit: detail.issuerCredit,
            comparableBonds: detail.comparableBonds.slice(0, 4),
            riskRay: {
              modelName: detail.riskRay.modelName,
              overallScore: detail.riskRay.overallScore,
              riskBand: detail.riskRay.riskBand,
              summary: detail.riskRay.summary,
            },
          },
          { sourceName: 'NorthMan Debt DCF Engine', observationTimestamp: detail.security.provenance.observationDate, dataStatus: detail.valuation.priceProvenanceStatus }
        );
      }

      case 'get_riskray_assessment': {
        artifacts.specialistsUsed.add('RiskRay Risk Analyst');
        const assetClass = String(safeArgs.assetClass ?? 'equity').toLowerCase();
        const identifier = sanitizeUntrustedText(safeArgs.identifier, 50);
        artifacts.onStage?.('verifying_evidence', `Evaluating RiskRay multi-asset framework for ${identifier}`);

        if (assetClass === 'mutual_fund') {
          const mf = await mutualFundService.getSchemeDetail(identifier);
          if (!mf) return finish('unavailable', { error: `Mutual fund ${identifier} not found` });
          return finish('ok', { assetClass: 'mutual_fund', riskRay: mf.riskRay, scheme: mf.scheme }, { sourceName: mf.riskRay.modelName, dataStatus: mf.riskRay.status });
        }
        if (assetClass === 'etf') {
          const etf = await etfResearchService.getEtfDetail(identifier);
          if (!etf) return finish('unavailable', { error: `ETF ${identifier} not found` });
          return finish('ok', { assetClass: 'etf', riskRay: etf.riskRay, etf: etf.etf }, { sourceName: etf.riskRay.modelName, dataStatus: etf.riskRay.status });
        }
        if (assetClass === 'debt') {
          const debt = await debtSecuritiesService.getDetailByIsinOrSymbol(identifier);
          if (!debt) return finish('unavailable', { error: `Debt ISIN ${identifier} not found` });
          return finish('ok', { assetClass: 'debt', riskRay: debt.riskRay, security: debt.security }, { sourceName: debt.riskRay.modelName, dataStatus: debt.riskRay.status });
        }

        // Equity RiskRay: return honest framework status + real fundamental/market risk metrics
        const target = await resolveEquityTarget(identifier);
        if (!target) {
          return finish('ok', {
            frameworkName: 'NorthMan RiskRay Equity Architecture (8 Layers)',
            status: 'In Development — No synthetic scores generated',
            layersCount: RISKRAY_TAXONOMY.length,
            taxonomyPreview: RISKRAY_TAXONOMY.slice(0, 12).map((f) => ({ name: f.name, category: f.category, layer: f.layer })),
          });
        }
        if (target.market === 'india') {
          const p = await equityResearchService.getStockResearchProfile(target.symbol);
          return finish('ok', {
            symbol: target.symbol,
            riskRayStatus: p?.riskRay.status ?? 'In Development',
            riskRayNote: p?.riskRay.note ?? 'No synthetic RiskRay scores are generated for Indian equities; quantitative risk factors from fundamental/market filings are reported directly.',
            verifiedRiskMetrics: {
              beta: p?.marketMetrics.beta,
              debtToEquity: p?.security.debtToEquity,
              roePct: p?.security.roe,
              pe: p?.security.pe,
              promoterPct: p?.shareholding.promoterPct,
              pledgeNote: p?.shareholding.pledgeAvailabilityNote,
            },
            applicableTaxonomyCategories: Array.from(new Set(RISKRAY_TAXONOMY.map((f) => f.category))),
          }, { sourceName: 'NorthMan RiskRay Engine', dataStatus: 'DISCLOSED' });
        } else {
          const p = await globalEquityService.getGlobalStockProfile(target.symbol);
          return finish('ok', {
            symbol: target.symbol,
            riskRayStatus: 'Structural Taxonomy Active (No Synthetic Score)',
            verifiedRiskMetrics: {
              beta: p?.marketMetrics.beta,
              pe: p?.security.pe,
              pb: p?.security.pb,
              promoterOrInsiderPct: p?.ownership.promoterPct,
              institutionsPct: p?.ownership.institutionsPct,
            },
            applicableTaxonomyCategories: Array.from(new Set(RISKRAY_TAXONOMY.map((f) => f.category))),
          }, { sourceName: 'NorthMan RiskRay Engine', dataStatus: 'DISCLOSED' });
        }
      }

      case 'get_shark_lens_intelligence': {
        artifacts.specialistsUsed.add('Shark Lens Institutional Analyst');
        const symbol = sanitizeUntrustedText(safeArgs.symbol, 40);
        artifacts.onStage?.('investigating_disclosures', symbol ? `Checking Shark Lens institutional activity for ${symbol}` : 'Loading Shark Lens institutional overview');

        if (!symbol) {
          const overview = await sharkLensService.getOverview();
          addCitation(artifacts, {
            id: 'cit-shark-overview',
            title: 'Shark Lens Institutional Intelligence (SEC 13F & India FII/DII/AMFI)',
            sourceName: 'SEC EDGAR 13F-HR · NSE/BSE · AMFI',
            url: 'https://www.sec.gov/edgar/searchedgar/companysearch',
            observationDate: overview.retrievedAt.slice(0, 10),
            retrievedAt: overview.retrievedAt,
            category: 'Official Disclosure',
            dataStatus: overview.us.secStatus.toUpperCase(),
          });
          return finish('ok', {
            retrievedAt: overview.retrievedAt,
            india: {
              fiiDiiStatus: overview.india.fiiDiiStatus,
              fiiDiiNotice: overview.india.fiiDiiNotice,
              fiiDiiRows: overview.india.fiiDiiRows.slice(0, 5),
              bulkBlockStatus: overview.india.bulkBlockStatus,
              bulkBlockNotice: overview.india.bulkBlockNotice,
              bulkBlockDeals: overview.india.bulkBlockDeals.slice(0, 6),
            },
            us: {
              secStatus: overview.us.secStatus,
              institutionsTracked: overview.us.institutionsTracked.slice(0, 8).map((i) => ({
                id: i.id,
                name: i.name,
                filingDate: i.latestFilingDate ?? i.latestReportPeriod,
                totalValueUsdMn:
                  i.officialTotalValueUsd !== null ? Number((i.officialTotalValueUsd / 1e6).toFixed(2)) : null,
              })),
              recent13FHighlights: overview.us.recent13DGOrForm4.slice(0, 6),
            },
            topConsensusStocks: overview.consensus.slice(0, 8),
          }, { sourceName: 'Shark Lens Engine', observationTimestamp: overview.retrievedAt, dataStatus: 'DISCLOSED' });
        }

        const target = await resolveEquityTarget(symbol, String(safeArgs.market ?? 'auto'));
        if (!target) {
          return finish('unavailable', { error: `Symbol '${symbol}' not found for Shark Lens lookup.` }, { dataStatus: 'UNAVAILABLE' });
        }
        artifacts.resolvedInstruments.add(`${target.symbol} (${target.market})`);
        const activity = await sharkLensService.getStockInstitutionalActivity(target.market, target.symbol);

        addCitation(artifacts, {
          id: `cit-shark-${target.symbol}`,
          title: `${activity.companyName} (${activity.symbol}) Institutional Filings & Evidence`,
          sourceName: target.market === 'india' ? 'SEBI / NSE / Yahoo Ownership' : 'SEC EDGAR 13F/Form 4 & Institutional Ownership',
          url: activity.significantFilings[0]?.sourceUrl ?? activity.bulkBlockNotice?.sourceUrl,
          observationDate: activity.retrievedAt.slice(0, 10),
          retrievedAt: activity.retrievedAt,
          category: 'Official Disclosure',
          dataStatus: 'DISCLOSED',
        });

        return finish('ok', {
          symbol: activity.symbol,
          companyName: activity.companyName,
          market: activity.market,
          summary: activity.summary,
          topInstitutions: activity.institutionalHolders.slice(0, 6),
          topMutualFunds: activity.mutualFundHolders.slice(0, 5),
          secTrackedFilerChanges: activity.secTrackedFilerChanges.slice(0, 6),
          significantFilings: activity.significantFilings.slice(0, 8),
          insiderTransactions: activity.insiderTransactions.slice(0, 6),
          bulkBlockNotice: activity.bulkBlockNotice,
        }, { sourceName: 'Shark Lens Institutional Engine', observationTimestamp: activity.retrievedAt, dataStatus: 'DISCLOSED' });
      }

      case 'analyze_research_portfolio': {
        artifacts.specialistsUsed.add('Portfolio Research Analyst');
        const rawHoldings = Array.isArray(safeArgs.holdings) ? safeArgs.holdings.slice(0, 20) : [];
        if (rawHoldings.length === 0) {
          return finish('error', { error: 'No holdings supplied for portfolio analysis.' });
        }
        artifacts.onStage?.('calculating_indicators', `Resolving ${rawHoldings.length} holdings & running portfolio risk engine`);

        const parsedInputs: ResearchPortfolioHoldingInput[] = rawHoldings.map((h) => {
          const obj = h as Record<string, unknown>;
          return {
            identifier: sanitizeUntrustedText(obj.identifier, 40),
            assetClass:
              obj.assetClass === 'mutual_fund' || obj.assetClass === 'etf' || obj.assetClass === 'debt'
                ? obj.assetClass
                : obj.assetClass === 'equity'
                  ? 'equity'
                  : undefined,
            market: obj.market === 'global' ? 'global' : obj.market === 'india' ? 'india' : undefined,
            weightPct: typeof obj.weightPct === 'number' && Number.isFinite(obj.weightPct) ? obj.weightPct : undefined,
            amountInr: typeof obj.amountInr === 'number' && Number.isFinite(obj.amountInr) ? obj.amountInr : undefined,
          };
        });

        const fxSnap = await getFxRatesSnapshot();
        const resolved = await Promise.all(
          parsedInputs.map(async (input) => {
            const clean = input.identifier.trim().toUpperCase();
            if (!clean) return null;

            // Detect asset class if omitted
            let cls = input.assetClass;
            if (!cls) {
              if (/^\d{5,7}$/.test(clean)) cls = 'mutual_fund';
              else if (/^IN[0E][A-Z0-9]{9}$/.test(clean) && debtSecuritiesService.findByIdentifierSync(clean)) cls = 'debt';
              else if (etfResearchService.findBySymbolOrIsinSync(clean)) cls = 'etf';
              else cls = 'equity';
            }

            if (cls === 'mutual_fund') {
              const mf = await mutualFundService.getSchemeDetail(clean);
              if (!mf) return null;
              const r1 = computeHorizonReturnPct(mf.navSeries, 365).value;
              return {
                input,
                resolvedName: mf.scheme.schemeName,
                assetClass: 'mutual_fund' as const,
                sector: mf.scheme.sebiCategory,
                latestPriceOrNav: mf.scheme.nav,
                currency: 'INR',
                fxToInr: 1,
                return1YPct: r1,
                annualizedVolatilityPct: mf.riskMetrics.volatilityPct,
                modifiedDurationYears: mf.scheme.broadCategory === 'Debt' ? 3.5 : null,
                beta: mf.riskMetrics.beta,
                series: mf.navSeries.slice(-260),
              };
            }

            if (cls === 'etf') {
              const etf = await etfResearchService.getEtfDetail(clean);
              if (!etf) return null;
              const series = etf.navSeries.length >= 20 ? etf.navSeries : etf.priceSeries;
              const r1 = computeHorizonReturnPct(series, 365).value;
              return {
                input,
                resolvedName: etf.etf.name,
                assetClass: 'etf' as const,
                sector: etf.etf.category,
                latestPriceOrNav: etf.etf.marketPrice ?? etf.etf.officialNav,
                currency: 'INR',
                fxToInr: 1,
                return1YPct: r1,
                annualizedVolatilityPct: etf.riskMetrics.volatilityPct,
                modifiedDurationYears: etf.etf.category.includes('Debt') ? 2.5 : null,
                beta: etf.riskMetrics.beta,
                series: series.slice(-260),
              };
            }

            if (cls === 'debt') {
              const bond = await debtSecuritiesService.getDetailByIsinOrSymbol(clean);
              if (!bond) return null;
              return {
                input,
                resolvedName: bond.security.name,
                assetClass: 'debt' as const,
                sector: bond.security.category,
                latestPriceOrNav: bond.valuation.dirtyPrice,
                currency: 'INR',
                fxToInr: 1,
                return1YPct: bond.valuation.ytmPct,
                annualizedVolatilityPct:
                  bond.valuation.modifiedDurationYears !== null
                    ? Number((bond.valuation.modifiedDurationYears * 0.85).toFixed(2))
                    : 2.0,
                modifiedDurationYears: bond.valuation.modifiedDurationYears,
                beta: 0,
                series: [] as NavPoint[],
              };
            }

            // Equity
            const target = await resolveEquityTarget(clean, input.market);
            if (!target) return null;
            if (target.market === 'india') {
              const [prof, chart] = await Promise.all([
                equityResearchService.getStockResearchProfile(target.symbol),
                equityResearchService.getStockChart(target.symbol, '1Y'),
              ]);
              if (!prof) return null;
              const navPts: NavPoint[] = (chart?.points ?? []).map((pt) => ({
                date: pt.time.slice(0, 10),
                value: pt.close,
              }));
              const bars = normalizeOhlcvFromStockChart(chart?.points ?? []);
              const tech = computeTechnicalAnalysisSummary(target.symbol, bars);
              return {
                input,
                resolvedName: prof.security.name,
                assetClass: 'equity' as const,
                sector: prof.security.sector,
                latestPriceOrNav: prof.marketMetrics.price,
                currency: 'INR',
                fxToInr: 1,
                return1YPct: tech.multiTimeframeReturnsPct['1Y'],
                annualizedVolatilityPct: tech.annualizedVolatility60DPct ?? tech.annualizedVolatility20DPct,
                modifiedDurationYears: null,
                beta: prof.marketMetrics.beta ?? 1.0,
                series: navPts,
              };
            } else {
              const [prof, chart] = await Promise.all([
                globalEquityService.getGlobalStockProfile(target.symbol),
                globalEquityService.getGlobalStockChart(target.symbol, '1Y'),
              ]);
              if (!prof) return null;
              const navPts: NavPoint[] = (chart?.points ?? []).map((pt) => ({
                date: pt.time.slice(0, 10),
                value: pt.close,
              }));
              const bars = normalizeOhlcvFromStockChart(chart?.points ?? []);
              const tech = computeTechnicalAnalysisSummary(target.symbol, bars);
              const fxRate = fxSnap.ratesByCurrency[prof.marketMetrics.reportingCurrency]?.rate ?? 85;
              return {
                input,
                resolvedName: prof.security.name,
                assetClass: 'equity' as const,
                sector: `${prof.security.sector} (${prof.security.country})`,
                latestPriceOrNav: prof.marketMetrics.price,
                currency: prof.marketMetrics.reportingCurrency,
                fxToInr: fxRate,
                return1YPct: tech.multiTimeframeReturnsPct['1Y'],
                annualizedVolatilityPct: tech.annualizedVolatility60DPct ?? tech.annualizedVolatility20DPct,
                modifiedDurationYears: null,
                beta: prof.marketMetrics.beta ?? 1.1,
                series: navPts,
              };
            }
          })
        );

        const validResolved = resolved.filter((r): r is NonNullable<typeof r> => r !== null);
        const resolvedIds = new Set(validResolved.map((r) => r.input.identifier.trim().toUpperCase()));
        const unresolvedIds = parsedInputs
          .map((p) => p.identifier.trim().toUpperCase())
          .filter((id) => id.length > 0 && !resolvedIds.has(id));
        const analysis = analyzeResearchPortfolio(validResolved, unresolvedIds, parsedInputs.length);

        if (analysis.assetClassAllocation.length > 0) {
          const sliceColors = ['#00D084', '#3185FF', '#F5B942', '#A855F7'];
          addChart(artifacts, {
            id: `portfolio-alloc-${analysis.resolvedCount}`,
            type: 'allocation_breakdown',
            title: 'Research Portfolio Asset Class Mix',
            subtitle: `Concentration HHI: ${analysis.concentration.hhiScore} (${analysis.concentration.diversificationAssessment})`,
            unit: '%',
            dateRange: analysis.retrievedAt.slice(0, 10),
            sourceLabel: 'NorthMan Portfolio Risk Engine',
            dataStatus: analysis.dataStatus,
            slices: analysis.assetClassAllocation.map((a, i) => ({
              label: a.label,
              pct: a.pct,
              color: sliceColors[i % sliceColors.length],
              valueDisplay: `${a.pct.toFixed(1)}%`,
            })),
          });
        }

        if (analysis.scenarios.length > 0) {
          addChart(artifacts, {
            id: `portfolio-scenarios-${analysis.resolvedCount}`,
            type: 'bar_comparison',
            title: 'Deterministic Macro & Market Shock Stress Tests',
            subtitle: 'Beta-weighted equity shocks & duration-weighted yield curve shocks',
            unit: '%',
            dateRange: 'Hypothetical Shock',
            sourceLabel: 'NorthMan Portfolio Risk Engine',
            dataStatus: analysis.dataStatus,
            bars: analysis.scenarios.map((s) => ({
              label: s.label,
              value: s.estimatedImpactPct,
              color: s.estimatedImpactPct >= 0 ? '#00D084' : '#FF5A5F',
              note: s.rationale,
            })),
          });
        }

        addCitation(artifacts, {
          id: 'cit-portfolio-engine',
          title: 'NorthMan Deterministic Portfolio Concentration, Correlation & Stress Engine',
          sourceName: 'NorthMan Research Portfolio Engine (Isolated from Paper Trading)',
          observationDate: analysis.retrievedAt.slice(0, 10),
          retrievedAt: analysis.retrievedAt,
          category: 'Calculated Engine',
          dataStatus: analysis.dataStatus,
        });

        return finish('ok', analysis as unknown as Record<string, unknown>, {
          sourceName: 'NorthMan Portfolio Analytics Engine',
          observationTimestamp: analysis.retrievedAt,
          dataStatus: analysis.dataStatus,
        });
      }

      case 'build_verified_comparison_chart': {
        const title = sanitizeUntrustedText(safeArgs.title, 90);
        const unit = sanitizeUntrustedText(safeArgs.unit, 20);
        const sourceLabel = sanitizeUntrustedText(safeArgs.sourceLabel, 80);
        const rawBars = Array.isArray(safeArgs.bars) ? safeArgs.bars.slice(0, 10) : [];
        const bars = rawBars
          .map((b) => {
            const o = b as Record<string, unknown>;
            const val = Number(o.value);
            if (!Number.isFinite(val)) return null;
            return {
              label: sanitizeUntrustedText(o.label, 35),
              value: Number(val.toFixed(2)),
              color: val >= 0 ? '#00D084' : '#FF5A5F',
              note: o.note ? sanitizeUntrustedText(o.note, 80) : undefined,
            };
          })
          .filter((b): b is NonNullable<typeof b> => b !== null && b.label.length > 0);

        if (bars.length < 2) {
          return finish('error', { error: 'Need at least 2 valid numeric bars to create a comparison chart.' });
        }

        addChart(artifacts, {
          id: `custom-bar-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}`,
          type: 'bar_comparison',
          title,
          unit,
          dateRange: 'Latest Reported',
          sourceLabel: sourceLabel || 'NorthMan Verified Research Data',
          dataStatus: 'CALCULATED',
          bars,
        });

        return finish('ok', { attached: true, title, barCount: bars.length });
      }

      case 'get_ipo_research': {
        artifacts.specialistsUsed.add('Equity Research Analyst');
        const rawQuery = sanitizeUntrustedText(safeArgs.queryOrSlug, 100);
        const includeRisks = safeArgs.includeRisks !== false;
        artifacts.onStage?.('retrieving_ipo_data', `Searching IPO research library for ${rawQuery}`);
        if (!rawQuery) {
          return finish('unavailable', { error: 'Please provide an IPO company name or slug.' }, { dataStatus: 'UNAVAILABLE' });
        }

        let detail = getIpoDetailBySlug(rawQuery.toLowerCase());
        let searchCandidates: Array<{ slug: string; name: string; status: string; completeness: string }> = [];

        if (!detail) {
          const searchRes = queryIpoIssues({ q: rawQuery, category: 'all', sort: 'completeness', pageSize: 8 });
          searchCandidates = searchRes.items.map((item) => ({
            slug: item.issue.slug,
            name: item.issue.displayName,
            status: item.issue.status,
            completeness: item.completeness,
          }));
          if (searchRes.items.length > 0) {
            detail = getIpoDetailBySlug(searchRes.items[0].issue.slug);
          }
        }

        if (!detail) {
          return finish(
            'unavailable',
            {
              query: rawQuery,
              error: `No matching IPO found in NorthMan’s SEBI-indexed archive for "${rawQuery}".`,
            },
            { sourceName: 'NorthMan IPO Research Library (SQLite)', dataStatus: 'UNAVAILABLE' }
          );
        }

        const completeness = detail.researchProfile?.completeness ?? detail.issue.completeness ?? 'documents_available';
        const isEnriched =
          detail.financialPeriods.length > 0 ||
          detail.riskFactors.length > 0 ||
          detail.useOfProceeds.length > 0 ||
          detail.otherDisclosures.length > 0;

        artifacts.resolvedInstruments.add(`${detail.issue.displayName} (IPO:${detail.issue.slug})`);

        const primaryUrl =
          detail.documents[0]?.officialUrl ??
          detail.filings[0]?.sebiHtmlUrl ??
          detail.issue.provenance?.sourceUrl ??
          'https://www.sebi.gov.in/filings/public-issues.html';

        addCitation(artifacts, {
          id: `cit-ipo-${detail.issue.slug}`,
          title: `${detail.issue.displayName} — SEBI Offer Documents & Research Dossier`,
          sourceName: 'SEBI Public Issues Archive / NorthMan IPO Library',
          url: primaryUrl,
          observationDate: detail.filings[0]?.filingDate ?? detail.issue.listingDate ?? new Date().toISOString().slice(0, 10),
          retrievedAt: detail.researchProfile?.lastExtractedAt ?? new Date().toISOString(),
          category: 'Exchange / Regulator',
          dataStatus: isEnriched ? 'DISCLOSED' : 'UNAVAILABLE',
        });

        const payload: Record<string, unknown> = {
          slug: detail.issue.slug,
          displayName: detail.issue.displayName,
          legalName: detail.issuer.legalName,
          marketSegment: detail.issue.marketSegment,
          status: detail.issue.status,
          sector: detail.issuer.sector,
          industry: detail.issuer.industry,
          completeness,
          completenessReason: detail.researchProfile?.completenessReason ?? null,
          isFullyEnriched: completeness === 'research_complete',
          hasExtractedResearch: isEnriched,
          honestLimitation:
            !isEnriched
              ? 'This IPO currently contains only official SEBI filing metadata and document links. Detailed financial, business, and risk extraction from the PDF has NOT been completed yet — do NOT invent financials or risks.'
              : completeness === 'partially_enriched'
                ? 'Partial PDF extraction completed; missing metrics remain null and must NOT be guessed or filled from training memory.'
                : null,
          issueStructure: {
            issuePrice: detail.issue.issuePrice,
            priceBandLow: detail.issue.priceBandLow,
            priceBandHigh: detail.issue.priceBandHigh,
            totalIssueSizeCr: detail.issue.totalIssueSizeCr,
            freshIssueCr: detail.issue.freshIssueCr,
            ofsCr: detail.issue.ofsCr,
            openDate: detail.issue.openDate,
            closeDate: detail.issue.closeDate,
            listingDate: detail.issue.listingDate,
            listingDateConfirmed: detail.issue.listingDateConfirmed,
            exchanges: detail.issue.exchanges,
          },
          companyOverview: detail.issuer.shortSummary,
          businessModel: {
            whatItDoes: detail.issuer.businessModel.whatItDoes,
            revenueModel: detail.issuer.businessModel.revenueModel,
            keySegments: detail.businessSegments.slice(0, 6).map((s) => ({
              name: s.segmentName,
              pageRef: s.pageRef,
            })),
          },
          financialPeriods: detail.financialPeriods.slice(0, 6).map((p) => ({
            periodLabel: p.periodLabel,
            periodEndDate: p.periodEndDate,
            isInterim: p.isInterim,
            basis: p.basis,
            auditStatus: p.auditStatus,
            unit: p.unit,
            originalUnit: p.originalUnit ?? null,
            sourcePageRef: p.sourcePageRef ?? p.provenance?.pageAndSection ?? null,
            revenueFromOperationsCr: p.revenueFromOperations,
            totalIncomeCr: p.totalIncome,
            ebitdaCr: p.ebitda,
            pbtCr: p.pbt,
            patCr: p.pat,
            epsBasic: p.epsBasic,
            totalAssetsCr: p.totalAssets,
            totalEquityCr: p.totalEquity,
            totalBorrowingsCr: p.totalBorrowings,
            cfoCr: p.cfo,
          })),
          valuationMetrics: detail.valuationMetrics.slice(0, 6).map((v) => ({
            label: v.label,
            value: v.value,
            unit: v.unit,
            formula: v.formula,
            status: v.status,
            pageRefs: v.pageRefs,
            note: v.note,
          })),
          useOfProceeds: detail.useOfProceeds.slice(0, 8).map((u) => ({
            label: u.label,
            amountCr: u.amountCr,
            sharePct: u.shareOfFreshIssuePct,
            pageRef: u.pageRef,
          })),
          promoters: detail.promoters.slice(0, 8).map((p) => ({
            name: p.name,
            role: p.role,
            preIssueHoldingPct: p.preIssueHoldingPct,
            postIssueHoldingPct: p.postIssueHoldingPct,
            isSellingShareholder: p.isSellingShareholder,
          })),
          riskDisclosures: includeRisks
            ? detail.riskFactors.slice(0, 8).map((r) => ({
                category: r.category,
                title: r.title,
                summary: sanitizeUntrustedText(r.plainEnglishExplanation, 280),
                pageAndSection: r.pageAndSection,
              }))
            : [],
          officialFilings: detail.filings.slice(0, 6).map((f) => ({
            stage: f.stage,
            filingType: f.filingType,
            filingDate: f.filingDate,
            sebiHtmlUrl: f.sebiHtmlUrl,
            pdfUrl: f.pdfUrl,
            ambiguousMatchFlag: f.ambiguousMatchFlag,
          })),
          pdfMeta: detail.researchProfile
            ? {
                pageCount: detail.researchProfile.pdfPageCount,
                lastExtractedAt: detail.researchProfile.lastExtractedAt,
                primaryDocVersion: detail.researchProfile.primaryDocVersion,
              }
            : null,
          alternativeMatches: searchCandidates.slice(1, 5),
        };

        return finish('ok', payload, {
          sourceName: 'SEBI Public Issues / NorthMan IPO Research Library',
          observationTimestamp: detail.researchProfile?.lastExtractedAt ?? detail.filings[0]?.filingDate ?? null,
          dataStatus: isEnriched ? 'DISCLOSED' : 'UNAVAILABLE',
        });
      }

      default:
        return finish('error', { error: `Unknown tool '${toolName}'` });
    }
  } catch (err) {
    return finish('error', {
      error: `Tool '${toolName}' failed cleanly: ${(err as Error)?.message ?? 'Upstream timeout'}`,
    });
  }
}

export async function resolvePortfolioViaService(
  holdings: ResearchPortfolioHoldingInput[]
) {
  const artifacts = createResearchArtifacts();
  return executeNorthManTool('analyze_research_portfolio', 'direct-portfolio', { holdings }, artifacts);
}
