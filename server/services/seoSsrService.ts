import type { Request } from 'express';
import { NORTHMAN_ORGANIZATION_FACTS } from '../../src/data/aboutNorthManData.ts';
import { COMPLETED_LEARNING_CONCEPTS } from '../../src/data/learning/index.ts';
import {
  buildRouteSeoMetadata,
  getCanonicalSiteOrigin,
  isNoIndexPath,
} from '../../src/utils/seo.ts';
import { securityMaster } from './securityMaster.ts';
import { globalEquityService } from './globalEquityService.ts';
import { mutualFundService } from './mutualFundService.ts';
import { etfResearchService } from './etfResearchService.ts';
import { debtSecuritiesService } from './debtSecuritiesService.ts';
import { getIndianIndexDirectory } from './indianIndexService.ts';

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

export function resolvePublicOriginForServer(_req?: Request): string {
  return getCanonicalSiteOrigin(process.env.VITE_SITE_URL || process.env.APP_URL);
}

export function buildRobotsTxt(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /paper/',
    'Disallow: /ai',
    'Disallow: /portfolio',
    'Disallow: /watchlist',
    'Disallow: /settings',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export async function buildDynamicSitemapXml(origin: string): Promise<string> {
  const urls = new Map<string, { changefreq: string; priority: string; lastmod?: string }>();
  const todayIso = new Date().toISOString().slice(0, 10);

  const add = (path: string, changefreq: string, priority: string, lastmod = todayIso) => {
    const clean = path === '/' ? '/' : path.replace(/\/+$/, '');
    if (isNoIndexPath(clean)) return;
    if (!urls.has(clean)) {
      urls.set(clean, { changefreq, priority, lastmod });
    }
  };

  // Core Public Platform Routes
  add('/', 'hourly', '1.0');
  add('/about', 'monthly', '0.9');
  add('/markets', 'hourly', '0.9');
  add('/news', 'hourly', '0.8');
  add('/indices', 'daily', '0.8');
  add('/index/defense', 'daily', '0.8');
  add('/index/bank', 'daily', '0.8');
  add('/index/it', 'daily', '0.8');
  add('/research', 'daily', '0.8');
  add('/shark-lens', 'daily', '0.8');
  add('/analytics', 'daily', '0.8');
  add('/riskray', 'weekly', '0.8');
  add('/asset-intelligence', 'daily', '0.9');
  add('/asset-intelligence/mutual-funds', 'daily', '0.8');
  add('/asset-intelligence/etfs', 'daily', '0.8');
  add('/asset-intelligence/debt', 'daily', '0.8');
  add('/asset-intelligence/fixed-income', 'daily', '0.8');
  add('/learning', 'weekly', '0.9');
  add('/contact', 'monthly', '0.6');
  add('/methodology', 'monthly', '0.7');
  add('/editorial-standards', 'monthly', '0.7');
  add('/privacy', 'yearly', '0.4');
  add('/terms', 'yearly', '0.4');
  add('/risk-disclosure', 'yearly', '0.5');

  // All 67 Learning Academy Lessons
  for (const concept of COMPLETED_LEARNING_CONCEPTS) {
    add(`/learning/${encodeURIComponent(concept.slug)}`, 'monthly', '0.75');
  }

  // Indian Benchmark Indices & Top Public Equities / Multi-Asset Entries (safe bounded inclusion)
  try {
    const [indianIdx, indiaStocks, globalStocks, mfDir, etfDir, debtDir] = await Promise.all([
      getIndianIndexDirectory().catch(() => null),
      securityMaster.queryUniverse({ page: 1, pageSize: 60, sortBy: 'marketCapCr', sortDir: 'desc' }).catch(() => null),
      globalEquityService.queryGlobalUniverse({ region: 'all', page: 1, pageSize: 40, sortBy: 'marketCap', sortDir: 'desc' }).catch(() => null),
      mutualFundService.queryDirectory({ page: 1, pageSize: 40 }).catch(() => null),
      etfResearchService.queryDirectory({ page: 1, pageSize: 40 }).catch(() => null),
      debtSecuritiesService.queryDirectory({ page: 1, pageSize: 40 }).catch(() => null),
    ]);

    for (const idx of indianIdx?.items ?? []) {
      add(`/markets/indices/${encodeURIComponent(idx.slug)}`, 'daily', '0.7');
    }
    for (const st of indiaStocks?.items ?? []) {
      add(`/stocks/${encodeURIComponent(st.nseSymbol || st.primarySymbol)}`, 'daily', '0.7');
    }
    for (const gst of globalStocks?.items ?? []) {
      add(`/global/stocks/${encodeURIComponent(gst.symbol)}`, 'daily', '0.7');
    }
    for (const mf of mfDir?.items ?? []) {
      add(`/asset-intelligence/mutual-funds/${encodeURIComponent(mf.schemeCode)}`, 'daily', '0.65');
    }
    for (const etf of etfDir?.items ?? []) {
      add(`/asset-intelligence/etfs/${encodeURIComponent(etf.symbol)}`, 'daily', '0.65');
    }
    for (const d of debtDir?.items ?? []) {
      add(`/asset-intelligence/debt/${encodeURIComponent(d.isin)}`, 'daily', '0.65');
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
        `    <changefreq>${meta.changefreq}</changefreq>`,
        `    <priority>${meta.priority}</priority>`,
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

function buildPublicSsrSnapshotHtml(pathname: string, title: string, description: string): string {
  const facts = NORTHMAN_ORGANIZATION_FACTS;
  const aboutBlock =
    pathname === '/about'
      ? `<section>
          <h2>Verified MSME Udyam Registration</h2>
          <p>Enterprise Name: ${escapeHtml(facts.enterpriseName)} | URN: ${escapeHtml(facts.udyamRegistrationNumber)} | Type: ${escapeHtml(facts.enterpriseType)} (${escapeHtml(facts.classificationYear)})</p>
          <p>Location: ${escapeHtml(facts.registeredLocation.displayLine)} | Email: ${escapeHtml(facts.officialEmail)}</p>
          <p>NIC Codes: 63121 &amp; 63122. ${escapeHtml(facts.regulatoryBoundaryNote)}</p>
        </section>`
      : '';

  return `<main data-seo-ssr="true" style="max-width:960px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(description)}</p>
    ${aboutBlock}
    <nav aria-label="Primary NorthMan Analytics Pages">
      <a href="/">Terminal Overview</a> ·
      <a href="/about">About NorthMan Analytics</a> ·
      <a href="/markets">Markets</a> ·
      <a href="/asset-intelligence">Asset Intelligence</a> ·
      <a href="/learning">Learning Academy</a> ·
      <a href="/methodology">Methodology</a> ·
      <a href="/contact">Contact</a>
    </nav>
  </main>`;
}

export function injectSeoIntoHtmlTemplate(
  htmlTemplate: string,
  pathname: string,
  origin: string
): string {
  const seo = buildRouteSeoMetadata(pathname, origin);
  const safeTitle = escapeHtml(seo.title);
  const safeDesc = escapeHtml(seo.description);
  const safeRobots = escapeHtml(seo.robots);
  const safeCanonical = escapeHtml(seo.canonicalUrl);
  const jsonLdStr = JSON.stringify(seo.jsonLd.length === 1 ? seo.jsonLd[0] : seo.jsonLd).replace(
    /<\//g,
    '<\\/'
  );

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
    );

  const extraHeadTags = [
    `<meta name="robots" content="${safeRobots}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:site_name" content="NorthMan Analytics" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    seo.jsonLd.length > 0
      ? `<script id="northman-jsonld" type="application/ld+json">${jsonLdStr}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  html = html.replace('</head>', `    ${extraHeadTags}\n  </head>`);

  if (!isNoIndexPath(seo.canonicalPath)) {
    const ssrInner = buildPublicSsrSnapshotHtml(seo.canonicalPath, seo.title, seo.description);
    html = html.replace('<div id="root"></div>', `<div id="root">${ssrInner}</div>`);
  }

  return html;
}
