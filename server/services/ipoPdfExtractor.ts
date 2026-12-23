import crypto from 'crypto';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  IpoAuditStatus,
  IpoBasis,
  IpoBusinessSegment,
  IpoDataProvenanceRecord,
  IpoDocument,
  IpoFinancialMetric,
  IpoFinancialPeriod,
  IpoIssue,
  IpoIssuer,
  IpoOtherDisclosure,
  IpoPromoterEntry,
  IpoResearchCompleteness,
  IpoResearchProfile,
  IpoRiskFactor,
  IpoUseOfProceedsItem,
  IpoValuationMetric,
} from '../../src/types/ipo.ts';
import {
  computeDebtToEquity,
  computeEnterpriseValueCr,
  computeEvEbitda,
  computeFreeCashFlow,
  computeMarginPct,
  computeNetDebt,
  computePbRatio,
  computePeRatio,
  computePostIssueMarketCapCr,
  computeRocePct,
  computeRoePct,
} from '../../src/utils/ipoCalculations.ts';

const USER_AGENT =
  'Mozilla/5.0 (compatible; NorthManAnalyticsResearch/1.0; +https://northmananalytics.in)';
const MAX_PDF_BYTES = 45 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(['www.sebi.gov.in', 'sebi.gov.in']);

export function isAllowedSebiUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  retries = 2
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function resolvePdfUrlFromSebiHtml(
  htmlUrl: string,
  timeoutMs = 20_000
): Promise<{ pdfUrl: string | null; error?: string }> {
  if (!isAllowedSebiUrl(htmlUrl)) {
    return { pdfUrl: null, error: 'Blocked non-SEBI URL.' };
  }
  if (/\.pdf(\?|$)/i.test(htmlUrl)) {
    return { pdfUrl: htmlUrl };
  }
  try {
    const res = await fetchWithRetry(
      htmlUrl,
      { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' } },
      timeoutMs,
      2
    );
    if (!res.ok) {
      return { pdfUrl: null, error: `HTTP ${res.status} loading SEBI filing page` };
    }
    const html = await res.text();
    const fileMatch =
      /file=(https:\/\/www\.sebi\.gov\.in\/sebi_data\/attachdocs\/[^"'&<>]+\.pdf)/i.exec(html) ??
      /file=(\/sebi_data\/attachdocs\/[^"'&<>]+\.pdf)/i.exec(html) ??
      /href="(https:\/\/www\.sebi\.gov\.in\/sebi_data\/attachdocs\/[^"'&<>]+\.pdf)"/i.exec(html) ??
      /href="(\/sebi_data\/attachdocs\/[^"'&<>]+\.pdf)"/i.exec(html) ??
      /(https:\/\/www\.sebi\.gov\.in\/sebi_data\/attachdocs\/[^"'&<>\s]+\.pdf)/i.exec(html);
    if (!fileMatch) {
      return { pdfUrl: null, error: 'No direct SEBI PDF URL found on filing page.' };
    }
    const rawPdf = decodeURIComponent(fileMatch[1].trim());
    const pdfUrl = rawPdf.startsWith('/sebi_data/')
      ? `https://www.sebi.gov.in${rawPdf}`
      : rawPdf;
    if (!isAllowedSebiUrl(pdfUrl)) {
      return { pdfUrl: null, error: 'Resolved PDF URL outside SEBI domain.' };
    }
    return { pdfUrl };
  } catch (err) {
    return { pdfUrl: null, error: `SEBI HTML fetch error: ${(err as Error).message}` };
  }
}

export async function downloadSebiPdf(
  pdfUrl: string,
  timeoutMs = 50_000
): Promise<{ buffer: Uint8Array | null; bytes: number; sha256: string | null; error?: string }> {
  if (!isAllowedSebiUrl(pdfUrl)) {
    return { buffer: null, bytes: 0, sha256: null, error: 'Blocked non-SEBI PDF URL.' };
  }
  let lastErr: string | undefined;
  for (let attempt = 0; attempt <= 2; attempt += 1) {
    try {
      const res = await fetch(pdfUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/pdf' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          return { buffer: null, bytes: 0, sha256: null, error: `HTTP ${res.status} downloading PDF` };
        }
        lastErr = `HTTP ${res.status}`;
      } else {
        const contentLength = Number(res.headers.get('content-length') || '0');
        if (contentLength > MAX_PDF_BYTES) {
          return {
            buffer: null,
            bytes: contentLength,
            sha256: null,
            error: `PDF exceeds safety cap (${Math.round(contentLength / 1024 / 1024)} MB > 45 MB).`,
          };
        }
        const arrBuf = await res.arrayBuffer();
        if (arrBuf.byteLength > MAX_PDF_BYTES) {
          return {
            buffer: null,
            bytes: arrBuf.byteLength,
            sha256: null,
            error: `Downloaded PDF exceeds safety cap (${Math.round(arrBuf.byteLength / 1024 / 1024)} MB).`,
          };
        }
        const buffer = new Uint8Array(arrBuf);
        const header = String.fromCharCode(...buffer.slice(0, 5));
        if (!header.startsWith('%PDF-')) {
          return {
            buffer: null,
            bytes: buffer.byteLength,
            sha256: null,
            error: `Invalid PDF magic header: ${header.replace(/[^\x20-\x7e]/g, '?')}`,
          };
        }
        const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
        return { buffer, bytes: buffer.byteLength, sha256 };
      }
    } catch (err) {
      lastErr = (err as Error).message;
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return { buffer: null, bytes: 0, sha256: null, error: `PDF download error: ${lastErr ?? 'unknown'}` };
}

interface PositionedToken {
  x: number;
  width: number;
  s: string;
}

interface PositionedLine {
  y: number;
  tokens: PositionedToken[];
  text: string;
}

interface ExtractedPage {
  pdfPage: number;
  rows: PositionedLine[];
  lines: string[];
  text: string;
}

async function extractPageLines(doc: pdfjs.PDFDocumentProxy, pdfPage: number): Promise<ExtractedPage> {
  const page = await doc.getPage(pdfPage);
  const tc = await page.getTextContent();
  const buckets = new Map<number, PositionedToken[]>();
  for (const item of tc.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const y = Math.round(item.transform[5] / 3.5) * 3.5;
    if (!buckets.has(y)) buckets.set(y, []);
    buckets.get(y)!.push({ x: item.transform[4], width: Math.max(0, item.width || 0), s: item.str.trim() });
  }
  const rows: PositionedLine[] = Array.from(buckets.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([y, tokens]) => {
      const sorted = tokens.sort((a, b) => a.x - b.x);
      return {
        y,
        tokens: sorted,
        text: sorted.map((t) => t.s).join(' ').replace(/\s+/g, ' ').trim(),
      };
    })
    .filter((r) => r.text.length > 0);
  const lines = rows.map((r) => r.text);
  return { pdfPage, rows, lines, text: lines.join('\n') };
}

async function disposePdfDoc(doc: pdfjs.PDFDocumentProxy) {
  const d = doc as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
  if (typeof d.destroy === 'function') {
    await d.destroy();
  } else if (typeof d.cleanup === 'function') {
    await d.cleanup();
  }
}

interface TocEntry {
  title: string;
  printedPage: number;
}

function parseTocEntries(lines: string[]): TocEntry[] {
  const entries: TocEntry[] = [];
  for (const line of lines) {
    const clean = line.replace(/\.{2,}/g, ' ').replace(/\s+/g, ' ').trim();
    const m = /^([A-Z][A-Za-z0-9 &(),’'\/\-–—:.]+?)\s+(\d{1,4})(?:\s*[-–]\s*\d{1,4})?$/.exec(clean);
    if (!m) continue;
    const title = m[1].replace(/\s+/g, ' ').trim();
    const printedPage = Number(m[2]);
    if (title.length < 4 || title.length > 115 || !Number.isFinite(printedPage) || printedPage <= 0 || printedPage > 1400) {
      continue;
    }
    entries.push({ title, printedPage });
  }
  return entries;
}

function findTocPage(toc: TocEntry[], patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const hit = toc.find((e) => re.test(e.title));
    if (hit) return hit.printedPage;
  }
  return null;
}

function parseUnitFactor(text: string): { unit: string; factorToCr: number; explicit: boolean } {
  const lower = text.toLowerCase();
  if (/(?:₹|rs\.?|inr)\s*(?:in\s*)?crores?|in\s*₹\s*crores?|\(₹\s*in\s*cr\.?\)/i.test(lower)) {
    return { unit: 'INR Cr', factorToCr: 1, explicit: true };
  }
  if (/(?:₹|rs\.?|inr)\s*(?:in\s*)?lakhs?|in\s*₹\s*lakhs?|\(₹\s*in\s*lacs?\)|\(₹\s*in\s*lakhs?\)/i.test(lower)) {
    return { unit: 'INR Lakh', factorToCr: 0.01, explicit: true };
  }
  if (/(?:₹|rs\.?|inr)\s*(?:in\s*)?thousands?|in\s*₹\s*thousands?|\(₹\s*in\s*'000\)/i.test(lower)) {
    return { unit: 'INR Thousand', factorToCr: 0.0001, explicit: true };
  }
  if (/(?:₹|rs\.?|inr)\s*(?:in\s*)?millions?|in\s*₹\s*millions?|\(₹\s*in\s*mn\.?\)|in\s*millions?\b/i.test(lower)) {
    return { unit: 'INR Million', factorToCr: 0.1, explicit: true };
  }
  if (/\blakhs?\b|\blacs?\b/i.test(lower) && !/\bmillions?\b/i.test(lower)) {
    return { unit: 'INR Lakh', factorToCr: 0.01, explicit: true };
  }
  if (/\bcrores?\b/i.test(lower) && !/\bmillions?\b/i.test(lower)) {
    return { unit: 'INR Cr', factorToCr: 1, explicit: true };
  }
  if (/\bmillions?\b/i.test(lower)) {
    return { unit: 'INR Million', factorToCr: 0.1, explicit: true };
  }
  // If Indian 2-digit comma grouping like 41,95,96,357 appears with no unit header, assume exact INR Rupees
  if (/\b\d{1,2},\d{2},\d{2},\d{3}\b/.test(text)) {
    return { unit: 'INR (Exact)', factorToCr: 1e-7, explicit: false };
  }
  return { unit: 'INR Million', factorToCr: 0.1, explicit: false };
}

function parseNumericToken(raw: string): number | null {
  const s = raw.trim().replace(/[₹*†^#]+$/g, '').trim();
  if (!s || s === '-' || s === '—' || s === '–' || /^nil$/i.test(s) || /^n\.?a\.?$/i.test(s)) {
    return null;
  }
  const isParenNeg = s.startsWith('(') && s.endsWith(')');
  const stripped = s.replace(/[(),\s]/g, '').replace(/−/g, '-');
  if (!/^-?\d+(\.\d+)?$/.test(stripped)) return null;
  const val = Number(stripped);
  if (!Number.isFinite(val)) return null;
  return isParenNeg ? -Math.abs(val) : val;
}

function isNumericCellToken(s: string): boolean {
  const clean = s.trim().replace(/[₹*†^#]+$/g, '').trim();
  return /^\(?\s*-?\d[\d,]*(?:\.\d+)?\s*\)?$/.test(clean);
}

function isDashCellToken(s: string): boolean {
  return /^[-–—]+$|^nil$/i.test(s.trim());
}

function extractTrailingNumbers(line: string): number[] {
  const matches = line.match(/\(\s*\d[\d,]*(?:\.\d+)?\s*\)|-?\d[\d,]*(?:\.\d+)?/g) ?? [];
  const parsed: number[] = [];
  for (const m of matches) {
    const n = parseNumericToken(m);
    if (n !== null) parsed.push(n);
  }
  return parsed;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/\u0000/g, '').trim();
}

function classifySectorAndIndustry(text: string): { sector: string; industry: string } {
  const t = text.toLowerCase();
  const rules: Array<{ re: RegExp; sector: string; industry: string }> = [
    { re: /\b(housing finance|home loans?|mortgage)\b/i, sector: 'Financial Services', industry: 'Housing Finance' },
    { re: /\b(microfinance|microfin|mfi|joint liability group)\b/i, sector: 'Financial Services', industry: 'Microfinance / NBFC' },
    { re: /\b(nbfc|non-banking financial|retail lending|gold loan|vehicle loan)\b/i, sector: 'Financial Services', industry: 'NBFC / Lending' },
    { re: /\b(small finance bank|banking services|scheduled commercial bank)\b/i, sector: 'Financial Services', industry: 'Banking' },
    { re: /\b(asset management|mutual fund|wealth management|broking|stock exchange|depository)\b/i, sector: 'Financial Services', industry: 'Capital Markets & Asset Management' },
    { re: /\b(general insurance|life insurance|health insurance|insurer)\b/i, sector: 'Financial Services', industry: 'Insurance' },
    { re: /\b(digital payments?|fintech|payment aggregator|merchant commerce|paytm|one\s*97\s+communications|payment\s+services)\b/i, sector: 'Financial Services / Technology', industry: 'Digital Payments & Fintech' },
    { re: /\b(breweries|brewery|beer|alcobev|distilleries|spirits|beverages|liquor|soft drinks?)\b/i, sector: 'Consumer Staples', industry: 'Beverages & Breweries' },
    { re: /\b(fmcg|packaged food|dairy|snacks?|confectionery|bakery|spices?|edible oil)\b/i, sector: 'Consumer Staples', industry: 'FMCG & Packaged Foods' },
    { re: /\b(passenger vehicles?|automobiles?|suvs?|two-wheeler|electric vehicle|auto oem|tractors?|auto components?)\b/i, sector: 'Automobile', industry: 'Automobiles & Auto Components' },
    { re: /\b(hospital|healthcare services|diagnostics?|pathology|clinics?|multi-specialty)\b/i, sector: 'Healthcare', industry: 'Hospitals & Diagnostics' },
    { re: /\b(pharmaceutical|api manufacturing|formulations?|generics?|bulk drugs?|cdmo|cro)\b/i, sector: 'Healthcare', industry: 'Pharmaceuticals & APIs' },
    { re: /\b(software|saas|it services|digital engineering|cloud computing|cybersecurity|erp)\b/i, sector: 'Information Technology', industry: 'IT Services & Software' },
    { re: /\b(electronics? manufacturing|ems|pcb|semiconductor|smartphones?|mobile\s+handsets?|cables?\s+and\s+wires?|power cables?)\b/i, sector: 'Industrials & Electronics', industry: 'Electronics & Electricals' },
    { re: /\b(specialty chemicals?|agrochemicals?|pigments?|dyes?|fluorochemicals?|surfactants?|chemicals?)\b/i, sector: 'Chemicals', industry: 'Specialty Chemicals' },
    { re: /\b(solar|renewable energy|wind energy|power generation|hydro|transmission|battery storage)\b/i, sector: 'Energy & Utilities', industry: 'Renewable Energy & Power' },
    { re: /\b(epc|engineering,?\s*procurement|infrastructure|highways?|roads?|bridges?|water treatment|construction)\b/i, sector: 'Infrastructure', industry: 'Engineering & Construction' },
    { re: /\b(real estate|residential project|commercial development|township|realtor)\b/i, sector: 'Real Estate', industry: 'Real Estate Development' },
    { re: /\b(steel|stainless steel|iron|aluminium|metal|alloy|pipes?\s+and\s+tubes?|forging)\b/i, sector: 'Metals & Mining', industry: 'Metals & Steel Products' },
    { re: /\b(jewellery|gold|diamonds?|retail apparel|garments?|footwear|fashion retail|hypermarket|supermarket|grocery|multi-brand retail)\b/i, sector: 'Consumer Discretionary', industry: 'Retail & Consumer Goods' },
    { re: /\b(logistics|freight|supply chain|warehousing|courier|express delivery|shipping|ports?)\b/i, sector: 'Logistics & Transport', industry: 'Logistics & Supply Chain' },
    { re: /\b(hotels?|hospitality|resorts?|travel|aviation|airline|tourism|restaurants?|qsr)\b/i, sector: 'Consumer Discretionary', industry: 'Hospitality & Consumer Services' },
    { re: /\b(paper|packaging|corrugated|plastics?|polymer|petrochemical|textiles?|spinning|yarn)\b/i, sector: 'Materials & Manufacturing', industry: 'Industrial Manufacturing' },
    { re: /\b(defence|aerospace|radar|missiles?|precision engineering|machine tools?|pumps?|valves?|bearings?)\b/i, sector: 'Industrials', industry: 'Aerospace & Precision Engineering' },
    { re: /\b(education|edtech|k-12|coaching|university)\b/i, sector: 'Consumer Services', industry: 'Education Services' },
    { re: /\b(telecom|broadband|fiber|data cent(?:er|re)|tower)\b/i, sector: 'Telecom & Digital Infra', industry: 'Telecom & Data Centres' },
  ];
  for (const r of rules) {
    if (r.re.test(t)) return { sector: r.sector, industry: r.industry };
  }
  return { sector: 'Unclassified (Pending Review)', industry: 'General Corporate / Pending Review' };
}

function classifyRiskCategory(title: string): string {
  const t = title.toLowerCase();
  if (/customer|client|top\s+\d+|concentration/.test(t)) return 'Customer Concentration';
  if (/supplier|vendor|raw material|sourcing/.test(t)) return 'Supplier & Raw Material Risk';
  if (/geograph|region|state|export|foreign|country/.test(t)) return 'Geographic Concentration';
  if (/promoter|founder|key\s+manager|kmp|senior\s+management|dependen/.test(t)) return 'Promoter / Key Personnel Dependency';
  if (/litigation|legal|court|proceeding|dispute|arbitration|criminal|tax\s+demand/.test(t)) return 'Litigation & Legal Proceedings';
  if (/regulat|license|approval|permit|government|policy|sebi|rbi|compliance|environmental|excise/.test(t)) return 'Regulatory & Compliance Risk';
  if (/related\s+party|group\s+compan|subsidiar|conflict|royalt/.test(t)) return 'Related-Party & Group Risk';
  if (/debt|borrow|indebted|covenant|default|interest\s+rate|loan|credit/.test(t)) return 'Indebtedness & Financial Risk';
  if (/contingent|guarantee|liabilit/.test(t)) return 'Contingent Liabilities';
  if (/auditor|qualification|emphasis\s+of\s+matter|restated|negative\s+cash|loss/.test(t)) return 'Profitability / Audit Disclosure';
  if (/competit|market\s+share|pricing|discount|margin/.test(t)) return 'Competitive Risk';
  if (/cyber|technology|it\s+system|data|security|ip|trademark|patent|brand/.test(t)) return 'Technology / IP Risk';
  if (/manufactur|plant|facilit|capacity|labour|workforce|disruption|accident|fire/.test(t)) return 'Operational Risk';
  return 'Business & Offer Risk';
}

function categorizeUseOfProceeds(label: string): IpoUseOfProceedsItem['category'] {
  const l = label.toLowerCase();
  if (/repay|prepay|borrow|debt|loan|redemption/.test(l)) return 'debt_repayment';
  if (/capital\s+expenditure|capex|machinery|plant|equipment|facility|construction|setting\s+up/.test(l)) return 'capex';
  if (/working\s+capital/.test(l)) return 'working_capital';
  if (/acquisition|inorganic|strategic\s+invest/.test(l)) return 'acquisitions';
  if (/expansion|branch|store|marketing|brand|technology|r&d|research|augment|capital\s+base/.test(l)) return 'expansion';
  if (/general\s+corporate/.test(l)) return 'general_corporate';
  if (/offer\s+for\s+sale|ofs/.test(l)) return 'ofs_note';
  return 'other';
}

const MONTH_NUM: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

interface ParsedPeriodHeader {
  label: string;
  endDate: string | null;
  isInterim: boolean;
}

function parseSinglePeriodText(colText: string): ParsedPeriodHeader | null {
  const t = cleanText(colText);
  const lower = t.toLowerCase();

  // Pattern: Month DD, YYYY
  const mdy = /(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+(\d{1,2}),?\s+(20\d{2})/i.exec(t);
  if (mdy) {
    const mon = MONTH_NUM[mdy[1].toLowerCase()];
    const day = mdy[2].padStart(2, '0');
    const yr = mdy[3];
    if (mon) {
      const iso = `${yr}-${mon}-${day}`;
      const isThree = /\bthree\s+month|\b3\s*m\b/i.test(lower);
      const isSix = /\bsix\s+month|\b6\s*m\b/i.test(lower);
      const isNine = /\bnine\s+month|\b9\s*m\b/i.test(lower);
      const isInterim = isThree || isSix || isNine || (mon !== '03' && mon !== '12');
      const prefix = isThree ? '3M' : isSix ? '6M' : isNine ? '9M' : null;
      const fy = String(Number(yr) + (Number(mon) >= 4 ? 1 : 0)).slice(-2);
      const label = prefix
        ? `${prefix} FY${fy} (${mdy[1].slice(0, 3)} ${yr})`
        : mon === '03'
          ? `FY${yr.slice(-2)}`
          : mon === '12'
            ? `CY${yr.slice(-2)}`
            : `${mdy[1].slice(0, 3)} ${yr}`;
      return { label, endDate: iso, isInterim };
    }
  }

  // Pattern: DD Month YYYY or DD/MM/YYYY
  const dmy = /(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?,?\s+(20\d{2})/i.exec(t);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const mon = MONTH_NUM[dmy[2].toLowerCase()];
    const yr = dmy[3];
    if (mon) {
      const iso = `${yr}-${mon}-${day}`;
      const isInterim = mon !== '03' && mon !== '12' || /\b(three|six|nine)\s+month/i.test(lower);
      const label = mon === '03' ? `FY${yr.slice(-2)}` : mon === '12' ? `CY${yr.slice(-2)}` : `${dmy[2].slice(0, 3)} ${yr}`;
      return { label, endDate: iso, isInterim };
    }
  }

  // Pattern: DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const numDate = /(\d{1,2})[./-](\d{1,2})[./-](20\d{2})/.exec(t);
  if (numDate) {
    const day = numDate[1].padStart(2, '0');
    const mon = numDate[2].padStart(2, '0');
    const yr = numDate[3];
    if (Number(mon) >= 1 && Number(mon) <= 12) {
      const iso = `${yr}-${mon}-${day}`;
      const isInterim = mon !== '03' && mon !== '12';
      const label = mon === '03' ? `FY${yr.slice(-2)}` : mon === '12' ? `CY${yr.slice(-2)}` : `${mon}/${yr}`;
      return { label, endDate: iso, isInterim };
    }
  }

  // Pattern: FY24 / 2023-24
  const fyMatch = /\bFY\s*(?:20)?(\d{2})\b|\b(20\d{2})\s*[-–]\s*(\d{2})\b/i.exec(t);
  if (fyMatch) {
    const yy = fyMatch[1] ?? fyMatch[3];
    return { label: `FY${yy}`, endDate: `20${yy}-03-31`, isInterim: false };
  }

  return null;
}

/**
 * Column-anchored table extractor:
 * 1. Detects numeric column X-centers from data rows (immune to multi-line wrapped headers!)
 * 2. Clusters header tokens vertically into each X-column to reconstruct exact wrapped period labels.
 * 3. Aligns every data cell (including '-' / 'Nil') strictly to its nearest X-column center.
 */
interface ColumnAnchor {
  centerX: number;
  header: ParsedPeriodHeader;
}

function buildColumnAnchors(rows: PositionedLine[]): { anchors: ColumnAnchor[]; headerEndIdx: number } {
  // Find first row containing >= 2 numeric cells (anchor data row)
  let firstDataIdx = -1;
  const xSamples: number[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const numToks = r.tokens.filter((t) => isNumericCellToken(t.s) && t.x > 180);
    if (numToks.length < 2) continue;
    const allYears = numToks.every((t) => /^20\d{2}$/.test(t.s.trim()));
    const isHeaderRow =
      allYears ||
      /^(?:particulars|period|year\s+ended|for\s+the|ended\s+|as\s+at|three\s+months|six\s+months|nine\s+months|fiscal|sr\.?\s*no)/i.test(
        r.text
      ) ||
      /^\d{1,2},?\s+20\d{2}\b/.test(r.text);
    if (isHeaderRow) continue;
    if (firstDataIdx === -1 && i >= 2) firstDataIdx = i;
    if (firstDataIdx !== -1 && i < firstDataIdx + 18) {
      for (const nt of numToks) {
        xSamples.push(nt.x + nt.width); // right-aligned edge is rock-solid in financial tables!
      }
    }
  }

  if (firstDataIdx === -1 || xSamples.length < 4) {
    return { anchors: [], headerEndIdx: -1 };
  }

  // 1D clustering of right-edge X coordinates (tolerance 24px)
  const sortedX = [...xSamples].sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const x of sortedX) {
    const last = clusters[clusters.length - 1];
    if (!last || Math.abs(x - last[last.length - 1]) > 26) {
      clusters.push([x]);
    } else {
      last.push(x);
    }
  }

  // Keep only substantial columns (seen on multiple rows)
  const colEdges = clusters
    .filter((c) => c.length >= 2)
    .map((c) => c.reduce((a, b) => a + b, 0) / c.length)
    .slice(0, 6);

  if (colEdges.length < 2) {
    return { anchors: [], headerEndIdx: -1 };
  }

  // Gather header rows above firstDataIdx (up to 10 lines back, stopping at "Particulars" or table title)
  const headerStart = Math.max(0, firstDataIdx - 12);
  const headerTexts = colEdges.map(() => [] as string[]);
  for (let i = headerStart; i < firstDataIdx; i += 1) {
    const r = rows[i];
    // Skip table title rows above "Particulars"
    if (/^\s*\(?in\s*₹|\(?₹\s*in|summary\s+of\s+restated/i.test(r.text)) continue;
    for (const tok of r.tokens) {
      if (tok.x < 160 && !/^(for|as|ended|march|june|sept|dec|fiscal|three|six|nine|20\d{2}|fy)/i.test(tok.s)) {
        continue;
      }
      const rightEdge = tok.x + tok.width;
      const center = tok.x + tok.width / 2;
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let c = 0; c < colEdges.length; c += 1) {
        const dist = Math.min(Math.abs(rightEdge - colEdges[c]), Math.abs(center - colEdges[c] + 18));
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = c;
        }
      }
      if (bestIdx >= 0 && bestDist <= 65) {
        headerTexts[bestIdx].push(tok.s);
      }
    }
  }

  const anchors: ColumnAnchor[] = [];
  const seen = new Set<string>();
  for (let c = 0; c < colEdges.length; c += 1) {
    const colStr = headerTexts[c].join(' ');
    const parsed = parseSinglePeriodText(colStr);
    if (!parsed) continue;
    const dedupKey = parsed.endDate ?? parsed.label;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    anchors.push({ centerX: colEdges[c], header: parsed });
  }

  // Fallback if header clustering couldn't match all columns: try full header block sequential matching
  if (anchors.length < 2) {
    const block = rows
      .slice(Math.max(0, firstDataIdx - 10), firstDataIdx)
      .map((r) => r.text)
      .join(' ');
    const dates = block.match(/(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+\d{1,2},?\s+20\d{2}|\d{1,2}[./-]\d{1,2}[./-]20\d{2}|\bFY\s*(?:20)?\d{2}\b/gi) ?? [];
    const fallbackAnchors: ColumnAnchor[] = [];
    for (let i = 0; i < Math.min(dates.length, colEdges.length); i += 1) {
      const p = parseSinglePeriodText(dates[i]);
      if (p) fallbackAnchors.push({ centerX: colEdges[i], header: p });
    }
    if (fallbackAnchors.length >= 2) {
      return { anchors: fallbackAnchors, headerEndIdx: firstDataIdx };
    }
  }

  return { anchors, headerEndIdx: firstDataIdx };
}

function alignRowValuesToAnchors(row: PositionedLine, anchors: ColumnAnchor[]): Array<number | null> {
  const result: Array<number | null> = anchors.map(() => null);
  for (const tok of row.tokens) {
    if (tok.x < 170) continue;
    if (!isNumericCellToken(tok.s) && !isDashCellToken(tok.s)) continue;
    const rightEdge = tok.x + tok.width;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let c = 0; c < anchors.length; c += 1) {
      const dist = Math.abs(rightEdge - anchors[c].centerX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = c;
      }
    }
    if (bestIdx >= 0 && bestDist <= 38) {
      result[bestIdx] = isDashCellToken(tok.s) ? null : parseNumericToken(tok.s);
    }
  }
  return result;
}

type FinFieldKey =
  | 'revenueFromOperations'
  | 'otherIncome'
  | 'totalIncome'
  | 'ebitda'
  | 'depreciation'
  | 'financeCosts'
  | 'pbt'
  | 'pat'
  | 'epsBasic'
  | 'epsDiluted'
  | 'totalAssets'
  | 'totalEquity'
  | 'totalBorrowings'
  | 'cashAndEquivalents'
  | 'cfo'
  | 'cfi'
  | 'cff'
  | 'capex';

const FIN_ROW_PATTERNS: Array<{ key: FinFieldKey; label: string; re: RegExp; isPerShare?: boolean }> = [
  { key: 'revenueFromOperations', label: 'Revenue from Operations', re: /^(?:total\s+)?(?:revenue\s+from\s+operations|net\s+sales|income\s+from\s+operations)\b/i },
  { key: 'otherIncome', label: 'Other Income', re: /^other\s+income\b/i },
  { key: 'totalIncome', label: 'Total Income', re: /^(?:total\s+income|total\s+revenue)\b/i },
  { key: 'ebitda', label: 'EBITDA', re: /^(?:restated\s+)?ebitda\b|^earnings\s+before\s+interest,?\s+tax/i },
  { key: 'financeCosts', label: 'Finance Costs', re: /^(?:finance\s+costs?|interest\s+(?:expense|cost))\b/i },
  { key: 'depreciation', label: 'Depreciation & Amortisation', re: /^depreciation\s+(?:and|&)\s+amorti[sz]ation\b/i },
  { key: 'pbt', label: 'Profit Before Tax', re: /^(?:restated\s+)?(?:profit|loss)\s*(?:\/|\s*\((?:profit|loss)\)\s*)?\s*before\s+(?:exceptional\s+items?\s+and\s+)?tax\b/i },
  { key: 'pat', label: 'Profit After Tax', re: /^(?:restated\s+)?(?:profit|loss)\s*(?:\/|\s*\((?:profit|loss)\)\s*)?\s*(?:after\s+tax|for\s+the\s+(?:year|period))\b/i },
  { key: 'epsBasic', label: 'EPS (Basic)', re: /^(?:basic\s*(?:\(in\s*₹\)|\(₹\)|earnings?\s+per\s+share|eps|$)|\(\w+\)\s*basic\b)/i, isPerShare: true },
  { key: 'epsDiluted', label: 'EPS (Diluted)', re: /^(?:diluted\s*(?:\(in\s*₹\)|\(₹\)|earnings?\s+per\s+share|eps|$)|\(\w+\)\s*diluted\b)/i, isPerShare: true },
  { key: 'totalAssets', label: 'Total Assets', re: /^total\s+assets\b/i },
  { key: 'totalEquity', label: 'Total Equity (Net Worth)', re: /^(?:total\s+equity|total\s+shareholders['’]?\s*funds|net\s+worth)\b/i },
  { key: 'totalBorrowings', label: 'Total Borrowings', re: /^total\s+(?:borrowings|debt)\b/i },
  { key: 'cashAndEquivalents', label: 'Cash & Cash Equivalents', re: /^cash\s+and\s+cash\s+equivalents\b/i },
  { key: 'cfo', label: 'Cash Flow from Operations (CFO)', re: /^net\s+cash\s+(?:generated\s+from|flow\s+from|from|\(used\s+in\)\s*\/?\s*(?:generated\s+)?from)\s+operating\s+activities\b/i },
  { key: 'cfi', label: 'Cash Flow from Investing (CFI)', re: /^net\s+cash\s+(?:generated\s+from|flow\s+from|from|used\s+in|\(used\s+in\)\s*\/?\s*(?:generated\s+)?from)\s+investing\s+activities\b/i },
  { key: 'cff', label: 'Cash Flow from Financing (CFF)', re: /^net\s+cash\s+(?:generated\s+from|flow\s+from|from|used\s+in|\(used\s+in\)\s*\/?\s*(?:generated\s+)?from)\s+financing\s+activities\b/i },
  { key: 'capex', label: 'Capital Expenditure (Capex)', re: /^(?:purchase\s+of\s+property,?\s+plant\s+and\s+equipment|capital\s+expenditure)\b/i },
];

function stripNotePrefix(line: string): string {
  return line
    .replace(/^[(\[]?[a-zA-Z0-9]{1,3}[)\].:]\s+/, '')
    .replace(/^(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\.\s+/, '')
    .trim();
}

function parseMonetaryCrFromText(snippet: string): { valueCr: number | null; raw: string | null } {
  const m = /(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)\s*(crores?|cr\.?|millions?|mn\.?|lakhs?|lacs?)/i.exec(snippet);
  if (!m) return { valueCr: null, raw: null };
  const num = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num < 0) return { valueCr: null, raw: null };
  const u = m[2].toLowerCase();
  const factor = u.startsWith('cr') ? 1 : u.startsWith('m') ? 0.1 : 0.01;
  return { valueCr: round2(num * factor), raw: m[0] };
}

function extractOfferSizeFromCover(coverText: string): {
  freshIssueCr: number | null;
  ofsCr: number | null;
  totalIssueSizeCr: number | null;
  note: string | null;
} {
  let freshIssueCr: number | null = null;
  let ofsCr: number | null = null;
  let totalIssueSizeCr: number | null = null;
  const notes: string[] = [];

  // Look specifically at the cover-page "DETAILS OF THE OFFER" block first (with wider fallback)
  const detailsMatch = /DETAILS\s+OF\s+(?:THE\s+)?(?:OFFER|ISSUE)[\s\S]{0,1400}/i.exec(coverText);
  const target = detailsMatch ? `${detailsMatch[0]}\n${coverText.slice(0, 4000)}` : coverText.slice(0, 4500);

  // Detect 100% OFS explicitly ("Offer for Sale Not applicable Offer for Sale of ...")
  if (/\boffer\s+for\s+sale\s+not\s+applicable\b/i.test(target) || /\bfresh\s+issue\s+size[\s\S]{0,80}\b(?:not\s+applicable|nil)\b/i.test(target)) {
    freshIssueCr = 0;
    notes.push('Fresh Issue: NIL (cover page)');
  } else {
    const freshMatch = /fresh\s+(?:issue|offer)\s+(?:of\s+up\s+to\s+|of\s+|size\s+)?[^₹R]{0,100}(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(million|mn|crores?|cr\.?|lakhs?|lacs?)/i.exec(target);
    if (freshMatch) {
      const parsed = parseMonetaryCrFromText(`₹${freshMatch[1]} ${freshMatch[2]}`);
      if (parsed.valueCr !== null) {
        freshIssueCr = parsed.valueCr;
        notes.push(`Fresh Issue: ${parsed.raw}`);
      }
    }
  }

  if (/ofs\s*:?[\s\S]{0,40}\bnil\b/i.test(target) || /\boffer\s+for\s+sale\s+size[\s\S]{0,60}\bnil\b/i.test(target)) {
    ofsCr = 0;
    notes.push('OFS: NIL (cover page)');
  } else {
    const ofsMatch = /offer\s+for\s+sale\s+(?:of\s+up\s+to\s+|of\s+|size\s+)?[\d,]*\s*\*?\s*(?:equity\s+shares)?[^₹R]{0,120}(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(million|mn|crores?|cr\.?|lakhs?|lacs?)/i.exec(target);
    if (ofsMatch) {
      const parsed = parseMonetaryCrFromText(`₹${ofsMatch[1]} ${ofsMatch[2]}`);
      if (parsed.valueCr !== null) {
        ofsCr = parsed.valueCr;
        notes.push(`OFS: ${parsed.raw}`);
      }
    }
  }

  const totMatch = /(?:aggregating\s+(?:up\s+to\s+|to\s+)?|total\s+(?:offer|issue)\s+size[^₹R]{0,60})(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(million|mn|crores?|cr\.?|lakhs?|lacs?)/i.exec(target);
  if (totMatch) {
    const parsed = parseMonetaryCrFromText(`₹${totMatch[1]} ${totMatch[2]}`);
    if (parsed.valueCr !== null) {
      totalIssueSizeCr = parsed.valueCr;
      notes.push(`Total Offer: ${parsed.raw}`);
    }
  }

  if (freshIssueCr === null && ofsCr !== null && totalIssueSizeCr !== null && Math.abs(ofsCr - totalIssueSizeCr) < 1) {
    freshIssueCr = 0;
  }
  if (ofsCr === null && freshIssueCr !== null && totalIssueSizeCr !== null && Math.abs(freshIssueCr - totalIssueSizeCr) < 1) {
    ofsCr = 0;
  }
  if (totalIssueSizeCr === null && freshIssueCr !== null && ofsCr !== null) {
    totalIssueSizeCr = round2(freshIssueCr + ofsCr);
  }
  if (totalIssueSizeCr === null && freshIssueCr === 0 && ofsCr !== null) {
    totalIssueSizeCr = ofsCr;
  }
  if (totalIssueSizeCr === null && ofsCr === 0 && freshIssueCr !== null) {
    totalIssueSizeCr = freshIssueCr;
  }
  if (ofsCr === null && freshIssueCr === 0 && totalIssueSizeCr !== null) {
    ofsCr = totalIssueSizeCr;
  }

  return {
    freshIssueCr,
    ofsCr,
    totalIssueSizeCr,
    note: notes.length > 0 ? notes.join(' · ') : null,
  };
}

function extractPromoterNames(coverText: string): string[] {
  const m = /(?:THE\s+)?(?:NAMES?\s+OF\s+)?PROMOTERS?(?:\s+OF\s+(?:OUR|THE)\s+COMPANY)?\s*(?:IS|ARE|:)\s*([A-Z][^\n]{4,240}?)(?:\s+DETAILS\s+OF|\s+OUR\s+COMPANY|\s+OFFER\s+TO|\s+RISKS\s+IN|\s+PROSPECTUS|\s+RED\s+HERRING)/i.exec(coverText);
  if (!m) return [];
  const raw = cleanText(m[1])
    .replace(/\.+$/, '')
    .replace(/\s+AND\s+/gi, ', ')
    .replace(/\s*,\s*,\s*/g, ', ');
  return raw
    .split(/,\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3 && p.length <= 95 && !/^(limited|ltd|details|offer|issue|nil)$/i.test(p))
    .slice(0, 8);
}

function extractLeadManagers(text: string): string[] {
  const knownBanks = [
    'Kotak Mahindra Capital Company Limited',
    'ICICI Securities Limited',
    'Axis Capital Limited',
    'Citigroup Global Markets India Private Limited',
    'J.P. Morgan India Private Limited',
    'Goldman Sachs (India) Securities Private Limited',
    'Morgan Stanley India Company Private Limited',
    'BofA Securities India Limited',
    'SBI Capital Markets Limited',
    'JM Financial Limited',
    'IIFL Capital Services Limited',
    'IIFL Securities Limited',
    'Jefferies India Private Limited',
    'HSBC Securities and Capital Markets (India) Private Limited',
    'UBS Securities India Private Limited',
    'Motilal Oswal Investment Advisors Limited',
    'Nomura Financial Advisory and Securities (India) Private Limited',
    'CLSA India Private Limited',
    'DAM Capital Advisors Limited',
    'Avendus Capital Private Limited',
    'Nuvama Wealth Management Limited',
    'Edelweiss Financial Services Limited',
    'HDFC Bank Limited',
    'IDBI Capital Markets & Securities Limited',
    'BOB Capital Markets Limited',
    'Ambit Private Limited',
    'Equirus Capital Private Limited',
    'Pantomath Capital Advisors Private Limited',
    'Hem Securities Limited',
    'Beeline Capital Advisors Private Limited',
    'Gretex Corporate Services Limited',
    'GYR Capital Advisors Private Limited',
    'Shreni Shares Limited',
    'Indorient Financial Services Limited',
    'Swastika Investmart Limited',
    'Corporate Capitalventures Private Limited',
    'Choice Capital Advisors Private Limited',
    'Anand Rathi Advisors Limited',
    'Centrum Capital Limited',
    'PL Capital Markets Private Limited',
    'Emkay Global Financial Services Limited',
    'Systematix Corporate Services Limited',
    'Aryaman Financial Services Limited',
    'First Overseas Capital Limited',
    'Interactive Financial Services Limited',
    'Fedex Securities Private Limited',
    'Finshore Management Services Limited',
    'Monarch Networth Capital Limited',
    'Unistone Capital Private Limited',
    'Khandwala Securities Limited',
  ];
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const b of knownBanks) {
    const prefix = b.toLowerCase().slice(0, Math.min(20, b.length));
    if (lower.includes(prefix)) hits.push(b);
  }
  return Array.from(new Set(hits)).slice(0, 8);
}

function extractRegistrar(text: string): { name: string | null; url: string | null } {
  const map: Array<{ re: RegExp; name: string; url: string }> = [
    { re: /kfin\s+technologies|karvy\s+fintech|karvy\s+computershare/i, name: 'KFin Technologies Limited', url: 'https://kosmic.kfintech.com/ipostatus/' },
    { re: /mufg\s+intime|link\s+intime/i, name: 'MUFG Intime India Private Limited', url: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html' },
    { re: /bigshare\s+services/i, name: 'Bigshare Services Private Limited', url: 'https://ipo.bigshareonline.com/ipo_status.html' },
    { re: /cameo\s+corporate/i, name: 'Cameo Corporate Services Limited', url: 'https://ipo.cameoindia.com/' },
    { re: /skyline\s+financial/i, name: 'Skyline Financial Services Private Limited', url: 'https://www.skylinerta.com/ipo.php' },
    { re: /purva\s+sharegistry/i, name: 'Purva Sharegistry (India) Private Limited', url: 'https://www.purvashare.com/investor-service/ipo-query' },
    { re: /maashitla\s+securities/i, name: 'Maashitla Securities Private Limited', url: 'https://maashitla.com/allotment-status/public-issues' },
    { re: /mas\s+services/i, name: 'MAS Services Limited', url: 'https://www.masserv.com/opt.asp' },
    { re: /integrated\s+registry/i, name: 'Integrated Registry Management Services', url: 'https://www.integratedregistry.in/' },
    { re: /beetal\s+financial/i, name: 'Beetal Financial & Computer Services', url: 'https://www.beetalfinancial.com/' },
    { re: /accurate\s+securities/i, name: 'Accurate Securities & Registry', url: 'https://www.accuratesecurities.com/' },
  ];
  for (const r of map) {
    if (r.re.test(text)) return { name: r.name, url: r.url };
  }
  return { name: null, url: null };
}

function sanitizeSentence(raw: string, maxLen = 420): string {
  const s = cleanText(raw)
    .replace(/Page\s+\d+\s+of\s+\d+/gi, '')
    .replace(/\bFor\s+further\s+details,?\s+see[^.]*\./gi, '')
    .replace(/^(?:Who\s+(?:are\s+we|we\s+are)\??|Overview)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastPeriod = cut.lastIndexOf('.');
  return lastPeriod > 120 ? cut.slice(0, lastPeriod + 1) : `${cut.trim()}…`;
}

export interface ExtractedIpoEnrichment {
  issueId: string;
  slug: string;
  sebiHtmlUrl: string;
  pdfUrl: string | null;
  pdfPageCount: number | null;
  pdfBytes: number;
  pdfSha256: string | null;
  scannedOrUnreadable: boolean;
  docType: 'Final Prospectus' | 'RHP' | 'DRHP';
  docVersion: string;
  extractionStatus: IpoResearchProfile['extractionStatus'];
  completeness: IpoResearchCompleteness;
  completenessReason: string;
  extractionNotes: string[];
  conflictNotes: string[];
  issuerPatch: Partial<IpoIssuer>;
  issuePatch: Partial<IpoIssue>;
  documentPatch: Partial<IpoDocument>;
  businessSegments: IpoBusinessSegment[];
  financialPeriods: IpoFinancialPeriod[];
  financialMetrics: IpoFinancialMetric[];
  valuationMetrics: IpoValuationMetric[];
  useOfProceeds: IpoUseOfProceedsItem[];
  riskFactors: IpoRiskFactor[];
  promoters: IpoPromoterEntry[];
  otherDisclosures: IpoOtherDisclosure[];
  provenanceRecords: IpoDataProvenanceRecord[];
  researchProfile: IpoResearchProfile;
}

export async function extractIpoFromSebiFiling(params: {
  issueId: string;
  slug: string;
  displayName: string;
  sebiHtmlUrl: string;
  stage: 'prospectus' | 'rhp' | 'drhp';
  marketSegment: 'mainboard' | 'sme';
  existingIssuePrice?: number | null;
  existingTotalIssueSizeCr?: number | null;
  existingFreshIssueCr?: number | null;
  existingOfsCr?: number | null;
  existingPostIssueSharesCr?: number | null;
  existingPdfUrl?: string | null;
  timeoutMs?: number;
}): Promise<ExtractedIpoEnrichment> {
  const retrievedAt = new Date().toISOString();
  const docType: 'Final Prospectus' | 'RHP' | 'DRHP' =
    params.stage === 'prospectus' ? 'Final Prospectus' : params.stage === 'rhp' ? 'RHP' : 'DRHP';
  const docVersion = `${params.stage.toUpperCase()} (SEBI PDF)`;
  const notes: string[] = [];
  const conflicts: string[] = [];

  const makeFailure = (
    status: 'source_unavailable' | 'manual_review_required' | 'failed',
    reason: string,
    pdfUrl: string | null = null,
    pdfBytes = 0,
    pdfSha256: string | null = null,
    pdfPageCount: number | null = null,
    scanned = false
  ): ExtractedIpoEnrichment => {
    const completeness: IpoResearchCompleteness =
      status === 'source_unavailable' ? 'source_unavailable' : 'manual_review_required';
    const profile: IpoResearchProfile = {
      issueId: params.issueId,
      completeness,
      completenessReason: reason,
      cin: null,
      isin: null,
      exchangeIdentifier: null,
      primaryDocType: docType,
      primaryDocVersion: docVersion,
      sebiHtmlUrl: params.sebiHtmlUrl,
      pdfUrlResolved: pdfUrl,
      pdfPageCount,
      pdfBytes,
      pdfSha256,
      scannedOrUnreadable: scanned,
      extractionStatus: status,
      extractionNotes: [reason],
      conflictNotes: [],
      verifiedFinancialPeriodsCount: 0,
      riskFactorsCount: 0,
      objectsCount: 0,
      promotersCount: 0,
      otherDisclosuresCount: 0,
      businessModelPopulated: false,
      lastExtractedAt: retrievedAt,
      updatedAt: retrievedAt,
    };
    return {
      issueId: params.issueId,
      slug: params.slug,
      sebiHtmlUrl: params.sebiHtmlUrl,
      pdfUrl,
      pdfPageCount,
      pdfBytes,
      pdfSha256,
      scannedOrUnreadable: scanned,
      docType,
      docVersion,
      extractionStatus: status,
      completeness,
      completenessReason: reason,
      extractionNotes: [reason],
      conflictNotes: [],
      issuerPatch: {},
      issuePatch: {},
      documentPatch: {
        pdfUrl,
        pageCount: pdfPageCount,
        fileSizeBytes: pdfBytes || null,
        sha256: pdfSha256,
        extractionStatus: scanned ? 'scanned_or_unreadable' : 'failed',
      },
      businessSegments: [],
      financialPeriods: [],
      financialMetrics: [],
      valuationMetrics: [],
      useOfProceeds: [],
      riskFactors: [],
      promoters: [],
      otherDisclosures: [],
      provenanceRecords: [],
      researchProfile: profile,
    };
  };

  let pdfUrl = params.existingPdfUrl ?? null;
  if (!pdfUrl) {
    const resolved = await resolvePdfUrlFromSebiHtml(params.sebiHtmlUrl, Math.min(25_000, params.timeoutMs ?? 50_000));
    if (!resolved.pdfUrl) {
      return makeFailure('source_unavailable', resolved.error ?? 'PDF URL unavailable on SEBI page.');
    }
    pdfUrl = resolved.pdfUrl;
  }

  const dl = await downloadSebiPdf(pdfUrl, params.timeoutMs ?? 50_000);
  if (!dl.buffer) {
    return makeFailure(
      dl.error?.includes('exceeds safety cap') ? 'manual_review_required' : 'source_unavailable',
      dl.error ?? 'Unable to download SEBI PDF.',
      pdfUrl,
      dl.bytes,
      dl.sha256
    );
  }

  let doc: pdfjs.PDFDocumentProxy;
  try {
    doc = await pdfjs.getDocument({ data: dl.buffer, verbosity: 0, useSystemFonts: true }).promise;
  } catch (err) {
    return makeFailure('manual_review_required', `PDF parse error: ${(err as Error).message}`, pdfUrl, dl.bytes, dl.sha256);
  }

  const numPages = doc.numPages;
  const pageCache = new Map<number, ExtractedPage>();
  const getPage = async (p: number): Promise<ExtractedPage> => {
    const clamped = Math.max(1, Math.min(numPages, p));
    if (!pageCache.has(clamped)) {
      pageCache.set(clamped, await extractPageLines(doc, clamped));
    }
    return pageCache.get(clamped)!;
  };

  const coverPages: ExtractedPage[] = [];
  for (let p = 1; p <= Math.min(8, numPages); p += 1) {
    coverPages.push(await getPage(p));
  }
  const totalCoverChars = coverPages.reduce((sum, pg) => sum + pg.text.length, 0);
  if (totalCoverChars / Math.max(1, coverPages.length) < 80) {
    const midChecks = [Math.min(numPages, 25), Math.min(numPages, 60)];
    let midChars = 0;
    for (const mp of midChecks) midChars += (await getPage(mp)).text.length;
    if (midChars / midChecks.length < 100) {
      await disposePdfDoc(doc);
      return makeFailure(
        'manual_review_required',
        'PDF appears scanned or image-only (avg <100 chars/page). Paid OCR is disabled; flagged for manual review.',
        pdfUrl,
        dl.bytes,
        dl.sha256,
        numPages,
        true
      );
    }
  }

  const coverText = coverPages.slice(0, 4).map((p) => p.text).join('\n');
  let tocEntries: TocEntry[] = [];
  let tocPdfPage: number | null = null;
  for (let p = 1; p <= Math.min(14, numPages); p += 1) {
    const pg = await getPage(p);
    if (/table\s+of\s+contents?/i.test(pg.text) || /section\s+i\s*:?\s*general/i.test(pg.text)) {
      const nextPg = p + 1 <= numPages ? await getPage(p + 1) : null;
      const entries = parseTocEntries([...pg.lines, ...(nextPg ? nextPg.lines.slice(0, 35) : [])]);
      if (entries.length >= 6) {
        tocEntries = entries;
        tocPdfPage = p;
        break;
      }
    }
  }

  let pdfOffset = tocPdfPage ? tocPdfPage + 1 : 5;
  const detectOffset = async (): Promise<void> => {
    const probeTitle =
      tocEntries.find((e) => /(?:^|\b)risk\s+factors$/i.test(e.title)) ??
      tocEntries.find((e) => /our\s+business/i.test(e.title));
    if (!probeTitle) return;
    const probeRe = /risk\s+factors/i.test(probeTitle.title)
      ? /section\s+(?:ii|iii).*risk\s+factors|internal\s+risk\s+factors|^risk\s+factors$/im
      : /section\s+(?:iv|viii).*our\s+business|^our\s+business$/im;
    const deltas = [tocPdfPage ?? 4, 4, 5, 6, 7, 8, 3, 2, 1, 9, 10, 11, 12, 13, 14];
    for (const delta of deltas) {
      const candidate = probeTitle.printedPage + delta;
      if (candidate < 1 || candidate > numPages) continue;
      const pg = await getPage(candidate);
      if (probeRe.test(pg.text.slice(0, 900))) {
        pdfOffset = delta;
        return;
      }
    }
  };
  await detectOffset();

  const resolvePdfRange = (printedStart: number | null, span: number, fallbackStart: number): [number, number] => {
    const start = printedStart
      ? Math.max(1, Math.min(numPages, printedStart + pdfOffset))
      : Math.max(1, Math.min(numPages, fallbackStart));
    return [start, Math.min(numPages, start + span - 1)];
  };

  // Cover Metadata
  const cinMatch = /\b([UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6})\b/.exec(coverText);
  const cin = cinMatch ? cinMatch[1].toUpperCase() : null;
  const isinMatch = /\b(INE[A-Z0-9]{9})\b/.exec(coverText);
  const isin = isinMatch ? isinMatch[1].toUpperCase() : null;

  const faceValMatch = /face\s+value\s+(?:of\s+)?(?:₹|Rs\.?)\s*(\d{1,3})\s*(?:\/-)?/i.exec(coverText);
  const faceValue = faceValMatch ? Number(faceValMatch[1]) : null;

  const websiteMatch = /\b((?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9.-]*\.(?:com|in|co\.in|asia|org|net|io)(?:\/[^\s,;)]*)?)/i.exec(
    coverPages[0].text.slice(0, 2600).replace(/carlsbergindi\s+a\.com/i, 'carlsbergindia.com')
  );
  const rawWebsite = websiteMatch ? websiteMatch[1].replace(/[.,;)]+$/, '') : null;
  const websiteUrl =
    rawWebsite && !/sebi\.gov\.in|nseindia|bseindia|w3\.org|gmail\.com/i.test(rawWebsite)
      ? rawWebsite.startsWith('http')
        ? rawWebsite
        : `https://${rawWebsite}`
      : null;

  const incorpMatch = /incorporated\s+(?:on\s+|in\s+)?(?:[A-Za-z]+\s+\d{1,2},?\s+|the\s+year\s+)?(19\d{2}|20\d{2})/i.exec(coverText);
  const foundedYear = incorpMatch ? Number(incorpMatch[1]) : null;

  const hqMatch = /(?:Mumbai|New\s+Delhi|Delhi|Gurugram|Gurgaon|Noida|Bengaluru|Bangalore|Chennai|Hyderabad|Pune|Kolkata|Ahmedabad|Ernakulam|Kochi|Jaipur|Indore|Surat|Vadodara|Chandigarh|Lucknow)[,\s]+[A-Za-z\s-]{2,25}(?:India|\d{6})/i.exec(coverPages[0].text);
  const headquarters = hqMatch ? cleanText(hqMatch[0]).slice(0, 80) : null;

  const issueType = /fixed\s+price/i.test(coverText)
    ? 'Fixed Price Issue'
    : /book\s+built/i.test(coverText)
      ? 'Book Built Issue'
      : 'Public Issue';

  const exchanges: string[] = [];
  if (/\bnse\s+emerge\b|\bemerge\s+platform\b/i.test(coverText)) exchanges.push('NSE Emerge');
  else if (/\bnse\b|national\s+stock\s+exchange/i.test(coverText)) exchanges.push('NSE');
  if (/\bbse\s+sme\b|\bsme\s+platform\s+of\s+bse\b/i.test(coverText)) exchanges.push('BSE SME');
  else if (/\bbse\b|bombay\s+stock\s+exchange/i.test(coverText)) exchanges.push('BSE');

  const isSme =
    params.marketSegment === 'sme' ||
    /\bbse\s+sme\b|\bnse\s+emerge\b|chapter\s+ix\s+of\s+sebi|regulation\s+229/i.test(coverText);

  const offerSizes = extractOfferSizeFromCover(coverText);
  const issuePriceMatch = /(?:offer\s+price|issue\s+price)\s*(?::|is|of)?\s*(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(?:per\s+equity\s+share|\/-)/i.exec(coverText);
  let issuePrice = issuePriceMatch ? Number(issuePriceMatch[1].replace(/,/g, '')) : null;
  if (issuePrice !== null && (issuePrice <= 0 || issuePrice > 200_000)) issuePrice = null;

  const bandMatch = /price\s+band\s*(?::|of|from)?\s*(?:₹|Rs\.?)\s*([\d,]+)\s*(?:to|[-–])\s*(?:₹|Rs\.?)\s*([\d,]+)/i.exec(coverText);
  const priceBandLow = bandMatch ? Number(bandMatch[1].replace(/,/g, '')) : null;
  const priceBandHigh = bandMatch ? Number(bandMatch[2].replace(/,/g, '')) : null;

  const lotMatch = /(?:bid\s+lot|minimum\s+lot\s+size|market\s+lot)\s*(?:of|:|is)?\s*(\d{1,5})\s*(?:equity\s+)?shares?/i.exec(coverText);
  const lotSize = lotMatch ? Number(lotMatch[1]) : null;

  if (params.existingTotalIssueSizeCr && offerSizes.totalIssueSizeCr) {
    const diffPct = Math.abs(params.existingTotalIssueSizeCr - offerSizes.totalIssueSizeCr) / params.existingTotalIssueSizeCr;
    if (diffPct > 0.05) {
      conflicts.push(
        `Issue size variance: existing record ₹${params.existingTotalIssueSizeCr} Cr vs PDF cover ₹${offerSizes.totalIssueSizeCr} Cr.`
      );
    }
  }

  const finalTotalCr = params.existingTotalIssueSizeCr ?? offerSizes.totalIssueSizeCr;
  const finalFreshCr = params.existingFreshIssueCr ?? offerSizes.freshIssueCr;
  const finalOfsCr = params.existingOfsCr ?? offerSizes.ofsCr;
  const finalIssuePrice = params.existingIssuePrice ?? issuePrice ?? priceBandHigh;

  // General Information (Lead Managers & Registrar)
  const genPrinted = findTocPage(tocEntries, [/^general\s+information$/i]);
  const [genStart, genEnd] = resolvePdfRange(genPrinted, 5, Math.min(numPages, 40));
  let genText = coverText + '\n';
  for (let p = genStart; p <= genEnd; p += 1) {
    genText += (await getPage(p)).text + '\n';
  }
  const leadManagers = extractLeadManagers(genText);
  const registrar = extractRegistrar(genText);

  // Business Overview & Segments
  const bizPrinted = findTocPage(tocEntries, [/^our\s+business$/i, /^business\s+overview$/i]);
  const sumPrinted = findTocPage(tocEntries, [/^summary\s+of\s+(?:the\s+)?(?:offer\s+document|prospectus|issue)/i]);
  const bizPages: ExtractedPage[] = [];
  if (sumPrinted) {
    const [s1, s2] = resolvePdfRange(sumPrinted, 3, 18);
    for (let p = s1; p <= s2; p += 1) bizPages.push(await getPage(p));
  }
  const [b1, b2] = resolvePdfRange(bizPrinted, 4, Math.min(numPages, 80));
  for (let p = b1; p <= b2; p += 1) bizPages.push(await getPage(p));

  const bizTextAll = bizPages.map((p) => p.text).join('\n');
  const bizPageRef = bizPages.length > 0 ? `PDF pp. ${bizPages[0].pdfPage}–${bizPages[bizPages.length - 1].pdfPage}` : null;

  const extractBusinessSnippet = (re: RegExp): string | null => {
    for (const pg of bizPages) {
      for (const line of pg.lines) {
        if (re.test(line) && line.length >= 60 && !/table\s+of\s+contents|page\s+\d+/i.test(line)) {
          return sanitizeSentence(line, 380);
        }
      }
    }
    return null;
  };

  let whatItDoes =
    extractBusinessSnippet(/\bwe\s+are\s+(?:one\s+of\s+|the\s+|a\s+|an\s+|a\s+part\s+of\s+)(?:leading\s+)?/i) ??
    extractBusinessSnippet(/\bour\s+company\s+(?:is|was)\s+(?:engaged\s+in|primarily\s+engaged|incorporated|operating)/i) ??
    extractBusinessSnippet(/\bengaged\s+in\s+(?:the\s+)?(?:business|retail|manufactur|provid|trading|distribut)/i);

  if (!whatItDoes) {
    for (const pg of bizPages) {
      const idx = pg.lines.findIndex((l) => /^(?:overview|business\s+overview|summary\s+of\s+business)$/i.test(l.trim()));
      if (idx >= 0 && idx + 1 < pg.lines.length) {
        const para = pg.lines.slice(idx + 1, idx + 4).join(' ');
        if (para.length >= 60) {
          whatItDoes = sanitizeSentence(para, 380);
          break;
        }
      }
    }
  }

  const revenueModel =
    extractBusinessSnippet(/\b(?:we|our\s+company)\s+(?:earn|generate|derive)\s+(?:our\s+)?revenues?\s+from\b/i) ??
    extractBusinessSnippet(/\brevenue\s+from\s+operations\b.*(?:sales|services|interest|fees|products)/i) ??
    extractBusinessSnippet(/\bprimary\s+source\s+of\s+revenue\b/i);

  const sectorInfo = classifySectorAndIndustry(`${params.displayName} ${whatItDoes ?? ''} ${bizTextAll.slice(0, 6000)}`);

  const businessSegments: IpoBusinessSegment[] = [];
  const segMatches = bizTextAll.match(/(?:home\s+loans|loan\s+against\s+property|lease\s+rental\s+discounting|developer\s+finance|passenger\s+vehicles|vehicle\s+exports|spare\s+parts|digital\s+payments|merchant\s+commerce|financial\s+services\s+distribution|beer|craft\s+beer|soft\s+drinks|microfinance|retail\s+lending|gold\s+loans|pharmaceutical\s+formulations|api\s+manufacturing|specialty\s+chemicals|power\s+cables|solar\s+epc|industrial\s+cables|mobile\s+phones|smartphones|accessories|stainless\s+steel|speciality\s+papers|diagnostics|hospitals|consumer\s+electronics|multi-brand\s+retail|aerospace|defence|warehousing|logistics)/gi) ?? [];
  const uniqueSegs = Array.from(new Set(segMatches.map((s) => s.replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())))).slice(0, 5);
  uniqueSegs.forEach((segName, idx) => {
    businessSegments.push({
      id: `${params.issueId}-seg-${idx}`,
      issueId: params.issueId,
      segmentName: segName,
      description: 'Identified from issuer business disclosures in official SEBI offer document.',
      pageRef: bizPageRef,
      sourceDocId: `${params.issueId}-doc-primary`,
    });
  });

  // Financial Statements Extraction (Column-Anchored!)
  const finPrinted = findTocPage(tocEntries, [
    /summary\s+of\s+restated\s+(?:consolidated\s+|standalone\s+)?financial\s+information/i,
    /summary\s+of\s+financial\s+information/i,
    /restated\s+financial\s+statements?\s+summary/i,
    /summary\s+financial/i,
  ]);
  const [finStart, finEnd] = resolvePdfRange(finPrinted, 14, Math.min(numPages, 70));

  const financialPeriods: IpoFinancialPeriod[] = [];
  const financialMetrics: IpoFinancialMetric[] = [];
  const periodMap = new Map<string, {
    periodLabel: string;
    endDate: string | null;
    isInterim: boolean;
    basis: IpoBasis;
    auditStatus: IpoAuditStatus;
    originalUnit: string;
    factorToCr: number;
    pages: Set<number>;
    valuesCr: Partial<Record<FinFieldKey, number>>;
    rawValues: Partial<Record<FinFieldKey, { orig: number; unit: string; page: number }>>;
  }>();

  let detectedFinancialBasis: IpoBasis = /restated\s+consolidated/i.test(tocEntries.map((e) => e.title).join(' '))
    ? 'consolidated'
    : 'standalone';

  const scanFinPages = async (startP: number, endP: number) => {
    for (let p = startP; p <= endP; p += 1) {
      const pg = await getPage(p);
      const t = pg.text;
      const isFinStatement =
        /(?:summary\s+)?(?:of\s+)?(?:restated\s+)?(?:consolidated\s+|standalone\s+)?(?:summary\s+)?(?:statement\s+of\s+)?(?:profit\s+and\s+loss|assets\s+and\s+liabilities|cash\s+flows?|balance\s+sheet)/i.test(t) &&
        /(?:particulars|total\s+assets|total\s+income|profit\s+before\s+tax|cash\s+flows?\s+from\s+operating)/i.test(t);
      if (!isFinStatement) continue;

      const pageBasis: IpoBasis = /\bconsolidated\b/i.test(t)
        ? 'consolidated'
        : /\bstandalone\b/i.test(t)
          ? 'standalone'
          : detectedFinancialBasis;
      detectedFinancialBasis = pageBasis;

      const auditStatus: IpoAuditStatus = /restated/i.test(t)
        ? 'restated_audited'
        : /unaudited/i.test(t)
          ? 'unaudited'
          : /audited/i.test(t)
            ? 'audited'
            : 'not_disclosed';

      const unitInfo = parseUnitFactor(t.slice(0, 2600));
      const { anchors, headerEndIdx } = buildColumnAnchors(pg.rows);
      if (anchors.length === 0 || headerEndIdx < 0) continue;

      let inEpsBlock = false;
      for (let ri = headerEndIdx; ri < pg.rows.length; ri += 1) {
        const row = pg.rows[ri];
        const cleanedLine = stripNotePrefix(row.text);
        if (/earnings\s+per\s+(?:equity\s+)?share|\beps\b/i.test(cleanedLine)) {
          inEpsBlock = true;
        }
        // Reset EPS block once balance sheet or cash flow section starts
        if (/^(?:total\s+assets|total\s+equity|net\s+cash)/i.test(cleanedLine)) {
          inEpsBlock = false;
        }

        for (const pat of FIN_ROW_PATTERNS) {
          if (!pat.re.test(cleanedLine)) continue;
          if (pat.isPerShare && !inEpsBlock && !/\b(?:eps|earnings?\s+per)\b/i.test(cleanedLine) && !/₹/.test(cleanedLine)) {
            continue;
          }
          const cellVals = alignRowValuesToAnchors(row, anchors);
          if (cellVals.every((v) => v === null)) continue;

          for (let ci = 0; ci < anchors.length; ci += 1) {
            const val = cellVals[ci];
            if (val === null) continue;
            // Reject stray years or small note indices
            if (Math.abs(val) >= 2010 && Math.abs(val) <= 2030 && Number.isInteger(val) && pat.key !== 'totalAssets' && pat.key !== 'revenueFromOperations') {
              continue;
            }
            const hdr = anchors[ci].header;
            const pKey = `${pageBasis}::${hdr.endDate ?? hdr.label}`;
            if (!periodMap.has(pKey)) {
              periodMap.set(pKey, {
                periodLabel: hdr.label,
                endDate: hdr.endDate,
                isInterim: hdr.isInterim,
                basis: pageBasis,
                auditStatus,
                originalUnit: unitInfo.unit,
                factorToCr: unitInfo.factorToCr,
                pages: new Set<number>(),
                valuesCr: {},
                rawValues: {},
              });
            }
            const rec = periodMap.get(pKey)!;
            rec.pages.add(pg.pdfPage);
            const scaled = pat.isPerShare ? round2(val) : round2(val * unitInfo.factorToCr);
            if (pat.isPerShare && Math.abs(scaled) > 50_000) continue;
            if (!pat.isPerShare && Math.abs(scaled) > 50_000_000) continue;
            if ((pat.key === 'revenueFromOperations' || pat.key === 'totalIncome' || pat.key === 'totalAssets') && scaled < 0) {
              continue;
            }
            if (rec.valuesCr[pat.key] === undefined) {
              rec.valuesCr[pat.key] = scaled;
              rec.rawValues[pat.key] = {
                orig: val,
                unit: pat.isPerShare ? 'INR/share' : unitInfo.unit,
                page: pg.pdfPage,
              };
            }
          }
          break;
        }
      }
    }
  };

  await scanFinPages(finStart, finEnd);
  if (periodMap.size === 0 && numPages >= 30) {
    await scanFinPages(Math.max(15, finStart - 15), Math.min(numPages, finEnd + 35));
  }

  const sortedPeriods = Array.from(periodMap.values())
    .filter((p) => {
      const filled = Object.keys(p.valuesCr).length;
      return filled >= 2 && (
        p.valuesCr.revenueFromOperations !== undefined ||
        p.valuesCr.totalIncome !== undefined ||
        p.valuesCr.pat !== undefined ||
        p.valuesCr.totalAssets !== undefined
      );
    })
    .sort((a, b) => (b.endDate ?? b.periodLabel).localeCompare(a.endDate ?? a.periodLabel))
    .slice(0, 6);

  for (const p of sortedPeriods) {
    const slugPeriod = (p.endDate ?? p.periodLabel).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const periodId = `${params.issueId}-fin-${p.basis}-${slugPeriod}`;
    const pageList = Array.from(p.pages).sort((a, b) => a - b);
    const pageRef = pageList.length > 0 ? `PDF p. ${pageList.join(', ')}` : null;

    const rev = p.valuesCr.revenueFromOperations ?? null;
    const totInc = p.valuesCr.totalIncome ?? null;
    const baseRev = rev ?? totInc;
    const pbt = p.valuesCr.pbt ?? null;
    const finCosts = p.valuesCr.financeCosts ?? null;
    const depr = p.valuesCr.depreciation ?? null;
    const pat = p.valuesCr.pat ?? null;

    let ebitda = p.valuesCr.ebitda ?? null;
    let ebitdaNote: string | null = ebitda !== null ? 'Directly reported in restated summary table.' : null;
    let ebit: number | null = null;
    if (ebitda === null && pbt !== null && finCosts !== null && depr !== null) {
      ebitda = round2(pbt + finCosts + depr);
      ebitdaNote = 'Derived deterministically: PBT + Finance Costs + Depreciation & Amortisation (same period & basis).';
    }
    if (pbt !== null && finCosts !== null) {
      ebit = round2(pbt + finCosts);
    }

    const totalAssets = p.valuesCr.totalAssets ?? null;
    const totalEquity = p.valuesCr.totalEquity ?? null;
    const totalBorrowings = p.valuesCr.totalBorrowings ?? null;
    const cash = p.valuesCr.cashAndEquivalents ?? null;
    const capitalEmployed =
      totalEquity !== null && totalBorrowings !== null ? round2(totalEquity + totalBorrowings) : null;
    const cfo = p.valuesCr.cfo ?? null;
    const cfi = p.valuesCr.cfi ?? null;
    const cff = p.valuesCr.cff ?? null;
    const capex = p.valuesCr.capex ?? null;

    const fcfRes = computeFreeCashFlow(cfo, capex);
    const netDebtRes = computeNetDebt(totalBorrowings, cash);
    const dteRes = computeDebtToEquity(totalBorrowings, totalEquity);
    const roeRes = computeRoePct(pat, totalEquity);
    const roceRes = computeRocePct(ebit, capitalEmployed);
    const ebitdaMarginRes = computeMarginPct(ebitda, baseRev);
    const patMarginRes = computeMarginPct(pat, baseRev);

    financialPeriods.push({
      id: periodId,
      issueId: params.issueId,
      periodLabel: p.periodLabel,
      periodEndDate: p.endDate,
      isInterim: p.isInterim,
      basis: p.basis,
      auditStatus: p.auditStatus,
      unit: 'INR Cr',
      originalUnit: p.originalUnit,
      sourcePageRef: pageRef,
      sourceDocId: `${params.issueId}-doc-primary`,
      revenueFromOperations: rev,
      otherIncome: p.valuesCr.otherIncome ?? null,
      totalIncome: totInc,
      ebitda,
      ebitdaBasisNote: ebitdaNote,
      ebit,
      pbt,
      pat,
      epsBasic: p.valuesCr.epsBasic ?? null,
      epsDiluted: p.valuesCr.epsDiluted ?? null,
      totalAssets,
      totalEquity,
      totalBorrowings,
      cashAndEquivalents: cash,
      capitalEmployed,
      cfo,
      cfi,
      cff,
      capex,
      freeCashFlow: fcfRes.value,
      freeCashFlowFormula: fcfRes.value !== null ? fcfRes.note : null,
      netDebt: netDebtRes.value,
      debtToEquity: dteRes.value,
      roePct: roeRes.value,
      rocePct: roceRes.value,
      ebitdaMarginPct: ebitdaMarginRes.value,
      patMarginPct: patMarginRes.value,
      exceptionalItemNote: null,
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: `SEBI ${docType} (PDF Extracted)`,
        sourceUrl: pdfUrl,
        retrievedAt,
        publicationDate: null,
        documentVersion: docVersion,
        pageAndSection: pageRef,
        reportingPeriod: p.periodLabel,
        basis: p.basis,
        auditStatus: p.auditStatus,
        unit: p.originalUnit,
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: retrievedAt,
      },
    });

    for (const patDef of FIN_ROW_PATTERNS) {
      const rv = p.rawValues[patDef.key];
      const nv = p.valuesCr[patDef.key];
      if (!rv || nv === undefined) continue;
      financialMetrics.push({
        id: `${periodId}-${patDef.key}`,
        issueId: params.issueId,
        periodId,
        periodLabel: p.periodLabel,
        basis: p.basis,
        auditStatus: p.auditStatus,
        metricKey: patDef.key,
        metricLabel: patDef.label,
        originalValue: rv.orig,
        originalUnit: rv.unit,
        normalizedValueCr: nv,
        displayUnit: patDef.isPerShare ? 'INR/share' : 'INR Cr',
        pageRef: `PDF p. ${rv.page}`,
        sourceDocId: `${params.issueId}-doc-primary`,
      });
    }
  }

  if (financialPeriods.length === 0) {
    notes.push('Restated financial summary tables could not be reliably auto-aligned; left empty rather than estimating.');
  } else {
    notes.push(`Extracted ${financialPeriods.length} reporting period(s): ${financialPeriods.map((p) => p.periodLabel).join(', ')}.`);
  }

  // Objects of the Offer
  const useOfProceeds: IpoUseOfProceedsItem[] = [];
  const objPrinted = findTocPage(tocEntries, [/^objects\s+of\s+the\s+(?:offer|issue)$/i]);
  if (objPrinted) {
    const [o1, o2] = resolvePdfRange(objPrinted, 3, Math.min(numPages, 110));
    const objLines: Array<{ page: number; line: string }> = [];
    for (let p = o1; p <= o2; p += 1) {
      const pg = await getPage(p);
      for (const l of pg.lines) objLines.push({ page: p, line: l });
    }
    const objUnit = parseUnitFactor(objLines.slice(0, 30).map((x) => x.line).join(' '));
    const seenLabels = new Set<string>();
    for (const { page, line } of objLines) {
      if (useOfProceeds.length >= 6) break;
      if (/\b(?:repayment|pre-?payment|capital\s+expenditure|working\s+capital|general\s+corporate\s+purposes|expansion|acquisition|funding\s+(?:of|the)|setting\s+up|augmenting)/i.test(line)) {
        if (line.length < 18 || line.length > 210 || /our\s+company\s+will\s+not\s+receive/i.test(line)) continue;
        const nums = extractTrailingNumbers(line).filter((n) => n > 0 && n < 10_000_000);
        const amtCr = nums.length > 0 ? round2(nums[nums.length - 1] * objUnit.factorToCr) : null;
        const label = sanitizeSentence(
          line.replace(/\s+\d[\d,]*(?:\.\d+)?(?:\s+\d[\d,]*(?:\.\d+)?)*\s*$/, '').replace(/^[\d.)(A-Z]\.\s*/, ''),
          120
        );
        if (label.length < 10 || seenLabels.has(label.toLowerCase())) continue;
        seenLabels.add(label.toLowerCase());
        useOfProceeds.push({
          id: `${params.issueId}-uop-${useOfProceeds.length}`,
          issueId: params.issueId,
          category: categorizeUseOfProceeds(label),
          label,
          amountCr: amtCr,
          shareOfFreshIssuePct: amtCr !== null && finalFreshCr && finalFreshCr > 0 ? round2((amtCr / finalFreshCr) * 100) : null,
          pageRef: `PDF p. ${page}`,
          sourceNote: `Objects of the Offer (unit: ${objUnit.unit}).`,
        });
      }
    }
  }
  if (finalFreshCr === 0 && (finalOfsCr ?? 0) > 0) {
    useOfProceeds.unshift({
      id: `${params.issueId}-uop-ofs-100`,
      issueId: params.issueId,
      category: 'ofs_note',
      label: '100% Offer for Sale — Proceeds go to Selling Shareholders',
      amountCr: null,
      shareOfFreshIssuePct: null,
      pageRef: 'PDF p. 1',
      sourceNote: `₹${(finalOfsCr ?? 0).toLocaleString('en-IN')} Cr OFS proceeds go to selling shareholders, not to the company.`,
    });
  } else if ((finalOfsCr ?? 0) > 0 && !useOfProceeds.some((u) => u.category === 'ofs_note')) {
    useOfProceeds.push({
      id: `${params.issueId}-uop-ofs-note`,
      issueId: params.issueId,
      category: 'ofs_note',
      label: 'Offer for Sale Component (Selling Shareholders)',
      amountCr: null,
      shareOfFreshIssuePct: null,
      pageRef: 'PDF p. 1',
      sourceNote: `₹${(finalOfsCr ?? 0).toLocaleString('en-IN')} Cr OFS proceeds go to selling shareholders — not to the company balance sheet.`,
    });
  }

  // Risk Factors (handles both single-line and multi-line wrapped headings!)
  const riskFactors: IpoRiskFactor[] = [];
  let rfPrinted = findTocPage(tocEntries, [/^risk\s+factors$/i, /\brisk\s+factors$/i, /section\s+ii.*risk\s+factors/i]);
  if (!rfPrinted) {
    // Fallback: locate actual Risk Factors chapter heading directly in early pages
    for (let p = 18; p <= Math.min(numPages, 55); p += 1) {
      const pg = await getPage(p);
      if (/internal\s+risk\s+factors/i.test(pg.text) || /section\s+(?:ii|iii)\s*[:–-]?\s*risk\s+factors/i.test(pg.text)) {
        rfPrinted = Math.max(1, p - pdfOffset);
        break;
      }
    }
  }
  if (rfPrinted) {
    const [r1, r2] = resolvePdfRange(rfPrinted, 15, Math.min(numPages, 25));
    const seenTitles = new Set<string>();
    // First pass: numbered risk factors (1. / 2. / 3. ...), handling bold wrapped headings across 1–4 lines
    for (let p = r1; p <= r2 && riskFactors.length < 8; p += 1) {
      const pg = await getPage(p);
      for (let i = 0; i < pg.lines.length && riskFactors.length < 8; i += 1) {
        const line = pg.lines[i].trim();
        const m = /^(\d{1,2})\s*[.)]\s*([A-Z].{14,})$/.exec(line) ??
          (/^(\d{1,2})\.$/.test(line) && i + 1 < pg.lines.length
            ? [line, line.replace('.', ''), pg.lines[i + 1].trim()]
            : null);
        if (!m) continue;
        const riskNum = Number(m[1]);
        if (riskNum <= 0 || riskNum > 40 || /^(?:internal|external|risks?\s+related|an\s+investment|table\s+of)/i.test(m[2])) continue;
        let titleBuf = m[2].trim();
        let j = /^(\d{1,2})\.$/.test(line) ? i + 1 : i;
        while (!/[.?]$/.test(titleBuf) && j + 1 < pg.lines.length && j - i < 4) {
          const nxt = pg.lines[j + 1].trim();
          if (/^\d{1,2}\s*[.)]\s*/.test(nxt) || /^(?:page\s+\d+|particulars|for\s+further|table\s+of)/i.test(nxt)) break;
          titleBuf += ` ${nxt}`;
          j += 1;
        }
        const firstSentenceEnd = titleBuf.indexOf('. ');
        const title = cleanText(firstSentenceEnd > 24 ? titleBuf.slice(0, firstSentenceEnd) : titleBuf).replace(/\.$/, '').slice(0, 220);
        if (title.split(' ').length < 5 || title.length < 28 || seenTitles.has(title.toLowerCase())) continue;
        if (/may\s+not\s+be\s+material\s+individually|qualitatively\s+instead\s+of\s+quantitatively|not\s+be\s+a\s+substitute|see\s+[“"]risk\s+factors/i.test(title)) continue;
        if (/^on\s+page\s+\d+/i.test(title)) continue;
        seenTitles.add(title.toLowerCase());

        const bodyContext = cleanText(pg.lines.slice(j + 1, j + 5).join(' '));
        const category = classifyRiskCategory(title);
        riskFactors.push({
          id: `${params.issueId}-rf-${riskFactors.length}`,
          issueId: params.issueId,
          category,
          title,
          plainEnglishExplanation:
            bodyContext.length >= 45
              ? sanitizeSentence(bodyContext, 280)
              : 'Issuer-disclosed risk heading from the official SEBI offer document. Read the full quantified disclosure on the cited page.',
          whyItMatters: `Categorised under ${category}. Verify quantified exposure, revenue/cost impact, and mitigation disclosures on PDF p. ${p}.`,
          pageAndSection: `Risk Factors · PDF p. ${p}`,
          documentVersion: docVersion,
          sourceUrl: pdfUrl,
        });
      }
    }
    // Second pass: if a PDF wraps risk headings without leading digits (e.g. "We rely heavily on..."), extract key risk statements
    if (riskFactors.length < 3) {
      for (let p = r1; p <= Math.min(numPages, r1 + 6) && riskFactors.length < 6; p += 1) {
        const pg = await getPage(p);
        for (let i = 0; i < pg.lines.length && riskFactors.length < 6; i += 1) {
          const line = pg.lines[i].trim();
          if (!/^(?:Our\s+(?:business|company|operations|revenues?|financial|ability)|We\s+(?:are|rely|depend|have\s+incurred|may\s+be|face|cannot)|Any\s+(?:failure|disruption|reduction|delay|adverse|non-)|Failures?\s+to|Changes?\s+in|If\s+we\s+(?:fail|are\s+unable))/.test(line)) continue;
          if (line.length < 40 || line.length > 220 || /see\s+[“"]|page\s+\d+\s+of/i.test(line)) continue;
          const title = cleanText(line).replace(/\.$/, '');
          if (seenTitles.has(title.toLowerCase())) continue;
          seenTitles.add(title.toLowerCase());
          const bodyContext = cleanText(pg.lines.slice(i + 1, i + 4).join(' '));
          const category = classifyRiskCategory(title);
          riskFactors.push({
            id: `${params.issueId}-rf-${riskFactors.length}`,
            issueId: params.issueId,
            category,
            title,
            plainEnglishExplanation:
              bodyContext.length >= 45
                ? sanitizeSentence(bodyContext, 260)
                : 'Extracted from the Risk Factors chapter of the official SEBI offer document.',
            whyItMatters: `Categorised under ${category}. Read the full disclosure on PDF p. ${p}.`,
            pageAndSection: `Risk Factors · PDF p. ${p}`,
            documentVersion: docVersion,
            sourceUrl: pdfUrl,
          });
        }
      }
    }
  }

  // Promoters
  const promoters: IpoPromoterEntry[] = extractPromoterNames(coverText).map((name, idx) => ({
    id: `${params.issueId}-pr-${idx}`,
    issueId: params.issueId,
    name,
    role: 'Promoter (Cover Page Disclosure)',
    preIssueHoldingPct: null,
    postIssueHoldingPct: null,
    isSellingShareholder: (finalOfsCr ?? 0) > 0 && /selling\s+shareholder/i.test(coverText),
    lockInNote: 'Verify statutory promoter lock-in details in Capital Structure section.',
    sourceNote: `Extracted from ${docType} cover page (PDF p. 1).`,
  }));

  // Other Disclosures
  const otherDisclosures: IpoOtherDisclosure[] = [];
  const checkOtherSection = async (
    category: IpoOtherDisclosure['category'],
    title: string,
    tocPatterns: RegExp[]
  ) => {
    const printed = findTocPage(tocEntries, tocPatterns);
    if (!printed) return;
    const [pStart, pEnd] = resolvePdfRange(printed, 2, Math.min(numPages, 120));
    const pg = await getPage(pStart);
    const snippet = sanitizeSentence(pg.lines.slice(0, 12).join(' '), 300);
    if (snippet.length < 40) return;
    const amt = parseMonetaryCrFromText(pg.text.slice(0, 2200));
    otherDisclosures.push({
      id: `${params.issueId}-od-${otherDisclosures.length}`,
      issueId: params.issueId,
      category,
      title,
      summary: snippet,
      amountCr: amt.valueCr,
      pageRef: `PDF pp. ${pStart}–${pEnd}`,
      documentVersion: docVersion,
      sourceUrl: pdfUrl,
    });
  };

  await checkOtherSection('contingent_liabilities', 'Contingent Liabilities Summary', [/contingent\s+liabilities/i]);
  await checkOtherSection('related_party', 'Related-Party Transactions Summary', [/related\s+party\s+transactions/i]);
  await checkOtherSection('indebtedness', 'Financial Indebtedness Summary', [/^financial\s+indebtedness$/i]);
  await checkOtherSection('litigation', 'Outstanding Litigation & Material Developments', [/outstanding\s+litigation/i]);
  await checkOtherSection('dividend_history', 'Dividend Policy', [/^dividend\s+policy$/i]);
  await checkOtherSection('capital_structure', 'Capital Structure & Lock-In Disclosures', [/^capital\s+structure$/i]);
  await checkOtherSection('material_contracts', 'Material Contracts & Inspection Documents', [/material\s+contracts/i]);

  // Deterministic Valuation Metrics
  const annualPeriods = financialPeriods.filter((p) => !p.isInterim);
  const latestFin = annualPeriods[0] ?? financialPeriods[0] ?? null;
  const latestEps = latestFin ? (latestFin.epsDiluted ?? latestFin.epsBasic) : null;
  const postSharesCr = params.existingPostIssueSharesCr ?? null;
  const mcapCr = computePostIssueMarketCapCr(finalIssuePrice, postSharesCr);
  const navPerShare =
    latestFin?.totalEquity !== null && latestFin?.totalEquity !== undefined && postSharesCr && postSharesCr > 0
      ? round2(latestFin.totalEquity / postSharesCr)
      : null;
  const peRes = computePeRatio(finalIssuePrice, latestEps);
  const pbRes = computePbRatio(finalIssuePrice, navPerShare);
  const evRes = computeEnterpriseValueCr(mcapCr, latestFin?.totalBorrowings ?? null, latestFin?.cashAndEquivalents ?? null);
  const evEbitdaRes = computeEvEbitda(evRes.value, latestFin?.ebitda ?? null);
  const roeRes = computeRoePct(latestFin?.pat ?? null, latestFin?.totalEquity ?? null);
  const roceRes = computeRocePct(latestFin?.ebit ?? null, latestFin?.capitalEmployed ?? null);
  const dteRes = computeDebtToEquity(latestFin?.totalBorrowings ?? null, latestFin?.totalEquity ?? null);

  const valuationMetrics: IpoValuationMetric[] = [
    {
      id: `${params.issueId}-val-mcap`,
      issueId: params.issueId,
      metricKey: 'post_issue_market_cap',
      label: 'Implied Post-Issue Market Cap',
      value: mcapCr,
      unit: 'INR Cr',
      formula: 'Issue Price × Post-Issue Equity Shares (Cr)',
      inputsJson: JSON.stringify({ issuePrice: finalIssuePrice, postIssueSharesCr: postSharesCr }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: mcapCr !== null ? 'computed' : 'unavailable',
      note: mcapCr !== null ? 'Computed deterministically from issue price and post-issue share count.' : 'Requires both final issue price and post-issue share count.',
    },
    {
      id: `${params.issueId}-val-pe`,
      issueId: params.issueId,
      metricKey: 'pe_ratio',
      label: 'P/E Ratio',
      value: peRes.value,
      unit: 'x',
      formula: 'Issue Price / Diluted (or Basic) EPS',
      inputsJson: JSON.stringify({ issuePrice: finalIssuePrice, eps: latestEps }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: peRes.value !== null ? 'computed' : latestEps !== null && latestEps <= 0 ? 'not_meaningful' : 'unavailable',
      note: peRes.note,
    },
    {
      id: `${params.issueId}-val-pb`,
      issueId: params.issueId,
      metricKey: 'pb_ratio',
      label: 'P/B Ratio',
      value: pbRes.value,
      unit: 'x',
      formula: 'Issue Price / (Total Equity / Post-Issue Shares)',
      inputsJson: JSON.stringify({ issuePrice: finalIssuePrice, navPerShare }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: pbRes.value !== null ? 'computed' : navPerShare !== null && navPerShare <= 0 ? 'not_meaningful' : 'unavailable',
      note: pbRes.note,
    },
    {
      id: `${params.issueId}-val-ev-ebitda`,
      issueId: params.issueId,
      metricKey: 'ev_ebitda',
      label: 'EV / EBITDA',
      value: evEbitdaRes.value,
      unit: 'x',
      formula: '(Market Cap + Borrowings - Cash) / EBITDA',
      inputsJson: JSON.stringify({ evCr: evRes.value, ebitdaCr: latestFin?.ebitda ?? null }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: evEbitdaRes.value !== null ? 'computed' : latestFin?.ebitda !== null && latestFin?.ebitda !== undefined && latestFin.ebitda <= 0 ? 'not_meaningful' : 'unavailable',
      note: evEbitdaRes.note,
    },
    {
      id: `${params.issueId}-val-roe`,
      issueId: params.issueId,
      metricKey: 'roe_pct',
      label: 'Return on Equity (ROE / RoNW)',
      value: roeRes.value,
      unit: '%',
      formula: '(PAT / Closing Total Equity) × 100',
      inputsJson: JSON.stringify({ patCr: latestFin?.pat ?? null, totalEquityCr: latestFin?.totalEquity ?? null }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: roeRes.value !== null ? 'computed' : 'unavailable',
      note: roeRes.note,
    },
    {
      id: `${params.issueId}-val-roce`,
      issueId: params.issueId,
      metricKey: 'roce_pct',
      label: 'Return on Capital Employed (ROCE)',
      value: roceRes.value,
      unit: '%',
      formula: '(EBIT / (Total Equity + Total Borrowings)) × 100',
      inputsJson: JSON.stringify({ ebitCr: latestFin?.ebit ?? null, capitalEmployedCr: latestFin?.capitalEmployed ?? null }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: roceRes.value !== null ? 'computed' : 'unavailable',
      note: roceRes.note,
    },
    {
      id: `${params.issueId}-val-dte`,
      issueId: params.issueId,
      metricKey: 'debt_to_equity',
      label: 'Debt-to-Equity',
      value: dteRes.value,
      unit: 'x',
      formula: 'Total Borrowings / Total Equity',
      inputsJson: JSON.stringify({ borrowingsCr: latestFin?.totalBorrowings ?? null, equityCr: latestFin?.totalEquity ?? null }),
      periodLabel: latestFin?.periodLabel ?? null,
      pageRefs: latestFin?.sourcePageRef ?? null,
      status: dteRes.value !== null ? 'computed' : 'unavailable',
      note: dteRes.note,
    },
  ];

  // Provenance Ledger
  const provenanceRecords: IpoDataProvenanceRecord[] = [
    {
      id: `${params.issueId}-prov-cover`,
      issueId: params.issueId,
      entityType: 'issue',
      fieldOrSection: 'Cover & Offer Structure (CIN, Issue Size, Promoters)',
      sourceName: `SEBI ${docType}`,
      sourceUrl: pdfUrl,
      documentVersion: docVersion,
      pageRef: 'PDF pp. 1–4',
      reportingPeriod: null,
      originalUnit: offerSizes.note,
      normalizedUnit: 'INR Cr',
      verificationStatus: 'verified',
      retrievedAt,
    },
  ];
  if (financialPeriods.length > 0) {
    provenanceRecords.push({
      id: `${params.issueId}-prov-fin`,
      issueId: params.issueId,
      entityType: 'financials',
      fieldOrSection: `Restated Summary Financial Statements (${financialPeriods.length} period(s))`,
      sourceName: `SEBI ${docType}`,
      sourceUrl: pdfUrl,
      documentVersion: docVersion,
      pageRef: financialPeriods[0].sourcePageRef ?? null,
      reportingPeriod: financialPeriods.map((p) => p.periodLabel).join(', '),
      originalUnit: financialPeriods[0].originalUnit ?? null,
      normalizedUnit: 'INR Cr',
      verificationStatus: 'verified',
      retrievedAt,
    });
  }
  if (riskFactors.length > 0) {
    provenanceRecords.push({
      id: `${params.issueId}-prov-rf`,
      issueId: params.issueId,
      entityType: 'risks',
      fieldOrSection: `Risk Factors (${riskFactors.length} excerpts)`,
      sourceName: `SEBI ${docType}`,
      sourceUrl: pdfUrl,
      documentVersion: docVersion,
      pageRef: riskFactors[0].pageAndSection,
      reportingPeriod: null,
      originalUnit: null,
      normalizedUnit: null,
      verificationStatus: 'verified',
      retrievedAt,
    });
  }

  // Strict Completeness State
  const businessModelPopulated = Boolean(whatItDoes && whatItDoes.length >= 40);
  const verifiedFinCount = financialPeriods.filter(
    (p) => (p.revenueFromOperations !== null || p.totalIncome !== null) && p.pat !== null
  ).length;

  let completeness: IpoResearchCompleteness;
  let completenessReason: string;
  let extractionStatus: IpoResearchProfile['extractionStatus'];

  if (
    businessModelPopulated &&
    verifiedFinCount >= 1 &&
    riskFactors.length >= 3 &&
    (useOfProceeds.length >= 1 || finalFreshCr === 0)
  ) {
    completeness = 'research_complete';
    completenessReason = `Complete official ${docType} extraction: business overview, ${financialPeriods.length} financial period(s) (${verifiedFinCount} verified with revenue & PAT), ${riskFactors.length} risk factors, and use of proceeds/OFS with PDF page references.`;
    extractionStatus = 'extracted';
  } else if (verifiedFinCount >= 1) {
    completeness = 'financials_verified';
    completenessReason = `Extracted ${financialPeriods.length} financial period(s) (${verifiedFinCount} verified with revenue & PAT) from official ${docType}; some secondary narrative sections remain incomplete.`;
    extractionStatus = 'partial';
  } else if (businessModelPopulated || riskFactors.length > 0 || finalTotalCr !== null || cin !== null) {
    completeness = 'partially_enriched';
    completenessReason = `Extracted cover/corporate/business/risk disclosures from ${docType} (${numPages} pp.), but restated financial summary tables need manual verification.`;
    extractionStatus = 'partial';
  } else {
    completeness = 'manual_review_required';
    completenessReason = `Downloaded ${docType} (${numPages} pp.), but structured disclosures could not be parsed cleanly. Flagged for manual review.`;
    extractionStatus = 'manual_review_required';
  }

  await disposePdfDoc(doc);

  const researchProfile: IpoResearchProfile = {
    issueId: params.issueId,
    completeness,
    completenessReason,
    cin,
    isin,
    exchangeIdentifier: exchanges.join(', ') || null,
    primaryDocType: docType,
    primaryDocVersion: docVersion,
    sebiHtmlUrl: params.sebiHtmlUrl,
    pdfUrlResolved: pdfUrl,
    pdfPageCount: numPages,
    pdfBytes: dl.bytes,
    pdfSha256: dl.sha256,
    scannedOrUnreadable: false,
    extractionStatus,
    extractionNotes: notes,
    conflictNotes: conflicts,
    verifiedFinancialPeriodsCount: verifiedFinCount,
    riskFactorsCount: riskFactors.length,
    objectsCount: useOfProceeds.length,
    promotersCount: promoters.length,
    otherDisclosuresCount: otherDisclosures.length,
    businessModelPopulated,
    lastExtractedAt: retrievedAt,
    updatedAt: retrievedAt,
  };

  return {
    issueId: params.issueId,
    slug: params.slug,
    sebiHtmlUrl: params.sebiHtmlUrl,
    pdfUrl,
    pdfPageCount: numPages,
    pdfBytes: dl.bytes,
    pdfSha256: dl.sha256,
    scannedOrUnreadable: false,
    docType,
    docVersion,
    extractionStatus,
    completeness,
    completenessReason,
    extractionNotes: notes,
    conflictNotes: conflicts,
    issuerPatch: {
      cin,
      isin,
      sector: sectorInfo.sector,
      industry: sectorInfo.industry,
      headquarters: headquarters ?? undefined,
      foundedYear: foundedYear ?? undefined,
      websiteUrl: websiteUrl ?? undefined,
      shortSummary: whatItDoes ?? undefined,
      businessModel: {
        whatItDoes,
        revenueModel,
        customerGroups: null,
        geography: /\bexport|global|international|overseas\b/i.test(bizTextAll) ? 'India & International Exports' : 'India',
        keySegments: businessSegments.map((s) => s.segmentName),
        operationalScale: null,
        subsidiaries: null,
        distributionModel: null,
        industryPosition: null,
        issuerClaimDisclosure: `Extracted deterministically from official SEBI ${docType} (${numPages} pages). Issuer statements reflect regulatory filing disclosures.`,
      },
    },
    issuePatch: {
      cin,
      isin,
      issueType,
      marketSegment: isSme ? 'sme' : params.marketSegment,
      faceValue: faceValue ?? undefined,
      lotSize: lotSize ?? undefined,
      priceBandLow: priceBandLow ?? undefined,
      priceBandHigh: priceBandHigh ?? undefined,
      issuePrice: finalIssuePrice ?? undefined,
      totalIssueSizeCr: finalTotalCr ?? undefined,
      freshIssueCr: finalFreshCr ?? undefined,
      ofsCr: finalOfsCr ?? undefined,
      exchanges: exchanges.length > 0 ? exchanges : undefined,
      leadManagers: leadManagers.length > 0 ? leadManagers : undefined,
      registrarName: registrar.name ?? undefined,
      registrarUrl: registrar.url ?? undefined,
      completeness,
      issueSizeNote: offerSizes.note,
      dataStatus: verifiedFinCount >= 1 ? 'verified' : 'awaiting_verification',
    },
    documentPatch: {
      pdfUrl,
      pageCount: numPages,
      fileSizeBytes: dl.bytes,
      sha256: dl.sha256,
      extractionStatus: extractionStatus === 'extracted' ? 'extracted' : extractionStatus === 'partial' ? 'extracted' : 'failed',
      isPrimaryAuthoritative: params.stage === 'prospectus',
    },
    businessSegments,
    financialPeriods,
    financialMetrics,
    valuationMetrics,
    useOfProceeds,
    riskFactors,
    promoters,
    otherDisclosures,
    provenanceRecords,
    researchProfile,
  };
}
