import type { Request } from 'express';
import { NORTHMAN_ORGANIZATION_FACTS } from '../../src/data/aboutNorthManData.ts';
import {
  DATA_TIMESTAMPS,
  NORTHMAN_INDICES_SEED,
  REFERENCE_MARKET_TICKERS,
  RISKRAY_TAXONOMY,
} from '../../src/data/indicesData.ts';
import {
  COMPLETED_LEARNING_CONCEPTS,
  LEARNING_CATEGORIES,
  LEARNING_COVERAGE_MANIFEST,
  LEARNING_PATHS,
} from '../../src/data/learning/index.ts';
import {
  getCategoryMeta,
  getCompletedConceptBySlug,
  getRelatedConcepts,
  resolveLearningConceptId,
} from '../../src/utils/learningEngine.ts';
import { buildNewsArticleSlug, findNewsArticleBySlug } from '../../src/utils/newsSlug.ts';
import { isSafeHttpUrl } from '../../src/utils/northmanAiMath.ts';
import {
  buildNotFoundSeoMetadata,
  buildRouteSeoMetadata,
  getCanonicalSiteOrigin,
  isKnownAppRouteShape,
  isNoIndexPath,
  normalizeCanonicalPath,
  type RouteSeoMetadata,
} from '../../src/utils/seo.ts';
import type { IndexId } from '../../src/types/terminal.ts';
import { debtSecuritiesService } from './debtSecuritiesService.ts';
import { equityResearchService } from './equityResearchService.ts';
import { etfResearchService } from './etfResearchService.ts';
import { fixedIncomeService } from './fixedIncomeService.ts';
import { globalEquityService } from './globalEquityService.ts';
import { getIndianIndexDetail, getIndianIndexDirectory } from './indianIndexService.ts';
import { getIpoDetailBySlug } from './ipoService.ts';
import { mutualFundService } from './mutualFundService.ts';
import { fetchLiveRssNews } from './newsService.ts';
import { securityMaster } from './securityMaster.ts';
import { sharkLensService } from './sharkLensService.ts';
import {
  ensureEconomiaInitialized,
  getCountryDetail as getEconomiaCountryDetail,
} from './economia/economiaService.ts';
import {
  getGlobalTotals as getEconomiaGlobalTotals,
  getIndicatorById as getEconomiaIndicatorById,
  listCountries as listEconomiaCountries,
  listProviders as listEconomiaProviders,
  searchIndicators as searchEconomiaIndicators,
} from './economia/economiaStore.ts';

export interface SsrPagePayload {
  httpStatus: number;
  meta: RouteSeoMetadata;
  bodyHtml: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function fmtNum(val: number | null | undefined, digits = 2, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}${suffix}`;
}

function fmtSignedPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

function isValidPublicDomainUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(parsed.hostname)) return null;
    if (
      parsed.hostname.endsWith('.run.app') ||
      parsed.hostname.endsWith('.up.railway.app') ||
      parsed.hostname.endsWith('.vercel.app')
    ) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function resolvePublicOriginForServer(req?: Request): string {
  const configured =
    isValidPublicDomainUrl(process.env.VITE_SITE_URL) ||
    isValidPublicDomainUrl(process.env.APP_URL);

  const forwardedHostRaw = req?.headers['x-forwarded-host'];
  const forwardedHost = Array.isArray(forwardedHostRaw)
    ? forwardedHostRaw[0]
    : forwardedHostRaw;
  const candidateHost = (forwardedHost || req?.get('host') || '').split(',')[0].trim();
  const protoRaw = req?.headers['x-forwarded-proto'];
  const proto = (Array.isArray(protoRaw) ? protoRaw[0] : protoRaw || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = proto === 'http' ? 'http' : 'https';
  const validForwarded = candidateHost
    ? isValidPublicDomainUrl(`${safeProto}://${candidateHost}`)
    : null;

  if (configured) {
    if (validForwarded) {
      try {
        const confUrl = new URL(configured);
        const fwdUrl = new URL(validForwarded);
        if (
          fwdUrl.hostname === `www.${confUrl.hostname}` ||
          confUrl.hostname === `www.${fwdUrl.hostname}`
        ) {
          return validForwarded;
        }
      } catch {
        // Fallback to configured origin
      }
    }
    return configured;
  }

  if (validForwarded) return validForwarded;

  return getCanonicalSiteOrigin(undefined);
}

// Separate search/retrieval crawlers (allowed) from bulk model-training crawlers (disallowed)
export function buildRobotsTxt(origin: string): string {
  const privateDisallows = [
    'Disallow: /api/',
    'Disallow: /paper/',
    'Disallow: /ai',
    'Disallow: /portfolio',
    'Disallow: /watchlist',
    'Disallow: /settings',
  ];

  const blocks = [
    ['User-agent: Googlebot', 'Allow: /', ...privateDisallows],
    ['User-agent: Googlebot-Image', 'Allow: /', 'Disallow: /api/', 'Disallow: /paper/', 'Disallow: /settings'],
    ['User-agent: Bingbot', 'Allow: /', ...privateDisallows],
    ['User-agent: BingPreview', 'Allow: /', ...privateDisallows],
    ['User-agent: Applebot', 'Allow: /', ...privateDisallows],
    ['User-agent: OAI-SearchBot', 'Allow: /', ...privateDisallows],
    ['User-agent: ChatGPT-User', 'Allow: /', ...privateDisallows],
    ['User-agent: PerplexityBot', 'Allow: /', ...privateDisallows],
    ['User-agent: Claude-SearchBot', 'Allow: /', ...privateDisallows],
    ['User-agent: Claude-User', 'Allow: /', ...privateDisallows],
    ['User-agent: GPTBot', 'Disallow: /'],
    ['User-agent: CCBot', 'Disallow: /'],
    ['User-agent: Google-Extended', 'Disallow: /'],
    ['User-agent: anthropic-ai', 'Disallow: /'],
    ['User-agent: ClaudeBot', 'Disallow: /'],
    ['User-agent: *', 'Allow: /', 'Allow: /assets/', 'Allow: /llms.txt', 'Allow: /llms-full.txt', ...privateDisallows],
  ];

  return [
    ...blocks.map((lines) => lines.join('\n')),
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n\n');
}

function toIsoDateOnly(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toISOString().slice(0, 10);
}

export async function buildDynamicSitemapXml(origin: string): Promise<string> {
  const urls = new Map<string, { lastmod?: string }>();
  const indexSnapshotDate = toIsoDateOnly(DATA_TIMESTAMPS.referenceSnapshotIso);
  const registrationDate = '2026-12-09';

  const add = (path: string, lastmod?: string) => {
    const clean = path === '/' ? '/' : path.replace(/\/+$/, '');
    if (isNoIndexPath(clean)) return;
    if (!urls.has(clean)) {
      urls.set(clean, { lastmod: toIsoDateOnly(lastmod) });
    }
  };

  // Core Public Platform Routes (only verified lastmod dates; never fictional timestamps)
  add('/');
  add('/about', registrationDate);
  add('/founder', registrationDate);
  add('/markets');
  add('/news');
  add('/ipo');
  add('/ipo/upcoming');
  add('/ipo/calendar');
  add('/ipo/library');
  add('/ipo/subscription');
  add('/ipo/performance');
  add('/ipo/learning');
  add('/indices', indexSnapshotDate);
  add('/index/defense', indexSnapshotDate);
  add('/index/bank', indexSnapshotDate);
  add('/index/it', indexSnapshotDate);
  add('/research');
  add('/shark-lens');
  add('/analytics');
  add('/riskray');
  add('/asset-intelligence');
  add('/asset-intelligence/mutual-funds');
  add('/asset-intelligence/etfs');
  add('/asset-intelligence/debt');
  add('/asset-intelligence/fixed-income');
  add('/learning');
  add('/contact');
  add('/methodology');
  add('/editorial-standards');
  add('/privacy');
  add('/terms');
  add('/risk-disclosure');
  add('/legal');
  add('/legal/ai-disclosure');
  add('/legal/cookies');
  add('/legal/market-data');
  add('/legal/privacy-rights');
  add('/economia');
  add('/economia/countries');
  add('/economia/indicators');
  add('/economia/compare');
  add('/economia/rankings');
  add('/economia/developments');
  add('/economia/sources');

  // All Learning Academy Lessons
  for (const concept of COMPLETED_LEARNING_CONCEPTS) {
    add(`/learning/${encodeURIComponent(concept.slug)}`);
  }

  // Only include genuinely populated Economia country/indicator pages (observationsCount > 0)
  try {
    ensureEconomiaInitialized();
    const populatedCountries = listEconomiaCountries({ entityType: 'countries', sortBy: 'series' });
    for (const c of populatedCountries) {
      if (c.observationsCount > 0) {
        add(`/economia/countries/${encodeURIComponent(c.slug)}`);
      }
      if (urls.size >= 500) break;
    }
    const populatedIndicators = searchEconomiaIndicators({
      hasDataOnly: true,
      page: 1,
      pageSize: 60,
    });
    for (const item of populatedIndicators.results) {
      if (item.indicator.observationsCount > 0) {
        add(`/economia/indicators/${encodeURIComponent(item.indicator.id)}`);
      }
    }
  } catch {
    // Skip dynamic Economia entries gracefully if database is unavailable
  }

  // Indian Benchmark Indices, Global Benchmarks, Tracked Institutions & Multi-Asset Entities
  try {
    const [
      indianIdx,
      globalIdx,
      indiaStocks,
      globalStocks,
      mfDir,
      etfDir,
      debtDir,
      sharkOverview,
      newsFeed,
    ] = await withTimeout(
      Promise.all([
        getIndianIndexDirectory().catch(() => null),
        globalEquityService.getGlobalIndexDirectory().catch(() => null),
        securityMaster
          .queryUniverse({ page: 1, pageSize: 60, sortBy: 'marketCapCr', sortDir: 'desc' })
          .catch(() => null),
        globalEquityService
          .queryGlobalUniverse({ region: 'all', page: 1, pageSize: 40, sortBy: 'marketCap', sortDir: 'desc' })
          .catch(() => null),
        mutualFundService.queryDirectory({ page: 1, pageSize: 40 }).catch(() => null),
        etfResearchService.queryDirectory({ page: 1, pageSize: 40 }).catch(() => null),
        debtSecuritiesService.queryDirectory({ page: 1, pageSize: 40 }).catch(() => null),
        sharkLensService.getOverview().catch(() => null),
        fetchLiveRssNews().catch(() => null),
      ]),
      2500,
      [null, null, null, null, null, null, null, null, null]
    );

    for (const idx of indianIdx?.items ?? []) {
      add(`/markets/indices/${encodeURIComponent(idx.slug)}`);
    }
    for (const gIdx of globalIdx?.items ?? []) {
      add(`/global/indices/${encodeURIComponent(gIdx.id)}`);
    }
    for (const st of indiaStocks?.items ?? []) {
      add(`/stocks/${encodeURIComponent(st.nseSymbol || st.primarySymbol)}`);
    }
    for (const gst of globalStocks?.items ?? []) {
      add(`/global/stocks/${encodeURIComponent(gst.symbol)}`);
    }
    for (const mf of mfDir?.items ?? []) {
      add(`/asset-intelligence/mutual-funds/${encodeURIComponent(mf.schemeCode)}`);
    }
    for (const etf of etfDir?.items ?? []) {
      add(`/asset-intelligence/etfs/${encodeURIComponent(etf.symbol)}`);
    }
    for (const d of debtDir?.items ?? []) {
      add(`/asset-intelligence/debt/${encodeURIComponent(d.isin)}`);
    }
    for (const inst of sharkOverview?.us.institutionsTracked ?? []) {
      add(`/shark-lens/institutions/${encodeURIComponent(inst.id)}`, inst.latestReportPeriod ?? undefined);
    }
    for (const article of newsFeed?.articles.slice(0, 25) ?? []) {
      add(`/news/${encodeURIComponent(buildNewsArticleSlug(article))}`, article.publishedAt);
    }
  } catch {
    // Serve core & learning sitemap entries reliably even if optional caches fail
  }

  const urlNodes = Array.from(urls.entries())
    .slice(0, 49000)
    .map(([p, meta]) => {
      const loc = `${origin}${p === '/' ? '/' : p}`;
      return [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        meta.lastmod ? `    <lastmod>${escapeXml(meta.lastmod)}</lastmod>` : '',
        '  </url>',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlNodes,
    '</urlset>',
  ].join('\n');
}

function renderNavHeaderHtml(): string {
  return `<header style="border-bottom:1px solid #22262b;padding-bottom:16px;margin-bottom:24px">
    <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#00d084;margin-bottom:8px">
      NorthMan Analytics — Financial Intelligence Terminal &amp; Economia
    </div>
    <nav aria-label="Primary NorthMan Analytics Navigation" style="display:flex;flex-wrap:wrap;gap:12px;font-size:14px">
      <a href="/" style="color:#e8ecef">Overview</a>
      <a href="/economia" style="color:#e8ecef">Economia</a>
      <a href="/markets" style="color:#e8ecef">Markets</a>
      <a href="/indices" style="color:#e8ecef">Indices</a>
      <a href="/research" style="color:#e8ecef">Company Research</a>
      <a href="/asset-intelligence" style="color:#e8ecef">Asset Intelligence</a>
      <a href="/ipo" style="color:#e8ecef">IPO Centre</a>
      <a href="/shark-lens" style="color:#e8ecef">Shark Lens</a>
      <a href="/riskray" style="color:#e8ecef">RiskRay</a>
      <a href="/news" style="color:#e8ecef">Market News</a>
      <a href="/learning" style="color:#e8ecef">Learning Academy</a>
      <a href="/about" style="color:#e8ecef">About</a>
      <a href="/founder" style="color:#e8ecef">Founder</a>
    </nav>
  </header>`;
}

function renderFooterLinksHtml(): string {
  return `<footer style="border-top:1px solid #22262b;margin-top:32px;padding-top:16px;font-size:13px;color:#9da5ae">
    <nav aria-label="NorthMan Footer Navigation" style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:10px">
      <a href="/about" style="color:#9da5ae">About NorthMan</a>
      <a href="/founder" style="color:#9da5ae">Founder — Manas Shukla</a>
      <a href="/economia" style="color:#9da5ae">NorthMan Economia</a>
      <a href="/indices" style="color:#9da5ae">NorthMan Indices</a>
      <a href="/riskray" style="color:#9da5ae">RiskRay</a>
      <a href="/methodology" style="color:#9da5ae">Methodology</a>
      <a href="/editorial-standards" style="color:#9da5ae">Editorial Standards</a>
      <a href="/risk-disclosure" style="color:#9da5ae">Risk Disclosure</a>
      <a href="/privacy" style="color:#9da5ae">Privacy Policy</a>
      <a href="/terms" style="color:#9da5ae">Terms of Use</a>
      <a href="/contact" style="color:#9da5ae">Contact</a>
    </nav>
    <p style="margin:0">${escapeHtml(NORTHMAN_ORGANIZATION_FACTS.enterpriseName)} (${escapeHtml(NORTHMAN_ORGANIZATION_FACTS.udyamRegistrationNumber)}). Strictly informational and educational financial intelligence; not SEBI investment advice.</p>
  </footer>`;
}

function wrapSsrMain(bodyInner: string): string {
  return `<div data-seo-ssr="true">
  <main style="max-width:1040px;margin:0 auto;padding:24px">
    ${renderNavHeaderHtml()}
    ${bodyInner}
    ${renderFooterLinksHtml()}
  </main>
</div>`;
}

function renderIndexSummaryTable(
  heading: string,
  items: Array<{ label: string; value: string; sub?: string; href?: string }>
): string {
  const rows = items
    .map(
      (item) =>
        `<li>${
          item.href
            ? `<a href="${escapeHtml(item.href)}" style="color:#00d084">${escapeHtml(item.label)}</a>`
            : `<strong>${escapeHtml(item.label)}</strong>`
        }: ${escapeHtml(item.value)}${item.sub ? ` (${escapeHtml(item.sub)})` : ''}</li>`
    )
    .join('\n');
  return `<section style="margin:20px 0"><h2>${escapeHtml(heading)}</h2><ul>${rows}</ul></section>`;
}

function renderAboutHtml(): string {
  const facts = NORTHMAN_ORGANIZATION_FACTS;
  return wrapSsrMain(`
    <h1>About ${escapeHtml(facts.enterpriseName)}</h1>
    <p><strong>${escapeHtml(facts.tagline)}</strong> Multi-asset financial research, proprietary sector indices, institutional disclosure verification, RiskRay diagnostics, and video-first financial literacy.</p>
    <section id="founder" style="margin:20px 0">
      <h2>Founder &amp; Developer</h2>
      <p><strong>${escapeHtml(facts.founder.statement)}</strong></p>
      <p>${escapeHtml(facts.founder.summary)}</p>
      <p>Founder profile: <a href="/founder" style="color:#00d084">${escapeHtml(facts.websiteUrl)}/founder</a> · Official website: <a href="${escapeHtml(facts.websiteUrl)}" style="color:#00d084">${escapeHtml(facts.websiteUrl)}</a></p>
    </section>
    <section style="margin:20px 0">
      <h2>Verified MSME Udyam Registration</h2>
      <ul>
        <li><strong>Enterprise Name:</strong> ${escapeHtml(facts.enterpriseName)}</li>
        <li><strong>Founder:</strong> ${escapeHtml(facts.founder.name)} (${escapeHtml(facts.founder.role)})</li>
        <li><strong>Website:</strong> <a href="${escapeHtml(facts.websiteUrl)}" style="color:#00d084">${escapeHtml(facts.websiteUrl)}</a></li>
        <li><strong>Udyam Registration Number:</strong> ${escapeHtml(facts.udyamRegistrationNumber)}</li>
        <li><strong>Enterprise Type:</strong> ${escapeHtml(facts.enterpriseType)} (${escapeHtml(facts.classificationYear)})</li>
        <li><strong>Major Activity:</strong> ${escapeHtml(facts.majorActivity)}</li>
        <li><strong>Commencement Date:</strong> ${escapeHtml(facts.commencementDate)} | <strong>Registration Date:</strong> ${escapeHtml(facts.udyamRegistrationDate)}</li>
        <li><strong>Registered Location:</strong> ${escapeHtml(facts.registeredLocation.displayLine)}</li>
        <li><strong>Official Email:</strong> <a href="mailto:${escapeHtml(facts.officialEmail)}" style="color:#00d084">${escapeHtml(facts.officialEmail)}</a></li>
      </ul>
      <h3>NIC Activity Classifications</h3>
      <ul>
        ${facts.nicCodes.map((n) => `<li><strong>NIC ${escapeHtml(n.code)}:</strong> ${escapeHtml(n.description)}</li>`).join('\n')}
      </ul>
    </section>
    <section style="margin:20px 0">
      <h2>Platform Ecosystem &amp; Products</h2>
      <ul>
        <li><a href="/markets" style="color:#00d084">NorthMan Terminal — Indian &amp; Global Equity Monitor</a>: Listed NSE/BSE universe coverage alongside US, European, and Asian equity markets with dual-currency INR equivalents.</li>
        <li><a href="/economia" style="color:#00d084">NorthMan Economia — Global Economic Observatory</a>: Official macroeconomic indicators, country profiles, side-by-side comparisons, and rankings from World Bank, IMF, Eurostat, UN SDG, WHO GHO, ILOSTAT, and OECD (with credential-gated and planned sources labeled honestly).</li>
        <li><a href="/indices" style="color:#00d084">Proprietary Sector Indices</a>: NorthMan Defense Index (36 constituents), NorthMan Bank Index (18 constituents), and NorthMan IT Index (13 constituents) with constituent weights and benchmark comparisons.</li>
        <li><a href="/asset-intelligence" style="color:#00d084">Multi-Asset Intelligence</a>: AMFI Mutual Funds, Exchange-Traded Funds (Price vs iNAV), ISIN-level Debt Securities (exact DCF/YTM/Duration/DV01), and Sovereign Yield Curves.</li>
        <li><a href="/shark-lens" style="color:#00d084">Shark Lens Institutional Intelligence</a>: India FII/DII flows, exchange bulk/block deals, AMFI disclosures, and SEC Form 13F institutional holdings.</li>
        <li><a href="/ipo" style="color:#00d084">IPO Intelligence Centre</a>: Source-backed Indian Mainboard and SME IPO research linking to official SEBI, NSE, BSE, and registrar sources with zero grey-market (GMP) data.</li>
        <li><a href="/riskray" style="color:#00d084">RiskRay Diagnostics</a>: Three-layer multi-factor risk intelligence across equities, funds, ETFs, and fixed-income instruments.</li>
        <li><a href="/learning" style="color:#00d084">Learning Academy</a>: ${LEARNING_COVERAGE_MANIFEST.completedLessonsCount} structured financial lessons covering formulas, analogies, worked calculations, and risk interpretation.</li>
      </ul>
    </section>
    <section style="margin:20px 0">
      <h2>Regulatory &amp; Informational Boundary</h2>
      <p>${escapeHtml(facts.regulatoryBoundaryNote)}</p>
    </section>
  `);
}

function renderFounderHtml(): string {
  const facts = NORTHMAN_ORGANIZATION_FACTS;
  return wrapSsrMain(`
    <h1>${escapeHtml(facts.founder.name)}</h1>
    <p><strong>${escapeHtml(facts.founder.statement)}</strong></p>
    <p>${escapeHtml(facts.founder.summary)}</p>
    <section style="margin:20px 0">
      <h2>Verified Facts</h2>
      <ul>
        <li><strong>Founder:</strong> ${escapeHtml(facts.founder.name)}</li>
        <li><strong>Role:</strong> ${escapeHtml(facts.founder.role)}</li>
        <li><strong>Company / Platform:</strong> ${escapeHtml(facts.enterpriseName)}</li>
        <li><strong>Official Website:</strong> <a href="${escapeHtml(facts.websiteUrl)}" style="color:#00d084">${escapeHtml(facts.websiteUrl)}</a></li>
        <li><strong>About Page:</strong> <a href="/about" style="color:#00d084">${escapeHtml(facts.websiteUrl)}/about</a></li>
        <li><strong>Commencement Date:</strong> ${escapeHtml(facts.commencementDate)}</li>
        <li><strong>MSME Udyam Registration Number:</strong> ${escapeHtml(facts.udyamRegistrationNumber)}</li>
        <li><strong>Registered Location:</strong> ${escapeHtml(facts.registeredLocation.displayLine)}</li>
        <li><strong>Official Email:</strong> <a href="mailto:${escapeHtml(facts.officialEmail)}" style="color:#00d084">${escapeHtml(facts.officialEmail)}</a></li>
      </ul>
    </section>
    <section style="margin:20px 0">
      <h2>Regulatory &amp; Informational Boundary</h2>
      <p>${escapeHtml(facts.regulatoryBoundaryNote)}</p>
    </section>
  `);
}

function renderTrustLegalHtml(pathname: string, meta: RouteSeoMetadata): string {
  const facts = NORTHMAN_ORGANIZATION_FACTS;
  if (pathname === '/contact') {
    return wrapSsrMain(`
      <h1>Contact ${escapeHtml(facts.enterpriseName)}</h1>
      <p>${escapeHtml(meta.description)}</p>
      <ul>
        <li><strong>Official Email:</strong> <a href="mailto:${escapeHtml(facts.officialEmail)}" style="color:#00d084">${escapeHtml(facts.officialEmail)}</a></li>
        <li><strong>Registered Location:</strong> ${escapeHtml(facts.registeredLocation.displayLine)}</li>
        <li><strong>Udyam Registration Number:</strong> ${escapeHtml(facts.udyamRegistrationNumber)}</li>
      </ul>
      <p>NorthMan Analytics does not solicit client funds, manage portfolios, or provide personalized investment advisory services.</p>
    `);
  }

  if (pathname === '/methodology') {
    return wrapSsrMain(`
      <h1>Research &amp; Calculation Methodology</h1>
      <p>${escapeHtml(meta.description)}</p>
      <section><h2>1. NorthMan Proprietary Indices</h2><p>Defense, Bank, and IT benchmarks track curated NSE-listed sector constituents with transparent free-float and capped weightings, valuation multiples, and market-status disclosures.</p></section>
      <section><h2>2. Fixed Income &amp; Bond DCF Engine</h2><p>Debt valuations discount exact remaining coupon and principal cashflows using ACT/365, ACT/ACT, or 30/360 day-count conventions to calculate YTM, Macaulay and Modified Duration, Convexity, DV01, and parallel yield-shock scenarios.</p></section>
      <section><h2>3. Multi-Asset RiskRay &amp; Verification</h2><p>Every analytical score states its active factors, weights, observation dates, and unavailability rules without silent zero-substitution.</p></section>
    `);
  }

  if (pathname === '/editorial-standards') {
    return wrapSsrMain(`
      <h1>Editorial &amp; Data Integrity Standards</h1>
      <p>${escapeHtml(meta.description)}</p>
      <section><h2>1. Zero Fabricated Market Figures</h2><p>Missing fundamentals, institutional disclosures, credit ratings, or intraday iNAV ticks are explicitly marked UNAVAILABLE rather than replaced with placeholders or zeros.</p></section>
      <section><h2>2. Clear Provenance Status Taxonomy</h2><p>Every data widget labels freshness honestly across LIVE, DELAYED, HISTORICAL, DISCLOSED, CALCULATED, ESTIMATED, and UNAVAILABLE alongside source attribution.</p></section>
      <section><h2>3. Illustrative Educational Examples</h2><p>Worked numerical examples in the <a href="/learning" style="color:#00d084">Learning Academy</a> are labeled as illustrative scenarios rather than live issuer forecasts.</p></section>
    `);
  }

  if (pathname === '/risk-disclosure') {
    return wrapSsrMain(`
      <h1>Risk Disclosure</h1>
      <p>${escapeHtml(meta.description)}</p>
      <section><h2>1. Regulatory Classification</h2><p>${escapeHtml(facts.regulatoryBoundaryNote)}</p></section>
      <section><h2>2. Market &amp; Fixed-Income Risks</h2><p>Equities, mutual funds, ETFs, and fixed-income securities carry market price volatility, liquidity, credit-spread, and interest-rate duration risks.</p></section>
      <section><h2>3. Data Freshness &amp; Caching</h2><p>Market feeds may reflect delayed exchange prices or prior close snapshots depending on exchange hours and upstream feed availability.</p></section>
    `);
  }

  if (pathname === '/privacy') {
    return wrapSsrMain(`
      <h1>Privacy Policy</h1>
      <p>${escapeHtml(meta.description)}</p>
      <section><h2>1. Guest Research &amp; Local Preferences</h2><p>Public market research, asset intelligence, learning lessons, and proprietary indices work without login. Browser storage retains appearance preferences, watchlists, and guest workspace state.</p></section>
      <section><h2>2. Optional Google Sign-In &amp; Paper Trading</h2><p>If you choose Google Sign-In for Paper Trading or cloud preference sync, records are isolated per authenticated UID in Firebase and the simulator database.</p></section>
      <section><h2>3. Contact</h2><p>Privacy questions can be sent to <a href="mailto:${escapeHtml(facts.officialEmail)}" style="color:#00d084">${escapeHtml(facts.officialEmail)}</a>.</p></section>
    `);
  }

  if (pathname === '/legal') {
    return wrapSsrMain(`
      <h1>Legal &amp; Governance Center</h1>
      <p>${escapeHtml(meta.description)}</p>
      <ul>
        <li><a href="/terms">Terms of Use</a></li>
        <li><a href="/privacy">Privacy Policy</a></li>
        <li><a href="/risk-disclosure">Financial Information &amp; Risk Disclaimer</a></li>
        <li><a href="/legal/ai-disclosure">AI Use &amp; Limitations Disclosure</a></li>
        <li><a href="/legal/cookies">Cookies &amp; Browser Storage Policy</a></li>
        <li><a href="/legal/market-data">Market Data &amp; Third-Party Information Notice</a></li>
        <li><a href="/legal/privacy-rights">Privacy Rights &amp; Grievance Information</a></li>
      </ul>
    `);
  }

  if (pathname === '/legal/ai-disclosure') {
    return wrapSsrMain(`
      <h1>AI Use &amp; Limitations Disclosure</h1>
      <p>${escapeHtml(meta.description)}</p>
      <p>NorthMan AI routes queries across free-tier generative models (Google Gemini and optional Groq backup) with deterministic local Data Assist fallback when live AI services are unavailable.</p>
    `);
  }

  if (pathname === '/legal/cookies') {
    return wrapSsrMain(`
      <h1>Cookies &amp; Browser Storage Policy</h1>
      <p>${escapeHtml(meta.description)}</p>
      <p>NorthMan Analytics sets zero tracking or advertising cookies and uses localStorage, sessionStorage, Firebase SDK storage (when signed in), and Workbox PWA caches strictly for functional operation.</p>
    `);
  }

  if (pathname === '/legal/market-data') {
    return wrapSsrMain(`
      <h1>Market Data &amp; Third-Party Information Notice</h1>
      <p>${escapeHtml(meta.description)}</p>
      <p>Market feeds, AMFI NAVs, RBI/Treasury curves, SEC EDGAR filings, and RSS headlines remain the property of their respective sources and are labeled with honest freshness statuses.</p>
    `);
  }

  if (pathname === '/legal/privacy-rights') {
    return wrapSsrMain(`
      <h1>Privacy Rights &amp; Grievance Information</h1>
      <p>${escapeHtml(meta.description)}</p>
      <p>Contact <a href="mailto:${escapeHtml(facts.officialEmail)}">${escapeHtml(facts.officialEmail)}</a> for privacy inquiries, erasure requests, or grievances.</p>
    `);
  }

  return wrapSsrMain(`
    <h1>Terms of Use</h1>
    <p>${escapeHtml(meta.description)}</p>
    <section><h2>1. Informational &amp; Educational Scope</h2><p>NorthMan Analytics provides financial telemetry, calculators, RiskRay diagnostics, educational lessons, and research synthesis strictly for informational and educational study—not personalized investment, tax, or legal advice.</p></section>
    <section><h2>2. Paper Trading Simulator</h2><p>NorthMan Paper Trading operates exclusively on virtual capital with zero real-money execution.</p></section>
  `);
}

function renderLearningHubHtml(): string {
  const manifest = LEARNING_COVERAGE_MANIFEST;
  const categoriesHtml = LEARNING_CATEGORIES.map((cat) => {
    const lessons = COMPLETED_LEARNING_CONCEPTS.filter((c) => c.categoryId === cat.id);
    if (lessons.length === 0) return '';
    return `<section style="margin:22px 0">
      <h2>${escapeHtml(cat.title)} (${lessons.length})</h2>
      <p style="color:#9da5ae;margin-top:4px">${escapeHtml(cat.subtitle)}</p>
      <ul>
        ${lessons
          .map(
            (l) =>
              `<li><a href="/learning/${encodeURIComponent(l.slug)}" style="color:#00d084"><strong>${escapeHtml(l.title)}</strong></a> (${escapeHtml(l.difficulty)}): ${escapeHtml(l.shortMeaning)}</li>`
          )
          .join('\n')}
      </ul>
    </section>`;
  })
    .filter(Boolean)
    .join('\n');

  const pathsHtml = LEARNING_PATHS.map(
    (p) =>
      `<li><strong>${escapeHtml(p.title)}</strong> (${escapeHtml(p.difficulty)} — ${p.conceptSlugs.length} lessons): ${escapeHtml(p.description)}</li>`
  ).join('\n');

  return wrapSsrMain(`
    <h1>NorthMan Learning Academy — Financial Metrics, Ratios &amp; Concepts</h1>
    <p>Explore <strong>${manifest.completedLessonsCount} interactive visual finance lessons</strong> across ${manifest.categoryCount} subject areas—covering equity valuation multiples, profitability, cash-flow quality, technical indicators, mutual fund risk ratios, bond DCF math, Shark Lens disclosures, and RiskRay diagnostics.</p>
    <section style="margin:20px 0">
      <h2>Guided Learning Paths</h2>
      <ul>${pathsHtml}</ul>
    </section>
    ${categoriesHtml}
  `);
}

function renderLearningConceptHtml(slugInput: string): { html: string; found: boolean } {
  const direct = getCompletedConceptBySlug(slugInput);
  const resolvedSlug = direct?.slug ?? resolveLearningConceptId(slugInput);
  const concept = resolvedSlug ? getCompletedConceptBySlug(resolvedSlug) : undefined;
  if (!concept) {
    return { html: '', found: false };
  }

  const category = getCategoryMeta(concept.categoryId);
  const related = getRelatedConcepts(concept);

  const formulaVarsHtml = concept.formula.variables
    .map((v) => `<li><code>${escapeHtml(v.symbol)}</code>: ${escapeHtml(v.meaning)}</li>`)
    .join('\n');

  const stepsHtml = concept.example.steps
    .map(
      (st) =>
        `<li><strong>${escapeHtml(st.label)}:</strong> ${escapeHtml(st.detail)}${st.value ? ` — <strong>${escapeHtml(st.value)}</strong>` : ''}</li>`
    )
    .join('\n');

  const rangesHtml = concept.interpretation.ranges
    .map(
      (r) =>
        `<li><strong>${escapeHtml(r.label)} (${escapeHtml(r.condition)}):</strong> ${escapeHtml(r.meaning)}</li>`
    )
    .join('\n');

  const mistakesHtml = concept.mistakes.map((m) => `<li>${escapeHtml(m)}</li>`).join('\n');

  const scenesHtml = concept.videoScenes
    .map(
      (sc) =>
        `<li><strong>${escapeHtml(sc.title)}</strong> (${sc.durationSeconds}s): ${escapeHtml(sc.caption)} — ${escapeHtml(sc.narrationText)}</li>`
    )
    .join('\n');

  const usedOnHtml = concept.usedOnNorthMan
    .map(
      (u) =>
        `<li><a href="${escapeHtml(u.route)}" style="color:#00d084">${escapeHtml(u.module)}</a>: ${escapeHtml(u.note)}</li>`
    )
    .join('\n');

  const relatedHtml = related
    .map(
      (r) =>
        `<li><a href="/learning/${encodeURIComponent(r.slug)}" style="color:#00d084">${escapeHtml(r.title)}</a> — ${escapeHtml(r.shortMeaning)}</li>`
    )
    .join('\n');

  const html = wrapSsrMain(`
    <nav aria-label="Breadcrumb" style="font-size:13px;color:#9da5ae;margin-bottom:12px">
      <a href="/" style="color:#9da5ae">Home</a> / <a href="/learning" style="color:#9da5ae">Learning Academy</a> / <span>${escapeHtml(concept.title)}</span>
    </nav>
    <h1>${escapeHtml(concept.title)}</h1>
    <p style="font-size:13px;color:#00d084">Category: ${escapeHtml(category?.title ?? concept.categoryId)} | Difficulty: ${escapeHtml(concept.difficulty)} | Explainer Duration: ${concept.videoDurationSeconds}s</p>
    <p><strong>Short Meaning:</strong> ${escapeHtml(concept.shortMeaning)}</p>

    <section style="margin:20px 0">
      <h2>Formula &amp; Variables</h2>
      <p><strong>Expression:</strong> <code>${escapeHtml(concept.formula.expression)}</code> (Unit: ${escapeHtml(concept.formula.unit)})</p>
      ${concept.formula.note ? `<p>${escapeHtml(concept.formula.note)}</p>` : ''}
      <ul>${formulaVarsHtml}</ul>
    </section>

    <section style="margin:20px 0">
      <h2>Plain-English Business Analogy: ${escapeHtml(concept.analogy.title)}</h2>
      <p>${escapeHtml(concept.analogy.story)}</p>
    </section>

    <section style="margin:20px 0">
      <h2>Worked Calculation Example: ${escapeHtml(concept.example.title)}</h2>
      <p>${escapeHtml(concept.example.scenario)}</p>
      <ol>${stepsHtml}</ol>
      <p><strong>Key Takeaway:</strong> ${escapeHtml(concept.example.takeaway)}</p>
      <p style="font-size:13px;color:#9da5ae">${escapeHtml(concept.example.illustrativeNote)}</p>
    </section>

    <section style="margin:20px 0">
      <h2>How to Interpret</h2>
      <p>${escapeHtml(concept.interpretation.summary)}</p>
      <ul>${rangesHtml}</ul>
    </section>

    <section style="margin:20px 0">
      <h2>Common Analytical Mistakes</h2>
      <ul>${mistakesHtml}</ul>
    </section>

    <section style="margin:20px 0">
      <h2>Visual Video Lesson Walkthrough (${escapeHtml(concept.videoTitle)})</h2>
      <ol>${scenesHtml}</ol>
    </section>

    <section style="margin:20px 0">
      <h2>Where ${escapeHtml(concept.title)} Appears on NorthMan Analytics</h2>
      <ul>${usedOnHtml}</ul>
    </section>

    ${
      related.length > 0
        ? `<section style="margin:20px 0"><h2>Related Financial Lessons</h2><ul>${relatedHtml}</ul></section>`
        : ''
    }
  `);

  return { html, found: true };
}

function renderRiskRayHtml(): string {
  const layers = ['Universal', 'Conditional', 'Industry-Specific'] as const;
  const sections = layers
    .map((layer) => {
      const nodes = RISKRAY_TAXONOMY.filter((n) => n.layer === layer);
      return `<section style="margin:20px 0">
        <h2>${escapeHtml(layer)} Risk Layer</h2>
        <ul>
          ${nodes
            .map(
              (node) =>
                `<li><strong>${escapeHtml(node.name)}</strong> (${escapeHtml(node.category)}): ${escapeHtml(node.description)} Applies to: ${escapeHtml(node.applicableSectors.join(', '))}. Evidence: ${escapeHtml(node.evidenceSources.join(', '))}.</li>`
            )
            .join('\n')}
        </ul>
      </section>`;
    })
    .join('\n');

  return wrapSsrMain(`
    <h1>RiskRay — Multi-Asset Risk Intelligence Framework</h1>
    <p>RiskRay evaluates financial integrity, balance-sheet solvency, corporate governance, market concentration, volatility, credit spread, and interest-rate duration risks using documented financial filings and deterministic rules.</p>
    ${sections}
    <section style="margin:20px 0">
      <h2>Multi-Asset RiskRay Coverage</h2>
      <ul>
        <li><a href="/asset-intelligence/mutual-funds" style="color:#00d084">Mutual Funds RiskRay</a>: Annualized volatility, maximum drawdown, Sharpe &amp; Sortino ratios, beta, and downside capture.</li>
        <li><a href="/asset-intelligence/etfs" style="color:#00d084">ETF RiskRay</a>: Tracking error, price-to-iNAV spread dispersion, and secondary-market turnover liquidity.</li>
        <li><a href="/asset-intelligence/debt" style="color:#00d084">Corporate Bond &amp; Sovereign Debt RiskRay</a>: Modified duration sensitivity, credit rating cushion, spread over sovereign tenor, and issuer leverage.</li>
        <li><a href="/learning/riskray-framework" style="color:#00d084">Learn the RiskRay Framework</a>: Complete walkthrough of weighted scoring and unavailability honesty.</li>
      </ul>
    </section>
  `);
}

function renderProprietaryIndicesHtml(forcedId?: IndexId): string {
  const ids: IndexId[] = forcedId ? [forcedId] : ['defense', 'bank', 'it'];
  const blocks = ids
    .map((id) => {
      const idx = NORTHMAN_INDICES_SEED[id];
      const topConstituents = idx.constituents
        .slice(0, 12)
        .map(
          (c) =>
            `<li><a href="/stocks/${encodeURIComponent(c.symbol)}" style="color:#00d084">${escapeHtml(c.symbol)}</a> (${escapeHtml(c.name)}): ₹${fmtNum(c.price)} | Weight ${fmtNum(c.weight, 2, '%')} | P/E ${fmtNum(c.pe, 1, 'x')}</li>`
        )
        .join('\n');
      return `<section style="margin:22px 0">
        <h2><a href="/index/${escapeHtml(idx.id)}" style="color:#00d084">${escapeHtml(idx.name)}</a> — ${fmtNum(idx.value)} (${fmtSignedPct(idx.changePercent)})</h2>
        <p>${escapeHtml(idx.description)}</p>
        <p>Constituents: ${idx.constituentCount} | Index P/E: ${fmtNum(idx.indexPE, 1, 'x')} | Weighting: ${escapeHtml(idx.weightingMethod)} | 1Y Alpha vs ${escapeHtml(idx.benchmarkName)}: ${fmtSignedPct(idx.benchmarkAlpha1Y)}</p>
        <ul>${topConstituents}</ul>
      </section>`;
    })
    .join('\n');

  return wrapSsrMain(`
    <h1>${forcedId ? escapeHtml(NORTHMAN_INDICES_SEED[forcedId].name) : 'NorthMan Proprietary Sector Indices'}</h1>
    <p>Transparent rules-based benchmarks tracking Indian Aerospace &amp; Defence, Banking &amp; Financial Services, and Information Technology leaders.</p>
    ${blocks}
    <p><a href="/analytics" style="color:#00d084">Open Index &amp; Valuation Attribution Analytics</a></p>
  `);
}

async function renderHomeOverviewHtml(): Promise<string> {
  const indiaOverview = await withTimeout(
    equityResearchService.getIndianMarketOverview(),
    1500,
    null
  );

  const indexBlocks = (['defense', 'bank', 'it'] as IndexId[]).map((id) => {
    const idx = NORTHMAN_INDICES_SEED[id];
    return {
      label: idx.name,
      value: `${fmtNum(idx.value)} (${fmtSignedPct(idx.changePercent)})`,
      sub: `${idx.constituentCount} constituents · P/E ${fmtNum(idx.indexPE, 1, 'x')}`,
      href: `/index/${idx.id}`,
    };
  });

  const benchmarkItems =
    indiaOverview && indiaOverview.headlineIndices.length > 0
      ? indiaOverview.headlineIndices.slice(0, 6).map((b) => ({
          label: b.name,
          value: `${fmtNum(b.price)} (${fmtSignedPct(b.changePercent)})`,
          sub: b.status,
          href: '/markets',
        }))
      : REFERENCE_MARKET_TICKERS.map((t) => ({
          label: `${t.symbol} (${t.region})`,
          value: `${fmtNum(t.value)} (${fmtSignedPct(t.changePercent)})`,
          sub: t.status,
          href: '/markets',
        }));

  const featuredLessons = COMPLETED_LEARNING_CONCEPTS.slice(0, 12).map((c) => ({
    label: c.title,
    value: c.shortMeaning,
    sub: c.difficulty,
    href: `/learning/${encodeURIComponent(c.slug)}`,
  }));

  return wrapSsrMain(`
    <h1>NorthMan Analytics — Financial Research &amp; Multi-Asset Intelligence Terminal</h1>
    <p>Institutional-grade equity research across Indian (NSE/BSE) and global markets, proprietary sector indices, AMFI mutual funds, ETFs, ISIN-level debt securities, Shark Lens institutional disclosures, RiskRay diagnostics, and ${LEARNING_COVERAGE_MANIFEST.completedLessonsCount} interactive financial lessons.</p>
    ${renderIndexSummaryTable('NorthMan Proprietary Sector Indices', indexBlocks)}
    ${renderIndexSummaryTable('Benchmark Market Pulse', benchmarkItems)}
    <section style="margin:20px 0">
      <h2>Core Products &amp; Research Workspaces</h2>
      <ul>
        <li><a href="/economia" style="color:#00d084">NorthMan Economia</a> — Global economic observatory indexing official World Bank, IMF, Eurostat, UN SDG, WHO GHO, ILOSTAT, and OECD indicators, country profiles, comparisons, and rankings.</li>
        <li><a href="/markets" style="color:#00d084">Indian &amp; Global Markets</a> — Equities, sector performance, benchmarks, and market breadth.</li>
        <li><a href="/research" style="color:#00d084">Company Research Screener</a> — Financial statements, capital efficiency (ROE/ROCE), and peer valuation comparisons.</li>
        <li><a href="/asset-intelligence" style="color:#00d084">Multi-Asset Intelligence</a> — <a href="/asset-intelligence/mutual-funds" style="color:#00d084">Mutual Funds</a>, <a href="/asset-intelligence/etfs" style="color:#00d084">ETFs</a>, <a href="/asset-intelligence/debt" style="color:#00d084">Debt ISINs</a>, and <a href="/asset-intelligence/fixed-income" style="color:#00d084">Fixed Income Yield Curves</a>.</li>
        <li><a href="/ipo" style="color:#00d084">IPO Intelligence Centre</a> — Source-backed Indian Mainboard and SME IPO dossiers linked to official SEBI, NSE, BSE, and registrar sources.</li>
        <li><a href="/shark-lens" style="color:#00d084">Shark Lens Institutional Tracker</a> — FII/DII flows, exchange bulk/block deals, AMFI disclosures, and SEC Form 13F filings.</li>
        <li><a href="/riskray" style="color:#00d084">RiskRay Risk Intelligence</a> — Multi-layer financial integrity, balance sheet, and duration risk decomposition.</li>
        <li><a href="/news" style="color:#00d084">Categorized Market News</a> — Live RSS headlines across Indian markets, economy, and companies.</li>
        <li><a href="/about" style="color:#00d084">About NorthMan Analytics</a> — Mission, product ecosystem, methodology transparency, and Udyam registration (${escapeHtml(NORTHMAN_ORGANIZATION_FACTS.udyamRegistrationNumber)}).</li>
      </ul>
    </section>
    ${renderIndexSummaryTable('Featured Learning Academy Lessons', featuredLessons)}
  `);
}

async function renderMarketsHtml(): Promise<string> {
  const [indiaOverview, globalOverview, indianDir, globalDir] = await Promise.all([
    withTimeout(equityResearchService.getIndianMarketOverview(), 1800, null),
    withTimeout(globalEquityService.getGlobalOverview('all'), 1800, null),
    withTimeout(getIndianIndexDirectory(), 1500, null),
    withTimeout(globalEquityService.getGlobalIndexDirectory(), 1500, null),
  ]);

  const indiaBench =
    indiaOverview?.headlineIndices.map((b) => ({
      label: b.name,
      value: `${fmtNum(b.price)} (${fmtSignedPct(b.changePercent)})`,
      href: '/indices',
    })) ??
    REFERENCE_MARKET_TICKERS.filter((t) => t.region === 'India').map((t) => ({
      label: t.name,
      value: `${fmtNum(t.value)} (${fmtSignedPct(t.changePercent)})`,
      href: '/indices',
    }));

  const globalBench =
    globalOverview?.benchmarks.slice(0, 10).map((b) => ({
      label: `${b.name} (${b.country})`,
      value: `${fmtNum(b.value)} ${b.currency} (${fmtSignedPct(b.changePercent)})`,
      href: `/global/indices/${encodeURIComponent(b.id)}`,
    })) ??
    REFERENCE_MARKET_TICKERS.filter((t) => t.region === 'Global').map((t) => ({
      label: t.name,
      value: `${fmtNum(t.value)} (${fmtSignedPct(t.changePercent)})`,
      href: '/markets',
    }));

  const topGainers = (indiaOverview?.topGainers ?? []).slice(0, 10).map((s) => ({
    label: `${s.primarySymbol} — ${s.name}`,
    value: `₹${fmtNum(s.price)} (${fmtSignedPct(s.changePercent)})`,
    sub: s.sector,
    href: `/stocks/${encodeURIComponent(s.nseSymbol || s.primarySymbol)}`,
  }));

  const topSectors = (indiaOverview?.sectorPerformance ?? []).slice(0, 12).map((sec) => ({
    label: sec.sector,
    value: `${fmtSignedPct(sec.changePercent)}`,
    sub: `${sec.totalListedCount} listed companies`,
    href: `/markets/industries/${encodeURIComponent(sec.slug)}`,
  }));

  const idxLinks = (indianDir?.items ?? []).slice(0, 15).map((idx) => ({
    label: `${idx.name} (${idx.exchange})`,
    value: idx.lastValue !== null ? fmtNum(idx.lastValue) : 'Index Overview',
    sub: idx.category,
    href: `/markets/indices/${encodeURIComponent(idx.slug)}`,
  }));

  const gIdxLinks = (globalDir?.items ?? []).slice(0, 12).map((g) => ({
    label: `${g.name} (${g.country})`,
    value: g.value !== null ? fmtNum(g.value) : 'Benchmark Overview',
    href: `/global/indices/${encodeURIComponent(g.id)}`,
  }));

  return wrapSsrMain(`
    <h1>Indian &amp; Global Market Monitor</h1>
    <p>${
      indiaOverview
        ? `Tracking ${indiaOverview.universeStats.totalListedCompanies.toLocaleString('en-IN')} Indian listed companies (${indiaOverview.universeStats.nseListedCount.toLocaleString('en-IN')} NSE, ${indiaOverview.universeStats.bseListedCount.toLocaleString('en-IN')} BSE) alongside US, European, and Asian equity benchmarks.`
        : 'Track Indian NSE/BSE equities, broader indices, sector heatmaps, and international benchmarks across North America, Europe, and Asia.'
    }</p>
    ${renderIndexSummaryTable('Indian Headline Benchmarks', indiaBench)}
    ${renderIndexSummaryTable('Global Equity Benchmarks', globalBench)}
    ${topGainers.length > 0 ? renderIndexSummaryTable('Leading Indian Market Movers', topGainers) : ''}
    ${topSectors.length > 0 ? renderIndexSummaryTable('Sector Performance', topSectors) : ''}
    ${idxLinks.length > 0 ? renderIndexSummaryTable('Indian Index Directory', idxLinks) : ''}
    ${gIdxLinks.length > 0 ? renderIndexSummaryTable('Global Index Directory', gIdxLinks) : ''}
  `);
}

async function renderNewsHtml(): Promise<string> {
  const feed = await withTimeout(fetchLiveRssNews(), 1800, null);
  const articles = feed?.articles.slice(0, 20) ?? [];
  const itemsHtml =
    articles.length > 0
      ? `<ul>${articles
          .map((a) => {
            const internalHref = `/news/${encodeURIComponent(buildNewsArticleSlug(a))}`;
            const externalSourceLink = isSafeHttpUrl(a.url)
              ? ` · <a href="${escapeHtml(a.url)}" rel="noopener noreferrer" style="color:#9da5ae">Source</a>`
              : '';
            return `<li style="margin-bottom:12px"><a href="${internalHref}" style="color:#00d084"><strong>${escapeHtml(a.title)}</strong></a><br /><span style="font-size:13px;color:#9da5ae">${escapeHtml(a.source)} · ${escapeHtml(a.category)} · ${escapeHtml(a.publishedAt)}${externalSourceLink}</span><br /><span>${escapeHtml(a.summary)}</span></li>`;
          })
          .join('\n')}</ul>`
      : '<p>Live RSS news feeds refresh continuously across Indian markets, macroeconomics, banking, defence, and IT. Open the interactive terminal to reload fresh articles.</p>';

  return wrapSsrMain(`
    <h1>Market News — Financial &amp; Macroeconomic Headlines</h1>
    <p>Categorized financial news aggregated from verified public RSS feeds across Indian equities, corporate developments, and economic policy.</p>
    <section style="margin:20px 0">
      <h2>Latest Headlines</h2>
      ${itemsHtml}
    </section>
  `);
}

async function renderResearchDirectoryHtml(): Promise<string> {
  await withTimeout(
    Promise.all([securityMaster.ensureInitialized(), globalEquityService.ensureInitialized()]),
    1800,
    [undefined, undefined]
  );

  const [inUni, glUni] = await Promise.all([
    withTimeout(
      securityMaster.queryUniverse({ page: 1, pageSize: 20, sortBy: 'marketCapCr', sortDir: 'desc' }),
      1200,
      null
    ),
    withTimeout(
      globalEquityService.queryGlobalUniverse({ region: 'all', page: 1, pageSize: 20, sortBy: 'marketCap', sortDir: 'desc' }),
      1200,
      null
    ),
  ]);

  const indiaItems = (inUni?.items ?? []).map((s) => ({
    label: `${s.primarySymbol} — ${s.name}`,
    value: s.price !== null ? `₹${fmtNum(s.price)} (${fmtSignedPct(s.changePercent)})` : s.industry,
    sub: s.sector,
    href: `/stocks/${encodeURIComponent(s.nseSymbol || s.primarySymbol)}`,
  }));

  const globalItems = (glUni?.items ?? []).map((s) => ({
    label: `${s.symbol} — ${s.name}`,
    value: s.price !== null ? `${fmtNum(s.price)} ${s.currency}` : s.country,
    sub: s.sector,
    href: `/global/stocks/${encodeURIComponent(s.symbol)}`,
  }));

  return wrapSsrMain(`
    <h1>Company Research — Multi-Market Equity Screener &amp; Fundamentals</h1>
    <p>Screen Indian NSE/BSE stocks (${(inUni?.totalInUniverse ?? 0).toLocaleString('en-IN')} securities indexed) and international equities (${(glUni?.totalInUniverse ?? 0).toLocaleString('en-IN')} securities indexed) by valuation multiples, ROE/ROCE, leverage, and sector classification.</p>
    ${indiaItems.length > 0 ? renderIndexSummaryTable('Indian Listed Equities', indiaItems) : ''}
    ${globalItems.length > 0 ? renderIndexSummaryTable('Global Listed Equities', globalItems) : ''}
  `);
}

async function renderSharkLensHtml(): Promise<string> {
  const overview = await withTimeout(sharkLensService.getOverview(), 1800, null);
  if (!overview) {
    return wrapSsrMain(`
      <h1>Shark Lens — Institutional Disclosures, FII/DII Flows &amp; 13F Filings</h1>
      <p>Track publicly disclosed institutional capital activity across India (NSE/BSE FII/DII daily cash flows, bulk and block deals, AMFI mutual fund snapshots) and the US (SEC Form 13F institutional holdings and Form 4 filings).</p>
    `);
  }

  const instLinks = overview.us.institutionsTracked.map((inst) => ({
    label: inst.name,
    value: `${inst.investorCategory} (${inst.availabilityStatus})`,
    sub: inst.latestReportPeriod ? `Latest period: ${inst.latestReportPeriod}` : undefined,
    href: `/shark-lens/institutions/${encodeURIComponent(inst.id)}`,
  }));

  const flows = overview.india.fiiDiiRows.slice(0, 6).map((f) => ({
    label: `${f.category} (${f.date})`,
    value: `Net ${f.netValueCr !== null ? `${fmtNum(f.netValueCr)} Cr` : 'Unavailable'}`,
    sub: f.sourceName,
  }));

  const consensusItems = overview.consensus.slice(0, 12).map((c) => ({
    label: `${c.symbol} — ${c.companyName}`,
    value: c.direction,
    sub: `${c.bullishInstitutionsCount} accumulating / ${c.bearishInstitutionsCount} reducing`,
    href: c.market === 'India' ? `/stocks/${encodeURIComponent(c.symbol)}` : `/global/stocks/${encodeURIComponent(c.symbol)}`,
  }));

  return wrapSsrMain(`
    <h1>Shark Lens — Institutional Disclosures, FII/DII Flows &amp; Bulk Deals</h1>
    <p>Evidence-classified institutional intelligence separating confirmed exchange transactions, periodic SEC Form 13F holdings, and aggregate FII/DII cash flows. AMFI snapshot tracks ${overview.india.amfi.totalSchemesParsed.toLocaleString('en-IN')} schemes across ${overview.india.amfi.totalAmcCount} AMCs.</p>
    ${flows.length > 0 ? renderIndexSummaryTable('India FII / DII Cash Market Flows', flows) : ''}
    ${instLinks.length > 0 ? renderIndexSummaryTable('Tracked Institutional Filers (SEC Form 13F)', instLinks) : ''}
    ${consensusItems.length > 0 ? renderIndexSummaryTable('Derived Institutional Consensus Signals', consensusItems) : ''}
    <section style="margin:20px 0">
      <h2>Global Regulatory Filing Coverage</h2>
      <ul>
        ${overview.globalSources
          .map(
            (g) =>
              `<li><strong>${escapeHtml(g.country)} (${escapeHtml(g.regulator)}):</strong> ${escapeHtml(g.primaryFilings)} — ${escapeHtml(g.reportingFrequency)} (Typical lag: ${escapeHtml(g.typicalFilingLag)})</li>`
          )
          .join('\n')}
      </ul>
    </section>
  `);
}

async function renderAssetIntelligenceOverviewHtml(): Promise<string> {
  await withTimeout(
    Promise.all([
      mutualFundService.ensureInitialized(),
      etfResearchService.ensureInitialized(),
      debtSecuritiesService.ensureInitialized(),
    ]),
    1800,
    [undefined, undefined, undefined]
  );

  const [mfDir, etfDir, debtDir, fixedIncome] = await Promise.all([
    withTimeout(mutualFundService.queryDirectory({ page: 1, pageSize: 10 }), 1200, null),
    withTimeout(etfResearchService.queryDirectory({ page: 1, pageSize: 10 }), 1200, null),
    withTimeout(debtSecuritiesService.queryDirectory({ page: 1, pageSize: 10 }), 1200, null),
    withTimeout(fixedIncomeService.getFixedIncomeAnalytics(), 1200, null),
  ]);

  const mfLinks = (mfDir?.items ?? []).map((m) => ({
    label: `${m.schemeName} (${m.amcName})`,
    value: m.nav !== null ? `NAV ₹${fmtNum(m.nav)}` : m.sebiCategory,
    href: `/asset-intelligence/mutual-funds/${encodeURIComponent(m.schemeCode)}`,
  }));

  const etfLinks = (etfDir?.items ?? []).map((e) => ({
    label: `${e.symbol} — ${e.name}`,
    value: e.marketPrice !== null ? `₹${fmtNum(e.marketPrice)}` : e.category,
    href: `/asset-intelligence/etfs/${encodeURIComponent(e.symbol)}`,
  }));

  const debtLinks = (debtDir?.items ?? []).map((d) => ({
    label: `${d.isin} — ${d.name}`,
    value: d.indicativeYtmPct !== null ? `YTM ${fmtNum(d.indicativeYtmPct, 2, '%')}` : d.category,
    sub: d.creditRating ?? d.category,
    href: `/asset-intelligence/debt/${encodeURIComponent(d.isin)}`,
  }));

  return wrapSsrMain(`
    <h1>Multi-Asset Intelligence — Mutual Funds, ETFs, Debt ISINs &amp; Yield Curves</h1>
    <p>Unified institutional workspace spanning Indian Mutual Funds, secondary-market ETFs, G-Secs / SDLs / T-Bills / Corporate NCDs, and India/US sovereign yield curves.</p>
    <section style="margin:20px 0">
      <h2>Asset Class Hubs</h2>
      <ul>
        <li><a href="/asset-intelligence/mutual-funds" style="color:#00d084">Mutual Fund Screener</a> — AMFI scheme directory, rolling returns, Sharpe/Sortino, max drawdown, and benchmark capture.</li>
        <li><a href="/asset-intelligence/etfs" style="color:#00d084">ETF Intelligence</a> — Market price vs official AMFI NAV spread, tracking difference, and tracking error.</li>
        <li><a href="/asset-intelligence/debt" style="color:#00d084">Debt Securities (ISIN DCF)</a> — Cashflow schedules, exact YTM, Macaulay &amp; Modified Duration, Convexity, and DV01 shocks.</li>
        <li><a href="/asset-intelligence/fixed-income" style="color:#00d084">Fixed Income &amp; Sovereign Yield Curves</a> — ${
          fixedIncome
            ? `India G-Sec curve (${fixedIncome.indiaCurve.curveShape}), US Treasury curve (${fixedIncome.usTreasuryCurve.curveShape}), and ${fixedIncome.debtMarketHighlights.totalIsinsIndexed} indexed debt ISINs.`
            : 'India G-Sec & US Treasury yield curves, 2s10s spreads, and RBI policy corridor metrics.'
        }</li>
      </ul>
    </section>
    ${mfLinks.length > 0 ? renderIndexSummaryTable('Featured Mutual Fund Schemes', mfLinks) : ''}
    ${etfLinks.length > 0 ? renderIndexSummaryTable('Featured Exchange-Traded Funds', etfLinks) : ''}
    ${debtLinks.length > 0 ? renderIndexSummaryTable('Featured Fixed-Income ISINs', debtLinks) : ''}
  `);
}

async function renderFixedIncomeHtml(): Promise<string> {
  const analytics = await withTimeout(fixedIncomeService.getFixedIncomeAnalytics(), 1800, null);
  if (!analytics) {
    return wrapSsrMain(`
      <h1>Fixed Income Analytics — India G-Sec &amp; US Treasury Yield Curves</h1>
      <p>Analyze sovereign yield curves, 10Y–2Y spreads, RBI repo corridor indicators, and debt market issuance metrics across Indian and US benchmarks.</p>
    `);
  }

  const indiaPts = analytics.indiaCurve.points.map((p) => ({
    label: p.tenorLabel,
    value: p.yieldPct !== null ? fmtNum(p.yieldPct, 2, '%') : 'Unavailable',
    sub: p.sourceName,
  }));

  const usPts = analytics.usTreasuryCurve.points.map((p) => ({
    label: p.tenorLabel,
    value: p.yieldPct !== null ? fmtNum(p.yieldPct, 2, '%') : 'Unavailable',
    sub: p.sourceName,
  }));

  const macro = analytics.macroIndicators.map((m) => ({
    label: m.name,
    value: m.valuePct !== null ? fmtNum(m.valuePct, 2, '%') : 'Unavailable',
    sub: m.sourceName,
  }));

  return wrapSsrMain(`
    <h1>Fixed Income Analytics — RBI Policy, India G-Sec &amp; US Treasury Curves</h1>
    <p>India G-Sec curve shape: <strong>${escapeHtml(analytics.indiaCurve.curveShape)}</strong> (10Y–2Y spread: ${analytics.indiaCurve.spread10YMinus2YBps !== null ? `${analytics.indiaCurve.spread10YMinus2YBps.toFixed(1)} bps` : 'Unavailable'}). US Treasury curve shape: <strong>${escapeHtml(analytics.usTreasuryCurve.curveShape)}</strong>.</p>
    ${renderIndexSummaryTable(analytics.indiaCurve.title, indiaPts)}
    ${renderIndexSummaryTable(analytics.usTreasuryCurve.title, usPts)}
    ${macro.length > 0 ? renderIndexSummaryTable('Policy &amp; Macroeconomic Rate Benchmarks', macro) : ''}
  `);
}

async function renderDirectoryListHtml(
  kind: 'mutual-funds' | 'etfs' | 'debt'
): Promise<string> {
  if (kind === 'mutual-funds') {
    await withTimeout(mutualFundService.ensureInitialized(), 1800, undefined);
    const dir = await withTimeout(mutualFundService.queryDirectory({ page: 1, pageSize: 25 }), 1200, null);
    const items = (dir?.items ?? []).map((m) => ({
      label: `${m.schemeName} (${m.plan} · ${m.option})`,
      value: m.nav !== null ? `NAV ₹${fmtNum(m.nav)}` : m.sebiCategory,
      sub: `${m.amcName} · ${m.sebiCategory}`,
      href: `/asset-intelligence/mutual-funds/${encodeURIComponent(m.schemeCode)}`,
    }));
    return wrapSsrMain(`
      <h1>Mutual Fund Intelligence — AMFI Screener &amp; Analytics</h1>
      <p>Inspect official AMFI scheme NAVs, SEBI categories, rolling returns, Sharpe/Sortino risk ratios, and drawdowns across Indian mutual funds.</p>
      ${items.length > 0 ? renderIndexSummaryTable('AMFI Mutual Fund Schemes', items) : ''}
    `);
  }

  if (kind === 'etfs') {
    await withTimeout(etfResearchService.ensureInitialized(), 1800, undefined);
    const dir = await withTimeout(etfResearchService.queryDirectory({ page: 1, pageSize: 25 }), 1200, null);
    const items = (dir?.items ?? []).map((e) => ({
      label: `${e.symbol} — ${e.name}`,
      value: e.marketPrice !== null ? `₹${fmtNum(e.marketPrice)} (${fmtSignedPct(e.changePercent)})` : e.category,
      sub: `${e.amcName} · Tracking ${e.underlyingBenchmark}`,
      href: `/asset-intelligence/etfs/${encodeURIComponent(e.symbol)}`,
    }));
    return wrapSsrMain(`
      <h1>ETF Research — Tracking Error, Liquidity &amp; Price vs NAV</h1>
      <p>Analyze exchange-traded funds across equity, sectoral, debt/liquid, gold/silver commodity, and international benchmarks.</p>
      ${items.length > 0 ? renderIndexSummaryTable('Listed Exchange-Traded Funds', items) : ''}
    `);
  }

  await withTimeout(debtSecuritiesService.ensureInitialized(), 1800, undefined);
  const dir = await withTimeout(debtSecuritiesService.queryDirectory({ page: 1, pageSize: 25 }), 1200, null);
  const items = (dir?.items ?? []).map((d) => ({
    label: `${d.isin} — ${d.name}`,
    value: d.indicativeYtmPct !== null ? `YTM ${fmtNum(d.indicativeYtmPct, 2, '%')}` : d.category,
    sub: `${d.issuerName} · ${d.creditRating ?? d.category}`,
    href: `/asset-intelligence/debt/${encodeURIComponent(d.isin)}`,
  }));
  return wrapSsrMain(`
    <h1>Debt Securities &amp; Bond ISIN Analytics</h1>
    <p>Exact bond DCF cashflows, yield to maturity (YTM), Macaulay and Modified Duration, Convexity, DV01, and yield-shock analysis across Indian G-Secs, SDLs, T-Bills, and Corporate NCDs.</p>
    ${items.length > 0 ? renderIndexSummaryTable('Indexed Debt ISINs', items) : ''}
  `);
}

function renderEconomiaHubHtml(pathname: string, meta: RouteSeoMetadata): string {
  let totals: ReturnType<typeof getEconomiaGlobalTotals> | null = null;
  let providers: ReturnType<typeof listEconomiaProviders> = [];
  let sampleCountries: ReturnType<typeof listEconomiaCountries> = [];

  try {
    ensureEconomiaInitialized();
    totals = getEconomiaGlobalTotals();
    providers = listEconomiaProviders();
    if (pathname === '/economia' || pathname === '/economia/countries') {
      sampleCountries = listEconomiaCountries({ entityType: 'countries', sortBy: 'series' }).slice(0, 15);
    }
  } catch {
    // Graceful fallback if Economia SQLite DB is temporarily unavailable
  }

  const navLinks = `<nav aria-label="NorthMan Economia Navigation" style="display:flex;flex-wrap:wrap;gap:12px;margin:14px 0;font-size:14px">
    <a href="/economia" style="color:#00d084">Economia Overview</a>
    <a href="/economia/countries" style="color:#00d084">Countries</a>
    <a href="/economia/indicators" style="color:#00d084">Indicators</a>
    <a href="/economia/compare" style="color:#00d084">Compare</a>
    <a href="/economia/rankings" style="color:#00d084">Rankings</a>
    <a href="/economia/developments" style="color:#00d084">Releases &amp; Updates</a>
    <a href="/economia/sources" style="color:#00d084">Official Sources</a>
  </nav>`;

  const liveCountsHtml = totals
    ? `<section style="margin:18px 0"><h2>Current Verified Catalogue Counts</h2><ul>
        <li><strong>Registered Data Providers:</strong> ${totals.providersTotal} (${totals.providersLive} live / operational)</li>
        <li><strong>Countries Tracked:</strong> ${totals.countriesCount.toLocaleString('en-IN')}</li>
        <li><strong>Datasets Indexed:</strong> ${totals.datasetsCount.toLocaleString('en-IN')}</li>
        <li><strong>Indicators Catalogued:</strong> ${totals.indicatorsCount.toLocaleString('en-IN')}</li>
        <li><strong>Time Series Stored:</strong> ${totals.seriesCount.toLocaleString('en-IN')}</li>
        <li><strong>Observations Persisted:</strong> ${totals.observationsCount.toLocaleString('en-IN')}</li>
      </ul></section>`
    : '';

  const providersHtml =
    (pathname === '/economia' || pathname === '/economia/sources') && providers.length > 0
      ? renderIndexSummaryTable(
          'Official Statistical Providers & Availability Status',
          providers.map((p) => ({
            label: p.name,
            value: p.status.replace(/_/g, ' '),
            sub: p.licenseLabel,
          }))
        )
      : '';

  const countriesHtml =
    sampleCountries.length > 0
      ? renderIndexSummaryTable(
          'Featured Countries on NorthMan Economia',
          sampleCountries.map((c) => ({
            label: c.name,
            value: `${c.seriesCount} series · ${c.observationsCount} observations`,
            sub: c.region || c.entityType,
            href: `/economia/countries/${encodeURIComponent(c.slug)}`,
          }))
        )
      : '';

  return wrapSsrMain(`
    <nav aria-label="Breadcrumb"><a href="/" style="color:#00d084">NorthMan Analytics</a> &rsaquo; <a href="/economia" style="color:#00d084">NorthMan Economia</a></nav>
    <h1>${escapeHtml(meta.title)}</h1>
    <p>${escapeHtml(meta.description)}</p>
    <p><strong>NorthMan Economia</strong> is a product of <a href="/about" style="color:#00d084">NorthMan Analytics</a> focused on official global macroeconomic statistics with strict entity separation (sovereign countries vs territories vs regional aggregates), explicit licensing disclosures, and source attribution.</p>
    ${navLinks}
    ${liveCountsHtml}
    ${countriesHtml}
    ${providersHtml}
  `);
}

function renderNotFoundSsrHtml(pathname: string): string {
  return wrapSsrMain(`
    <h1>404 — Page Not Found on NorthMan Analytics</h1>
    <p>No public page, financial security, or lesson exists at <code>${escapeHtml(pathname)}</code>.</p>
    <section style="margin:20px 0">
      <h2>Explore Verified NorthMan Sections</h2>
      <ul>
        <li><a href="/" style="color:#00d084">Terminal Overview</a></li>
        <li><a href="/markets" style="color:#00d084">Indian &amp; Global Markets</a></li>
        <li><a href="/asset-intelligence" style="color:#00d084">Multi-Asset Intelligence (MF, ETF, Debt, Fixed Income)</a></li>
        <li><a href="/learning" style="color:#00d084">Learning Academy (${LEARNING_COVERAGE_MANIFEST.completedLessonsCount} Lessons)</a></li>
        <li><a href="/about" style="color:#00d084">About NorthMan Analytics</a></li>
      </ul>
    </section>
  `);
}

function renderPrivateWorkspacePlaceholderHtml(meta: RouteSeoMetadata): string {
  return wrapSsrMain(`
    <h1>${escapeHtml(meta.title)}</h1>
    <p>${escapeHtml(meta.description)}</p>
    <p>This interactive workspace is intentionally excluded from search engine indexing and exposes no account, watchlist, portfolio, AI thread, or simulated order data in static HTML.</p>
  `);
}

async function resolveDynamicSsrPayload(
  cleanPath: string,
  origin: string
): Promise<SsrPagePayload | null> {
  // /learning/:slug
  if (cleanPath.startsWith('/learning/')) {
    const rawSlug = decodeURIComponent(cleanPath.slice('/learning/'.length));
    const rendered = renderLearningConceptHtml(rawSlug);
    if (!rendered.found) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    return {
      httpStatus: 200,
      meta: buildRouteSeoMetadata(cleanPath, origin),
      bodyHtml: rendered.html,
    };
  }

  // /news/:slug
  if (cleanPath.startsWith('/news/')) {
    const rawSlug = decodeURIComponent(cleanPath.slice('/news/'.length)).trim();
    const feed = await withTimeout(fetchLiveRssNews(), 2200, null);
    if (!feed) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`
          <h1>Market News Dispatch — NorthMan Analytics</h1>
          <p>Live financial news feeds are refreshing. Browse <a href="/news" style="color:#00d084">Market News</a> for categorized Indian equity and macroeconomic headlines.</p>
        `),
      };
    }

    const article = findNewsArticleBySlug(feed.articles, rawSlug);
    if (!article) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }

    const summaryText =
      article.summary?.trim() ||
      `${article.category} financial dispatch reported by ${article.source} on NorthMan Analytics.`;
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${article.title} — ${article.source} | NorthMan Market News`,
      description: summaryText,
    });
    const newsLd = meta.jsonLd.find((entry) => entry['@type'] === 'NewsArticle');
    if (newsLd) {
      newsLd.headline = article.title;
      newsLd.datePublished = article.publishedAt;
      newsLd.articleSection = article.category;
      newsLd.author = { '@type': 'Organization', name: article.source };
      if (isSafeHttpUrl(article.imageUrl)) {
        newsLd.image = [article.imageUrl];
      }
    }

    const related = feed.articles
      .filter((item) => item.id !== article.id)
      .slice(0, 5)
      .map(
        (item) =>
          `<li><a href="/news/${encodeURIComponent(buildNewsArticleSlug(item))}" style="color:#00d084">${escapeHtml(item.title)}</a> <span style="font-size:12px;color:#9da5ae">(${escapeHtml(item.source)})</span></li>`
      )
      .join('\n');

    const safeExternal = isSafeHttpUrl(article.url)
      ? `<p><a href="${escapeHtml(article.url)}" rel="noopener noreferrer" style="color:#00d084">Read Original Source (${escapeHtml(article.source)})</a></p>`
      : '';

    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <nav aria-label="Breadcrumb"><a href="/news" style="color:#00d084">Market News</a> &rsaquo; ${escapeHtml(article.category)}</nav>
        <article>
          <p style="font-size:13px;color:#9da5ae">${escapeHtml(article.source)} · ${escapeHtml(article.category)} · ${escapeHtml(article.publishedAt)}</p>
          <h1>${escapeHtml(article.title)}</h1>
          <p>${escapeHtml(summaryText)}</p>
          ${article.tags?.length ? `<p><strong>Topics:</strong> ${article.tags.map((t) => escapeHtml(t)).join(', ')}</p>` : ''}
          ${safeExternal}
        </article>
        ${related ? `<section style="margin:20px 0"><h2>Related Market Dispatches</h2><ul>${related}</ul></section>` : ''}
      `),
    };
  }

  // /ipo/:slug (non-static detail routes)
  const STATIC_IPO_SUBPATHS = new Set([
    '/ipo/upcoming',
    '/ipo/calendar',
    '/ipo/library',
    '/ipo/subscription',
    '/ipo/performance',
    '/ipo/learning',
  ]);
  if (cleanPath.startsWith('/ipo/') && !STATIC_IPO_SUBPATHS.has(cleanPath)) {
    const rawSlug = decodeURIComponent(cleanPath.slice('/ipo/'.length)).trim();
    const detail = getIpoDetailBySlug(rawSlug);
    if (!detail) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${detail.issue.displayName} IPO Research Dossier | NorthMan Analytics`,
      description: detail.issuer.shortSummary,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <nav aria-label="Breadcrumb"><a href="/ipo" style="color:#00d084">IPO Centre</a> &rsaquo; ${escapeHtml(detail.issue.displayName)}</nav>
        <h1>${escapeHtml(detail.issue.displayName)} — IPO Research Dossier</h1>
        <p>${escapeHtml(detail.issuer.shortSummary)}</p>
        <ul>
          <li><strong>Market Segment:</strong> ${escapeHtml(detail.issue.marketSegment.toUpperCase())}</li>
          <li><strong>Status:</strong> ${escapeHtml(detail.issue.status)}</li>
          <li><strong>Fresh vs OFS:</strong> ${escapeHtml(detail.computed.freshVsOfs.note)}</li>
        </ul>
      `),
    };
  }

  // /stocks/:symbol
  if (cleanPath.startsWith('/stocks/')) {
    const sym = decodeURIComponent(cleanPath.slice('/stocks/'.length)).trim();
    const profile = await withTimeout(equityResearchService.getStockResearchProfile(sym), 2500, undefined);
    if (profile === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!profile) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`
          <h1>${escapeHtml(sym.toUpperCase())} — Indian Equity Research</h1>
          <p>View financial statements, ROE/ROCE, valuation multiples, peer benchmarks, and RiskRay diagnostics for ${escapeHtml(sym.toUpperCase())} on NorthMan Analytics.</p>
        `),
      };
    }
    const sec = profile.security;
    const peersHtml = profile.peers.rows.slice(0, 8).map((p) => ({
      label: `${p.symbol} — ${p.name}`,
      value: `P/E ${fmtNum(p.pe, 1, 'x')} · ROE ${fmtNum(p.roePct, 1, '%')}`,
      href: `/stocks/${encodeURIComponent(p.symbol)}`,
    }));
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${sec.primarySymbol} (${sec.name}) Share Price, Financials & Peers | NorthMan Analytics`,
      description: `${sec.name} (${sec.primarySymbol}) ${sec.industry} equity profile: price ₹${fmtNum(profile.marketMetrics.price)}, P/E ${fmtNum(sec.pe, 1, 'x')}, P/B ${fmtNum(sec.pb, 2, 'x')}, ROE ${fmtNum(sec.roe, 1, '%')}.`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(sec.name)} (${escapeHtml(sec.primarySymbol)}) — Indian Equity Research</h1>
        <p>${escapeHtml(sec.macroSector)} &gt; ${escapeHtml(sec.sector)} &gt; <a href="/markets/industries/${encodeURIComponent(sec.industrySlug)}" style="color:#00d084">${escapeHtml(sec.industry)}</a> · ISIN: ${escapeHtml(sec.isin)} · Exchanges: ${escapeHtml(sec.exchanges)}</p>
        ${profile.companyProfile.description ? `<p>${escapeHtml(profile.companyProfile.description)}</p>` : ''}
        <ul>
          <li><strong>Price:</strong> ₹${fmtNum(profile.marketMetrics.price)} (${fmtSignedPct(profile.marketMetrics.changePercent)})</li>
          <li><strong>Market Cap:</strong> ${profile.marketMetrics.marketCapCr !== null ? `₹${fmtNum(profile.marketMetrics.marketCapCr, 0)} Cr` : 'Unavailable'}</li>
          <li><strong>P/E:</strong> ${fmtNum(sec.pe, 1, 'x')} | <strong>P/B:</strong> ${fmtNum(sec.pb, 2, 'x')} | <strong>ROE:</strong> ${fmtNum(sec.roe, 1, '%')} | <strong>ROCE:</strong> ${fmtNum(sec.roce, 1, '%')}</li>
        </ul>
        ${peersHtml.length > 0 ? renderIndexSummaryTable(`Industry Peers (${profile.peers.industryName})`, peersHtml) : ''}
      `),
    };
  }

  // /global/stocks/:symbol
  if (cleanPath.startsWith('/global/stocks/')) {
    const sym = decodeURIComponent(cleanPath.slice('/global/stocks/'.length)).trim();
    const profile = await withTimeout(globalEquityService.getGlobalStockProfile(sym), 2500, undefined);
    if (profile === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!profile) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`
          <h1>${escapeHtml(sym.toUpperCase())} — Global Equity Research</h1>
          <p>Inspect multi-currency financials, valuation ratios, SEC filings, and peers for ${escapeHtml(sym.toUpperCase())} on NorthMan Analytics.</p>
        `),
      };
    }
    const sec = profile.security;
    const peersHtml = profile.peers.rows.slice(0, 8).map((p) => ({
      label: `${p.symbol} — ${p.name}`,
      value: `P/E ${fmtNum(p.pe, 1, 'x')} · ROE ${fmtNum(p.roePct, 1, '%')}`,
      href: `/global/stocks/${encodeURIComponent(p.symbol)}`,
    }));
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${sec.symbol} (${sec.name}) Global Equity Research & Ratios | NorthMan Analytics`,
      description: `${sec.name} (${sec.symbol}) listed on ${sec.exchange} (${sec.country}): price ${fmtNum(profile.marketMetrics.price)} ${sec.currency}, P/E ${fmtNum(sec.pe, 1, 'x')}, sector ${sec.sector}.`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(sec.name)} (${escapeHtml(sec.symbol)}) — Global Equity Research</h1>
        <p>${escapeHtml(sec.exchange)} · ${escapeHtml(sec.country)} · ${escapeHtml(sec.sector)} (${escapeHtml(sec.industry)})</p>
        ${profile.companyProfile.description ? `<p>${escapeHtml(profile.companyProfile.description)}</p>` : ''}
        <ul>
          <li><strong>Price:</strong> ${fmtNum(profile.marketMetrics.price)} ${escapeHtml(sec.currency)} (${fmtSignedPct(profile.marketMetrics.changePercent)})</li>
          <li><strong>Indicative INR Equivalent:</strong> ${profile.marketMetrics.priceInr !== null ? `₹${fmtNum(profile.marketMetrics.priceInr)}` : 'Unavailable'}</li>
          <li><strong>P/E:</strong> ${fmtNum(sec.pe, 1, 'x')} | <strong>P/B:</strong> ${fmtNum(sec.pb, 2, 'x')} | <strong>ROE:</strong> ${fmtNum(sec.roe, 1, '%')}</li>
        </ul>
        ${peersHtml.length > 0 ? renderIndexSummaryTable(`Global Peers (${profile.peers.sectorName})`, peersHtml) : ''}
      `),
    };
  }

  // /markets/indices/:slug
  if (cleanPath.startsWith('/markets/indices/')) {
    const slug = decodeURIComponent(cleanPath.slice('/markets/indices/'.length)).trim();
    const detail = await withTimeout(getIndianIndexDetail(slug), 2200, undefined);
    if (detail === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!detail) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>${escapeHtml(slug.toUpperCase())} — Indian Index Analytics</h1><p>Explore index levels, performance horizons, P/E, P/B, and constituent weights on NorthMan Analytics.</p>`),
      };
    }
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${detail.summary.name} — Index Level, Constituents & Valuation | NorthMan Analytics`,
      description: `${detail.summary.name} (${detail.summary.exchange} · ${detail.summary.category}): level ${fmtNum(detail.summary.lastValue)}, P/E ${fmtNum(detail.summary.pe, 1, 'x')}, 1Y return ${fmtSignedPct(detail.performance.return1Y)}.`,
    });
    const constItems = detail.constituents.slice(0, 15).map((c) => ({
      label: `${c.symbol} — ${c.name}`,
      value: c.weightPct !== null ? `Weight ${fmtNum(c.weightPct, 2, '%')}` : c.industry,
      href: `/stocks/${encodeURIComponent(c.symbol)}`,
    }));
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(detail.summary.name)}</h1>
        <p>${escapeHtml(detail.summary.description)}</p>
        <ul>
          <li><strong>Exchange / Category:</strong> ${escapeHtml(detail.summary.exchange)} · ${escapeHtml(detail.summary.category)} (${escapeHtml(detail.summary.returnType)})</li>
          <li><strong>Level:</strong> ${fmtNum(detail.summary.lastValue)} (${fmtSignedPct(detail.summary.changePercent)})</li>
          <li><strong>P/E:</strong> ${fmtNum(detail.summary.pe, 1, 'x')} | <strong>P/B:</strong> ${fmtNum(detail.summary.pb, 2, 'x')} | <strong>1Y Return:</strong> ${fmtSignedPct(detail.performance.return1Y)}</li>
        </ul>
        ${constItems.length > 0 ? renderIndexSummaryTable('Top Index Constituents', constItems) : ''}
      `),
    };
  }

  // /global/indices/:slug
  if (cleanPath.startsWith('/global/indices/')) {
    const slug = decodeURIComponent(cleanPath.slice('/global/indices/'.length)).trim();
    const detail = await withTimeout(globalEquityService.getGlobalIndexDetail(slug), 2200, undefined);
    if (detail === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!detail) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>${escapeHtml(slug.toUpperCase())} — Global Benchmark Index</h1><p>Track benchmark levels, methodology, and multi-period performance on NorthMan Analytics.</p>`),
      };
    }
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${detail.summary.name} (${detail.summary.country}) — Global Index Analytics | NorthMan Analytics`,
      description: `${detail.summary.name}: ${fmtNum(detail.summary.value)} ${detail.summary.currency}, ${detail.summary.methodologySummary}`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(detail.summary.name)} (${escapeHtml(detail.summary.country)})</h1>
        <p>${escapeHtml(detail.summary.methodologySummary)}</p>
        <ul>
          <li><strong>Level:</strong> ${fmtNum(detail.summary.value)} ${escapeHtml(detail.summary.currency)} (${fmtSignedPct(detail.summary.changePercent)})</li>
          <li><strong>Weighting:</strong> ${escapeHtml(detail.summary.weightingMethod)} | <strong>Rebalancing:</strong> ${escapeHtml(detail.summary.rebalancingFrequency)}</li>
          <li><strong>1Y Return:</strong> ${fmtSignedPct(detail.performance.return1Y)} | <strong>Annualized Volatility:</strong> ${fmtNum(detail.performance.volatilityAnnualizedPct, 2, '%')}</li>
        </ul>
      `),
    };
  }

  // /markets/industries/:slug
  if (cleanPath.startsWith('/markets/industries/')) {
    const slug = decodeURIComponent(cleanPath.slice('/markets/industries/'.length)).trim();
    const detail = await withTimeout(equityResearchService.getIndustryDetail(slug), 2200, undefined);
    if (detail === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!detail) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>${escapeHtml(slug.replace(/-/g, ' '))} — Industry Equity Research</h1><p>Explore sector constituents and median valuation multiples on NorthMan Analytics.</p>`),
      };
    }
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${detail.industry.industry} (${detail.industry.sector}) — Industry Equity Research | NorthMan Analytics`,
      description: `${detail.industry.listedCount} listed companies in ${detail.industry.industry} with median P/E ${fmtNum(detail.fundamentalAggregates.medianPe, 1, 'x')} and ROE ${fmtNum(detail.fundamentalAggregates.medianRoe, 1, '%')}.`,
    });
    const stocks = detail.constituents.slice(0, 15).map((s) => ({
      label: `${s.primarySymbol} — ${s.name}`,
      value: s.price !== null ? `₹${fmtNum(s.price)} (${fmtSignedPct(s.changePercent)})` : s.exchanges,
      href: `/stocks/${encodeURIComponent(s.nseSymbol || s.primarySymbol)}`,
    }));
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(detail.industry.industry)} — Industry Research</h1>
        <p>${escapeHtml(detail.industry.macroSector)} &gt; ${escapeHtml(detail.industry.sector)} · ${detail.industry.listedCount} listed companies · Median P/E ${fmtNum(detail.fundamentalAggregates.medianPe, 1, 'x')} · Median ROE ${fmtNum(detail.fundamentalAggregates.medianRoe, 1, '%')}</p>
        ${stocks.length > 0 ? renderIndexSummaryTable('Industry Constituents', stocks) : ''}
      `),
    };
  }

  // /shark-lens/institutions/:institutionId
  if (cleanPath.startsWith('/shark-lens/institutions/')) {
    const instId = decodeURIComponent(cleanPath.slice('/shark-lens/institutions/'.length)).trim();
    const profile = await withTimeout(sharkLensService.getInstitutionProfile(instId), 2200, undefined);
    if (profile === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!profile) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>${escapeHtml(instId)} — Institutional Holdings Profile</h1><p>Inspect SEC Form 13F disclosed holdings and quarterly portfolio changes via Shark Lens.</p>`),
      };
    }
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${profile.name} Institutional Filings & Holdings — Shark Lens | NorthMan Analytics`,
      description: `${profile.name} (${profile.investorCategory}, ${profile.country}): ${profile.officialPositionsCount ?? profile.holdings.length} positions tracked via ${profile.sourceName}.`,
    });
    const holdings = profile.holdings.slice(0, 15).map((h) => ({
      label: `${h.symbol} — ${h.issuerName}`,
      value: h.weightPercent !== null ? `Weight ${fmtNum(h.weightPercent, 2, '%')}` : h.changeType,
      sub: h.changeType,
      href: `/global/stocks/${encodeURIComponent(h.symbol)}`,
    }));
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(profile.name)} — Shark Lens Institutional Profile</h1>
        <p>${escapeHtml(profile.investorCategory)} · ${escapeHtml(profile.country)} · Source: ${escapeHtml(profile.sourceName)} · Latest Report Period: ${escapeHtml(profile.latestReportPeriod ?? 'Pending')}</p>
        ${holdings.length > 0 ? renderIndexSummaryTable('Reported Portfolio Holdings', holdings) : ''}
        <p>${escapeHtml(profile.disclaimer)}</p>
      `),
    };
  }

  // /asset-intelligence/mutual-funds/:schemeCode
  if (cleanPath.startsWith('/asset-intelligence/mutual-funds/')) {
    const code = decodeURIComponent(cleanPath.slice('/asset-intelligence/mutual-funds/'.length)).trim();
    const detail = await withTimeout(mutualFundService.getSchemeDetail(code), 2500, undefined);
    if (detail === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!detail) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>Mutual Fund Scheme ${escapeHtml(code)}</h1><p>Analyze AMFI scheme NAV, rolling returns, Sharpe ratio, and drawdown metrics on NorthMan Analytics.</p>`),
      };
    }
    const s = detail.scheme;
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${s.schemeName} — NAV, Rolling Returns & Risk Ratios | NorthMan Analytics`,
      description: `${s.schemeName} (${s.amcName}, ${s.sebiCategory}): Latest NAV ₹${fmtNum(s.nav)} as of ${s.navDate ?? 'N/A'}, RiskRay band ${detail.riskRay.riskBand}.`,
    });
    const perfItems = detail.periodicReturns.slice(0, 6).map((p) => ({
      label: `${p.label} (${p.type})`,
      value: fmtSignedPct(p.fundReturnPct),
      sub: p.benchmarkReturnPct !== null ? `Benchmark ${fmtSignedPct(p.benchmarkReturnPct)}` : undefined,
    }));
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(s.schemeName)}</h1>
        <p>${escapeHtml(s.amcName)} · ${escapeHtml(s.sebiCategory)} · Plan: ${escapeHtml(s.plan)} · Option: ${escapeHtml(s.option)} · Code: ${escapeHtml(s.schemeCode)}</p>
        <ul>
          <li><strong>Official AMFI NAV:</strong> ${s.nav !== null ? `₹${fmtNum(s.nav)}` : 'Unavailable'} (${escapeHtml(s.navDate ?? 'N/A')})</li>
          <li><strong>Sharpe Ratio:</strong> ${fmtNum(detail.riskMetrics.sharpeRatio)} | <strong>Max Drawdown:</strong> ${fmtNum(detail.riskMetrics.maxDrawdownPct, 2, '%')} | <strong>Volatility:</strong> ${fmtNum(detail.riskMetrics.volatilityPct, 2, '%')}</li>
          <li><strong>RiskRay Assessment:</strong> ${escapeHtml(detail.riskRay.riskBand)} (${detail.riskRay.overallScore !== null ? `${detail.riskRay.overallScore}/100` : 'Partial'})</li>
        </ul>
        ${perfItems.length > 0 ? renderIndexSummaryTable('Periodic Returns vs Benchmark', perfItems) : ''}
      `),
    };
  }

  // /asset-intelligence/etfs/:symbol
  if (cleanPath.startsWith('/asset-intelligence/etfs/')) {
    const sym = decodeURIComponent(cleanPath.slice('/asset-intelligence/etfs/'.length)).trim();
    const detail = await withTimeout(etfResearchService.getEtfDetail(sym), 2500, undefined);
    if (detail === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!detail) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>${escapeHtml(sym.toUpperCase())} — ETF Research</h1><p>Analyze market price vs official AMFI NAV, tracking error, and liquidity on NorthMan Analytics.</p>`),
      };
    }
    const e = detail.etf;
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${e.symbol} (${e.name}) ETF — Price vs NAV & Tracking Error | NorthMan Analytics`,
      description: `${e.name} (${e.symbol}, ISIN ${e.isin}): Market Price ₹${fmtNum(e.marketPrice)}, Official NAV ₹${fmtNum(e.officialNav)}, Benchmark ${e.underlyingBenchmark}.`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(e.name)} (${escapeHtml(e.symbol)})</h1>
        <p>${escapeHtml(e.amcName)} · ${escapeHtml(e.category)} · ISIN: ${escapeHtml(e.isin)} · Underlying Benchmark: ${escapeHtml(e.underlyingBenchmark)}</p>
        <ul>
          <li><strong>Market Price:</strong> ₹${fmtNum(e.marketPrice)} (${fmtSignedPct(e.changePercent)}) | <strong>Official AMFI NAV:</strong> ₹${fmtNum(e.officialNav)}</li>
          <li><strong>1Y Tracking Difference:</strong> ${fmtSignedPct(detail.trackingMetrics.trackingDifference1YPct)} | <strong>1Y Tracking Error:</strong> ${fmtNum(detail.trackingMetrics.trackingError1YPct, 2, '%')}</li>
          <li><strong>RiskRay Band:</strong> ${escapeHtml(detail.riskRay.riskBand)}</li>
        </ul>
      `),
    };
  }

  // /asset-intelligence/debt/:isin
  if (cleanPath.startsWith('/asset-intelligence/debt/')) {
    const isin = decodeURIComponent(cleanPath.slice('/asset-intelligence/debt/'.length)).trim();
    const detail = await withTimeout(debtSecuritiesService.getDetailByIsinOrSymbol(isin), 2500, undefined);
    if (detail === null) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!detail) {
      return {
        httpStatus: 200,
        meta: buildRouteSeoMetadata(cleanPath, origin),
        bodyHtml: wrapSsrMain(`<h1>Debt Security ${escapeHtml(isin.toUpperCase())}</h1><p>Inspect YTM, modified duration, convexity, DV01, and bond cashflows on NorthMan Analytics.</p>`),
      };
    }
    const sec = detail.security;
    const val = detail.valuation;
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${sec.isin} (${sec.name}) — YTM, Duration & Bond DCF | NorthMan Analytics`,
      description: `${sec.name} (${sec.isin}, ${sec.category}): YTM ${fmtNum(val.ytmPct, 2, '%')}, Modified Duration ${fmtNum(val.modifiedDurationYears, 2, ' yrs')}, Credit Rating ${sec.creditRating ?? 'Sovereign/NR'}.`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <h1>${escapeHtml(sec.name)} (${escapeHtml(sec.isin)})</h1>
        <p>${escapeHtml(sec.issuerName)} · ${escapeHtml(sec.category)} · Seniority: ${escapeHtml(sec.seniority)} · Rating: ${escapeHtml(sec.creditRating ?? 'N/A')} · Maturity: ${escapeHtml(sec.maturityDate ?? 'N/A')}</p>
        <ul>
          <li><strong>Clean Price:</strong> ₹${fmtNum(val.cleanPrice)} | <strong>Dirty Price:</strong> ₹${fmtNum(val.dirtyPrice)} | <strong>Face Value:</strong> ₹${fmtNum(val.faceValue, 0)}</li>
          <li><strong>YTM:</strong> ${fmtNum(val.ytmPct, 2, '%')} | <strong>Modified Duration:</strong> ${fmtNum(val.modifiedDurationYears, 2, ' yrs')} | <strong>Convexity:</strong> ${fmtNum(val.convexity, 2)} | <strong>DV01/100:</strong> ${fmtNum(val.dv01Per100, 4)}</li>
          <li><strong>Day Count Convention:</strong> ${escapeHtml(val.dayCountConvention)} | <strong>Coupon:</strong> ${fmtNum(sec.couponRatePct, 2, '%')}</li>
        </ul>
      `),
    };
  }

  // /economia/countries/:slug
  if (cleanPath.startsWith('/economia/countries/')) {
    let slug = '';
    try {
      slug = decodeURIComponent(cleanPath.slice('/economia/countries/'.length)).trim();
    } catch {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!slug || !/^[a-z0-9-]+$/i.test(slug)) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    let detail: ReturnType<typeof getEconomiaCountryDetail> = null;
    try {
      detail = getEconomiaCountryDetail(slug);
    } catch {
      detail = null;
    }
    if (!detail) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    const ent = detail.entity;
    const metricsHtml = detail.headlineMetrics
      .filter((m) => m.value !== null)
      .slice(0, 10)
      .map((m) => ({
        label: m.label,
        value: `${fmtNum(m.value, Math.abs(m.value ?? 0) >= 1000 ? 0 : 2)} ${m.unit || ''}`.trim(),
        sub: m.period ? `${m.period} · ${m.providerName}` : m.providerName,
      }));
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${ent.name} Economic Profile — GDP, Inflation & Labour | NorthMan Economia`,
      description: `Explore ${ent.name} (${ent.iso3 ?? ent.entityType}) macroeconomic statistics across ${detail.coverage.seriesCount} time series and ${detail.coverage.observationsCount} official observations on NorthMan Economia.`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <nav aria-label="Breadcrumb"><a href="/economia" style="color:#00d084">NorthMan Economia</a> &rsaquo; <a href="/economia/countries" style="color:#00d084">Countries</a> &rsaquo; ${escapeHtml(ent.name)}</nav>
        <h1>${escapeHtml(ent.name)} — Economic Profile</h1>
        <p>${escapeHtml(ent.region || ent.entityType)} · ${escapeHtml(ent.incomeLevel || 'Classification unavailable')} · ${detail.coverage.seriesCount} series · ${detail.coverage.observationsCount} official observations</p>
        ${metricsHtml.length > 0 ? renderIndexSummaryTable('Headline Economic Indicators', metricsHtml) : ''}
      `),
    };
  }

  // /economia/indicators/:id
  if (cleanPath.startsWith('/economia/indicators/')) {
    let indicatorId = '';
    try {
      indicatorId = decodeURIComponent(cleanPath.slice('/economia/indicators/'.length)).trim();
    } catch {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    if (!indicatorId) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    let indicator: ReturnType<typeof getEconomiaIndicatorById> = null;
    try {
      ensureEconomiaInitialized();
      indicator = getEconomiaIndicatorById(indicatorId);
    } catch {
      indicator = null;
    }
    if (!indicator) {
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
    }
    const providerLabel = indicator.providerName ?? indicator.providerId;
    const meta = buildRouteSeoMetadata(cleanPath, origin, {
      title: `${indicator.title} (${indicator.sourceIndicatorId}) | NorthMan Economia`,
      description: indicator.description || `Explore ${indicator.title} from ${providerLabel}: unit ${indicator.unit || 'specified in metadata'}, ${indicator.seriesCount} series across economies.`,
    });
    return {
      httpStatus: 200,
      meta,
      bodyHtml: wrapSsrMain(`
        <nav aria-label="Breadcrumb"><a href="/economia" style="color:#00d084">NorthMan Economia</a> &rsaquo; <a href="/economia/indicators" style="color:#00d084">Indicators</a> &rsaquo; ${escapeHtml(indicator.sourceIndicatorId)}</nav>
        <h1>${escapeHtml(indicator.title)}</h1>
        <p>${escapeHtml(providerLabel)} · ${escapeHtml(indicator.sourceIndicatorId)} · ${escapeHtml(indicator.unit || 'Unit in metadata')} · ${indicator.seriesCount} series</p>
        ${indicator.description ? `<p>${escapeHtml(indicator.description)}</p>` : ''}
      `),
    };
  }

  return null;
}

export async function buildSsrPagePayload(
  pathname: string,
  origin: string
): Promise<SsrPagePayload> {
  const cleanPath = normalizeCanonicalPath(pathname);

  if (!isKnownAppRouteShape(cleanPath)) {
    return {
      httpStatus: 404,
      meta: buildNotFoundSeoMetadata(origin),
      bodyHtml: renderNotFoundSsrHtml(cleanPath),
    };
  }

  if (isNoIndexPath(cleanPath)) {
    const meta = buildRouteSeoMetadata(cleanPath, origin);
    return {
      httpStatus: 200,
      meta,
      bodyHtml: renderPrivateWorkspacePlaceholderHtml(meta),
    };
  }

  const dynamicPayload = await resolveDynamicSsrPayload(cleanPath, origin);
  if (dynamicPayload) {
    return dynamicPayload;
  }

  const meta = buildRouteSeoMetadata(cleanPath, origin);

  switch (cleanPath) {
    case '/':
      return { httpStatus: 200, meta, bodyHtml: await renderHomeOverviewHtml() };
    case '/about':
      return { httpStatus: 200, meta, bodyHtml: renderAboutHtml() };
    case '/founder':
      return { httpStatus: 200, meta, bodyHtml: renderFounderHtml() };
    case '/contact':
    case '/methodology':
    case '/editorial-standards':
    case '/privacy':
    case '/terms':
    case '/risk-disclosure':
    case '/legal':
    case '/legal/ai-disclosure':
    case '/legal/cookies':
    case '/legal/market-data':
    case '/legal/privacy-rights':
      return { httpStatus: 200, meta, bodyHtml: renderTrustLegalHtml(cleanPath, meta) };
    case '/learning':
      return { httpStatus: 200, meta, bodyHtml: renderLearningHubHtml() };
    case '/riskray':
      return { httpStatus: 200, meta, bodyHtml: renderRiskRayHtml() };
    case '/indices':
    case '/analytics':
      return { httpStatus: 200, meta, bodyHtml: renderProprietaryIndicesHtml() };
    case '/index/defense':
      return { httpStatus: 200, meta, bodyHtml: renderProprietaryIndicesHtml('defense') };
    case '/index/bank':
      return { httpStatus: 200, meta, bodyHtml: renderProprietaryIndicesHtml('bank') };
    case '/index/it':
      return { httpStatus: 200, meta, bodyHtml: renderProprietaryIndicesHtml('it') };
    case '/markets':
      return { httpStatus: 200, meta, bodyHtml: await renderMarketsHtml() };
    case '/news':
      return { httpStatus: 200, meta, bodyHtml: await renderNewsHtml() };
    case '/research':
      return { httpStatus: 200, meta, bodyHtml: await renderResearchDirectoryHtml() };
    case '/shark-lens':
      return { httpStatus: 200, meta, bodyHtml: await renderSharkLensHtml() };
    case '/asset-intelligence':
      return { httpStatus: 200, meta, bodyHtml: await renderAssetIntelligenceOverviewHtml() };
    case '/asset-intelligence/mutual-funds':
      return { httpStatus: 200, meta, bodyHtml: await renderDirectoryListHtml('mutual-funds') };
    case '/asset-intelligence/etfs':
      return { httpStatus: 200, meta, bodyHtml: await renderDirectoryListHtml('etfs') };
    case '/asset-intelligence/debt':
      return { httpStatus: 200, meta, bodyHtml: await renderDirectoryListHtml('debt') };
    case '/asset-intelligence/fixed-income':
      return { httpStatus: 200, meta, bodyHtml: await renderFixedIncomeHtml() };
    case '/ipo':
    case '/ipo/upcoming':
    case '/ipo/calendar':
    case '/ipo/library':
    case '/ipo/subscription':
    case '/ipo/performance':
    case '/ipo/learning':
      return {
        httpStatus: 200,
        meta,
        bodyHtml: wrapSsrMain(`
          <nav aria-label="Breadcrumb"><a href="/" style="color:#00d084">Home</a> &rsaquo; IPO Intelligence Centre</nav>
          <h1>${escapeHtml(meta.title)}</h1>
          <p>${escapeHtml(meta.description)}</p>
          <p>Source-backed Indian Mainboard and SME IPO research with zero grey-market (GMP) data and official SEBI, NSE, BSE, and registrar verification links.</p>
        `),
      };
    case '/economia':
    case '/economia/countries':
    case '/economia/indicators':
    case '/economia/compare':
    case '/economia/rankings':
    case '/economia/developments':
    case '/economia/sources':
      return {
        httpStatus: 200,
        meta,
        bodyHtml: renderEconomiaHubHtml(cleanPath, meta),
      };
    default:
      return {
        httpStatus: 404,
        meta: buildNotFoundSeoMetadata(origin),
        bodyHtml: renderNotFoundSsrHtml(cleanPath),
      };
  }
}

export function injectSsrPayloadIntoHtmlTemplate(
  htmlTemplate: string,
  payload: SsrPagePayload
): string {
  const seo = payload.meta;
  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeRobots = escapeHtml(seo.robots);
  const safeCanonical = escapeHtml(seo.canonicalUrl);
  const includeCanonical = payload.httpStatus === 200 && !isNoIndexPath(seo.canonicalPath);
  const jsonLdStr =
    seo.jsonLd.length > 0
      ? JSON.stringify(seo.jsonLd.length === 1 ? seo.jsonLd[0] : seo.jsonLd).replace(
          /</g,
          '\\u003c'
        )
      : '';

  let html = htmlTemplate
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"[^>]*>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:title"[^>]*>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(/<meta\s+name="robots"[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<meta\s+property="og:url"[^>]*>/gi, '')
    .replace(/<meta\s+property="og:site_name"[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:title"[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:description"[^>]*>/gi, '')
    .replace(/<script\s+id="northman-jsonld"[^>]*>[\s\S]*?<\/script>/gi, '');

  const extraHeadTags = [
    `<meta name="robots" content="${safeRobots}" />`,
    includeCanonical ? `<link rel="canonical" href="${safeCanonical}" />` : '',
    includeCanonical ? `<meta property="og:url" content="${safeCanonical}" />` : '',
    `<meta property="og:site_name" content="NorthMan Analytics" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    jsonLdStr ? `<script id="northman-jsonld" type="application/ld+json">${jsonLdStr}</script>` : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  html = html.replace('</head>', `    ${extraHeadTags}\n  </head>`);

  // STEP 2B: Replace <div id="root"> even when it contains static fallback HTML
  const rootReplacement = `<div id="root">${payload.bodyHtml}</div>`;

  if (html.includes('<div id="root"></div>')) {
    html = html.replace('<div id="root"></div>', rootReplacement);
  } else {
    html = html.replace(
      /<div id="root">[\s\S]*?<\/div>(?=\s*(?:<noscript|<script\s+type="module"))/i,
      rootReplacement
    );
  }

  return html;
}

export async function renderSsrPageHtml(
  htmlTemplate: string,
  pathname: string,
  origin: string
): Promise<{ html: string; httpStatus: number }> {
  const payload = await buildSsrPagePayload(pathname, origin);
  return {
    html: injectSsrPayloadIntoHtmlTemplate(htmlTemplate, payload),
    httpStatus: payload.httpStatus,
  };
}

/**
 * Synchronous helper preserved for legacy callers; prefer renderSsrPageHtml in server.ts.
 */
export function injectSeoIntoHtmlTemplate(
  htmlTemplate: string,
  pathname: string,
  origin: string
): string {
  const cleanPath = normalizeCanonicalPath(pathname);
  if (!isKnownAppRouteShape(cleanPath)) {
    return injectSsrPayloadIntoHtmlTemplate(htmlTemplate, {
      httpStatus: 404,
      meta: buildNotFoundSeoMetadata(origin),
      bodyHtml: renderNotFoundSsrHtml(cleanPath),
    });
  }

  const meta = buildRouteSeoMetadata(cleanPath, origin);
  const bodyHtml = isNoIndexPath(cleanPath)
    ? renderPrivateWorkspacePlaceholderHtml(meta)
    : cleanPath === '/about'
      ? renderAboutHtml()
      : cleanPath === '/founder'
        ? renderFounderHtml()
        : cleanPath === '/learning'
          ? renderLearningHubHtml()
          : cleanPath === '/riskray'
            ? renderRiskRayHtml()
            : wrapSsrMain(`<h1>${escapeHtml(meta.title)}</h1><p>${escapeHtml(meta.description)}</p>`);

  return injectSsrPayloadIntoHtmlTemplate(htmlTemplate, {
    httpStatus: 200,
    meta,
    bodyHtml,
  });
}