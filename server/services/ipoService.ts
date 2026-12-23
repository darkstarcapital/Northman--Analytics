import { ipoStore } from './ipoStore.ts';
import {
  fetchPublicIpoNewsAnnouncements,
  fetchSebiIpoAnnouncements,
} from './ipoSourceAdapters.ts';
import type {
  IpoBriefPayload,
  IpoDataStatus,
  IpoDetailResponse,
  IpoListSummary,
  IpoMarketSegment,
  IpoOverviewResponse,
  IpoStatus,
} from '../../src/types/ipo.ts';
import {
  computeEnterpriseValueCr,
  computeEvEbitda,
  computeFirstDayCloseReturnPct,
  computeListingGainPct,
  computePbRatio,
  computePeRatio,
  computePostIssueMarketCapCr,
  computeRevenueGrowthPct,
  computeRocePct,
  computeRoePct,
  computeSinceListingReturnPct,
  reconcileFreshAndOfs,
  reconcileUseOfProceeds,
} from '../../src/utils/ipoCalculations.ts';

const ANNOUNCEMENT_CACHE_TTL_MS = 15 * 60 * 1000;
const ERROR_COOLDOWN_MS = 3 * 60 * 1000;

let lastAnnouncementSyncMs = 0;
let lastSyncHadError = false;
let lastSebiStatus = 'not_checked';
let lastNewsStatus = 'not_checked';
let syncInFlight: Promise<void> | null = null;

async function refreshAnnouncementsIfNeeded(force = false): Promise<void> {
  const age = Date.now() - lastAnnouncementSyncMs;
  const threshold = lastSyncHadError ? ERROR_COOLDOWN_MS : ANNOUNCEMENT_CACHE_TTL_MS;
  if (!force && lastAnnouncementSyncMs > 0 && age < threshold) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const startedAt = new Date().toISOString();
    const [sebiRes, newsRes] = await Promise.all([
      fetchSebiIpoAnnouncements(),
      fetchPublicIpoNewsAnnouncements(),
    ]);
    const finishedAt = new Date().toISOString();

    lastSebiStatus = sebiRes.status;
    lastNewsStatus = newsRes.status;
    lastSyncHadError = sebiRes.status === 'error' && newsRes.status === 'error';
    lastAnnouncementSyncMs = Date.now();

    const combined = [...sebiRes.items, ...newsRes.items];
    if (combined.length > 0) {
      ipoStore.saveAnnouncements(combined);
    }

    ipoStore.updateSourceHealth('sebi-rss', {
      healthStatus: sebiRes.status === 'ok' ? 'healthy' : 'stale',
      lastSuccessfulCheck: sebiRes.status === 'ok' ? finishedAt : undefined,
      lastError: sebiRes.status === 'error' ? sebiRes.message : null,
    });
    ipoStore.updateSourceHealth('northman-news-rss', {
      healthStatus: newsRes.status === 'ok' ? 'healthy' : 'stale',
      lastSuccessfulCheck: newsRes.status === 'ok' ? finishedAt : undefined,
      lastError: newsRes.status === 'error' ? newsRes.message : null,
    });

    ipoStore.logSync({
      sourceId: 'sebi-rss',
      startedAt,
      finishedAt,
      status: sebiRes.status === 'ok' ? 'ok' : 'stale_fallback',
      itemsIngested: sebiRes.items.length,
      message: sebiRes.message,
    });
    ipoStore.logSync({
      sourceId: 'northman-news-rss',
      startedAt,
      finishedAt,
      status: newsRes.status === 'ok' ? 'ok' : 'stale_fallback',
      itemsIngested: newsRes.items.length,
      message: newsRes.message,
    });
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

function inferFilingStage(issue: IpoListSummary['issue']): 'drhp' | 'rhp' | 'prospectus' | null {
  const v = (issue.provenance?.documentVersion ?? '').toLowerCase();
  if (v.includes('prospectus')) return 'prospectus';
  if (v.includes('rhp') && !v.includes('drhp')) return 'rhp';
  if (v.includes('drhp')) return 'drhp';
  if (issue.status === 'listed') return 'prospectus';
  if (issue.status === 'rhp_filed' || issue.status === 'upcoming' || issue.status === 'open') return 'rhp';
  if (issue.status === 'draft_filed' || issue.status === 'sebi_observations_received') return 'drhp';
  return null;
}

function toListSummary(
  row: ReturnType<typeof ipoStore.listAllIssuesWithMeta>[number]
): IpoListSummary {
  const {
    issue,
    issuer,
    listingPerformance,
    financialCount,
    riskCount,
    docCount,
    filingCount,
    completeness,
    hasBusinessOverview,
    hasValuation,
    hasProceeds,
  } = row;
  const issuePrice = listingPerformance?.issuePrice ?? issue.issuePrice;
  return {
    issue,
    issuerSummary: issuer.shortSummary,
    industry: issuer.industry,
    sector: issuer.sector,
    listingGainOpenPct: computeListingGainPct(listingPerformance?.listingOpenPrice, issuePrice),
    firstDayCloseReturnPct: computeFirstDayCloseReturnPct(
      listingPerformance?.listingDayClosePrice,
      issuePrice
    ),
    listingOpenPrice: listingPerformance?.listingOpenPrice ?? null,
    listingDayClosePrice: listingPerformance?.listingDayClosePrice ?? null,
    hasFinancials: financialCount > 0,
    financialPeriodsCount: financialCount,
    riskCount,
    documentCount: docCount,
    filingCount,
    completeness,
    hasBusinessOverview,
    hasValuation,
    hasProceeds,
    filingStage: inferFilingStage(issue),
    latestFilingDate: issue.provenance?.publicationDate ?? issue.listingDate ?? null,
    latestFilingUrl: issue.provenance?.sourceUrl ?? null,
  };
}

function buildIpoDeterministicBrief(detail: Omit<IpoDetailResponse, 'brief'>): IpoBriefPayload {
  const { issuer, issue, financialPeriods, useOfProceeds, riskFactors, computed, documents } = detail;
  const observations: string[] = [];

  if (financialPeriods.length === 0) {
    observations.push(
      'Restated financial statement line items are not yet loaded for this record. Verify audited statements directly in the official SEBI offer document.'
    );
  } else {
    const latest = financialPeriods[0];
    const prior = financialPeriods[1];
    const revValue = latest.revenueFromOperations ?? latest.totalIncome;
    const revLabel = latest.revenueFromOperations !== null ? 'revenue from operations' : 'total income';
    if (revValue !== null) {
      observations.push(
        `In ${latest.periodLabel} (${latest.basis}, ${latest.auditStatus.replace('_', ' ')}), disclosed ${revLabel} was ₹${revValue.toLocaleString('en-IN')} Cr.`
      );
    }
    if (latest.pat !== null) {
      observations.push(`Disclosed Profit After Tax (PAT) for ${latest.periodLabel} was ₹${latest.pat.toLocaleString('en-IN')} Cr.`);
    }
    if (prior) {
      const growth = computeRevenueGrowthPct(
        latest.revenueFromOperations ?? latest.totalIncome,
        prior.revenueFromOperations ?? prior.totalIncome
      );
      if (growth.value !== null) {
        observations.push(
          `Year-on-year top-line change (${prior.periodLabel} → ${latest.periodLabel}) was ${growth.value > 0 ? '+' : ''}${growth.value}%.`
        );
      }
    }
  }

  const valuationSummary: string[] = [];
  if (issue.issuePrice !== null) {
    valuationSummary.push(`Final/upper issue price: ₹${issue.issuePrice.toLocaleString('en-IN')} per equity share.`);
  }
  if (computed.postIssueMarketCapCr !== null) {
    valuationSummary.push(
      `Implied post-issue market capitalization: ₹${computed.postIssueMarketCapCr.toLocaleString('en-IN')} Cr.`
    );
  }
  valuationSummary.push(
    computed.peRatio.value !== null
      ? `Calculated P/E: ${computed.peRatio.value}x (${computed.peRatio.note})`
      : `P/E unavailable: ${computed.peRatio.note}`
  );
  if (computed.pbRatio.value !== null) {
    valuationSummary.push(`Calculated P/B: ${computed.pbRatio.value}x (${computed.pbRatio.note})`);
  }

  const purposeOfIpo: string[] = [];
  if (computed.freshVsOfs.freshIssueCr !== null && computed.freshVsOfs.ofsCr !== null) {
    purposeOfIpo.push(
      `Fresh Issue: ₹${computed.freshVsOfs.freshIssueCr.toLocaleString('en-IN')} Cr (${computed.freshVsOfs.freshPct ?? 0}%) enters the company balance sheet; Offer for Sale: ₹${computed.freshVsOfs.ofsCr.toLocaleString('en-IN')} Cr (${computed.freshVsOfs.ofsPct ?? 0}%) goes to selling shareholders.`
    );
  }
  for (const item of useOfProceeds) {
    purposeOfIpo.push(
      item.amountCr !== null
        ? `${item.label}: ₹${item.amountCr.toLocaleString('en-IN')} Cr`
        : `${item.label}: ${item.sourceNote ?? 'See official offer document'}`
    );
  }

  const questionsToInvestigate: string[] = [
    'Review the exact Risk Factors chapter in the official SEBI RHP/Prospectus before making any investment decision.',
    'Compare margins, leverage, and return ratios against direct industry peers over identical financial years.',
    issue.freshIssueCr === 0
      ? 'Evaluate the selling shareholder’s rationale for a 100% Offer for Sale and post-issue promoter holding.'
      : 'Confirm net proceeds utilization milestones and issue expenses in the Objects of the Issue section.',
    'Check audited cash flow from operations relative to Profit After Tax across all disclosed years.',
  ];

  return {
    mode: 'deterministic_grounded',
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Generated deterministically from verified record fields only. This brief explains disclosed facts and mathematical calculations — it is not a Subscribe, Buy, Hold, or Avoid recommendation.',
    whatCompanyDoes: issuer.businessModel.whatItDoes ?? issuer.shortSummary,
    howItMakesMoney:
      issuer.businessModel.revenueModel ??
      'Revenue model details await verified offer-document extraction.',
    financialTrendObservations: observations,
    valuationSummary,
    purposeOfIpo,
    disclosedRisks:
      riskFactors.length > 0
        ? riskFactors.map((r) => `${r.title} — ${r.plainEnglishExplanation}`)
        : ['Risk factor excerpts await verified extraction from the official SEBI offer document.'],
    questionsToInvestigate,
    sourcesReferenced: [
      ...documents.map((d) => ({ label: `${d.docType} (${d.version})`, url: d.officialUrl })),
      { label: issuer.provenance.sourceName, url: issuer.provenance.sourceUrl },
    ].slice(0, 6),
  };
}

export async function getIpoOverview(): Promise<IpoOverviewResponse> {
  await refreshAnnouncementsIfNeeded(false);

  const all = ipoStore.listAllIssuesWithMeta().map(toListSummary);
  const announcements = ipoStore.listAnnouncements(24);
  const sourceHealth = ipoStore.listSourceRegistry();
  const yearWiseCoverage = ipoStore.getYearWiseCoverage();
  const archiveStats = ipoStore.getArchiveStats();
  const enrichmentProgress = ipoStore.getEnrichmentProgress();

  const openIssues = all.filter((i) => i.issue.status === 'open');
  const confirmedUpcomingIssues = all.filter((i) => i.issue.status === 'upcoming');
  const rhpFiledIssues = all.filter((i) =>
    ['rhp_filed', 'announced', 'dates_awaited'].includes(i.issue.status)
  );
  const draftPipelineIssues = all.filter((i) =>
    ['draft_filed', 'sebi_observations_received'].includes(i.issue.status)
  );
  const closedIssues = all.filter((i) =>
    ['closed', 'allotment_pending', 'allotted'].includes(i.issue.status)
  );
  const listedIssues = all.filter((i) => i.issue.status === 'listed');
  const withdrawnIssues = all.filter((i) => ['withdrawn', 'deferred'].includes(i.issue.status));

  const completenessRank = (c: IpoListSummary['completeness']) =>
    c === 'research_complete'
      ? 0
      : c === 'financials_verified'
        ? 1
        : c === 'partially_enriched'
          ? 2
          : c === 'documents_available'
            ? 3
            : 4;

  // Put deeply researched dossiers first for listing showcase while keeping latest filings visible
  const listedSorted = [...listedIssues].sort((a, b) => {
    const cr = completenessRank(a.completeness) - completenessRank(b.completeness);
    if (cr !== 0) return cr;
    if (a.hasFinancials !== b.hasFinancials) return a.hasFinancials ? -1 : 1;
    return (b.latestFilingDate ?? b.issue.listingDate ?? '').localeCompare(
      a.latestFilingDate ?? a.issue.listingDate ?? ''
    );
  });

  const rhpSorted = [...rhpFiledIssues].sort((a, b) => {
    const cr = completenessRank(a.completeness) - completenessRank(b.completeness);
    if (cr !== 0) return cr;
    return (b.latestFilingDate ?? '').localeCompare(a.latestFilingDate ?? '');
  });

  const draftSorted = [...draftPipelineIssues].sort((a, b) =>
    (b.latestFilingDate ?? '').localeCompare(a.latestFilingDate ?? '')
  );

  const enrichedCount =
    enrichmentProgress.byCompleteness.research_complete +
    enrichmentProgress.byCompleteness.financials_verified +
    enrichmentProgress.byCompleteness.partially_enriched;
  const financialsVerifiedCount =
    enrichmentProgress.byCompleteness.research_complete +
    enrichmentProgress.byCompleteness.financials_verified;

  const withOpenPrice = listedIssues.filter((i) => i.listingGainOpenPct !== null);
  const positiveListingOpenCount = withOpenPrice.filter((i) => (i.listingGainOpenPct ?? 0) > 0).length;
  const negativeListingOpenCount = withOpenPrice.filter((i) => (i.listingGainOpenPct ?? 0) < 0).length;
  const flatListingOpenCount = withOpenPrice.filter((i) => i.listingGainOpenPct === 0).length;
  const sizes = listedIssues
    .map((i) => i.issue.totalIssueSizeCr)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const totalCapitalRaisedCr = Math.round(sizes.reduce((a, b) => a + b, 0) * 100) / 100;

  const freshnessStatus: IpoDataStatus =
    announcements.length === 0
      ? 'unavailable'
      : lastSyncHadError
        ? 'stale'
        : 'verified';

  const years = yearWiseCoverage.map((y) => y.year);
  const minYear = years.length > 0 ? Math.min(...years) : 2021;
  const maxYear = years.length > 0 ? Math.max(...years) : 2026;

  return {
    summary: {
      totalTrackedRecords: all.length,
      mainboardCount: all.filter((i) => i.issue.marketSegment === 'mainboard').length,
      smeCount: all.filter((i) => i.issue.marketSegment === 'sme').length,
      openCount: openIssues.length,
      upcomingCount: confirmedUpcomingIssues.length,
      confirmedUpcomingCount: confirmedUpcomingIssues.length,
      rhpFiledCount: rhpFiledIssues.length,
      draftPipelineCount: draftPipelineIssues.length,
      closedCount: closedIssues.length,
      listedCount: listedIssues.length,
      withdrawnCount: withdrawnIssues.length,
      enrichedCount,
      financialsVerifiedCount,
      sampleCoverageNote:
        `${all.length.toLocaleString('en-IN')} SEBI filing-backed IPO records (${minYear}–${maxYear}): ${enrichmentProgress.totalDocumentsParsed} official SEBI PDFs parsed in full (${enrichmentProgress.byCompleteness.research_complete} Research Complete, ${enrichmentProgress.byCompleteness.financials_verified} Financials Verified, ${enrichmentProgress.byCompleteness.partially_enriched} Partially Enriched); remaining ${enrichmentProgress.byCompleteness.documents_available.toLocaleString('en-IN')} indexed with direct official SEBI document links.`,
    },
    enrichmentProgress,
    openIssues: openIssues.slice(0, 20),
    upcomingIssues: confirmedUpcomingIssues.slice(0, 24),
    rhpFiledIssues: rhpSorted.slice(0, 24),
    draftPipelineIssues: draftSorted.slice(0, 24),
    closedIssues: closedIssues.slice(0, 20),
    listedIssues: listedSorted.slice(0, 24),
    announcements,
    announcementsFreshness: {
      status: freshnessStatus,
      lastUpdated: lastAnnouncementSyncMs > 0 ? new Date(lastAnnouncementSyncMs).toISOString() : null,
      sebiRssStatus: lastSebiStatus,
      newsRssStatus: lastNewsStatus,
    },
    sourceHealth,
    historicalSnapshot: {
      sampleSize: listedIssues.length,
      listedWithPriceData: withOpenPrice.length,
      positiveListingOpenCount,
      negativeListingOpenCount,
      flatListingOpenCount,
      totalCapitalRaisedCr,
      avgIssueSizeCr: sizes.length > 0 ? Math.round((totalCapitalRaisedCr / sizes.length) * 100) / 100 : null,
      coveragePeriod: `Official SEBI Public Issues Index (${minYear}–${maxYear})`,
      methodologyNote:
        'Total record counts reflect all indexed SEBI DRHP/RHP/Prospectus filings and enriched PDF dossiers in SQLite. Confirmed Upcoming strictly counts issues with verified bidding dates — DRHP filings are separated under Draft Pipeline and undated RHPs under RHP Filed (Dates Awaited).',
    },
    yearWiseCoverage,
    archiveMetadata: {
      sourceName: 'SEBI Official Public Issues Filings Index',
      lastIngestedAt: archiveStats.lastIngestedAt,
      rawRowsFetched: archiveStats.rawRowsFetched,
      deduplicatedSebiRecords: archiveStats.deduplicatedSebiRecords,
      deepCaseStudyCount: archiveStats.deepCaseStudyCount,
      smeCoverageNote:
        'SEBI ROC filings primarily cover Mainboard public issues plus select SME filings. Exchange-only SME issues (NSE Emerge / BSE SME) are not fully indexed because exchange terms restrict automated scraping.',
    },
  };
}

export function queryIpoIssues(params: {
  q?: string;
  segment?: IpoMarketSegment | 'all';
  status?: IpoStatus | 'all';
  category?: 'open' | 'upcoming' | 'rhp_filed' | 'pipeline' | 'past' | 'enriched' | 'all';
  stage?: 'drhp' | 'rhp' | 'prospectus' | 'all';
  completeness?: IpoListSummary['completeness'] | 'all';
  year?: string;
  industry?: string;
  outcome?: 'all' | 'positive' | 'negative';
  sort?: 'date' | 'issue_size' | 'name' | 'completeness';
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}) {
  const q = (params.q ?? '').trim().toLowerCase();
  const segment = params.segment && params.segment !== 'all' ? params.segment : null;
  const status = params.status && params.status !== 'all' ? params.status : null;
  const category = params.category && params.category !== 'all' ? params.category : null;
  const stage = params.stage && params.stage !== 'all' ? params.stage : null;
  const completeness = params.completeness && params.completeness !== 'all' ? params.completeness : null;
  const year = params.year && params.year !== 'all' ? params.year : null;
  const industry = params.industry && params.industry !== 'all' ? params.industry : null;
  const sort = params.sort ?? 'date';
  const dir = params.dir === 'asc' ? 1 : -1;

  const all = ipoStore.listAllIssuesWithMeta().map(toListSummary);
  const yearWiseCoverage = ipoStore.getYearWiseCoverage();
  const industries = Array.from(new Set(all.map((i) => i.industry))).sort();
  const years = yearWiseCoverage.map((y) => String(y.year));

  const completenessRank = (c: IpoListSummary['completeness']) =>
    c === 'research_complete'
      ? 5
      : c === 'financials_verified'
        ? 4
        : c === 'partially_enriched'
          ? 3
          : c === 'documents_available'
            ? 2
            : c === 'metadata_only'
              ? 1
              : 0;

  const filtered = all.filter((item) => {
    if (segment && item.issue.marketSegment !== segment) return false;
    if (status && item.issue.status !== status) return false;
    if (completeness && item.completeness !== completeness) return false;
    if (category === 'open' && item.issue.status !== 'open') return false;
    if (category === 'upcoming' && item.issue.status !== 'upcoming') return false;
    if (
      category === 'rhp_filed' &&
      !['rhp_filed', 'announced', 'dates_awaited'].includes(item.issue.status)
    ) {
      return false;
    }
    if (
      category === 'pipeline' &&
      !['draft_filed', 'sebi_observations_received', 'rhp_filed', 'announced', 'dates_awaited'].includes(
        item.issue.status
      )
    ) {
      return false;
    }
    if (
      category === 'enriched' &&
      !['research_complete', 'financials_verified', 'partially_enriched'].includes(item.completeness)
    ) {
      return false;
    }
    if (
      category === 'past' &&
      !['listed', 'closed', 'allotment_pending', 'allotted', 'withdrawn', 'deferred'].includes(item.issue.status)
    ) {
      return false;
    }
    if (stage && item.filingStage !== stage) return false;
    if (industry && item.industry !== industry) return false;
    if (year) {
      const itemYear =
        item.issue.fiscalYearLabel ??
        item.latestFilingDate?.slice(0, 4) ??
        item.issue.listingDate?.slice(0, 4) ??
        item.issue.openDate?.slice(0, 4);
      if (itemYear !== year) return false;
    }
    if (params.outcome === 'positive' && (item.listingGainOpenPct === null || item.listingGainOpenPct <= 0)) {
      return false;
    }
    if (params.outcome === 'negative' && (item.listingGainOpenPct === null || item.listingGainOpenPct >= 0)) {
      return false;
    }
    if (q) {
      const hay = `${item.issue.displayName} ${item.issue.nseSymbol ?? ''} ${item.issue.cin ?? ''} ${item.industry} ${item.sector} ${item.issuerSummary} ${item.filingStage ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sort === 'completeness') {
      const diff = completenessRank(a.completeness) - completenessRank(b.completeness);
      if (diff !== 0) return diff * dir;
      return (b.latestFilingDate ?? '').localeCompare(a.latestFilingDate ?? '');
    }
    if (sort === 'name') {
      return a.issue.displayName.localeCompare(b.issue.displayName) * dir;
    }
    if (sort === 'issue_size') {
      const av = a.issue.totalIssueSizeCr ?? -1;
      const bv = b.issue.totalIssueSizeCr ?? -1;
      if (av === bv) return (b.latestFilingDate ?? '').localeCompare(a.latestFilingDate ?? '');
      return (av - bv) * dir;
    }
    // Default sort by filing / listing date
    const ad = a.latestFilingDate ?? a.issue.listingDate ?? a.issue.openDate ?? '';
    const bd = b.latestFilingDate ?? b.issue.listingDate ?? b.issue.openDate ?? '';
    return ad.localeCompare(bd) * dir;
  });

  const pageSize = Math.min(100, Math.max(5, Number(params.pageSize) || 25));
  const totalMatching = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
  const start = (page - 1) * pageSize;

  return {
    totalRecords: all.length,
    totalMatching,
    page,
    pageSize,
    totalPages,
    items: filtered.slice(start, start + pageSize),
    facets: { industries, years, yearWiseCoverage },
  };
}

export function getIpoDetailBySlug(slug: string): IpoDetailResponse | null {
  const bundle = ipoStore.getIssueBundleBySlug(slug);
  if (!bundle) return null;

  const { issue, financialPeriods, useOfProceeds, listingPerformance } = bundle;
  const latestFin = financialPeriods[0] ?? null;
  const price = issue.issuePrice ?? issue.priceBandHigh;
  const postIssueMarketCapCr = computePostIssueMarketCapCr(price, issue.postIssueSharesCr);
  const latestEps = latestFin ? (latestFin.epsDiluted ?? latestFin.epsBasic) : null;
  const latestNavPerShare =
    latestFin?.totalEquity && issue.postIssueSharesCr
      ? Math.round((latestFin.totalEquity / issue.postIssueSharesCr) * 100) / 100
      : null;

  const evRes = computeEnterpriseValueCr(
    postIssueMarketCapCr,
    latestFin?.totalBorrowings ?? null,
    latestFin?.cashAndEquivalents ?? null
  );

  const partial: Omit<IpoDetailResponse, 'brief'> = {
    ...bundle,
    computed: {
      postIssueMarketCapCr,
      latestPeriodLabel: latestFin?.periodLabel ?? null,
      latestEps,
      latestNavPerShare,
      peRatio: computePeRatio(price, latestEps),
      pbRatio: computePbRatio(price, latestNavPerShare),
      evCr: evRes,
      evEbitda: computeEvEbitda(evRes.value, latestFin?.ebitda ?? null),
      roePct: computeRoePct(latestFin?.pat ?? null, latestFin?.totalEquity ?? null),
      rocePct: computeRocePct(latestFin?.ebit ?? null, latestFin?.capitalEmployed ?? null),
      listingGainOpenPct: computeListingGainPct(
        listingPerformance?.listingOpenPrice,
        listingPerformance?.issuePrice ?? price
      ),
      firstDayCloseReturnPct: computeFirstDayCloseReturnPct(
        listingPerformance?.listingDayClosePrice,
        listingPerformance?.issuePrice ?? price
      ),
      sinceListingReturnPct: computeSinceListingReturnPct(
        listingPerformance?.referenceCurrentPrice,
        listingPerformance?.issuePrice ?? price
      ),
      freshVsOfs: reconcileFreshAndOfs(issue.totalIssueSizeCr, issue.freshIssueCr, issue.ofsCr),
      proceedsReconciliation: reconcileUseOfProceeds(issue.freshIssueCr, useOfProceeds),
    },
  };

  return {
    ...partial,
    brief: buildIpoDeterministicBrief(partial),
  };
}

export function getIpoProgressPayload() {
  return {
    progress: ipoStore.getEnrichmentProgress(),
    yearWiseCoverage: ipoStore.getYearWiseCoverage(),
    archiveStats: ipoStore.getArchiveStats(),
  };
}

export function getIpoSourceRegistryPayload() {
  return {
    sources: ipoStore.listSourceRegistry(),
    syncLogs: ipoStore.getRecentSyncLogs(25),
    lastAnnouncementSync: lastAnnouncementSyncMs > 0 ? new Date(lastAnnouncementSyncMs).toISOString() : null,
  };
}

export async function refreshIpoPublicFeeds() {
  await refreshAnnouncementsIfNeeded(true);
  return {
    announcementsCount: ipoStore.listAnnouncements(40).length,
    sebiRssStatus: lastSebiStatus,
    newsRssStatus: lastNewsStatus,
    refreshedAt: new Date().toISOString(),
  };
}
