import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NORTHMAN_TOOL_DECLARATIONS,
  createResearchArtifacts,
  executeNorthManTool,
  resolvePortfolioViaService,
} from './northmanAiTools.ts';

test('NORTHMAN_TOOL_DECLARATIONS exposes comprehensive unique multi-asset tool schemas', () => {
  const names = NORTHMAN_TOOL_DECLARATIONS.map((d) => d.name);
  assert.ok(names.length >= 15, 'Should define rich financial toolset');
  assert.equal(new Set(names).size, names.length, 'Tool names must be unique');
  for (const required of [
    'resolve_instrument',
    'get_current_market_status',
    'get_security_quote',
    'get_price_history_and_technicals',
    'get_company_fundamentals_and_peers',
    'get_mutual_fund_dossier',
    'get_etf_dossier',
    'get_debt_security_and_valuation',
    'get_macro_and_yield_curves',
    'get_shark_lens_intelligence',
    'analyze_research_portfolio',
  ]) {
    assert.ok(names.includes(required), `Missing required tool ${required}`);
  }
});

test('executeNorthManTool get_current_market_status returns clean time zones & traces', async () => {
  const artifacts = createResearchArtifacts();
  const res = await executeNorthManTool('get_current_market_status', 'c-1', {}, artifacts);
  assert.equal(typeof res.utcIso, 'string');
  assert.equal(typeof res.indiaIst, 'string');
  assert.equal(typeof res.usEastern, 'string');
  assert.ok(['OPEN', 'CLOSED'].includes(String(res.nseBseStatus)));
  assert.equal(artifacts.toolTraces.length, 1);
  assert.equal(artifacts.toolTraces[0].status, 'ok');
});

test('executeNorthManTool sanitizes chart bars and rejects malformed inputs cleanly', async () => {
  const artifacts = createResearchArtifacts();
  const bad = await executeNorthManTool(
    'build_verified_comparison_chart',
    'c-bad',
    { title: 'Only one', unit: '%', sourceLabel: 'Test', bars: [{ label: 'A', value: 10 }] },
    artifacts
  );
  assert.equal(typeof bad.error, 'string');
  assert.equal(artifacts.charts.length, 0);

  const ok = await executeNorthManTool(
    'build_verified_comparison_chart',
    'c-ok',
    {
      title: 'IT ROE Comparison',
      unit: '%',
      sourceLabel: 'NorthMan Filings',
      bars: [
        { label: 'TCS', value: 51.4 },
        { label: 'INFY', value: 31.8 },
      ],
    },
    artifacts
  );
  assert.equal(ok.attached, true);
  assert.equal(artifacts.charts.length, 1);
});

test('resolvePortfolioViaService computes debt analytics and tracks unresolved symbols', async () => {
  const result = await resolvePortfolioViaService([
    { identifier: 'IN0020240126', assetClass: 'debt', weightPct: 70 },
    { identifier: 'ZZZZ_INVALID_999', weightPct: 30 },
  ]);
  assert.equal(result.resolvedCount, 1);
  assert.deepEqual(result.unresolvedIdentifiers, ['ZZZZ_INVALID_999']);
  assert.ok(Array.isArray(result.scenarios));
});
