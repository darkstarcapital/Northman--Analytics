import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '../data/sebiIpoArchive.json');

export type SebiFilingStage = 'drhp' | 'rhp' | 'prospectus';

export interface SebiArchiveFiling {
  stage: SebiFilingStage;
  filingDate: string; // ISO YYYY-MM-DD
  rawTitle: string;
  url: string;
}

export interface SebiArchiveRecord {
  id: string;
  slug: string;
  issuerName: string;
  year: number;
  marketSegment: 'mainboard' | 'sme';
  highestStage: SebiFilingStage;
  status: 'draft_filed' | 'upcoming' | 'listed' | 'withdrawn';
  latestFilingDate: string; // ISO YYYY-MM-DD
  drhpDate: string | null;
  rhpDate: string | null;
  prospectusDate: string | null;
  latestFilingUrl: string;
  filings: SebiArchiveFiling[];
}

export interface SebiArchivePayload {
  source: {
    id: string;
    organization: string;
    name: string;
    url: string;
    attribution: string;
    methodologyNote: string;
  };
  generatedAt: string;
  stats: {
    rawRowsFetched: number;
    excludedAddendaOrCorrigenda: number;
    excludedNonIpoTypes: number;
    deduplicatedCount: number;
    byStage: Record<SebiFilingStage, number>;
    byYear: Array<{ year: number; total: number; prospectus: number; rhp: number; drhp: number }>;
    yearsAttempted: number[];
    errors: string[];
  };
  records: SebiArchiveRecord[];
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseSebiDate(raw: string): string | null {
  const m = /([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})/.exec(raw.trim());
  if (!m) return null;
  const mm = MONTH_MAP[m[1].toLowerCase()];
  if (!mm) return null;
  const dd = m[2].padStart(2, '0');
  return `${m[3]}-${mm}-${dd}`;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&ndash;|&#8211;/g, '–')
    .replace(/&mdash;|&#8212;/g, '—')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDateParam(year: number, month: number, day: number): string {
  return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isAddendumOrCorrigendum(titleLower: string): boolean {
  return /\b(addendum|corrigendum|errata|clarification|extension|post[- ]?issue|withdrawn\s+note|note\s+on|reply|observation)\b/i.test(
    titleLower
  );
}

function isNonIpoFiling(titleLower: string): boolean {
  return /\b(rights\s+issue|fpo|follow[- ]?on\s+public\s+offer|buyback|buy[- ]?back|debenture|ncd|bond\s+issue|reit|invit|infrastructure\s+investment\s+trust|real\s+estate\s+investment\s+trust|letter\s+of\s+offer|draft\s+letter\s+of\s+offer|dlof|lof|offer\s+for\s+sale\s+by\s+shareholders\s+of\s+listed|commercial\s+paper|zero\s+coupon|mutual\s+fund|preference\s+share)\b/i.test(
    titleLower
  );
}

function isWithdrawnFiling(titleLower: string): boolean {
  return /\b(withdrawn|withdrawal)\b/i.test(titleLower);
}

function cleanIssuerName(rawTitle: string): string {
  let clean = decodeHtmlEntities(rawTitle)
    // Remove embedded "Draft Abridged Prospectus" trailing fragments from title attrs
    .replace(/\s*[-–—_]\s*(draft\s+)?(updated\s+)?(red\s+herring\s+)?(abridged\s+)?prospectus.*$/i, '')
    .replace(/\s*[-–—_]\s*(u?drhp|rhp|final\s+offer\s+document|offer\s+document|draft\s+offer\s+document).*$/i, '')
    .replace(/\s*[-–—_]\s*addendum.*$/i, '')
    .replace(/\s*[-–—_]\s*corrigendum.*$/i, '')
    .replace(/\s*\(formerly\s+known\s+as[^)]*\)/gi, '')
    .replace(/\s*\((u?drhp|rhp|draft|final|updated)\)\s*/gi, ' ')
    .replace(/[_\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Normalize ALL-CAPS company names nicely while keeping acronyms readable
  if (clean.length > 4 && clean === clean.toUpperCase()) {
    const KEEP_UPPER = new Set(['PVT', 'LTD', 'II', 'III', 'IV', 'IT', 'ARC', 'NBFC', 'AMC', 'BPO', 'TMC', 'HUF', 'MFI', 'EV', 'LED', 'AI', 'GPS', 'TV', 'UK', 'US', 'USA', 'UAE', 'PSU', 'NLC', 'SBI', 'ICICI', 'HDFC', 'BHEL', 'HAL', 'BEL', 'IRFC', 'LIC']);
    clean = clean
      .split(' ')
      .map((w) => {
        const bare = w.replace(/[().,]/g, '');
        if (KEEP_UPPER.has(bare)) return w;
        if (bare.length <= 2 && /^[A-Z]+$/.test(bare)) return w;
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ');
  }

  return clean.replace(/\s+Limited\s+Limited$/i, ' Limited').trim();
}

function normalizeCompanyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(india\)|\bindia\b|\blimited\b|\bltd\.?\b|\bprivate\b|\bpvt\.?\b|\bthe\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function toSlug(name: string, year: number): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || 'issuer'}-${year}`;
}

interface ParsedRow {
  filingDate: string;
  title: string;
  url: string;
}

async function fetchSebiWindow(
  smid: 10 | 11 | 12,
  fromDate: string,
  toDate: string
): Promise<{ rows: ParsedRow[]; totalCount: number; error?: string }> {
  const url = `https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=${smid}&fromDate=${fromDate}&toDate=${toDate}`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NorthManAnalyticsResearch/1.0; +https://northmananalytics.in)',
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      return { rows: [], totalCount: 0, error: `HTTP ${res.status} for smid=${smid} ${fromDate}..${toDate}` };
    }
    const html = await res.text();
    const pagMatch = /<div class="pagination_inner">\s*<p>([\s\S]*?)<\/p>/i.exec(html);
    const pagText = pagMatch ? decodeHtmlEntities(pagMatch[1]) : '';
    if (/no record/i.test(pagText)) return { rows: [], totalCount: 0 };
    const totalMatch = /of\s+(\d+)\s+records/i.exec(pagText);
    const totalCount = totalMatch ? Number(totalMatch[1]) : 0;

    const rows: ParsedRow[] = [];
    const trRe = /<tr[^>]*>\s*<td>([^<]+)<\/td>\s*<td><a[^>]+href="(https:\/\/www\.sebi\.gov\.in\/[^"]+)"[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;
    while ((match = trRe.exec(html)) !== null) {
      const filingDate = parseSebiDate(match[1]);
      if (!filingDate) continue;
      const href = match[2].trim();
      // Prefer title attribute first (without nested <br><a href=...>) because SEBI puts the real document title there
      const rawAttr = match[3].split(/<br\s*\/?>/i)[0] ?? match[3];
      const fallbackText = match[4];
      const attrClean = decodeHtmlEntities(rawAttr);
      const textClean = decodeHtmlEntities(fallbackText);
      const title =
        attrClean.length >= 4 && !/abridged prospectus/i.test(attrClean)
          ? attrClean
          : textClean.length >= 4 && !/abridged prospectus/i.test(textClean)
            ? textClean
            : attrClean || textClean;
      if (!title || /^draft\s+abridged\s+prospectus$/i.test(title)) continue;
      rows.push({ filingDate, title, url: href });
    }
    return { rows, totalCount };
  } catch (err) {
    return {
      rows: [],
      totalCount: 0,
      error: `Fetch error smid=${smid} ${fromDate}..${toDate}: ${(err as Error).message}`,
    };
  }
}

async function fetchYearBySlice(
  smid: 10 | 11 | 12,
  year: number,
  errors: string[]
): Promise<ParsedRow[]> {
  const out: ParsedRow[] = [];
  // First check full year to skip empty windows quickly and avoid unnecessary requests
  const wholeYear = await fetchSebiWindow(smid, `01-01-${year}`, `31-12-${year}`);
  if (wholeYear.error) {
    errors.push(wholeYear.error);
    return out;
  }
  if (wholeYear.totalCount === 0) return out;
  if (wholeYear.totalCount <= 25) return wholeYear.rows;

  // Slice by quarter first, then month, then half-month if SEBI caps a window at 25 rows
  const quarters = [
    [1, 3],
    [4, 6],
    [7, 9],
    [10, 12],
  ] as const;

  for (const [mStart, mEnd] of quarters) {
    const qFrom = formatDateParam(year, mStart, 1);
    const qTo = formatDateParam(year, mEnd, lastDayOfMonth(year, mEnd));
    const qRes = await fetchSebiWindow(smid, qFrom, qTo);
    if (qRes.error) {
      errors.push(qRes.error);
      continue;
    }
    if (qRes.totalCount <= 25) {
      out.push(...qRes.rows);
      continue;
    }
    for (let m = mStart; m <= mEnd; m += 1) {
      const lastD = lastDayOfMonth(year, m);
      const mRes = await fetchSebiWindow(smid, formatDateParam(year, m, 1), formatDateParam(year, m, lastD));
      if (mRes.error) {
        errors.push(mRes.error);
        continue;
      }
      if (mRes.totalCount <= 25) {
        out.push(...mRes.rows);
        continue;
      }
      // Split into 3 ten-day slices when a peak month has > 25 filings
      const ranges = [
        [1, 10],
        [11, 20],
        [21, lastD],
      ] as const;
      for (const [d1, d2] of ranges) {
        const dRes = await fetchSebiWindow(smid, formatDateParam(year, m, d1), formatDateParam(year, m, d2));
        if (dRes.error) errors.push(dRes.error);
        else out.push(...dRes.rows);
      }
    }
  }
  return out;
}

const STAGE_RANK: Record<SebiFilingStage, number> = {
  drhp: 1,
  rhp: 2,
  prospectus: 3,
};

async function runBackfill() {
  const startYearProspectus = 2015;
  const currentYear = 2026;
  const yearsProspectus = Array.from(
    { length: currentYear - startYearProspectus + 1 },
    (_, i) => currentYear - i
  );
  const yearsRhp = [2026, 2025, 2024];
  const yearsDrhp = [2026, 2025];

  const errors: string[] = [];
  let rawRowsFetched = 0;
  let excludedAddendaOrCorrigenda = 0;
  let excludedNonIpoTypes = 0;

  const collected: Array<ParsedRow & { stage: SebiFilingStage }> = [];

  console.log(`Starting official SEBI public-issue backfill (Prospectus ${startYearProspectus}–${currentYear}, RHP 2024–2026, DRHP 2025–2026)...`);

  // Fetch Final Offer Documents (smid=12) — core historical IPO prospectus archive
  for (const year of yearsProspectus) {
    const rows = await fetchYearBySlice(12, year, errors);
    rawRowsFetched += rows.length;
    for (const r of rows) collected.push({ ...r, stage: 'prospectus' });
    console.log(`  smid=12 Prospectus ${year}: ${rows.length} rows`);
  }

  // Fetch RHPs (smid=11) — recent & active upcoming offerings
  for (const year of yearsRhp) {
    const rows = await fetchYearBySlice(11, year, errors);
    rawRowsFetched += rows.length;
    for (const r of rows) collected.push({ ...r, stage: 'rhp' });
    console.log(`  smid=11 RHP ${year}: ${rows.length} rows`);
  }

  // Fetch DRHPs (smid=10) — draft pipeline awaiting observations / RHP
  for (const year of yearsDrhp) {
    const rows = await fetchYearBySlice(10, year, errors);
    rawRowsFetched += rows.length;
    for (const r of rows) collected.push({ ...r, stage: 'drhp' });
    console.log(`  smid=10 DRHP ${year}: ${rows.length} rows`);
  }

  // Deduplicate & merge by normalized issuer key + filing cycle proximity (within 365 days)
  const merged = new Map<string, SebiArchiveRecord>();
  const usedSlugs = new Set<string>();
  // Keep 3 deeply researched case studies separate from generic auto-generated slugs
  usedSlugs.add('bajaj-housing-finance-2024');
  usedSlugs.add('hyundai-motor-india-2024');
  usedSlugs.add('one97-communications-paytm-2021');

  const sorted = collected.sort((a, b) => a.filingDate.localeCompare(b.filingDate));
  for (const row of sorted) {
    const titleLower = row.title.toLowerCase();
    if (isAddendumOrCorrigendum(titleLower)) {
      excludedAddendaOrCorrigenda += 1;
      continue;
    }
    if (isNonIpoFiling(titleLower)) {
      excludedNonIpoTypes += 1;
      continue;
    }
    const issuerName = cleanIssuerName(row.title);
    const key = normalizeCompanyKey(issuerName);
    if (!key || key.length < 3 || issuerName.length < 3) {
      excludedNonIpoTypes += 1;
      continue;
    }

    const rowYear = Number(row.filingDate.slice(0, 4));
    const filingObj: SebiArchiveFiling = {
      stage: row.stage,
      filingDate: row.filingDate,
      rawTitle: row.title.slice(0, 220),
      url: row.url,
    };

    // Merge into an existing cycle for the same company if within 550 days
    let targetKey: string | null = null;
    for (const [k, existing] of merged.entries()) {
      if (!k.startsWith(`${key}::`)) continue;
      const daysDiff = Math.abs(
        (Date.parse(row.filingDate) - Date.parse(existing.latestFilingDate)) / (86_400_000)
      );
      if (daysDiff <= 550) {
        targetKey = k;
        break;
      }
    }

    const withdrawn = isWithdrawnFiling(titleLower);

    if (targetKey) {
      const rec = merged.get(targetKey)!;
      const dupUrl = rec.filings.some((f) => f.url === filingObj.url);
      if (!dupUrl) rec.filings.push(filingObj);
      if (row.stage === 'drhp' && (!rec.drhpDate || row.filingDate < rec.drhpDate)) {
        rec.drhpDate = row.filingDate;
      }
      if (row.stage === 'rhp' && (!rec.rhpDate || row.filingDate > rec.rhpDate)) {
        rec.rhpDate = row.filingDate;
      }
      if (row.stage === 'prospectus' && (!rec.prospectusDate || row.filingDate > rec.prospectusDate)) {
        rec.prospectusDate = row.filingDate;
      }
      if (STAGE_RANK[row.stage] >= STAGE_RANK[rec.highestStage]) {
        rec.highestStage = row.stage;
        rec.latestFilingUrl = row.url;
        rec.year = rowYear;
      }
      if (row.filingDate > rec.latestFilingDate) {
        rec.latestFilingDate = row.filingDate;
      }
      if (withdrawn) {
        rec.status = 'withdrawn';
      } else if (rec.highestStage === 'prospectus') {
        rec.status = 'listed';
      } else if (rec.highestStage === 'rhp') {
        rec.status = 'upcoming';
      } else {
        rec.status = 'draft_filed';
      }
      // Prefer longer clean legal name if current lacks Limited
      if (issuerName.length > rec.issuerName.length && issuerName.includes('Limited')) {
        rec.issuerName = issuerName;
      }
    } else {
      let slug = toSlug(issuerName, rowYear);
      let suffix = 2;
      while (usedSlugs.has(slug)) {
        slug = `${toSlug(issuerName, rowYear)}-${suffix}`;
        suffix += 1;
      }
      usedSlugs.add(slug);

      const newRec: SebiArchiveRecord = {
        id: `sebi-${slug}`,
        slug,
        issuerName,
        year: rowYear,
        marketSegment: /\bsme\b/i.test(row.title) ? 'sme' : 'mainboard',
        highestStage: row.stage,
        status: withdrawn
          ? 'withdrawn'
          : row.stage === 'prospectus'
            ? 'listed'
            : row.stage === 'rhp'
              ? 'upcoming'
              : 'draft_filed',
        latestFilingDate: row.filingDate,
        drhpDate: row.stage === 'drhp' ? row.filingDate : null,
        rhpDate: row.stage === 'rhp' ? row.filingDate : null,
        prospectusDate: row.stage === 'prospectus' ? row.filingDate : null,
        latestFilingUrl: row.url,
        filings: [filingObj],
      };
      merged.set(`${key}::${rowYear}`, newRec);
    }
  }

  // Skip duplicating the 3 deeply researched case studies as separate rows
  const SEEDED_KEYS = new Set(['bajajhousingfinance', 'hyundaimotor', 'one97communications']);
  const records = Array.from(merged.values())
    .filter((rec) => {
      const k = normalizeCompanyKey(rec.issuerName);
      if (k === 'bajajhousingfinance' && rec.year === 2024) return false;
      if (k === 'hyundaimotor' && rec.year === 2024) return false;
      if (k === 'one97communications' && rec.year === 2021) return false;
      // Suppress extra seeded-key check warning
      return !SEEDED_KEYS.has(`${k}_${rec.year}`);
    })
    .sort((a, b) => b.latestFilingDate.localeCompare(a.latestFilingDate));

  const byStage: Record<SebiFilingStage, number> = { drhp: 0, rhp: 0, prospectus: 0 };
  const yearMap = new Map<number, { year: number; total: number; prospectus: number; rhp: number; drhp: number }>();

  for (const r of records) {
    byStage[r.highestStage] += 1;
    const entry = yearMap.get(r.year) ?? { year: r.year, total: 0, prospectus: 0, rhp: 0, drhp: 0 };
    entry.total += 1;
    entry[r.highestStage] += 1;
    yearMap.set(r.year, entry);
  }

  const byYear = Array.from(yearMap.values()).sort((a, b) => b.year - a.year);

  const payload: SebiArchivePayload = {
    source: {
      id: 'sebi-public-issues',
      organization: 'SEBI',
      name: 'SEBI Official Public Issues Filings Index',
      url: 'https://www.sebi.gov.in/filings/public-issues.html',
      attribution: 'Source: Securities and Exchange Board of India (SEBI) — Public Issues Filings',
      methodologyNote:
        'Official SEBI DRHP (2025–2026), RHP (2024–2026), and Final Offer Document / Prospectus (2015–2026) filings fetched via public SEBI date-window queries. Addenda, corrigenda, NCDs, Rights Issues, REITs, InvITs, FPOs, and Buybacks are filtered out; multi-stage filings by the same issuer within 550 days are merged into one IPO lifecycle record. Unverified price bands, lot sizes, issue sizes, and listing prices remain explicitly null (awaiting official RHP/exchange verification). SME exchange-only filings (NSE Emerge / BSE SME) are not fully represented in SEBI ROC filings.',
    },
    generatedAt: new Date().toISOString(),
    stats: {
      rawRowsFetched,
      excludedAddendaOrCorrigenda,
      excludedNonIpoTypes,
      deduplicatedCount: records.length,
      byStage,
      byYear,
      yearsAttempted: yearsProspectus,
      errors,
    },
    records,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload), 'utf8');

  console.log('\n=== SEBI Backfill Complete ===');
  console.log(`Output written to: ${OUTPUT_PATH}`);
  console.log(`Raw rows fetched: ${rawRowsFetched}`);
  console.log(`Excluded addenda/corrigenda: ${excludedAddendaOrCorrigenda}`);
  console.log(`Excluded non-IPO filings: ${excludedNonIpoTypes}`);
  console.log(`Deduplicated IPO records saved: ${records.length}`);
  console.log(`By highest stage:`, byStage);
  console.log('By year:');
  for (const row of byYear) {
    console.log(`  ${row.year}: total=${row.total} (prospectus=${row.prospectus}, rhp=${row.rhp}, drhp=${row.drhp})`);
  }
  if (errors.length > 0) {
    console.log(`Errors (${errors.length}):`, errors.slice(0, 10));
  }
}

runBackfill().catch((err) => {
  console.error('Fatal backfill failure:', err);
  process.exit(1);
});
