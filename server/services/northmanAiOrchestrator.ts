import crypto from 'crypto';
import { ThinkingLevel, type Content, type GenerateContentResponse, type Part } from '@google/genai';
import type {
  AiChatMessage,
  AiDepthMode,
  AiPageContext,
  AiProgressStage,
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
import type { CallerIdentity } from './northmanAiStore.ts';
import { northmanAiStore } from './northmanAiStore.ts';

export type AiStreamEvent =
  | { type: 'conversation'; conversationId: string; title: string; mode: AiResolvedMode }
  | { type: 'stage'; stage: AiProgressStage }
  | { type: 'delta'; text: string }
  | { type: 'message'; message: AiChatMessage }
  | { type: 'error'; error: string };

interface OrchestrateRequest {
  caller: CallerIdentity;
  conversationId?: string | null;
  query: string;
  depthMode?: AiDepthMode;
  context?: AiPageContext | null;
  portfolioHoldings?: ResearchPortfolioHoldingInput[];
  onEvent: (event: AiStreamEvent) => void;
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

export async function runNorthManAiTurn(req: OrchestrateRequest): Promise<void> {
  const nowIso = new Date().toISOString();
  const queryClean = sanitizeUntrustedText(req.query, 2400);
  if (!queryClean) {
    req.onEvent({ type: 'error', error: 'Please enter a financial research question.' });
    return;
  }

  const ai = getServerGeminiClient();
  const modelCfg = getNorthManAiConfig();

  const existingConv = req.conversationId
    ? northmanAiStore.getConversation(req.caller, req.conversationId)
    : null;

  const conv = existingConv
    ? existingConv
    : northmanAiStore.createOrGetConversation(req.caller, {
        title: buildConversationTitle(queryClean, req.context),
        activeInstruments: req.context?.symbolOrId ? [req.context.symbolOrId] : [],
      });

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
    if (plan.skipTools && id !== 'reconnecting') return;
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

  // Persist user message immediately
  const userMessage: AiChatMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 12)}`,
    role: 'user',
    content: queryClean,
    createdAt: nowIso,
  };
  northmanAiStore.appendMessage(req.caller, conv.id, userMessage, {
    newTitle: conv.messageCount === 0 ? buildConversationTitle(queryClean, req.context) : undefined,
  });

  if (!ai) {
    req.onEvent({
      type: 'error',
      error: 'NorthMan AI is temporarily unavailable in this environment. Your message is safe — please try again shortly.',
    });
    return;
  }

  if (!plan.skipTools) {
    emitStage(
      'understanding_question',
      'Understanding research question',
      plan.intentLabel,
      'completed'
    );
  }

  const artifacts = createResearchArtifacts((stageId, label, detail) => {
    emitStage(stageId, label, detail, 'running');
  });

  const systemInstruction = buildNorthManSystemInstruction({
    resolvedMode: plan.resolvedMode,
    plan,
    context: req.context,
    hasPortfolio,
    nowIso,
  });

  const priorContents = buildPriorContents(conv.messages, conv.activeInstruments);
  const portfolioHint = hasPortfolio
    ? `\n\n[USER ATTACHED RESEARCH PORTFOLIO HOLDINGS JSON — analyze with analyze_research_portfolio]:\n${JSON.stringify(req.portfolioHoldings)}`
    : '';
  const planHint = !plan.skipTools
    ? `\n\n[RESEARCH PLAN — ${plan.intentLabel}: ${plan.planSteps.join('; ')}]`
    : '';

  const contents: Content[] = [
    ...priorContents,
    {
      role: 'user',
      parts: [{ text: `${queryClean}${portfolioHint}${planHint}` }],
    },
  ];

  // Respect existing circuit breaker cooldowns while strictly adhering to free-tier models
  const preferredPrimary = plan.useLiteModel ? modelCfg.liteModel : modelCfg.primaryModel;
  let selectedModel =
    getModelCooldownMs(preferredPrimary) > 0 && preferredPrimary !== modelCfg.liteModel && getModelCooldownMs(modelCfg.liteModel) === 0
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
    };

    if (modelId === modelCfg.liteModel) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
    } else {
      config.thinkingConfig = {
        thinkingLevel:
          plan.thinkingLevel === ThinkingLevel.MINIMAL
            ? ThinkingLevel.LOW
            : plan.thinkingLevel,
      };
    }

    if (includeTools && !plan.skipTools) {
      const tools: Array<Record<string, unknown>> = [{ functionDeclarations: NORTHMAN_TOOL_DECLARATIONS }];
      if (useHybrid) {
        tools.push({ googleSearch: {} });
        config.toolConfig = { includeServerSideToolInvocations: true };
      }
      config.tools = tools;
    }

    return ai.models.generateContent({
      model: modelId,
      contents: contentsPayload,
      config: config as Parameters<typeof ai.models.generateContent>[0]['config'],
    });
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

    for (let attempt = 0; attempt < 3; attempt += 1) {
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
          emitStage(
            'reconnecting',
            'High demand detected — reconnecting analyst',
            'Your question is preserved',
            'running'
          );
        }

        // Switch immediately to healthy fallback free model on next loop if needed
        const alternate = candidateModels.find((m) => m !== modelToTry && getModelCooldownMs(m) === 0);
        if (alternate) {
          selectedModel = alternate;
          await new Promise((r) => setTimeout(r, 450));
        } else if (attempt < 2) {
          const waitMs = computeBackoffDelayMs(attempt, retryAfterMs);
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
        finalRawText = response.text?.trim() || '';
        break;
      }

      if (candidateContent) {
        contents.push(candidateContent);
      }

      // Execute requested backend tools in parallel
      const callsThisRound = functionCalls.slice(0, modelCfg.maxToolCallsPerTurn - totalToolCalls);
      totalToolCalls += callsThisRound.length;

      const responseParts: Part[] = await Promise.all(
        callsThisRound.map(async (fnCall) => {
          const toolName = fnCall.name ?? 'unknown';
          const callId = fnCall.id ?? `call-${crypto.randomUUID().slice(0, 8)}`;
          const args = (fnCall.args ?? {}) as Record<string, unknown>;
          const toolResult = await executeNorthManTool(toolName, callId, args, artifacts);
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
      const synthesisContents: Content[] = [
        ...contents,
        {
          role: 'user',
          parts: [
            {
              text: 'Synthesize your answer-first research response now based strictly on the retrieved tool outputs above.',
            },
          ],
        },
      ];
      const finalResp = await invokeResilient(synthesisContents, false);
      finalRawText = finalResp.text?.trim() || '';
    }
  } catch (err) {
    const category = classifyUpstreamError(err);
    const errMsg = sanitizeUserFacingAiError(category);
    emitStage('synthesizing_response', 'Analyst temporarily unavailable', undefined, 'failed');
    req.onEvent({ type: 'error', error: errMsg });
    return;
  }

  for (const s of stageHistory) {
    if (s.status === 'running') s.status = 'completed';
  }
  if (!plan.skipTools && artifacts.toolTraces.length > 0) {
    emitStage('synthesizing_response', 'Synthesizing findings', undefined, 'completed');
  }

  const { cleanBody, followUpQuestions } = extractFollowUps(
    finalRawText || 'No sufficient verified evidence was returned to answer this query.'
  );

  const chunkSize = 180;
  for (let i = 0; i < cleanBody.length; i += chunkSize) {
    req.onEvent({ type: 'delta', text: cleanBody.slice(i, i + chunkSize) });
  }

  const assistantMessage: AiChatMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 12)}`,
    role: 'assistant',
    content: cleanBody,
    mode: plan.resolvedMode,
    researchIntent: plan.intentLabel,
    confidenceLevel: inferConfidenceLevel(cleanBody, artifacts, plan.skipTools),
    dataUpdatedLabel: computeDataUpdatedLabel(artifacts),
    specialists: Array.from(artifacts.specialistsUsed),
    stages: stageHistory,
    toolTraces: artifacts.toolTraces,
    charts: artifacts.charts,
    citations: artifacts.citations,
    followUpQuestions,
    modelUsed: selectedModel,
    createdAt: new Date().toISOString(),
  };

  northmanAiStore.appendMessage(req.caller, conv.id, assistantMessage, {
    activeInstruments: Array.from(artifacts.resolvedInstruments),
  });

  req.onEvent({ type: 'message', message: assistantMessage });
}
