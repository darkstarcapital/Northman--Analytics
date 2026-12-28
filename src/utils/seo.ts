import { NORTHMAN_ORGANIZATION_FACTS } from '../data/aboutNorthManData.ts';
import { getCompletedConceptBySlug, resolveLearningConceptId } from './learningEngine.ts';

export interface RouteSeoMetadata {
  title: string;
  description: string;
  canonicalPath: string;
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'article';
  breadcrumbs: Array<{ name: string; path: string }>;
  jsonLd: Array<Record<string, unknown>>;
}

const DEFAULT_PUBLIC_ORIGIN = 'https://northmananalytics.in';

const NON_PRODUCTION_HOST_RE =
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i;

export function getCanonicalSiteOrigin(configuredOrigin?: string): string {
  const candidates = [
    configuredOrigin,
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SITE_URL,
    typeof process !== 'undefined' ? process.env.VITE_SITE_URL : undefined,
    typeof process !== 'undefined' ? process.env.APP_URL : undefined,
    typeof window !== 'undefined' ? window.location?.origin : undefined,
  ];

  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      if (NON_PRODUCTION_HOST_RE.test(parsed.hostname)) continue;
      if (
        parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.up.railway.app') ||
        parsed.hostname.endsWith('.vercel.app')
      ) {
        continue;
      }
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      continue;
    }
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

const NOINDEX_PREFIXES = ['/paper', '/portfolio', '/watchlist', '/settings', '/ai', '/economia/intro'];

export function isNoIndexPath(pathname: string): boolean {
  const clean = pathname.split('?')[0] || '/';
  return NOINDEX_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

export function normalizeCanonicalPath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  let clean = pathname.split('?')[0].trim();
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith('/')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

const KNOWN_PAPER_ROUTES = new Set<string>([
  '/paper',
  '/paper/terminal',
  '/paper/markets',
  '/paper/watchlists',
  '/paper/orders',
  '/paper/positions',
  '/paper/holdings',
  '/paper/analytics',
  '/paper/history',
  '/paper/journal',
  '/paper/account',
]);

const KNOWN_DYNAMIC_PREFIXES = [
  '/learning/',
  '/news/',
  '/ipo/',
  '/stocks/',
  '/global/stocks/',
  '/markets/indices/',
  '/global/indices/',
  '/markets/industries/',
  '/asset-intelligence/mutual-funds/',
  '/asset-intelligence/etfs/',
  '/asset-intelligence/debt/',
  '/shark-lens/institutions/',
  '/economia/countries/',
  '/economia/indicators/',
];

export function isKnownAppRouteShape(pathname: string): boolean {
  const clean = normalizeCanonicalPath(pathname);
  if (clean in STATIC_ROUTE_SEO || KNOWN_PAPER_ROUTES.has(clean)) {
    return true;
  }
  if (clean === '/index/defense' || clean === '/index/bank' || clean === '/index/it') {
    return true;
  }
  return KNOWN_DYNAMIC_PREFIXES.some((prefix) => {
    if (!clean.startsWith(prefix)) return false;
    const rest = clean.slice(prefix.length);
    return rest.length > 0 && !rest.includes('/');
  });
}

export function buildNotFoundSeoMetadata(configuredOrigin?: string): RouteSeoMetadata {
  const origin = getCanonicalSiteOrigin(configuredOrigin);
  return {
    title: 'Page Not Found (404) — NorthMan Analytics',
    description:
      'The requested page or financial security identifier could not be found on NorthMan Analytics.',
    canonicalPath: '/404',
    canonicalUrl: `${origin}/404`,
    robots: 'noindex, nofollow',
    ogType: 'website',
    breadcrumbs: [{ name: 'Home', path: '/' }],
    jsonLd: [],
  };
}

export function buildFounderPersonJsonLd(origin: string): Record<string, unknown> {
  const founderUrl = `${origin}${NORTHMAN_ORGANIZATION_FACTS.founder.profilePath}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${origin}${NORTHMAN_ORGANIZATION_FACTS.founder.entityFragment}`,
    name: NORTHMAN_ORGANIZATION_FACTS.founder.name,
    jobTitle: NORTHMAN_ORGANIZATION_FACTS.founder.role,
    description: NORTHMAN_ORGANIZATION_FACTS.founder.summary,
    url: founderUrl,
    mainEntityOfPage: founderUrl,
    worksFor: {
      '@id': `${origin}/#organization`,
    },
  };
}

export function buildOrganizationJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName,
    url: origin,
    logo: `${origin}/pwa-512x512.png`,
    email: NORTHMAN_ORGANIZATION_FACTS.officialEmail,
    foundingDate: NORTHMAN_ORGANIZATION_FACTS.commencementIso,
    slogan: NORTHMAN_ORGANIZATION_FACTS.tagline,
    founder: {
      '@id': `${origin}${NORTHMAN_ORGANIZATION_FACTS.founder.entityFragment}`,
    },
    address: {
      '@type': 'PostalAddress',
      addressLocality: NORTHMAN_ORGANIZATION_FACTS.registeredLocation.cityOrTown,
      addressRegion: NORTHMAN_ORGANIZATION_FACTS.registeredLocation.state,
      postalCode: NORTHMAN_ORGANIZATION_FACTS.registeredLocation.pinCode,
      addressCountry: NORTHMAN_ORGANIZATION_FACTS.registeredLocation.countryCode,
    },
    identifier: {
      '@type': 'PropertyValue',
      name: 'MSME Udyam Registration Number',
      value: NORTHMAN_ORGANIZATION_FACTS.udyamRegistrationNumber,
    },
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'editorial & general inquiries',
        email: NORTHMAN_ORGANIZATION_FACTS.officialEmail,
        availableLanguage: ['English'],
      },
    ],
  };
}

export function buildWebSiteJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName,
    url: origin,
    inLanguage: 'en-IN',
    publisher: {
      '@id': `${origin}/#organization`,
    },
    description:
      'Financial research, macroeconomic observatory (NorthMan Economia), multi-asset intelligence, proprietary sector indices, RiskRay diagnostics, and video-first financial learning.',
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/research?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildWebApplicationJsonLd(
  origin: string,
  opts: {
    idFragment: string;
    name: string;
    url: string;
    description: string;
    featureList?: string[];
  }
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': `${origin}${opts.idFragment}`,
    name: opts.name,
    url: opts.url,
    description: opts.description,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'All',
    browserRequirements: 'Requires a modern web browser',
    isAccessibleForFree: true,
    provider: {
      '@id': `${origin}/#organization`,
    },
    publisher: {
      '@id': `${origin}/#organization`,
    },
    ...(opts.featureList && opts.featureList.length > 0 ? { featureList: opts.featureList } : {}),
  };
}

export function buildDatasetJsonLd(
  origin: string,
  opts: {
    idFragment: string;
    name: string;
    url: string;
    description: string;
    variableMeasured?: string[];
    license?: string;
  }
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    '@id': `${origin}${opts.idFragment}`,
    name: opts.name,
    url: opts.url,
    description: opts.description,
    isAccessibleForFree: true,
    creator: {
      '@id': `${origin}/#organization`,
    },
    publisher: {
      '@id': `${origin}/#organization`,
    },
    ...(opts.variableMeasured && opts.variableMeasured.length > 0
      ? { variableMeasured: opts.variableMeasured }
      : {}),
    ...(opts.license ? { license: opts.license } : {}),
  };
}

export function buildBreadcrumbJsonLd(
  origin: string,
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${origin}${item.path === '/' ? '/' : item.path}`,
    })),
  };
}

interface StaticSeoEntry {
  title: string;
  description: string;
  crumb: string;
  parentCrumb?: { name: string; path: string };
}

const STATIC_ROUTE_SEO: Record<string, StaticSeoEntry> = {
  '/': {
    title: 'NorthMan Analytics — Financial Research, Economia & Multi-Asset Intelligence Terminal',
    description:
      'Explore NorthMan Terminal (Indian & global equities, proprietary Defense/Bank/IT indices, mutual funds, ETFs, debt ISINs, Shark Lens, IPO Centre, RiskRay) and NorthMan Economia (official global macroeconomic observatory).',
    crumb: 'Terminal Overview',
  },
  '/about': {
    title: 'About NorthMan Analytics — Founder, Mission & MSME Udyam Registration',
    description:
      'Manas Shukla is the Founder & Developer of NorthMan Analytics. Learn about our mission, multi-asset financial intelligence capabilities, transparent data standards, and verified MSME Udyam registration.',
    crumb: 'About NorthMan Analytics',
  },
  '/founder': {
    title: 'Manas Shukla — Founder & Developer of NorthMan Analytics',
    description:
      'Manas Shukla is the Founder & Developer of NorthMan Analytics. Verified facts about the founder, official website, MSME Udyam registration, and platform overview.',
    crumb: 'Founder',
    parentCrumb: { name: 'About NorthMan Analytics', path: '/about' },
  },
  '/markets': {
    title: 'Indian & Global Market Monitor — Equities, Indices & Sector Heatmaps | NorthMan Analytics',
    description:
      'Track Indian NSE/BSE stocks, global equities across US/Europe/Asia, sector heatmaps, valuation multiples, and live market indices.',
    crumb: 'Market Monitor',
  },
  '/news': {
    title: 'Market News — Curated Financial & Macro Headlines | NorthMan Analytics',
    description:
      'Read live categorized market news across Indian equities, global markets, macroeconomics, banking, and corporate developments.',
    crumb: 'Market News',
  },
  '/ipo': {
    title: 'IPO Intelligence Centre — Source-Backed Indian IPO Research | NorthMan Analytics',
    description:
      'Research Indian Mainboard and SME IPOs with disclosed financials, Fresh Issue vs OFS breakdowns, valuation checks, risks, and official SEBI/NSE/BSE links.',
    crumb: 'IPO Centre',
  },
  '/ipo/upcoming': {
    title: 'Open & Upcoming IPOs — RHP & DRHP Filing Pipeline | NorthMan Analytics',
    description:
      'Track Indian Mainboard and SME IPO pipeline separated by RHP filings awaiting dates and DRHP draft filings, linked directly to SEBI, NSE, and BSE.',
    crumb: 'Open & Upcoming',
    parentCrumb: { name: 'IPO Centre', path: '/ipo' },
  },
  '/ipo/calendar': {
    title: 'IPO Calendar & Schedule — Confirmed & Awaited IST Dates | NorthMan Analytics',
    description:
      'Track Indian Mainboard and SME IPO timelines, confirmed vs awaited dates in IST, and direct official exchange calendar links.',
    crumb: 'Calendar',
    parentCrumb: { name: 'IPO Centre', path: '/ipo' },
  },
  '/ipo/library': {
    title: 'IPO Research Library & RHP Calculator | NorthMan Analytics',
    description:
      'Browse source-backed Indian IPO dossiers across positive and negative listing outcomes, plus a local deterministic RHP valuation calculator.',
    crumb: 'Library',
    parentCrumb: { name: 'IPO Centre', path: '/ipo' },
  },
  '/ipo/subscription': {
    title: 'IPO Subscription, Allotment & Official Source Hub | NorthMan Analytics',
    description:
      'Verify IPO bids and allotment status strictly via official registrars (KFin, MUFG Intime, Bigshare, Cameo), NSE, and BSE portals.',
    crumb: 'Subscription & Allotment',
    parentCrumb: { name: 'IPO Centre', path: '/ipo' },
  },
  '/ipo/performance': {
    title: 'IPO Listing Performance Archive — Balanced Historical Outcomes | NorthMan Analytics',
    description:
      'Review historical Indian IPO listing open and day-one closing returns with transparent formulas and sample-size disclosures.',
    crumb: 'Performance',
    parentCrumb: { name: 'IPO Centre', path: '/ipo' },
  },
  '/ipo/learning': {
    title: 'IPO Learning Centre — Plain-English IPO Glossary | NorthMan Analytics',
    description:
      'Learn 21 essential IPO concepts including Fresh Issue vs OFS, P/E, P/B, anchor investors, QIB/NII/Retail categories, and oversubscription.',
    crumb: 'Learning',
    parentCrumb: { name: 'IPO Centre', path: '/ipo' },
  },
  '/indices': {
    title: 'NorthMan Proprietary Indices — Defense, Bank & IT Benchmarks | NorthMan Analytics',
    description:
      'Analyze NorthMan proprietary Equal-Weighted and Market-Cap benchmarks across Indian Defense, Banking, and IT sectors.',
    crumb: 'NorthMan Indices',
  },
  '/index/defense': {
    title: 'NorthMan Defense Index — Constituents, Weights & Valuation | NorthMan Analytics',
    description:
      'Explore all 36 constituents, sector weights, historical performance, and fundamental valuation metrics of the NorthMan Defense Index.',
    crumb: 'Defense Index',
    parentCrumb: { name: 'NorthMan Indices', path: '/indices' },
  },
  '/index/bank': {
    title: 'NorthMan Bank Index — Indian Banking Constituents & Metrics | NorthMan Analytics',
    description:
      'Track all 18 banking constituents, market weights, NII/ROE profiles, and index dynamics inside the NorthMan Bank Index.',
    crumb: 'Bank Index',
    parentCrumb: { name: 'NorthMan Indices', path: '/indices' },
  },
  '/index/it': {
    title: 'NorthMan IT Index — Indian Technology & Software Benchmarks | NorthMan Analytics',
    description:
      'Inspect all 13 constituents, operating margins, and benchmark valuation ratios inside the NorthMan IT Index.',
    crumb: 'IT Index',
    parentCrumb: { name: 'NorthMan Indices', path: '/indices' },
  },
  '/research': {
    title: 'Company Research — Multi-Market Equity Screener & Fundamentals | NorthMan Analytics',
    description:
      'Search and screen Indian and international companies with financial statements, margin trends, capital efficiency ratios, and peer benchmarks.',
    crumb: 'Company Research',
  },
  '/shark-lens': {
    title: 'Shark Lens — Institutional Disclosures, FII/DII Flows & Bulk Deals | NorthMan Analytics',
    description:
      'Examine publicly disclosed institutional holdings, FII/DII flows, block/bulk deals, and 13F position filings via Shark Lens.',
    crumb: 'Shark Lens',
  },
  '/analytics': {
    title: 'Index & Valuation Analytics — Quantitative Attribution | NorthMan Analytics',
    description:
      'Compare constituent weights, P/E, P/B, ROE, and sector attribution across NorthMan Analytics market coverage.',
    crumb: 'Analytics',
  },
  '/riskray': {
    title: 'RiskRay — Multi-Asset Risk Intelligence Framework | NorthMan Analytics',
    description:
      'Evaluate financial, valuation, balance-sheet, liquidity, and rate sensitivity risk factors with the RiskRay diagnostic engine.',
    crumb: 'RiskRay',
  },
  '/asset-intelligence': {
    title: 'Multi-Asset Intelligence — Mutual Funds, ETFs, Debt & Fixed Income | NorthMan Analytics',
    description:
      'Research Indian Mutual Funds, ETFs, Government Securities, NCDs, and sovereign yield curves in one institutional terminal.',
    crumb: 'Asset Intelligence',
  },
  '/asset-intelligence/mutual-funds': {
    title: 'Mutual Fund Intelligence — AMFI Screener, Rolling Returns & Risk Ratios | NorthMan Analytics',
    description:
      'Screen mutual fund schemes across Equity, Debt, and Hybrid categories with official AMFI NAVs, Sharpe, Sortino, and drawdowns.',
    crumb: 'Mutual Funds',
    parentCrumb: { name: 'Asset Intelligence', path: '/asset-intelligence' },
  },
  '/asset-intelligence/etfs': {
    title: 'ETF Research — Tracking Error, Liquidity & Price vs NAV | NorthMan Analytics',
    description:
      'Inspect ETF secondary market pricing vs official AMFI NAV, tracking error, expense ratios, and liquidity metrics.',
    crumb: 'ETF Research',
    parentCrumb: { name: 'Asset Intelligence', path: '/asset-intelligence' },
  },
  '/asset-intelligence/debt': {
    title: 'Debt Securities & Bond ISIN Analytics — YTM, Duration & DCF Shocks | NorthMan Analytics',
    description:
      'Calculate exact ISIN cashflows, YTM, modified duration, convexity, DV01, and yield-shock sensitivities across G-Secs, SDLs, and corporate bonds.',
    crumb: 'Debt Securities',
    parentCrumb: { name: 'Asset Intelligence', path: '/asset-intelligence' },
  },
  '/asset-intelligence/fixed-income': {
    title: 'Fixed Income Analytics — RBI Policy, India G-Sec & US Treasury Curves | NorthMan Analytics',
    description:
      'Monitor sovereign yield curves, RBI policy corridors, 2s10s spreads, and fixed-income duration risk across Indian and US bond benchmarks.',
    crumb: 'Fixed Income Analytics',
    parentCrumb: { name: 'Asset Intelligence', path: '/asset-intelligence' },
  },
  '/learning': {
    title: 'Learning Academy — Video-First Financial Concepts & Ratio Guides | NorthMan Analytics',
    description:
      'Master 67 financial metrics, valuation multiples, fixed-income math, mutual fund ratios, and RiskRay risk concepts through visual explainer lessons.',
    crumb: 'Learning Academy',
  },
  '/contact': {
    title: 'Contact NorthMan Analytics — Official Support & Editorial Inquiries',
    description:
      'Reach NorthMan Analytics via official email and review verified MSME Udyam registration details.',
    crumb: 'Contact',
  },
  '/privacy': {
    title: 'Privacy Policy — NorthMan Analytics',
    description:
      'Understand how NorthMan Analytics handles guest sessions, optional Google authentication, local preferences, and research privacy.',
    crumb: 'Privacy Policy',
  },
  '/terms': {
    title: 'Terms of Use — NorthMan Analytics',
    description:
      'Review informational usage terms, simulator boundaries, and service guidelines for NorthMan Analytics.',
    crumb: 'Terms of Use',
  },
  '/risk-disclosure': {
    title: 'Risk Disclosure — Informational Research & Simulator Notice | NorthMan Analytics',
    description:
      'Read NorthMan Analytics financial risk disclosure, market data delay policies, and non-advisory boundaries.',
    crumb: 'Risk Disclosure',
  },
  '/methodology': {
    title: 'Research & Data Methodology — NorthMan Analytics',
    description:
      'Explore data freshness labels, bond DCF calculation conventions, RiskRay factors, and benchmark methodologies used on NorthMan Analytics.',
    crumb: 'Methodology',
  },
  '/editorial-standards': {
    title: 'Editorial & Data Integrity Standards — NorthMan Analytics',
    description:
      'Learn how NorthMan Analytics distinguishes live feeds from historical snapshots and enforces zero fabricated financial data.',
    crumb: 'Editorial Standards',
  },
  '/legal': {
    title: 'Legal & Governance Center — NorthMan Analytics',
    description:
      'Access NorthMan Analytics Terms of Use, Privacy Policy, Risk Disclosure, AI Disclosure, Cookies & Storage Policy, Market Data Notice, and Privacy Rights.',
    crumb: 'Legal Center',
  },
  '/legal/ai-disclosure': {
    title: 'AI Use & Limitations Disclosure — NorthMan Analytics',
    description:
      'Understand how NorthMan AI routes requests across free-tier models, handles guest limits, and provides deterministic Data Assist fallback.',
    crumb: 'AI Disclosure',
  },
  '/legal/cookies': {
    title: 'Cookies & Browser Storage Policy — NorthMan Analytics',
    description:
      'Transparent inventory of zero tracking cookies, localStorage keys, Firebase authentication storage, and PWA caches used on NorthMan Analytics.',
    crumb: 'Cookies & Storage',
  },
  '/legal/market-data': {
    title: 'Market Data & Third-Party Information Notice — NorthMan Analytics',
    description:
      'Review financial data sources, freshness statuses, exchange non-affiliation, and news attribution on NorthMan Analytics.',
    crumb: 'Market Data Notice',
  },
  '/legal/privacy-rights': {
    title: 'Privacy Rights & Grievance Information — NorthMan Analytics',
    description:
      'Learn how to export or delete data inside NorthMan Analytics and reach our privacy and grievance contact channel.',
    crumb: 'Privacy Rights',
  },
  '/ai': {
    title: 'NorthMan AI — Financial Intelligence Analyst | NorthMan Analytics',
    description: 'Interactive multi-asset financial research workspace inside NorthMan Analytics.',
    crumb: 'NorthMan AI',
  },
  '/portfolio': {
    title: 'Portfolio Workspace | NorthMan Analytics',
    description: 'Personal research portfolio workspace in NorthMan Analytics.',
    crumb: 'Portfolio',
  },
  '/watchlist': {
    title: 'Watchlist Workspace | NorthMan Analytics',
    description: 'Personal research watchlist in NorthMan Analytics.',
    crumb: 'Watchlist',
  },
  '/settings': {
    title: 'Terminal Settings — Theme & Preferences | NorthMan Analytics',
    description: 'Customize Dark, Light, or System appearance and terminal defaults in NorthMan Analytics.',
    crumb: 'Settings',
  },
  '/economia': {
    title: 'NorthMan Economia — Understand the World Through Economics',
    description:
      'Global economic observatory powered by official World Bank, IMF, ILOSTAT, WHO, UN Statistics, Eurostat, and OECD data. Explore countries, indicators, comparisons, and rankings.',
    crumb: 'Economia',
  },
  '/economia/intro': {
    title: 'Entering NorthMan Economia — Global Economic Observatory',
    description: 'Branded transition into NorthMan Economia global macroeconomic intelligence.',
    crumb: 'Economia Intro',
  },
  '/economia/countries': {
    title: 'World Economies & Countries Directory | NorthMan Economia',
    description:
      'Browse sovereign countries, territories, and regional economic aggregates with GDP, population, and indicator coverage.',
    crumb: 'Countries',
    parentCrumb: { name: 'Economia', path: '/economia' },
  },
  '/economia/indicators': {
    title: 'Global Economic Indicator Explorer | NorthMan Economia',
    description:
      'Search official macroeconomic, labour, inflation, trade, demographic, energy, and health indicators across global statistical providers with unit and source metadata.',
    crumb: 'Indicators',
    parentCrumb: { name: 'Economia', path: '/economia' },
  },
  '/economia/compare': {
    title: 'Compare Economies Side by Side | NorthMan Economia',
    description:
      'Compare historical and projected economic indicators across multiple countries with comparability warnings and source attribution.',
    crumb: 'Compare',
    parentCrumb: { name: 'Economia', path: '/economia' },
  },
  '/economia/rankings': {
    title: 'Global Economic Rankings | NorthMan Economia',
    description:
      'Explore country-level rankings with transparent reference period checks, region filters, and aggregate exclusion.',
    crumb: 'Rankings',
    parentCrumb: { name: 'Economia', path: '/economia' },
  },
  '/economia/developments': {
    title: 'Economic Statistical Releases & Updates | NorthMan Economia',
    description:
      'Track recent official dataset updates and statistical catalogue synchronizations inside NorthMan Economia.',
    crumb: 'Developments',
    parentCrumb: { name: 'Economia', path: '/economia' },
  },
  '/economia/sources': {
    title: 'Official Data Sources, Licenses & Health | NorthMan Economia',
    description:
      'Inspect live provider status, licensing classifications, attribution requirements, and real ingested coverage across NorthMan Economia.',
    crumb: 'Sources',
    parentCrumb: { name: 'Economia', path: '/economia' },
  },
};

export function buildRouteSeoMetadata(
  pathname: string,
  configuredOrigin?: string,
  overrides?: { title?: string; description?: string }
): RouteSeoMetadata {
  const origin = getCanonicalSiteOrigin(configuredOrigin);
  const canonicalPath = normalizeCanonicalPath(pathname);
  const canonicalUrl = `${origin}${canonicalPath === '/' ? '/' : canonicalPath}`;
  const noindex = isNoIndexPath(canonicalPath);
  const robots = noindex ? 'noindex, nofollow' : 'index, follow';

  const orgJsonLd = buildOrganizationJsonLd(origin);
  const websiteJsonLd = buildWebSiteJsonLd(origin);

  const staticEntry = STATIC_ROUTE_SEO[canonicalPath];
  if (staticEntry) {
    const title = overrides?.title ?? staticEntry.title;
    const description = overrides?.description ?? staticEntry.description;
    const breadcrumbs: Array<{ name: string; path: string }> = [
      { name: 'Home', path: '/' },
      ...(staticEntry.parentCrumb ? [staticEntry.parentCrumb] : []),
      ...(canonicalPath === '/' ? [] : [{ name: staticEntry.crumb, path: canonicalPath }]),
    ];

    const pageType =
      canonicalPath === '/about'
        ? 'AboutPage'
        : canonicalPath === '/founder'
          ? 'ProfilePage'
          : canonicalPath === '/contact'
            ? 'ContactPage'
            : canonicalPath === '/learning' ||
                canonicalPath === '/markets' ||
                canonicalPath === '/indices' ||
                canonicalPath === '/asset-intelligence'
              ? 'CollectionPage'
              : 'WebPage';

    const pageEntity: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': pageType,
      name: title,
      description,
      url: canonicalUrl,
      isPartOf: { '@type': 'WebSite', name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName, url: origin },
      ...(canonicalPath === '/founder'
        ? { mainEntity: { '@id': `${origin}${NORTHMAN_ORGANIZATION_FACTS.founder.entityFragment}` } }
        : canonicalPath === '/about'
          ? { about: { '@id': `${origin}/#organization` } }
          : {}),
    };

    const productEntities: Array<Record<string, unknown>> = [];
    if (canonicalPath === '/') {
      productEntities.push(
        buildWebApplicationJsonLd(origin, {
          idFragment: '/#terminal',
          name: 'NorthMan Terminal',
          url: `${origin}/`,
          description:
            'Unified financial research web terminal covering Indian and global equities, proprietary sector indices, mutual funds, ETFs, debt ISIN valuations, Shark Lens institutional disclosures, IPO research, RiskRay diagnostics, and financial education.',
          featureList: [
            'Indian (NSE/BSE) & Global Equity Monitor',
            'NorthMan Defense, Bank & IT Sector Indices',
            'Multi-Asset Intelligence (Mutual Funds, ETFs, Debt ISIN DCF, Yield Curves)',
            'Shark Lens Institutional Disclosures',
            'RiskRay Multi-Factor Risk Framework',
            'NorthMan Economia Global Macroeconomic Observatory',
          ],
        }),
        buildWebApplicationJsonLd(origin, {
          idFragment: '/economia#app',
          name: 'NorthMan Economia',
          url: `${origin}/economia`,
          description:
            'Global economic observatory indexing official macroeconomic indicators, country profiles, comparisons, and rankings from World Bank, IMF, Eurostat, UN SDG, WHO GHO, ILOSTAT, and OECD.',
        })
      );
    } else if (canonicalPath === '/economia') {
      productEntities.push(
        buildWebApplicationJsonLd(origin, {
          idFragment: '/economia#app',
          name: 'NorthMan Economia',
          url: `${origin}/economia`,
          description,
          featureList: [
            'Official Country Economic Profiles',
            'Searchable Macroeconomic Indicator Explorer',
            'Cross-Country Comparisons with Comparability Warnings',
            'Sovereign Rankings Separated from Aggregates',
            'Transparent Provider Licensing & Status Registry',
          ],
        }),
        buildDatasetJsonLd(origin, {
          idFragment: '/economia#dataset',
          name: 'NorthMan Economia — Official Global Macroeconomic Data Catalogue',
          url: `${origin}/economia`,
          description,
          variableMeasured: ['GDP', 'Inflation', 'Population', 'Labour Market', 'Trade', 'Public Finance', 'Health'],
        })
      );
    } else if (
      canonicalPath === '/economia/countries' ||
      canonicalPath === '/economia/indicators' ||
      canonicalPath === '/economia/rankings' ||
      canonicalPath === '/economia/sources'
    ) {
      productEntities.push(
        buildDatasetJsonLd(origin, {
          idFragment: `${canonicalPath}#dataset`,
          name: title,
          url: canonicalUrl,
          description,
        })
      );
    } else if (canonicalPath === '/riskray') {
      productEntities.push(
        buildWebApplicationJsonLd(origin, {
          idFragment: '/riskray#app',
          name: 'RiskRay — Multi-Asset Risk Intelligence Framework',
          url: `${origin}/riskray`,
          description,
          featureList: [
            'Universal Risk Layer (Earnings Quality, Leverage, Governance)',
            'Conditional Risk Layer (Concentration, FX Exposure)',
            'Industry-Specific Risk Layer (Defence, Banking, IT)',
          ],
        })
      );
    } else if (
      canonicalPath === '/index/defense' ||
      canonicalPath === '/index/bank' ||
      canonicalPath === '/index/it'
    ) {
      productEntities.push(
        buildDatasetJsonLd(origin, {
          idFragment: `${canonicalPath}#dataset`,
          name: staticEntry.crumb === 'Defense Index'
            ? 'NorthMan Defense Index'
            : staticEntry.crumb === 'Bank Index'
              ? 'NorthMan Bank Index'
              : 'NorthMan IT Index',
          url: canonicalUrl,
          description,
        })
      );
    } else if (
      canonicalPath === '/markets' ||
      canonicalPath === '/research' ||
      canonicalPath === '/asset-intelligence' ||
      canonicalPath === '/shark-lens' ||
      canonicalPath === '/ipo'
    ) {
      productEntities.push(
        buildWebApplicationJsonLd(origin, {
          idFragment: `${canonicalPath}#app`,
          name: staticEntry.crumb,
          url: canonicalUrl,
          description,
        })
      );
    }

    const jsonLd: Array<Record<string, unknown>> = noindex
      ? []
      : [
          orgJsonLd,
          ...(canonicalPath === '/' ||
          canonicalPath === '/about' ||
          canonicalPath === '/founder' ||
          canonicalPath === '/contact'
            ? [buildFounderPersonJsonLd(origin)]
            : []),
          ...(canonicalPath === '/' ? [websiteJsonLd] : []),
          ...productEntities,
          pageEntity,
          buildBreadcrumbJsonLd(origin, breadcrumbs),
        ];

    return {
      title,
      description,
      canonicalPath,
      canonicalUrl,
      robots,
      ogType: 'website',
      breadcrumbs,
      jsonLd,
    };
  }

  // Dynamic routes: /learning/:slug
  if (canonicalPath.startsWith('/learning/')) {
    const rawSlug = decodeURIComponent(canonicalPath.replace('/learning/', ''));
    const concept =
      getCompletedConceptBySlug(rawSlug) ??
      (() => {
        const resolved = resolveLearningConceptId(rawSlug);
        return resolved ? getCompletedConceptBySlug(resolved) : undefined;
      })();

    const lessonTitle = concept ? `${concept.title} — Meaning, Formula & Examples` : `${rawSlug.replace(/-/g, ' ')} — Financial Lesson`;
    const title = overrides?.title ?? `${lessonTitle} | NorthMan Learning`;
    const description =
      overrides?.description ??
      (concept?.shortMeaning ||
        `Understand ${lessonTitle} with formulas, illustrative calculations, and common analytical pitfalls on NorthMan Analytics.`);

    const breadcrumbs = [
      { name: 'Home', path: '/' },
      { name: 'Learning Academy', path: '/learning' },
      { name: concept?.title ?? rawSlug, path: canonicalPath },
    ];

    const jsonLd: Array<Record<string, unknown>> = [
      orgJsonLd,
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: lessonTitle,
        description,
        url: canonicalUrl,
        author: { '@type': 'Organization', name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName },
        publisher: { '@type': 'Organization', name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName, url: origin },
        about: concept ? { '@type': 'DefinedTerm', name: concept.title, description: concept.shortMeaning } : undefined,
      },
      ...(concept
        ? [
            {
              '@context': 'https://schema.org',
              '@type': 'VideoObject',
              name: concept.videoTitle,
              description: concept.shortMeaning,
              thumbnailUrl: `${origin}/pwa-512x512.png`,
              uploadDate: NORTHMAN_ORGANIZATION_FACTS.commencementIso,
              duration: `PT${concept.videoDurationSeconds}S`,
              transcript: concept.videoScenes
                .map((sc) => `${sc.title}: ${sc.narrationText}`)
                .join(' '),
              publisher: {
                '@type': 'Organization',
                name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName,
                url: origin,
              },
            },
          ]
        : []),
      buildBreadcrumbJsonLd(origin, breadcrumbs),
    ];

    return {
      title,
      description,
      canonicalPath,
      canonicalUrl,
      robots,
      ogType: 'article',
      breadcrumbs,
      jsonLd,
    };
  }

  // Dynamic routes: /news/:slug
  if (canonicalPath.startsWith('/news/')) {
    const rawSlug = decodeURIComponent(canonicalPath.slice('/news/'.length));
    const readable = rawSlug.split('--')[0].replace(/-/g, ' ').trim() || 'Market News Dispatch';
    const title = overrides?.title ?? `${readable} | NorthMan Market News`;
    const description =
      overrides?.description ??
      `Read financial market news coverage and source attribution for "${readable}" on NorthMan Analytics.`;
    const breadcrumbs = [
      { name: 'Home', path: '/' },
      { name: 'Market News', path: '/news' },
      { name: readable, path: canonicalPath },
    ];
    return {
      title,
      description,
      canonicalPath,
      canonicalUrl,
      robots,
      ogType: 'article',
      breadcrumbs,
      jsonLd: [
        orgJsonLd,
        {
          '@context': 'https://schema.org',
          '@type': 'NewsArticle',
          headline: overrides?.title ?? readable,
          description,
          url: canonicalUrl,
          publisher: {
            '@type': 'Organization',
            name: NORTHMAN_ORGANIZATION_FACTS.enterpriseName,
            url: origin,
          },
        },
        buildBreadcrumbJsonLd(origin, breadcrumbs),
      ],
    };
  }

  // Dynamic stock / index / asset routes
  let title = overrides?.title ?? 'NorthMan Analytics — Financial Intelligence Terminal';
  let description =
    overrides?.description ??
    'Financial research, multi-asset intelligence, and market analytics on NorthMan Analytics.';
  const breadcrumbs: Array<{ name: string; path: string }> = [{ name: 'Home', path: '/' }];

  if (canonicalPath.startsWith('/stocks/')) {
    const sym = decodeURIComponent(canonicalPath.replace('/stocks/', '')).toUpperCase();
    title = overrides?.title ?? `${sym} Share Price, Financials & Peers — Indian Equity Research | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Analyze ${sym} fundamentals, ROE/ROCE, margins, valuation multiples, OHLCV charts, and peer comparisons on NorthMan Analytics.`;
    breadcrumbs.push({ name: 'Indian Markets', path: '/markets' }, { name: sym, path: canonicalPath });
  } else if (canonicalPath.startsWith('/global/stocks/')) {
    const sym = decodeURIComponent(canonicalPath.replace('/global/stocks/', '')).toUpperCase();
    title = overrides?.title ?? `${sym} Global Equity Research, Valuation & Charts | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Inspect ${sym} financial ratios, price trends, valuation metrics, and global peer analytics on NorthMan Analytics.`;
    breadcrumbs.push({ name: 'Global Markets', path: '/markets?region=global' }, { name: sym, path: canonicalPath });
  } else if (canonicalPath.startsWith('/markets/indices/')) {
    const slug = decodeURIComponent(canonicalPath.replace('/markets/indices/', '')).toUpperCase();
    title = overrides?.title ?? `${slug} Indian Index Overview & Historical Performance | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Inspect ${slug} market breadth, constituent drivers, and multi-period trend charts on NorthMan Analytics.`;
    breadcrumbs.push({ name: 'Markets', path: '/markets' }, { name: slug, path: canonicalPath });
  } else if (canonicalPath.startsWith('/global/indices/')) {
    const slug = decodeURIComponent(canonicalPath.replace('/global/indices/', '')).toUpperCase();
    title = overrides?.title ?? `${slug} Global Benchmark Index Analytics | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Track ${slug} global equity benchmark levels and historical curves on NorthMan Analytics.`;
    breadcrumbs.push({ name: 'Global Markets', path: '/markets?region=global' }, { name: slug, path: canonicalPath });
  } else if (canonicalPath.startsWith('/markets/industries/')) {
    const slug = decodeURIComponent(canonicalPath.replace('/markets/industries/', '')).replace(/-/g, ' ');
    title = overrides?.title ?? `${slug} Sector & Industry Equity Research | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Explore companies, valuation medians, and sector leadership across ${slug} on NorthMan Analytics.`;
    breadcrumbs.push({ name: 'Markets', path: '/markets' }, { name: slug, path: canonicalPath });
  } else if (canonicalPath.startsWith('/asset-intelligence/mutual-funds/')) {
    const code = decodeURIComponent(canonicalPath.replace('/asset-intelligence/mutual-funds/', ''));
    title = overrides?.title ?? `Mutual Fund Scheme ${code} — NAV, Returns & Risk | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Analyze AMFI mutual fund scheme ${code} rolling performance, Sharpe, Sortino, drawdown, and expense metrics.`;
    breadcrumbs.push({ name: 'Mutual Funds', path: '/asset-intelligence/mutual-funds' }, { name: code, path: canonicalPath });
  } else if (canonicalPath.startsWith('/asset-intelligence/etfs/')) {
    const sym = decodeURIComponent(canonicalPath.replace('/asset-intelligence/etfs/', '')).toUpperCase();
    title = overrides?.title ?? `${sym} ETF Research — Price vs NAV & Tracking Error | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Evaluate ${sym} ETF liquidity, market price vs official AMFI NAV spread, and tracking accuracy on NorthMan Analytics.`;
    breadcrumbs.push({ name: 'ETF Research', path: '/asset-intelligence/etfs' }, { name: sym, path: canonicalPath });
  } else if (canonicalPath.startsWith('/asset-intelligence/debt/')) {
    const isin = decodeURIComponent(canonicalPath.replace('/asset-intelligence/debt/', '')).toUpperCase();
    title = overrides?.title ?? `Debt Security ${isin} — Exact YTM, Duration & DCF | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Inspect ${isin} fixed-income cashflows, yield to maturity, modified duration, convexity, and interest-rate shocks.`;
    breadcrumbs.push({ name: 'Debt Securities', path: '/asset-intelligence/debt' }, { name: isin, path: canonicalPath });
  } else if (canonicalPath.startsWith('/shark-lens/institutions/')) {
    const inst = decodeURIComponent(canonicalPath.replace('/shark-lens/institutions/', '')).toUpperCase();
    title = overrides?.title ?? `${inst} Institutional Holdings Profile — Shark Lens | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Inspect publicly disclosed equity holdings and institutional filings for ${inst} via Shark Lens.`;
    breadcrumbs.push({ name: 'Shark Lens', path: '/shark-lens' }, { name: inst, path: canonicalPath });
  } else if (canonicalPath.startsWith('/ipo/')) {
    const slug = decodeURIComponent(canonicalPath.replace('/ipo/', ''));
    const readable = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    title = overrides?.title ?? `${readable} IPO Research Dossier | NorthMan Analytics`;
    description =
      overrides?.description ??
      `Source-backed Indian IPO research dossier for ${readable}: business model, Fresh vs OFS split, disclosed financials, valuation checks, risks, and official filings.`;
    breadcrumbs.push({ name: 'IPO Centre', path: '/ipo' }, { name: readable, path: canonicalPath });
  } else if (canonicalPath.startsWith('/economia/countries/')) {
    const slug = decodeURIComponent(canonicalPath.replace('/economia/countries/', ''));
    const readable = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    title = overrides?.title ?? `${readable} Economic Profile — GDP, Inflation & Labour | NorthMan Economia`;
    description =
      overrides?.description ??
      `Explore ${readable} macroeconomic indicators, historical trends, coverage matrix, and official World Bank & IMF statistics on NorthMan Economia.`;
    breadcrumbs.push({ name: 'Economia', path: '/economia' }, { name: 'Countries', path: '/economia/countries' }, { name: readable, path: canonicalPath });
  } else if (canonicalPath.startsWith('/economia/indicators/')) {
    const id = decodeURIComponent(canonicalPath.replace('/economia/indicators/', ''));
    title = overrides?.title ?? `Indicator ${id} — Global Series & Attribution | NorthMan Economia`;
    description =
      overrides?.description ??
      `Inspect definitions, methodology, country series, and historical data for economic indicator ${id} on NorthMan Economia.`;
    breadcrumbs.push({ name: 'Economia', path: '/economia' }, { name: 'Indicators', path: '/economia/indicators' }, { name: id, path: canonicalPath });
  } else if (noindex) {
    title = overrides?.title ?? 'NorthMan Paper Trading Workspace | NorthMan Analytics';
    description =
      overrides?.description ?? 'Authenticated US Paper Trading simulator inside NorthMan Analytics.';
    breadcrumbs.push({ name: 'Paper Trading', path: canonicalPath });
  } else {
    breadcrumbs.push({ name: canonicalPath.replace(/^\//, ''), path: canonicalPath });
  }

  return {
    title,
    description,
    canonicalPath,
    canonicalUrl,
    robots,
    ogType: 'website',
    breadcrumbs,
    jsonLd: noindex
      ? []
      : [
          orgJsonLd,
          {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: title,
            description,
            url: canonicalUrl,
          },
          buildBreadcrumbJsonLd(origin, breadcrumbs),
        ],
  };
}
