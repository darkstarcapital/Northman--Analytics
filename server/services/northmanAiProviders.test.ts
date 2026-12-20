import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { AiChatMessage } from '../../src/types/northmanAi.ts';
import { GroqAdapter } from './aiProviders/groqAdapter.ts';
import {
  AiProviderError,
  type TextGenerationProviderAdapter,
} from './aiProviders/types.ts';
import { NorthManAiSqliteStore } from './northmanAiStore.ts';
import {
  buildSafeCacheKey,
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
});
