import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyArticle,
  extractImageFromItem,
  extractOgImageFromHtml,
  isPublicSafeHttpUrl,
} from './newsService.ts';

describe('Market News Image Extraction & SSRF Safety', () => {
  it('extracts images from media:content, media:thumbnail, media:group, enclosure, and HTML body', () => {
    assert.equal(
      extractImageFromItem({
        'media:content': { '@_url': 'https://cdn.example.com/hero.jpg', '@_type': 'image/jpeg' },
      }),
      'https://cdn.example.com/hero.jpg'
    );

    assert.equal(
      extractImageFromItem({
        'media:group': {
          'media:thumbnail': [{ '@_url': 'https://images.example.com/thumb.webp' }],
        },
      }),
      'https://images.example.com/thumb.webp'
    );

    assert.equal(
      extractImageFromItem({
        enclosure: { '@_url': 'https://news.example.com/photo.png', '@_type': 'image/png' },
      }),
      'https://news.example.com/photo.png'
    );

    assert.equal(
      extractImageFromItem(
        {
          description: '<p>Market rally <img src="/assets/nifty-chart.jpg" alt="chart"/></p>',
        },
        'https://www.livemint.com/markets/news/story-123'
      ),
      'https://www.livemint.com/assets/nifty-chart.jpg'
    );
  });

  it('rejects 1x1 tracking pixels and unsafe local/private SSRF hosts', () => {
    assert.equal(
      extractImageFromItem({
        description: '<img src="https://ads.doubleclick.net/pixel.gif" />',
      }),
      undefined
    );

    assert.equal(isPublicSafeHttpUrl('https://www.livemint.com/img/a.jpg'), true);
    assert.equal(isPublicSafeHttpUrl('http://127.0.0.1:8080/secret'), false);
    assert.equal(isPublicSafeHttpUrl('http://localhost/admin'), false);
    assert.equal(isPublicSafeHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isPublicSafeHttpUrl('http://10.0.0.5/internal'), false);
    assert.equal(isPublicSafeHttpUrl('http://192.168.1.10/img.png'), false);
    assert.equal(isPublicSafeHttpUrl('javascript:alert(1)'), false);
  });

  it('extracts OpenGraph or Twitter card images cleanly from article HTML', () => {
    const html = `
      <html><head>
        <meta property="og:title" content="Markets Hit Record" />
        <meta property="og:image" content="//cdn.example.com/markets/og-card.jpg" />
      </head></html>
    `;
    assert.equal(
      extractOgImageFromHtml(html, 'https://economictimes.indiatimes.com/markets/story'),
      'https://cdn.example.com/markets/og-card.jpg'
    );
  });
});

describe('Market News Classification & Tag Hygiene', () => {
  it('does not falsely tag brokerage research notes as Defense & Banking', () => {
    const res1 = classifyArticle(
      'Motilal Oswal raises target price on ITC after strong cigarette volumes',
      'HDFC Securities and Kotak Institutional Equities also remain bullish on FMCG margins.',
      'Indian Markets'
    );
    assert.notEqual(res1.category, 'Defense & Banking');
    assert.equal(res1.tags.includes('Defense'), false);
    assert.equal(res1.tags.includes('Banking'), false);

    const res2 = classifyArticle(
      'Brokerages see bel-weather growth in consumer staples',
      'Analysts expect hal of annual earnings in H2 with steady rural demand.',
      'Indian Markets'
    );
    assert.notEqual(res2.category, 'Defense & Banking');
    assert.equal(res2.tags.includes('Defense'), false);
  });

  it('classifies genuine defense contracts accurately and deduplicates overlapping chips', () => {
    const res = classifyArticle(
      'HAL signs Rs 26,000 crore fighter jet order with Defence Ministry',
      'Bharat Electronics shares also climb on radar supply expectations.',
      'Indian Markets'
    );
    assert.equal(res.category, 'Defense & Banking');
    assert.equal(res.tags.includes('Defense'), false);
    assert.equal(res.tags.includes('Banking'), false);
    assert.equal(res.tags.includes('Policy'), true);
  });

  it('tags IT and policy news accurately without redundant labels', () => {
    const res = classifyArticle(
      'Infosys and TCS lead Nifty IT rebound after Fed rate commentary',
      'IT stocks gain as policy outlook eases treasury yields.',
      'Indian Markets'
    );
    assert.equal(res.category, 'Global Markets');
    assert.equal(res.tags.includes('IT'), true);
  });
});

