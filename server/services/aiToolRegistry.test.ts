import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NORTHMAN_TOOL_REGISTRY,
  toGeminiFunctionDeclarations,
  toGroqToolDefinitions,
  executeRegisteredTool,
  runRetrievalFirstPreFetch,
} from './aiToolRegistry.ts';
import { createResearchArtifacts } from './northmanAiTools.ts';
import { runNorthManAiTurn, resetProviderHealthForTests, type AiStreamEvent } from './northmanAiOrchestrator.ts';
import { NorthManAiSqliteStore } from './northmanAiStore.ts';
import type { TextGenerationProviderAdapter } from './aiProviders/types.ts';
import type { OrchestrateOverrides } from './northmanAiOrchestrator.ts';

test('NORTHMAN_TOOL_REGISTRY exposes unique canonical read-only tools and translates cleanly for Gemini and Groq', () => {
  assert.ok(NORTHMAN_TOOL_REGISTRY.length >= 13, 'expected at least 13 canonical tools');
  const names = new Set(NORTHMAN_TOOL_REGISTRY.map((t) => t.name));
  assert.equal(names.size, NORTHMAN_TOOL_REGISTRY.length, 'canonical tool names must be unique');
  assert.ok(names.has('get_ipo_research'), 'must include get_ipo_research');
  assert.ok(names.has('get_stock_quote'), 'must include get_stock_quote');
  assert.ok(names.has('get_company_fundamentals'), 'must include get_company_fundamentals');
  assert.ok(names.has('get_historical_prices'), 'must include get_historical_prices');
  assert.ok(names.has('get_market_movers'), 'must include get_market_movers');
  assert.ok(names.has('get_company_news'), 'must include get_company_news');

  for (const t of NORTHMAN_TOOL_REGISTRY) {
    assert.equal(t.readOnly, true);
    assert.equal(t.permissionScope, 'public_guest');
    assert.ok(t.timeoutMs > 0);
    assert.ok(t.maxResultBytes > 0);
  }

  const geminiDecls = toGeminiFunctionDeclarations();
  assert.ok(geminiDecls.some((d) => d.name === 'get_ipo_research'));

  const groqDecls = toGroqToolDefinitions();
  assert.ok(groqDecls.length >= 12);
  assert.ok(groqDecls.every((g) => g.type === 'function' && g.function.name && g.function.parameters));
  assert.ok(groqDecls.some((g) => g.function.name === 'get_ipo_research'));
  assert.ok(!groqDecls.some((g) => g.function.name === 'build_verified_comparison_chart'));
});

test('executeRegisteredTool enforces strict allowlist and rejects forbidden keys', async () => {
  const artifacts = createResearchArtifacts();

  const disallowed = await executeRegisteredTool('drop_database', 't1', {}, artifacts);
  assert.equal(typeof disallowed.error, 'string');
  assert.match(String(disallowed.error), /not in the approved read-only allowlist/i);

  const forbidden = await executeRegisteredTool(
    'get_stock_quote',
    't2',
    { identifier: 'HDFCBANK', sql: 'SELECT * FROM users' },
    artifacts
  );
  assert.equal(typeof forbidden.error, 'string');
  assert.match(String(forbidden.error), /is not permitted/i);
});

test('executeRegisteredTool get_ipo_research returns enriched SEBI data and honest status for missing filings', async () => {
  const artifacts = createResearchArtifacts();

  const bhfl = await executeRegisteredTool(
    'get_ipo_research',
    'ipo-1',
    { queryOrSlug: 'bajaj-housing-finance-2024', includeRisks: true },
    artifacts
  );
  assert.equal(bhfl.slug, 'bajaj-housing-finance-2024');
  assert.equal(bhfl.hasExtractedResearch, true);
  assert.ok(Array.isArray(bhfl.financialPeriods) && (bhfl.financialPeriods as unknown[]).length >= 3);
  assert.ok(artifacts.citations.length >= 1);

  const icici = await executeRegisteredTool(
    'get_ipo_research',
    'ipo-icici',
    { queryOrSlug: 'icici-prudential-asset-management-company-limited-2025', includeRisks: true },
    artifacts
  );
  assert.equal(icici.slug, 'icici-prudential-asset-management-company-limited-2025');
  assert.equal(icici.hasExtractedResearch, true);
  assert.equal(icici.completeness, 'research_complete');

  const missing = await executeRegisteredTool(
    'get_ipo_research',
    'ipo-2',
    { queryOrSlug: 'nonexistent-company-xyz-9999' },
    artifacts
  );
  assert.ok(missing.error || missing.found === false || Array.isArray(missing.matches));
});

test('runRetrievalFirstPreFetch flags ambiguous HDFC queries and asks for clarification without guessing', async () => {
  const artifacts = createResearchArtifacts();
  const res = await runRetrievalFirstPreFetch({
    query: 'What is HDFC trading at?',
    artifacts,
  });
  assert.ok(res.ambiguityClarification, 'expected ambiguity clarification for bare HDFC');
  assert.ok(res.ambiguityClarification!.candidates.length >= 2);
  assert.match(res.ambiguityClarification!.markdown, /HDFCBANK/i);
  assert.equal(res.toolsExecutedCount, 0);
});

test('runRetrievalFirstPreFetch retrieves real quote and IPO research deterministically', async () => {
  const artifacts1 = createResearchArtifacts();
  const quoteRes = await runRetrievalFirstPreFetch({
    query: 'What is the current share price of HDFC Bank?',
    artifacts: artifacts1,
  });
  assert.equal(quoteRes.ambiguityClarification, null);
  assert.ok(quoteRes.toolsExecutedCount >= 2);
  assert.ok(quoteRes.preFetchedContextMarkdown.includes('HDFCBANK'));
  assert.ok(quoteRes.deterministicDataResponse);
  assert.match(quoteRes.deterministicDataResponse!, /Data Service Response \(Non-AI\)/i);

  const artifacts2 = createResearchArtifacts();
  const ipoRes = await runRetrievalFirstPreFetch({
    query: 'Explain Bajaj Housing Finance pre-IPO financials and major risks',
    artifacts: artifacts2,
  });
  assert.ok(ipoRes.toolsExecutedCount >= 1);
  assert.ok(ipoRes.retrievedFacts.some((f) => f.toolName === 'get_ipo_research'));
  assert.ok(ipoRes.preFetchedContextMarkdown.includes('bajaj-housing-finance-2024'));
});

test('runNorthManAiTurn fails over Gemini -> Groq with pre-fetched IPO facts and falls back to Data Service Response when both fail', async () => {
  resetProviderHealthForTests();
  const store = new NorthManAiSqliteStore(':memory:');

  const failingGemini = {
    models: {
      generateContent: async () => {
        const err = new Error('503 Service Unavailable') as Error & { status?: number };
        err.status = 503;
        throw err;
      },
    },
  };

  let groqReceivedContext = '';
  const workingGroq: TextGenerationProviderAdapter = {
    id: 'groq',
    displayName: 'Groq Mock',
    isConfigured: () => true,
    getModelLabel: () => 'openai/gpt-oss-120b',
    generateText: async (req) => {
      groqReceivedContext = `${req.systemInstruction}\n${req.messages.map((m) => m.content).join('\n')}`;
      return {
        providerId: 'groq',
        text: 'Based on retrieved SEBI filings, Bajaj Housing Finance has verified pre-IPO financials.',
        modelUsed: 'openai/gpt-oss-120b',
        latencyMs: 85,
      };
    },
  };

  const events1: AiStreamEvent[] = [];
  const res1 = await runNorthManAiTurn({
    caller: { ownerUid: null, guestSessionId: 'guest_test_session_001' },
    query: 'What were the pre-IPO financials of Bajaj Housing Finance?',
    onEvent: (e) => events1.push(e),
    overrides: {
      store,
      geminiClient: failingGemini as unknown as OrchestrateOverrides['geminiClient'],
      groqAdapter: workingGroq,
      skipCache: true,
      providerOrder: ['gemini', 'groq'],
    },
  });

  assert.equal(res1.providerId, 'groq');
  assert.equal(res1.liveProviderSucceeded, true);
  assert.ok(groqReceivedContext.includes('bajaj-housing-finance-2024'));

  resetProviderHealthForTests();
  const failingGroq: TextGenerationProviderAdapter = {
    id: 'groq',
    displayName: 'Groq Mock Failing',
    isConfigured: () => true,
    getModelLabel: () => 'openai/gpt-oss-120b',
    generateText: async () => {
      const err = new Error('429 Too Many Requests') as Error & { status?: number };
      err.status = 429;
      throw err;
    },
  };

  const events2: AiStreamEvent[] = [];
  const res2 = await runNorthManAiTurn({
    caller: { ownerUid: null, guestSessionId: 'guest_test_session_002' },
    query: 'What were the pre-IPO financials of Bajaj Housing Finance?',
    onEvent: (e) => events2.push(e),
    overrides: {
      store,
      geminiClient: failingGemini as unknown as OrchestrateOverrides['geminiClient'],
      groqAdapter: failingGroq,
      skipCache: true,
      providerOrder: ['gemini', 'groq'],
    },
  });

  assert.equal(res2.usedDataAssist, true);
  const msgEvent = events2.find((e) => e.type === 'message');
  assert.ok(msgEvent && msgEvent.type === 'message');
  assert.match(msgEvent.message.content, /Data Service Response \(Non-AI\)/i);
  assert.match(msgEvent.message.content, /Bajaj Housing Finance/i);
});
