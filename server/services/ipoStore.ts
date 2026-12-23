import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import type {
  IpoAllotmentInfo,
  IpoAnchorAllocation,
  IpoAnnouncementItem,
  IpoDocument,
  IpoFinancialPeriod,
  IpoIssue,
  IpoIssuer,
  IpoListingPerformance,
  IpoPeerEntry,
  IpoPromoterEntry,
  IpoRiskFactor,
  IpoSourceRegistryItem,
  IpoSubscriptionSnapshot,
  IpoSyncLog,
  IpoTimelineEvent,
  IpoUseOfProceedsItem,
  IpoYearCoverageEntry,
} from '../../src/types/ipo.ts';
import type { SebiArchivePayload } from '../scripts/ipoBackfill.ts';

const __ipoStoreDir = path.dirname(fileURLToPath(import.meta.url));
const SEBI_ARCHIVE_JSON_PATH = path.resolve(__ipoStoreDir, '../data/sebiIpoArchive.json');

const IPO_DB_PATH =
  process.env.IPO_DB_PATH || path.join(os.tmpdir(), 'northman-ipo.sqlite');

const SEED_TIMESTAMP = '2026-12-21T00:00:00.000Z';

const OFFICIAL_SOURCE_REGISTRY: IpoSourceRegistryItem[] = [
  {
    id: 'sebi-rss',
    organization: 'SEBI',
    sourceName: 'SEBI Official RSS Feed',
    officialUrl: 'https://www.sebi.gov.in/sebirss.xml',
    dataCategories: ['Regulatory Updates', 'Press Releases', 'Circulars', 'Public Issue Notices'],
    accessMethod: 'rss',
    hasOfficialApiOrExport: true,
    termsReference: 'SEBI Website Terms & Copyright Policy (attribution required)',
    automatedAccessPermitted: true,
    redistributionPermitted: true,
    requiredAttribution: 'Source: Securities and Exchange Board of India (SEBI)',
    refreshFrequency: 'Every 20 minutes (server cached)',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'healthy',
    fallbackBehaviour: 'Serve last cached announcements marked stale with direct SEBI link',
  },
  {
    id: 'sebi-public-issues',
    organization: 'SEBI',
    sourceName: 'SEBI Public Issues Filings Index',
    officialUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
    dataCategories: ['DRHP', 'RHP', 'Final Offer Documents / Prospectus (2015–2026)'],
    accessMethod: 'manual_document',
    hasOfficialApiOrExport: false,
    termsReference: 'SEBI robots.txt permits public HTML index access; third-party filing PDF copyrights remain with issuers (linked externally).',
    automatedAccessPermitted: true,
    redistributionPermitted: true,
    requiredAttribution: 'Source: Securities and Exchange Board of India (SEBI) Public Issues Filings',
    refreshFrequency: 'Repeatable backfill script (server/scripts/ipoBackfill.ts) + startup snapshot load',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'healthy',
    fallbackBehaviour: 'Serve verified startup SEBI archive snapshot with direct outbound SEBI filing links',
  },
  {
    id: 'sebi-curated-links',
    organization: 'SEBI',
    sourceName: 'SEBI Curated Market Data Links',
    officialUrl: 'https://www.sebi.gov.in/Curation_Links_for_Securities_Market_Data.html',
    dataCategories: ['Official Exchange Directory'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'Government informational directory',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Source: SEBI',
    refreshFrequency: 'Periodic manual review',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'link_only',
    fallbackBehaviour: 'Direct outbound link',
  },
  {
    id: 'nse-ipo-calendar',
    organization: 'NSE India',
    sourceName: 'NSE Upcoming & Current IPOs',
    officialUrl: 'https://www.nseindia.in/market-data/all-upcoming-issues-ipo',
    dataCategories: ['IPO Calendar', 'Subscription Bids', 'Mainboard & SME'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'NSE Terms prohibit automated scraping; commercial licence via NSE Data & Analytics',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Verify officially on NSE India',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'permission_pending',
    fallbackBehaviour: 'Direct official link — no automated scraping performed',
  },
  {
    id: 'nse-ipo-tracker',
    organization: 'NSE India',
    sourceName: 'NSE IPO Performance Tracker',
    officialUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year',
    dataCategories: ['Listing Performance', 'Historical Issues'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'NSE Market Data Policy & redistribution licence',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Verify officially on NSE India',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'permission_pending',
    fallbackBehaviour: 'Direct official link + verified archival reference records',
  },
  {
    id: 'nse-data-portal',
    organization: 'NSE Data & Analytics',
    sourceName: 'NSE Primary Market Data Portal',
    officialUrl: 'https://data.nseindia.com/primary-market',
    dataCategories: ['Licensed Primary Market Datasets'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: true,
    termsReference: 'Commercial data vendor agreement required',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'NSE Data & Analytics',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'permission_pending',
    fallbackBehaviour: 'External portal link',
  },
  {
    id: 'bse-public-issues',
    organization: 'BSE India',
    sourceName: 'BSE Public Issues',
    officialUrl: 'https://www.bseindia.com/publicissue.html',
    dataCategories: ['Mainboard Calendar', 'Demand & Bid Details'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'BSE Terms prohibit unauthorized automated extraction & tariff-free redistribution',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Verify officially on BSE India',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'permission_pending',
    fallbackBehaviour: 'Direct official link — no automated scraping performed',
  },
  {
    id: 'bse-sme-issues',
    organization: 'BSE SME',
    sourceName: 'BSE SME DRHP / RHP Portal',
    officialUrl: 'https://www.bsesme.com/PublicIssues/SMEIPODRHP.aspx',
    dataCategories: ['SME IPO Filings', 'SME Issues'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'BSE Market Data & Website Terms',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Verify officially on BSE SME',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'permission_pending',
    fallbackBehaviour: 'Direct official link',
  },
  {
    id: 'northman-news-rss',
    organization: 'NorthMan RSS',
    sourceName: 'Public Financial News RSS (GMP-Filtered)',
    officialUrl: 'https://www.sebi.gov.in/',
    dataCategories: ['Public IPO News Headlines'],
    accessMethod: 'existing_rss',
    hasOfficialApiOrExport: true,
    termsReference: 'Publisher RSS syndication (title, summary & outbound link only)',
    automatedAccessPermitted: true,
    redistributionPermitted: true,
    requiredAttribution: 'Original publisher credit + outbound link',
    refreshFrequency: 'Every 10 minutes (existing newsService cache)',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'healthy',
    fallbackBehaviour: 'Return SEBI RSS and official portal links',
  },
  {
    id: 'registrar-kfintech',
    organization: 'KFin Technologies',
    sourceName: 'KFintech IPO Allotment Portal',
    officialUrl: 'https://kosmic.kfintech.com/ipostatus/',
    dataCategories: ['Allotment Verification'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'Direct investor lookup only; zero PAN collected on NorthMan',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Official Registrar: KFin Technologies',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'link_only',
    fallbackBehaviour: 'Direct link to official registrar',
  },
  {
    id: 'registrar-mufg',
    organization: 'MUFG Intime',
    sourceName: 'MUFG Intime (Link Intime) Allotment',
    officialUrl: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
    dataCategories: ['Allotment Verification'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'Direct investor lookup only; zero PAN collected on NorthMan',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Official Registrar: MUFG Intime India',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'link_only',
    fallbackBehaviour: 'Direct link to official registrar',
  },
  {
    id: 'registrar-bigshare',
    organization: 'Bigshare Services',
    sourceName: 'Bigshare IPO Allotment Portal',
    officialUrl: 'https://ipo.bigshareonline.com/ipo_status.html',
    dataCategories: ['Allotment Verification'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'Direct investor lookup only; zero PAN collected on NorthMan',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Official Registrar: Bigshare Services',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'link_only',
    fallbackBehaviour: 'Direct link to official registrar',
  },
  {
    id: 'registrar-cameo',
    organization: 'Cameo Corporate',
    sourceName: 'Cameo IPO Allotment Portal',
    officialUrl: 'https://ipo.cameoindia.com/',
    dataCategories: ['Allotment Verification'],
    accessMethod: 'link_only',
    hasOfficialApiOrExport: false,
    termsReference: 'Direct investor lookup only; zero PAN collected on NorthMan',
    automatedAccessPermitted: false,
    redistributionPermitted: false,
    requiredAttribution: 'Official Registrar: Cameo Corporate Services',
    refreshFrequency: 'External link only',
    lastSuccessfulCheck: null,
    lastError: null,
    healthStatus: 'link_only',
    fallbackBehaviour: 'Direct link to official registrar',
  },
];

export class IpoSqliteStore {
  private db: DatabaseSync;
  private archiveMeta: {
    lastIngestedAt: string | null;
    rawRowsFetched: number;
    deduplicatedSebiRecords: number;
    excludedAddendaOrCorrigenda: number;
  } = {
    lastIngestedAt: null,
    rawRowsFetched: 0,
    deduplicatedSebiRecords: 0,
    excludedAddendaOrCorrigenda: 0,
  };

  constructor(dbPath = IPO_DB_PATH) {
    this.db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.initSchema();
    this.seedRegistryIfNeeded();
    this.seedVerifiedReferenceRecords();
    this.seedSebiArchiveRecords();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ipo_source_registry (
        id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_issuers (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        legal_name TEXT NOT NULL,
        sector TEXT NOT NULL,
        industry TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_issues (
        id TEXT PRIMARY KEY,
        issuer_id TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        market_segment TEXT NOT NULL,
        status TEXT NOT NULL,
        listing_year INTEGER,
        open_date TEXT,
        close_date TEXT,
        listing_date TEXT,
        payload_json TEXT NOT NULL,
        FOREIGN KEY (issuer_id) REFERENCES ipo_issuers(id)
      );

      CREATE INDEX IF NOT EXISTS idx_ipo_issues_status ON ipo_issues(status);
      CREATE INDEX IF NOT EXISTS idx_ipo_issues_segment ON ipo_issues(market_segment);
      CREATE INDEX IF NOT EXISTS idx_ipo_issues_year ON ipo_issues(listing_year);

      CREATE TABLE IF NOT EXISTS ipo_timeline_events (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_timeline_issue ON ipo_timeline_events(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_documents (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_docs_issue ON ipo_documents(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_financial_periods (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        period_end_date TEXT,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_fin_issue ON ipo_financial_periods(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_use_of_proceeds (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_uop_issue ON ipo_use_of_proceeds(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_risk_factors (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_risk_issue ON ipo_risk_factors(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_promoters (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_subscription_snapshots (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_anchor_allocations (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_allotment_info (
        issue_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_listing_performance (
        issue_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_peers (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ipo_announcements (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        published_at TEXT,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_ann_pub ON ipo_announcements(published_at DESC);

      CREATE TABLE IF NOT EXISTS ipo_sync_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT NOT NULL,
        status TEXT NOT NULL,
        items_ingested INTEGER NOT NULL,
        message TEXT NOT NULL
      );
    `);
  }

  private seedRegistryIfNeeded() {
    const stmt = this.db.prepare(`
      INSERT INTO ipo_source_registry (id, payload_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `);
    for (const item of OFFICIAL_SOURCE_REGISTRY) {
      stmt.run(item.id, JSON.stringify(item), SEED_TIMESTAMP);
    }
  }

  private seedVerifiedReferenceRecords() {
    const existingCount = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM ipo_issues')
      .get() as { cnt: number };
    if (existingCount.cnt > 0) return;

    // 1. Bajaj Housing Finance Limited (2024 Mainboard — Positive Listing Reference)
    const bhflIssuer: IpoIssuer = {
      id: 'issuer-bhfl',
      slug: 'bajaj-housing-finance',
      legalName: 'Bajaj Housing Finance Limited',
      displayName: 'Bajaj Housing Finance',
      country: 'IN',
      cin: null,
      sector: 'Financial Services',
      industry: 'Housing Finance',
      headquarters: 'Pune, Maharashtra',
      foundedYear: null,
      websiteUrl: null,
      shortSummary:
        'Housing finance subsidiary of Bajaj Finance Limited providing home loans, loans against property, lease rental discounting, and developer financing in India.',
      businessModel: {
        whatItDoes:
          'Bajaj Housing Finance Limited is a housing finance company offering mortgage products across residential and commercial real estate segments.',
        revenueModel:
          'Earns interest income on housing loans and commercial real estate loans, plus processing fees and related lending income.',
        customerGroups: 'Salaried and self-employed homebuyers, property owners, and real estate developers.',
        geography: 'India',
        keySegments: ['Home Loans', 'Loan Against Property', 'Lease Rental Discounting', 'Developer Finance'],
        operationalScale: null,
        subsidiaries: null,
        distributionModel: null,
        industryPosition: null,
        issuerClaimDisclosure:
          'Business summary reflects publicly disclosed filing descriptions. Detailed granular metrics should be verified directly against the official RHP on SEBI.',
      },
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'SEBI Public Issues Filing (Archival Summary)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2024-09-09',
        documentVersion: 'RHP (Sep 2024)',
        pageAndSection: null,
        reportingPeriod: 'FY24',
        basis: 'consolidated',
        auditStatus: 'restated_audited',
        unit: null,
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    const bhflIssue: IpoIssue = {
      id: 'ipo-bhfl-2024',
      issuerId: bhflIssuer.id,
      slug: 'bajaj-housing-finance-2024',
      displayName: 'Bajaj Housing Finance Limited IPO',
      country: 'IN',
      currency: 'INR',
      marketSegment: 'mainboard',
      issueType: 'Book Built Issue',
      status: 'listed',
      priceBandLow: 66,
      priceBandHigh: 70,
      issuePrice: 70,
      faceValue: 10,
      lotSize: 214,
      minApplicationAmount: 14980,
      totalIssueSizeCr: 6560,
      freshIssueCr: 3560,
      ofsCr: 3000,
      postIssueSharesCr: null,
      openDate: '2024-09-09',
      closeDate: '2024-09-11',
      allotmentDate: null,
      allotmentDateConfirmed: false,
      refundDematDate: null,
      refundDematDateConfirmed: false,
      listingDate: '2024-09-16',
      listingDateConfirmed: true,
      exchanges: ['NSE', 'BSE'],
      nseSymbol: 'BAJAJHFL',
      bseScripCode: null,
      leadManagers: [],
      registrarName: 'KFin Technologies Limited',
      registrarUrl: 'https://kosmic.kfintech.com/ipostatus/',
      fiscalYearLabel: '2024',
      dataStatus: 'verified',
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'RHP & Exchange Listing Summary (Archival Reference)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2024-09-16',
        documentVersion: 'Final RHP / Listing (Sep 2024)',
        pageAndSection: null,
        reportingPeriod: 'FY24',
        basis: 'consolidated',
        auditStatus: 'restated_audited',
        unit: 'INR Cr',
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    const bhflFinFY24: IpoFinancialPeriod = {
      id: 'fin-bhfl-fy24',
      issueId: bhflIssue.id,
      periodLabel: 'FY24',
      periodEndDate: '2024-03-31',
      isInterim: false,
      basis: 'consolidated',
      auditStatus: 'restated_audited',
      unit: 'INR Cr',
      revenueFromOperations: null,
      otherIncome: null,
      totalIncome: 7617.71,
      ebitda: null,
      ebitdaBasisNote: 'EBITDA is not standardly used for housing finance companies; total income & net worth are emphasized.',
      ebit: null,
      pbt: null,
      pat: 1731.22,
      epsBasic: null,
      epsDiluted: null,
      totalAssets: 81827.09,
      totalEquity: 12233.5,
      totalBorrowings: null,
      cashAndEquivalents: null,
      capitalEmployed: null,
      cfo: null,
      cfi: null,
      cff: null,
      capex: null,
      exceptionalItemNote: null,
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'RHP Restated Financial Highlights (FY24)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2024-09-09',
        documentVersion: 'RHP (Sep 2024)',
        pageAndSection: 'Verify exact line items inside official SEBI filing',
        reportingPeriod: 'FY24 (Ended 31 Mar 2024)',
        basis: 'consolidated',
        auditStatus: 'restated_audited',
        unit: 'INR Cr',
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    this.insertFullIssue({
      issuer: bhflIssuer,
      issue: bhflIssue,
      timeline: [
        { id: 'tl-bhfl-open', issueId: bhflIssue.id, eventType: 'issue_open', label: 'Issue Open', eventDate: '2024-09-09', isConfirmed: true, note: null, sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html' },
        { id: 'tl-bhfl-close', issueId: bhflIssue.id, eventType: 'issue_close', label: 'Issue Close', eventDate: '2024-09-11', isConfirmed: true, note: null, sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html' },
        { id: 'tl-bhfl-list', issueId: bhflIssue.id, eventType: 'listing', label: 'Listed on NSE & BSE', eventDate: '2024-09-16', isConfirmed: true, note: 'NSE open price ₹150.00 against ₹70 issue price.', sourceUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year' },
      ],
      documents: [
        { id: 'doc-bhfl-sebi', issueId: bhflIssue.id, docType: 'RHP', title: 'SEBI Public Issues Filing Directory', version: 'Sep 2024', filingDate: '2024-09-09', officialUrl: 'https://www.sebi.gov.in/filings/public-issues.html', verificationStatus: 'verified', note: 'Locate Bajaj Housing Finance Limited RHP / Prospectus directly on SEBI.' },
      ],
      financialPeriods: [bhflFinFY24],
      useOfProceeds: [
        { id: 'uop-bhfl-ofs', issueId: bhflIssue.id, category: 'ofs_note', label: 'Offer for Sale (Bajaj Finance Ltd.)', amountCr: null, shareOfFreshIssuePct: null, pageRef: null, sourceNote: '₹3,000 Cr OFS proceeds went to selling promoter Bajaj Finance Limited — not to the company.' },
        { id: 'uop-bhfl-fresh', issueId: bhflIssue.id, category: 'expansion', label: 'Fresh Issue Capital Base Augmentation', amountCr: 3560, shareOfFreshIssuePct: 100, pageRef: 'Verify exact sub-allocations in RHP', sourceNote: 'Gross fresh issue proceeds of ₹3,560 Cr (net of issue expenses per RHP Objects of the Issue).' },
      ],
      riskFactors: [
        {
          id: 'rf-bhfl-rate',
          issueId: bhflIssue.id,
          category: 'Interest Rate & Asset-Liability Risk',
          title: 'Exposure to interest-rate movements and funding costs',
          plainEnglishExplanation: 'As a housing finance lender, changes in borrowing costs or loan repricing speed directly affect net interest margins.',
          whyItMatters: 'Rapid rate shifts can compress profitability if loan yields reprice slower than borrowings.',
          pageAndSection: 'Risk Factors — Verify exact page in official RHP',
          documentVersion: 'RHP (Sep 2024)',
          sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        },
        {
          id: 'rf-bhfl-credit',
          issueId: bhflIssue.id,
          category: 'Credit & Real Estate Cycle',
          title: 'Borrower defaults and real-estate collateral concentration',
          plainEnglishExplanation: 'Lending repayments depend on household incomes, developer project completion, and property values.',
          whyItMatters: 'Economic slowdowns or real-estate downturns can increase non-performing assets (NPAs).',
          pageAndSection: 'Risk Factors — Verify exact page in official RHP',
          documentVersion: 'RHP (Sep 2024)',
          sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        },
      ],
      promoters: [
        { id: 'pr-bhfl-1', issueId: bhflIssue.id, name: 'Bajaj Finance Limited', role: 'Promoter & Selling Shareholder (OFS)', preIssueHoldingPct: null, postIssueHoldingPct: null, isSellingShareholder: true, lockInNote: null, sourceNote: 'Sold ₹3,000 Cr via OFS component. Exact pre/post % awaiting verified RHP page citation.' },
      ],
      subscriptions: [
        {
          id: 'sub-bhfl-pending',
          issueId: bhflIssue.id,
          asOfTimestamp: null,
          isFinal: false,
          qibTimes: null,
          niiTimes: null,
          riiTimes: null,
          employeeTimes: null,
          shareholderTimes: null,
          totalTimes: null,
          status: 'source_permission_pending',
          sourceName: 'NSE / BSE Official Portals',
          sourceUrl: 'https://www.nseindia.in/market-data/all-upcoming-issues-ipo',
          note: 'Historical exchange bid/subscription tables are not redistributed without an exchange data licence. Verify directly on NSE/BSE.',
        },
      ],
      anchorAllocations: [],
      allotmentInfo: {
        issueId: bhflIssue.id,
        expectedDate: null,
        isConfirmed: false,
        registrarName: 'KFin Technologies Limited',
        registrarUrl: 'https://kosmic.kfintech.com/ipostatus/',
        nseVerificationUrl: 'https://www.nseindia.in/invest/check-trades-bids-verify-ipo-bids',
        bseVerificationUrl: 'https://www.bseindia.com/investors/appli_check.aspx',
        instructions: 'Issue completed and listed on 16 Sep 2024. NorthMan never collects PAN, application numbers, or bank details.',
      },
      listingPerformance: {
        issueId: bhflIssue.id,
        issuePrice: 70,
        listingDate: '2024-09-16',
        listingExchange: 'NSE',
        listingOpenPrice: 150,
        listingDayClosePrice: 165,
        referenceCurrentPrice: null,
        referencePriceDate: null,
        referencePriceStatus: 'source_permission_pending',
        sourceName: 'Archival NSE Listing Reference',
        sourceUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year',
        note: 'Listing-day close shown as approximate archival figure (~₹165). Live/current exchange quotes are omitted unless licensed.',
      },
      peers: [],
    });

    // 2. Hyundai Motor India Limited (2024 Mainboard — 100% OFS & Slightly Negative Listing Reference)
    const hyundaiIssuer: IpoIssuer = {
      id: 'issuer-hyundai',
      slug: 'hyundai-motor-india',
      legalName: 'Hyundai Motor India Limited',
      displayName: 'Hyundai Motor India',
      country: 'IN',
      cin: null,
      sector: 'Automobile',
      industry: 'Passenger Vehicles',
      headquarters: 'Gurugram / Chennai, India',
      foundedYear: null,
      websiteUrl: null,
      shortSummary:
        'Indian subsidiary of Hyundai Motor Company manufacturing and selling passenger vehicles (SUVs, hatchbacks, sedans) and related parts across domestic and export markets.',
      businessModel: {
        whatItDoes:
          'Manufactures and sells four-wheeler passenger vehicles, engines, transmissions, and automotive parts in India and overseas.',
        revenueModel: 'Vehicle sales through dealerships, exports, spare parts, and after-sales services.',
        customerGroups: 'Retail domestic car buyers, fleet operators, and export markets.',
        geography: 'India & International Exports',
        keySegments: ['Passenger Vehicles (Domestic)', 'Vehicle Exports', 'Parts & Services'],
        operationalScale: null,
        subsidiaries: null,
        distributionModel: null,
        industryPosition: null,
        issuerClaimDisclosure:
          'Business summary reflects publicly disclosed filing descriptions. Detailed granular metrics should be verified directly against the official RHP on SEBI.',
      },
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'SEBI Public Issues Filing (Archival Summary)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2024-10-15',
        documentVersion: 'RHP (Oct 2024)',
        pageAndSection: null,
        reportingPeriod: 'FY24',
        basis: 'consolidated',
        auditStatus: 'not_disclosed',
        unit: null,
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    const hyundaiIssue: IpoIssue = {
      id: 'ipo-hyundai-2024',
      issuerId: hyundaiIssuer.id,
      slug: 'hyundai-motor-india-2024',
      displayName: 'Hyundai Motor India Limited IPO',
      country: 'IN',
      currency: 'INR',
      marketSegment: 'mainboard',
      issueType: 'Book Built Issue',
      status: 'listed',
      priceBandLow: 1865,
      priceBandHigh: 1960,
      issuePrice: 1960,
      faceValue: 10,
      lotSize: 7,
      minApplicationAmount: 13720,
      totalIssueSizeCr: 27858.75,
      freshIssueCr: 0,
      ofsCr: 27858.75,
      postIssueSharesCr: null,
      openDate: '2024-10-15',
      closeDate: '2024-10-17',
      allotmentDate: null,
      allotmentDateConfirmed: false,
      refundDematDate: null,
      refundDematDateConfirmed: false,
      listingDate: '2024-10-22',
      listingDateConfirmed: true,
      exchanges: ['NSE', 'BSE'],
      nseSymbol: 'HYUNDAI',
      bseScripCode: '544274',
      leadManagers: [],
      registrarName: 'KFin Technologies Limited',
      registrarUrl: 'https://kosmic.kfintech.com/ipostatus/',
      fiscalYearLabel: '2024',
      dataStatus: 'verified',
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'RHP & Exchange Listing Summary (Archival Reference)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2024-10-22',
        documentVersion: 'Final RHP / Listing (Oct 2024)',
        pageAndSection: null,
        reportingPeriod: null,
        basis: 'not_applicable',
        auditStatus: 'not_disclosed',
        unit: 'INR Cr',
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    this.insertFullIssue({
      issuer: hyundaiIssuer,
      issue: hyundaiIssue,
      timeline: [
        { id: 'tl-hmil-open', issueId: hyundaiIssue.id, eventType: 'issue_open', label: 'Issue Open', eventDate: '2024-10-15', isConfirmed: true, note: null, sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html' },
        { id: 'tl-hmil-close', issueId: hyundaiIssue.id, eventType: 'issue_close', label: 'Issue Close', eventDate: '2024-10-17', isConfirmed: true, note: null, sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html' },
        { id: 'tl-hmil-list', issueId: hyundaiIssue.id, eventType: 'listing', label: 'Listed on NSE & BSE', eventDate: '2024-10-22', isConfirmed: true, note: 'NSE open ₹1,934.00 (-1.33%); close ₹1,819.60 (-7.16%). BSE open ₹1,931.00.', sourceUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year' },
      ],
      documents: [
        { id: 'doc-hmil-sebi', issueId: hyundaiIssue.id, docType: 'RHP', title: 'SEBI Public Issues Filing Directory', version: 'Oct 2024', filingDate: '2024-10-15', officialUrl: 'https://www.sebi.gov.in/filings/public-issues.html', verificationStatus: 'verified', note: 'Locate Hyundai Motor India Limited RHP / Prospectus directly on SEBI.' },
      ],
      financialPeriods: [],
      useOfProceeds: [
        { id: 'uop-hmil-ofs', issueId: hyundaiIssue.id, category: 'ofs_note', label: '100% Offer for Sale (No Fresh Issue)', amountCr: null, shareOfFreshIssuePct: null, pageRef: null, sourceNote: 'Entire ₹27,858.75 Cr issue was an Offer for Sale by the promoter (Hyundai Motor Company). The Indian subsidiary received ₹0 fresh capital.' },
      ],
      riskFactors: [
        {
          id: 'rf-hmil-ofs',
          issueId: hyundaiIssue.id,
          category: 'Parent & Related-Party Dependence',
          title: 'Royalty, brand, and technology reliance on foreign parent',
          plainEnglishExplanation: 'As a subsidiary of Hyundai Motor Company, operations rely on brand licensing, R&D, and technology arrangements with the parent entity.',
          whyItMatters: 'Changes in royalty terms or strategic EV/global priorities of the parent can impact margins and product launches.',
          pageAndSection: 'Risk Factors — Verify exact page in official RHP',
          documentVersion: 'RHP (Oct 2024)',
          sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        },
        {
          id: 'rf-hmil-comp',
          issueId: hyundaiIssue.id,
          category: 'Market Competition & Cyclicality',
          title: 'Competitive passenger vehicle market and EV transition',
          plainEnglishExplanation: 'Demand fluctuates with consumer financing rates, fuel prices, and intense competition from domestic and global automakers.',
          whyItMatters: 'Higher discounting or delayed EV adoption can pressure operating margins and capacity utilization.',
          pageAndSection: 'Risk Factors — Verify exact page in official RHP',
          documentVersion: 'RHP (Oct 2024)',
          sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        },
      ],
      promoters: [
        { id: 'pr-hmil-1', issueId: hyundaiIssue.id, name: 'Hyundai Motor Company (South Korea)', role: 'Promoter & Selling Shareholder (100% OFS)', preIssueHoldingPct: null, postIssueHoldingPct: null, isSellingShareholder: true, lockInNote: null, sourceNote: 'Exact pre/post percentages awaiting verified RHP page citation.' },
      ],
      subscriptions: [
        {
          id: 'sub-hmil-pending',
          issueId: hyundaiIssue.id,
          asOfTimestamp: null,
          isFinal: false,
          qibTimes: null,
          niiTimes: null,
          riiTimes: null,
          employeeTimes: null,
          shareholderTimes: null,
          totalTimes: null,
          status: 'source_permission_pending',
          sourceName: 'NSE / BSE Official Portals',
          sourceUrl: 'https://www.nseindia.in/market-data/all-upcoming-issues-ipo',
          note: 'Exchange bid/subscription tables require licensed data access. Verify directly on NSE/BSE.',
        },
      ],
      anchorAllocations: [],
      allotmentInfo: {
        issueId: hyundaiIssue.id,
        expectedDate: null,
        isConfirmed: false,
        registrarName: 'KFin Technologies Limited',
        registrarUrl: 'https://kosmic.kfintech.com/ipostatus/',
        nseVerificationUrl: 'https://www.nseindia.in/invest/check-trades-bids-verify-ipo-bids',
        bseVerificationUrl: 'https://www.bseindia.com/investors/appli_check.aspx',
        instructions: 'Issue completed and listed on 22 Oct 2024. NorthMan never collects PAN or application numbers.',
      },
      listingPerformance: {
        issueId: hyundaiIssue.id,
        issuePrice: 1960,
        listingDate: '2024-10-22',
        listingExchange: 'NSE',
        listingOpenPrice: 1934,
        listingDayClosePrice: 1819.6,
        referenceCurrentPrice: null,
        referencePriceDate: null,
        referencePriceStatus: 'source_permission_pending',
        sourceName: 'Archival NSE Listing Reference',
        sourceUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year',
        note: 'Listed at a discount to issue price on NSE (open ₹1,934, close ₹1,819.60). Live/current exchange quotes omitted unless licensed.',
      },
      peers: [],
    });

    // 3. One97 Communications Limited (Paytm) (2021 Mainboard — Deeply Negative Listing Reference)
    const paytmIssuer: IpoIssuer = {
      id: 'issuer-paytm',
      slug: 'one97-communications-paytm',
      legalName: 'One97 Communications Limited',
      displayName: 'One97 Communications (Paytm)',
      country: 'IN',
      cin: null,
      sector: 'Financial Services / Technology',
      industry: 'Digital Payments & Fintech',
      headquarters: 'Noida, Uttar Pradesh',
      foundedYear: null,
      websiteUrl: null,
      shortSummary:
        'Digital payments and financial services platform operating the Paytm ecosystem for consumers and merchants across India.',
      businessModel: {
        whatItDoes:
          'Operates digital payment services, merchant commerce solutions, and financial service distribution across India.',
        revenueModel: 'Payment processing fees, merchant subscriptions/devices, commerce services, and lending/financial distribution.',
        customerGroups: 'Consumers, small and large merchants, and partner financial institutions.',
        geography: 'India',
        keySegments: ['Payments Services', 'Financial Services Distribution', 'Commerce & Cloud Services'],
        operationalScale: null,
        subsidiaries: null,
        distributionModel: null,
        industryPosition: null,
        issuerClaimDisclosure:
          'Business summary reflects publicly disclosed filing descriptions. Verify granular terms and financials in the official SEBI offer document.',
      },
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'SEBI Public Issues Filing (Archival Summary)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2021-11-18',
        documentVersion: 'Final Prospectus (Nov 2021)',
        pageAndSection: null,
        reportingPeriod: null,
        basis: 'consolidated',
        auditStatus: 'not_disclosed',
        unit: null,
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    const paytmIssue: IpoIssue = {
      id: 'ipo-paytm-2021',
      issuerId: paytmIssuer.id,
      slug: 'one97-communications-paytm-2021',
      displayName: 'One97 Communications Limited (Paytm) IPO',
      country: 'IN',
      currency: 'INR',
      marketSegment: 'mainboard',
      issueType: 'Book Built Issue',
      status: 'listed',
      priceBandLow: 2080,
      priceBandHigh: 2150,
      issuePrice: 2150,
      faceValue: null,
      lotSize: null,
      minApplicationAmount: null,
      totalIssueSizeCr: 18300,
      freshIssueCr: 8300,
      ofsCr: 10000,
      postIssueSharesCr: null,
      openDate: null,
      closeDate: null,
      allotmentDate: null,
      allotmentDateConfirmed: false,
      refundDematDate: null,
      refundDematDateConfirmed: false,
      listingDate: '2021-11-18',
      listingDateConfirmed: true,
      exchanges: ['NSE', 'BSE'],
      nseSymbol: 'PAYTM',
      bseScripCode: null,
      leadManagers: [],
      registrarName: 'MUFG Intime (formerly Link Intime)',
      registrarUrl: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
      fiscalYearLabel: '2021',
      dataStatus: 'verified',
      provenance: {
        sourceId: 'sebi-public-issues',
        sourceName: 'Prospectus & Exchange Listing Summary (Archival Reference)',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        retrievedAt: SEED_TIMESTAMP,
        publicationDate: '2021-11-18',
        documentVersion: 'Prospectus / Listing (Nov 2021)',
        pageAndSection: null,
        reportingPeriod: null,
        basis: 'not_applicable',
        auditStatus: 'not_disclosed',
        unit: 'INR Cr',
        currency: 'INR',
        verificationStatus: 'verified',
        lastValidatedAt: SEED_TIMESTAMP,
      },
    };

    this.insertFullIssue({
      issuer: paytmIssuer,
      issue: paytmIssue,
      timeline: [
        { id: 'tl-paytm-list', issueId: paytmIssue.id, eventType: 'listing', label: 'Listed on NSE & BSE', eventDate: '2021-11-18', isConfirmed: true, note: 'Listed below issue price (₹1,955 open vs ₹2,150 issue price; sharp day-one decline).', sourceUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year' },
      ],
      documents: [
        { id: 'doc-paytm-sebi', issueId: paytmIssue.id, docType: 'Final Prospectus', title: 'SEBI Public Issues Filing Directory', version: 'Nov 2021', filingDate: '2021-11-18', officialUrl: 'https://www.sebi.gov.in/filings/public-issues.html', verificationStatus: 'verified', note: 'Locate One97 Communications Limited Prospectus directly on SEBI.' },
      ],
      financialPeriods: [],
      useOfProceeds: [
        { id: 'uop-paytm-fresh', issueId: paytmIssue.id, category: 'expansion', label: 'Fresh Issue (Ecosystem Growth & General Corporate)', amountCr: 8300, shareOfFreshIssuePct: 100, pageRef: 'Verify exact sub-allocations in Prospectus', sourceNote: 'Gross fresh issue ₹8,300 Cr; exact sub-category split awaiting verified page-level extraction.' },
        { id: 'uop-paytm-ofs', issueId: paytmIssue.id, category: 'ofs_note', label: 'Offer for Sale (Existing Shareholders)', amountCr: null, shareOfFreshIssuePct: null, pageRef: null, sourceNote: '₹10,000 Cr OFS proceeds went to selling shareholders — not to the company.' },
      ],
      riskFactors: [
        {
          id: 'rf-paytm-profit',
          issueId: paytmIssue.id,
          category: 'Profitability & Cash Flow History',
          title: 'Historical operating losses and competitive fintech pricing',
          plainEnglishExplanation: 'Included in the archive specifically so investors see balanced historical outcomes alongside positive listings.',
          whyItMatters: 'High valuation expectations paired with ongoing losses can lead to steep post-listing volatility.',
          pageAndSection: 'Risk Factors — Verify exact page in official Prospectus',
          documentVersion: 'Prospectus (Nov 2021)',
          sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        },
        {
          id: 'rf-paytm-reg',
          issueId: paytmIssue.id,
          category: 'Regulatory Dependency',
          title: 'Payments and financial-services regulatory compliance',
          plainEnglishExplanation: 'Digital payments and lending partnerships are subject to evolving RBI and regulatory supervision.',
          whyItMatters: 'Regulatory restrictions can directly affect product continuity, margins, and customer acquisition.',
          pageAndSection: 'Risk Factors — Verify exact page in official Prospectus',
          documentVersion: 'Prospectus (Nov 2021)',
          sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
        },
      ],
      promoters: [],
      subscriptions: [
        {
          id: 'sub-paytm-pending',
          issueId: paytmIssue.id,
          asOfTimestamp: null,
          isFinal: false,
          qibTimes: null,
          niiTimes: null,
          riiTimes: null,
          employeeTimes: null,
          shareholderTimes: null,
          totalTimes: null,
          status: 'source_permission_pending',
          sourceName: 'NSE / BSE Official Portals',
          sourceUrl: 'https://www.nseindia.in/market-data/all-upcoming-issues-ipo',
          note: 'Exchange bid/subscription tables require licensed data access. Verify directly on NSE/BSE.',
        },
      ],
      anchorAllocations: [],
      allotmentInfo: {
        issueId: paytmIssue.id,
        expectedDate: null,
        isConfirmed: false,
        registrarName: 'MUFG Intime (formerly Link Intime)',
        registrarUrl: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
        nseVerificationUrl: 'https://www.nseindia.in/invest/check-trades-bids-verify-ipo-bids',
        bseVerificationUrl: 'https://www.bseindia.com/investors/appli_check.aspx',
        instructions: 'Historical issue listed on 18 Nov 2021. NorthMan never collects PAN or application numbers.',
      },
      listingPerformance: {
        issueId: paytmIssue.id,
        issuePrice: 2150,
        listingDate: '2021-11-18',
        listingExchange: 'NSE',
        listingOpenPrice: 1955,
        listingDayClosePrice: 1560,
        referenceCurrentPrice: null,
        referencePriceDate: null,
        referencePriceStatus: 'source_permission_pending',
        sourceName: 'Archival NSE Listing Reference',
        sourceUrl: 'https://www.nseindia.in/ipo-tracker?type=ipo_year',
        note: 'Listing-day close approximated ~₹1,554–₹1,560 across reported exchange summaries (~27% decline from ₹2,150 issue price).',
      },
      peers: [],
    });
  }

  insertFullIssue(bundle: {
    issuer: IpoIssuer;
    issue: IpoIssue;
    timeline: IpoTimelineEvent[];
    documents: IpoDocument[];
    financialPeriods: IpoFinancialPeriod[];
    useOfProceeds: IpoUseOfProceedsItem[];
    riskFactors: IpoRiskFactor[];
    promoters: IpoPromoterEntry[];
    subscriptions: IpoSubscriptionSnapshot[];
    anchorAllocations: IpoAnchorAllocation[];
    allotmentInfo: IpoAllotmentInfo;
    listingPerformance: IpoListingPerformance | null;
    peers: IpoPeerEntry[];
  }) {
    const { issuer, issue } = bundle;
    const listingYear = issue.listingDate ? Number(issue.listingDate.slice(0, 4)) : issue.fiscalYearLabel ? Number(issue.fiscalYearLabel) : null;

    this.db
      .prepare(
        `INSERT INTO ipo_issuers (id, slug, legal_name, sector, industry, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json`
      )
      .run(issuer.id, issuer.slug, issuer.legalName, issuer.sector, issuer.industry, JSON.stringify(issuer));

    this.db
      .prepare(
        `INSERT INTO ipo_issues (id, issuer_id, slug, display_name, market_segment, status, listing_year, open_date, close_date, listing_date, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, payload_json = excluded.payload_json`
      )
      .run(
        issue.id,
        issue.issuerId,
        issue.slug,
        issue.displayName,
        issue.marketSegment,
        issue.status,
        Number.isFinite(listingYear) ? listingYear : null,
        issue.openDate,
        issue.closeDate,
        issue.listingDate,
        JSON.stringify(issue)
      );

    const tlStmt = this.db.prepare(
      'INSERT INTO ipo_timeline_events (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const ev of bundle.timeline) tlStmt.run(ev.id, issue.id, JSON.stringify(ev));

    const docStmt = this.db.prepare(
      'INSERT INTO ipo_documents (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const d of bundle.documents) docStmt.run(d.id, issue.id, JSON.stringify(d));

    const finStmt = this.db.prepare(
      'INSERT INTO ipo_financial_periods (id, issue_id, period_end_date, payload_json) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const f of bundle.financialPeriods) finStmt.run(f.id, issue.id, f.periodEndDate, JSON.stringify(f));

    const uopStmt = this.db.prepare(
      'INSERT INTO ipo_use_of_proceeds (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const u of bundle.useOfProceeds) uopStmt.run(u.id, issue.id, JSON.stringify(u));

    const rfStmt = this.db.prepare(
      'INSERT INTO ipo_risk_factors (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const r of bundle.riskFactors) rfStmt.run(r.id, issue.id, JSON.stringify(r));

    const prStmt = this.db.prepare(
      'INSERT INTO ipo_promoters (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const p of bundle.promoters) prStmt.run(p.id, issue.id, JSON.stringify(p));

    const subStmt = this.db.prepare(
      'INSERT INTO ipo_subscription_snapshots (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const s of bundle.subscriptions) subStmt.run(s.id, issue.id, JSON.stringify(s));

    const anStmt = this.db.prepare(
      'INSERT INTO ipo_anchor_allocations (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const a of bundle.anchorAllocations) anStmt.run(a.id, issue.id, JSON.stringify(a));

    this.db
      .prepare(
        'INSERT INTO ipo_allotment_info (issue_id, payload_json) VALUES (?, ?) ON CONFLICT(issue_id) DO UPDATE SET payload_json = excluded.payload_json'
      )
      .run(issue.id, JSON.stringify(bundle.allotmentInfo));

    if (bundle.listingPerformance) {
      this.db
        .prepare(
          'INSERT INTO ipo_listing_performance (issue_id, payload_json) VALUES (?, ?) ON CONFLICT(issue_id) DO UPDATE SET payload_json = excluded.payload_json'
        )
        .run(issue.id, JSON.stringify(bundle.listingPerformance));
    }

    const peerStmt = this.db.prepare(
      'INSERT INTO ipo_peers (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json'
    );
    for (const peer of bundle.peers) peerStmt.run(peer.id, issue.id, JSON.stringify(peer));
  }

  listSourceRegistry(): IpoSourceRegistryItem[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM ipo_source_registry ORDER BY id ASC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as IpoSourceRegistryItem);
  }

  updateSourceHealth(
    id: string,
    patch: { healthStatus: IpoSourceRegistryItem['healthStatus']; lastSuccessfulCheck?: string | null; lastError?: string | null }
  ) {
    const row = this.db
      .prepare('SELECT payload_json FROM ipo_source_registry WHERE id = ?')
      .get(id) as { payload_json: string } | undefined;
    if (!row) return;
    const item = JSON.parse(row.payload_json) as IpoSourceRegistryItem;
    const next: IpoSourceRegistryItem = {
      ...item,
      healthStatus: patch.healthStatus,
      lastSuccessfulCheck: patch.lastSuccessfulCheck !== undefined ? patch.lastSuccessfulCheck : item.lastSuccessfulCheck,
      lastError: patch.lastError !== undefined ? patch.lastError : item.lastError,
    };
    this.db
      .prepare('UPDATE ipo_source_registry SET payload_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(next), new Date().toISOString(), id);
  }

  logSync(entry: Omit<IpoSyncLog, 'id'>) {
    this.db
      .prepare(
        `INSERT INTO ipo_sync_logs (source_id, started_at, finished_at, status, items_ingested, message)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(entry.sourceId, entry.startedAt, entry.finishedAt, entry.status, entry.itemsIngested, entry.message);
  }

  getRecentSyncLogs(limit = 20): IpoSyncLog[] {
    const rows = this.db
      .prepare(
        'SELECT id, source_id, started_at, finished_at, status, items_ingested, message FROM ipo_sync_logs ORDER BY id DESC LIMIT ?'
      )
      .all(Math.max(1, Math.min(100, limit))) as Array<{
        id: number;
        source_id: string;
        started_at: string;
        finished_at: string;
        status: IpoSyncLog['status'];
        items_ingested: number;
        message: string;
      }>;
    return rows.map((r) => ({
      id: r.id,
      sourceId: r.source_id,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      status: r.status,
      itemsIngested: r.items_ingested,
      message: r.message,
    }));
  }

  saveAnnouncements(items: IpoAnnouncementItem[]) {
    const stmt = this.db.prepare(
      `INSERT INTO ipo_announcements (id, source_id, published_at, payload_json)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET published_at = excluded.published_at, payload_json = excluded.payload_json`
    );
    for (const item of items) {
      stmt.run(item.id, item.sourceId, item.publishedAt, JSON.stringify(item));
    }
  }

  listAnnouncements(limit = 30): IpoAnnouncementItem[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM ipo_announcements ORDER BY published_at DESC LIMIT ?')
      .all(Math.max(1, Math.min(100, limit))) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as IpoAnnouncementItem);
  }

  private seedSebiArchiveRecords() {
    if (!fs.existsSync(SEBI_ARCHIVE_JSON_PATH)) return;
    let payload: SebiArchivePayload;
    try {
      payload = JSON.parse(fs.readFileSync(SEBI_ARCHIVE_JSON_PATH, 'utf8')) as SebiArchivePayload;
    } catch {
      return;
    }
    if (!Array.isArray(payload.records) || payload.records.length === 0) return;

    this.archiveMeta = {
      lastIngestedAt: payload.generatedAt,
      rawRowsFetched: payload.stats.rawRowsFetched,
      deduplicatedSebiRecords: payload.stats.deduplicatedCount,
      excludedAddendaOrCorrigenda: payload.stats.excludedAddendaOrCorrigenda,
    };

    // Fast skip if the exact archive count is already loaded (avoiding redundant writes on restart)
    const countRow = this.db
      .prepare("SELECT COUNT(*) AS c FROM ipo_issues WHERE id LIKE 'sebi-%'")
      .get() as { c: number };
    if (countRow.c >= payload.records.length) {
      this.updateSourceHealth('sebi-public-issues', {
        healthStatus: 'healthy',
        lastSuccessfulCheck: payload.generatedAt,
        lastError: null,
      });
      return;
    }

    const issuerStmt = this.db.prepare(
      `INSERT INTO ipo_issuers (id, slug, legal_name, sector, industry, payload_json)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    );
    const issueStmt = this.db.prepare(
      `INSERT INTO ipo_issues (id, issuer_id, slug, display_name, market_segment, status, listing_year, open_date, close_date, listing_date, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    );
    const docStmt = this.db.prepare(
      `INSERT INTO ipo_documents (id, issue_id, payload_json)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    );
    const tlStmt = this.db.prepare(
      `INSERT INTO ipo_timeline_events (id, issue_id, payload_json)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    );

    const retrievedAt = payload.generatedAt;

    this.db.exec('BEGIN');
    try {
      for (const rec of payload.records) {
        const stageLabel =
          rec.highestStage === 'prospectus'
            ? 'Final Prospectus filed with SEBI / ROC'
            : rec.highestStage === 'rhp'
              ? 'Red Herring Prospectus (RHP) filed with SEBI'
              : 'Draft Red Herring Prospectus (DRHP) filed with SEBI';

        const issuer: IpoIssuer = {
          id: `issuer-${rec.id}`,
          slug: rec.slug,
          legalName: rec.issuerName,
          displayName: rec.issuerName.replace(/\s+(Limited|Ltd\.?)$/i, '').trim() || rec.issuerName,
          country: 'IN',
          cin: null,
          sector: 'Unclassified (Filing Index)',
          industry: 'Awaiting RHP Extraction',
          headquarters: null,
          foundedYear: null,
          websiteUrl: null,
          shortSummary: `${rec.issuerName} — ${stageLabel} on ${rec.latestFilingDate}. Direct official offer document linked on SEBI. Detailed financial line items, price band, lot size, and post-listing performance await verified RHP / exchange extraction.`,
          businessModel: {
            whatItDoes: null,
            revenueModel: null,
            customerGroups: null,
            geography: 'India',
            keySegments: [],
            operationalScale: null,
            subsidiaries: null,
            distributionModel: null,
            industryPosition: null,
            issuerClaimDisclosure:
              'This record indexes official SEBI public-issue filing metadata only. Verify business model, risk factors, and financial statements directly in the linked official SEBI offer document.',
          },
          provenance: {
            sourceId: 'sebi-public-issues',
            sourceName: payload.source.name,
            sourceUrl: rec.latestFilingUrl,
            retrievedAt,
            publicationDate: rec.latestFilingDate,
            documentVersion: rec.highestStage.toUpperCase(),
            pageAndSection: null,
            reportingPeriod: String(rec.year),
            basis: 'not_applicable',
            auditStatus: 'not_disclosed',
            unit: null,
            currency: 'INR',
            verificationStatus: 'verified',
            lastValidatedAt: retrievedAt,
          },
        };

        const issue: IpoIssue = {
          id: rec.id,
          issuerId: issuer.id,
          slug: rec.slug,
          displayName: rec.issuerName,
          country: 'IN',
          currency: 'INR',
          marketSegment: rec.marketSegment,
          issueType: 'Public Issue (SEBI Filing)',
          status: rec.status,
          priceBandLow: null,
          priceBandHigh: null,
          issuePrice: null,
          faceValue: null,
          lotSize: null,
          minApplicationAmount: null,
          totalIssueSizeCr: null,
          freshIssueCr: null,
          ofsCr: null,
          postIssueSharesCr: null,
          openDate: null,
          closeDate: null,
          allotmentDate: null,
          allotmentDateConfirmed: false,
          refundDematDate: null,
          refundDematDateConfirmed: false,
          listingDate: rec.prospectusDate ?? null,
          listingDateConfirmed: false,
          exchanges: rec.marketSegment === 'sme' ? ['SME Platform'] : ['NSE', 'BSE'],
          nseSymbol: null,
          bseScripCode: null,
          leadManagers: [],
          registrarName: null,
          registrarUrl: null,
          fiscalYearLabel: String(rec.year),
          dataStatus: 'awaiting_verification',
          provenance: {
            sourceId: 'sebi-public-issues',
            sourceName: payload.source.name,
            sourceUrl: rec.latestFilingUrl,
            retrievedAt,
            publicationDate: rec.latestFilingDate,
            documentVersion: rec.highestStage.toUpperCase(),
            pageAndSection: null,
            reportingPeriod: String(rec.year),
            basis: 'not_applicable',
            auditStatus: 'not_disclosed',
            unit: 'INR Cr',
            currency: 'INR',
            verificationStatus: 'verified',
            lastValidatedAt: retrievedAt,
          },
        };

        issuerStmt.run(
          issuer.id,
          issuer.slug,
          issuer.legalName,
          issuer.sector,
          issuer.industry,
          JSON.stringify(issuer)
        );
        issueStmt.run(
          issue.id,
          issue.issuerId,
          issue.slug,
          issue.displayName,
          issue.marketSegment,
          issue.status,
          rec.year,
          null,
          null,
          rec.prospectusDate ?? rec.latestFilingDate,
          JSON.stringify(issue)
        );

        rec.filings.forEach((f, idx) => {
          const docType: IpoDocument['docType'] =
            f.stage === 'prospectus' ? 'Final Prospectus' : f.stage === 'rhp' ? 'RHP' : 'DRHP';
          const doc: IpoDocument = {
            id: `${rec.id}-doc-${idx}`,
            issueId: rec.id,
            docType,
            title: f.rawTitle,
            version: f.stage.toUpperCase(),
            filingDate: f.filingDate,
            officialUrl: f.url,
            verificationStatus: 'verified',
            note: 'Indexed from SEBI Official Public Issues Filings listing.',
          };
          docStmt.run(doc.id, rec.id, JSON.stringify(doc));

          const evType: IpoTimelineEvent['eventType'] =
            f.stage === 'prospectus' ? 'listing' : f.stage === 'rhp' ? 'rhp_filed' : 'drhp_filed';
          const evLabel =
            f.stage === 'prospectus'
              ? 'Final Prospectus Filed with SEBI / ROC'
              : f.stage === 'rhp'
                ? 'Red Herring Prospectus (RHP) Filed'
                : 'Draft Red Herring Prospectus (DRHP) Filed';
          const ev: IpoTimelineEvent = {
            id: `${rec.id}-tl-${idx}`,
            issueId: rec.id,
            eventType: evType,
            label: evLabel,
            eventDate: f.filingDate,
            isConfirmed: true,
            note: f.stage === 'prospectus' ? 'Official prospectus filing date (exact exchange listing date awaits verification).' : 'Official SEBI filing date.',
            sourceUrl: f.url,
          };
          tlStmt.run(ev.id, rec.id, JSON.stringify(ev));
        });
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      console.error('Failed to load SEBI archive records:', err);
    }

    this.updateSourceHealth('sebi-public-issues', {
      healthStatus: 'healthy',
      lastSuccessfulCheck: payload.generatedAt,
      lastError: null,
    });
  }

  getArchiveStats() {
    const deepCountRow = this.db
      .prepare("SELECT COUNT(*) AS c FROM ipo_issues WHERE id NOT LIKE 'sebi-%'")
      .get() as { c: number };
    return {
      ...this.archiveMeta,
      deepCaseStudyCount: deepCountRow.c,
    };
  }

  getYearWiseCoverage(): IpoYearCoverageEntry[] {
    const rows = this.db
      .prepare(`
        SELECT
          COALESCE(listing_year, 0) AS yr,
          COUNT(*) AS total,
          SUM(CASE WHEN market_segment = 'mainboard' THEN 1 ELSE 0 END) AS mainboard,
          SUM(CASE WHEN market_segment = 'sme' THEN 1 ELSE 0 END) AS sme,
          SUM(CASE WHEN status IN ('listed', 'closed', 'allotment_pending', 'allotted') THEN 1 ELSE 0 END) AS prospectus_cnt,
          SUM(CASE WHEN status IN ('upcoming', 'open', 'dates_awaited', 'announced') THEN 1 ELSE 0 END) AS rhp_cnt,
          SUM(CASE WHEN status = 'draft_filed' THEN 1 ELSE 0 END) AS drhp_cnt
        FROM ipo_issues
        WHERE listing_year IS NOT NULL AND listing_year > 0
        GROUP BY listing_year
        ORDER BY listing_year DESC
      `)
      .all() as Array<{
        yr: number;
        total: number;
        mainboard: number;
        sme: number;
        prospectus_cnt: number;
        rhp_cnt: number;
        drhp_cnt: number;
      }>;

    return rows.map((r) => ({
      year: Number(r.yr),
      total: Number(r.total),
      mainboard: Number(r.mainboard),
      sme: Number(r.sme),
      prospectusCount: Number(r.prospectus_cnt),
      rhpCount: Number(r.rhp_cnt),
      drhpCount: Number(r.drhp_cnt),
    }));
  }

  listAllIssuesWithMeta(): Array<{
    issue: IpoIssue;
    issuer: IpoIssuer;
    listingPerformance: IpoListingPerformance | null;
    financialCount: number;
    riskCount: number;
    docCount: number;
  }> {
    const rows = this.db
      .prepare(`
        SELECT
          i.payload_json AS issue_json,
          iss.payload_json AS issuer_json,
          lp.payload_json AS lp_json,
          COALESCE(fc.cnt, 0) AS fin_cnt,
          COALESCE(rc.cnt, 0) AS risk_cnt,
          COALESCE(dc.cnt, 0) AS doc_cnt
        FROM ipo_issues i
        JOIN ipo_issuers iss ON iss.id = i.issuer_id
        LEFT JOIN ipo_listing_performance lp ON lp.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_financial_periods GROUP BY issue_id) fc ON fc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_risk_factors GROUP BY issue_id) rc ON rc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_documents GROUP BY issue_id) dc ON dc.issue_id = i.id
        ORDER BY COALESCE(i.listing_date, i.open_date, i.id) DESC
      `)
      .all() as Array<{
        issue_json: string;
        issuer_json: string;
        lp_json: string | null;
        fin_cnt: number;
        risk_cnt: number;
        doc_cnt: number;
      }>;

    return rows.map((r) => ({
      issue: JSON.parse(r.issue_json) as IpoIssue,
      issuer: JSON.parse(r.issuer_json) as IpoIssuer,
      listingPerformance: r.lp_json ? (JSON.parse(r.lp_json) as IpoListingPerformance) : null,
      financialCount: Number(r.fin_cnt),
      riskCount: Number(r.risk_cnt),
      docCount: Number(r.doc_cnt),
    }));
  }

  getIssueBundleBySlug(slug: string): {
    issuer: IpoIssuer;
    issue: IpoIssue;
    timeline: IpoTimelineEvent[];
    documents: IpoDocument[];
    financialPeriods: IpoFinancialPeriod[];
    useOfProceeds: IpoUseOfProceedsItem[];
    riskFactors: IpoRiskFactor[];
    promoters: IpoPromoterEntry[];
    subscriptions: IpoSubscriptionSnapshot[];
    anchorAllocations: IpoAnchorAllocation[];
    allotmentInfo: IpoAllotmentInfo;
    listingPerformance: IpoListingPerformance | null;
    peers: IpoPeerEntry[];
  } | null {
    const issueRow = this.db
      .prepare('SELECT payload_json FROM ipo_issues WHERE slug = ? OR id = ?')
      .get(slug, slug) as { payload_json: string } | undefined;
    if (!issueRow) return null;
    const issue = JSON.parse(issueRow.payload_json) as IpoIssue;

    const issuerRow = this.db
      .prepare('SELECT payload_json FROM ipo_issuers WHERE id = ?')
      .get(issue.issuerId) as { payload_json: string };

    const getMany = <T>(table: string): T[] => {
      const rows = this.db
        .prepare(`SELECT payload_json FROM ${table} WHERE issue_id = ?`)
        .all(issue.id) as Array<{ payload_json: string }>;
      return rows.map((r) => JSON.parse(r.payload_json) as T);
    };

    const allotRow = this.db
      .prepare('SELECT payload_json FROM ipo_allotment_info WHERE issue_id = ?')
      .get(issue.id) as { payload_json: string } | undefined;
    const lpRow = this.db
      .prepare('SELECT payload_json FROM ipo_listing_performance WHERE issue_id = ?')
      .get(issue.id) as { payload_json: string } | undefined;

    const fallbackAllotment: IpoAllotmentInfo = {
      issueId: issue.id,
      expectedDate: issue.allotmentDate,
      isConfirmed: issue.allotmentDateConfirmed,
      registrarName: issue.registrarName,
      registrarUrl: issue.registrarUrl,
      nseVerificationUrl: 'https://www.nseindia.in/invest/check-trades-bids-verify-ipo-bids',
      bseVerificationUrl: 'https://www.bseindia.com/investors/appli_check.aspx',
      instructions: 'Verify allotment solely on official registrar or exchange portals. NorthMan never collects PAN or application numbers.',
    };

    return {
      issuer: JSON.parse(issuerRow.payload_json) as IpoIssuer,
      issue,
      timeline: getMany<IpoTimelineEvent>('ipo_timeline_events'),
      documents: getMany<IpoDocument>('ipo_documents'),
      financialPeriods: getMany<IpoFinancialPeriod>('ipo_financial_periods').sort((a, b) =>
        (b.periodEndDate ?? '').localeCompare(a.periodEndDate ?? '')
      ),
      useOfProceeds: getMany<IpoUseOfProceedsItem>('ipo_use_of_proceeds'),
      riskFactors: getMany<IpoRiskFactor>('ipo_risk_factors'),
      promoters: getMany<IpoPromoterEntry>('ipo_promoters'),
      subscriptions: getMany<IpoSubscriptionSnapshot>('ipo_subscription_snapshots'),
      anchorAllocations: getMany<IpoAnchorAllocation>('ipo_anchor_allocations'),
      allotmentInfo: allotRow ? (JSON.parse(allotRow.payload_json) as IpoAllotmentInfo) : fallbackAllotment,
      listingPerformance: lpRow ? (JSON.parse(lpRow.payload_json) as IpoListingPerformance) : null,
      peers: getMany<IpoPeerEntry>('ipo_peers'),
    };
  }
}

export const ipoStore = new IpoSqliteStore();
