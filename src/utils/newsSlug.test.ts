import assert from 'node:assert/strict';
import test from 'node:test';
import type { NewsArticle } from '../types/terminal.ts';
import { buildNewsArticleSlug, findNewsArticleBySlug } from './newsSlug.ts';

const SAMPLE_ARTICLES: NewsArticle[] = [
  {
    id: 'rss-1042',
    title: 'RBI Holds Repo Rate Steady at 6.50% Amid Stable Core Inflation',
    summary: 'Monetary Policy Committee retains neutral stance on liquidity.',
    source: 'LiveMint',
    publishedAt: '2026-04-08T09:15:00Z',
    timestampMs: Date.parse('2026-04-08T09:15:00Z'),
    url: 'https://www.livemint.com/market/rbi-mpc-decision',
    category: 'Economy',
    tags: ['RBI', 'Repo Rate'],
  },
  {
    id: 'rss-2088',
    title: 'Defence PSU Order Books Expand on Indigenous Radar Contracts',
    summary: 'Capital outlay allocations support multi-year revenue visibility.',
    source: 'Economic Times',
    publishedAt: '2026-04-08T10:30:00Z',
    timestampMs: Date.parse('2026-04-08T10:30:00Z'),
    url: 'https://economictimes.indiatimes.com/markets/defence-psu',
    category: 'Indian Markets',
    tags: ['Defence', 'HAL'],
  },
];

test('buildNewsArticleSlug produces deterministic readable URLs with trailing article id', () => {
  const slug = buildNewsArticleSlug(SAMPLE_ARTICLES[0]);
  assert.equal(slug, 'rbi-holds-repo-rate-steady-at-6-50-amid-stable-core-inflation--rss-1042');
  assert.ok(!slug.includes(' '));
});

test('findNewsArticleBySlug resolves exact slug, trailing --id suffix, direct id, and title slug', () => {
  const fullSlug = buildNewsArticleSlug(SAMPLE_ARTICLES[1]);
  assert.equal(findNewsArticleBySlug(SAMPLE_ARTICLES, fullSlug)?.id, 'rss-2088');
  assert.equal(findNewsArticleBySlug(SAMPLE_ARTICLES, 'slightly-updated-headline--rss-1042')?.id, 'rss-1042');
  assert.equal(findNewsArticleBySlug(SAMPLE_ARTICLES, 'rss-2088')?.id, 'rss-2088');
  assert.equal(
    findNewsArticleBySlug(
      SAMPLE_ARTICLES,
      'defence-psu-order-books-expand-on-indigenous-radar-contracts'
    )?.id,
    'rss-2088'
  );
  assert.equal(findNewsArticleBySlug(SAMPLE_ARTICLES, 'missing-slug-does-not-exist'), undefined);
});
