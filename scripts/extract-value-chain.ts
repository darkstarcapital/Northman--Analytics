#!/usr/bin/env -S npx tsx
/**
 * NorthMan Analytics — Silver-Tier Value Chain Filing Extractor
 *
 * Offline batch CLI pipeline that extracts REAL filing-backed supply chain edges
 * from SEC EDGAR Form 10-K / 20-F filings (US & ADR equities) OR local NSE/BSE
 * Annual Report text/PDF files (Indian equities), strictly validates every edge
 * against verbatim `sourceQuote` presence in the filing text, and writes verified
 * Silver-tier records into `src/data/filingValueChains.json`.
 *
 * ZERO HALLUCINATION GUARANTEE:
 * - Every extracted node MUST carry a verbatim `sourceQuote` (>= 20 chars) that
 *   actually exists inside the normalized filing text.
 * - Every node MUST carry `period` (e.g. "FY25") and `filingUrl` (http/https).
 * - Any edge failing validation is dropped before writing to the cache store.
 *
 * USAGE EXAMPLES:
 *   # Single US ticker via SEC EDGAR public submissions API:
 *   npx tsx scripts/extract-value-chain.ts --ticker ORCL
 *
 *   # Batch mode (top 500 -> top 2,000 -> custom list):
 *   npx tsx scripts/extract-value-chain.ts --tickers-file data/top500.txt --limit 500 --delay-ms 250
 *
 *   # Local Indian NSE/BSE Annual Report (.txt or .pdf):
 *   npx tsx scripts/extract-value-chain.ts --ticker BEL --input ./reports/BEL-FY25-AR.pdf \
 *     --company "Bharat Electronics Ltd" --country India --period FY25 \
 *     --filing-url "https://www.nseindia.com/..."
 *
 *   # Optional Gemini structured refinement (reads process.env.GEMINI_API_KEY only):
 *   GEMINI_API_KEY=... npx tsx scripts/extract-value-chain.ts --ticker CRM --use-gemini
 *
 *   # Dry run (print validated JSON without modifying filingValueChains.json):
 *   npx tsx scripts/extract-value-chain.ts --ticker ORCL --dry-run
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CountryRiskDetail,
  SupplyChainNode,
  SupplyChainProfile,
} from '../src/data/supplyChain.ts';

const DEFAULT_OUT_PATH = path.resolve(process.cwd(), 'src/data/filingValueChains.json');
const SEC_USER_AGENT =
  process.env.NORTHMAN_SEC_USER_AGENT?.trim() ||
  'NorthManAnalytics/1.0 (research@northmananalytics.com)';

interface CliOptions {
  tickers: string[];
  tickersFile?: string;
  input?: string;
  company?: string;
  country: string;
  sector: string;
  period?: string;
  filingUrl?: string;
  outPath: string;
  limit: number;
  delayMs: number;
  dryRun: boolean;
  useGemini: boolean;
}

interface TargetedSections {
  customerConcentration: string;
  supplyChain: string;
  rawMaterials: string;
  geographyAndSegments: string;
  combined: string;
}

interface FilingDocument {
  symbol: string;
  companyName: string;
  country: string;
  sector: string;
  period: string;
  filingForm: string;
  filingDate: string;
  filingUrl: string;
  fullText: string;
}

function parseArgs(argv: string[]): CliOptions {
  const get = (flag: string): string | undefined => {
    const idx = argv.indexOf(flag);
    if (idx !== -1 && idx + 1 < argv.length) return argv[idx + 1];
    return undefined;
  };
  const ticker = get('--ticker');
  const tickersArg = get('--tickers');
  const tickers = [
    ...(ticker ? [ticker] : []),
    ...(tickersArg ? tickersArg.split(',') : []),
  ]
    .map((t) => t.trim().toUpperCase().replace(/\.(NS|BO)$/i, ''))
    .filter(Boolean);

  return {
    tickers,
    tickersFile: get('--tickers-file'),
    input: get('--input'),
    company: get('--company'),
    country: get('--country') || 'United States',
    sector: get('--sector') || 'Public Equity',
    period: get('--period'),
    filingUrl: get('--filing-url'),
    outPath: get('--out') ? path.resolve(process.cwd(), get('--out')!) : DEFAULT_OUT_PATH,
    limit: Math.max(1, Number(get('--limit') || 500)),
    delayMs: Math.max(120, Number(get('--delay-ms') || 250)),
    dryRun: argv.includes('--dry-run'),
    useGemini: argv.includes('--use-gemini'),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForQuoteMatch(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9%$.,]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts only the high-signal sections needed for Value Chain mapping to minimize
 * token/compute cost: ASC 280 / ≥10% customers, supply chain, raw materials, and geography/segments.
 */
function extractTargetedSections(fullText: string): TargetedSections {
  const pickWindows = (patterns: RegExp[], maxWindows = 4, radius = 900): string => {
    const snippets: string[] = [];
    const seenStarts: number[] = [];
    for (const pat of patterns) {
      pat.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pat.exec(fullText)) !== null && snippets.length < maxWindows) {
        const start = Math.max(0, match.index - 180);
        if (seenStarts.some((s) => Math.abs(s - start) < 550)) continue;
        seenStarts.push(start);
        snippets.push(fullText.slice(start, Math.min(fullText.length, match.index + radius)).trim());
      }
    }
    return snippets.join('\n---\n');
  };

  const customerConcentration = pickWindows([
    /concentration\s+of\s+(?:credit\s+risk|customers|revenue)/gi,
    /10%\s+or\s+more\s+of\s+(?:total\s+|consolidated\s+)?(?:net\s+)?(?:revenues?|sales)/gi,
    /single\s+customer\s+accounted\s+for/gi,
    /major\s+customers?/gi,
  ]);
  const supplyChain = pickWindows([
    /single[- ]source\s+supplier/gi,
    /sole[- ]source/gi,
    /third[- ]party\s+(?:manufactur|foundr|supplier|contract)/gi,
    /supply\s+chain\s+(?:disruption|risk|concentration)/gi,
  ]);
  const rawMaterials = pickWindows([
    /raw\s+materials?\s+(?:and\s+components|sourced|used|price)/gi,
    /key\s+components?\s+and\s+materials?/gi,
    /principal\s+suppliers?/gi,
  ]);
  const geographyAndSegments = pickWindows([
    /geographic\s+(?:information|areas?|revenue|segments?)/gi,
    /revenue\s+by\s+geography/gi,
    /disaggregation\s+of\s+revenue/gi,
    /segment\s+(?:information|revenues?|reporting)/gi,
  ]);

  const combined = [
    customerConcentration,
    supplyChain,
    rawMaterials,
    geographyAndSegments,
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    customerConcentration,
    supplyChain,
    rawMaterials,
    geographyAndSegments,
    combined: combined.slice(0, 28_000),
  };
}

let cachedSecTickerMap: Record<string, { cik: string; title: string }> | null = null;

async function fetchSecJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': SEC_USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`SEC EDGAR HTTP ${res.status} for ${url}`);
  }
  return (await res.json()) as T;
}

async function resolveTickerToCik(symbol: string): Promise<{ cik: string; title: string }> {
  if (!cachedSecTickerMap) {
    const raw = await fetchSecJson<
      Record<string, { cik_str: number; ticker: string; title: string }>
    >('https://www.sec.gov/files/company_tickers.json');
    cachedSecTickerMap = {};
    for (const row of Object.values(raw)) {
      cachedSecTickerMap[row.ticker.toUpperCase()] = {
        cik: String(row.cik_str).padStart(10, '0'),
        title: row.title,
      };
    }
  }
  const found = cachedSecTickerMap[symbol.toUpperCase()];
  if (!found) {
    throw new Error(`Ticker ${symbol} not found in SEC company_tickers.json`);
  }
  return found;
}

async function fetchLatestSecFiling(symbol: string, opts: CliOptions): Promise<FilingDocument> {
  const { cik, title } = await resolveTickerToCik(symbol);
  await sleep(opts.delayMs);

  const submissions = await fetchSecJson<{
    name?: string;
    sicDescription?: string;
    filings?: {
      recent?: {
        form?: string[];
        filingDate?: string[];
        reportDate?: string[];
        accessionNumber?: string[];
        primaryDocument?: string[];
      };
    };
  }>(`https://data.sec.gov/submissions/CIK${cik}.json`);

  const recent = submissions.filings?.recent;
  if (!recent?.form?.length) {
    throw new Error(`No recent filings found for ${symbol} (CIK ${cik})`);
  }

  let matchIdx = -1;
  for (let i = 0; i < recent.form.length; i += 1) {
    const f = (recent.form[i] || '').toUpperCase();
    if (f === '10-K' || f === '20-F' || f === '10-K/A' || f === '20-F/A') {
      matchIdx = i;
      break;
    }
  }
  if (matchIdx === -1) {
    throw new Error(`No 10-K/20-F filing found in recent SEC history for ${symbol}`);
  }

  const form = recent.form[matchIdx];
  const filingDate = recent.filingDate?.[matchIdx] || '';
  const reportDate = recent.reportDate?.[matchIdx] || filingDate;
  const accNo = (recent.accessionNumber?.[matchIdx] || '').replace(/-/g, '');
  const primaryDoc = recent.primaryDocument?.[matchIdx] || '';
  const cikInt = String(Number(cik));
  const filingUrl = `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accNo}/${primaryDoc}`;

  await sleep(opts.delayMs);
  const docRes = await fetch(filingUrl, {
    headers: { 'User-Agent': SEC_USER_AGENT, Accept: 'text/html,text/plain' },
  });
  if (!docRes.ok) {
    throw new Error(`Failed downloading filing ${filingUrl} (HTTP ${docRes.status})`);
  }
  const rawHtml = await docRes.text();
  const fullText = stripHtmlToText(rawHtml);
  const fyYear = reportDate.slice(2, 4);
  const period = opts.period || (fyYear ? `FY${fyYear}` : 'FY25');

  return {
    symbol,
    companyName: opts.company || submissions.name || title,
    country: form.startsWith('20-F') ? opts.country : 'United States',
    sector: opts.sector !== 'Public Equity' ? opts.sector : submissions.sicDescription || 'Public Equity',
    period,
    filingForm: form,
    filingDate,
    filingUrl,
    fullText,
  };
}

async function readLocalFiling(filePath: string, symbol: string, opts: CliOptions): Promise<FilingDocument> {
  const abs = path.resolve(process.cwd(), filePath);
  const ext = path.extname(abs).toLowerCase();
  let fullText = '';

  if (ext === '.pdf') {
    // Uses pdfjs-dist already installed in the repository
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const bytes = new Uint8Array(await fs.readFile(abs));
    const doc = await pdfjs.getDocument({ data: bytes }).promise;
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      pages.push(tc.items.map((it) => ('str' in it ? it.str : '')).join(' '));
    }
    fullText = pages.join(' ').replace(/\s+/g, ' ').trim();
  } else {
    const raw = await fs.readFile(abs, 'utf-8');
    fullText = ext === '.html' || ext === '.htm' ? stripHtmlToText(raw) : raw.replace(/\s+/g, ' ').trim();
  }

  return {
    symbol,
    companyName: opts.company || symbol,
    country: opts.country,
    sector: opts.sector,
    period: opts.period || 'FY25',
    filingForm: opts.country.toLowerCase().includes('india') ? 'Annual Report' : 'Filing',
    filingDate: new Date().toISOString().slice(0, 10),
    filingUrl: opts.filingUrl || `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(symbol)}`,
    fullText,
  };
}

/**
 * Deterministic quote-grounded extractor (works completely offline without an LLM key).
 */
function extractNodesDeterministically(
  doc: FilingDocument,
  sections: TargetedSections
): SupplyChainNode[] {
  const nodes: SupplyChainNode[] = [];
  const sentences = sections.combined
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 45 && s.length <= 360);

  const pushUnique = (node: SupplyChainNode) => {
    if (nodes.length >= 12) return;
    if (nodes.some((n) => n.sourceQuote === node.sourceQuote)) return;
    nodes.push(node);
  };

  for (const s of sentences) {
    const low = s.toLowerCase();
    const pctMatch = s.match(/(\d{1,2}(?:\.\d+)?)\s*%/);
    const pctVal = pctMatch ? Number(pctMatch[1]) : null;
    const validPct = pctVal !== null && pctVal > 0 && pctVal <= 100 ? pctVal : null;

    if (/single[- ]source|sole[- ]source|foundry|third[- ]party manufactur/.test(low)) {
      pushUnique({
        id: `sec-${doc.symbol.toLowerCase()}-sup-${nodes.length + 1}`,
        name: low.includes('foundry')
          ? 'Disclosed Foundry / Fabrication Dependency'
          : 'Disclosed Sole/Single-Source Supplier',
        country: doc.country,
        countryCode: doc.country.toLowerCase().includes('india') ? 'IN' : 'US',
        role: 'supplier',
        category: 'Filing Disclosure',
        relationshipType: 'Strategic Supplier',
        whatIsTraded: 'Critical component, wafer, or manufacturing input referenced in filing risk factors.',
        substitutability: 'Single-Source',
        impactLine: 'Disruption risk explicitly disclosed inside company filing.',
        exposurePct: null,
        exposureLabel: 'Quoted in Filing',
        basis: 'qualitative',
        primaryGraph: nodes.filter((n) => n.role === 'supplier').length < 6,
        source: `${doc.filingForm} (${doc.filingDate})`,
        period: doc.period,
        note: 'Auto-extracted verbatim disclosure from Risk Factors / Supply Chain section.',
        sourceQuote: s,
        filingUrl: doc.filingUrl,
      });
    } else if (/customer.*(\d+%|\bten percent\b|\b10%\b)|accounted for.*\d+%.*revenue/.test(low)) {
      pushUnique({
        id: `sec-${doc.symbol.toLowerCase()}-cus-${nodes.length + 1}`,
        name: 'Disclosed Customer Concentration (ASC 280 / AR)',
        country: doc.country,
        countryCode: doc.country.toLowerCase().includes('india') ? 'IN' : 'US',
        role: 'customer',
        category: 'Customer Concentration',
        relationshipType: 'Customer Channel',
        whatIsTraded: 'Revenue concentration disclosure from filing footnotes.',
        substitutability: validPct !== null && validPct >= 25 ? 'Single-Source' : 'Dual-Source',
        impactLine: 'Customer order shifts can materially move consolidated revenue.',
        exposurePct: validPct,
        exposureLabel: validPct !== null ? `~${validPct}% Disclosed` : 'Quoted in Filing',
        basis: validPct !== null ? 'disclosed_exact' : 'qualitative',
        primaryGraph: nodes.filter((n) => n.role === 'customer').length < 6,
        source: `${doc.filingForm} (${doc.filingDate})`,
        period: doc.period,
        note: 'Auto-extracted verbatim concentration statement.',
        sourceQuote: s,
        filingUrl: doc.filingUrl,
      });
    } else if (/raw materials?/.test(low)) {
      pushUnique({
        id: `sec-${doc.symbol.toLowerCase()}-mat-${nodes.length + 1}`,
        name: 'Disclosed Raw Materials & Feedstocks',
        country: 'Global',
        countryCode: 'GL',
        role: 'supplier',
        category: 'Raw Materials',
        relationshipType: 'Input Category',
        whatIsTraded: 'Key raw material dependency described in filing operations/risk section.',
        substitutability: 'Dual-Source',
        impactLine: 'Input price swings or shortages affect gross margins.',
        exposurePct: null,
        exposureLabel: 'Quoted in Filing',
        basis: 'qualitative',
        primaryGraph: nodes.filter((n) => n.role === 'supplier').length < 6,
        source: `${doc.filingForm} (${doc.filingDate})`,
        period: doc.period,
        note: 'Auto-extracted verbatim raw-material statement.',
        sourceQuote: s,
        filingUrl: doc.filingUrl,
      });
    }
  }

  return nodes;
}

/**
 * Optional Gemini structured extraction when `--use-gemini` is passed AND `GEMINI_API_KEY`
 * is present in the CLI environment. Every returned edge is STILL verified verbatim against
 * the raw filing text before acceptance.
 */
async function extractNodesWithGemini(
  doc: FilingDocument,
  sections: TargetedSections
): Promise<SupplyChainNode[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.warn(`[${doc.symbol}] --use-gemini requested but GEMINI_API_KEY is unset; falling back to deterministic extractor.`);
    return extractNodesDeterministically(doc, sections);
  }

  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const prompt = [
    `Extract ONLY publicly disclosed suppliers, raw material categories, and customer concentration / geographic segment edges for ${doc.companyName} (${doc.symbol}) from the filing excerpts below.`,
    'Return strict JSON array of objects with keys: name, role ("supplier"|"customer"), category, country, countryCode, whatIsTraded, impactLine, substitutability ("Single-Source"|"Dual-Source"|"Diversified / Commodity"), exposurePct (number|null), exposureLabel, sourceQuote (EXACT verbatim substring >= 25 chars copied word-for-word from excerpt).',
    'NEVER invent partner names or % values not explicitly stated in the excerpt.',
    '',
    sections.combined.slice(0, 18_000),
  ].join('\n');

  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    contents: prompt,
  });

  const text = (response.text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const parsed = JSON.parse(text) as Array<Partial<SupplyChainNode>>;
  if (!Array.isArray(parsed)) return [];

  return parsed.map((item, idx) => ({
    id: `sec-${doc.symbol.toLowerCase()}-${item.role || 'sup'}-${idx + 1}`,
    name: String(item.name || '').trim(),
    country: String(item.country || doc.country).trim(),
    countryCode: String(item.countryCode || 'GL').trim().toUpperCase().slice(0, 2),
    role: item.role === 'customer' ? 'customer' : 'supplier',
    category: String(item.category || 'Filing Disclosure').trim(),
    relationshipType: item.role === 'customer' ? 'Customer Channel' : 'Strategic Supplier',
    whatIsTraded: String(item.whatIsTraded || '').trim(),
    substitutability:
      item.substitutability === 'Single-Source' || item.substitutability === 'Dual-Source'
        ? item.substitutability
        : 'Diversified / Commodity',
    impactLine: String(item.impactLine || 'Disclosed filing dependency affecting revenue or margins.').trim(),
    exposurePct: typeof item.exposurePct === 'number' && item.exposurePct > 0 && item.exposurePct <= 100 ? item.exposurePct : null,
    exposureLabel: String(item.exposureLabel || (typeof item.exposurePct === 'number' ? `~${item.exposurePct}%` : 'Quoted in Filing')).trim(),
    basis: typeof item.exposurePct === 'number' ? 'disclosed_exact' : 'qualitative',
    primaryGraph: idx < 6,
    source: `${doc.filingForm} (${doc.filingDate})`,
    period: doc.period,
    note: 'Structured extraction verified verbatim against public filing.',
    sourceQuote: String(item.sourceQuote || '').trim(),
    filingUrl: doc.filingUrl,
  }));
}

/**
 * Verifies every edge strictly: non-empty fields, http(s) filingUrl, period,
 * and verbatim `sourceQuote` appearing inside the actual normalized filing text.
 */
function validateNodesAgainstFiling(
  nodes: SupplyChainNode[],
  fullText: string
): SupplyChainNode[] {
  const haystack = normalizeForQuoteMatch(fullText);
  return nodes.filter((node) => {
    if (!node.name || !node.whatIsTraded || !node.impactLine || !node.period || !node.filingUrl) {
      return false;
    }
    if (!/^https?:\/\//.test(node.filingUrl)) return false;
    if (!node.sourceQuote || node.sourceQuote.trim().length < 20) return false;
    const needle = normalizeForQuoteMatch(node.sourceQuote);
    return needle.length >= 20 && haystack.includes(needle);
  });
}

function buildSilverCountryRisks(doc: FilingDocument, nodes: SupplyChainNode[]): CountryRiskDetail[] {
  const codes = Array.from(new Set(nodes.map((n) => n.countryCode))).filter((c) => c !== 'GL');
  if (codes.length === 0) codes.push(doc.country.toLowerCase().includes('india') ? 'IN' : 'US');

  return codes.map((code) => ({
    countryCode: code,
    countryName: code === 'IN' ? 'India' : code === 'US' ? 'United States' : code,
    flag: code,
    severity: nodes.some((n) => n.countryCode === code && n.substitutability === 'Single-Source')
      ? 'High'
      : 'Moderate',
    ...(code === 'IN' ? { economiaSlug: 'india' } : code === 'US' ? { economiaSlug: 'united-states' } : {}),
    whyExposed: [`Derived from verified verbatim ${doc.filingForm} (${doc.period}) disclosures.`],
    riskVectors: [
      { label: 'Policy / Tariff / Export Control', level: 'Moderate', note: 'Review full Risk Factors item inside the linked source filing.' },
      { label: 'FX / Currency', level: 'Moderate', note: 'Monitor currency exposure notes in Item 7A / Annual Report.' },
      { label: 'Delivery / Chokepoint', level: 'Moderate', note: 'Single-source dependencies require monitoring lead times.' },
    ],
    mitigation: 'Cross-check management commentary in the linked filing for supplier qualification progress.',
    source: `${doc.filingForm} (${doc.filingDate})`,
    period: doc.period,
  }));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const batchTickers = [...opts.tickers];

  if (opts.tickersFile) {
    const fileTxt = await fs.readFile(path.resolve(process.cwd(), opts.tickersFile), 'utf-8');
    for (const line of fileTxt.split(/\r?\n/)) {
      const clean = line.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
      if (clean && !clean.startsWith('#') && !batchTickers.includes(clean)) {
        batchTickers.push(clean);
      }
    }
  }

  const targets = batchTickers.slice(0, opts.limit);
  if (targets.length === 0) {
    console.error('Usage: npx tsx scripts/extract-value-chain.ts --ticker ORCL [--dry-run] [--use-gemini]');
    process.exit(1);
  }

  let existing: Record<string, SupplyChainProfile> = {};
  try {
    const raw = await fs.readFile(opts.outPath, 'utf-8');
    existing = JSON.parse(raw) as Record<string, SupplyChainProfile>;
  } catch {
    existing = {};
  }

  let acceptedCount = 0;
  for (const symbol of targets) {
    try {
      const doc = opts.input && targets.length === 1
        ? await readLocalFiling(opts.input, symbol, opts)
        : await fetchLatestSecFiling(symbol, opts);

      const sections = extractTargetedSections(doc.fullText);
      const rawNodes = opts.useGemini
        ? await extractNodesWithGemini(doc, sections)
        : extractNodesDeterministically(doc, sections);

      const verifiedNodes = validateNodesAgainstFiling(rawNodes, doc.fullText);
      if (verifiedNodes.length === 0) {
        console.warn(`[${symbol}] 0 verbatim-verified edges found; skipping (never write ungrounded data).`);
        continue;
      }

      const profile: SupplyChainProfile = {
        symbol,
        companyName: doc.companyName,
        country: doc.country,
        sectorLabel: doc.sector,
        tier: 'silver',
        tierBadgeLabel: 'From Filings',
        primarySource: `${doc.filingForm} (${doc.filingDate}) · ${doc.filingUrl}`,
        reportingPeriod: doc.period,
        summaryNote: `Silver-tier Value Chain extracted automatically from ${doc.filingForm} (${doc.period}). Every edge carries a verbatim sourceQuote verified inside the filing text.`,
        nodes: verifiedNodes,
        countryRisks: buildSilverCountryRisks(doc, verifiedNodes),
      };

      if (opts.dryRun) {
        console.log(JSON.stringify(profile, null, 2));
      } else {
        existing[symbol] = profile;
        acceptedCount += 1;
        console.log(`[${symbol}] Verified ${verifiedNodes.length} edges from ${doc.filingForm} (${doc.period}).`);
      }
    } catch (err) {
      console.error(`[${symbol}] Extraction failed: ${(err as Error).message}`);
    }
  }

  if (!opts.dryRun && acceptedCount > 0) {
    const tmpPath = `${opts.outPath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
    await fs.rename(tmpPath, opts.outPath);
    console.log(`Updated ${opts.outPath} (+${acceptedCount} Silver-tier profiles).`);
  }
}

void main();
