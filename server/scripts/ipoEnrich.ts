/**
 * Resumable, idempotent, ₹0-budget SEBI PDF extraction & enrichment CLI.
 *
 * Usage:
 *   npx tsx server/scripts/ipoEnrich.ts --priority=seeded
 *   npx tsx server/scripts/ipoEnrich.ts --priority=recent --limit=8
 *   npx tsx server/scripts/ipoEnrich.ts --priority=historical --limit=10
 *   npx tsx server/scripts/ipoEnrich.ts --priority=rhp --limit=4
 *   npx tsx server/scripts/ipoEnrich.ts --priority=sme --limit=6
 *   npx tsx server/scripts/ipoEnrich.ts --slugs=carlsberg-india-limited-2026 --force
 *
 * Persists every completed profile incrementally into:
 *   1. SQLite (`ipo_research_profiles`, `ipo_financial_periods`, `ipo_risk_factors`, etc.)
 *   2. Snapshot file `server/data/sebiEnrichedProfiles.json` so container restarts restore all enriched data.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ipoStore } from '../services/ipoStore.ts';
import { extractIpoFromSebiFiling, type ExtractedIpoEnrichment } from '../services/ipoPdfExtractor.ts';
import type { IpoIssue, IpoMarketSegment } from '../../src/types/ipo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOT_PATH = path.resolve(__dirname, '../data/sebiEnrichedProfiles.json');
const BACKUP_SNAPSHOT_PATH = path.resolve(__dirname, '../data/sebiEnrichedProfiles.backup.json');

interface EnrichTarget {
  issueId: string;
  slug: string;
  displayName: string;
  sebiHtmlUrl: string;
  stage: 'prospectus' | 'rhp' | 'drhp';
  marketSegment: IpoMarketSegment;
  existingIssuePrice: number | null;
  existingTotalIssueSizeCr: number | null;
  existingFreshIssueCr: number | null;
  existingOfsCr: number | null;
  existingPostIssueSharesCr: number | null;
  year: number | null;
  priorityGroup: 'seeded' | 'recent' | 'historical' | 'rhp' | 'sme';
}

const SEEDED_VERIFIED_SEBI_URLS: Record<string, string> = {
  'bajaj-housing-finance-2024':
    'https://www.sebi.gov.in/filings/public-issues/oct-2024/prospectus-bajaj-housing-finance-limited_87552.html',
  'hyundai-motor-india-2024':
    'https://www.sebi.gov.in/filings/public-issues/oct-2024/hyundai-motor-india-limited-prospectus_87741.html',
  'one97-communications-paytm-2021':
    'https://www.sebi.gov.in/filings/public-issues/nov-2021/one97-communications-limited-prospectus_53936.html',
};

function parseArgs(argv: string[]) {
  const opts = {
    priority: 'all' as 'seeded' | 'recent' | 'historical' | 'rhp' | 'sme' | 'all',
    limit: 25,
    slugs: [] as string[],
    force: false,
    retryPartial: false,
    delayMs: 1200,
    timeoutMs: 55_000,
  };
  for (const arg of argv) {
    if (arg.startsWith('--priority=')) {
      const p = arg.slice('--priority='.length).trim();
      if (['seeded', 'recent', 'historical', 'rhp', 'sme', 'all'].includes(p)) {
        opts.priority = p as typeof opts.priority;
      }
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) opts.limit = Math.floor(n);
    } else if (arg.startsWith('--slugs=')) {
      opts.slugs = arg
        .slice('--slugs='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--retry-partial') {
      opts.retryPartial = true;
    } else if (arg.startsWith('--delay=')) {
      const n = Number(arg.slice('--delay='.length));
      if (Number.isFinite(n) && n >= 0) opts.delayMs = Math.floor(n);
    }
  }
  return opts;
}

function loadExistingSnapshot(): Map<string, ExtractedIpoEnrichment> {
  const map = new Map<string, ExtractedIpoEnrichment>();
  if (!fs.existsSync(SNAPSHOT_PATH)) return map;
  try {
    const parsed = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8')) as {
      profiles?: ExtractedIpoEnrichment[];
    };
    if (Array.isArray(parsed.profiles)) {
      for (const p of parsed.profiles) {
        if (p && p.issueId) map.set(p.issueId, p);
      }
    }
  } catch {
    // start fresh map if corrupt
  }
  return map;
}

function saveSnapshot(map: Map<string, ExtractedIpoEnrichment>) {
  const dir = path.dirname(SNAPSHOT_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const profiles = Array.from(map.values()).sort((a, b) => a.slug.localeCompare(b.slug));
  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'SEBI Official Public Issues PDFs (pure-JS pdfjs-dist extraction, ₹0 budget)',
    totalProfiles: profiles.length,
    profiles,
  };
  const serialized = JSON.stringify(payload, null, 2);
  if (fs.existsSync(SNAPSHOT_PATH)) {
    try {
      const existingRaw = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8')) as { totalProfiles?: number };
      const existingCount = Number(existingRaw.totalProfiles ?? 0);
      if (existingCount > 0 && profiles.length >= existingCount) {
        fs.copyFileSync(SNAPSHOT_PATH, BACKUP_SNAPSHOT_PATH);
      }
    } catch {
      // ignore unreadable prior snapshot when taking backup
    }
  }
  const tmpPath = `${SNAPSHOT_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  fs.renameSync(tmpPath, SNAPSHOT_PATH);
}

function inferStageFromIssue(issue: IpoIssue): 'prospectus' | 'rhp' | 'drhp' {
  if (issue.status === 'listed' || issue.status === 'closed' || issue.status === 'allotted' || issue.status === 'allotment_pending') {
    return 'prospectus';
  }
  if (issue.status === 'rhp_filed' || issue.status === 'upcoming' || issue.status === 'open' || issue.status === 'dates_awaited' || issue.status === 'announced') {
    return 'rhp';
  }
  return 'drhp';
}

function selectTargets(opts: ReturnType<typeof parseArgs>, existingMap: Map<string, ExtractedIpoEnrichment>): EnrichTarget[] {
  const all = ipoStore.listAllIssuesWithMeta();
  const bySlug = new Map(all.map((r) => [r.issue.slug, r]));
  const targets: EnrichTarget[] = [];
  const seen = new Set<string>();

  const toTarget = (
    row: (typeof all)[number],
    group: EnrichTarget['priorityGroup']
  ): EnrichTarget | null => {
    const issue = row.issue;
    if (seen.has(issue.id)) return null;
    if (!opts.force && existingMap.has(issue.id)) {
      const prev = existingMap.get(issue.id)!;
      if (!opts.retryPartial) {
        return null;
      }
      if (prev.completeness === 'research_complete' || prev.completeness === 'financials_verified') {
        return null;
      }
    }
    const bundle = ipoStore.getIssueBundleBySlug(issue.slug);
    if (!bundle) return null;
    const overrideUrl = SEEDED_VERIFIED_SEBI_URLS[issue.slug];
    const primaryFiling =
      bundle.filings.find((f) => f.stage === 'prospectus') ??
      bundle.filings.find((f) => f.stage === 'rhp') ??
      bundle.filings[0];
    const sebiHtmlUrl = overrideUrl ?? primaryFiling?.sebiHtmlUrl ?? null;
    if (!sebiHtmlUrl || !sebiHtmlUrl.includes('sebi.gov.in/filings/public-issues/') || sebiHtmlUrl.endsWith('public-issues.html')) {
      return null;
    }
    const stage: 'prospectus' | 'rhp' | 'drhp' = overrideUrl
      ? 'prospectus'
      : primaryFiling?.stage === 'prospectus'
        ? 'prospectus'
        : primaryFiling?.stage === 'rhp'
          ? 'rhp'
          : inferStageFromIssue(issue);
    const yr = issue.listingDate ? Number(issue.listingDate.slice(0, 4)) : issue.fiscalYearLabel ? Number(issue.fiscalYearLabel) : null;
    seen.add(issue.id);
    return {
      issueId: issue.id,
      slug: issue.slug,
      displayName: issue.displayName,
      sebiHtmlUrl,
      stage,
      marketSegment: issue.marketSegment,
      existingIssuePrice: issue.issuePrice,
      existingTotalIssueSizeCr: issue.totalIssueSizeCr,
      existingFreshIssueCr: issue.freshIssueCr,
      existingOfsCr: issue.ofsCr,
      existingPostIssueSharesCr: issue.postIssueSharesCr,
      year: yr && Number.isFinite(yr) ? yr : null,
      priorityGroup: group,
    };
  };

  if (opts.slugs.length > 0) {
    for (const s of opts.slugs) {
      const row = bySlug.get(s);
      if (row) {
        const t = toTarget(row, 'recent');
        if (t) targets.push(t);
      }
    }
    return targets.slice(0, opts.limit);
  }

  // 1. Seeded deep case studies
  if (opts.priority === 'seeded' || opts.priority === 'all') {
    for (const slug of Object.keys(SEEDED_VERIFIED_SEBI_URLS)) {
      const row = bySlug.get(slug);
      if (row) {
        const t = toTarget(row, 'seeded');
        if (t) targets.push(t);
      }
    }
  }

  // 2. Recent Mainboard Prospectuses (2024-2026, skipping the duplicate archive BHFL row)
  if (opts.priority === 'recent' || opts.priority === 'all') {
    const recentRows = all
      .filter((r) =>
        r.issue.id.startsWith('sebi-') &&
        r.issue.marketSegment === 'mainboard' &&
        r.issue.status === 'listed' &&
        !/bajaj\s+housing\s+finance/i.test(r.issue.displayName) &&
        (Number(r.issue.fiscalYearLabel) >= 2024 || (r.issue.listingDate ?? '').slice(0, 4) >= '2024')
      )
      .sort((a, b) => (b.issue.listingDate ?? '').localeCompare(a.issue.listingDate ?? ''));

    // Pick diverse names across 2026, 2025, 2024
    const byYr = new Map<string, (typeof all)[number][]>();
    for (const r of recentRows) {
      const y = (r.issue.listingDate ?? r.issue.fiscalYearLabel ?? '').slice(0, 4);
      if (!byYr.has(y)) byYr.set(y, []);
      byYr.get(y)!.push(r);
    }
    for (const y of ['2026', '2025', '2024']) {
      const bucket = byYr.get(y) ?? [];
      for (const r of bucket.slice(0, opts.priority === 'recent' ? opts.limit : 3)) {
        const t = toTarget(r, 'recent');
        if (t) targets.push(t);
      }
    }
  }

  // 3. Historical Mainboard Prospectuses (spread across 2015–2023)
  if (opts.priority === 'historical' || opts.priority === 'all') {
    const histYears = ['2023', '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015'];
    for (const y of histYears) {
      const bucket = all.filter(
        (r) =>
          r.issue.id.startsWith('sebi-') &&
          r.issue.marketSegment === 'mainboard' &&
          r.issue.status === 'listed' &&
          ((r.issue.listingDate ?? '').startsWith(y) || r.issue.fiscalYearLabel === y)
      );
      const pickMax =
        opts.priority === 'historical' ? Math.max(2, Math.ceil(opts.limit / 6)) : 1;
      let picked = 0;
      for (const r of bucket) {
        if (picked >= pickMax) break;
        const t = toTarget(r, 'historical');
        if (t) {
          targets.push(t);
          picked += 1;
        }
      }
    }
  }

  // 4. Recent RHP filings (pipeline awaiting confirmed dates)
  if (opts.priority === 'rhp' || opts.priority === 'all') {
    const rhpRows = all
      .filter((r) => r.issue.id.startsWith('sebi-') && r.issue.status === 'rhp_filed')
      .sort((a, b) => (b.issue.provenance.publicationDate ?? '').localeCompare(a.issue.provenance.publicationDate ?? ''));
    for (const r of rhpRows.slice(0, opts.priority === 'rhp' ? opts.limit : 3)) {
      const t = toTarget(r, 'rhp');
      if (t) targets.push(t);
    }
  }

  // 5. SME IPOs
  if (opts.priority === 'sme' || opts.priority === 'all') {
    const smeRows = all
      .filter((r) => r.issue.id.startsWith('sebi-') && r.issue.marketSegment === 'sme' && r.issue.status === 'listed')
      .sort((a, b) => (b.issue.listingDate ?? '').localeCompare(a.issue.listingDate ?? ''));
    for (const r of smeRows.slice(0, opts.priority === 'sme' ? opts.limit : 4)) {
      const t = toTarget(r, 'sme');
      if (t) targets.push(t);
    }
  }

  return targets.slice(0, opts.limit);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const snapshotMap = loadExistingSnapshot();
  const targets = selectTargets(opts, snapshotMap);

  console.log(`[ipoEnrich] priority=${opts.priority} limit=${opts.limit} force=${opts.force} selected=${targets.length} existingSnapshot=${snapshotMap.size}`);

  let completed = 0;
  let partial = 0;
  let manualReview = 0;
  let unavailable = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i];
    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    process.stdout.write(`[${i + 1}/${targets.length}] (${t.priorityGroup}) ${t.displayName} [${t.slug}] ... `);

    try {
      const res = await extractIpoFromSebiFiling({
        issueId: t.issueId,
        slug: t.slug,
        displayName: t.displayName,
        sebiHtmlUrl: t.sebiHtmlUrl,
        stage: t.stage,
        marketSegment: t.marketSegment,
        existingIssuePrice: t.existingIssuePrice,
        existingTotalIssueSizeCr: t.existingTotalIssueSizeCr,
        existingFreshIssueCr: t.existingFreshIssueCr,
        existingOfsCr: t.existingOfsCr,
        existingPostIssueSharesCr: t.existingPostIssueSharesCr,
        timeoutMs: opts.timeoutMs,
      });

      const finishedAt = new Date().toISOString();
      ipoStore.saveEnrichmentResult(res);
      snapshotMap.set(res.issueId, res);
      saveSnapshot(snapshotMap);

      const jobStatus =
        res.completeness === 'research_complete'
          ? 'completed'
          : res.completeness === 'financials_verified' || res.completeness === 'partially_enriched'
            ? 'partial'
            : res.completeness === 'manual_review_required'
              ? 'manual_review_required'
              : 'failed';

      ipoStore.recordExtractionJob({
        issueId: t.issueId,
        filingId: null,
        sourceUrl: t.sebiHtmlUrl,
        pdfUrl: res.pdfUrl,
        status: jobStatus,
        attempts: 1,
        pagesParsed: res.pdfPageCount ?? 0,
        errorMessage: res.completeness === 'source_unavailable' || res.completeness === 'manual_review_required' ? res.completenessReason : null,
        startedAt,
        finishedAt,
      });

      if (res.completeness === 'research_complete') completed += 1;
      else if (res.completeness === 'financials_verified' || res.completeness === 'partially_enriched') partial += 1;
      else if (res.completeness === 'manual_review_required') manualReview += 1;
      else unavailable += 1;

      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(
        `${res.completeness} | ${res.pdfPageCount ?? 0}pp | fin=${res.financialPeriods.length} | rf=${res.riskFactors.length} | uop=${res.useOfProceeds.length} | pr=${res.promoters.length} | od=${res.otherDisclosures.length} (${secs}s)`
      );
    } catch (err) {
      const msg = (err as Error).message;
      unavailable += 1;
      ipoStore.recordExtractionJob({
        issueId: t.issueId,
        filingId: null,
        sourceUrl: t.sebiHtmlUrl,
        pdfUrl: null,
        status: 'failed',
        attempts: 1,
        pagesParsed: 0,
        errorMessage: msg,
        startedAt,
        finishedAt: new Date().toISOString(),
      });
      console.log(`ERROR: ${msg}`);
    }

    if (i + 1 < targets.length && opts.delayMs > 0) {
      await new Promise((r) => setTimeout(r, opts.delayMs));
    }
  }

  const progress = ipoStore.getEnrichmentProgress();
  console.log('\n=== BATCH SUMMARY ===');
  console.log(`Run results: complete=${completed}, partial/verified=${partial}, manual_review=${manualReview}, unavailable/err=${unavailable}`);
  console.log(`Snapshot saved: ${SNAPSHOT_PATH} (${snapshotMap.size} profiles)`);
  console.log('SQLite Progress:', JSON.stringify(progress, null, 2));
}

main().catch((err) => {
  console.error('Fatal ipoEnrich error:', err);
  process.exit(1);
});
