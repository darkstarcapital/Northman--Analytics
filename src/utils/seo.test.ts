import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNotFoundSeoMetadata,
  buildRouteSeoMetadata,
  getCanonicalSiteOrigin,
  isKnownAppRouteShape,
  isNoIndexPath,
  normalizeCanonicalPath,
} from './seo.ts';

test('getCanonicalSiteOrigin rejects localhost and *.run.app preview origins', () => {
  assert.equal(getCanonicalSiteOrigin('http://localhost:3000'), 'https://northmananalytics.in');
  assert.equal(
    getCanonicalSiteOrigin('https://ais-dev-abc123.asia-southeast1.run.app'),
    'https://northmananalytics.in'
  );
  assert.equal(
    getCanonicalSiteOrigin('https://northmananalytics.in/'),
    'https://northmananalytics.in'
  );
  assert.equal(
    getCanonicalSiteOrigin('https://www.northmananalytics.in/'),
    'https://www.northmananalytics.in'
  );
});

test('isNoIndexPath marks private workspaces and Paper Trading routes as noindex', () => {
  assert.equal(isNoIndexPath('/'), false);
  assert.equal(isNoIndexPath('/about'), false);
  assert.equal(isNoIndexPath('/learning/roce'), false);
  assert.equal(isNoIndexPath('/paper/terminal'), true);
  assert.equal(isNoIndexPath('/ai'), true);
  assert.equal(isNoIndexPath('/settings'), true);
  assert.equal(isNoIndexPath('/portfolio'), true);
  assert.equal(isNoIndexPath('/watchlist'), true);
});

test('isKnownAppRouteShape distinguishes real routes from unknown Soft 404 paths', () => {
  assert.equal(isKnownAppRouteShape('/'), true);
  assert.equal(isKnownAppRouteShape('/about'), true);
  assert.equal(isKnownAppRouteShape('/founder'), true);
  assert.equal(isKnownAppRouteShape('/learning/price-to-book-ratio'), true);
  assert.equal(isKnownAppRouteShape('/news/rbi-holds-repo-rate--rss-1042'), true);
  assert.equal(isKnownAppRouteShape('/index/defense'), true);
  assert.equal(isKnownAppRouteShape('/paper/terminal'), true);

  assert.equal(isKnownAppRouteShape('/nonexistent-404-check'), false);
  assert.equal(isKnownAppRouteShape('/index/nonexistent'), false);
  assert.equal(isKnownAppRouteShape('/paper/does-not-exist'), false);
  assert.equal(isKnownAppRouteShape('/learning/a/b'), false);
  assert.equal(isKnownAppRouteShape('/news/a/b'), false);
});

test('buildRouteSeoMetadata emits Learning VideoObject, NewsArticle, and noindex/404 metadata accurately', () => {
  const aboutSeo = buildRouteSeoMetadata('/about', 'https://northmananalytics.com');
  assert.equal(aboutSeo.robots, 'index, follow');
  assert.equal(aboutSeo.canonicalUrl, 'https://northmananalytics.com/about');
  const org = aboutSeo.jsonLd.find((d) => d['@type'] === 'Organization') as {
    identifier?: { value?: string };
    email?: string;
  };
  assert.equal(org?.identifier?.value, 'UDYAM-MH-17-0267029');
  assert.equal(org?.email, 'northmananalytics@gmail.com');

  const founderSeo = buildRouteSeoMetadata('/founder', 'https://northmananalytics.in');
  assert.equal(founderSeo.robots, 'index, follow');
  assert.equal(founderSeo.canonicalUrl, 'https://northmananalytics.in/founder');
  assert.ok(founderSeo.description.includes('Manas Shukla is the Founder & Developer of NorthMan Analytics.'));
  const founderOrg = founderSeo.jsonLd.find((d) => d['@type'] === 'Organization') as {
    founder?: { '@id'?: string };
    founders?: unknown;
  };
  assert.equal(founderOrg?.founder?.['@id'], 'https://northmananalytics.in/founder#person');
  assert.equal(founderOrg?.founders, undefined);
  const founderPerson = founderSeo.jsonLd.find((d) => d['@type'] === 'Person') as {
    '@id'?: string;
    name?: string;
    url?: string;
  };
  assert.equal(founderPerson?.['@id'], 'https://northmananalytics.in/founder#person');
  assert.equal(founderPerson?.name, 'Manas Shukla');
  assert.equal(founderPerson?.url, 'https://northmananalytics.in/founder');
  assert.ok(founderSeo.jsonLd.some((d) => d['@type'] === 'ProfilePage'));

  const learningSeo = buildRouteSeoMetadata(
    '/learning/price-to-book-ratio',
    'https://www.northmananalytics.in'
  );
  assert.equal(learningSeo.ogType, 'article');
  const videoLd = learningSeo.jsonLd.find((d) => d['@type'] === 'VideoObject') as {
    name?: string;
    duration?: string;
    transcript?: string;
  };
  assert.ok(videoLd?.name);
  assert.match(videoLd?.duration ?? '', /^PT\d+S$/);
  assert.ok((videoLd?.transcript ?? '').length > 20);

  const newsSeo = buildRouteSeoMetadata(
    '/news/rbi-holds-repo-rate--rss-1042',
    'https://www.northmananalytics.in'
  );
  assert.equal(newsSeo.ogType, 'article');
  assert.equal(
    newsSeo.canonicalUrl,
    'https://www.northmananalytics.in/news/rbi-holds-repo-rate--rss-1042'
  );
  assert.ok(newsSeo.jsonLd.some((d) => d['@type'] === 'NewsArticle'));

  const paperSeo = buildRouteSeoMetadata('/paper/terminal', 'https://northmananalytics.com');
  assert.equal(paperSeo.robots, 'noindex, nofollow');
  assert.equal(paperSeo.jsonLd.length, 0);

  const economiaIntroSeo = buildRouteSeoMetadata('/economia/intro', 'https://northmananalytics.in');
  assert.equal(economiaIntroSeo.robots, 'noindex, nofollow');
  assert.equal(economiaIntroSeo.jsonLd.length, 0);

  const homeSeo = buildRouteSeoMetadata('/', 'https://northmananalytics.in');
  assert.ok(homeSeo.jsonLd.some((d) => d['@type'] === 'WebSite' && d['@id'] === 'https://northmananalytics.in/#website'));
  assert.ok(homeSeo.jsonLd.some((d) => d['@type'] === 'WebApplication' && d.name === 'NorthMan Terminal'));
  assert.ok(homeSeo.jsonLd.some((d) => d['@type'] === 'WebApplication' && d.name === 'NorthMan Economia'));

  const economiaSeo = buildRouteSeoMetadata('/economia', 'https://northmananalytics.in');
  assert.ok(economiaSeo.jsonLd.some((d) => d['@type'] === 'Dataset'));
  assert.ok(economiaSeo.jsonLd.some((d) => d['@type'] === 'WebApplication' && d.name === 'NorthMan Economia'));

  const riskRaySeo = buildRouteSeoMetadata('/riskray', 'https://northmananalytics.in');
  assert.ok(riskRaySeo.jsonLd.some((d) => d['@type'] === 'WebApplication'));

  const defenseSeo = buildRouteSeoMetadata('/index/defense', 'https://northmananalytics.in');
  assert.ok(defenseSeo.jsonLd.some((d) => d['@type'] === 'Dataset' && d.name === 'NorthMan Defense Index'));

  const notFound = buildNotFoundSeoMetadata('https://www.northmananalytics.in');
  assert.equal(notFound.robots, 'noindex, nofollow');
  assert.equal(notFound.jsonLd.length, 0);
  assert.match(notFound.title, /404/);

  assert.equal(normalizeCanonicalPath('/about/'), '/about');
});
