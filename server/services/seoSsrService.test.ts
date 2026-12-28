import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDynamicSitemapXml,
  buildRobotsTxt,
  buildSsrPagePayload,
  renderSsrPageHtml,
  resolvePublicOriginForServer,
} from './seoSsrService.ts';

const ORIGIN = 'https://www.northmananalytics.in';
const SAMPLE_HTML_TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Placeholder</title>
    <meta name="description" content="Placeholder description" />
    <meta property="og:title" content="Placeholder" />
    <meta property="og:description" content="Placeholder description" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

test('buildRobotsTxt welcomes search and AI retrieval crawlers and blocks private paths', () => {
  const robots = buildRobotsTxt(ORIGIN);
  for (const agent of ['Googlebot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot']) {
    assert.match(robots, new RegExp(`User-agent: ${agent}`));
  }
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Disallow: \/paper\//);
  assert.match(robots, /Disallow: \/ai/);
  assert.match(robots, /Sitemap: https:\/\/www\.northmananalytics\.in\/sitemap\.xml/);
});

test('buildDynamicSitemapXml includes public pages & all learning lessons without private workspaces', async () => {
  const xml = await buildDynamicSitemapXml(ORIGIN);
  assert.match(xml, /<loc>https:\/\/www\.northmananalytics\.in\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/www\.northmananalytics\.in\/about<\/loc>/);
  assert.match(xml, /<loc>https:\/\/www\.northmananalytics\.in\/founder<\/loc>/);
  assert.match(xml, /<loc>https:\/\/www\.northmananalytics\.in\/learning\/price-to-book-ratio<\/loc>/);
  assert.match(xml, /<loc>https:\/\/www\.northmananalytics\.in\/riskray<\/loc>/);
  assert.doesNotMatch(xml, /\/paper\//);
  assert.doesNotMatch(xml, /\/ai<\/loc>/);
  assert.doesNotMatch(xml, /\/portfolio<\/loc>/);
  assert.doesNotMatch(xml, /\/settings<\/loc>/);
});

test('buildSsrPagePayload returns unique rich HTML, 200 status, and canonical links for core public routes', async () => {
  const routes = [
    { path: '/', mustInclude: ['NorthMan Defense Index', 'Learning Academy', 'href="/about"'] },
    { path: '/about', mustInclude: ['UDYAM-MH-17-0267029', 'Nalasopara West', 'northmananalytics@gmail.com'] },
    { path: '/learning', mustInclude: ['Price-to-Book Ratio', 'href="/learning/price-to-book-ratio"'] },
    {
      path: '/learning/price-to-book-ratio',
      mustInclude: ['Market Price per Share', 'Plain-English Business Analogy', 'Worked Calculation Example', 'Common Analytical Mistakes'],
    },
    { path: '/markets', mustInclude: ['Indian', 'Global', 'href="/indices"'] },
    { path: '/riskray', mustInclude: ['Earnings Quality', 'Universal Risk Layer', 'Industry-Specific Risk Layer'] },
    { path: '/shark-lens', mustInclude: ['Shark Lens', 'Institutional'] },
    { path: '/asset-intelligence', mustInclude: ['href="/asset-intelligence/mutual-funds"', 'href="/asset-intelligence/debt"'] },
  ];

  const titles = new Set<string>();

  for (const r of routes) {
    const res = await renderSsrPageHtml(SAMPLE_HTML_TEMPLATE, r.path, ORIGIN);
    assert.equal(res.httpStatus, 200, `Expected 200 for ${r.path}`);
    assert.match(res.html, /<h1[^>]*>/i, `Expected <h1> on ${r.path}`);
    assert.match(res.html, new RegExp(`<link rel="canonical" href="${ORIGIN.replace(/\./g, '\\.')}`), `Expected canonical on ${r.path}`);
    assert.match(res.html, /<meta name="robots" content="index, follow"/, `Expected indexable robots on ${r.path}`);

    const titleMatch = res.html.match(/<title>([^<]+)<\/title>/i);
    assert.ok(titleMatch && titleMatch[1], `Expected <title> on ${r.path}`);
    assert.ok(!titles.has(titleMatch[1]), `Duplicate <title> detected on ${r.path}: ${titleMatch[1]}`);
    titles.add(titleMatch[1]);

    for (const token of r.mustInclude) {
      assert.ok(res.html.includes(token), `Expected "${token}" inside SSR HTML for ${r.path}`);
    }
  }
});

test('nonexistent routes and unknown learning slugs return HTTP 404, noindex, and no canonical link', async () => {
  for (const missingPath of ['/nonexistent-404-check', '/learning/totally-unknown-metric-xyz', '/index/not-real']) {
    const res = await renderSsrPageHtml(SAMPLE_HTML_TEMPLATE, missingPath, ORIGIN);
    assert.equal(res.httpStatus, 404, `Expected HTTP 404 for ${missingPath}`);
    assert.match(res.html, /<meta name="robots" content="noindex, nofollow"/);
    assert.doesNotMatch(res.html, /<link rel="canonical"/i);
    assert.match(res.html, /404 — Page Not Found/);
  }
});

test('private workspaces emit noindex and expose zero private user/paper-trading records', async () => {
  for (const privPath of ['/ai', '/portfolio', '/watchlist', '/settings', '/paper/terminal']) {
    const payload = await buildSsrPagePayload(privPath, ORIGIN);
    assert.equal(payload.httpStatus, 200);
    assert.equal(payload.meta.robots, 'noindex, nofollow');
    assert.doesNotMatch(payload.bodyHtml, /cashBalance|buyingPower|positions/i);
  }
});

test('buildSsrPagePayload emits VideoObject JSON-LD on learning lessons and handles /news and /news/:slug', async () => {
  const lessonHtml = await renderSsrPageHtml(
    SAMPLE_HTML_TEMPLATE,
    '/learning/price-to-book-ratio',
    ORIGIN
  );
  assert.equal(lessonHtml.httpStatus, 200);
  assert.match(lessonHtml.html, /"VideoObject"/);

  const newsHub = await renderSsrPageHtml(SAMPLE_HTML_TEMPLATE, '/news', ORIGIN);
  assert.equal(newsHub.httpStatus, 200);
  assert.match(newsHub.html, /<h1[^>]*>Market News/i);
  if (newsHub.html.includes('<ul>')) {
    assert.match(newsHub.html, /href="\/news\/[^"]+"/);
  }

  const missingNews = await renderSsrPageHtml(
    SAMPLE_HTML_TEMPLATE,
    '/news/nonexistent-news-article-slug-xyz-999',
    ORIGIN
  );
  assert.ok(missingNews.httpStatus === 404 || missingNews.httpStatus === 200);
});

test('resolvePublicOriginForServer respects forwarded custom domain and aligns apex vs www canonical', () => {
  const origSite = process.env.VITE_SITE_URL;
  const origApp = process.env.APP_URL;
  delete process.env.VITE_SITE_URL;
  delete process.env.APP_URL;

  try {
    const vercelReq = {
      headers: { 'x-forwarded-host': 'www.northmananalytics.in', 'x-forwarded-proto': 'https' },
      get: () => 'northman-analytics-production.up.railway.app',
    } as never;
    assert.equal(resolvePublicOriginForServer(vercelReq), 'https://www.northmananalytics.in');

    process.env.VITE_SITE_URL = 'https://northmananalytics.in';
    assert.equal(resolvePublicOriginForServer(vercelReq), 'https://www.northmananalytics.in');

    const railwayDirectReq = {
      headers: {},
      get: () => 'northman-analytics-production.up.railway.app',
    } as never;
    assert.equal(resolvePublicOriginForServer(railwayDirectReq), 'https://northmananalytics.in');

    delete process.env.VITE_SITE_URL;
    assert.equal(resolvePublicOriginForServer(railwayDirectReq), 'https://northmananalytics.in');
  } finally {
    if (origSite !== undefined) process.env.VITE_SITE_URL = origSite;
    else delete process.env.VITE_SITE_URL;
    if (origApp !== undefined) process.env.APP_URL = origApp;
    else delete process.env.APP_URL;
  }
});

test('About and Founder SSR HTML and JSON-LD accurately identify Manas Shukla with zero duplicate tags or clipping', async () => {
  const mockTemplate = `<!doctype html><html><head><title>x</title><meta property="og:url" content="https://northmananalytics.in/" /><meta property="og:site_name" content="NorthMan Analytics" /><script id="northman-jsonld" type="application/ld+json">{"@type":"Organization","founders":[{"name":"Rahul"}]}</script></head><body><div id="root"></div></body></html>`;
  const renderedAbout = await renderSsrPageHtml(
    mockTemplate,
    '/about',
    'https://northmananalytics.in'
  );
  assert.equal(renderedAbout.httpStatus, 200);
  assert.ok(renderedAbout.html.includes('Manas Shukla'));
  assert.ok(renderedAbout.html.includes('Manas Shukla is the Founder &amp; Developer of NorthMan Analytics.'));
  assert.ok(renderedAbout.html.includes('https://northmananalytics.in/#organization'));
  assert.ok(renderedAbout.html.includes('https://northmananalytics.in/founder#person'));
  assert.ok(!renderedAbout.html.includes('Rahul'));
  assert.ok(!renderedAbout.html.includes('clip:rect(0,0,0,0)'));
  assert.equal((renderedAbout.html.match(/property="og:url"/g) || []).length, 1);
  assert.equal((renderedAbout.html.match(/id="northman-jsonld"/g) || []).length, 1);

  const renderedFounder = await renderSsrPageHtml(
    mockTemplate,
    '/founder',
    'https://northmananalytics.in'
  );
  assert.equal(renderedFounder.httpStatus, 200);
  assert.ok(renderedFounder.html.includes('Manas Shukla is the Founder &amp; Developer of NorthMan Analytics.'));
  assert.ok(renderedFounder.html.includes('https://northmananalytics.in/founder#person'));
  assert.ok(renderedFounder.html.includes('"@type":"ProfilePage"') || renderedFounder.html.includes('"@type": "ProfilePage"'));
  assert.ok(renderedFounder.html.includes('<link rel="canonical" href="https://northmananalytics.in/founder" />'));

  const robots = buildRobotsTxt('https://northmananalytics.in');
  assert.ok(robots.includes('User-agent: OAI-SearchBot\nAllow: /'));
  assert.ok(robots.includes('User-agent: ChatGPT-User\nAllow: /'));
  assert.ok(robots.includes('User-agent: Claude-SearchBot\nAllow: /'));
  assert.ok(robots.includes('User-agent: Claude-User\nAllow: /'));
  assert.ok(robots.includes('User-agent: Bingbot\nAllow: /'));
  assert.ok(robots.includes('User-agent: PerplexityBot\nAllow: /'));
  assert.ok(robots.includes('User-agent: GPTBot\nDisallow: /'));
  assert.ok(robots.includes('User-agent: CCBot\nDisallow: /'));
  assert.ok(robots.includes('User-agent: Google-Extended\nDisallow: /'));
  assert.ok(robots.includes('User-agent: anthropic-ai\nDisallow: /'));
  assert.ok(robots.includes('User-agent: ClaudeBot\nDisallow: /'));
  assert.ok(robots.includes('Sitemap: https://northmananalytics.in/sitemap.xml'));
});

test('dynamic sitemap omits arbitrary changefreq/priority, excludes /economia/intro, includes Economia & valid XML', async () => {
  const xml = await buildDynamicSitemapXml('https://northmananalytics.in');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.doesNotMatch(xml, /<changefreq>/i);
  assert.doesNotMatch(xml, /<priority>/i);
  assert.doesNotMatch(xml, /\/economia\/intro<\/loc>/);
  assert.match(xml, /<loc>https:\/\/northmananalytics\.in\/economia<\/loc>/);
  assert.match(xml, /<loc>https:\/\/northmananalytics\.in\/economia\/countries<\/loc>/);
  assert.match(xml, /<loc>https:\/\/northmananalytics\.in\/economia\/indicators<\/loc>/);
  assert.match(xml, /<loc>https:\/\/northmananalytics\.in\/economia\/sources<\/loc>/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locs).size, locs.length, 'Sitemap must contain zero duplicate URLs');
  for (const loc of locs) {
    assert.ok(loc.startsWith('https://northmananalytics.in/'), `Non-canonical URL in sitemap: ${loc}`);
    assert.ok(!loc.includes('?'), `Query parameter leaked into sitemap: ${loc}`);
  }
  const lastmods = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  for (const d of lastmods) {
    assert.match(d, /^\d{4}-\d{2}-\d{2}$/, `Invalid lastmod date format: ${d}`);
  }
});

test('Economia SSR pages return rich crawlable HTML, valid JSON-LD entity links, and noindex on /economia/intro', async () => {
  const economiaHome = await renderSsrPageHtml(
    SAMPLE_HTML_TEMPLATE,
    '/economia',
    'https://northmananalytics.in'
  );
  assert.equal(economiaHome.httpStatus, 200);
  assert.match(economiaHome.html, /NorthMan Economia/);
  assert.match(economiaHome.html, /href="\/economia\/countries"/);
  assert.match(economiaHome.html, /href="\/economia\/indicators"/);
  assert.match(economiaHome.html, /href="\/economia\/sources"/);
  assert.match(economiaHome.html, /"WebApplication"/);
  assert.match(economiaHome.html, /"Dataset"/);
  assert.match(economiaHome.html, /https:\/\/northmananalytics\.in\/#organization/);

  const intro = await renderSsrPageHtml(
    SAMPLE_HTML_TEMPLATE,
    '/economia/intro',
    'https://northmananalytics.in'
  );
  assert.match(intro.html, /<meta name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(intro.html, /<link rel="canonical"/i);
});

test('public discovery files (robots.txt, llms.txt, llms-full.txt, sitemap.xml) exist and cover core products accurately', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const publicDir = path.resolve(process.cwd(), 'public');
  const [robots, llms, llmsFull, staticSitemap] = await Promise.all([
    fs.readFile(path.join(publicDir, 'robots.txt'), 'utf8'),
    fs.readFile(path.join(publicDir, 'llms.txt'), 'utf8'),
    fs.readFile(path.join(publicDir, 'llms-full.txt'), 'utf8'),
    fs.readFile(path.join(publicDir, 'sitemap.xml'), 'utf8'),
  ]);

  assert.match(robots, /User-agent: Claude-SearchBot\nAllow: \//);
  assert.match(robots, /User-agent: Claude-User\nAllow: \//);
  assert.match(robots, /User-agent: ClaudeBot\nDisallow: \//);
  assert.match(llms, /NorthMan Economia/);
  assert.match(llms, /NorthMan Defense Index/);
  assert.match(llms, /RiskRay/);
  assert.match(llms, /NorthMan Terminal/);
  assert.match(llmsFull, /World Bank Open Data/);
  assert.match(llmsFull, /Requires Credentials/);
  assert.match(llmsFull, /Planned/);
  assert.doesNotMatch(staticSitemap, /<changefreq>|<priority>/i);
  assert.match(staticSitemap, /https:\/\/northmananalytics\.in\/economia<\/loc>/);
});

test('IndexNow service filters canonical public URLs, enforces cooldown, and builds valid payload without leaking requests', async () => {
  const {
    filterCanonicalIndexNowUrls,
    isValidIndexNowKeyFileRequest,
    resetIndexNowStateForTests,
    submitUrlsToIndexNow,
  } = await import('./indexNowService.ts');

  const origKey = process.env.INDEXNOW_KEY;
  resetIndexNowStateForTests();
  try {
    process.env.INDEXNOW_KEY = '0123456789abcdef0123456789abcdef';
    assert.equal(
      isValidIndexNowKeyFileRequest('/0123456789abcdef0123456789abcdef.txt'),
      '0123456789abcdef0123456789abcdef'
    );
    assert.equal(isValidIndexNowKeyFileRequest('/wrong.txt'), null);

    const { accepted, skipped } = filterCanonicalIndexNowUrls(
      [
        'https://northmananalytics.in/economia',
        'https://northmananalytics.in/economia/',
        'https://northmananalytics.in/api/health',
        'https://northmananalytics.in/paper/terminal',
        'https://northmananalytics.in/economia/intro',
        'https://northmananalytics.in/markets?tab=global',
        'http://northmananalytics.in/about',
        'https://evil.example.com/about',
      ],
      'https://northmananalytics.in',
      { nowMs: 1000 }
    );
    assert.deepEqual(accepted, ['https://northmananalytics.in/economia']);
    assert.equal(skipped.length, 7);

    let capturedBody: string | undefined;
    const mockFetch: typeof fetch = async (_url, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(null, { status: 202 });
    };

    const res = await submitUrlsToIndexNow(
      ['https://northmananalytics.in/about', 'https://northmananalytics.in/economia'],
      'https://northmananalytics.in',
      { fetchImpl: mockFetch, nowMs: 5000 }
    );
    assert.equal(res.status, 'submitted');
    assert.equal(res.submittedCount, 2);
    const parsed = JSON.parse(capturedBody || '{}');
    assert.equal(parsed.host, 'northmananalytics.in');
    assert.equal(parsed.keyLocation, 'https://northmananalytics.in/0123456789abcdef0123456789abcdef.txt');
    assert.equal(parsed.urlList.length, 2);

    const cooldownRes = await submitUrlsToIndexNow(
      ['https://northmananalytics.in/about'],
      'https://northmananalytics.in',
      { fetchImpl: mockFetch, nowMs: 6000 }
    );
    assert.equal(cooldownRes.status, 'skipped_cooldown');
    assert.equal(cooldownRes.submittedCount, 0);
  } finally {
    resetIndexNowStateForTests();
    if (origKey !== undefined) process.env.INDEXNOW_KEY = origKey;
    else delete process.env.INDEXNOW_KEY;
  }
});
