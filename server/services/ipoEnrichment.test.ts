import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IpoSqliteStore } from './ipoStore.ts';
import { queryIpoIssues, getIpoProgressPayload } from './ipoService.ts';

describe('IPO Research Library Relational Store & Enrichment Integrity', () => {
  it('hydrates enriched profiles from snapshot and populates relational tables', () => {
    const store = new IpoSqliteStore(':memory:');
    const progress = store.getEnrichmentProgress();

    assert.equal(progress.totalUniqueIssues, 1307);
    assert.equal(progress.totalUniqueIssuers, 1307);
    assert.ok(progress.totalFilingRecords >= 1700, `Expected >=1700 filing rows, got ${progress.totalFilingRecords}`);
    assert.ok(progress.totalDocumentsParsed >= 30, `Expected >=30 parsed PDFs, got ${progress.totalDocumentsParsed}`);
    assert.ok(progress.totalFinancialPeriodsStored >= 100, `Expected >=100 fin periods, got ${progress.totalFinancialPeriodsStored}`);
    assert.ok(progress.totalRiskFactorsStored >= 200, `Expected >=200 risk factors, got ${progress.totalRiskFactorsStored}`);
    assert.ok(progress.totalOtherDisclosuresStored >= 150, `Expected >=150 other disclosures, got ${progress.totalOtherDisclosuresStored}`);
    assert.equal(
      progress.byCompleteness.research_complete +
        progress.byCompleteness.financials_verified +
        progress.byCompleteness.partially_enriched +
        progress.byCompleteness.documents_available +
        progress.byCompleteness.metadata_only +
        progress.byCompleteness.manual_review_required +
        progress.byCompleteness.source_unavailable,
      progress.totalUniqueIssues
    );
  });

  it('strictly separates DRHP drafts and undated RHP filings from confirmed upcoming', () => {
    const store = new IpoSqliteStore(':memory:');
    const rows = store.listAllIssuesWithMeta();

    for (const r of rows) {
      if (r.issue.status === 'upcoming') {
        assert.ok(
          Boolean(r.issue.openDate || r.issue.closeDate),
          `Undated issue ${r.issue.slug} must not be marked upcoming`
        );
      }
      if (r.issue.provenance?.documentVersion?.toLowerCase().includes('drhp')) {
        assert.notEqual(
          r.issue.status,
          'upcoming',
          `DRHP filing ${r.issue.slug} must never be classified as upcoming`
        );
      }
    }

    const rhpRes = queryIpoIssues({ category: 'rhp_filed', pageSize: 5 });
    assert.ok(rhpRes.totalMatching > 0, 'Expected undated RHP filings under rhp_filed category');
    for (const item of rhpRes.items) {
      assert.equal(item.issue.status, 'rhp_filed');
    }

    const enrichedRes = queryIpoIssues({ category: 'enriched', sort: 'completeness', pageSize: 10 });
    assert.ok(enrichedRes.totalMatching >= 30, 'Expected >=30 enriched records');
    assert.equal(enrichedRes.items[0].completeness, 'research_complete');
  });

  it('verifies accurate financial normalization across diverse real SEBI PDFs', () => {
    const store = new IpoSqliteStore(':memory:');

    // 1. Bajaj Housing Finance (NBFC/HFC Schedule III Division III)
    const bhfl = store.getIssueBundleBySlug('bajaj-housing-finance-2024');
    assert.ok(bhfl, 'Expected bajaj-housing-finance-2024');
    const bhflFy24 = bhfl.financialPeriods.find((p) => p.periodLabel === 'FY24');
    assert.ok(bhflFy24, 'Expected FY24 period for BHFL');
    assert.equal(bhflFy24.revenueFromOperations, 7617.31);
    assert.equal(bhflFy24.pat, 1731.22);

    // 2. Hyundai Motor India (100% OFS)
    const hyundai = store.getIssueBundleBySlug('hyundai-motor-india-2024');
    assert.ok(hyundai, 'Expected hyundai-motor-india-2024');
    assert.equal(hyundai.researchProfile?.completeness, 'research_complete');
    assert.ok(hyundai.riskFactors.length >= 5);
    const hyundaiFy24 = hyundai.financialPeriods.find((p) => p.periodLabel === 'FY24');
    assert.ok(hyundaiFy24?.revenueFromOperations && hyundaiFy24.revenueFromOperations > 60000);

    // 3. Paytm / One97 (negative PAT fintech)
    const paytm = store.getIssueBundleBySlug('one97-communications-paytm-2021');
    assert.ok(paytm, 'Expected one97-communications-paytm-2021');
    const paytmFy21 = paytm.financialPeriods.find((p) => p.periodLabel === 'FY21');
    assert.ok(paytmFy21?.pat !== null && paytmFy21?.pat !== undefined && paytmFy21.pat < 0);

    // 4. Fone4 Communications SME (exact INR Rupees normalized to INR Cr)
    const fone4 = store.getIssueBundleBySlug('fone4-communications-india-limited-sme-2022');
    assert.ok(fone4, 'Expected fone4-communications-india-limited-sme-2022');
    const fone4Cy21 = fone4.financialPeriods.find((p) => p.periodLabel === 'CY21');
    assert.ok(fone4Cy21, 'Expected CY21 period for Fone4');
    assert.equal(fone4Cy21.originalUnit, 'INR (Exact)');
    assert.equal(fone4Cy21.revenueFromOperations, 41.96);
    assert.equal(fone4Cy21.pat, 0.09);

    // 5. Carlsberg India (2026 Prospectus)
    const carlsberg = store.getIssueBundleBySlug('carlsberg-india-limited-2026');
    assert.ok(carlsberg, 'Expected carlsberg-india-limited-2026');
    assert.equal(carlsberg.researchProfile?.completeness, 'research_complete');
    assert.ok(carlsberg.financialPeriods.length >= 3);
    assert.ok(carlsberg.riskFactors.length >= 5);
    assert.ok(carlsberg.filings.length >= 1);
  });

  it('tracks ambiguous multi-filing matches and exposes live progress payload', () => {
    const payload = getIpoProgressPayload();
    assert.ok(payload.progress.ambiguousMatchesCount >= 1, 'Expected ambiguous matches >365d apart to be flagged');
    assert.equal(
      payload.progress.failedExtractionCount,
      payload.progress.byCompleteness.source_unavailable,
      'Expected failedExtractionCount to match honestly flagged source_unavailable profiles'
    );
    assert.ok(payload.progress.totalDocumentsParsed >= 60, 'Expected expanded PDF enrichment coverage');
    assert.ok(payload.progress.financialYearsCovered.includes('2024'));
    assert.ok(payload.progress.financialYearsCovered.includes('2026'));
  });
});
