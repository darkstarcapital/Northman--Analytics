import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyHoldingChange,
  computeInstitutionalConsensus,
  computeQuarterlyHoldingsDiff,
  filterMovements,
} from './sharkLensEngine.ts';
import type { InstitutionalMovementRecord } from '../types/sharkLens.ts';

describe('Shark Lens classification & strict financial honesty', () => {
  it('never labels absent previous data as REPORTED_EXIT when previous period is incomplete', () => {
    const res = classifyHoldingChange({
      previousShares: null,
      currentShares: 0,
      bothPeriodsComplete: false,
    });
    assert.equal(res.changeType, 'INCOMPLETE_DATA');
    assert.equal(res.sharesDelta, null);
  });

  it('classifies NEW_POSITION, INCREASED, REDUCED, and REPORTED_EXIT cleanly when both periods complete', () => {
    const diff = computeQuarterlyHoldingsDiff({
      currentEntries: [
        { cusip: '037833100', issuerName: 'APPLE INC', symbol: 'AAPL', shares: 300_000, marketValueUsd: 60_000_000 },
        { cusip: '594918104', issuerName: 'MICROSOFT CORP', symbol: 'MSFT', shares: 150_000, marketValueUsd: 65_000_000 },
        { cusip: '67066G104', issuerName: 'NVIDIA CORP', symbol: 'NVDA', shares: 200_000, marketValueUsd: 26_000_000 },
      ],
      previousEntries: [
        { cusip: '037833100', issuerName: 'APPLE INC', symbol: 'AAPL', shares: 400_000, marketValueUsd: 80_000_000 },
        { cusip: '594918104', issuerName: 'MICROSOFT CORP', symbol: 'MSFT', shares: 100_000, marketValueUsd: 40_000_000 },
        { cusip: '023135106', issuerName: 'AMAZON COM INC', symbol: 'AMZN', shares: 50_000, marketValueUsd: 10_000_000 },
      ],
      currentReportPeriod: '2025-12-31',
      previousReportPeriod: '2025-09-30',
      filingDate: '2026-02-14',
      sourceUrl: 'https://www.sec.gov/edgar/test',
    });

    assert.equal(diff.bothPeriodsComplete, true);
    assert.deepEqual(diff.counts, { newPositions: 1, increased: 1, reduced: 1, exited: 1 });
    const bySymbol = new Map(diff.rows.map((r) => [r.symbol, r]));
    assert.equal(bySymbol.get('NVDA')?.changeType, 'NEW_POSITION');
    assert.equal(bySymbol.get('MSFT')?.changeType, 'INCREASED');
    assert.equal(bySymbol.get('AAPL')?.changeType, 'REDUCED');
    assert.equal(bySymbol.get('AMZN')?.changeType, 'REPORTED_EXIT');
    assert.equal(bySymbol.get('AMZN')?.sharesDeltaPercent, -100);
  });

  it('aggregates multi-institution consensus accurately and supports multi-axis filtering', () => {
    const baseMeta = {
      evidenceClass: 'REPORTED HOLDING CHANGE' as const,
      availabilityStatus: 'Available' as const,
      reportingPeriod: '2025-12-31',
      filingDate: '2026-02-14',
      retrievedAt: new Date().toISOString(),
      sourceName: 'SEC EDGAR 13F-HR',
      sourceUrl: 'https://www.sec.gov/edgar',
      isPeriodicFiling: true,
    };

    const records: InstitutionalMovementRecord[] = [
      {
        id: '1',
        institutionId: 'berkshire',
        institutionName: 'Berkshire Hathaway',
        investorCategory: 'Institutional Manager',
        symbol: 'NVDA',
        companyName: 'NVIDIA Corp',
        market: 'US',
        country: 'United States',
        sector: 'Technology',
        changeType: 'NEW_POSITION',
        signalLabel: 'NEW POSITIONS',
        sharesBefore: 0,
        sharesAfter: 1000,
        sharesDelta: 1000,
        pctChange: null,
        valueDisplay: '$130M',
        pctHeld: null,
        meta: baseMeta,
      },
      {
        id: '2',
        institutionId: 'coatue',
        institutionName: 'Coatue Management',
        investorCategory: 'Hedge Fund',
        symbol: 'NVDA',
        companyName: 'NVIDIA Corp',
        market: 'US',
        country: 'United States',
        sector: 'Technology',
        changeType: 'INCREASED',
        signalLabel: 'INCREASED HOLDINGS',
        sharesBefore: 1000,
        sharesAfter: 1500,
        sharesDelta: 500,
        pctChange: 50,
        valueDisplay: '$195M',
        pctHeld: null,
        meta: baseMeta,
      },
    ];

    const consensus = computeInstitutionalConsensus(records);
    assert.equal(consensus.length, 1);
    assert.equal(consensus[0].symbol, 'NVDA');
    assert.equal(consensus[0].direction, 'NET ACCUMULATION');
    assert.equal(consensus[0].bullishInstitutionsCount, 2);

    assert.equal(filterMovements(records, { category: 'Hedge Fund' }).length, 1);
    assert.equal(filterMovements(records, { q: 'coatue' }).length, 1);
  });
});
