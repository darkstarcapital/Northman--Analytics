import assert from 'node:assert/strict';
import test from 'node:test';
import { planResearchQuery } from './northmanAiConfig.ts';
import { computeDataUpdatedLabel, stripTrailingSourceSections } from './northmanAiOrchestrator.ts';
import { createResearchArtifacts } from './northmanAiTools.ts';

test('planResearchQuery classifies simple conceptual queries as CONCEPTUAL and skips tools', () => {
  const plan = planResearchQuery('What is ROCE?', 'auto', false, false);
  assert.equal(plan.intent, 'CONCEPTUAL');
  assert.equal(plan.skipTools, true);
  assert.equal(plan.resolvedMode, 'QUICK');
  assert.equal(plan.useLiteModel, true);
});

test('planResearchQuery classifies stock event queries as EVENT_INVESTIGATION with tools enabled', () => {
  const plan = planResearchQuery('Why is HAL up today?', 'auto', false, false);
  assert.equal(plan.intent, 'EVENT_INVESTIGATION');
  assert.equal(plan.skipTools, false);
  assert.equal(plan.needsWebSearchHint, true);
});

test('planResearchQuery classifies comparative, equity, and sector queries cleanly', () => {
  const cmp = planResearchQuery('Compare TCS and Infosys.', 'auto', false, false);
  assert.equal(cmp.intent, 'COMPARATIVE_RESEARCH');
  assert.equal(cmp.skipTools, false);

  const eq = planResearchQuery('Analyse HAL stock.', 'auto', false, false);
  assert.equal(eq.intent, 'EQUITY_RESEARCH');
  assert.equal(eq.skipTools, false);

  const sec = planResearchQuery(
    'Evaluate the outlook, valuation and potential risks of the Indian defence sector.',
    'deep',
    false,
    false
  );
  assert.equal(sec.intent, 'SECTOR_OUTLOOK');
  assert.equal(sec.resolvedMode, 'DEEP');
  assert.equal(sec.useLiteModel, false);
});

test('planResearchQuery supports quick, standard, and deep research routing cleanly', () => {
  const quoteQuick = planResearchQuery('What is HAL current price today?', 'auto', false, false);
  assert.equal(quoteQuick.resolvedMode, 'QUICK');
  assert.equal(quoteQuick.skipTools, false);

  const standardMode = planResearchQuery('What is the RBI repo rate outlook?', 'standard', false, false);
  assert.equal(standardMode.resolvedMode, 'STANDARD');

  const explicitQuick = planResearchQuery('Analyse HAL business and valuation', 'quick', false, false);
  assert.equal(explicitQuick.resolvedMode, 'QUICK');

  const explicitDeep = planResearchQuery('Analyse HAL business and valuation', 'deep', false, false);
  assert.equal(explicitDeep.resolvedMode, 'DEEP');
});

test('stripTrailingSourceSections removes raw trailing Source References sections cleanly', () => {
  const input = [
    '## Executive Summary',
    'HAL shows strong order visibility.',
    '',
    '## Key Findings',
    '- ROE stands at 24%.',
    '',
    '## Source References',
    '- NSE/BSE Yahoo Finance',
    '- https://example.com/raw-link',
  ].join('\n');

  const cleaned = stripTrailingSourceSections(input);
  assert.ok(cleaned.includes('Executive Summary'));
  assert.ok(cleaned.includes('Key Findings'));
  assert.ok(!cleaned.includes('Source References'));
  assert.ok(!cleaned.includes('https://example.com'));
});

test('computeDataUpdatedLabel returns undefined when no tools ran and formats real timestamps otherwise', () => {
  const empty = createResearchArtifacts();
  assert.equal(computeDataUpdatedLabel(empty), undefined);

  const populated = createResearchArtifacts();
  populated.toolTraces.push({
    callId: 't1',
    toolName: 'get_security_quote',
    argsSummary: '{"identifier":"HAL"}',
    status: 'ok',
    latencyMs: 42,
    observationTimestamp: '2026-12-12T06:00:00.000Z',
  });
  const label = computeDataUpdatedLabel(populated);
  assert.equal(typeof label, 'string');
  assert.ok(label!.includes('IST'));
});
