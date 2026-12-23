import crypto from 'crypto';
import { ThinkingLevel, type Content, type GenerateContentResponse, type Part } from '@google/genai';
import type {
  AiChatMessage,
  AiDepthMode,
  AiPageContext,
  AiProgressStage,
  AiPublicStatusResponse,
  AiResolvedMode,
  ResearchPortfolioHoldingInput,
} from '../../src/types/northmanAi.ts';
import { isSafeHttpUrl, sanitizeUntrustedText } from '../../src/utils/northmanAiMath.ts';
import {
  buildNorthManSystemInstruction,
  getNorthManAiConfig,
  getServerGeminiClient,
  planResearchQuery,
} from './northmanAiConfig.ts';
import {
  NORTHMAN_TOOL_DECLARATIONS,
  createResearchArtifacts,
  executeNorthManTool,
  type CollectedResearchArtifacts,
} from './northmanAiTools.ts';
import type { CallerIdentity, NorthManAiSqliteStore } from './northmanAiStore.ts';
import { northmanAiStore } from './northmanAiStore.ts';
import {
  AiProviderError,
  ProviderHealthTracker,
  getAiLimitsConfig,
  withTimeout,
  type AiPublicProviderStatus,
  type TextGenerationProviderAdapter,
} from './aiProviders/types.ts';
import { defaultGroqAdapter, GroqAdapter } from './aiProviders/groqAdapter.ts';
import { runNorthManDataAssist } from './northmanDataAssist.ts';
import {
  executeRegisteredTool,
  runRetrievalFirstPreFetch,
  toGeminiFunctionDeclarations,
  toGroqToolDefinitions,
} from './aiToolRegistry.ts';

export type AiStreamEvent =
  | { type: 'conversation'; conversationId: string; title: string; mode: AiResolvedMode }
  | { type: 'stage'; stage: AiProgressStage }
  | { type: 'delta'; text: string }
  | { type: 'message'; message: AiChatMessage }
  | { type: 'error'; error: string };

export interface OrchestrateOverrides {
  store?: NorthManAiSqliteStore;
  geminiClient?: ReturnType<typeof getServerGeminiClient>;
  groqAdapter?: TextGenerationProviderAdapter;
  skipCache?: boolean;
  providerOrder?: Array<'gemini' | 'groq'>;
}

interface OrchestrateRequest {
  caller: CallerIdentity;
  conversationId?: string | null;
  query: string;
  depthMode?: AiDepthMode;
  context?: AiPageContext | null;
  portfolioHoldings?: ResearchPortfolioHoldingInput[];
  onEvent: (event: AiStreamEvent) => void;
  overrides?: OrchestrateOverrides;
}

const providerHealthTracker = new ProviderHealthTracker();

export function resetProviderHealthForTests(): void {
  modelHealthMap.clear();
  providerHealthTracker.reset();
}

export function buildSafeCacheKey(
  query: string,
  depthMode: AiDepthMode,
  context?: AiPageContext | null
): string {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const ctxKey = context?.symbolOrId ? `${context.assetClass ?? ''}:${context.symbolOrId.toLowerCase()}` : 'none';
  return crypto
    .createHash('sha256')
    .update(`v1|${depthMode}|${ctxKey}|${normalized}`)
    .digest('hex');
}

function isCacheableQuery(params: {
  hasPortfolio: boolean;
  priorMessageCount: number;
  query: string;
}): boolean {
  if (params.hasPortfolio) return false;
  // Do not cache conversational follow-ups that depend on private thread history
  if (params.priorMessageCount > 0) return false;
  if (/\b(my portfolio|my holdings|my account|my watch|i own|i bought|i hold)\b/i.test(params.query)) {
    return false;
  }
  return true;
}

export function getNorthManAiPublicStatus(callerKey: string, overrides?: {
  store?: NorthManAiSqliteStore;
  geminiConfigured?: boolean;
  groqAdapter?: TextGenerationProviderAdapter;
}): AiPublicStatusResponse {
  const limits = getAiLimitsConfig();
  const store = overrides?.store ?? northmanAiStore;
  const geminiCfg = getNorthManAiConfig();
  const groq = overrides?.groqAdapter ?? defaultGroqAdapter;

  const geminiConfigured = overrides?.geminiConfigured ?? Boolean(getServerGeminiClient());
  const geminiCooldownSec = Math.ceil(providerHealthTracker.getCooldownMs('gemini') / 1000);
  const geminiAvailable = geminiConfigured && geminiCooldownSec === 0;

  const groqConfigured = groq.isConfigured();
  const groqCooldownSec = Math.ceil(providerHealthTracker.getCooldownMs('groq') / 1000);
  const groqAvailable = groqConfigured && groqCooldownSec === 0;

  const quota = store.getUsageQuotaStatus({
    callerKey,
    dailyLimit: limits.dailyLimit,
    minuteLimit: limits.minuteLimit,
  });

  const primaryId = limits.providerOrder[0] ?? 'gemini';
  let status: AiPublicProviderStatus;
  let activeProvider: 'gemini' | 'groq' | 'data_assist';
  let notice: string;

  if (quota.remainingToday === 0) {
    status = 'personal_limit_reached';
    activeProvider = 'data_assist';
    notice = 'Daily guest AI limit reached. Deterministic Data Assist and terminal workspaces remain available.';
  } else if (primaryId === 'gemini' && geminiAvailable) {
    status = 'ai_available';
    activeProvider = 'gemini';
    notice = 'NorthMan AI is ready.';
  } else if (primaryId === 'groq' && groqAvailable) {
    status = 'ai_available';
    activeProvider = 'groq';
    notice = 'NorthMan AI is ready.';
  } else if (geminiAvailable) {
    status = 'fallback_provider';
    activeProvider = 'gemini';
    notice = 'Operating on backup AI provider.';
  } else if (groqAvailable) {
    status = 'fallback_provider';
    activeProvider = 'groq';
    notice = 'Primary AI provider unavailable — operating on backup AI provider.';
  } else if (geminiConfigured || groqConfigured) {
    const geminiCat = providerHealthTracker.getLastCategory('gemini');
    const groqCat = providerHealthTracker.getLastCategory('groq');
    status =
      geminiCat === 'quota_exhausted' || groqCat === 'quota_exhausted'
        ? 'provider_quota_exhausted'
        : 'capacity_limited';
    activeProvider = 'data_assist';
    notice = 'Live AI providers are cooling down. Data Assist handles supported lookups in the meantime.';
  } else {
    status = 'data_assist';
    activeProvider = 'data_assist';
    notice = 'Generative AI providers are not configured in this environment. Running in deterministic Data Assist mode.';
  }

  return {
    status,
    activeProvider,
    providers: [
      {
        id: 'gemini',
        configured: geminiConfigured,
        available: geminiAvailable,
        modelLabel: geminiCfg.primaryModel,
        cooldownRemainingSec: geminiCooldownSec,
      },
      {
        id: 'groq',
        configured: groqConfigured,
        available: groqAvailable,
        modelLabel: groq.getModelLabel(),
        cooldownRemainingSec: groqCooldownSec,
      },
    ],
    dataAssistAvailable: true,
    limits: {
      dailyLimit: quota.dailyLimit,
      minuteLimit: quota.minuteLimit,
      maxPromptChars: limits.maxPromptChars,
      usedToday: quota.usedToday,
      remainingToday: quota.remainingToday,
      remainingThisMinute: quota.remainingThisMinute,
    },
    notice,
  };
}

export function getNorthManAiDiagnostics(overrides?: {
  geminiConfigured?: boolean;
  groqAdapter?: TextGenerationProviderAdapter;
}) {
  const limits = getAiLimitsConfig();
  const geminiCfg = getNorthManAiConfig();
  const groq = overrides?.groqAdapter ?? defaultGroqAdapter;
  const geminiConfigured = overrides?.geminiConfigured ?? Boolean(getServerGeminiClient());
  const groqConfigured = groq.isConfigured();
  const groqRateLimitHeaders =
    'getRateLimitHeaders' in groq && typeof (groq as { getRateLimitHeaders?: unknown }).getRateLimitHeaders === 'function'
      ? (groq as { getRateLimitHeaders: () => Record<string, string | null> }).getRateLimitHeaders()
      : null;

  return {
    providerOrder: limits.providerOrder,
    anyLiveProviderConfigured: geminiConfigured || groqConfigured,
    limits: {
      minuteLimit: limits.minuteLimit,
      dailyLimit: limits.dailyLimit,
      ipMinuteLimit: limits.ipMinuteLimit,
      ipDailyLimit: limits.ipDailyLimit,
      maxPromptChars: limits.maxPromptChars,
      maxOutputTokens: limits.maxOutputTokens,
      timeoutMs: limits.timeoutMs,
    },
    providers: {
      gemini: {
        configured: geminiConfigured,
        primaryModel: geminiCfg.primaryModel,
        liteModel: geminiCfg.liteModel,
        searchGroundingEnabled: geminiCfg.searchGroundingEnabled,
        health: providerHealthTracker.getDiagnostics('gemini'),
      },
      groq: {
        configured: groqConfigured,
        model: groq.getModelLabel(),
        health: providerHealthTracker.getDiagnostics('groq'),
        rateLimitHeaders: groqRateLimitHeaders,
      },
    },
    dataAssistAvailable: true,
    checkedAt: new Date().toISOString(),
  };
}

export function extractGeminiResponseText(response: GenerateContentResponse): string {
  const direct = typeof response.text === 'string' ? response.text.trim() : '';
  if (direct) return direct;
  const parts = response.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const chunks: string[] = [];
  for (const part of parts) {
    const p = part as { text?: unknown; thought?: unknown };
    if (p.thought === true) continue;
    if (typeof p.text === 'string' && p.text.trim()) {
      chunks.push(p.text.trim());
    }
  }
  return chunks.join('\n').trim();
}

export function stripTrailingSourceSections(markdown: string): string {
  // Part 9: Keep normal responses uncluttered by raw source reference blocks
  const sourceSectionRe = /\n#{1,3}\s*(?:[\d.]+\s*)?(?:Source References|Sources|Data Sources|References & Citations)\b[\s\S]*$/i;
  return markdown.replace(sourceSectionRe, '').trim();
}

function extractFollowUps(markdown: string): { cleanBody: string; followUpQuestions: string[] } {
  const markerRegex = /\n#{2,3}\s*Suggested Follow[- ]?Up Research[\s\S]*$/i;
  const match = markerRegex.exec(markdown);
  if (!match) {
    return { cleanBody: stripTrailingSourceSections(markdown.trim()), followUpQuestions: [] };
  }
  const section = match[0];
  const rawBody = markdown.slice(0, match.index).trim();
  const questions = section
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^[\s#\-*\d.)]+/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(
      (line) =>
        line.length >= 10 &&
        line.length <= 160 &&
        !/^(?:suggested\s+)?follow[- ]?up/i.test(line)
    )
    .slice(0, 3);
  return { cleanBody: stripTrailingSourceSections(rawBody), followUpQuestions: questions };
}

function inferConfidenceLevel(
  markdown: string,
  artifacts: CollectedResearchArtifacts,
  skipTools: boolean
): AiChatMessage['confidenceLevel'] | undefined {
  if (skipTools || artifacts.toolTraces.length === 0) return undefined;
  if (/\blow confidence\b/i.test(markdown)) return 'Low confidence';
  if (/\bmoderate confidence\b/i.test(markdown)) return 'Moderate confidence';
  if (/\bhigh confidence\b/i.test(markdown)) return 'High confidence';

  const unavailCount = artifacts.toolTraces.filter((t) => t.status !== 'ok').length;
  if (unavailCount >= Math.ceil(artifacts.toolTraces.length / 2)) return 'Low confidence';
  if (unavailCount > 0) return 'Moderate confidence';
  return 'High confidence';
}

export function computeDataUpdatedLabel(artifacts: CollectedResearchArtifacts): string | undefined {
  if (artifacts.toolTraces.length === 0 && artifacts.citations.length === 0) {
    return undefined;
  }

  const timestamps: number[] = [];
  let latestDateOnly: string | null = null;

  for (const tr of artifacts.toolTraces) {
    if (tr.status !== 'ok' || !tr.observationTimestamp) continue;
    const raw = tr.observationTimestamp.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      if (!latestDateOnly || raw > latestDateOnly) latestDateOnly = raw;
    } else {
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) timestamps.push(parsed);
    }
  }

  for (const cit of artifacts.citations) {
    if (cit.observationDate && /^\d{4}-\d{2}-\d{2}$/.test(cit.observationDate)) {
      if (!latestDateOnly || cit.observationDate > latestDateOnly) {
        latestDateOnly = cit.observationDate;
      }
    }
    if (cit.retrievedAt) {
      const parsed = Date.parse(cit.retrievedAt);
      if (Number.isFinite(parsed) && timestamps.length === 0) {
        timestamps.push(parsed);
      }
    }
  }

  if (timestamps.length > 0) {
    const latestMs = Math.max(...timestamps);
    return (
      new Date(latestMs).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }) + ' IST'
    );
  }

  if (latestDateOnly) {
    const parsed = Date.parse(`${latestDateOnly}T12:00:00Z`);
    if (Number.isFinite(parsed)) {
      return `${new Date(parsed).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })} (Latest close)`;
    }
  }

  return undefined;
}

function collectGroundingCitations(resp: GenerateContentResponse, artifacts: CollectedResearchArtifacts) {
  const gm = resp.candidates?.[0]?.groundingMetadata as
    | { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> }
    | undefined;
  const chunks = gm?.groundingChunks ?? [];
  const nowIso = new Date().toISOString();
  for (let i = 0; i < chunks.length && i < 6; i += 1) {
    const web = chunks[i]?.web;
    if (!web?.uri || !isSafeHttpUrl(web.uri)) continue;
    let host = 'Web Source';
    try {
      host = new URL(web.uri).hostname.replace(/^www\./, '');
    } catch {
      host = 'Web Source';
    }
    const citationUrl = web.uri;
    const title = sanitizeUntrustedText(web.title || host, 140);
    if (!artifacts.citations.some((c) => c.url === citationUrl)) {
      artifacts.citations.push({
        id: `cit-web-${i}-${host}`,
        title,
        sourceName: host,
        url: citationUrl,
        observationDate: nowIso.slice(0, 10),
        retrievedAt: nowIso,
        category: 'Web Search Grounding',
        dataStatus: 'LIVE',
      });
    }
  }
}

function buildConversationTitle(query: string, context?: AiPageContext | null): string {
  const clean = sanitizeUntrustedText(query, 90);
  if (clean.length >= 4) return clean;
  if (context?.symbolOrId) return `${context.symbolOrId} Research`;
  return 'Financial Research';
}

function buildPriorContents(messages: AiChatMessage[], activeInstruments: string[]): Content[] {
  const recent = messages.slice(-8);
  const contents: Content[] = [];

  if (activeInstruments.length > 0 && recent.length > 0) {
    contents.push({
      role: 'user',
      parts: [
        {
          text: `[Session Context Note: Earlier instruments discussed in this thread: ${activeInstruments.join(', ')}. Use this only to resolve pronouns like "it", "the stock", "this fund", or "this bond", and still fetch fresh verified data via tools.]`,
        },
      ],
    });
    contents.push({
      role: 'model',
      parts: [{ text: 'Understood. I will preserve instrument context and verify all metrics via NorthMan tools.' }],
    });
  }

  for (const msg of recent) {
    if (!msg.content?.trim()) continue;
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content.slice(0, 2600) }],
    });
  }
  return contents;
}

function isHybridUnsupportedError(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? '').toLowerCase();
  return (
    msg.includes('google_search') ||
    msg.includes('serversidetoolinvocations') ||
    msg.includes('multiple tools') ||
    msg.includes('tool_config') ||
    msg.includes('400')
  );
}

export type UpstreamErrorCategory =
  | 'hybrid_unsupported'
  | 'transient_demand'
  | 'rate_limit'
  | 'quota_exhausted'
  | 'fatal_auth'
  | 'unknown';

interface ModelHealthEntry {
  cooldownUntilMs: number;
  consecutiveFailures: number;
}

const modelHealthMap = new Map<string, ModelHealthEntry>();

export function resetModelHealthForTests(): void {
  modelHealthMap.clear();
}

export function getModelCooldownMs(modelId: string, nowMs = Date.now()): number {
  const entry = modelHealthMap.get(modelId);
  if (!entry) return 0;
  return Math.max(0, entry.cooldownUntilMs - nowMs);
}

export function recordModelSuccess(modelId: string): void {
  modelHealthMap.delete(modelId);
}

export function recordModelFailure(
  modelId: string,
  nowMs = Date.now(),
  retryAfterMs?: number
): number {
  const prev = modelHealthMap.get(modelId);
  const consecutiveFailures = (prev?.consecutiveFailures ?? 0) + 1;
  const baseMs = Math.min(45_000, 8_000 * Math.pow(2, Math.min(3, consecutiveFailures - 1)));
  const durationMs = retryAfterMs && retryAfterMs > 0
    ? Math.max(retryAfterMs, Math.min(30_000, baseMs))
    : baseMs;
  modelHealthMap.set(modelId, {
    cooldownUntilMs: nowMs + durationMs,
    consecutiveFailures,
  });
  return durationMs;
}

export function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as {
    retryAfterMs?: number;
    headers?: Record<string, string | undefined>;
    message?: string;
  };
  if (typeof anyErr.retryAfterMs === 'number' && Number.isFinite(anyErr.retryAfterMs)) {
    return Math.min(4500, Math.max(500, Math.round(anyErr.retryAfterMs)));
  }
  const headerVal = anyErr.headers?.['retry-after'] ?? anyErr.headers?.['Retry-After'];
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(4500, Math.max(500, Math.round(secs * 1000)));
    }
  }
  const msg = String(anyErr.message ?? '');
  const secMatch = /\bretry(?:\s+after|\s+in)?\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)\b/i.exec(msg);
  if (secMatch) {
    const secs = Number(secMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(4500, Math.max(500, Math.round(secs * 1000)));
    }
  }
  return undefined;
}

export function classifyUpstreamError(err: unknown): UpstreamErrorCategory {
  if (!err) return 'unknown';
  const anyErr = err as {
    status?: number;
    code?: number | string;
    error?: { code?: number | string; status?: string; message?: string };
    message?: string;
  };
  const statusNum = Number(anyErr.status ?? anyErr.error?.code ?? anyErr.code);
  const rawMsg = `${anyErr.message ?? ''} ${anyErr.error?.message ?? ''} ${anyErr.error?.status ?? ''}`.toLowerCase();

  if (isHybridUnsupportedError(err) && statusNum === 400) {
    return 'hybrid_unsupported';
  }
  if (
    statusNum === 401 ||
    statusNum === 403 ||
    rawMsg.includes('permission_denied') ||
    rawMsg.includes('api_key_invalid') ||
    rawMsg.includes('invalid api key')
  ) {
    return 'fatal_auth';
  }
  if (
    statusNum === 503 ||
    statusNum === 502 ||
    statusNum === 504 ||
    rawMsg.includes('503') ||
    rawMsg.includes('502') ||
    rawMsg.includes('504') ||
    rawMsg.includes('unavailable') ||
    rawMsg.includes('high demand') ||
    rawMsg.includes('overloaded') ||
    rawMsg.includes('timeout') ||
    rawMsg.includes('etimedout') ||
    rawMsg.includes('econnreset') ||
    rawMsg.includes('socket hang up') ||
    rawMsg.includes('fetch failed')
  ) {
    return 'transient_demand';
  }
  if (statusNum === 429 || rawMsg.includes('429') || rawMsg.includes('rate limit') || rawMsg.includes('too many requests')) {
    return 'rate_limit';
  }
  if (rawMsg.includes('resource_exhausted') || rawMsg.includes('quota')) {
    return 'quota_exhausted';
  }
  if (isHybridUnsupportedError(err)) {
    return 'hybrid_unsupported';
  }
  return 'unknown';
}

export function isRetryableCategory(category: UpstreamErrorCategory): boolean {
  return (
    category === 'transient_demand' ||
    category === 'rate_limit' ||
    category === 'quota_exhausted'
  );
}

export function sanitizeUserFacingAiError(category: UpstreamErrorCategory): string {
  if (category === 'fatal_auth') {
    return 'NorthMan AI is temporarily unavailable in this environment. Your message is safe — please try again shortly.';
  }
  if (isRetryableCategory(category)) {
    return 'NorthMan AI is temporarily unavailable due to high demand. Your message is safe. Please try again.';
  }
  return 'NorthMan AI could not complete your request right now. Your message is safe. Please try again.';
}

function computeBackoffDelayMs(attemptIndex: number, retryAfterMs?: number): number {
  if (retryAfterMs && retryAfterMs > 0) {
    return Math.min(4500, Math.max(700, retryAfterMs));
  }
  const base = Math.min(3600, 900 * Math.pow(2, attemptIndex));
  const jitter = Math.floor(Math.random() * 350);
  return base + jitter;
}

export interface RunNorthManAiTurnResult {
  liveProviderSucceeded: boolean;
  cached: boolean;
  usedDataAssist: boolean;
  providerId: 'gemini' | 'groq' | 'data_assist' | 'none';
}

export async function runNorthManAiTurn(req: OrchestrateRequest): Promise<RunNorthManAiTurnResult> {
  const nowIso = new Date().toISOString();
  const limits = getAiLimitsConfig();
  const store = req.overrides?.store ?? northmanAiStore;
  const queryClean = sanitizeUntrustedText(req.query, limits.maxPromptChars);
  if (!queryClean) {
    req.onEvent({ type: 'error', error: 'Please enter a financial research question.' });
    return { liveProviderSucceeded: false, cached: false, usedDataAssist: false, providerId: 'none' };
  }

  const ai = req.overrides?.geminiClient !== undefined ? req.overrides.geminiClient : getServerGeminiClient();
  const groq = req.overrides?.groqAdapter ?? defaultGroqAdapter;
  const modelCfg = getNorthManAiConfig();
  const providerOrder = req.overrides?.providerOrder ?? limits.providerOrder;

  const existingConv = req.conversationId
    ? store.getConversation(req.caller, req.conversationId)
    : null;

  const conv = existingConv
    ? existingConv
    : store.createOrGetConversation(req.caller, {
        title: buildConversationTitle(queryClean, req.context),
        activeInstruments: req.context?.symbolOrId ? [req.context.symbolOrId] : [],
      });

  const priorMessageCount = conv.messages.length;
  const hasPortfolio = Array.isArray(req.portfolioHoldings) && req.portfolioHoldings.length > 0;
  const plan = planResearchQuery(
    queryClean,
    req.depthMode ?? 'auto',
    Boolean(req.context?.symbolOrId || conv.activeInstruments.length > 0),
    hasPortfolio
  );

  req.onEvent({
    type: 'conversation',
    conversationId: conv.id,
    title: conv.title,
    mode: plan.resolvedMode,
  });

  const stageHistory: AiProgressStage[] = [];
  const emitStage = (id: string, label: string, detail?: string, status: AiProgressStage['status'] = 'completed') => {
    if (plan.skipTools && id !== 'reconnecting' && id !== 'data_assist') return;
    const existing = stageHistory.find((s) => s.id === id);
    const stage: AiProgressStage = {
      id,
      label,
      detail,
      status,
      timestamp: new Date().toISOString(),
    };
    if (existing) {
      Object.assign(existing, stage);
    } else {
      stageHistory.push(stage);
    }
    req.onEvent({ type: 'stage', stage });
  };

  // Persist user message immediately so the user's question is always safe
  const userMessage: AiChatMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 12)}`,
    role: 'user',
    content: queryClean,
    createdAt: nowIso,
  };
  store.appendMessage(req.caller, conv.id, userMessage, {
    newTitle: conv.messageCount === 0 ? buildConversationTitle(queryClean, req.context) : undefined,
  });

  const cacheAllowed =
    !req.overrides?.skipCache &&
    isCacheableQuery({ hasPortfolio, priorMessageCount, query: queryClean });
  const cacheKey = buildSafeCacheKey(queryClean, req.depthMode ?? 'auto', req.context);

  if (cacheAllowed) {
    const cached = store.getCachedResponse(cacheKey);
    if (cached) {
      const cachedMsg: AiChatMessage = {
        id: `msg-${crypto.randomUUID().slice(0, 12)}`,
        role: 'assistant',
        content: cached.content,
        mode: plan.resolvedMode,
        researchIntent: cached.researchIntent ?? plan.intentLabel,
        dataUpdatedLabel: cached.dataUpdatedLabel,
        followUpQuestions: cached.followUpQuestions,
        modelUsed: cached.modelUsed,
        providerId: (cached.providerId as AiChatMessage['providerId']) ?? 'gemini',
        providerStatus: cached.isDataAssist ? 'data_assist' : 'ai_available',
        isDataAssist: cached.isDataAssist,
        cached: true,
        createdAt: new Date().toISOString(),
      };
      req.onEvent({ type: 'delta', text: cached.content });
      store.appendMessage(req.caller, conv.id, cachedMsg);
      req.onEvent({ type: 'message', message: cachedMsg });
      return {
        liveProviderSucceeded: false,
        cached: true,
        usedDataAssist: Boolean(cached.isDataAssist),
        providerId: (cached.providerId as RunNorthManAiTurnResult['providerId']) ?? 'gemini',
      };
    }
  }

  const artifacts = createResearchArtifacts((stageId, label, detail) => {
    emitStage(stageId, label, detail, 'running');
  });

  // Deterministic Retrieval-First Engine: always fetch real market/IPO/news facts
  // before asking Gemini or Groq to explain them.
  const retrieval = await runRetrievalFirstPreFetch({
    query: queryClean,
    context: req.context,
    artifacts,
    skipTools: plan.skipTools,
  });

  const systemInstruction = buildNorthManSystemInstruction({
    resolvedMode: plan.resolvedMode,
    plan,
    context: req.context,
    hasPortfolio,
    nowIso,
  });

  const emitAndPersistAssistant = (params: {
    content: string;
    followUpQuestions: string[];
    modelUsed: string;
    providerId: 'gemini' | 'groq' | 'data_assist';
    providerStatus: AiPublicProviderStatus;
    isDataAssist: boolean;
    dataUpdatedLabel?: string;
    researchIntent?: string;
    skipCacheStore?: boolean;
  }) => {
    for (const s of stageHistory) {
      if (s.status === 'running') s.status = 'completed';
    }
    const chunkSize = 180;
    for (let i = 0; i < params.content.length; i += chunkSize) {
      req.onEvent({ type: 'delta', text: params.content.slice(i, i + chunkSize) });
    }

    const assistantMessage: AiChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 12)}`,
      role: 'assistant',
      content: params.content,
      mode: plan.resolvedMode,
      researchIntent: params.researchIntent ?? plan.intentLabel,
      confidenceLevel: params.isDataAssist
        ? undefined
        : inferConfidenceLevel(params.content, artifacts, plan.skipTools),
      dataUpdatedLabel: params.dataUpdatedLabel ?? computeDataUpdatedLabel(artifacts),
      specialists: Array.from(artifacts.specialistsUsed),
      stages: stageHistory,
      toolTraces: artifacts.toolTraces,
      charts: artifacts.charts,
      citations: artifacts.citations,
      followUpQuestions: params.followUpQuestions,
      modelUsed: params.modelUsed,
      providerId: params.providerId,
      providerStatus: params.providerStatus,
      isDataAssist: params.isDataAssist,
      createdAt: new Date().toISOString(),
    };

    store.appendMessage(req.caller, conv.id, assistantMessage, {
      activeInstruments: Array.from(artifacts.resolvedInstruments),
    });

    if (cacheAllowed && !params.skipCacheStore && !params.isDataAssist) {
      const ttlMs =
        plan.intent === 'CONCEPTUAL'
          ? limits.conceptualCacheTtlMs
          : limits.marketCacheTtlMs;
      store.setCachedResponse({
        cacheKey,
        normalizedQuery: queryClean,
        providerId: params.providerId,
        modelUsed: params.modelUsed,
        content: params.content,
        researchIntent: assistantMessage.researchIntent,
        followUpQuestions: params.followUpQuestions,
        dataUpdatedLabel: assistantMessage.dataUpdatedLabel,
        isDataAssist: false,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + ttlMs,
      });
    }

    req.onEvent({ type: 'message', message: assistantMessage });
  };

  let lastFailureReason = 'no generative AI provider is configured in this environment';
  let sawQuotaExhausted = false;
  let usedFallback = false;

  const tryGeminiProvider = async (): Promise<boolean> => {
    if (!ai) {
      lastFailureReason = 'primary AI provider is not configured';
      return false;
    }
    if (providerHealthTracker.getCooldownMs('gemini') > 0) {
      lastFailureReason = 'primary AI provider is temporarily cooling down';
      return false;
    }

    if (!plan.skipTools) {
      emitStage('understanding_question', 'Understanding research question', plan.intentLabel, 'completed');
    }

    const priorContents = buildPriorContents(conv.messages, conv.activeInstruments);
    const portfolioHint = hasPortfolio
      ? `\n\n[USER ATTACHED RESEARCH PORTFOLIO HOLDINGS JSON — analyze with analyze_research_portfolio]:\n${JSON.stringify(req.portfolioHoldings)}`
      : '';
    const planHint = !plan.skipTools
      ? `\n\n[RESEARCH PLAN — ${plan.intentLabel}: ${plan.planSteps.join('; ')}]`
      : '';

    const preFetchBlock = retrieval.preFetchedContextMarkdown
      ? `\n\n${retrieval.preFetchedContextMarkdown}`
      : '';

    const contents: Content[] = [
      ...priorContents,
      {
        role: 'user',
        parts: [{ text: `${queryClean}${portfolioHint}${planHint}${preFetchBlock}` }],
      },
    ];

    const preferredPrimary = plan.useLiteModel ? modelCfg.liteModel : modelCfg.primaryModel;
    let selectedModel =
      getModelCooldownMs(preferredPrimary) > 0 &&
      preferredPrimary !== modelCfg.liteModel &&
      getModelCooldownMs(modelCfg.liteModel) === 0
        ? modelCfg.liteModel
        : preferredPrimary;
    let enableHybridSearch = !plan.skipTools && modelCfg.searchGroundingEnabled && plan.needsWebSearchHint;
    let finalRawText = '';
    let totalToolCalls = 0;

    const callModelWithContents = async (
      modelId: string,
      contentsPayload: Content[],
      useHybrid: boolean,
      includeTools: boolean
    ): Promise<GenerateContentResponse> => {
      const config: Record<string, unknown> = {
        systemInstruction,
        maxOutputTokens: Math.min(4096, Math.max(1024, limits.maxOutputTokens * (plan.resolvedMode === 'DEEP' ? 2 : 1))),
      };

      if (modelId === modelCfg.liteModel) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      } else {
        config.thinkingConfig = {
          thinkingLevel:
            plan.thinkingLevel === ThinkingLevel.MINIMAL ? ThinkingLevel.LOW : plan.thinkingLevel,
        };
      }

      if (includeTools && !plan.skipTools) {
        const tools: Array<Record<string, unknown>> = [{ functionDeclarations: toGeminiFunctionDeclarations() }];
        if (useHybrid) {
          tools.push({ googleSearch: {} });
          config.toolConfig = { includeServerSideToolInvocations: true };
        }
        config.tools = tools;
      }

      return withTimeout(
        ai.models.generateContent({
          model: modelId,
          contents: contentsPayload,
          config: config as Parameters<typeof ai.models.generateContent>[0]['config'],
        }),
        limits.timeoutMs,
        'gemini'
      );
    };

    const invokeResilient = async (
      contentsPayload: Content[],
      includeTools: boolean
    ): Promise<GenerateContentResponse> => {
      const candidateModels =
        selectedModel === modelCfg.liteModel
          ? [modelCfg.liteModel, modelCfg.primaryModel]
          : [modelCfg.primaryModel, modelCfg.liteModel];

      let lastErr: unknown;
      let reconnectingShown = false;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const modelToTry =
          attempt === 0
            ? selectedModel
            : candidateModels.find((m) => getModelCooldownMs(m) === 0) ??
              candidateModels[attempt % candidateModels.length];

        try {
          const res = await callModelWithContents(
            modelToTry,
            contentsPayload,
            includeTools ? enableHybridSearch : false,
            includeTools
          );
          recordModelSuccess(modelToTry);
          selectedModel = modelToTry;
          if (reconnectingShown) {
            emitStage('reconnecting', 'Analyst connection restored', undefined, 'completed');
          }
          return res;
        } catch (err) {
          lastErr = err;
          if (err instanceof AiProviderError && err.category === 'timeout') {
            throw err;
          }
          const category = classifyUpstreamError(err);

          if (category === 'hybrid_unsupported' && includeTools && enableHybridSearch) {
            enableHybridSearch = false;
            try {
              const retryNoHybrid = await callModelWithContents(
                modelToTry,
                contentsPayload,
                false,
                includeTools
              );
              recordModelSuccess(modelToTry);
              selectedModel = modelToTry;
              return retryNoHybrid;
            } catch (innerErr) {
              lastErr = innerErr;
            }
          }

          const effectiveCategory = classifyUpstreamError(lastErr);
          if (!isRetryableCategory(effectiveCategory)) {
            throw lastErr;
          }

          const retryAfterMs = extractRetryAfterMs(lastErr);
          recordModelFailure(modelToTry, Date.now(), retryAfterMs);

          if (!reconnectingShown) {
            reconnectingShown = true;
            emitStage('reconnecting', 'High demand detected — switching analyst', 'Your question is preserved', 'running');
          }

          const alternate = candidateModels.find((m) => m !== modelToTry && getModelCooldownMs(m) === 0);
          if (alternate && attempt < 1) {
            selectedModel = alternate;
            await new Promise((r) => setTimeout(r, 250));
          } else if (attempt < 1) {
            const waitMs = Math.min(1800, computeBackoffDelayMs(attempt, retryAfterMs));
            await new Promise((r) => setTimeout(r, waitMs));
          }
        }
      }

      throw lastErr;
    };

    try {
      const maxRounds = plan.skipTools ? 1 : modelCfg.maxToolRounds;
      for (let round = 0; round < maxRounds; round += 1) {
        const response = await invokeResilient(contents, !plan.skipTools);
        collectGroundingCitations(response, artifacts);

        const candidateContent = response.candidates?.[0]?.content;
        const functionCalls = response.functionCalls ?? [];

        if (functionCalls.length === 0 || totalToolCalls >= modelCfg.maxToolCallsPerTurn || plan.skipTools) {
          finalRawText = extractGeminiResponseText(response);
          break;
        }

        if (candidateContent) {
          contents.push(candidateContent);
        }

        const callsThisRound = functionCalls.slice(0, modelCfg.maxToolCallsPerTurn - totalToolCalls);
        totalToolCalls += callsThisRound.length;

        const responseParts: Part[] = await Promise.all(
          callsThisRound.map(async (fnCall) => {
            const toolName = fnCall.name ?? 'unknown';
            const callId = fnCall.id ?? `call-${crypto.randomUUID().slice(0, 8)}`;
            const args = (fnCall.args ?? {}) as Record<string, unknown>;
            const toolResult = await executeRegisteredTool(toolName, callId, args, artifacts);
            return {
              functionResponse: {
                id: fnCall.id,
                name: toolName,
                response: toolResult,
              },
            } as Part;
          })
        );

        for (const s of stageHistory) {
          if (s.status === 'running') s.status = 'completed';
        }

        contents.push({
          role: 'user',
          parts: responseParts,
        });
      }

      if (!finalRawText && totalToolCalls > 0) {
        const finalResp = await invokeResilient(
          [
            ...contents,
            {
              role: 'user',
              parts: [{ text: 'Synthesize your answer-first research response now based strictly on the retrieved tool outputs above.' }],
            },
          ],
          false
        );
        finalRawText = extractGeminiResponseText(finalResp);
      }

      if (!finalRawText) {
        providerHealthTracker.recordFailure('gemini', 'malformed_response');
        lastFailureReason = 'primary AI provider returned an empty response';
        return false;
      }

      providerHealthTracker.recordSuccess('gemini');
      if (!plan.skipTools && artifacts.toolTraces.length > 0) {
        emitStage('synthesizing_response', 'Synthesizing findings', undefined, 'completed');
      }

      const { cleanBody, followUpQuestions } = extractFollowUps(finalRawText);
      emitAndPersistAssistant({
        content: cleanBody,
        followUpQuestions,
        modelUsed: selectedModel,
        providerId: 'gemini',
        providerStatus: usedFallback ? 'fallback_provider' : 'ai_available',
        isDataAssist: false,
      });
      return true;
    } catch (err) {
      const cat =
        err instanceof AiProviderError
          ? err.category
          : classifyUpstreamError(err);
      if (cat === 'quota_exhausted' || cat === 'rate_limit') sawQuotaExhausted = true;
      providerHealthTracker.recordFailure(
        'gemini',
        cat === 'hybrid_unsupported' ? 'invalid_request' : cat,
        Date.now(),
        extractRetryAfterMs(err)
      );
      lastFailureReason =
        cat === 'fatal_auth'
          ? 'primary AI credentials were rejected'
          : cat === 'timeout'
            ? 'primary AI provider timed out'
            : cat === 'quota_exhausted' || cat === 'rate_limit'
              ? 'primary AI provider hit its free-tier limit'
              : 'primary AI provider experienced high demand';
      return false;
    }
  };

  const tryGroqProvider = async (): Promise<boolean> => {
    if (!groq.isConfigured()) {
      return false;
    }
    if (providerHealthTracker.getCooldownMs('groq') > 0) {
      lastFailureReason = 'backup AI provider is temporarily cooling down';
      return false;
    }

    try {
      const preFetchBlock = retrieval.preFetchedContextMarkdown
        ? `\n\n${retrieval.preFetchedContextMarkdown}`
        : '';

      const baseMessages: Array<Record<string, unknown>> = conv.messages
        .slice(-6)
        .filter((m) => m.content?.trim())
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content.slice(0, 1800),
        }));
      baseMessages.push({
        role: 'user',
        content: `${queryClean}${preFetchBlock}`,
      });

      const groqToolEnabled =
        !plan.skipTools &&
        groq instanceof GroqAdapter &&
        typeof groq.generateWithTools === 'function';

      let finalText = '';
      let modelUsed = groq.getModelLabel();

      if (groqToolEnabled) {
        const groqTools = toGroqToolDefinitions();
        const convMsgs = [...baseMessages];
        let totalGroqCalls = 0;

        for (let round = 0; round < 3; round += 1) {
          const turnRes = await groq.generateWithTools({
            systemInstruction: `${systemInstruction}\n\nYou have access to NorthMan's verified backend data tools. If verified backend data is already supplied in the user prompt, explain ONLY those exact values, timestamps, units, delay labels, and PDF page refs. Otherwise call the appropriate tool before answering. Never invent prices, ratios, NAVs, news, or IPO numbers.`,
            messages: convMsgs,
            tools: round === 0 && retrieval.toolsExecutedCount === 0 ? groqTools : [],
            maxOutputTokens: limits.maxOutputTokens,
            timeoutMs: limits.timeoutMs,
          });
          modelUsed = turnRes.modelUsed;

          if (turnRes.toolCalls.length === 0 || totalGroqCalls >= 6) {
            finalText = turnRes.text;
            break;
          }

          convMsgs.push(turnRes.rawAssistantMessage);
          const calls = turnRes.toolCalls.slice(0, 6 - totalGroqCalls);
          totalGroqCalls += calls.length;

          for (const tc of calls) {
            const toolResult = await executeRegisteredTool(tc.name, tc.id, tc.args, artifacts);
            convMsgs.push({
              role: 'tool',
              tool_call_id: tc.id,
              content: JSON.stringify(toolResult).slice(0, 12_000),
            });
          }
        }
      } else {
        const textOnlyMessages = baseMessages.map((m) => ({
          role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
          content: String(m.content ?? ''),
        }));
        const result = await groq.generateText({
          systemInstruction: retrieval.toolsExecutedCount > 0
            ? `${systemInstruction}\n\nExplain ONLY the verified backend data supplied in the user prompt. Preserve every figure, unit, timestamp, delay label, and PDF page reference verbatim. Never invent missing figures.`
            : `${systemInstruction}\n\nNever invent current prices, live NAVs, or recent breaking news. For missing live numbers, state clearly that they are UNAVAILABLE and direct users to the corresponding NorthMan workspace.`,
          messages: textOnlyMessages,
          maxOutputTokens: limits.maxOutputTokens,
          timeoutMs: limits.timeoutMs,
        });
        finalText = result.text;
        modelUsed = result.modelUsed;
      }

      if (!finalText) {
        providerHealthTracker.recordFailure('groq', 'malformed_response');
        lastFailureReason = 'backup AI provider returned an empty response';
        return false;
      }

      providerHealthTracker.recordSuccess('groq');
      const { cleanBody, followUpQuestions } = extractFollowUps(finalText);
      emitAndPersistAssistant({
        content: cleanBody,
        followUpQuestions,
        modelUsed,
        providerId: 'groq',
        providerStatus: usedFallback ? 'fallback_provider' : 'ai_available',
        isDataAssist: false,
      });
      return true;
    } catch (err) {
      const cat = err instanceof AiProviderError ? err.category : 'unknown';
      if (cat === 'quota_exhausted' || cat === 'rate_limit') sawQuotaExhausted = true;
      providerHealthTracker.recordFailure(
        'groq',
        cat,
        Date.now(),
        err instanceof AiProviderError ? err.retryAfterMs : undefined
      );
      lastFailureReason =
        cat === 'fatal_auth'
          ? 'backup AI credentials were rejected'
          : cat === 'timeout'
            ? 'backup AI provider timed out'
            : cat === 'quota_exhausted' || cat === 'rate_limit'
              ? 'backup AI provider hit its free-tier limit'
              : 'backup AI provider was unavailable';
      return false;
    }
  };

  // Return immediate factual clarification when security name is genuinely ambiguous (e.g. "HDFC")
  if (retrieval.ambiguityClarification) {
    emitAndPersistAssistant({
      content: retrieval.ambiguityClarification.markdown,
      followUpQuestions: retrieval.ambiguityClarification.candidates.slice(0, 3).map((c) => `What is the current price of ${c.identifier}?`),
      modelUsed: 'security-resolver-v1',
      providerId: 'data_assist',
      providerStatus: 'data_assist',
      isDataAssist: true,
      researchIntent: 'Clarification Required',
      skipCacheStore: true,
    });
    return {
      liveProviderSucceeded: false,
      cached: false,
      usedDataAssist: true,
      providerId: 'data_assist',
    };
  }

  // Route through configured providers in order (default: Gemini -> Groq)
  for (let idx = 0; idx < providerOrder.length; idx += 1) {
    const providerId = providerOrder[idx];
    if (idx > 0) {
      usedFallback = true;
      emitStage('reconnecting', 'Switching to backup AI provider', 'Your question is preserved', 'running');
    }
    const succeeded = providerId === 'gemini' ? await tryGeminiProvider() : await tryGroqProvider();
    if (succeeded) {
      return {
        liveProviderSucceeded: true,
        cached: false,
        usedDataAssist: false,
        providerId,
      };
    }
  }

  // If retrieval-first fetched real verified quotes/IPO data, return it deterministically
  // clearly labelled as a non-AI Data Service Response!
  if (retrieval.deterministicDataResponse) {
    emitStage('data_assist', 'Returning verified data-service snapshot', 'AI providers unavailable', 'completed');
    emitAndPersistAssistant({
      content: retrieval.deterministicDataResponse,
      followUpQuestions: [],
      modelUsed: 'data-service-direct-v1',
      providerId: 'data_assist',
      providerStatus: sawQuotaExhausted ? 'provider_quota_exhausted' : 'data_assist',
      isDataAssist: true,
      researchIntent: plan.intentLabel,
      skipCacheStore: true,
    });
    return {
      liveProviderSucceeded: false,
      cached: false,
      usedDataAssist: true,
      providerId: 'data_assist',
    };
  }

  // Deterministic Data Assist fallback — zero external AI API cost
  emitStage('data_assist', 'Using deterministic Data Assist', 'No live AI provider available', 'running');
  const assist = await runNorthManDataAssist({
    query: queryClean,
    context: req.context,
    artifacts,
    reasonLabel: lastFailureReason,
  });

  emitAndPersistAssistant({
    content: assist.markdown,
    followUpQuestions: assist.followUpQuestions,
    modelUsed: 'data-assist-v1',
    providerId: 'data_assist',
    providerStatus: assist.handled
      ? 'data_assist'
      : sawQuotaExhausted
        ? 'provider_quota_exhausted'
        : 'all_providers_unavailable',
    isDataAssist: true,
    dataUpdatedLabel: assist.dataUpdatedLabel,
    researchIntent: assist.intentLabel,
    skipCacheStore: true,
  });
  return {
    liveProviderSucceeded: false,
    cached: false,
    usedDataAssist: true,
    providerId: 'data_assist',
  };
}
