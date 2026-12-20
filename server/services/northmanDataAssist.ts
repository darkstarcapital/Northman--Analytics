import { RISKRAY_TAXONOMY } from '../../src/data/indicesData.ts';
import type { AiPageContext } from '../../src/types/northmanAi.ts';
import {
  executeNorthManTool,
  type CollectedResearchArtifacts,
} from './northmanAiTools.ts';
import { withTimeout } from './aiProviders/types.ts';

export interface DataAssistResult {
  handled: boolean;
  markdown: string;
  intentLabel: string;
  followUpQuestions: string[];
  dataUpdatedLabel?: string;
}

const CONCEPT_DEFINITIONS: Array<{
  pattern: RegExp;
  title: string;
  summary: string;
  formula: string;
  interpretation: string;
}> = [
  {
    pattern: /\b(roce|return on capital employed)\b/i,
    title: 'Return on Capital Employed (ROCE)',
    summary:
      'ROCE measures how efficiently a company generates operating profit (EBIT) from the total long-term capital deployed in its business (equity plus debt).',
    formula: 'ROCE = EBIT / (Total Assets - Current Liabilities) × 100',
    interpretation:
      'Higher sustained ROCE relative to a company’s cost of capital and industry peers indicates stronger capital efficiency. Always compare capital-intensive sectors separately from asset-light software or consumer businesses.',
  },
  {
    pattern: /\b(roe|return on equity)\b/i,
    title: 'Return on Equity (ROE)',
    summary:
      'ROE measures the net profit generated per unit of shareholders’ equity.',
    formula: 'ROE = Net Profit / Average Shareholders’ Equity × 100',
    interpretation:
      'Review ROE alongside leverage (Debt-to-Equity), because high borrowing can inflate ROE without improving underlying operating quality.',
  },
  {
    pattern: /\b(p\/?e|price[- ]to[- ]earnings|pe ratio)\b/i,
    title: 'Price-to-Earnings Ratio (P/E)',
    summary:
      'The P/E ratio expresses how many rupees or dollars investors are paying for each unit of annual earnings per share (EPS).',
    formula: 'P/E Ratio = Market Price per Share / Earnings per Share (EPS)',
    interpretation:
      'A higher P/E often reflects higher growth expectations or lower perceived risk, but cyclical peaks can make P/E look artificially low right before earnings decline.',
  },
  {
    pattern: /\b(p\/?b|price[- ]to[- ]book|pb ratio)\b/i,
    title: 'Price-to-Book Ratio (P/B)',
    summary:
      'The P/B ratio compares a company’s market price per share with its accounting book value per share.',
    formula: 'P/B Ratio = Market Price per Share / Book Value per Share',
    interpretation:
      'Commonly used for banks, NBFCs, and balance-sheet-heavy businesses; less informative for asset-light companies whose value comes from software or brand intangibles.',
  },
  {
    pattern: /\b(ytm|yield to maturity)\b/i,
    title: 'Yield to Maturity (YTM)',
    summary:
      'YTM is the annualized internal rate of return implied by a bond’s current market price assuming it is held to maturity and all scheduled coupons are paid on time.',
    formula: 'Price = Sum of [Coupon_t / (1 + YTM)^t] + [Face Value / (1 + YTM)^n]',
    interpretation:
      'Do not confuse coupon rate with YTM: when a bond trades below par, YTM exceeds the coupon; when it trades above par, YTM is below the coupon.',
  },
  {
    pattern: /\b(modified duration|duration|dv01)\b/i,
    title: 'Modified Duration & DV01',
    summary:
      'Modified duration approximates the percentage price sensitivity of a fixed-income bond to a 1% (100 bps) parallel shift in yield; DV01 estimates the currency change for a 1 bp shift.',
    formula: 'Approx. % Price Change ≈ -Modified Duration × ΔYield',
    interpretation:
      'Longer maturity and lower-coupon bonds carry higher duration and experience sharper price swings when interest rates move.',
  },
  {
    pattern: /\b(tracking error|tracking difference)\b/i,
    title: 'ETF Tracking Error & Tracking Difference',
    summary:
      'Tracking difference measures the gap between an ETF’s return and its benchmark index return over a period; tracking error measures the volatility (standard deviation) of that return gap.',
    formula: 'Tracking Difference = ETF Return - Benchmark Index Return',
    interpretation:
      'Lower tracking difference and error indicate closer replication after fees, cash drag, dividend reinvestment timing, and rebalancing costs.',
  },
  {
    pattern: /\b(sharpe ratio|sortino ratio)\b/i,
    title: 'Sharpe & Sortino Ratios',
    summary:
      'Sharpe measures excess return per unit of total return volatility; Sortino measures excess return per unit of downside volatility only.',
    formula: 'Sharpe = (Portfolio Return - Risk-Free Rate) / Std Dev of Returns',
    interpretation:
      'Useful when comparing mutual funds or strategies over the same date window and against the same risk-free benchmark.',
  },
  {
    pattern: /\b(riskray)\b/i,
    title: 'NorthMan RiskRay Framework',
    summary:
      'RiskRay is NorthMan Analytics’ structured risk-factor taxonomy organized across measurable dimensions to help users examine risks systematically across asset classes.',
    formula: 'Framework Categories: ' + Array.from(new Set(RISKRAY_TAXONOMY.map((c) => c.category))).join(' · '),
    interpretation:
      'RiskRay outputs are informational analytics derived from disclosed inputs and market metrics — they are not personalized investment advice or credit ratings.',
  },
];

function extractNumericPair(query: string, firstLabel: RegExp, secondLabel: RegExp): [number, number] | null {
  const m1 = firstLabel.exec(query);
  const m2 = secondLabel.exec(query);
  if (!m1 || !m2) return null;
  const a = Number(m1[1].replace(/,/g, ''));
  const b = Number(m2[1].replace(/,/g, ''));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  return [a, b];
}

function tryDeterministicCalculation(query: string): DataAssistResult | null {
  // P/E = Price / EPS
  const pe = extractNumericPair(
    query,
    /(?:price|share price|cmp)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i,
    /(?:eps|earnings per share)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i
  );
  if (pe && /\b(p\/?e|pe ratio|price[- ]to[- ]earnings)\b/i.test(query)) {
    const val = pe[0] / pe[1];
    return {
      handled: true,
      intentLabel: 'Data Assist · Ratio Calculator',
      followUpQuestions: [
        'What is the P/B ratio formula?',
        'How does ROCE differ from ROE?',
      ],
      markdown: `> **Direct Answer (Data Assist):** Using your inputs, **P/E Ratio = ${val.toFixed(2)}x** (${pe[0].toLocaleString('en-IN')} ÷ ${pe[1].toLocaleString('en-IN')}).\n\n- **Mode:** Deterministic calculation (no external AI model required).\n- **Formula:** \`P/E = Market Price per Share / Earnings per Share\`\n- **Note:** Verify whether the EPS input is trailing twelve months (TTM) or forward-estimated before comparing across peers.`,
    };
  }

  // P/B = Price / Book Value per share
  const pb = extractNumericPair(
    query,
    /(?:price|share price|cmp)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i,
    /(?:book value|bvps)\s*(?:per share)?\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i
  );
  if (pb && /\b(p\/?b|pb ratio|price[- ]to[- ]book)\b/i.test(query)) {
    const val = pb[0] / pb[1];
    return {
      handled: true,
      intentLabel: 'Data Assist · Ratio Calculator',
      followUpQuestions: [
        'What is ROE?',
        'Show current Indian market indices',
      ],
      markdown: `> **Direct Answer (Data Assist):** Using your inputs, **P/B Ratio = ${val.toFixed(2)}x** (${pb[0].toLocaleString('en-IN')} ÷ ${pb[1].toLocaleString('en-IN')}).\n\n- **Mode:** Deterministic calculation (no external AI model required).\n- **Formula:** \`P/B = Market Price per Share / Book Value per Share\``,
    };
  }

  // ROE = Net Profit / Equity * 100
  const roe = extractNumericPair(
    query,
    /(?:net profit|pat|net income|earnings)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i,
    /(?:equity|net worth|shareholders'? equity)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i
  );
  if (roe && /\b(roe|return on equity)\b/i.test(query)) {
    const val = (roe[0] / roe[1]) * 100;
    return {
      handled: true,
      intentLabel: 'Data Assist · Ratio Calculator',
      followUpQuestions: [
        'What is ROCE?',
        'Explain P/B Ratio',
      ],
      markdown: `> **Direct Answer (Data Assist):** Using your inputs, **ROE = ${val.toFixed(2)}%** ((${roe[0].toLocaleString('en-IN')} ÷ ${roe[1].toLocaleString('en-IN')}) × 100).\n\n- **Mode:** Deterministic calculation (no external AI model required).\n- **Formula:** \`ROE = Net Profit / Shareholders' Equity × 100\``,
    };
  }

  // ROCE = EBIT / Capital Employed * 100
  const roce = extractNumericPair(
    query,
    /(?:ebit|operating profit)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i,
    /(?:capital employed|capital)\s*(?:is|=|of|:)?\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d+)?)/i
  );
  if (roce && /\b(roce|return on capital)\b/i.test(query)) {
    const val = (roce[0] / roce[1]) * 100;
    return {
      handled: true,
      intentLabel: 'Data Assist · Ratio Calculator',
      followUpQuestions: [
        'What is ROE?',
        'Show current market status',
      ],
      markdown: `> **Direct Answer (Data Assist):** Using your inputs, **ROCE = ${val.toFixed(2)}%** ((${roce[0].toLocaleString('en-IN')} ÷ ${roce[1].toLocaleString('en-IN')}) × 100).\n\n- **Mode:** Deterministic calculation (no external AI model required).\n- **Formula:** \`ROCE = EBIT / Capital Employed × 100\``,
    };
  }

  return null;
}

function tryConceptualDefinition(query: string): DataAssistResult | null {
  const isConceptualAsk =
    /\b(what is|what's|what are|define|explain|formula|meaning of|difference between|how does|tell me about)\b/i.test(query) ||
    query.trim().length <= 40;
  if (!isConceptualAsk) return null;

  for (const item of CONCEPT_DEFINITIONS) {
    if (item.pattern.test(query)) {
      return {
        handled: true,
        intentLabel: 'Data Assist · Financial Reference',
        followUpQuestions: [
          'What is the formula for P/E Ratio?',
          'What is NorthMan RiskRay?',
          'Show current market indices',
        ],
        markdown: `> **Direct Answer (Data Assist):** ${item.summary}\n\n- **Formula / Structure:** \`${item.formula}\`\n- **How to Interpret It:** ${item.interpretation}\n\n*Delivered deterministically from NorthMan’s built-in reference guide while live generative AI providers are unavailable.*`,
      };
    }
  }
  return null;
}

function fmtNum(val: unknown, decimals = 2): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return 'UNAVAILABLE';
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function extractCandidateTicker(query: string, context?: AiPageContext | null): string | null {
  if (context?.symbolOrId && /\b(this|current|here|it)\b/i.test(query)) {
    return context.symbolOrId;
  }
  // Explicit ISIN
  const isin = /\b(IN[A-Z0-9]{10})\b/i.exec(query);
  if (isin) return isin[1].toUpperCase();
  // Explicit AMFI scheme code (5-6 digits)
  const amfi = /\b(\d{6})\b/.exec(query);
  if (amfi) return amfi[1];
  // Common well-known queries / stripped phrasing
  const cleaned = query
    .replace(/^(what is|what's|show|get|fetch|give me|check|latest|current|live|price of|quote for|quote|stock price of|share price of|nav of|details for|info on|snapshot of|analyze|analyse)\s+/gi, '')
    .replace(/\s+(price|quote|ltp|nav|stock|share|today|now|live|latest|details|info|fundamentals|ratios|\?|\.)+$/gi, '')
    .replace(/[?!.]+$/g, '')
    .trim();

  if (cleaned.length >= 2 && cleaned.length <= 42 && !/\b(why|compare|versus|vs|portfolio|outlook|best|should i|buy|sell|recommend)\b/i.test(cleaned)) {
    return cleaned;
  }
  return context?.symbolOrId ?? null;
}

export async function runNorthManDataAssist(params: {
  query: string;
  context?: AiPageContext | null;
  artifacts: CollectedResearchArtifacts;
  reasonLabel: string;
  timeoutMs?: number;
}): Promise<DataAssistResult> {
  const { query, context, artifacts, reasonLabel } = params;
  const toolTimeout = Math.min(8_000, params.timeoutMs ?? 6_500);

  // 1. Exact deterministic ratio math if user supplied values
  const calc = tryDeterministicCalculation(query);
  if (calc) return calc;

  // 2. RiskRay taxonomy listing
  if (/\b(riskray)\b/i.test(query) && /\b(taxonomy|factors|categories|dimensions|list|what is|explain)\b/i.test(query)) {
    const rows = RISKRAY_TAXONOMY.slice(0, 12)
      .map((c) => `| ${c.name} | ${c.category} | ${c.description ?? 'Structured risk dimension'} |`)
      .join('\n');
    return {
      handled: true,
      intentLabel: 'Data Assist · RiskRay Taxonomy',
      followUpQuestions: ['Show current Indian market indices', 'What is Modified Duration?'],
      markdown: `> **Direct Answer (Data Assist):** NorthMan RiskRay organizes investment risk across **${RISKRAY_TAXONOMY.length} structured factors**.\n\n| Factor | Category | Summary |\n| --- | --- | --- |\n${rows}\n\n*Retrieved deterministically from NorthMan’s local taxonomy (${reasonLabel}).*`,
    };
  }

  // 3. Market status & benchmark indices lookup
  if (/\b(market status|is market open|nse open|bse open|indices|benchmark|nifty|sensex|s&p 500|nasdaq)\b/i.test(query) && !/\b(compare|why|outlook|should i)\b/i.test(query)) {
    try {
      const [statusRes, idxRes] = await withTimeout(
        Promise.all([
          executeNorthManTool('get_current_market_status', 'da-status', {}, artifacts),
          executeNorthManTool('get_market_indices', 'da-indices', { region: 'all' }, artifacts),
        ]),
        toolTimeout,
        'data_assist'
      );

      const indiaOpen = (statusRes as { indiaMarket?: { status?: string } })?.indiaMarket?.status ?? 'Check schedule';
      const usOpen = (statusRes as { usMarket?: { status?: string } })?.usMarket?.status ?? 'Check schedule';
      const istTime = (statusRes as { istTime?: string })?.istTime ?? new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

      const indiaList = Array.isArray((idxRes as { indiaIndices?: unknown[] })?.indiaIndices)
        ? ((idxRes as { indiaIndices: Array<{ name?: string; value?: number; changePct?: number; status?: string }> }).indiaIndices).slice(0, 6)
        : [];
      const globalList = Array.isArray((idxRes as { globalIndices?: unknown[] })?.globalIndices)
        ? ((idxRes as { globalIndices: Array<{ name?: string; value?: number; changePct?: number; status?: string }> }).globalIndices).slice(0, 4)
        : [];

      const rows = [...indiaList, ...globalList]
        .filter((i) => i && i.name)
        .map((i) => `| ${i.name} | ${fmtNum(i.value)} | ${Number.isFinite(Number(i.changePct)) ? `${Number(i.changePct) >= 0 ? '+' : ''}${Number(i.changePct).toFixed(2)}%` : 'UNAVAILABLE'} | ${i.status ?? 'DELAYED'} |`);

      if (rows.length > 0 || statusRes) {
        return {
          handled: true,
          intentLabel: 'Data Assist · Market Indices',
          dataUpdatedLabel: `${istTime} IST`,
          followUpQuestions: ['Show sector movers today', 'Show RBI & Treasury yield curve'],
          markdown: `> **Direct Answer (Data Assist):** As of **${istTime} IST**, India market status is **${indiaOpen}** and US market status is **${usOpen}**.\n\n${rows.length > 0 ? `| Benchmark | Latest | Change | Status |\n| --- | --- | --- | --- |\n${rows.join('\n')}` : 'Live benchmark table is temporarily unavailable from upstream feeds.'}\n\n*Retrieved directly from NorthMan market endpoints without a generative AI model (${reasonLabel}).*`,
        };
      }
    } catch {
      // Fall through cleanly to other deterministic handlers
    }
  }

  // 4. Macro & yield curves
  if (/\b(rbi|repo|yield curve|treasury|g-sec|gsec|fx|usd\/inr)\b/i.test(query) && !/\b(why|impact|outlook|should i)\b/i.test(query)) {
    try {
      const macro = await withTimeout(
        executeNorthManTool('get_macro_and_yield_curves', 'da-macro', {}, artifacts),
        toolTimeout,
        'data_assist'
      );
      const repo = (macro as { rbiPolicy?: { repoRatePct?: number } })?.rbiPolicy?.repoRatePct;
      const usdInr = (macro as { fx?: { usdInr?: number } })?.fx?.usdInr;
      const us10y = (macro as { usTreasuryCurve?: Array<{ tenor?: string; yieldPct?: number }> })?.usTreasuryCurve?.find((p) => p.tenor === '10Y')?.yieldPct;
      return {
        handled: true,
        intentLabel: 'Data Assist · Macro Snapshot',
        followUpQuestions: ['Show Indian market indices', 'What is Yield to Maturity?'],
        markdown: `> **Direct Answer (Data Assist):** Here is the latest deterministic macro snapshot retrieved from NorthMan’s backend feeds.\n\n| Indicator | Latest | Unit |\n| --- | --- | --- |\n| RBI Repo Rate | ${fmtNum(repo)} | % |\n| US 10Y Treasury Yield | ${fmtNum(us10y)} | % |\n| USD / INR | ${fmtNum(usdInr)} | FX |\n\n*Missing values appear as UNAVAILABLE. Delivered via Data Assist (${reasonLabel}).*`,
      };
    } catch {
      // Fall through
    }
  }

  // 5. Conceptual definitions (ROCE, ROE, P/E, P/B, YTM, Duration, Tracking Error, Sharpe)
  const concept = tryConceptualDefinition(query);
  if (concept) return concept;

  // 6. Direct instrument lookup (quote / NAV / ISIN) if user asks for a recognizable ticker/name
  const candidate = extractCandidateTicker(query, context);
  const looksLikeLookup =
    candidate !== null &&
    /\b(price|quote|ltp|nav|stock|share|fund|etf|bond|isin|rate|details|snapshot|check|show|get)\b/i.test(query);

  if (candidate && looksLikeLookup) {
    try {
      const resolved = await withTimeout(
        executeNorthManTool('resolve_instrument', 'da-resolve', { query: candidate, limit: 3 }, artifacts),
        toolTimeout,
        'data_assist'
      );
      const hits = (resolved as { results?: Array<{ symbolOrId?: string; assetClass?: string; market?: string; name?: string }> })?.results;
      const top = Array.isArray(hits) ? hits[0] : undefined;
      if (top?.symbolOrId) {
        if (top.assetClass === 'equity' || !top.assetClass) {
          const quote = await withTimeout(
            executeNorthManTool(
              'get_security_quote',
              'da-quote',
              { symbol: top.symbolOrId, market: top.market ?? 'india' },
              artifacts
            ),
            toolTimeout,
            'data_assist'
          ) as Record<string, unknown>;
          const price = quote.price ?? quote.lastPrice;
          const changePct = quote.changePct ?? quote.dailyChangePct;
          const status = String(quote.dataStatus ?? quote.status ?? 'DELAYED');
          const currency = String(quote.currency ?? (top.market === 'global' ? 'USD' : 'INR'));
          if (price !== undefined && price !== null) {
            return {
              handled: true,
              intentLabel: 'Data Assist · Security Quote',
              dataUpdatedLabel: typeof quote.asOf === 'string' ? quote.asOf : undefined,
              followUpQuestions: [
                'Show current market indices',
                'What is the P/E ratio formula?',
              ],
              markdown: `> **Direct Answer (Data Assist):** **${top.name ?? top.symbolOrId} (${top.symbolOrId})** latest available price is **${currency} ${fmtNum(price)}** (${Number.isFinite(Number(changePct)) ? `${Number(changePct) >= 0 ? '+' : ''}${Number(changePct).toFixed(2)}%` : 'change UNAVAILABLE'}, status: **${status}**).\n\n| Metric | Value |\n| --- | --- |\n| P/E Ratio | ${quote.peRatio != null ? fmtNum(quote.peRatio) : 'UNAVAILABLE'} |\n| Market Cap | ${quote.marketCap != null ? String(quote.marketCap) : 'UNAVAILABLE'} |\n| 52W High / Low | ${quote.high52W != null && quote.low52W != null ? `${fmtNum(quote.high52W)} / ${fmtNum(quote.low52W)}` : 'UNAVAILABLE'} |\n\n*Deterministic data retrieval without narrative AI synthesis (${reasonLabel}). Open Company Research for full charts and financial statements.*`,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to honest unsupported response
    }
  }

  // 7. Honest Data Assist fallback for complex open-ended narrative/comparative questions
  return {
    handled: false,
    intentLabel: 'Data Assist · Limited Mode',
    followUpQuestions: [
      'Show current market indices',
      'What is ROCE?',
      'Show RBI & Treasury yield curve',
    ],
    markdown: `> **Data Assist Notice:** Live generative AI analysis is currently unavailable (${reasonLabel}). Because this question needs open-ended synthesis, **Data Assist cannot fabricate an analytical verdict** right now.\n\n### What works right now (no AI quota required)\n- **Market status & indices** — try *"Show current market indices"*\n- **Macro snapshot** — try *"Show RBI & Treasury yield curve"*\n- **Instrument quotes** — try *"RELIANCE share price"* or *"AAPL quote"*\n- **Ratio calculations & definitions** — try *"What is ROCE?"* or *"P/E for price 500 EPS 25"*\n- **Full terminal workspaces** — Company Research, Markets, Mutual Funds, ETFs, Debt & Fixed Income, RiskRay, and Shark Lens remain accessible directly from the navigation menu.\n\nYour question is preserved in this thread so you can retry once an AI provider is available.`,
  };
}
