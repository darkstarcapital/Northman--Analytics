import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Briefcase,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  Layers,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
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
import {
  AiOrbIndicator,
  ExpandablePanel,
  backdropVariants,
  drawerVariants,
  popoverVariants,
} from '../motion';

const GUEST_ID_STORAGE_KEY = 'northman_ai_guest_session_v1';

const MODE_OPTIONS: Array<{
  id: AiDepthMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'auto', label: 'Auto', shortLabel: 'Auto', description: 'Matches depth to your question' },
  { id: 'quick', label: 'Quick', shortLabel: 'Quick', description: 'Concise factual answers' },
  { id: 'standard', label: 'Standard', shortLabel: 'Standard', description: 'Balanced research summary' },
  { id: 'deep', label: 'Deep Research', shortLabel: 'Deep', description: 'Detailed multi-factor analysis' },
];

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
    category: 'IPO Research',
    prompt: 'Summarize Bajaj Housing Finance pre-IPO revenue, PAT and key risks.',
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

function deriveWorkingStatusText(stages: AiProgressStage[]): string {
  if (stages.some((s) => s.id === 'reconnecting' && s.status === 'running')) {
    return 'Reconnecting…';
  }
  const running = [...stages].reverse().find((s) => s.status === 'running');
  if (running?.label) {
    return running.label.endsWith('…') || running.label.endsWith('...')
      ? running.label
      : `${running.label}…`;
  }
  if (stages.length > 0) {
    return 'Verifying data…';
  }
  return 'Thinking…';
}

export function NorthManAiPage() {
  const { user, getIdToken } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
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
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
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

  // Track mobile visualViewport height so soft keyboard never hides composer or latest message
  const [mobileViewportHeight, setMobileViewportHeight] = useState<number | null>(null);
  const [mobileViewportTop, setMobileViewportTop] = useState<number>(0);

  const abortRef = useRef<AbortController | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const autoTriggeredKeyRef = useRef<string | null>(null);
  // Only animate messages created live during this view — never replay on history load or scroll
  const animateIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const syncViewport = () => {
      if (window.innerWidth >= 1024) {
        setMobileViewportHeight(null);
        setMobileViewportTop(0);
        return;
      }
      setMobileViewportHeight(Math.round(vv.height));
      setMobileViewportTop(Math.round(vv.offsetTop));
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, []);

  // Close mode menu on outside click or Escape
  useEffect(() => {
    if (!modeMenuOpen && !mobileDrawerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (modeMenuOpen && modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModeMenuOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modeMenuOpen, mobileDrawerOpen]);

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
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages.length, liveDraftText, isStreaming, mobileViewportHeight]);

  // Single-line auto-growing composer (max 4 lines ~104px, no internal scrollbar when empty)
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    if (!queryInput) {
      el.style.height = '24px';
      el.style.overflowY = 'hidden';
      return;
    }
    el.style.height = '24px';
    const next = Math.min(el.scrollHeight, 104);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > 104 ? 'auto' : 'hidden';
  }, [queryInput]);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleSelectConversation = async (id: string) => {
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch(`/api/ai/conversations/${encodeURIComponent(id)}`, { headers });
      if (!res.ok) return;
      const json = (await res.json()) as { conversation?: { id: string; messages: AiChatMessage[] } };
      if (json.conversation) {
        // Clear animation set so loaded history renders instantaneously with no replay
        animateIdsRef.current.clear();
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
    animateIdsRef.current.clear();
    setActiveConvId(null);
    setMessages([]);
    setConversations([]);
    setConfirmClearAll(false);
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    animateIdsRef.current.clear();
    setActiveConvId(null);
    setMessages([]);
    setLiveStages([]);
    setLiveDraftText('');
    setStreamError(null);
    setMobileDrawerOpen(false);
    setModeMenuOpen(false);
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

      const userMsgId = `temp-user-${Date.now()}`;
      animateIdsRef.current.add(userMsgId);
      const optimisticUser: AiChatMessage = {
        id: userMsgId,
        role: 'user',
        content: prompt,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => {
        if (forceFreshConversation) return [optimisticUser];
        if (
          isRetryAttempt &&
          prev.length > 0 &&
          prev[prev.length - 1].role === 'user' &&
          prev[prev.length - 1].content === prompt
        ) {
          return prev;
        }
        return [...prev, optimisticUser];
      });

      const controller = new AbortController();
      abortRef.current = controller;

      const sanitizeClientError = (raw?: string): string => {
        if (!raw) {
          return 'Unable to reach NorthMan AI right now. Your message is saved — please retry.';
        }
        const trimmed = raw.trim();
        if (
          trimmed.startsWith('{') ||
          /\b(503|502|504|429|upstream|UNAVAILABLE|RESOURCE_EXHAUSTED|Failed to fetch|groq|gemini)\b/i.test(
            trimmed
          )
        ) {
          return 'NorthMan AI is temporarily busy. Your message is saved — please retry.';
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
          throw new Error('Connection interrupted. Your message is saved — please retry.');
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
                animateIdsRef.current.add(ev.message.id);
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
        animateIdsRef.current.clear();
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

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === depthMode) ?? MODE_OPTIONS[0];
  const showWelcome = messages.length === 0 && !isStreaming;
  const remainingToday = aiStatus?.limits?.remainingToday;
  const nearDailyLimit = typeof remainingToday === 'number' && remainingToday <= 5;
  const workingStatus = deriveWorkingStatusText(liveStages);

  const renderSidebarContent = () => (
    <>
      <div className="p-3 space-y-2.5 border-b border-nm-border-subtle">
        <button
          type="button"
          onClick={handleNewChat}
          className="nm-interactive flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg border border-nm-border bg-nm-bg-elevated px-3 text-xs font-medium text-nm-text-primary hover:bg-nm-bg-hover cursor-pointer"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
          <span>New Chat</span>
        </button>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-nm-text-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={historyFilter}
            onChange={(e) => setHistoryFilter(e.target.value)}
            placeholder="Search history"
            aria-label="Search conversations"
            className="w-full h-9 rounded-lg border border-nm-border-subtle bg-nm-bg-primary pl-8 pr-2.5 text-xs text-nm-text-primary placeholder-nm-text-muted focus:border-nm-blue/50 focus:outline-hidden"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2.5 space-y-0.5">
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
                  'group flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer',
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
                  className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 inline-flex h-8 w-8 items-center justify-center rounded text-nm-text-muted hover:text-nm-red transition-opacity cursor-pointer shrink-0"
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
              <span aria-hidden="true">·</span>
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

  // Mobile uses full visualViewport height so soft keyboard never overlaps the composer or latest message
  const mobileHeightStyle =
    mobileViewportHeight !== null
      ? ({
          height: `${mobileViewportHeight}px`,
          top: `${mobileViewportTop}px`,
        } as React.CSSProperties)
      : undefined;

  return (
    <div
      style={mobileHeightStyle}
      data-testid="northman-ai-workspace"
      className={cn(
        'fixed inset-x-0 top-0 bottom-0 flex overflow-hidden bg-nm-bg-primary',
        'lg:static lg:h-[calc(100dvh-116px)] lg:rounded-lg lg:border lg:border-nm-border-subtle lg:bg-nm-bg-card'
      )}
    >
      {/* Desktop Collapsible Thread Sidebar */}
      {sidebarOpen && (
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-nm-border-subtle bg-nm-bg-sidebar">
          {renderSidebarContent()}
        </aside>
      )}

      {/* Mobile Slide-Over History Drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <motion.div
            key="ai-history-backdrop"
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="lg:hidden fixed inset-0 z-50 flex bg-black/55 backdrop-blur-[2px]"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <motion.aside
              key="ai-history-drawer-aside"
              variants={drawerVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              role="dialog"
              aria-modal="true"
              aria-label="Conversation history"
              data-testid="ai-history-drawer"
              className="flex h-full w-[82vw] max-w-[300px] flex-col border-r border-nm-border bg-nm-bg-sidebar shadow-2xl pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-nm-border-subtle px-3.5">
                <span className="text-[13px] font-semibold text-nm-text-primary">History</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close history"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              </div>
              {renderSidebarContent()}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Conversation Column */}
      <div className="nm-workspace-enter flex flex-1 min-w-0 flex-col bg-nm-bg-primary lg:bg-nm-bg-card">
        {/* Single Compact Header (52px mobile / 48px desktop) */}
        <header className="flex h-[52px] lg:h-12 shrink-0 items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-sidebar/95 lg:bg-nm-bg-secondary/60 px-1.5 sm:px-3 lg:px-4 backdrop-blur-md">
          <div className="flex items-center gap-0.5 lg:gap-2 min-w-0">
            {/* Mobile Back Button */}
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back to terminal"
              data-testid="ai-back-btn"
              className="lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-nm-text-primary hover:bg-nm-bg-hover active:bg-nm-bg-elevated transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Desktop Sidebar Toggle */}
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Hide history' : 'Show history'}
              aria-label={sidebarOpen ? 'Hide history' : 'Show history'}
              className="hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary transition-colors cursor-pointer"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <h1 className="text-[15px] lg:text-[14px] font-semibold tracking-tight text-nm-text-primary whitespace-nowrap truncate">
              NorthMan AI
            </h1>
          </div>

          <div className="flex items-center gap-1 lg:gap-2 shrink-0">
            {/* Single Compact Mode Selector Dropdown */}
            <div ref={modeMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setModeMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={modeMenuOpen}
                aria-label={`Research mode: ${activeModeMeta.label}`}
                data-testid="ai-mode-selector-btn"
                className="nm-interactive inline-flex h-9 lg:h-8 items-center gap-1.5 rounded-lg border border-nm-border-subtle bg-nm-bg-elevated lg:bg-nm-bg-primary px-2.5 text-[12px] font-medium text-nm-text-primary hover:border-nm-border cursor-pointer whitespace-nowrap"
              >
                <span>{activeModeMeta.shortLabel}</span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-nm-text-muted transition-transform duration-150',
                    modeMenuOpen && 'rotate-180'
                  )}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {modeMenuOpen && (
                  <motion.div
                    key="ai-mode-menu-popover"
                    variants={popoverVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    role="menu"
                    aria-label="Select research mode"
                    data-testid="ai-mode-menu"
                    className="absolute right-0 mt-1.5 w-60 origin-top-right rounded-xl border border-nm-border bg-nm-bg-card p-1.5 shadow-xl z-40"
                  >
                    <div className="px-2.5 py-1.5 text-[11px] font-medium text-nm-text-muted">
                      Response depth
                    </div>
                    {MODE_OPTIONS.map((opt) => {
                      const selected = depthMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          onClick={() => {
                            setDepthMode(opt.id);
                            setModeMenuOpen(false);
                          }}
                          className={cn(
                            'flex w-full min-h-[40px] items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer',
                            selected
                              ? 'bg-nm-green/[0.09] text-nm-green'
                              : 'text-nm-text-primary hover:bg-nm-bg-elevated'
                          )}
                        >
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium leading-tight">{opt.label}</div>
                            <div className="text-[11px] text-nm-text-muted leading-tight mt-0.5">
                              {opt.description}
                            </div>
                          </div>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}

                    <div className="my-1 border-t border-nm-border-subtle" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setModeMenuOpen(false);
                        setPortfolioOpen((v) => !v);
                      }}
                      className="flex w-full min-h-[38px] items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12px] text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Briefcase className="h-3.5 w-3.5 text-nm-text-muted" aria-hidden="true" />
                        <span>
                          {attachedPortfolio.length > 0
                            ? `Portfolio (${attachedPortfolio.length})`
                            : 'Attach portfolio'}
                        </span>
                      </span>
                    </button>

                    {aiStatus && (
                      <div className="mt-1 border-t border-nm-border-subtle px-2.5 pt-2 pb-1 text-[11px] text-nm-text-muted tabular-nums">
                        Daily allowance:{' '}
                        <span className="text-nm-text-secondary font-medium">
                          {Math.max(0, aiStatus.limits.dailyLimit - aiStatus.limits.remainingToday)}/
                          {aiStatus.limits.dailyLimit}
                        </span>{' '}
                        used
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Desktop New Chat action */}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                className="nm-interactive hidden lg:inline-flex h-8 items-center gap-1.5 rounded-lg border border-nm-border-subtle bg-nm-bg-primary px-2.5 text-[12px] text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary cursor-pointer whitespace-nowrap"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
                <span>New Chat</span>
              </button>
            )}

            {/* Mobile History Button */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversation history"
              data-testid="ai-history-btn"
              className="lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-nm-text-primary hover:bg-nm-bg-hover active:bg-nm-bg-elevated transition-colors cursor-pointer"
            >
              <History className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Active Instrument Context Bar */}
        {pageContext && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-elevated/70 px-4 py-1.5 text-[12px]">
            <div className="flex items-center gap-2 text-nm-text-secondary min-w-0">
              <Layers className="h-3.5 w-3.5 text-nm-blue shrink-0" aria-hidden="true" />
              <span className="truncate">
                Context:{' '}
                <strong className="font-medium text-nm-text-primary">
                  {pageContext.label ?? pageContext.symbolOrId ?? pageContext.sourcePage}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPageContext(null)}
              aria-label="Clear context"
              className="inline-flex h-7 items-center gap-1 text-[11.5px] text-nm-text-muted hover:text-nm-text-primary shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Primary Conversation Scroll Area */}
        <div
          ref={scrollAreaRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
        >
          {showWelcome ? (
            <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-4 sm:px-6 py-6 sm:py-10">
              <div className="flex flex-col items-center text-center space-y-2.5">
                <AiOrbIndicator state="idle" size="lg" className="mb-1" />
                <h2 className="text-[21px] sm:text-[26px] font-semibold tracking-tight text-nm-text-primary text-balance">
                  What would you like to research?
                </h2>
                <p className="mx-auto max-w-md text-[13.5px] sm:text-[14.5px] leading-relaxed text-nm-text-secondary">
                  Ask about Indian or global stocks, ratios, indices, news, and SEBI-indexed IPOs.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {WELCOME_EXAMPLES.map((item) => (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() => void sendQuery(item.prompt)}
                    className="group nm-interactive nm-border-sweep min-h-[44px] rounded-xl border border-nm-border-subtle bg-nm-bg-card lg:bg-nm-bg-secondary p-3.5 text-left hover:bg-nm-bg-hover cursor-pointer"
                  >
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-semibold text-nm-green">
                        {item.category}
                      </span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-nm-text-muted opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 group-hover:text-nm-green shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="relative z-10 mt-1 text-[13px] leading-snug text-nm-text-secondary group-hover:text-nm-text-primary">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-4 sm:py-6 space-y-6">
              {messages.map((msg, idx) => {
                const shouldAnimate = animateIdsRef.current.has(msg.id);

                if (msg.role === 'user') {
                  return (
                    <div
                      key={msg.id}
                      className={cn('flex justify-end', shouldAnimate && 'nm-msg-enter')}
                    >
                      <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl bg-nm-bg-elevated border border-nm-border-subtle px-4 py-2.5 text-[14.5px] leading-relaxed text-nm-text-primary">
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

                const metaParts: string[] = [];
                metaParts.push(msg.isDataAssist ? 'Data Service' : 'NorthMan AI');
                if (msg.mode && !msg.isDataAssist) {
                  metaParts.push(msg.mode.charAt(0).toUpperCase() + msg.mode.slice(1));
                }
                if (msg.confidenceLevel) {
                  metaParts.push(msg.confidenceLevel);
                }
                if (msg.cached) {
                  metaParts.push('Cached');
                }

                return (
                  <article
                    key={msg.id}
                    className={cn('space-y-3', shouldAnimate && 'nm-msg-enter')}
                  >
                    {/* Unboxed inline metadata row (zero pills) */}
                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-nm-text-muted">
                      <div className="min-w-0 truncate">
                        {metaParts.map((part, i) => (
                          <React.Fragment key={`${msg.id}-meta-${i}`}>
                            {i > 0 && (
                              <span className="mx-1.5 opacity-60" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <span className={i === 0 ? 'font-semibold text-nm-text-secondary' : ''}>
                              {part}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          aria-label="Copy response"
                          className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 text-[11.5px] text-nm-text-muted hover:text-nm-text-primary transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <CopyIcon className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Copy</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerate(idx)}
                          disabled={isStreaming}
                          aria-label="Regenerate response"
                          className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 text-[11.5px] text-nm-text-muted hover:text-nm-text-primary disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Regenerate</span>
                        </button>
                      </div>
                    </div>

                    <AiMarkdownRenderer content={msg.content} />

                    {msg.charts && msg.charts.length > 0 && (
                      <div className="space-y-3 pt-1">
                        {msg.charts.map((chart) => (
                          <AiChartRenderer key={chart.id} chart={chart} />
                        ))}
                      </div>
                    )}

                    {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-2">
                        {msg.followUpQuestions.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void sendQuery(q)}
                            disabled={isStreaming}
                            className="nm-interactive-blue inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-nm-border-subtle bg-nm-bg-card lg:bg-nm-bg-elevated px-3 py-1.5 text-left text-[12.5px] text-nm-text-secondary hover:text-nm-text-primary disabled:opacity-40 cursor-pointer"
                          >
                            <span>{q}</span>
                            <ArrowUpRight className="h-3 w-3 text-nm-text-muted shrink-0" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}

                    {(msg.dataUpdatedLabel || hasMethodology) && (
                      <div className="border-t border-nm-border-subtle pt-2 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11.5px] text-nm-text-muted">
                          <span className="truncate">
                            {msg.dataUpdatedLabel ? `Updated ${msg.dataUpdatedLabel}` : ''}
                          </span>
                          {hasMethodology && (
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMethodology((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                              }
                              className="inline-flex min-h-[32px] items-center gap-1 text-nm-text-secondary hover:text-nm-text-primary transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <span>Sources &amp; details</span>
                              {methodologyOpen ? (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>

                        <ExpandablePanel open={Boolean(methodologyOpen && hasMethodology)}>
                          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-card lg:bg-nm-bg-elevated p-3 text-xs space-y-2.5">
                            {msg.specialists && msg.specialists.length > 0 && (
                              <div className="text-[11.5px] text-nm-text-secondary">
                                <span className="text-nm-text-muted">Modules: </span>
                                {msg.specialists.join(' · ')}
                              </div>
                            )}

                            {msg.citations && msg.citations.length > 0 && (
                              <div className="space-y-1.5">
                                {msg.citations.map((cit) => (
                                  <div
                                    key={cit.id}
                                    className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-nm-text-secondary"
                                  >
                                    <span className="min-w-0 truncate">
                                      <span className="text-nm-text-primary font-medium">
                                        {cit.sourceName}
                                      </span>
                                      <span className="text-nm-text-muted"> — {cit.title}</span>
                                    </span>
                                    <span className="flex items-center gap-2 shrink-0 font-mono text-[10.5px] text-nm-text-muted tabular-nums">
                                      {cit.observationDate && <span>{cit.observationDate}</span>}
                                      {cit.url && isSafeHttpUrl(cit.url) && (
                                        <a
                                          href={cit.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-0.5 text-nm-blue hover:underline"
                                        >
                                          Source <ExternalLink className="h-3 w-3" />
                                        </a>
                                      )}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </ExpandablePanel>
                      </div>
                    )}
                  </article>
                );
              })}

              {/* Signature Animated Working Indicator (truthful backend state) */}
              {isStreaming && (
                <div className="space-y-3 nm-msg-enter" aria-live="polite">
                  <div className="flex items-center gap-2.5 text-[13px] text-nm-text-secondary">
                    <AiOrbIndicator
                      state={liveStages.some((s) => s.status === 'running') ? 'tool' : 'processing'}
                      size="sm"
                    />
                    <span>{workingStatus}</span>
                  </div>
                  {liveDraftText && <AiMarkdownRenderer content={liveDraftText} />}
                </div>
              )}

              {/* Concise Actionable Error */}
              {streamError && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nm-red/35 bg-nm-red/[0.07] px-3.5 py-2.5 text-[13px] nm-msg-enter">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <AlertTriangle className="h-4 w-4 text-nm-red shrink-0" aria-hidden="true" />
                    <span className="text-nm-text-primary leading-snug">{streamError}</span>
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
                      className="nm-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-nm-border bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary hover:text-nm-green shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} className="h-1" />
            </div>
          )}
        </div>

        {/* Collapsible Research Portfolio Panel (opened from Mode menu) */}
        <ExpandablePanel open={portfolioOpen} className="shrink-0 mx-auto w-full max-w-3xl">
          <div className="px-3 sm:px-6 pb-2">
            <div className="rounded-xl border border-nm-border bg-nm-bg-card lg:bg-nm-bg-elevated p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-nm-text-primary">
                  Research Portfolio Context
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPortfolioText(formatPortfolioLines(SAMPLE_PORTFOLIO_HOLDINGS))}
                    className="text-[11.5px] text-nm-blue hover:underline cursor-pointer"
                  >
                    Sample mix
                  </button>
                  <button
                    type="button"
                    onClick={() => setPortfolioOpen(false)}
                    aria-label="Close portfolio panel"
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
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
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-nm-text-muted">
                  {parsePortfolioText(portfolioText).length} holdings parsed
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachedPortfolio([]);
                      setPortfolioOpen(false);
                    }}
                    className="nm-interactive rounded-md border border-nm-border px-2.5 py-1 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
                  >
                    Detach
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApplyPortfolio(true)}
                    className="nm-interactive-subtle rounded-md bg-nm-green px-3 py-1 font-semibold text-white dark:text-[#04140E] hover:opacity-90 cursor-pointer"
                  >
                    Attach
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ExpandablePanel>

        {/* Compact Single-Line Message Composer */}
        <footer className="shrink-0 w-full border-t border-nm-border-subtle/70 lg:border-t-0 bg-nm-bg-primary lg:bg-transparent px-3 sm:px-6 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:pb-3">
          <div className="mx-auto w-full max-w-3xl space-y-1.5">
            {attachedPortfolio.length > 0 && (
              <div className="flex items-center justify-between gap-2 px-1 text-[11.5px] text-nm-text-secondary">
                <span className="truncate">
                  Portfolio attached · {attachedPortfolio.length} holdings
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedPortfolio([])}
                  className="text-nm-text-muted hover:text-nm-red shrink-0 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuery();
              }}
              className="flex min-h-[48px] items-end gap-2 rounded-2xl border border-nm-border bg-nm-bg-card lg:bg-nm-bg-elevated pl-4 pr-1.5 py-1.5 focus-within:border-nm-green/60 transition-colors"
            >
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
                placeholder="Ask NorthMan AI"
                rows={1}
                aria-label="Ask NorthMan AI"
                data-testid="ai-composer-input"
                style={{ height: '24px', overflowY: 'hidden' }}
                className="flex-1 min-w-0 max-h-[104px] self-center resize-none bg-transparent py-0 text-[15px] leading-[24px] text-nm-text-primary placeholder-nm-text-muted focus:outline-hidden"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  aria-label="Stop response"
                  data-testid="ai-stop-btn"
                  className="nm-interactive-subtle inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-nm-text-primary text-nm-bg-primary hover:opacity-85 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!queryInput.trim()}
                  aria-label="Send message"
                  data-testid="ai-send-btn"
                  className="nm-interactive-subtle inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-nm-green text-white dark:text-[#04140E] hover:opacity-90 disabled:bg-nm-bg-elevated disabled:text-nm-text-muted disabled:cursor-not-allowed cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
                </button>
              )}
            </form>

            <div className="flex items-center justify-center gap-2 text-center text-[10.5px] leading-tight text-nm-text-muted">
              <span>Informational research only — not investment advice.</span>
              {nearDailyLimit && (
                <span className="text-nm-amber tabular-nums">
                  · {remainingToday} left today
                </span>
              )}
            </div>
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
