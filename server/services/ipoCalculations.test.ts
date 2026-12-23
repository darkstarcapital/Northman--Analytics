import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDebtToEquity,
  computeEnterpriseValueCr,
  computeEvEbitda,
  computeFirstDayCloseReturnPct,
  computeFreeCashFlow,
  computeListingGainPct,
  computeMarginPct,
  computeNetDebt,
  computePbRatio,
  computePeRatio,
  computePostIssueMarketCapCr,
  computeRevenueGrowthPct,
  computeRocePct,
  computeRoePct,
  computeSinceListingReturnPct,
  containsProhibitedGreyMarketTerms,
  reconcileFreshAndOfs,
  reconcileUseOfProceeds,
  validateDateSequence,
} from '../../src/utils/ipoCalculations.ts';
import { isSafePublicHttpsUrl, validateSafePdfMeta } from './ipoSourceAdapters.ts';
import { IpoSqliteStore } from './ipoStore.ts';

describe('IPO Financial & Valuation Calculation Engine', () => {
  it('computes revenue growth accurately and suppresses zero/negative prior base', () => {
    assert.equal(computeRevenueGrowthPct(120, 100).value, 20);
    assert.equal(computeRevenueGrowthPct(80, 100).value, -20);
    assert.equal(computeRevenueGrowthPct(100, 0).value, null);
    assert.equal(computeRevenueGrowthPct(100, -50).value, null);
    assert.equal(computeRevenueGrowthPct(null, 100).value, null);
  });

  it('computes EBITDA/PAT margins safely including negative profit', () => {
    assert.equal(computeMarginPct(250, 1000).value, 25);
    assert.equal(computeMarginPct(-120, 1000).value, -12);
    assert.equal(computeMarginPct(100, 0).value, null);
  });

  it('computes D/E, Net Debt, FCF, ROE, ROCE safely', () => {
    assert.equal(computeDebtToEquity(500, 1000).value, 0.5);
    assert.equal(computeDebtToEquity(500, -200).value, null);
    assert.equal(computeNetDebt(500, 800).value, -300);
    assert.equal(computeFreeCashFlow(400, 150).value, 250);
    assert.equal(computeFreeCashFlow(400, -150).value, 250);
    assert.equal(computeRoePct(1731.22, 12233.5).value, 14.15);
    assert.equal(computeRocePct(300, 1500).value, 20);
    assert.equal(computeRocePct(300, 0).value, null);
  });

  it('suppresses P/E, P/B, and EV/EBITDA when denominators are zero or negative', () => {
    assert.equal(computePostIssueMarketCapCr(70, 832.85), 58299.5);
    assert.equal(computePeRatio(70, 2.5).value, 28);
    assert.equal(computePeRatio(70, 0).value, null);
    assert.equal(computePeRatio(70, -3.5).value, null);
    assert.match(computePeRatio(70, -3.5).note, /Not meaningful/i);
    assert.equal(computePbRatio(70, 20).value, 3.5);
    assert.equal(computePbRatio(70, -5).value, null);
    const ev = computeEnterpriseValueCr(1000, 300, 100);
    assert.equal(ev.value, 1200);
    assert.equal(computeEvEbitda(ev.value, 120).value, 10);
    assert.equal(computeEvEbitda(ev.value, -10).value, null);
  });

  it('computes listing gain, first-day close return, and since-listing return accurately', () => {
    // Bajaj Housing Finance: ₹70 → ₹150 open, ₹165 close
    assert.equal(computeListingGainPct(150, 70), 114.29);
    assert.equal(computeFirstDayCloseReturnPct(165, 70), 135.71);
    // Hyundai Motor India: ₹1,960 → ₹1,934 open, ₹1,819.60 close
    assert.equal(computeListingGainPct(1934, 1960), -1.33);
    assert.equal(computeFirstDayCloseReturnPct(1819.6, 1960), -7.16);
    // Paytm: ₹2,150 → ₹1,955 open
    assert.equal(computeListingGainPct(1955, 2150), -9.07);
    assert.equal(computeSinceListingReturnPct(null, 2150), null);
  });

  it('reconciles Fresh Issue + OFS and itemized Use of Proceeds', () => {
    const ok = reconcileFreshAndOfs(6560, 3560, 3000);
    assert.equal(ok.reconciled, true);
    assert.equal(ok.freshPct, 54.3);
    assert.equal(ok.ofsPct, 45.7);

    const mismatch = reconcileFreshAndOfs(1000, 400, 500);
    assert.equal(mismatch.reconciled, false);
    assert.equal(mismatch.differenceCr, 100);

    const ofsOnly = reconcileUseOfProceeds(0, []);
    assert.match(ofsOnly.note, /100% Offer for Sale/i);

    const uopOk = reconcileUseOfProceeds(1000, [{ amountCr: 600 }, { amountCr: 395 }]);
    assert.equal(uopOk.reconciled, true);
  });

  it('validates chronological IPO date sequences', () => {
    assert.equal(
      validateDateSequence({
        openDate: '2024-09-09',
        closeDate: '2024-09-11',
        allotmentDate: '2024-09-12',
        listingDate: '2024-09-16',
      }).valid,
      true
    );
    const bad = validateDateSequence({
      openDate: '2024-09-12',
      closeDate: '2024-09-10',
      listingDate: '2024-09-09',
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 2);
  });

  it('blocks prohibited grey-market / GMP terms strictly', () => {
    assert.equal(containsProhibitedGreyMarketTerms('XYZ IPO GMP jumps 40% today'), true);
    assert.equal(containsProhibitedGreyMarketTerms('Check Kostak and subject to sauda rates'), true);
    assert.equal(containsProhibitedGreyMarketTerms('SEBI approves DRHP filing for ABC Ltd'), false);
  });
});

describe('IPO Safety, URL Allowlist & Store Integrity', () => {
  it('validates PDF metadata strictly and rejects traversal / oversize / non-PDF', () => {
    assert.equal(
      validateSafePdfMeta({
        filename: 'issuer-rhp-2026.pdf',
        sizeBytes: 2_500_000,
        mimeType: 'application/pdf',
        sourceUrl: 'https://www.sebi.gov.in/filings/public-issues.html',
      }).valid,
      true
    );
    assert.equal(
      validateSafePdfMeta({
        filename: '../../etc/passwd.pdf',
        sizeBytes: 1000,
        mimeType: 'application/pdf',
      }).valid,
      false
    );
    assert.equal(
      validateSafePdfMeta({
        filename: 'malware.exe',
        sizeBytes: 1000,
        mimeType: 'application/octet-stream',
      }).valid,
      false
    );
    assert.equal(
      validateSafePdfMeta({
        filename: 'huge.pdf',
        sizeBytes: 80 * 1024 * 1024,
        mimeType: 'application/pdf',
      }).valid,
      false
    );
  });

  it('blocks SSRF/private/javascript URLs', () => {
    assert.equal(isSafePublicHttpsUrl('javascript:alert(1)'), null);
    assert.equal(isSafePublicHttpsUrl('http://127.0.0.1:8080/secret'), null);
    assert.equal(isSafePublicHttpsUrl('http://169.254.169.254/latest/meta-data/'), null);
    assert.equal(
      isSafePublicHttpsUrl('https://www.sebi.gov.in/sebirss.xml', ['sebi.gov.in']),
      'https://www.sebi.gov.in/sebirss.xml'
    );
    assert.equal(isSafePublicHttpsUrl('https://evil.example.com/rss.xml', ['sebi.gov.in']), null);
  });

  it('seeds official source registry, 3 deep case studies, and deduplicated SEBI historical archive', () => {
    const store = new IpoSqliteStore(':memory:');
    const sources = store.listSourceRegistry();
    assert.ok(sources.length >= 10);
    const nse = sources.find((s) => s.id === 'nse-ipo-calendar');
    assert.equal(nse?.automatedAccessPermitted, false);
    assert.equal(nse?.redistributionPermitted, false);

    const issues = store.listAllIssuesWithMeta();
    assert.ok(issues.length > 1000, `Expected >1000 IPO records, got ${issues.length}`);
    const slugs = new Set(issues.map((i) => i.issue.slug));
    assert.equal(slugs.size, issues.length, 'Expected zero duplicate IPO slugs');
    assert.ok(slugs.has('bajaj-housing-finance-2024'));
    assert.ok(slugs.has('hyundai-motor-india-2024'));
    assert.ok(slugs.has('one97-communications-paytm-2021'));

    const coverage = store.getYearWiseCoverage();
    assert.ok(coverage.length >= 10, 'Expected multi-year archive coverage');

    // Confirm every issue carries provenance and zero grey-market terms
    for (const item of issues) {
      assert.ok(item.issue.provenance.sourceName);
      assert.ok(item.issue.provenance.sourceUrl);
      assert.ok(!/\b(gmp|kostak|subject\s*to\s*sauda)\b/i.test(item.issue.displayName));
    }
  });
});
