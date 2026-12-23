import {
  AiProviderError,
  parseRetryAfterHeader,
  type AiFailureCategory,
  type ProviderGenerateResult,
  type SimpleTextMessage,
  type TextGenerationProviderAdapter,
} from './types.ts';

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Default to Groq's free-tier open-weights model; configurable via GROQ_MODEL without code changes
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';

export interface GroqAdapterOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}

function classifyGroqHttpFailure(status: number, bodyText: string): AiFailureCategory {
  const lower = bodyText.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('invalid_api_key') || lower.includes('invalid api key')) {
    return 'fatal_auth';
  }
  if (status === 400 || status === 404 || status === 422) {
    return 'invalid_request';
  }
  if (status === 429) {
    if (lower.includes('daily') || lower.includes('quota') || lower.includes('tokens per day') || lower.includes('requests per day')) {
      return 'quota_exhausted';
    }
    return 'rate_limit';
  }
  if (status === 408 || status === 504) {
    return 'timeout';
  }
  if (status === 500 || status === 502 || status === 503) {
    return 'transient_demand';
  }
  return 'unknown';
}

export class GroqAdapter implements TextGenerationProviderAdapter {
  readonly id = 'groq' as const;
  readonly displayName = 'Groq';
  private readonly explicitApiKey?: string;
  private readonly explicitModel?: string;
  private readonly fetchImpl: typeof fetch;
  private lastRateLimitHeaders: {
    remainingRequests: string | null;
    remainingTokens: string | null;
    resetRequests: string | null;
    observedAt: string | null;
  } = {
    remainingRequests: null,
    remainingTokens: null,
    resetRequests: null,
    observedAt: null,
  };

  constructor(opts: GroqAdapterOptions = {}) {
    this.explicitApiKey = opts.apiKey;
    this.explicitModel = opts.model;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private getApiKey(): string {
    return (this.explicitApiKey ?? process.env.GROQ_API_KEY ?? '').trim();
  }

  private getModel(): string {
    const candidate = (this.explicitModel ?? process.env.GROQ_MODEL ?? '').trim();
    if (!candidate) return DEFAULT_GROQ_MODEL;
    // Allow safe alphanumeric/slash/hyphen/dot/underscore model IDs only
    if (!/^[a-zA-Z0-9._:/-]{3,80}$/.test(candidate)) {
      return DEFAULT_GROQ_MODEL;
    }
    return candidate;
  }

  isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  getModelLabel(): string {
    return this.getModel();
  }

  getRateLimitHeaders() {
    return { ...this.lastRateLimitHeaders };
  }

  async generateText(req: {
    systemInstruction: string;
    messages: SimpleTextMessage[];
    maxOutputTokens: number;
    timeoutMs: number;
  }): Promise<ProviderGenerateResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new AiProviderError('groq', 'unavailable', 'Groq provider is not configured.');
    }

    const model = this.getModel();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);

    // Strip any unsupported OpenAI parameters (logprobs, logit_bias, top_logprobs, messages[].name)
    const cleanMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: req.systemInstruction },
      ...req.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          role: m.role,
          content: String(m.content ?? '').slice(0, 6000),
        })),
    ];

    try {
      const response = await this.fetchImpl(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: cleanMessages,
          max_tokens: Math.min(2048, Math.max(128, Math.floor(req.maxOutputTokens))),
          temperature: 0.25,
          stream: false,
        }),
        signal: controller.signal,
      });

      const retryAfterMs = parseRetryAfterHeader(response.headers.get('retry-after'));
      const remReq = response.headers.get('x-ratelimit-remaining-requests');
      const remTok = response.headers.get('x-ratelimit-remaining-tokens');
      const resetReq = response.headers.get('x-ratelimit-reset-requests');
      if (remReq !== null || remTok !== null || resetReq !== null) {
        this.lastRateLimitHeaders = {
          remainingRequests: remReq,
          remainingTokens: remTok,
          resetRequests: resetReq,
          observedAt: new Date().toISOString(),
        };
      }

      if (!response.ok) {
        let errorSnippet = '';
        try {
          errorSnippet = (await response.text()).slice(0, 500);
        } catch {
          errorSnippet = '';
        }
        const category = classifyGroqHttpFailure(response.status, errorSnippet);
        throw new AiProviderError(
          'groq',
          category,
          `Groq HTTP ${response.status}`,
          { statusCode: response.status, retryAfterMs }
        );
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new AiProviderError('groq', 'malformed_response', 'Groq returned non-JSON payload.');
      }

      const choices = (payload as { choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }> })?.choices;
      const first = Array.isArray(choices) ? choices[0] : undefined;
      const rawContent = first?.message?.content;
      const text = typeof rawContent === 'string' ? rawContent.trim() : '';

      if (!text) {
        throw new AiProviderError('groq', 'malformed_response', 'Groq returned an empty or invalid message payload.');
      }

      return {
        providerId: 'groq',
        modelUsed: model,
        text,
        finishReason: typeof first?.finish_reason === 'string' ? first.finish_reason : undefined,
      };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new AiProviderError('groq', 'timeout', `Groq request timed out after ${req.timeoutMs}ms`);
      }
      const msg = String((err as Error)?.message ?? 'Groq network error').slice(0, 200);
      throw new AiProviderError('groq', 'transient_demand', msg);
    } finally {
      clearTimeout(timer);
    }
  }

  async generateWithTools(req: {
    systemInstruction: string;
    messages: Array<Record<string, unknown>>;
    tools: Array<{
      type: 'function';
      function: { name: string; description: string; parameters: Record<string, unknown> };
    }>;
    maxOutputTokens: number;
    timeoutMs: number;
  }): Promise<{
    providerId: 'groq';
    modelUsed: string;
    text: string;
    toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>;
    rawAssistantMessage: Record<string, unknown>;
    finishReason?: string;
  }> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new AiProviderError('groq', 'unavailable', 'Groq provider is not configured.');
    }

    const model = this.getModel();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);

    const payloadMessages = [
      { role: 'system', content: req.systemInstruction },
      ...req.messages,
    ];

    try {
      const response = await this.fetchImpl(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          tools: req.tools.length > 0 ? req.tools : undefined,
          tool_choice: req.tools.length > 0 ? 'auto' : undefined,
          max_tokens: Math.min(2048, Math.max(256, Math.floor(req.maxOutputTokens))),
          temperature: 0.2,
          stream: false,
        }),
        signal: controller.signal,
      });

      const retryAfterMs = parseRetryAfterHeader(response.headers.get('retry-after'));
      const remReq = response.headers.get('x-ratelimit-remaining-requests');
      const remTok = response.headers.get('x-ratelimit-remaining-tokens');
      const resetReq = response.headers.get('x-ratelimit-reset-requests');
      if (remReq !== null || remTok !== null || resetReq !== null) {
        this.lastRateLimitHeaders = {
          remainingRequests: remReq,
          remainingTokens: remTok,
          resetRequests: resetReq,
          observedAt: new Date().toISOString(),
        };
      }

      if (!response.ok) {
        let errorSnippet = '';
        try {
          errorSnippet = (await response.text()).slice(0, 500);
        } catch {
          errorSnippet = '';
        }
        const category = classifyGroqHttpFailure(response.status, errorSnippet);
        throw new AiProviderError(
          'groq',
          category,
          `Groq HTTP ${response.status}`,
          { statusCode: response.status, retryAfterMs }
        );
      }

      const payload = (await response.json()) as {
        choices?: Array<{
          message?: {
            role?: string;
            content?: unknown;
            tool_calls?: Array<{
              id?: string;
              type?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
          finish_reason?: string;
        }>;
      };

      const first = payload?.choices?.[0];
      const msg = first?.message ?? {};
      const rawCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      const toolCalls = rawCalls
        .map((tc, idx) => {
          const name = String(tc?.function?.name ?? '').trim();
          if (!name) return null;
          let args: Record<string, unknown> = {};
          if (typeof tc?.function?.arguments === 'string' && tc.function.arguments.trim()) {
            try {
              const parsed = JSON.parse(tc.function.arguments);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                args = parsed as Record<string, unknown>;
              }
            } catch {
              args = {};
            }
          }
          return {
            id: typeof tc.id === 'string' && tc.id.trim() ? tc.id.trim() : `groq-call-${idx}`,
            name,
            args,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const text = typeof msg.content === 'string' ? msg.content.trim() : '';
      if (!text && toolCalls.length === 0) {
        throw new AiProviderError('groq', 'malformed_response', 'Groq returned empty text and no tool calls.');
      }

      return {
        providerId: 'groq',
        modelUsed: model,
        text,
        toolCalls,
        rawAssistantMessage: {
          role: 'assistant',
          content: text || null,
          ...(rawCalls.length > 0 ? { tool_calls: rawCalls } : {}),
        },
        finishReason: typeof first?.finish_reason === 'string' ? first.finish_reason : undefined,
      };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new AiProviderError('groq', 'timeout', `Groq request timed out after ${req.timeoutMs}ms`);
      }
      const msg = String((err as Error)?.message ?? 'Groq network error').slice(0, 200);
      throw new AiProviderError('groq', 'transient_demand', msg);
    } finally {
      clearTimeout(timer);
    }
  }
}

export const defaultGroqAdapter = new GroqAdapter();
