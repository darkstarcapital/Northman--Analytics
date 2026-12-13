import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRouteSeoMetadata,
  getCanonicalSiteOrigin,
  isNoIndexPath,
  normalizeCanonicalPath,
} from './seo.ts';

test('getCanonicalSiteOrigin rejects localhost and *.run.app preview origins', () => {
  assert.equal(getCanonicalSiteOrigin('http://localhost:3000'), 'https://northmananalytics.com');
  assert.equal(
    getCanonicalSiteOrigin('https://ais-dev-abc123.asia-southeast1.run.app'),
    'https://northmananalytics.com'
  );
  assert.equal(
    getCanonicalSiteOrigin('https://northmananalytics.com/'),
    'https://northmananalytics.com'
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

test('buildRouteSeoMetadata emits Udyam facts on /about Organization JSON-LD and noindex on /paper/terminal', () => {
  const aboutSeo = buildRouteSeoMetadata('/about', 'https://northmananalytics.com');
  assert.equal(aboutSeo.robots, 'index, follow');
  assert.equal(aboutSeo.canonicalUrl, 'https://northmananalytics.com/about');
  const org = aboutSeo.jsonLd.find((d) => d['@type'] === 'Organization') as {
    identifier?: { value?: string };
    email?: string;
  };
  assert.equal(org?.identifier?.value, 'UDYAM-MH-17-0267029');
  assert.equal(org?.email, 'northmananalytics@gmail.com');

  const paperSeo = buildRouteSeoMetadata('/paper/terminal', 'https://northmananalytics.com');
  assert.equal(paperSeo.robots, 'noindex, nofollow');
  assert.equal(paperSeo.jsonLd.length, 0);

  assert.equal(normalizeCanonicalPath('/about/'), '/about');
});
