import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { AiChatMessage } from '../../src/types/northmanAi.ts';
import { GroqAdapter } from './aiProviders/groqAdapter.ts';
import {
  AiProviderError,
  ProviderHealthTracker,
  getAiLimitsConfig,
  type TextGenerationProviderAdapter,
} from './aiProviders/types.ts';
import { NorthManAiSqliteStore } from './northmanAiStore.ts';
import {
  buildSafeCacheKey,
  extractGeminiResponseText,
  getNorthManAiDiagnostics,
  getNorthManAiPublicStatus,
  resetProviderHealthForTests,
  runNorthManAiTurn,
  type AiStreamEvent,
} from './northmanAiOrchestrator.ts';

function createMockGemini(fn: () => Promise<{ text: string }>) {
  return {
    models: {
      generateContent: fn,
    },
  } as unknown as Parameters<typeof runNorthManAiTurn>[0]['overrides'] extends infer O
    ? O extends { geminiClient?: infer G }
      ? G
      : never
    : never;
}

function createMockGroq(fn: () => Promise<string>, configured = true): TextGenerationProviderAdapter {
  return {
    id: 'groq',
    displayName: 'Groq',
    isConfigured: () => configured,
    getModelLabel: () => 'openai/gpt-oss-20b',
    async generateText() {
      const text = await fn();
      return { providerId: 'groq', modelUsed: 'openai/gpt-oss-20b', text };
    },
  };
}

async function runTurnCollect(
  store: NorthManAiSqliteStore,
  query: string,
  overrides: NonNullable<Parameters<typeof runNorthManAiTurn>[0]['overrides']>,
  caller = { ownerUid: null, guestSessionId: 'nm_guest_test_0001' }
): Promise<{ events: AiStreamEvent[]; finalMessage?: AiChatMessage }> {
  const events: AiStreamEvent[] = [];
  await runNorthManAiTurn({
    caller,
    query,
    depthMode: 'quick',
    onEvent: (ev) => events.push(ev),
    overrides: { store, ...overrides },
  });
  const msgEv = events.find((e): e is Extract<AiStreamEvent, { type: 'message' }> => e.type === 'message');
  return { events, finalMessage: msgEv?.message };
}

describe('NorthMan AI Zero-Budget Multi-Provider Reliability Suite', () => {
  beforeEach(() => {
    resetProviderHealthForTests();
  });

  it('1. routes successfully through Gemini when healthy', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const gemini = createMockGemini(async () => ({
      text: '> **Direct Answer:** ROCE measures operating profit earned on capital employed.',
    }));
    const groq = createMockGroq(async () => {
      throw new Error('Should not call backup Groq when Gemini succeeds');
    });

    const { finalMessage } = await runTurnCollect(store, 'What is ROCE?', {
      geminiClient: gemini,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.ok(finalMessage);
    assert.equal(finalMessage.providerId, 'gemini');
    assert.equal(finalMessage.isDataAssist, false);
    assert.match(finalMessage.content, /ROCE/);
  });

  it('2. fails over from Gemini 429 rate limit to Groq backup provider', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const gemini = createMockGemini(async () => {
      throw Object.assign(new Error('429 Too Many Requests'), { status: 429 });
    });
    const groq = createMockGroq(
      async () => '> **Direct Answer:** Answered by Groq backup after Gemini rate limit.'
    );

    const { finalMessage } = await runTurnCollect(store, 'What is ROE?', {
      geminiClient: gemini,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.ok(finalMessage);
    assert.equal(finalMessage.providerId, 'groq');
    assert.equal(finalMessage.providerStatus, 'fallback_provider');
  });

  it('3. fails over from Gemini 503 overload to Groq backup provider', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const gemini = createMockGemini(async () => {
      throw Object.assign(new Error('503 Service Unavailable'), { status: 503 });
    });
    const groq = createMockGroq(
      async () => '> **Direct Answer:** Groq handled the request during primary overload.'
    );

    const { finalMessage } = await runTurnCollect(store, 'What is P/B ratio?', {
      geminiClient: gemini,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.ok(finalMessage);
    assert.equal(finalMessage.providerId, 'groq');
  });

  it('4. skips retrying immediately on Gemini 401/403 invalid API key and uses Groq', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    let geminiCalls = 0;
    const gemini = createMockGemini(async () => {
      geminiCalls += 1;
      throw Object.assign(new Error('API_KEY_INVALID'), { status: 403 });
    });
    const groq = createMockGroq(async () => '> **Direct Answer:** Served via Groq.');

    const { finalMessage } = await runTurnCollect(store, 'What is YTM?', {
      geminiClient: gemini,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.equal(geminiCalls, 1);
    assert.equal(finalMessage?.providerId, 'groq');
  });

  it('5. uses Groq directly when Gemini is missing/unconfigured', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const groq = createMockGroq(async () => '> **Direct Answer:** Served directly by Groq.');

    const { finalMessage } = await runTurnCollect(store, 'What is tracking error?', {
      geminiClient: null,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.equal(finalMessage?.providerId, 'groq');
  });

  it('6. falls back from Groq 429 to deterministic Data Assist when Gemini is unavailable', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const groq = createMockGroq(async () => {
      throw new AiProviderError('groq', 'rate_limit', 'Groq HTTP 429', { statusCode: 429 });
    });

    const { finalMessage } = await runTurnCollect(store, 'What is ROCE?', {
      geminiClient: null,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.ok(finalMessage);
    assert.equal(finalMessage.providerId, 'data_assist');
    assert.equal(finalMessage.isDataAssist, true);
    assert.match(finalMessage.content, /EBIT/i);
  });

  it('7. handles missing API keys gracefully via Data Assist without crashing', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const groq = createMockGroq(async () => 'never', false);

    const { finalMessage } = await runTurnCollect(store, 'What is ROE?', {
      geminiClient: null,
      groqAdapter: groq,
      skipCache: true,
    });
    assert.equal(finalMessage?.providerId, 'data_assist');
    assert.equal(finalMessage?.isDataAssist, true);
  });

  it('8. rejects malformed/empty Groq JSON payload accurately in GroqAdapter', async () => {
    const adapter = new GroqAdapter({
      apiKey: 'test-key-not-real',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })) as typeof fetch,
    });

    await assert.rejects(
      () =>
        adapter.generateText({
          systemInstruction: 'sys',
          messages: [{ role: 'user', content: 'hi' }],
          maxOutputTokens: 256,
          timeoutMs: 2000,
        }),
      (err: unknown) => err instanceof AiProviderError && err.category === 'malformed_response'
    );
  });

  it('9. parses Groq HTTP 429 Retry-After header and classifies rate limit', async () => {
    const adapter = new GroqAdapter({
      apiKey: 'test-key-not-real',
      fetchImpl: (async () =>
        new Response('Too many requests', {
          status: 429,
          headers: { 'retry-after': '2' },
        })) as typeof fetch,
    });

    await assert.rejects(
      () =>
        adapter.generateText({
          systemInstruction: 'sys',
          messages: [{ role: 'user', content: 'hi' }],
          maxOutputTokens: 256,
          timeoutMs: 2000,
        }),
      (err: unknown) =>
        err instanceof AiProviderError &&
        err.category === 'rate_limit' &&
        err.retryAfterMs === 2000
    );
  });

  it('10. enforces request timeout on stalled Groq fetch calls', async () => {
    const adapter = new GroqAdapter({
      apiKey: 'test-key-not-real',
      fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        })) as typeof fetch,
    });

    await assert.rejects(
      () =>
        adapter.generateText({
          systemInstruction: 'sys',
          messages: [{ role: 'user', content: 'hi' }],
          maxOutputTokens: 256,
          timeoutMs: 50,
        }),
      (err: unknown) => err instanceof AiProviderError && err.category === 'timeout'
    );
  });

  it('11. enforces persistent daily anonymous quota (10 requests/day)', () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const baseMs = 1_760_000_000_000;
    for (let i = 0; i < 10; i += 1) {
      const res = store.checkAndConsumePersistentQuota({
        callerKey: 'g:daily_test_guest',
        dailyLimit: 10,
        minuteLimit: 2,
        ipDailyLimit: 60,
        ipMinuteLimit: 12,
        nowMs: baseMs + i * 70_000,
      });
      assert.equal(res.allowed, true);
    }
    const blocked = store.checkAndConsumePersistentQuota({
      callerKey: 'g:daily_test_guest',
      dailyLimit: 10,
      minuteLimit: 2,
      ipDailyLimit: 60,
      ipMinuteLimit: 12,
      nowMs: baseMs + 10 * 70_000,
    });
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.reason, 'daily_limit');
    assert.equal(blocked.remainingToday, 0);
  });

  it('12. enforces persistent per-minute limit (2 requests/min) without blocking shared IP prematurely', () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const t0 = 1_760_000_000_000;
    const r1 = store.checkAndConsumePersistentQuota({
      callerKey: 'g:visitor_a',
      ipAddress: '203.0.113.10',
      dailyLimit: 10,
      minuteLimit: 2,
      ipDailyLimit: 60,
      ipMinuteLimit: 12,
      nowMs: t0,
    });
    const r2 = store.checkAndConsumePersistentQuota({
      callerKey: 'g:visitor_a',
      ipAddress: '203.0.113.10',
      dailyLimit: 10,
      minuteLimit: 2,
      ipDailyLimit: 60,
      ipMinuteLimit: 12,
      nowMs: t0 + 5_000,
    });
    const r3 = store.checkAndConsumePersistentQuota({
      callerKey: 'g:visitor_a',
      ipAddress: '203.0.113.10',
      dailyLimit: 10,
      minuteLimit: 2,
      ipDailyLimit: 60,
      ipMinuteLimit: 12,
      nowMs: t0 + 10_000,
    });
    // Different visitor on the same shared IP still passes!
    const otherVisitorSameIp = store.checkAndConsumePersistentQuota({
      callerKey: 'g:visitor_b',
      ipAddress: '203.0.113.10',
      dailyLimit: 10,
      minuteLimit: 2,
      ipDailyLimit: 60,
      ipMinuteLimit: 12,
      nowMs: t0 + 10_000,
    });

    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);
    assert.equal(r3.reason, 'minute_limit');
    assert.equal(otherVisitorSameIp.allowed, true);
  });

  it('13. caches repeated standalone conceptual query in SQLite and skips duplicate LLM calls', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    let calls = 0;
    const gemini = createMockGemini(async () => {
      calls += 1;
      return { text: '> **Direct Answer:** ROCE evaluates capital efficiency.' };
    });

    const first = await runTurnCollect(
      store,
      'What is ROCE?',
      { geminiClient: gemini, groqAdapter: createMockGroq(async () => 'x', false) },
      { ownerUid: null, guestSessionId: 'nm_guest_cache_a' }
    );
    const second = await runTurnCollect(
      store,
      'What is ROCE?',
      { geminiClient: gemini, groqAdapter: createMockGroq(async () => 'x', false) },
      { ownerUid: null, guestSessionId: 'nm_guest_cache_b' }
    );

    assert.equal(calls, 1);
    assert.equal(first.finalMessage?.cached, undefined);
    assert.equal(second.finalMessage?.cached, true);
    assert.ok(buildSafeCacheKey('What is ROCE?', 'quick') !== buildSafeCacheKey('What is ROE?', 'quick'));
  });

  it('14. handles supported Data Assist ratio calculation accurately when providers are offline', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const { finalMessage } = await runTurnCollect(
      store,
      'Calculate P/E ratio for share price 500 and EPS 25',
      { geminiClient: null, groqAdapter: createMockGroq(async () => 'x', false), skipCache: true }
    );
    assert.equal(finalMessage?.providerId, 'data_assist');
    assert.match(finalMessage?.content ?? '', /20\.00x/);
  });

  it('15. honestly declines unsupported open-ended synthesis in Data Assist without inventing facts', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const { finalMessage } = await runTurnCollect(
      store,
      'Write a speculative 10-year macro thesis on space mining equities in 2036',
      { geminiClient: null, groqAdapter: createMockGroq(async () => 'x', false), skipCache: true }
    );
    assert.equal(finalMessage?.providerId, 'data_assist');
    assert.equal(finalMessage?.providerStatus, 'all_providers_unavailable');
    assert.match(finalMessage?.content ?? '', /cannot fabricate/i);

    const status = getNorthManAiPublicStatus('g:test', {
      store,
      geminiConfigured: false,
      groqAdapter: createMockGroq(async () => 'x', false),
    });
    assert.equal(status.activeProvider, 'data_assist');
    assert.equal(status.dataAssistAvailable, true);
  });

  it('16. allows 6 requests per minute by default so rapid follow-ups are never blocked after 1-2 queries', () => {
    const limits = getAiLimitsConfig();
    assert.equal(limits.minuteLimit, 6);
    assert.ok(limits.dailyLimit >= 25);

    const store = new NorthManAiSqliteStore(':memory:');
    const t0 = 1_760_000_000_000;
    for (let i = 0; i < 6; i += 1) {
      const r = store.checkAndConsumePersistentQuota({
        callerKey: 'g:rapid_user',
        ipAddress: '203.0.113.55',
        dailyLimit: limits.dailyLimit,
        minuteLimit: limits.minuteLimit,
        ipDailyLimit: limits.ipDailyLimit,
        ipMinuteLimit: limits.ipMinuteLimit,
        nowMs: t0 + i * 3_000,
      });
      assert.equal(r.allowed, true);
    }
    const seventh = store.checkAndConsumePersistentQuota({
      callerKey: 'g:rapid_user',
      ipAddress: '203.0.113.55',
      dailyLimit: limits.dailyLimit,
      minuteLimit: limits.minuteLimit,
      ipDailyLimit: limits.ipDailyLimit,
      ipMinuteLimit: limits.ipMinuteLimit,
      nowMs: t0 + 18_000,
    });
    assert.equal(seventh.allowed, false);
    assert.equal(seventh.reason, 'minute_limit');
  });

  it('17. supports bidirectional Groq -> Gemini failover and reports liveProviderSucceeded cleanly', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const groq = createMockGroq(async () => {
      throw new AiProviderError('groq', 'rate_limit', 'Groq HTTP 429', { statusCode: 429 });
    });
    const gemini = createMockGemini(async () => ({
      text: '> **Direct Answer:** Served by Gemini backup after Groq 429.',
    }));

    const events: AiStreamEvent[] = [];
    const result = await runNorthManAiTurn({
      caller: { ownerUid: null, guestSessionId: 'nm_guest_bidir' },
      query: 'What is EBITDA?',
      depthMode: 'quick',
      onEvent: (ev) => events.push(ev),
      overrides: {
        store,
        geminiClient: gemini,
        groqAdapter: groq,
        providerOrder: ['groq', 'gemini'],
        skipCache: true,
      },
    });
    const msgEv = events.find((e): e is Extract<AiStreamEvent, { type: 'message' }> => e.type === 'message');
    assert.equal(result.liveProviderSucceeded, true);
    assert.equal(result.providerId, 'gemini');
    assert.equal(msgEv?.message.providerStatus, 'fallback_provider');
  });

  it('18. does not consume live-provider flag when Data Assist answers unconfigured requests', async () => {
    const store = new NorthManAiSqliteStore(':memory:');
    const result = await runNorthManAiTurn({
      caller: { ownerUid: null, guestSessionId: 'nm_guest_noconsume' },
      query: 'What is ROE?',
      depthMode: 'quick',
      onEvent: () => undefined,
      overrides: {
        store,
        geminiClient: null,
        groqAdapter: createMockGroq(async () => 'never', false),
        skipCache: true,
      },
    });
    assert.equal(result.liveProviderSucceeded, false);
    assert.equal(result.usedDataAssist, true);
  });

  it('19. tolerates a single transient glitch without tripping circuit breaker, but trips on fatal_auth immediately', () => {
    const tracker = new ProviderHealthTracker();
    const now = 1_760_000_000_000;
    const firstCooldown = tracker.recordFailure('gemini', 'transient_demand', now);
    assert.equal(firstCooldown, 0);
    assert.equal(tracker.getCooldownMs('gemini', now), 0);

    const secondCooldown = tracker.recordFailure('gemini', 'transient_demand', now + 100);
    assert.ok(secondCooldown >= 10_000);
    assert.ok(tracker.getCooldownMs('gemini', now + 100) > 0);

    const authCooldown = tracker.recordFailure('groq', 'fatal_auth', now);
    assert.equal(authCooldown, 5 * 60 * 1000);
  });

  it('20. captures Groq rate-limit headers and exposes safe non-secret diagnostics', async () => {
    const adapter = new GroqAdapter({
      apiKey: 'secret-test-key-must-never-leak',
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Groq OK' }, finish_reason: 'stop' }],
          }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              'x-ratelimit-remaining-requests': '29',
              'x-ratelimit-remaining-tokens': '5800',
              'x-ratelimit-reset-requests': '2s',
            },
          }
        )) as typeof fetch,
    });
    await adapter.generateText({
      systemInstruction: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 256,
      timeoutMs: 2000,
    });

    const diag = getNorthManAiDiagnostics({ geminiConfigured: false, groqAdapter: adapter });
    const serialized = JSON.stringify(diag);
    assert.equal(diag.providers.groq.rateLimitHeaders?.remainingRequests, '29');
    assert.equal(diag.providers.groq.rateLimitHeaders?.remainingTokens, '5800');
    assert.ok(!serialized.includes('secret-test-key-must-never-leak'));
  });

  it('21. extracts real non-thought text parts from Gemini responses when .text getter is empty', () => {
    const text = extractGeminiResponseText({
      text: '',
      candidates: [
        {
          content: {
            parts: [
              { text: 'internal reasoning...', thought: true },
              { text: '> **Direct Answer:** Final verified output.' },
            ],
          },
        },
      ],
    } as unknown as Parameters<typeof extractGeminiResponseText>[0]);
    assert.equal(text, '> **Direct Answer:** Final verified output.');
  });
});
