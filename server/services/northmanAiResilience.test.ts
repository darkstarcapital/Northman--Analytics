import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyUpstreamError,
  extractRetryAfterMs,
  getModelCooldownMs,
  isRetryableCategory,
  recordModelFailure,
  recordModelSuccess,
  resetModelHealthForTests,
  sanitizeUserFacingAiError,
} from './northmanAiOrchestrator.ts';
import {
  buildNorthManSystemInstruction,
  getNorthManAiConfig,
  planResearchQuery,
} from './northmanAiConfig.ts';

describe('NorthMan AI Resilience & Free-Tier Compliance', () => {
  beforeEach(() => {
    resetModelHealthForTests();
  });

  it('strictly uses only free-tier Gemini models by default', () => {
    const cfg = getNorthManAiConfig();
    assert.equal(cfg.primaryModel, 'gemini-helium');
    assert.equal(cfg.liteModel, 'gemini-3.5-flash-lite');
  });

  it('rejects paid-model environment overrides and falls back safely to free tier', () => {
    const prevPrimary = process.env.NORTHMAN_AI_PRIMARY_MODEL;
    try {
      process.env.NORTHMAN_AI_PRIMARY_MODEL = 'gemini-2.5-pro';
      assert.equal(getNorthManAiConfig().primaryModel, 'gemini-helium');
      process.env.NORTHMAN_AI_PRIMARY_MODEL = 'gemini-4-carbon';
      assert.equal(getNorthManAiConfig().primaryModel, 'gemini-helium');
      process.env.NORTHMAN_AI_PRIMARY_MODEL = 'gemini-4-hydrogen';
      assert.equal(getNorthManAiConfig().primaryModel, 'gemini-4-hydrogen');
    } finally {
      if (prevPrimary === undefined) delete process.env.NORTHMAN_AI_PRIMARY_MODEL;
      else process.env.NORTHMAN_AI_PRIMARY_MODEL = prevPrimary;
    }
  });

  it('classifies upstream 503 high demand, 429 rate limit, and network errors accurately', () => {
    assert.equal(
      classifyUpstreamError({
        status: 503,
        message: '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}',
      }),
      'transient_demand'
    );
    assert.equal(classifyUpstreamError(new Error('502 Bad Gateway')), 'transient_demand');
    assert.equal(classifyUpstreamError(new Error('fetch failed ECONNRESET')), 'transient_demand');
    assert.equal(classifyUpstreamError({ status: 429, message: 'Too many requests' }), 'rate_limit');
    assert.equal(classifyUpstreamError(new Error('RESOURCE_EXHAUSTED quota hit')), 'quota_exhausted');
    assert.equal(classifyUpstreamError({ status: 403, message: 'API_KEY_INVALID' }), 'fatal_auth');

    assert.equal(isRetryableCategory('transient_demand'), true);
    assert.equal(isRetryableCategory('rate_limit'), true);
    assert.equal(isRetryableCategory('quota_exhausted'), true);
    assert.equal(isRetryableCategory('fatal_auth'), false);
  });

  it('never leaks raw JSON, HTTP codes, or internal errors in user-facing AI messages', () => {
    const rawPayloads = [
      sanitizeUserFacingAiError('transient_demand'),
      sanitizeUserFacingAiError('rate_limit'),
      sanitizeUserFacingAiError('quota_exhausted'),
      sanitizeUserFacingAiError('fatal_auth'),
      sanitizeUserFacingAiError('unknown'),
    ];
    for (const msg of rawPayloads) {
      assert.ok(!msg.includes('503'), `Should not expose 503: ${msg}`);
      assert.ok(!msg.includes('429'), `Should not expose 429: ${msg}`);
      assert.ok(!msg.includes('RESOURCE_EXHAUSTED'), `Should not expose RESOURCE_EXHAUSTED: ${msg}`);
      assert.ok(!msg.includes('{'), `Should not expose JSON: ${msg}`);
      assert.ok(msg.includes('Your message is safe'), `Should reassure user: ${msg}`);
    }
  });

  it('tracks per-model cooldowns, honors Retry-After bounds, and clears on success', () => {
    const t0 = 1_700_000_000_000;
    assert.equal(getModelCooldownMs('gemini-4-hydrogen', t0), 0);

    const dur1 = recordModelFailure('gemini-4-hydrogen', t0);
    assert.ok(dur1 >= 8000);
    assert.ok(getModelCooldownMs('gemini-4-hydrogen', t0 + 1000) > 0);

    recordModelSuccess('gemini-4-hydrogen');
    assert.equal(getModelCooldownMs('gemini-4-hydrogen', t0 + 1000), 0);

    assert.equal(
      extractRetryAfterMs({ message: 'Please retry after 2 seconds' }),
      2000
    );
    assert.equal(
      extractRetryAfterMs({ headers: { 'retry-after': '1.5' } }),
      1500
    );
  });

  it('enforces Answer-First discipline in system instructions', () => {
    const plan = planResearchQuery('Compare HDFC Bank vs ICICI Bank ROE and P/B', 'deep', false, false);
    const instruction = buildNorthManSystemInstruction({
      resolvedMode: plan.resolvedMode,
      plan,
      context: null,
      hasPortfolio: false,
      nowIso: new Date().toISOString(),
    });
    assert.match(instruction, /CONCLUSION-FIRST|ANSWER-FIRST/i);
    assert.match(instruction, /first 1[–-]3 sentences/i);
    assert.match(instruction, /JSON payloads/i);
  });
});
