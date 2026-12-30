import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import type {
  IpoAllotmentInfo,
  IpoAnchorAllocation,
  IpoAnnouncementItem,
  IpoBusinessSegment,
  IpoDataProvenanceRecord,
  IpoDocument,
  IpoEnrichmentProgress,
  IpoExtractionJob,
  IpoFiling,
  IpoFinancialMetric,
  IpoFinancialPeriod,
  IpoIssue,
  IpoIssuer,
  IpoListingPerformance,
  IpoOtherDisclosure,
  IpoPeerEntry,
  IpoPromoterEntry,
  IpoResearchCompleteness,
  IpoResearchProfile,
  IpoRiskFactor,
  IpoSourceRegistryItem,
  IpoSubscriptionSnapshot,
  IpoSyncLog,
  IpoTimelineEvent,
  IpoUseOfProceedsItem,
  IpoValuationMetric,
  IpoYearCoverageEntry,
} from '../../src/types/ipo.ts';
import type { SebiArchivePayload } from '../scripts/ipoBackfill.ts';
import type { ExtractedIpoEnrichment } from './ipoPdfExtractor.ts';
import { ensureIpoJsonSeedsSync } from './serverDataInit.ts';

const __ipoStoreDir = path.dirname(fileURLToPath(import.meta.url));
const SEBI_ARCHIVE_JSON_PATH = path.resolve(__ipoStoreDir, '../data/sebiIpoArchive.json');
const SEBI_ENRICHED_SNAPSHOT_PATH = path.resolve(__ipoStoreDir, '../data/sebiEnrichedProfiles.json');

const IPO_DB_PATH =
  process.env.IPO_DB_PATH ||
  path.resolve(__ipoStoreDir, '../data/northman-ipo.sqlite');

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
    if (dbPath !== ':memory:') {
      const dbDir = path.dirname(dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      ensureIpoJsonSeedsSync();
    }
    this.db = this.openAndBootstrap(dbPath);
  }

  private openAndBootstrap(dbPath: string, allowRebuild = true): DatabaseSync {
    let db: DatabaseSync | null = null;
    try {
      db = new DatabaseSync(dbPath);
      this.db = db;
      if (dbPath !== ':memory:') {
        this.db.exec('PRAGMA journal_mode = WAL;');
        this.db.exec('PRAGMA busy_timeout = 5000;');
      }
      this.initSchema();
      this.seedRegistryIfNeeded();
      this.seedVerifiedReferenceRecords();
      this.seedSebiArchiveRecords();
      this.migrateLegacyStatusesAndFilings();
      this.loadEnrichedProfilesSnapshot();
      if (dbPath !== ':memory:') {
        try {
          this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        } catch {
          // Non-fatal if another reader is briefly open
        }
      }
      return db;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isCorrupt =
        /malformed|corrupt|not a database/i.test(msg) ||
        (err as { errcode?: number })?.errcode === 11;
      try {
        db?.close();
      } catch {
        // Ignore close error on broken handle
      }
      if (allowRebuild && dbPath !== ':memory:' && isCorrupt) {
        console.warn(`[IpoSqliteStore] Recovering from corrupt SQLite DB (${msg}); rebuilding from JSON seeds.`);
        for (const suffix of ['', '-wal', '-shm']) {
          try {
            const target = `${dbPath}${suffix}`;
            if (fs.existsSync(target)) fs.unlinkSync(target);
          } catch {
            // Ignore unlink error
          }
        }
        return this.openAndBootstrap(dbPath, false);
      }
      throw err;
    }
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ipo_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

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

      CREATE TABLE IF NOT EXISTS ipo_filings (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        issuer_id TEXT NOT NULL,
        stage TEXT NOT NULL,
        filing_date TEXT,
        ambiguous_match_flag INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_filings_issue ON ipo_filings(issue_id);
      CREATE INDEX IF NOT EXISTS idx_ipo_filings_issuer ON ipo_filings(issuer_id);
      CREATE INDEX IF NOT EXISTS idx_ipo_filings_stage ON ipo_filings(stage);

      CREATE TABLE IF NOT EXISTS ipo_business_segments (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_segments_issue ON ipo_business_segments(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_financial_metrics (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        period_id TEXT NOT NULL,
        metric_key TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_fin_metrics_issue ON ipo_financial_metrics(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_valuation_metrics (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        metric_key TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_val_metrics_issue ON ipo_valuation_metrics(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_other_disclosures (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        category TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_other_disc_issue ON ipo_other_disclosures(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_research_profiles (
        issue_id TEXT PRIMARY KEY,
        completeness TEXT NOT NULL,
        extraction_status TEXT NOT NULL,
        last_extracted_at TEXT,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_profile_completeness ON ipo_research_profiles(completeness);

      CREATE TABLE IF NOT EXISTS ipo_extraction_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        issue_id TEXT NOT NULL,
        filing_id TEXT,
        source_url TEXT NOT NULL,
        pdf_url TEXT,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 1,
        pages_parsed INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        started_at TEXT NOT NULL,
        finished_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_jobs_issue ON ipo_extraction_jobs(issue_id);

      CREATE TABLE IF NOT EXISTS ipo_data_provenance (
        id TEXT PRIMARY KEY,
        issue_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ipo_prov_issue ON ipo_data_provenance(issue_id);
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

        const correctedStatus: IpoIssue['status'] =
          rec.status === 'withdrawn'
            ? 'withdrawn'
            : rec.highestStage === 'prospectus'
              ? 'listed'
              : rec.highestStage === 'rhp'
                ? 'rhp_filed'
                : 'draft_filed';

        const issue: IpoIssue = {
          id: rec.id,
          issuerId: issuer.id,
          slug: rec.slug,
          displayName: rec.issuerName,
          country: 'IN',
          currency: 'INR',
          marketSegment: rec.marketSegment,
          issueType: 'Public Issue (SEBI Filing)',
          status: correctedStatus,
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

  private migrateLegacyStatusesAndFilings() {
    // 1. Repair legacy SEBI RHP rows mistakenly labeled 'upcoming' without confirmed dates
    const legacyUpcoming = this.db
      .prepare("SELECT id, payload_json FROM ipo_issues WHERE id LIKE 'sebi-%' AND status = 'upcoming' AND open_date IS NULL")
      .all() as Array<{ id: string; payload_json: string }>;
    if (legacyUpcoming.length > 0) {
      const updStmt = this.db.prepare('UPDATE ipo_issues SET status = ?, payload_json = ? WHERE id = ?');
      this.db.exec('BEGIN');
      try {
        for (const row of legacyUpcoming) {
          const iss = JSON.parse(row.payload_json) as IpoIssue;
          iss.status = 'rhp_filed';
          updStmt.run('rhp_filed', JSON.stringify(iss), row.id);
        }
        this.db.exec('COMMIT');
      } catch {
        this.db.exec('ROLLBACK');
      }
    }

    // 2. Idempotently populate ipo_filings from ipo_documents when missing
    const existingFilings = this.db.prepare('SELECT COUNT(*) AS c FROM ipo_filings').get() as { c: number };
    const existingDocs = this.db.prepare('SELECT COUNT(*) AS c FROM ipo_documents').get() as { c: number };
    if (existingFilings.c < existingDocs.c) {
      const docs = this.db
        .prepare(`
          SELECT d.id, d.issue_id, d.payload_json, i.issuer_id
          FROM ipo_documents d
          JOIN ipo_issues i ON i.id = d.issue_id
        `)
        .all() as Array<{ id: string; issue_id: string; payload_json: string; issuer_id: string }>;

      // Group dates per issue & stage to flag ambiguous matches (>365 days apart)
      const stageDates = new Map<string, string[]>();
      for (const row of docs) {
        const doc = JSON.parse(row.payload_json) as IpoDocument;
        const stage =
          doc.docType === 'Final Prospectus' ? 'prospectus' : doc.docType === 'RHP' ? 'rhp' : doc.docType === 'DRHP' ? 'drhp' : 'other';
        if (doc.filingDate) {
          const key = `${row.issue_id}::${stage}`;
          if (!stageDates.has(key)) stageDates.set(key, []);
          stageDates.get(key)!.push(doc.filingDate);
        }
      }

      const filStmt = this.db.prepare(`
        INSERT INTO ipo_filings (id, issue_id, issuer_id, stage, filing_date, ambiguous_match_flag, payload_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `);

      this.db.exec('BEGIN');
      try {
        for (const row of docs) {
          const doc = JSON.parse(row.payload_json) as IpoDocument;
          const stage: IpoFiling['stage'] =
            doc.docType === 'Final Prospectus'
              ? 'prospectus'
              : doc.docType === 'RHP'
                ? 'rhp'
                : doc.docType === 'DRHP'
                  ? 'drhp'
                  : doc.docType === 'Addendum'
                    ? 'addendum'
                    : 'other';
          const dates = (stageDates.get(`${row.issue_id}::${stage}`) ?? []).sort();
          let ambiguous = false;
          if (dates.length >= 2) {
            const firstMs = Date.parse(dates[0]);
            const lastMs = Date.parse(dates[dates.length - 1]);
            if (Number.isFinite(firstMs) && Number.isFinite(lastMs) && lastMs - firstMs > 365 * 86_400_000) {
              ambiguous = true;
            }
          }
          const filing: IpoFiling = {
            id: `fil-${row.id}`,
            issueId: row.issue_id,
            issuerId: row.issuer_id,
            stage,
            filingType: doc.docType,
            filingDate: doc.filingDate,
            title: doc.title,
            sebiHtmlUrl: doc.officialUrl,
            pdfUrl: doc.pdfUrl ?? null,
            documentVersion: doc.version,
            isFinalAuthoritative: stage === 'prospectus',
            dedupMethod: 'normalized_issuer_name_and_year',
            dedupConfidence: ambiguous ? 'review_required' : 'high',
            ambiguousMatchFlag: ambiguous,
            notes: ambiguous
              ? 'Multiple filings of the same stage >365 days apart — review before merging.'
              : doc.note,
          };
          filStmt.run(
            filing.id,
            filing.issueId,
            filing.issuerId,
            filing.stage,
            filing.filingDate,
            ambiguous ? 1 : 0,
            JSON.stringify(filing)
          );
        }
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        console.error('Failed to migrate ipo_filings:', err);
      }
    }

    // 3. Seed baseline ipo_research_profiles for any issue missing one
    const missingProfiles = this.db
      .prepare(`
        SELECT i.id,
               COALESCE(fc.cnt, 0) AS fin_cnt,
               COALESCE(rc.cnt, 0) AS risk_cnt,
               COALESCE(uc.cnt, 0) AS uop_cnt,
               COALESCE(pc.cnt, 0) AS pr_cnt,
               COALESCE(dc.cnt, 0) AS doc_cnt
        FROM ipo_issues i
        LEFT JOIN ipo_research_profiles rp ON rp.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_financial_periods GROUP BY issue_id) fc ON fc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_risk_factors GROUP BY issue_id) rc ON rc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_use_of_proceeds GROUP BY issue_id) uc ON uc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_promoters GROUP BY issue_id) pc ON pc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_documents GROUP BY issue_id) dc ON dc.issue_id = i.id
        WHERE rp.issue_id IS NULL
      `)
      .all() as Array<{ id: string; fin_cnt: number; risk_cnt: number; uop_cnt: number; pr_cnt: number; doc_cnt: number }>;

    if (missingProfiles.length > 0) {
      const rpStmt = this.db.prepare(`
        INSERT INTO ipo_research_profiles (issue_id, completeness, extraction_status, last_extracted_at, payload_json)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(issue_id) DO NOTHING
      `);
      const now = new Date().toISOString();
      this.db.exec('BEGIN');
      try {
        for (const m of missingProfiles) {
          const finCnt = Number(m.fin_cnt);
          const docCnt = Number(m.doc_cnt);
          const riskCnt = Number(m.risk_cnt);
          const isSeededRich = !m.id.startsWith('sebi-');
          const completeness: IpoResearchCompleteness =
            finCnt > 0
              ? 'partially_enriched'
              : isSeededRich || riskCnt > 0
                ? 'partially_enriched'
                : docCnt > 0
                  ? 'documents_available'
                  : 'metadata_only';
          const reason =
            completeness === 'documents_available'
              ? 'Official SEBI filing URL indexed; PDF extraction not yet executed.'
              : completeness === 'partially_enriched'
                ? 'Baseline archival summary populated; awaiting full official SEBI PDF extraction.'
                : 'Filing index metadata only.';
          const profile: IpoResearchProfile = {
            issueId: m.id,
            completeness,
            completenessReason: reason,
            cin: null,
            isin: null,
            exchangeIdentifier: null,
            primaryDocType: null,
            primaryDocVersion: null,
            sebiHtmlUrl: null,
            pdfUrlResolved: null,
            pdfPageCount: null,
            pdfBytes: null,
            pdfSha256: null,
            scannedOrUnreadable: false,
            extractionStatus: 'not_attempted',
            extractionNotes: [],
            conflictNotes: [],
            verifiedFinancialPeriodsCount: finCnt,
            riskFactorsCount: riskCnt,
            objectsCount: Number(m.uop_cnt),
            promotersCount: Number(m.pr_cnt),
            otherDisclosuresCount: 0,
            businessModelPopulated: isSeededRich,
            lastExtractedAt: null,
            updatedAt: now,
          };
          rpStmt.run(m.id, completeness, 'not_attempted', null, JSON.stringify(profile));
        }
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        console.error('Failed to seed baseline research profiles:', err);
      }
    }
  }

  private loadEnrichedProfilesSnapshot() {
    if (!fs.existsSync(SEBI_ENRICHED_SNAPSHOT_PATH)) return;
    let payload: { generatedAt?: string; profiles?: ExtractedIpoEnrichment[] };
    try {
      const stat = fs.statSync(SEBI_ENRICHED_SNAPSHOT_PATH);
      const sigRow = this.db
        .prepare('SELECT value FROM ipo_meta WHERE key = ?')
        .get('enriched_snapshot_sig') as { value: string } | undefined;
      const fastSig = `${stat.size}:${Math.floor(stat.mtimeMs)}`;
      const existingCountRow = this.db
        .prepare("SELECT COUNT(*) AS c FROM ipo_research_profiles WHERE completeness != 'metadata_only'")
        .get() as { c: number };
      if (sigRow?.value === fastSig && existingCountRow.c > 0) {
        return;
      }

      payload = JSON.parse(fs.readFileSync(SEBI_ENRICHED_SNAPSHOT_PATH, 'utf8')) as {
        generatedAt?: string;
        profiles?: ExtractedIpoEnrichment[];
      };
      if (!Array.isArray(payload.profiles) || payload.profiles.length === 0) return;

      this.db.exec('BEGIN');
      try {
        for (const item of payload.profiles) {
          this.saveEnrichmentResultInner(item);
        }
        this.db
          .prepare(
            `INSERT INTO ipo_meta (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
          )
          .run('enriched_snapshot_sig', fastSig, new Date().toISOString());
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        console.error('Failed to hydrate SEBI enriched profiles snapshot:', err);
      }
    } catch {
      return;
    }
  }

  close() {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Non-fatal on shutdown
    }
    try {
      this.db.close();
    } catch {
      // Already closed
    }
  }

  saveEnrichmentResult(item: ExtractedIpoEnrichment) {
    this.db.exec('BEGIN');
    try {
      this.saveEnrichmentResultInner(item);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private saveEnrichmentResultInner(item: ExtractedIpoEnrichment) {
    const issueRow = this.db
      .prepare('SELECT id, issuer_id, payload_json FROM ipo_issues WHERE id = ? OR slug = ?')
      .get(item.issueId, item.slug) as { id: string; issuer_id: string; payload_json: string } | undefined;
    if (!issueRow) return;

    const issueId = issueRow.id;
    const issuerId = issueRow.issuer_id;
    const issue = JSON.parse(issueRow.payload_json) as IpoIssue;

    // 1. Patch Issuer (preserve verified manual fields where extracted is null)
    const issuerRow = this.db
      .prepare('SELECT payload_json FROM ipo_issuers WHERE id = ?')
      .get(issuerId) as { payload_json: string } | undefined;
    if (issuerRow) {
      const issuer = JSON.parse(issuerRow.payload_json) as IpoIssuer;
      const p = item.issuerPatch;
      const nextIssuer: IpoIssuer = {
        ...issuer,
        cin: p.cin ?? issuer.cin,
        isin: p.isin ?? issuer.isin ?? null,
        sector:
          p.sector && !/unclassified/i.test(p.sector)
            ? p.sector
            : issuer.sector,
        industry:
          p.industry && !/awaiting|pending/i.test(p.industry)
            ? p.industry
            : issuer.industry,
        headquarters: p.headquarters ?? issuer.headquarters,
        foundedYear: p.foundedYear ?? issuer.foundedYear,
        websiteUrl: p.websiteUrl ?? issuer.websiteUrl,
        shortSummary:
          p.shortSummary && p.shortSummary.length > 60 && issueId.startsWith('sebi-')
            ? p.shortSummary
            : issuer.shortSummary,
        businessModel: {
          ...issuer.businessModel,
          whatItDoes: p.businessModel?.whatItDoes ?? issuer.businessModel.whatItDoes,
          revenueModel: p.businessModel?.revenueModel ?? issuer.businessModel.revenueModel,
          customerGroups: p.businessModel?.customerGroups ?? issuer.businessModel.customerGroups,
          geography: p.businessModel?.geography ?? issuer.businessModel.geography,
          keySegments:
            p.businessModel?.keySegments && p.businessModel.keySegments.length > 0
              ? p.businessModel.keySegments
              : issuer.businessModel.keySegments,
          operationalScale: p.businessModel?.operationalScale ?? issuer.businessModel.operationalScale,
          subsidiaries: p.businessModel?.subsidiaries ?? issuer.businessModel.subsidiaries,
          distributionModel: p.businessModel?.distributionModel ?? issuer.businessModel.distributionModel,
          industryPosition: p.businessModel?.industryPosition ?? issuer.businessModel.industryPosition,
          issuerClaimDisclosure:
            p.businessModel?.issuerClaimDisclosure ?? issuer.businessModel.issuerClaimDisclosure,
        },
        provenance: {
          ...issuer.provenance,
          sourceUrl: item.pdfUrl ?? item.sebiHtmlUrl ?? issuer.provenance.sourceUrl,
          documentVersion: item.docVersion || issuer.provenance.documentVersion,
          lastValidatedAt: item.researchProfile.lastExtractedAt ?? issuer.provenance.lastValidatedAt,
        },
      };
      this.db
        .prepare('UPDATE ipo_issuers SET sector = ?, industry = ?, payload_json = ? WHERE id = ?')
        .run(nextIssuer.sector, nextIssuer.industry, JSON.stringify(nextIssuer), issuerId);
    }

    // 2. Patch Issue (preserve verified confirmed dates / issue price / listing exchange fields)
    const ip = item.issuePatch;
    const nextIssue: IpoIssue = {
      ...issue,
      cin: ip.cin ?? issue.cin ?? null,
      isin: ip.isin ?? issue.isin ?? null,
      completeness: item.completeness,
      issueType: ip.issueType && ip.issueType !== 'Public Issue' ? ip.issueType : issue.issueType,
      priceBandLow: issue.priceBandLow ?? ip.priceBandLow ?? null,
      priceBandHigh: issue.priceBandHigh ?? ip.priceBandHigh ?? null,
      issuePrice: issue.issuePrice ?? ip.issuePrice ?? null,
      faceValue: issue.faceValue ?? ip.faceValue ?? null,
      lotSize: issue.lotSize ?? ip.lotSize ?? null,
      minApplicationAmount: issue.minApplicationAmount ?? ip.minApplicationAmount ?? null,
      totalIssueSizeCr: issue.totalIssueSizeCr ?? ip.totalIssueSizeCr ?? null,
      freshIssueCr: issue.freshIssueCr !== null ? issue.freshIssueCr : (ip.freshIssueCr ?? null),
      ofsCr: issue.ofsCr !== null ? issue.ofsCr : (ip.ofsCr ?? null),
      exchanges:
        ip.exchanges && ip.exchanges.length > 0 && issueId.startsWith('sebi-')
          ? ip.exchanges
          : issue.exchanges,
      leadManagers:
        ip.leadManagers && ip.leadManagers.length > 0
          ? ip.leadManagers
          : issue.leadManagers,
      registrarName: issue.registrarName ?? ip.registrarName ?? null,
      registrarUrl: issue.registrarUrl ?? ip.registrarUrl ?? null,
      issueSizeNote: ip.issueSizeNote ?? issue.issueSizeNote ?? null,
      dataStatus:
        item.completeness === 'research_complete' || item.completeness === 'financials_verified'
          ? 'verified'
          : issue.dataStatus,
    };
    this.db
      .prepare('UPDATE ipo_issues SET payload_json = ? WHERE id = ?')
      .run(JSON.stringify(nextIssue), issueId);

    // 3. Patch/Upsert Primary Authoritative Document & update ipo_filings pdf_url
    const docRows = this.db
      .prepare('SELECT id, payload_json FROM ipo_documents WHERE issue_id = ?')
      .all(issueId) as Array<{ id: string; payload_json: string }>;
    let matchedDoc = false;
    const updDoc = this.db.prepare('UPDATE ipo_documents SET payload_json = ? WHERE id = ?');
    for (const dr of docRows) {
      const doc = JSON.parse(dr.payload_json) as IpoDocument;
      if (doc.officialUrl === item.sebiHtmlUrl || (docRows.length === 1 && item.pdfUrl)) {
        const nextDoc: IpoDocument = {
          ...doc,
          officialUrl: item.sebiHtmlUrl,
          pdfUrl: item.documentPatch.pdfUrl ?? doc.pdfUrl ?? null,
          pageCount: item.documentPatch.pageCount ?? doc.pageCount ?? null,
          fileSizeBytes: item.documentPatch.fileSizeBytes ?? doc.fileSizeBytes ?? null,
          sha256: item.documentPatch.sha256 ?? doc.sha256 ?? null,
          extractionStatus: item.documentPatch.extractionStatus ?? doc.extractionStatus,
          isPrimaryAuthoritative: true,
        };
        updDoc.run(JSON.stringify(nextDoc), dr.id);
        matchedDoc = true;
      }
    }
    if (!matchedDoc) {
      const newDoc: IpoDocument = {
        id: `${issueId}-doc-primary`,
        issueId,
        docType: item.docType,
        title: `${nextIssue.displayName} — ${item.docType} (Official SEBI PDF)`,
        version: item.docVersion,
        filingDate: nextIssue.listingDate,
        officialUrl: item.sebiHtmlUrl,
        verificationStatus: item.pdfUrl ? 'verified' : 'unavailable',
        note: 'Resolved directly from official SEBI public issues filing page.',
        pdfUrl: item.pdfUrl,
        pageCount: item.pdfPageCount,
        fileSizeBytes: item.pdfBytes || null,
        sha256: item.pdfSha256,
        extractionStatus: item.documentPatch.extractionStatus ?? 'extracted',
        isPrimaryAuthoritative: true,
      };
      this.db
        .prepare('INSERT INTO ipo_documents (id, issue_id, payload_json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json')
        .run(newDoc.id, issueId, JSON.stringify(newDoc));
    }

    // Update/insert primary filing with resolved PDF URL
    if (item.pdfUrl) {
      const filRows = this.db
        .prepare('SELECT id, payload_json FROM ipo_filings WHERE issue_id = ?')
        .all(issueId) as Array<{ id: string; payload_json: string }>;
      let matchedFil = false;
      const updFil = this.db.prepare('UPDATE ipo_filings SET payload_json = ? WHERE id = ?');
      for (const fr of filRows) {
        const f = JSON.parse(fr.payload_json) as IpoFiling;
        if (f.sebiHtmlUrl === item.sebiHtmlUrl) {
          f.pdfUrl = item.pdfUrl;
          f.isFinalAuthoritative = item.docType === 'Final Prospectus';
          updFil.run(JSON.stringify(f), fr.id);
          matchedFil = true;
        }
      }
      if (!matchedFil) {
        const stage: IpoFiling['stage'] =
          item.docType === 'Final Prospectus' ? 'prospectus' : item.docType === 'RHP' ? 'rhp' : 'drhp';
        const fil: IpoFiling = {
          id: `fil-${issueId}-primary`,
          issueId,
          issuerId,
          stage,
          filingType: item.docType,
          filingDate: nextIssue.listingDate,
          title: `${nextIssue.displayName} — ${item.docType}`,
          sebiHtmlUrl: item.sebiHtmlUrl,
          pdfUrl: item.pdfUrl,
          documentVersion: item.docVersion,
          isFinalAuthoritative: stage === 'prospectus',
          dedupMethod: 'direct_sebi_url_verified',
          dedupConfidence: 'high',
          ambiguousMatchFlag: false,
          notes: 'Primary authoritative SEBI filing resolved and parsed.',
        };
        this.db
          .prepare(`
            INSERT INTO ipo_filings (id, issue_id, issuer_id, stage, filing_date, ambiguous_match_flag, payload_json)
            VALUES (?, ?, ?, ?, ?, 0, ?)
            ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json
          `)
          .run(fil.id, issueId, issuerId, fil.stage, fil.filingDate, JSON.stringify(fil));
      }
    }

    // 4. Replace extracted child collections only when extractor returned non-empty data
    if (item.businessSegments.length > 0) {
      this.db.prepare('DELETE FROM ipo_business_segments WHERE issue_id = ?').run(issueId);
      const segStmt = this.db.prepare('INSERT INTO ipo_business_segments (id, issue_id, payload_json) VALUES (?, ?, ?)');
      for (const s of item.businessSegments) segStmt.run(s.id, issueId, JSON.stringify({ ...s, issueId }));
    }

    if (item.financialPeriods.length > 0) {
      this.db.prepare('DELETE FROM ipo_financial_periods WHERE issue_id = ?').run(issueId);
      const finStmt = this.db.prepare('INSERT INTO ipo_financial_periods (id, issue_id, period_end_date, payload_json) VALUES (?, ?, ?, ?)');
      for (const f of item.financialPeriods) {
        finStmt.run(f.id, issueId, f.periodEndDate, JSON.stringify({ ...f, issueId }));
      }
    }

    if (item.financialMetrics.length > 0) {
      this.db.prepare('DELETE FROM ipo_financial_metrics WHERE issue_id = ?').run(issueId);
      const fmStmt = this.db.prepare('INSERT INTO ipo_financial_metrics (id, issue_id, period_id, metric_key, payload_json) VALUES (?, ?, ?, ?, ?)');
      for (const fm of item.financialMetrics) {
        fmStmt.run(fm.id, issueId, fm.periodId, fm.metricKey, JSON.stringify({ ...fm, issueId }));
      }
    }

    if (item.valuationMetrics.length > 0) {
      this.db.prepare('DELETE FROM ipo_valuation_metrics WHERE issue_id = ?').run(issueId);
      const vmStmt = this.db.prepare('INSERT INTO ipo_valuation_metrics (id, issue_id, metric_key, payload_json) VALUES (?, ?, ?, ?)');
      for (const vm of item.valuationMetrics) {
        vmStmt.run(vm.id, issueId, vm.metricKey, JSON.stringify({ ...vm, issueId }));
      }
    }

    if (item.useOfProceeds.length > 0) {
      this.db.prepare('DELETE FROM ipo_use_of_proceeds WHERE issue_id = ?').run(issueId);
      const uopStmt = this.db.prepare('INSERT INTO ipo_use_of_proceeds (id, issue_id, payload_json) VALUES (?, ?, ?)');
      for (const u of item.useOfProceeds) uopStmt.run(u.id, issueId, JSON.stringify({ ...u, issueId }));
    }

    if (item.riskFactors.length > 0) {
      this.db.prepare('DELETE FROM ipo_risk_factors WHERE issue_id = ?').run(issueId);
      const rfStmt = this.db.prepare('INSERT INTO ipo_risk_factors (id, issue_id, payload_json) VALUES (?, ?, ?)');
      for (const rf of item.riskFactors) rfStmt.run(rf.id, issueId, JSON.stringify({ ...rf, issueId }));
    }

    if (item.promoters.length > 0) {
      this.db.prepare('DELETE FROM ipo_promoters WHERE issue_id = ?').run(issueId);
      const prStmt = this.db.prepare('INSERT INTO ipo_promoters (id, issue_id, payload_json) VALUES (?, ?, ?)');
      for (const pr of item.promoters) prStmt.run(pr.id, issueId, JSON.stringify({ ...pr, issueId }));
    }

    if (item.otherDisclosures.length > 0) {
      this.db.prepare('DELETE FROM ipo_other_disclosures WHERE issue_id = ?').run(issueId);
      const odStmt = this.db.prepare('INSERT INTO ipo_other_disclosures (id, issue_id, category, payload_json) VALUES (?, ?, ?, ?)');
      for (const od of item.otherDisclosures) odStmt.run(od.id, issueId, od.category, JSON.stringify({ ...od, issueId }));
    }

    if (item.provenanceRecords.length > 0) {
      this.db.prepare('DELETE FROM ipo_data_provenance WHERE issue_id = ?').run(issueId);
      const pvStmt = this.db.prepare('INSERT INTO ipo_data_provenance (id, issue_id, entity_type, payload_json) VALUES (?, ?, ?, ?)');
      for (const pv of item.provenanceRecords) pvStmt.run(pv.id, issueId, pv.entityType, JSON.stringify({ ...pv, issueId }));
    }

    // 5. Upsert Research Profile
    const profile: IpoResearchProfile = {
      ...item.researchProfile,
      issueId,
      completeness: item.completeness,
    };
    this.db
      .prepare(`
        INSERT INTO ipo_research_profiles (issue_id, completeness, extraction_status, last_extracted_at, payload_json)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(issue_id) DO UPDATE SET
          completeness = excluded.completeness,
          extraction_status = excluded.extraction_status,
          last_extracted_at = excluded.last_extracted_at,
          payload_json = excluded.payload_json
      `)
      .run(issueId, profile.completeness, profile.extractionStatus, profile.lastExtractedAt, JSON.stringify(profile));
  }

  recordExtractionJob(job: Omit<IpoExtractionJob, 'id'>) {
    this.db
      .prepare(`
        INSERT INTO ipo_extraction_jobs (issue_id, filing_id, source_url, pdf_url, status, attempts, pages_parsed, error_message, started_at, finished_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        job.issueId,
        job.filingId,
        job.sourceUrl,
        job.pdfUrl,
        job.status,
        job.attempts,
        job.pagesParsed,
        job.errorMessage,
        job.startedAt,
        job.finishedAt
      );
  }

  getEnrichmentProgress(): IpoEnrichmentProgress {
    const filingCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_filings').get() as { c: number }).c;
    const issueCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_issues').get() as { c: number }).c;
    const issuerCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_issuers').get() as { c: number }).c;
    const docsLocated = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_documents').get() as { c: number }).c;
    const profileRows = this.db
      .prepare('SELECT completeness, extraction_status, last_extracted_at, payload_json FROM ipo_research_profiles')
      .all() as Array<{
        completeness: IpoResearchCompleteness;
        extraction_status: string;
        last_extracted_at: string | null;
        payload_json: string;
      }>;

    const byCompleteness: Record<IpoResearchCompleteness, number> = {
      metadata_only: 0,
      documents_available: 0,
      partially_enriched: 0,
      financials_verified: 0,
      research_complete: 0,
      manual_review_required: 0,
      source_unavailable: 0,
    };

    let totalDocumentsDownloaded = 0;
    let totalDocumentsParsed = 0;
    let failedExtractionCount = 0;
    let manualReviewCount = 0;
    let lastExtractionAt: string | null = null;

    for (const r of profileRows) {
      if (r.completeness in byCompleteness) byCompleteness[r.completeness] += 1;
      const p = JSON.parse(r.payload_json) as IpoResearchProfile;
      if (p.pdfUrlResolved) totalDocumentsDownloaded += 1;
      if (p.extractionStatus === 'extracted' || p.extractionStatus === 'partial') totalDocumentsParsed += 1;
      if (p.extractionStatus === 'failed' || p.extractionStatus === 'source_unavailable') failedExtractionCount += 1;
      if (p.completeness === 'manual_review_required') manualReviewCount += 1;
      if (p.lastExtractedAt && (!lastExtractionAt || p.lastExtractedAt > lastExtractionAt)) {
        lastExtractionAt = p.lastExtractedAt;
      }
    }

    const finCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_financial_periods').get() as { c: number }).c;
    const riskCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_risk_factors').get() as { c: number }).c;
    const uopCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_use_of_proceeds').get() as { c: number }).c;
    const prCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_promoters').get() as { c: number }).c;
    const odCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_other_disclosures').get() as { c: number }).c;
    const ambigCount = (this.db.prepare('SELECT COUNT(*) AS c FROM ipo_filings WHERE ambiguous_match_flag = 1').get() as { c: number }).c;

    const fyRows = this.db
      .prepare(`
        SELECT DISTINCT i.listing_year AS yr
        FROM ipo_issues i
        JOIN ipo_financial_periods fp ON fp.issue_id = i.id
        WHERE i.listing_year IS NOT NULL AND i.listing_year > 0
        ORDER BY i.listing_year DESC
      `)
      .all() as Array<{ yr: number }>;

    return {
      totalFilingRecords: Number(filingCount),
      totalUniqueIssues: Number(issueCount),
      totalUniqueIssuers: Number(issuerCount),
      totalDocumentsLocated: Number(docsLocated),
      totalDocumentsDownloaded,
      totalDocumentsParsed,
      totalFinancialPeriodsStored: Number(finCount),
      totalRiskFactorsStored: Number(riskCount),
      totalIssueObjectsStored: Number(uopCount),
      totalPromotersStored: Number(prCount),
      totalOtherDisclosuresStored: Number(odCount),
      byCompleteness,
      failedExtractionCount,
      manualReviewCount,
      ambiguousMatchesCount: Number(ambigCount),
      financialYearsCovered: fyRows.map((r) => String(r.yr)),
      lastExtractionAt,
    };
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
          COALESCE(i.listing_year, 0) AS yr,
          COUNT(*) AS total,
          SUM(CASE WHEN i.market_segment = 'mainboard' THEN 1 ELSE 0 END) AS mainboard,
          SUM(CASE WHEN i.market_segment = 'sme' THEN 1 ELSE 0 END) AS sme,
          SUM(CASE WHEN i.status IN ('listed', 'closed', 'allotment_pending', 'allotted') THEN 1 ELSE 0 END) AS prospectus_cnt,
          SUM(CASE WHEN i.status IN ('upcoming', 'open', 'dates_awaited', 'announced', 'rhp_filed') THEN 1 ELSE 0 END) AS rhp_cnt,
          SUM(CASE WHEN i.status = 'draft_filed' THEN 1 ELSE 0 END) AS drhp_cnt,
          SUM(CASE WHEN rp.completeness IN ('research_complete', 'financials_verified', 'partially_enriched') THEN 1 ELSE 0 END) AS enriched_cnt,
          SUM(CASE WHEN rp.completeness IN ('research_complete', 'financials_verified') THEN 1 ELSE 0 END) AS fin_verified_cnt
        FROM ipo_issues i
        LEFT JOIN ipo_research_profiles rp ON rp.issue_id = i.id
        WHERE i.listing_year IS NOT NULL AND i.listing_year > 0
        GROUP BY i.listing_year
        ORDER BY i.listing_year DESC
      `)
      .all() as Array<{
        yr: number;
        total: number;
        mainboard: number;
        sme: number;
        prospectus_cnt: number;
        rhp_cnt: number;
        drhp_cnt: number;
        enriched_cnt: number;
        fin_verified_cnt: number;
      }>;

    return rows.map((r) => ({
      year: Number(r.yr),
      total: Number(r.total),
      mainboard: Number(r.mainboard),
      sme: Number(r.sme),
      prospectusCount: Number(r.prospectus_cnt),
      rhpCount: Number(r.rhp_cnt),
      drhpCount: Number(r.drhp_cnt),
      enrichedCount: Number(r.enriched_cnt),
      financialsVerifiedCount: Number(r.fin_verified_cnt),
    }));
  }

  listAllIssuesWithMeta(): Array<{
    issue: IpoIssue;
    issuer: IpoIssuer;
    listingPerformance: IpoListingPerformance | null;
    financialCount: number;
    riskCount: number;
    docCount: number;
    filingCount: number;
    completeness: IpoResearchCompleteness;
    hasBusinessOverview: boolean;
    hasValuation: boolean;
    hasProceeds: boolean;
  }> {
    const rows = this.db
      .prepare(`
        SELECT
          i.payload_json AS issue_json,
          iss.payload_json AS issuer_json,
          lp.payload_json AS lp_json,
          rp.completeness AS rp_completeness,
          COALESCE(fc.cnt, 0) AS fin_cnt,
          COALESCE(rc.cnt, 0) AS risk_cnt,
          COALESCE(dc.cnt, 0) AS doc_cnt,
          COALESCE(flc.cnt, 0) AS fil_cnt,
          COALESCE(vmc.cnt, 0) AS val_cnt,
          COALESCE(uc.cnt, 0) AS uop_cnt
        FROM ipo_issues i
        JOIN ipo_issuers iss ON iss.id = i.issuer_id
        LEFT JOIN ipo_listing_performance lp ON lp.issue_id = i.id
        LEFT JOIN ipo_research_profiles rp ON rp.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_financial_periods GROUP BY issue_id) fc ON fc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_risk_factors GROUP BY issue_id) rc ON rc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_documents GROUP BY issue_id) dc ON dc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_filings GROUP BY issue_id) flc ON flc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_valuation_metrics GROUP BY issue_id) vmc ON vmc.issue_id = i.id
        LEFT JOIN (SELECT issue_id, COUNT(*) AS cnt FROM ipo_use_of_proceeds GROUP BY issue_id) uc ON uc.issue_id = i.id
        ORDER BY COALESCE(i.listing_date, i.open_date, i.id) DESC
      `)
      .all() as Array<{
        issue_json: string;
        issuer_json: string;
        lp_json: string | null;
        rp_completeness: IpoResearchCompleteness | null;
        fin_cnt: number;
        risk_cnt: number;
        doc_cnt: number;
        fil_cnt: number;
        val_cnt: number;
        uop_cnt: number;
      }>;

    return rows.map((r) => {
      const issue = JSON.parse(r.issue_json) as IpoIssue;
      const issuer = JSON.parse(r.issuer_json) as IpoIssuer;
      const completeness: IpoResearchCompleteness =
        r.rp_completeness ?? issue.completeness ?? (Number(r.doc_cnt) > 0 ? 'documents_available' : 'metadata_only');
      issue.completeness = completeness;
      return {
        issue,
        issuer,
        listingPerformance: r.lp_json ? (JSON.parse(r.lp_json) as IpoListingPerformance) : null,
        financialCount: Number(r.fin_cnt),
        riskCount: Number(r.risk_cnt),
        docCount: Number(r.doc_cnt),
        filingCount: Number(r.fil_cnt),
        completeness,
        hasBusinessOverview: Boolean(issuer.businessModel.whatItDoes),
        hasValuation: Number(r.val_cnt) > 0,
        hasProceeds: Number(r.uop_cnt) > 0,
      };
    });
  }

  getIssueBundleBySlug(slug: string): {
    issuer: IpoIssuer;
    issue: IpoIssue;
    filings: IpoFiling[];
    businessSegments: IpoBusinessSegment[];
    timeline: IpoTimelineEvent[];
    documents: IpoDocument[];
    financialPeriods: IpoFinancialPeriod[];
    financialMetrics: IpoFinancialMetric[];
    valuationMetrics: IpoValuationMetric[];
    useOfProceeds: IpoUseOfProceedsItem[];
    riskFactors: IpoRiskFactor[];
    promoters: IpoPromoterEntry[];
    otherDisclosures: IpoOtherDisclosure[];
    subscriptions: IpoSubscriptionSnapshot[];
    anchorAllocations: IpoAnchorAllocation[];
    allotmentInfo: IpoAllotmentInfo;
    listingPerformance: IpoListingPerformance | null;
    peers: IpoPeerEntry[];
    researchProfile: IpoResearchProfile | null;
    provenanceRecords: IpoDataProvenanceRecord[];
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
    const rpRow = this.db
      .prepare('SELECT payload_json FROM ipo_research_profiles WHERE issue_id = ?')
      .get(issue.id) as { payload_json: string } | undefined;

    const researchProfile = rpRow ? (JSON.parse(rpRow.payload_json) as IpoResearchProfile) : null;
    if (researchProfile) issue.completeness = researchProfile.completeness;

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
      filings: getMany<IpoFiling>('ipo_filings').sort((a, b) =>
        (b.filingDate ?? '').localeCompare(a.filingDate ?? '')
      ),
      businessSegments: getMany<IpoBusinessSegment>('ipo_business_segments'),
      timeline: getMany<IpoTimelineEvent>('ipo_timeline_events'),
      documents: getMany<IpoDocument>('ipo_documents'),
      financialPeriods: getMany<IpoFinancialPeriod>('ipo_financial_periods').sort((a, b) =>
        (b.periodEndDate ?? '').localeCompare(a.periodEndDate ?? '')
      ),
      financialMetrics: getMany<IpoFinancialMetric>('ipo_financial_metrics'),
      valuationMetrics: getMany<IpoValuationMetric>('ipo_valuation_metrics'),
      useOfProceeds: getMany<IpoUseOfProceedsItem>('ipo_use_of_proceeds'),
      riskFactors: getMany<IpoRiskFactor>('ipo_risk_factors'),
      promoters: getMany<IpoPromoterEntry>('ipo_promoters'),
      otherDisclosures: getMany<IpoOtherDisclosure>('ipo_other_disclosures'),
      subscriptions: getMany<IpoSubscriptionSnapshot>('ipo_subscription_snapshots'),
      anchorAllocations: getMany<IpoAnchorAllocation>('ipo_anchor_allocations'),
      allotmentInfo: allotRow ? (JSON.parse(allotRow.payload_json) as IpoAllotmentInfo) : fallbackAllotment,
      listingPerformance: lpRow ? (JSON.parse(lpRow.payload_json) as IpoListingPerformance) : null,
      peers: getMany<IpoPeerEntry>('ipo_peers'),
      researchProfile,
      provenanceRecords: getMany<IpoDataProvenanceRecord>('ipo_data_provenance'),
    };
  }
}

export const ipoStore = new IpoSqliteStore();
