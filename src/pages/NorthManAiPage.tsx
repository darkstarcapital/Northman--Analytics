import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  Layers,
  Loader2,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import type {
  AiChatMessage,
  AiConversationSummary,
  AiDepthMode,
  AiPageContext,
  AiProgressStage,
  AiPublicStatusResponse,
  ResearchPortfolioHoldingInput,
} from '../types/northmanAi';
import { AiMarkdownRenderer } from '../components/ai/AiMarkdownRenderer';
import { AiChartRenderer } from '../components/ai/AiChartRenderer';
import { isSafeHttpUrl } from '../utils/northmanAiMath';
import { cn } from '../utils/cn';

const GUEST_ID_STORAGE_KEY = 'northman_ai_guest_session_v1';

function getOrCreateGuestSessionId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
      return existing;
    }
    const raw =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    const next = `nm_guest_${raw}`.slice(0, 40);
    localStorage.setItem(GUEST_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return `nm_guest_${Date.now()}_fallback`;
  }
}

interface ExamplePrompt {
  category: string;
  prompt: string;
}

const WELCOME_EXAMPLES: ExamplePrompt[] = [
  {
    category: 'Company Research',
    prompt: 'Analyse TCS business model, financials, valuation and key risks.',
  },
  {
    category: 'Market Pulse',
    prompt: 'Show current market status and benchmark indices.',
  },
  {
    category: 'Stock Comparison',
    prompt: 'Compare HDFCBANK and ICICIBANK on valuation, growth and profitability.',
  },
  {
    category: 'Ratio Guide',
    prompt: 'Explain ROCE versus ROE and calculate P/E for price 500 EPS 25.',
  },
  {
    category: 'Macro & Rates',
    prompt: 'Show RBI repo rate, USD/INR and US Treasury yield curve.',
  },
  {
    category: 'Index Overview',
    prompt: 'Explain how free-float market-cap weighted indices work.',
  },
];

const SAMPLE_PORTFOLIO_HOLDINGS: ResearchPortfolioHoldingInput[] = [
  { identifier: 'RELIANCE', assetClass: 'equity', market: 'india', weightPct: 25 },
  { identifier: 'TCS', assetClass: 'equity', market: 'india', weightPct: 20 },
  { identifier: 'AAPL', assetClass: 'equity', market: 'global', weightPct: 20 },
  { identifier: '122639', assetClass: 'mutual_fund', weightPct: 20 },
  { identifier: 'IN0020240126', assetClass: 'debt', weightPct: 15 },
];

function parsePortfolioText(raw: string): ResearchPortfolioHoldingInput[] {
  const lines = raw
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 20);
  const out: ResearchPortfolioHoldingInput[] = [];
  for (const line of lines) {
    const parts = line
      .split(/[\s,:\t]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) continue;
    const id = parts[0].toUpperCase();
    if (/^(SYMBOL|TICKER|IDENTIFIER|ISIN)$/i.test(id)) continue;
    const rawNum = parts[1] ? Number(parts[1].replace(/[%,₹$]/g, '')) : Number.NaN;
    const weightPct = Number.isFinite(rawNum) && rawNum > 0 && rawNum <= 100 ? rawNum : undefined;
    const amountInr = Number.isFinite(rawNum) && rawNum > 100 ? rawNum : undefined;
    out.push({ identifier: id, weightPct, amountInr });
  }
  return out;
}

function formatPortfolioLines(items: ResearchPortfolioHoldingInput[]): string {
  return items
    .map((h) =>
      h.weightPct !== undefined
        ? `${h.identifier}, ${h.weightPct}`
        : h.amountInr !== undefined
          ? `${h.identifier}, ${h.amountInr}`
          : h.identifier
    )
    .join('\n');
}

function formatThreadTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function NorthManAiPage() {
  const { user, getIdToken } = useAuth();
  const location = useLocation();
  const routeState = (location.state ?? {}) as {
    aiContext?: AiPageContext;
    autoPrompt?: string;
    freshThread?: boolean;
  };

  const [guestSessionId, setGuestSessionId] = useState<string>('');
  useEffect(() => {
    setGuestSessionId(getOrCreateGuestSessionId());
  }, []);
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [historyFilter, setHistoryFilter] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [pageContext, setPageContext] = useState<AiPageContext | null>(routeState.aiContext ?? null);
  const [depthMode, setDepthMode] = useState<AiDepthMode>('auto');
  const [queryInput, setQueryInput] = useState<string>(
    routeState.autoPrompt ? '' : (routeState.aiContext?.suggestedPrompt ?? '')
  );

  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [portfolioText, setPortfolioText] = useState<string>(() =>
    formatPortfolioLines(SAMPLE_PORTFOLIO_HOLDINGS)
  );
  const [attachedPortfolio, setAttachedPortfolio] = useState<ResearchPortfolioHoldingInput[]>([]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [liveStages, setLiveStages] = useState<AiProgressStage[]>([]);
  const [liveDraftText, setLiveDraftText] = useState('');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    prompt: string;
    portfolio?: ResearchPortfolioHoldingInput[];
    forceFreshConversation: boolean;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openMethodology, setOpenMethodology] = useState<Record<string, boolean>>({});
  const [aiStatus, setAiStatus] = useState<AiPublicStatusResponse | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const autoTriggeredKeyRef = useRef<string | null>(null);

  const buildAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-northman-guest-id': guestSessionId,
    };
    if (user) {
      const token = await getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    return headers;
  }, [user, getIdToken, guestSessionId]);

  const loadConversations = useCallback(async () => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/conversations', { headers });
      if (!res.ok) return;
      const json = (await res.json()) as { conversations?: AiConversationSummary[] };
      setConversations(json.conversations ?? []);
    } catch {
      // Non-blocking
    }
  }, [buildAuthHeaders]);

  const loadSavedPortfolio = useCallback(async () => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/portfolio', { headers });
      if (!res.ok) return;
      const json = (await res.json()) as {
        portfolio?: { holdings?: ResearchPortfolioHoldingInput[] } | null;
      };
      if (json.portfolio?.holdings && json.portfolio.holdings.length > 0) {
        setPortfolioText(formatPortfolioLines(json.portfolio.holdings));
      }
    } catch {
      // Non-blocking
    }
  }, [buildAuthHeaders]);

  const loadAiStatus = useCallback(async () => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/status', { headers });
      if (!res.ok) return;
      const json = (await res.json()) as AiPublicStatusResponse;
      setAiStatus(json);
    } catch {
      // Non-blocking
    }
  }, [buildAuthHeaders]);

  useEffect(() => {
    void loadConversations();
    void loadSavedPortfolio();
    void loadAiStatus();
  }, [loadConversations, loadSavedPortfolio, loadAiStatus]);

  useEffect(() => {
    if (routeState.aiContext) {
      setPageContext(routeState.aiContext);
      if (routeState.aiContext.suggestedPrompt && !routeState.autoPrompt) {
        setQueryInput(routeState.aiContext.suggestedPrompt);
      }
    }
  }, [routeState.aiContext, routeState.autoPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, liveDraftText, liveStages.length]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [queryInput]);

  const handleSelectConversation = async (id: string) => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch(`/api/ai/conversations/${encodeURIComponent(id)}`, { headers });
      if (!res.ok) return;
      const json = (await res.json()) as { conversation?: { id: string; messages: AiChatMessage[] } };
      if (json.conversation) {
        setActiveConvId(json.conversation.id);
        setMessages(json.conversation.messages);
        setStreamError(null);
        setMobileDrawerOpen(false);
      }
    } catch {
      // Non-blocking
    }
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const headers = await buildAuthHeaders();
    await fetch(`/api/ai/conversations/${encodeURIComponent(id)}`, { method: 'DELETE', headers });
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
    void loadConversations();
  };

  const handleClearHistory = async () => {
    const headers = await buildAuthHeaders();
    await fetch('/api/ai/conversations', { method: 'DELETE', headers });
    setActiveConvId(null);
    setMessages([]);
    setConversations([]);
    setConfirmClearAll(false);
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setActiveConvId(null);
    setMessages([]);
    setLiveStages([]);
    setLiveDraftText('');
    setStreamError(null);
    setMobileDrawerOpen(false);
    setConfirmClearAll(false);
    composerRef.current?.focus();
  };

  const sendQuery = useCallback(
    async (
      overrideText?: string,
      overridePortfolio?: ResearchPortfolioHoldingInput[],
      forceFreshConversation = false,
      isRetryAttempt = false
    ) => {
      const prompt = (overrideText ?? queryInput).trim();
      if (!prompt || isStreaming) return;

      const portfolioToUse =
        overridePortfolio ?? (attachedPortfolio.length > 0 ? attachedPortfolio : undefined);

      setStreamError(null);
      setLastFailedRequest(null);
      setQueryInput('');
      setLiveStages([]);
      setLiveDraftText('');
      setIsStreaming(true);

      const optimisticUser: AiChatMessage = {
        id: `temp-user-${Date.now()}`,
        role: 'user',
        content: prompt,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => {
        if (forceFreshConversation) return [optimisticUser];
        if (isRetryAttempt && prev.length > 0 && prev[prev.length - 1].role === 'user' && prev[prev.length - 1].content === prompt) {
          return prev;
        }
        return [...prev, optimisticUser];
      });

      const controller = new AbortController();
      abortRef.current = controller;

      const sanitizeClientError = (raw?: string): string => {
        if (!raw) {
          return 'NorthMan AI is temporarily unavailable due to high demand. Your message is safe. Please try again.';
        }
        const trimmed = raw.trim();
        if (
          trimmed.startsWith('{') ||
          trimmed.includes('upstream') ||
          trimmed.includes('503') ||
          trimmed.includes('UNAVAILABLE') ||
          trimmed.includes('RESOURCE_EXHAUSTED') ||
          trimmed.includes('Failed to fetch')
        ) {
          return 'NorthMan AI is temporarily unavailable due to high demand. Your message is safe. Please try again.';
        }
        return trimmed;
      };

      try {
        const headers = await buildAuthHeaders();
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: forceFreshConversation ? null : activeConvId,
            query: prompt,
            depthMode,
            context: forceFreshConversation && !routeState.aiContext ? null : pageContext,
            portfolioHoldings: portfolioToUse,
          }),
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(sanitizeClientError(errJson.error));
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error('NorthMan AI stream connection interrupted. Your message is safe. Please try again.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let splitIdx: number;
          while ((splitIdx = buffer.indexOf('\n\n')) !== -1) {
            const rawChunk = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);

            for (const line of rawChunk.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              const payloadStr = line.slice(6).trim();
              if (!payloadStr) continue;
              const ev = JSON.parse(payloadStr) as {
                type: string;
                conversationId?: string;
                stage?: AiProgressStage;
                text?: string;
                message?: AiChatMessage;
                error?: string;
              };

              if (ev.type === 'conversation' && ev.conversationId) {
                setActiveConvId(ev.conversationId);
              } else if (ev.type === 'stage' && ev.stage) {
                setLiveStages((prev) => {
                  const idx = prev.findIndex((s) => s.id === ev.stage!.id);
                  if (idx >= 0) {
                    const next = [...prev];
                    next[idx] = ev.stage!;
                    return next;
                  }
                  return [...prev, ev.stage!];
                });
              } else if (ev.type === 'delta' && ev.text) {
                setLiveDraftText((prev) => prev + ev.text);
              } else if (ev.type === 'message' && ev.message) {
                setMessages((prev) => [...prev, ev.message!]);
                setLiveDraftText('');
                setLiveStages([]);
                setLastFailedRequest(null);
              } else if (ev.type === 'error' && ev.error) {
                setStreamError(sanitizeClientError(ev.error));
                setLastFailedRequest({
                  prompt,
                  portfolio: portfolioToUse,
                  forceFreshConversation,
                });
              }
            }
          }
        }
        void loadConversations();
        void loadAiStatus();
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setStreamError(sanitizeClientError((err as Error)?.message));
          setLastFailedRequest({
            prompt,
            portfolio: portfolioToUse,
            forceFreshConversation,
          });
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [
      queryInput,
      isStreaming,
      attachedPortfolio,
      buildAuthHeaders,
      activeConvId,
      depthMode,
      pageContext,
      routeState.aiContext,
      loadConversations,
      loadAiStatus,
    ]
  );

  // Auto-submit once per navigation state key when entered from Overview AI Entry or Command Palette
  useEffect(() => {
    const prompt = routeState.autoPrompt?.trim();
    const navKey = `${location.key}:${prompt ?? ''}`;
    if (prompt && autoTriggeredKeyRef.current !== navKey) {
      autoTriggeredKeyRef.current = navKey;
      const fresh = Boolean(routeState.freshThread);
      if (fresh) {
        setActiveConvId(null);
        setPageContext(routeState.aiContext ?? null);
      }
      void sendQuery(prompt, undefined, fresh);
    }
  }, [location.key, routeState.autoPrompt, routeState.freshThread, routeState.aiContext, sendQuery]);

  const handleApplyPortfolio = async (saveToStore: boolean) => {
    const parsed = parsePortfolioText(portfolioText);
    setAttachedPortfolio(parsed);
    if (saveToStore && parsed.length > 0) {
      try {
        const headers = await buildAuthHeaders();
        await fetch('/api/ai/portfolio', {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: 'Research Portfolio', holdings: parsed }),
        });
      } catch {
        // Non-blocking
      }
    }
    setPortfolioOpen(false);
  };

  const handleCopyMessage = (msg: AiChatMessage) => {
    navigator.clipboard?.writeText(msg.content).catch(() => undefined);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 2000);
  };

  const handleRegenerate = (assistantIdx: number) => {
    for (let i = assistantIdx - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        void sendQuery(messages[i].content);
        break;
      }
    }
  };

  const filteredConversations = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.activeInstruments.some((inst) => inst.toLowerCase().includes(q))
    );
  }, [conversations, historyFilter]);

  const showWelcome = messages.length === 0 && !isStreaming;

  const renderSidebarContent = () => (
    <>
      <div className="p-3 space-y-2.5 border-b border-nm-border-subtle">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-nm-border bg-nm-bg-elevated px-3 py-2 text-xs font-medium text-nm-text-primary hover:bg-nm-bg-hover transition-colors cursor-pointer"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
          <span>New Chat</span>
        </button>

        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-nm-text-muted" aria-hidden="true" />
          <input
            type="text"
            value={historyFilter}
            onChange={(e) => setHistoryFilter(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="w-full rounded-lg border border-nm-border-subtle bg-nm-bg-primary pl-8 pr-2.5 py-1.5 text-xs text-nm-text-primary placeholder-nm-text-muted focus:border-nm-blue/50 focus:outline-hidden"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-0.5">
        {filteredConversations.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-nm-text-muted">
            {conversations.length === 0 ? 'No saved conversations yet.' : 'No matching threads.'}
          </div>
        ) : (
          filteredConversations.map((c) => {
            const active = activeConvId === c.id;
            return (
              <div
                key={c.id}
                onClick={() => void handleSelectConversation(c.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') void handleSelectConversation(c.id);
                }}
                className={cn(
                  'group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer',
                  active
                    ? 'bg-nm-bg-elevated text-nm-text-primary'
                    : 'text-nm-text-secondary hover:bg-nm-bg-hover hover:text-nm-text-primary'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-medium leading-snug">{c.title}</div>
                  <div className="mt-0.5 text-[10.5px] text-nm-text-muted">
                    {formatThreadTimestamp(c.updatedAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => void handleDeleteConversation(c.id, e)}
                  title="Delete conversation"
                  aria-label="Delete conversation"
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-1 text-nm-text-muted hover:text-nm-red transition-opacity cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-nm-border-subtle px-3 py-2.5 text-[11px] text-nm-text-muted flex items-center justify-between gap-2">
        <span className="truncate">{user ? user.displayName : 'Guest Session'}</span>
        {conversations.length > 0 &&
          (confirmClearAll ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                className="text-nm-red hover:underline font-medium cursor-pointer"
              >
                Confirm
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="shrink-0 text-nm-text-secondary hover:text-nm-red transition-colors cursor-pointer"
            >
              Clear All
            </button>
          ))}
      </div>
    </>
  );

  return (
    <div className="relative flex h-[calc(100dvh-154px-env(safe-area-inset-bottom))] min-h-[400px] lg:h-[calc(100dvh-124px)] rounded-lg border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
      {/* Desktop Collapsible Thread Sidebar */}
      {sidebarOpen && (
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-nm-border-subtle bg-nm-bg-sidebar">
          {renderSidebarContent()}
        </aside>
      )}

      {/* Mobile Slide-Over Thread Drawer */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex bg-black/60 backdrop-blur-xs"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <aside
            className="flex h-full w-72 max-w-[82vw] flex-col border-r border-nm-border bg-nm-bg-sidebar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-nm-border-subtle px-3.5 py-3">
              <span className="text-xs font-semibold text-nm-text-primary">Conversations</span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close conversation history"
                className="rounded p-1 text-nm-text-secondary hover:text-nm-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Serene AI Research Workspace */}
      <div className="flex-1 min-w-0 flex flex-col bg-nm-bg-card">
        {/* Minimal Editorial Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-secondary/80 px-3.5 sm:px-6 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Collapse sidebar' : 'Show conversations'}
              aria-label={sidebarOpen ? 'Collapse sidebar' : 'Show conversations'}
              className="hidden lg:inline-flex items-center justify-center rounded-md p-1.5 text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary transition-colors cursor-pointer"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversations"
              className="lg:hidden inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated px-2 py-1 text-xs text-nm-text-secondary shrink-0"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
            </button>

            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-[14px] font-semibold tracking-tight text-nm-text-primary whitespace-nowrap">
                NorthMan AI
              </span>
              <span className="hidden md:inline text-xs text-nm-text-muted truncate">
                Financial Research Assistant
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Research depth mode"
              className="inline-flex rounded-lg border border-nm-border bg-nm-bg-primary p-0.5 text-[11px] sm:text-[11.5px]"
            >
              {(
                [
                  ['auto', 'Auto', 'Auto'],
                  ['quick', 'Quick', 'Quick'],
                  ['standard', 'Std', 'Standard'],
                  ['deep', 'Deep', 'Deep Research'],
                ] as const
              ).map(([mode, shortLbl, fullLbl]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDepthMode(mode)}
                  className={cn(
                    'rounded-md px-2 sm:px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap',
                    depthMode === mode
                      ? 'bg-nm-bg-card text-nm-text-primary shadow-xs border border-nm-border-subtle'
                      : 'text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  <span className="sm:hidden">{shortLbl}</span>
                  <span className="hidden sm:inline">{fullLbl}</span>
                </button>
              ))}
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-nm-border bg-nm-bg-primary px-2.5 py-1 text-[11.5px] text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        </header>

        {/* Subtle Active Instrument Context Bar */}
        {pageContext && (
          <div className="flex items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-elevated px-4 sm:px-6 py-2 text-xs">
            <div className="flex items-center gap-2 text-nm-text-secondary min-w-0">
              <Layers className="h-3.5 w-3.5 text-nm-blue shrink-0" aria-hidden="true" />
              <span className="truncate">
                Context: <strong className="font-medium text-nm-text-primary">{pageContext.label ?? pageContext.symbolOrId ?? pageContext.sourcePage}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPageContext(null)}
              className="inline-flex items-center gap-1 text-[11px] text-nm-text-secondary hover:text-nm-text-primary shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        )}

        {/* Main Scrollable Thread / Welcome Space */}
        <div className="flex-1 overflow-y-auto">
          {showWelcome ? (
            <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-4 sm:px-6 py-8 sm:py-12">
              <div className="text-center space-y-3">
                <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-nm-text-primary text-balance">
                  What would you like to understand today?
                </h1>
                <p className="mx-auto max-w-xl text-sm sm:text-[15px] leading-relaxed text-nm-text-secondary">
                  Research companies, investigate market movements and explore investment opportunities with NorthMan AI.
                </p>
              </div>

              <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {WELCOME_EXAMPLES.map((item) => (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() => void sendQuery(item.prompt)}
                    className="group rounded-lg border border-nm-border-subtle bg-nm-bg-secondary p-3.5 text-left hover:border-nm-green/50 hover:bg-nm-bg-hover transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-nm-green">{item.category}</span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-nm-text-muted opacity-0 group-hover:opacity-100 group-hover:text-nm-text-primary transition-opacity"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-1.5 text-[12.5px] leading-snug text-nm-text-secondary group-hover:text-nm-text-primary">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-6 sm:py-8 space-y-8">
              {messages.map((msg, idx) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl border border-nm-border bg-nm-bg-elevated px-4 py-3 text-[14.5px] leading-relaxed text-nm-text-primary">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const methodologyOpen = Boolean(openMethodology[msg.id]);
                const hasMethodology =
                  (msg.citations && msg.citations.length > 0) ||
                  (msg.toolTraces && msg.toolTraces.length > 0) ||
                  (msg.specialists && msg.specialists.length > 0);

                return (
                  <article key={msg.id} className="space-y-4 nm-msg-enter">
                    {/* Quiet Inline Analyst Meta */}
                    <div className="flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-nm-text-muted">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-nm-text-secondary">
                          {msg.isDataAssist ? 'NorthMan Data Assist · Deterministic' : 'NorthMan AI'}
                        </span>
                        {!msg.isDataAssist && msg.providerStatus === 'fallback_provider' && (
                          <span className="rounded border border-nm-blue/30 bg-nm-blue/10 px-1.5 py-0.5 text-[10px] font-medium text-nm-blue">
                            Backup Provider
                          </span>
                        )}
                        {msg.cached && (
                          <span className="rounded border border-nm-border-subtle bg-nm-bg-elevated px-1.5 py-0.5 text-[10px] text-nm-text-muted">
                            Cached
                          </span>
                        )}
                        {msg.mode && !msg.isDataAssist && (
                          <span className="rounded border border-nm-border-subtle bg-nm-bg-elevated px-1.5 py-0.5 font-mono text-[10px] uppercase text-nm-text-secondary">
                            {msg.mode}
                          </span>
                        )}
                        {msg.confidenceLevel && (
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[10.5px] font-medium',
                              msg.confidenceLevel === 'High confidence'
                                ? 'bg-nm-green/10 text-nm-green'
                                : msg.confidenceLevel === 'Moderate confidence'
                                  ? 'bg-nm-blue/10 text-nm-blue'
                                  : 'bg-nm-amber/15 text-nm-amber'
                            )}
                          >
                            {msg.confidenceLevel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-nm-text-muted hover:text-nm-text-primary transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-nm-green" /> Copied
                            </>
                          ) : (
                            <>
                              <CopyIcon className="h-3 w-3" /> Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerate(idx)}
                          disabled={isStreaming}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-nm-text-muted hover:text-nm-text-primary disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" /> Regenerate
                        </button>
                      </div>
                    </div>

                    {/* Borderless Editorial Research Response */}
                    <AiMarkdownRenderer content={msg.content} />

                    {/* Supporting Charts */}
                    {msg.charts && msg.charts.length > 0 && (
                      <div className="space-y-3 pt-1">
                        {msg.charts.map((chart) => (
                          <AiChartRenderer key={chart.id} chart={chart} />
                        ))}
                      </div>
                    )}

                    {/* Follow-up Exploration */}
                    {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                      <div className="pt-2 space-y-2">
                        <div className="text-[11.5px] font-medium text-nm-text-muted">Follow-up research</div>
                        <div className="flex flex-wrap gap-2">
                          {msg.followUpQuestions.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => void sendQuery(q)}
                              disabled={isStreaming}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-nm-border bg-nm-bg-elevated px-3 py-1.5 text-left text-[12.5px] text-nm-text-secondary hover:border-nm-blue/50 hover:text-nm-text-primary disabled:opacity-40 transition-colors cursor-pointer"
                            >
                              <span>{q}</span>
                              <ArrowUpRight className="h-3 w-3 text-nm-text-muted shrink-0" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Minimal Data Timestamp + Expandable Data & Methodology */}
                    {(msg.dataUpdatedLabel || hasMethodology) && (
                      <div className="border-t border-nm-border-subtle pt-2.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-nm-text-muted">
                          <span>
                            {msg.dataUpdatedLabel ? `Data updated: ${msg.dataUpdatedLabel}` : ''}
                          </span>
                          {hasMethodology && (
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMethodology((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                              }
                              className="inline-flex items-center gap-1 text-nm-text-secondary hover:text-nm-text-primary transition-colors cursor-pointer"
                            >
                              <span>Data &amp; Methodology</span>
                              {methodologyOpen ? (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>

                        {methodologyOpen && hasMethodology && (
                          <div className="rounded-lg border border-nm-border bg-nm-bg-elevated p-3.5 text-xs space-y-3">
                            {msg.specialists && msg.specialists.length > 0 && (
                              <div className="text-[11.5px] text-nm-text-secondary">
                                <span className="text-nm-text-muted">Analytical Lenses: </span>
                                {msg.specialists.join(' · ')}
                              </div>
                            )}

                            {msg.citations && msg.citations.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-medium text-nm-text-secondary">
                                  Primary Data Sources &amp; Observation Dates
                                </div>
                                <div className="space-y-1">
                                  {msg.citations.map((cit) => (
                                    <div
                                      key={cit.id}
                                      className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-nm-text-secondary"
                                    >
                                      <span className="min-w-0 truncate">
                                        <span className="text-nm-text-primary font-medium">{cit.sourceName}</span>
                                        <span className="text-nm-text-muted"> — {cit.title}</span>
                                      </span>
                                      <span className="flex items-center gap-2 shrink-0 font-mono text-[10.5px] text-nm-text-muted">
                                        {cit.observationDate && <span>{cit.observationDate}</span>}
                                        {cit.url && isSafeHttpUrl(cit.url) && (
                                          <a
                                            href={cit.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-0.5 text-nm-blue hover:underline"
                                          >
                                            Filing <ExternalLink className="h-3 w-3" />
                                          </a>
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.toolTraces && msg.toolTraces.length > 0 && (
                              <div className="border-t border-nm-border-subtle pt-2 text-[11px] text-nm-text-muted">
                                Verified {msg.toolTraces.length} engine retrieval{msg.toolTraces.length > 1 ? 's' : ''} (
                                {msg.toolTraces.map((t) => `${t.latencyMs}ms`).join(', ')})
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}

              {/* Calm Real-Time Progress Indicator */}
              {isStreaming && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-nm-text-secondary">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-nm-green" aria-hidden="true" />
                      <span>
                        {liveStages.some((s) => s.id === 'reconnecting' && s.status === 'running')
                          ? "NorthMan AI is temporarily experiencing high demand. We're attempting to reconnect. Your question has been preserved."
                          : liveStages.length > 0
                            ? 'Gathering and verifying financial evidence...'
                            : 'Formulating response...'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="inline-flex items-center gap-1 rounded-md border border-nm-red/40 bg-nm-red/10 px-2 py-1 text-[11px] text-nm-red hover:bg-nm-red/20 cursor-pointer"
                    >
                      <Square className="h-2.5 w-2.5 fill-current" /> Stop
                    </button>
                  </div>

                  {liveStages.length > 0 && (
                    <div className="space-y-1.5 pl-1">
                      {liveStages.map((s) => (
                        <div key={s.id} className="flex items-center gap-2 text-xs text-nm-text-secondary">
                          {s.status === 'running' ? (
                            <Activity className="h-3.5 w-3.5 animate-pulse text-nm-blue shrink-0" />
                          ) : s.status === 'failed' ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-nm-red shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-nm-green shrink-0" />
                          )}
                          <span className="text-nm-text-primary">{s.label}</span>
                          {s.detail && <span className="text-[11px] text-nm-text-muted">({s.detail})</span>}
                        </div>
                      ))}
                    </div>
                  )}

                  {liveDraftText && <AiMarkdownRenderer content={liveDraftText} />}
                </div>
              )}

              {streamError && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nm-red/35 bg-nm-red/10 p-3.5 text-xs text-nm-red">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <AlertTriangle className="h-4 w-4 text-nm-red shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="leading-relaxed text-nm-text-primary">{streamError}</span>
                  </div>
                  {lastFailedRequest && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() =>
                        void sendQuery(
                          lastFailedRequest.prompt,
                          lastFailedRequest.portfolio,
                          lastFailedRequest.forceFreshConversation,
                          true
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-nm-border bg-nm-bg-card px-3 py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-green hover:text-nm-green transition-colors shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Collapsible Portfolio Stress-Test Attachment Panel */}
        {portfolioOpen && (
          <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 pb-2">
            <div className="rounded-xl border border-nm-border bg-nm-bg-elevated p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-nm-text-primary">
                  <Briefcase className="h-3.5 w-3.5 text-nm-amber" aria-hidden="true" />
                  <span>Research Portfolio Context (Isolated from Paper Trading)</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPortfolioText(formatPortfolioLines(SAMPLE_PORTFOLIO_HOLDINGS))}
                    className="text-[11px] text-nm-blue hover:underline cursor-pointer"
                  >
                    Load Sample Mix
                  </button>
                  <button
                    type="button"
                    onClick={() => setPortfolioOpen(false)}
                    aria-label="Close portfolio drawer"
                    className="text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <textarea
                value={portfolioText}
                onChange={(e) => setPortfolioText(e.target.value)}
                rows={3}
                placeholder="RELIANCE, 25"
                className="w-full rounded-lg border border-nm-border bg-nm-bg-primary p-2.5 font-mono text-xs text-nm-text-primary focus:border-nm-blue focus:outline-hidden"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-nm-text-muted">
                  {parsePortfolioText(portfolioText).length} valid holdings parsed (TICKER, WEIGHT%)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachedPortfolio([]);
                      setPortfolioOpen(false);
                    }}
                    className="rounded-md border border-nm-border px-2.5 py-1 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                  >
                    Detach
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApplyPortfolio(true)}
                    className="rounded-md bg-nm-green px-3 py-1 font-semibold text-white dark:text-[#04140E] hover:opacity-90 cursor-pointer"
                  >
                    Attach Portfolio
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Floating Editorial Bottom Composer */}
        <footer className="mx-auto w-full max-w-3xl px-4 sm:px-6 pb-3.5 pt-2 space-y-2">
          {attachedPortfolio.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-nm-text-secondary">
              <Briefcase className="h-3 w-3 text-nm-amber" aria-hidden="true" />
              <span>
                Attached portfolio ({attachedPortfolio.length} holdings:{' '}
                {attachedPortfolio.slice(0, 4).map((h) => h.identifier).join(', ')}
                {attachedPortfolio.length > 4 ? '...' : ''})
              </span>
              <button
                type="button"
                onClick={() => setAttachedPortfolio([])}
                className="text-nm-text-muted hover:text-nm-red cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuery();
            }}
            className="flex items-end gap-2 rounded-2xl border border-nm-border bg-nm-bg-elevated px-3.5 py-2.5 shadow-sm focus-within:border-nm-blue/60 transition-colors"
          >
            <button
              type="button"
              onClick={() => setPortfolioOpen((v) => !v)}
              title="Attach research portfolio"
              aria-label="Attach research portfolio"
              className={cn(
                'rounded-lg p-2 transition-colors cursor-pointer shrink-0',
                attachedPortfolio.length > 0 || portfolioOpen
                  ? 'bg-nm-amber/15 text-nm-amber'
                  : 'text-nm-text-muted hover:bg-nm-bg-hover hover:text-nm-text-primary'
              )}
            >
              <Briefcase className="h-4 w-4" aria-hidden="true" />
            </button>

            <textarea
              ref={composerRef}
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuery();
                }
              }}
              placeholder={
                pageContext?.symbolOrId
                  ? `Ask NorthMan AI about ${pageContext.label ?? pageContext.symbolOrId}...`
                  : 'Ask NorthMan AI anything about markets, companies or investments...'
              }
              rows={1}
              className="flex-1 max-h-36 resize-none bg-transparent py-1.5 text-[14px] leading-relaxed text-nm-text-primary placeholder-nm-text-muted focus:outline-hidden"
            />

            <button
              type="submit"
              disabled={!queryInput.trim() || isStreaming}
              aria-label="Send message"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-nm-green text-white dark:text-[#04140E] hover:opacity-90 disabled:bg-nm-bg-card disabled:text-nm-text-muted disabled:border disabled:border-nm-border disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-[10.5px] text-nm-text-muted">
            <span>Informational research only — not investment advice.</span>
            {aiStatus && (
              <span className="font-mono text-[10px] text-nm-text-secondary">
                {aiStatus.activeProvider === 'data_assist'
                  ? 'Data Assist Active'
                  : aiStatus.status === 'fallback_provider'
                    ? 'Backup Provider Active'
                    : 'AI Ready'}
                {' · '}
                Daily allowance: {Math.max(0, aiStatus.limits.dailyLimit - aiStatus.limits.remainingToday)}/{aiStatus.limits.dailyLimit} used
              </span>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}
