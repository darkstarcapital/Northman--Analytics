import { ThinkingLevel, type Content, type GoogleGenAI } from '@google/genai';
import { getNorthManAiConfig, getServerGeminiClient } from '../northmanAiConfig.ts';
import {
  AiProviderError,
  withTimeout,
  type ProviderGenerateResult,
  type SimpleTextMessage,
  type TextGenerationProviderAdapter,
} from './types.ts';

export interface GeminiAdapterOptions {
  client?: GoogleGenAI | null;
  model?: string;
}

export class GeminiTextAdapter implements TextGenerationProviderAdapter {
  readonly id = 'gemini' as const;
  readonly displayName = 'Google Gemini';
  private readonly explicitClient?: GoogleGenAI | null;
  private readonly explicitModel?: string;

  constructor(opts: GeminiAdapterOptions = {}) {
    this.explicitClient = opts.client;
    this.explicitModel = opts.model;
  }

  private getClient(): GoogleGenAI | null {
    if (this.explicitClient !== undefined) return this.explicitClient;
    return getServerGeminiClient();
  }

  isConfigured(): boolean {
    return this.getClient() !== null;
  }

  getModelLabel(): string {
    return this.explicitModel ?? getNorthManAiConfig().primaryModel;
  }

  async generateText(req: {
    systemInstruction: string;
    messages: SimpleTextMessage[];
    maxOutputTokens: number;
    timeoutMs: number;
  }): Promise<ProviderGenerateResult> {
    const client = this.getClient();
    if (!client) {
      throw new AiProviderError('gemini', 'unavailable', 'Gemini provider is not configured.');
    }

    const modelId = this.getModelLabel();
    const contents: Content[] = req.messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content ?? '').slice(0, 6000) }],
      }));

    try {
      const response = await withTimeout(
        client.models.generateContent({
          model: modelId,
          contents,
          config: {
            systemInstruction: req.systemInstruction,
            maxOutputTokens: Math.min(2048, Math.max(128, Math.floor(req.maxOutputTokens))),
            thinkingConfig: {
              thinkingLevel:
                modelId === getNorthManAiConfig().liteModel ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
            },
          },
        }),
        req.timeoutMs,
        'gemini'
      );

      const text = typeof response.text === 'string' ? response.text.trim() : '';
      if (!text) {
        throw new AiProviderError('gemini', 'malformed_response', 'Gemini returned empty text.');
      }

      return {
        providerId: 'gemini',
        modelUsed: modelId,
        text,
      };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      const anyErr = err as { status?: number; code?: number | string; message?: string };
      const status = Number(anyErr?.status ?? anyErr?.code);
      const lower = String(anyErr?.message ?? '').toLowerCase();

      if (status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
        throw new AiProviderError('gemini', 'fatal_auth', 'Gemini authentication failed.', { statusCode: status || 401 });
      }
      if (status === 400 || status === 404 || status === 422) {
        throw new AiProviderError('gemini', 'invalid_request', 'Gemini rejected request parameters.', { statusCode: status });
      }
      if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests')) {
        throw new AiProviderError('gemini', 'rate_limit', 'Gemini rate limited.', { statusCode: 429 });
      }
      if (lower.includes('resource_exhausted') || lower.includes('quota')) {
        throw new AiProviderError('gemini', 'quota_exhausted', 'Gemini quota exhausted.', { statusCode: 429 });
      }
      if (status === 502 || status === 503 || status === 504 || lower.includes('overloaded') || lower.includes('unavailable') || lower.includes('high demand')) {
        throw new AiProviderError('gemini', 'transient_demand', 'Gemini temporarily overloaded.', { statusCode: status || 503 });
      }
      throw new AiProviderError('gemini', 'unknown', String(anyErr?.message ?? 'Gemini error').slice(0, 180));
    }
  }
}

export const defaultGeminiAdapter = new GeminiTextAdapter();
