export type AiDepthMode = 'auto' | 'quick' | 'standard' | 'deep';

export type AiResolvedMode = 'QUICK' | 'STANDARD' | 'DEEP';

export type AiSpecialistDomain =
  | 'Equity Research Analyst'
  | 'Fundamental Analysis Analyst'
  | 'Technical Market Analyst'
  | 'Market Intelligence Analyst'
  | 'News & Disclosure Analyst'
  | 'Macroeconomic Analyst'
  | 'Mutual Fund Analyst'
  | 'ETF Analyst'
  | 'Debt & Credit Analyst'
  | 'Fixed Income Analyst'
  | 'RiskRay Risk Analyst'
  | 'Shark Lens Institutional Analyst'
  | 'Portfolio Research Analyst';

export interface AiProgressStage {
  id: string;
  label: string;
  detail?: string;
  status: 'running' | 'completed' | 'failed';
  timestamp: string;
}

export interface AiToolExecutionTrace {
  callId: string;
  toolName: string;
  argsSummary: string;
  status: 'ok' | 'unavailable' | 'error';
  sourceName?: string;
  observationTimestamp?: string | null;
  dataStatus?: string;
  latencyMs: number;
}

export interface AiCitation {
  id: string;
  title: string;
  sourceName: string;
  url?: string;
  observationDate?: string | null;
  retrievedAt: string;
  category:
    | 'Exchange / Regulator'
    | 'Official Disclosure'
    | 'Market Data'
    | 'Financial News'
    | 'Calculated Engine'
    | 'Web Search Grounding';
  dataStatus: string;
}

export interface AiChartLineSeries {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  points: Array<{ date: string; value: number }>;
}

export interface AiCandleBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface AiBarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
  unit?: string;
  note?: string;
}

export type AiChartSpec =
  | {
      id: string;
      type: 'line_comparison';
      title: string;
      subtitle?: string;
      unit: string;
      dateRange: string;
      sourceLabel: string;
      dataStatus: string;
      normalizeDefault?: boolean;
      series: AiChartLineSeries[];
    }
  | {
      id: string;
      type: 'price_candlestick';
      title: string;
      subtitle?: string;
      unit: string;
      dateRange: string;
      sourceLabel: string;
      dataStatus: string;
      candles: AiCandleBar[];
      sma20?: Array<{ date: string; value: number }>;
      sma50?: Array<{ date: string; value: number }>;
    }
  | {
      id: string;
      type: 'bar_comparison';
      title: string;
      subtitle?: string;
      unit: string;
      dateRange: string;
      sourceLabel: string;
      dataStatus: string;
      bars: AiBarDatum[];
    }
  | {
      id: string;
      type: 'allocation_breakdown';
      title: string;
      subtitle?: string;
      unit: string;
      dateRange: string;
      sourceLabel: string;
      dataStatus: string;
      slices: Array<{ label: string; pct: number; color: string; valueDisplay?: string }>;
    }
  | {
      id: string;
      type: 'yield_curve';
      title: string;
      subtitle?: string;
      unit: string;
      dateRange: string;
      sourceLabel: string;
      dataStatus: string;
      curves: Array<{
        id: string;
        label: string;
        color: string;
        dashed?: boolean;
        points: Array<{ tenor: string; years: number; yieldPct: number }>;
      }>;
    }
  | {
      id: string;
      type: 'scenario_impact';
      title: string;
      subtitle?: string;
      unit: string;
      dateRange: string;
      sourceLabel: string;
      dataStatus: string;
      scenarios: Array<{
        label: string;
        yieldPct?: number;
        price?: number;
        pctChange: number;
      }>;
    };

export interface AiPageContext {
  sourcePage: string;
  assetClass?: 'equity' | 'mutual_fund' | 'etf' | 'debt' | 'fixed_income' | 'riskray' | 'shark_lens' | 'market';
  symbolOrId?: string;
  label?: string;
  market?: 'india' | 'global';
  suggestedPrompt?: string;
}

export interface ResearchPortfolioHoldingInput {
  identifier: string;
  assetClass?: 'equity' | 'mutual_fund' | 'etf' | 'debt';
  market?: 'india' | 'global';
  weightPct?: number;
  amountInr?: number;
}

export interface ResearchPortfolioAnalysisResult {
  totalInputCount: number;
  resolvedCount: number;
  unresolvedIdentifiers: string[];
  totalWeightPct: number;
  holdings: Array<{
    identifier: string;
    resolvedName: string;
    assetClass: 'equity' | 'mutual_fund' | 'etf' | 'debt';
    sector: string;
    weightPct: number;
    latestPriceOrNav: number | null;
    currency: string;
    return1YPct: number | null;
    annualizedVolatilityPct: number | null;
    modifiedDurationYears: number | null;
    beta: number | null;
  }>;
  assetClassAllocation: Array<{ label: string; pct: number }>;
  sectorExposure: Array<{ label: string; pct: number }>;
  concentration: {
    topHoldingPct: number;
    top3Pct: number;
    hhiScore: number;
    diversificationAssessment: 'Concentrated' | 'Moderate' | 'Diversified';
  };
  riskProfile: {
    weightedVolatilityPct: number | null;
    weightedBeta: number | null;
    weightedDurationYears: number | null;
    avgPairwiseCorrelation: number | null;
  };
  correlationPairs: Array<{ a: string; b: string; correlation: number | null }>;
  scenarios: Array<{ label: string; estimatedImpactPct: number; rationale: string }>;
  overlapNotes: string[];
  dataStatus: 'CALCULATED' | 'ESTIMATED' | 'UNAVAILABLE';
  retrievedAt: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: AiResolvedMode;
  researchIntent?: string;
  confidenceLevel?: 'High confidence' | 'Moderate confidence' | 'Low confidence';
  dataUpdatedLabel?: string;
  specialists?: AiSpecialistDomain[];
  stages?: AiProgressStage[];
  toolTraces?: AiToolExecutionTrace[];
  charts?: AiChartSpec[];
  citations?: AiCitation[];
  followUpQuestions?: string[];
  modelUsed?: string;
  providerId?: 'gemini' | 'groq' | 'data_assist';
  providerStatus?:
    | 'ai_available'
    | 'fallback_provider'
    | 'capacity_limited'
    | 'personal_limit_reached'
    | 'provider_quota_exhausted'
    | 'data_assist'
    | 'all_providers_unavailable';
  isDataAssist?: boolean;
  cached?: boolean;
  error?: string;
  createdAt: string;
}

export interface AiPublicStatusResponse {
  status:
    | 'ai_available'
    | 'fallback_provider'
    | 'capacity_limited'
    | 'personal_limit_reached'
    | 'provider_quota_exhausted'
    | 'data_assist'
    | 'all_providers_unavailable';
  activeProvider: 'gemini' | 'groq' | 'data_assist';
  providers: Array<{
    id: 'gemini' | 'groq';
    configured: boolean;
    available: boolean;
    modelLabel: string;
    cooldownRemainingSec: number;
  }>;
  dataAssistAvailable: boolean;
  limits: {
    dailyLimit: number;
    minuteLimit: number;
    maxPromptChars: number;
    usedToday: number;
    remainingToday: number;
    remainingThisMinute: number;
  };
  notice: string;
}

export interface AiConversationSummary {
  id: string;
  title: string;
  activeInstruments: string[];
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiConversationDetail extends AiConversationSummary {
  messages: AiChatMessage[];
}

export interface TechnicalAnalysisSummary {
  symbol: string;
  observationCount: number;
  latestDate: string | null;
  latestClose: number | null;
  previousClose: number | null;
  dailyChangePct: number | null;
  multiTimeframeReturnsPct: {
    '1W': number | null;
    '1M': number | null;
    '3M': number | null;
    '6M': number | null;
    '1Y': number | null;
  };
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
  rsi14: number | null;
  rsiRegime: 'Overbought (>=70)' | 'Oversold (<=30)' | 'Neutral (30-70)' | 'Unavailable';
  macd: {
    line: number | null;
    signal: number | null;
    histogram: number | null;
    crossover: 'Bullish (MACD > Signal)' | 'Bearish (MACD < Signal)' | 'Unavailable';
  };
  bollinger20: {
    upper: number | null;
    middle: number | null;
    lower: number | null;
    bandwidthPct: number | null;
    positionPct: number | null;
  };
  stochastic14: {
    k: number | null;
    d: number | null;
  };
  adx14: number | null;
  atr14: number | null;
  atrPctOfPrice: number | null;
  annualizedVolatility20DPct: number | null;
  annualizedVolatility60DPct: number | null;
  volumeAnalysis: {
    latestVolume: number | null;
    avgVolume20D: number | null;
    relativeVolumeRatio: number | null;
  };
  supportResistance: {
    pivotPoint: number | null;
    r1: number | null;
    r2: number | null;
    s1: number | null;
    s2: number | null;
    high20D: number | null;
    low20D: number | null;
    high52W: number | null;
    low52W: number | null;
  };
  trendObservations: {
    primaryTrend: string;
    intermediateTrend: string;
    shortTermMomentum: string;
    movingAverageAlignment: string;
    relativeStrengthVsBenchmarkPct: number | null;
  };
  methodologyNote: string;
}
